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
import { isClerkGuest } from "../../_lib/account";
import {
  buildPrenotifSimulatedDialogue,
  persistPrenotifCallOutcome,
  resolveHospitalUuidByNameOrSlug,
} from "../../_lib/capacity-sim";
import { LooseObject } from "../../_lib/schemas";
import {
  maskPhone,
  normalizePhoneNumber,
  placeRetellPhoneCall,
  retellPrenotifConfig,
  synthesizeSpeech,
} from "../../_lib/voice";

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
  deliveryMode: z.enum(["simulate_web", "dial_phone"]).default("simulate_web"),
  judgePhone: z.string().max(32).optional(),
  simulateDeflection: z.boolean().optional(),
});

async function resolveDestination(hospitalId: string, judgePhone?: string): Promise<{ number: string | null; kind: "judge_phone" | "demo_override" | "hospital" }> {
  const normalizedJudge = normalizePhoneNumber(judgePhone);
  if (normalizedJudge) return { number: normalizedJudge, kind: "judge_phone" };
  const override = normalizePhoneNumber(process.env.RETELL_DEMO_OVERRIDE_TO?.trim());
  if (override) return { number: override, kind: "demo_override" };
  if (!hasSupabaseServiceConfig() || !UUID_RE.test(hospitalId)) return { number: null, kind: "hospital" };
  try {
    const { data } = await supabaseService().from("hospitals").select("phone").eq("id", hospitalId).single();
    const phone = (data?.phone as string | null) ?? null;
    // Scrubbed placeholder numbers are unroutable — never dial them.
    const normalized = phone && !/\+1555/.test(phone) ? normalizePhoneNumber(phone) : null;
    return { number: normalized, kind: "hospital" };
  } catch {
    return { number: null, kind: "hospital" };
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
  const guest = await isClerkGuest();
  if (guest && input.deliveryMode === "dial_phone") {
    return NextResponse.json({ error: "Sign in before placing a phone call. The website simulator is available to guests." }, { status: 401 });
  }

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

  if (input.deliveryMode === "dial_phone" && input.judgePhone?.trim() && !normalizePhoneNumber(input.judgePhone)) {
    return NextResponse.json(
      { error: "Please enter a valid 10-digit US or E.164 phone number (e.g. 612-555-0199 or +16125550199)." },
      { status: 422 },
    );
  }

  const sentAt = new Date().toISOString();
  const cfg = input.deliveryMode === "dial_phone" ? retellPrenotifConfig() : null;
  const dest = input.deliveryMode === "dial_phone" ? await resolveDestination(input.hospitalId, input.judgePhone) : { number: null, kind: "hospital" as const };
  const maskedPhone = dest.number ? maskPhone(dest.number) : null;
  let phoneFallbackReason: string | null = null;

  if (cfg && dest.number) {
    const resolvedHospitalUuid = await resolveHospitalUuidByNameOrSlug(input.hospitalId, input.hospitalName);
    let callLogId: string | null = null;
    if (hasSupabaseServiceConfig() && resolvedHospitalUuid) {
      try {
        const safeCaseId = UUID_RE.test(input.caseId) ? input.caseId : null;
        const { data } = await supabaseService()
          .from("call_log")
          .insert({
            case_id: safeCaseId,
            hospital_id: resolvedHospitalUuid,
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
        toNumber: dest.number,
        script,
        scriptVersion: PRENOTIF_SCRIPT_VERSION,
        metadata: {
          case_id: input.caseId,
          hospital_id: resolvedHospitalUuid ?? input.hospitalId,
          hospital_name: input.hospitalName,
        },
      });
      if (callLogId) {
        void supabaseService().from("call_log").update({ retell_call_id: call.call_id, started_at: sentAt }).eq("id", callLogId);
      }
      auditNonBlocking("prenotif_rag_call", { hospital_id: input.hospitalId, script_version: PRENOTIF_SCRIPT_VERSION, rag: Boolean(ragSummary), masked_phone: maskedPhone }, input.caseId);
      return NextResponse.json({
        mode: "live_retell",
        callLogId: callLogId ?? `call_${randomUUID().slice(0, 12)}`,
        retellCallId: call.call_id,
        maskedPhone,
        script,
        scriptVersion: PRENOTIF_SCRIPT_VERSION,
        ragSummary: ragSummary ?? null,
        sentAt,
        destinationKind: dest.kind,
      });
    } catch (err) {
      if (callLogId) {
        void supabaseService().from("call_log").update({ outcome: "error", ended_at: new Date().toISOString() }).eq("id", callLogId);
      }
      phoneFallbackReason = `Live Retell call failed (${err instanceof Error ? err.message : String(err)}); ran website simulator${maskedPhone ? ` for ${maskedPhone}` : ""} instead.`;
    }
  } else if (input.deliveryMode === "dial_phone") {
    if (!dest.number) {
      return NextResponse.json(
        { error: "Please enter a phone number to dial (no default demo override is configured)." },
        { status: 422 },
      );
    }
    phoneFallbackReason = `Outbound PSTN voice (Retell pre-notification agent) is not configured in this environment — simulated call to ${maskedPhone} directly in the browser instead.`;
  }

  // Simulated demo mode — generates receiving-hospital answering dialogue + TTS.
  const sim = buildPrenotifSimulatedDialogue({
    hospitalName: input.hospitalName,
    script,
    simulateDeflection: input.simulateDeflection,
  });
  const audio = await synthesizeSpeech(script);
  const callLogId = `sim_${randomUUID().slice(0, 12)}`;
  if (!guest) await persistPrenotifCallOutcome({
    callId: callLogId,
    caseId: input.caseId,
    hospitalId: input.hospitalId,
    scriptVersion: PRENOTIF_SCRIPT_VERSION,
    outcome: sim.outcome,
    simulated: true,
    deliveryMode: input.deliveryMode,
    maskedPhone,
  });
  return NextResponse.json({
    mode: phoneFallbackReason ? "phone_unavailable_fallback" : "simulated_demo",
    callLogId,
    retellCallId: callLogId,
    maskedPhone,
    phoneFallbackReason,
    script,
    scriptVersion: PRENOTIF_SCRIPT_VERSION,
    ragSummary: ragSummary ?? null,
    turns: sim.turns,
    coordinator: sim.coordinator,
    ...audio,
    simulatedOutcome: sim.outcome,
    reason: phoneFallbackReason ?? "Simulated receiving hospital acknowledgement in browser",
    destinationKind: input.deliveryMode === "dial_phone" ? "judge_phone_sim" : "web_simulator",
    sentAt,
  });
}
