import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  buildPrenotifRagSummary,
  rehydrateTriageBundle,
  sanitizePrenotifRagSummary,
} from "@triaggent/clinical-rag";
import {
  buildCohortPrenotifScript,
  buildPrenotifScript,
  CaseInputSchema,
  MechanismSchema,
  PRENOTIF_SCRIPT_VERSION,
  supabaseService,
  type PrenotifCaseFields,
  type PrenotifRagSummary,
} from "@triaggent/shared";
import { hasSupabaseServiceConfig } from "@triaggent/capability-registry";
import { auditNonBlocking } from "../../_lib/audit";
import { LooseObject } from "../../_lib/schemas";
import { placeRetellPhoneCall, retellPrenotifConfig, synthesizeSpeech } from "../../_lib/voice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CaseFieldsSchema = z.object({
  ageYears: z.number().int().nonnegative(),
  tbsaPercent: z.number().min(0).max(100),
  mechanism: MechanismSchema,
  additionalMechanisms: z.array(MechanismSchema).max(6).optional(),
  inhalationInjury: z.boolean().default(false),
});

const PrenotifySchema = z.object({
  caseId: z.string().min(1).max(80),
  hospitalId: z.string().min(1).max(80),
  hospitalName: z.string().trim().min(1).max(120),
  transportMinutes: z.number().int().nonnegative().max(1440),
  transportMode: z.enum(["ground", "air"]),
  caseFields: CaseFieldsSchema,
  transferProtocol: z
    .object({
      acceptsCriteria: z.string().max(600).optional(),
      requiredFields: z.array(z.string().max(80)).max(20).optional(),
      sourceUrl: z.string().max(400).optional(),
    })
    .optional(),
  ragSummary: LooseObject.optional(),
  triageBundle: LooseObject.optional(),
  caseInput: z.unknown().optional(),
  referringHospitalName: z.string().trim().min(1).max(120).optional(),
  clientEnv: z.enum(["production", "preview", "development"]).optional(),
  patients: z.array(CaseFieldsSchema.extend({ ragSummary: LooseObject.optional() })).min(1).max(50).optional(),
  sceneTotalPatients: z.number().int().positive().max(50).optional(),
});

