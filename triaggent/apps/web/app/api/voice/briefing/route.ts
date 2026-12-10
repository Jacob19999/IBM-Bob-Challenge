import { NextResponse } from "next/server";
import { z } from "zod";
import {
  generateRagVoiceBriefing,
  rehydrateTriageBundle,
  runClinicalTriage,
} from "@triaggent/clinical-rag";
import {
  CaseInputSchema,
  PatientProfileSchema,
  type RoutingRecommendation,
  type StagedTransferPlan,
} from "@triaggent/shared";
import { auditNonBlocking } from "../../_lib/audit";
import { LooseObject, sanitizeCandidates, sanitizeVisualObservation } from "../../_lib/schemas";
import { synthesizeSpeech } from "../../_lib/voice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const AbaSchema = z.object({ met: z.boolean(), triggers: z.array(z.string().max(120)).max(12), reason: z.string().max(400) });
const AssignmentSchema = z.object({
  patientIndex: z.number().int().min(0).max(60),
  profile: PatientProfileSchema,
  abaMet: z.boolean().optional(),
  hospitalId: z.string().max(80).nullable(),
  hospitalName: z.string().max(120).nullable(),
  rank: z.number().int().nullable(),
  assigned: z.boolean(),
  reason: z.string().max(400),
});

const BriefingSchema = z.object({
  caseInput: CaseInputSchema,
  caseId: z.string().max(80).optional(),
  recommendation: z.object({
    tier: z.string().max(4).optional(),
    caseId: z.string().max(80).optional(),
    generatedAt: z.string().max(40).optional(),
    candidates: z.array(z.unknown()).max(10),
    stagedTransfer: LooseObject.optional(),
  }),
  triageBundle: LooseObject.optional(),
  mode: z.enum(["full_rag", "compact_routing"]).optional(),
  visualObservation: z.unknown().optional(),
  synthesizeAudio: z.boolean().default(true),
  patients: z.array(PatientProfileSchema).max(50).optional(),
  perPatientAba: z.array(AbaSchema).max(50).optional(),
  assignments: z.array(AssignmentSchema).max(50).optional(),
});

function sanitizeStaged(raw: unknown): StagedTransferPlan | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const s = raw as Partial<StagedTransferPlan>;
  const leg = (l: unknown) => {
    if (!l || typeof l !== "object") return undefined;
    const x = l as Record<string, unknown>;
    if (typeof x.name !== "string") return undefined;
    return {
      hospitalId: String(x.hospitalId ?? "").slice(0, 80),
      name: x.name.replace(/[\u0000-\u001f]+/g, " ").slice(0, 120),
      location: { lat: 0, lng: 0 },
      role: String(x.role ?? "").slice(0, 60),
      transportMinutes: typeof x.transportMinutes === "number" ? Math.round(x.transportMinutes) : 0,
      transportMode: x.transportMode === "air" ? ("air" as const) : ("ground" as const),
    };
  };
  return {
    active: s.active === true,
    routePolicy: s.routePolicy ?? "direct_burn_center",
    rationale: typeof s.rationale === "string" ? s.rationale.slice(0, 300) : "",
    leg1: leg(s.leg1),
    leg2: leg(s.leg2),
  };
}

export async function POST(req: Request) {
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const parsed = BriefingSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: "validation failed", details: parsed.error.flatten() }, { status: 422 });
  }
  const body = parsed.data;
  const candidates = sanitizeCandidates(body.recommendation.candidates);
  const visual = sanitizeVisualObservation(body.visualObservation);

  try {
    // Re-ground a client-held bundle against the corpus; otherwise run triage here.
    const triageBundle =
      rehydrateTriageBundle(body.triageBundle, body.caseInput) ??
      (await runClinicalTriage(body.caseInput, { caseId: body.caseId, candidates, visualObservation: visual }));
    const recommendation: RoutingRecommendation = {
      tier: (body.recommendation.tier as RoutingRecommendation["tier"]) ?? "A",
      caseId: body.recommendation.caseId ?? body.caseId ?? triageBundle.caseId,
      generatedAt: body.recommendation.generatedAt ?? new Date().toISOString(),
      candidates,
      abaCriteria: triageBundle.abaCriteria,
      burnDecision: triageBundle.burnDecision,
      stagedTransfer: sanitizeStaged(body.recommendation.stagedTransfer),
    };
    const briefing = await generateRagVoiceBriefing({
      caseInput: body.caseInput,
      recommendation,
      triageBundle,
      mode: body.mode ?? "full_rag",
      visualObservation: visual,
      patients: body.patients,
      perPatientAba: body.perPatientAba,
      assignments: body.assignments,
    });
    const audio = body.synthesizeAudio
      ? await synthesizeSpeech(briefing.script)
      : { ttsProvider: "browser_speech_synthesis" as const, audioBase64: null, mimeType: null };
    auditNonBlocking(
      "rag_voice_briefing",
      {
        snapshot_id: triageBundle.snapshot.snapshotId,
        mode: briefing.mode,
        word_count: briefing.wordCount,
        citation_count: briefing.spokenCitations.length,
        provider: briefing.provider,
        numeric_audit_passed: briefing.numericAuditPassed,
        tts_provider: audio.ttsProvider,
      },
      body.caseId,
    );
    return NextResponse.json({ ...briefing, ...audio });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