async function resolveDestination(hospitalId: string): Promise<string | null> {
  const override = process.env.RETELL_DEMO_OVERRIDE_TO?.trim();
  if (override) return override;
  if (!hasSupabaseServiceConfig() || !UUID_RE.test(hospitalId)) return null;
  try {
    const { data } = await supabaseService().from("hospitals").select("phone").eq("id", hospitalId).single();
    const phone = (data?.phone as string | null) ?? null;
    // Scrubbed placeholder numbers are unroutable — never dial them.
    return phone && !/\+1555/.test(phone) ? phone : null;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const parsed = PrenotifySchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: "validation failed", details: parsed.error.flatten() }, { status: 422 });
  }
  const input = parsed.data;

  // RAG handoff summary: rebuilt server-side from a corpus-rehydrated bundle
  // when possible; otherwise the client summary is sanitized (verbatim-corpus
  // clauses only) before anything is spoken on a real call.
  let ragSummary: PrenotifRagSummary | undefined;
  const fullCase = CaseInputSchema.safeParse(input.caseInput);
  const bundle = fullCase.success ? rehydrateTriageBundle(input.triageBundle, fullCase.data) : null;
  if (bundle && fullCase.success) {
    const clientLeg1 = sanitizePrenotifRagSummary(input.ragSummary)?.stagedTraumaLeg1 ?? null;
    ragSummary = buildPrenotifRagSummary(bundle, {
      inhalationInjury: fullCase.data.inhalationInjury,
      chemicalAgent: fullCase.data.chemicalAgent ?? null,
      stagedTraumaLeg1: clientLeg1,
    });
  } else {
    ragSummary = sanitizePrenotifRagSummary(input.ragSummary);
  }

  const referring = input.referringHospitalName?.trim() || "the referring facility";
  const hospital = {
    name: input.hospitalName,
    transportMinutes: input.transportMinutes,
    transportMode: input.transportMode,
    transferProtocol: input.transferProtocol,
  };
  let script: string;
  if (input.patients?.length) {
    const profiles: PrenotifCaseFields[] = input.patients.map((p) => ({
      ageYears: p.ageYears,
      tbsaPercent: p.tbsaPercent,
      mechanism: p.mechanism,
      additionalMechanisms: p.additionalMechanisms ?? [],
      inhalationInjury: p.inhalationInjury,
      ragSummary: sanitizePrenotifRagSummary(p.ragSummary),
    }));
    script = buildCohortPrenotifScript(
      profiles,
      hospital,
      referring,
      Math.max(input.sceneTotalPatients ?? profiles.length, profiles.length),
    );
  } else {
    script = buildPrenotifScript({ ...input.caseFields, ragSummary }, hospital, referring);
  }

  const sentAt = new Date().toISOString();
  const cfg = retellPrenotifConfig();
  const destination = cfg ? await resolveDestination(input.hospitalId) : null;

  if (cfg && destination) {
    let callLogId: string | null = null;
    if (hasSupabaseServiceConfig() && UUID_RE.test(input.caseId) && UUID_RE.test(input.hospitalId)) {
      try {
        const { data } = await supabaseService()
          .from("call_log")
          .insert({
            case_id: input.caseId,
            hospital_id: input.hospitalId,
            call_type: "prenotification",
            direction: "outbound",
            script_version: PRENOTIF_SCRIPT_VERSION,
            ai_disclosed: true,
          })
          .select("id")
          .single();
        callLogId = (data?.id as string | undefined) ?? null;
      } catch {
        callLogId = null;
      }
    }
    try {
      const call = await placeRetellPhoneCall({
        ...cfg,
        toNumber: destination,
        script,
        scriptVersion: PRENOTIF_SCRIPT_VERSION,
        metadata: { case_id: input.caseId, hospital_id: input.hospitalId, hospital_name: input.hospitalName },
      });
      if (callLogId) {
        void supabaseService().from("call_log").update({ retell_call_id: call.call_id, started_at: sentAt }).eq("id", callLogId);
      }
      auditNonBlocking("prenotif_rag_call", { hospital_id: input.hospitalId, script_version: PRENOTIF_SCRIPT_VERSION, rag: Boolean(ragSummary) }, input.caseId);
      return NextResponse.json({
        mode: "live_retell",
        callLogId: callLogId ?? `call_${randomUUID().slice(0, 12)}`,
        retellCallId: call.call_id,
        script,
        scriptVersion: PRENOTIF_SCRIPT_VERSION,
        ragSummary: ragSummary ?? null,
        sentAt,
        destinationKind: process.env.RETELL_DEMO_OVERRIDE_TO?.trim() ? "demo_override" : "hospital",
      });
    } catch (err) {
      if (callLogId) {
        void supabaseService().from("call_log").update({ outcome: "error", ended_at: new Date().toISOString() }).eq("id", callLogId);
      }
      return NextResponse.json(
        { error: "retell call placement failed", detail: err instanceof Error ? err.message : String(err), script },
        { status: 502 },
      );
    }
  }

  // Simulated demo mode — no Retell keys (or no routable destination).
  const audio = await synthesizeSpeech(script);
  const callLogId = `sim_${randomUUID().slice(0, 12)}`;
  auditNonBlocking(
    "prenotif_simulated",
    { sim_call_id: callLogId, hospital_id: input.hospitalId, script_version: PRENOTIF_SCRIPT_VERSION, rag: Boolean(ragSummary) },
    input.caseId,
  );
  return NextResponse.json({
    mode: "simulated_demo",
    callLogId,
    script,
    scriptVersion: PRENOTIF_SCRIPT_VERSION,
    ragSummary: ragSummary ?? null,
    ...audio,
    simulatedOutcome: "prenotif_acknowledged",
    reason: cfg ? "No routable destination phone (set RETELL_DEMO_OVERRIDE_TO)" : "Retell pre-notification agent not configured",
    sentAt,
  });
}
