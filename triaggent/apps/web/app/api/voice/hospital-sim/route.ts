import { NextResponse } from "next/server";
import { isClerkGuest } from "../../_lib/account";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { graniteChat } from "@triaggent/shared";
import {
  generateRealisticBedUpdate,
  lookupHospitalContext,
  parseHospitalCapacityReply,
  persistCapacityUpdate,
  persistPrenotifCallOutcome,
  pickCoordinatorPersona,
  type SimulatedCapacityUpdate,
} from "../../_lib/capacity-sim";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const CoordinatorSchema = z.object({
  name: z.string().min(1).max(60),
  role: z.string().min(1).max(80),
});

const CapacityStateSchema = z.object({
  hospitalId: z.string(),
  hospitalName: z.string(),
  tierLabel: z.string().optional(),
  bedTypeLabel: z.string().optional(),
  available: z.enum(["available", "full"]),
  bedsAvailable: z.number().int().min(0),
  pediatricBedsAvailable: z.number().int().min(0).nullable(),
  etaMinutes: z.number().int().nullable(),
  confidence: z.number(),
  coordinatorName: z.string(),
  coordinatorRole: z.string(),
  unitNote: z.string(),
  observedAt: z.string(),
  expiresAt: z.string(),
});

const HistoryTurnSchema = z.object({
  speaker: z.enum(["hospital", "agent", "clinician"]),
  text: z.string().max(1200),
});

const RequestSchema = z.object({
  callRole: z.enum(["transfer_center", "judge_as_hospital"]),
  action: z.enum(["answer", "message"]).default("message"),
  purpose: z.enum(["capacity", "prenotification"]).optional(),
  callId: z.string().max(80).optional(),
  caseId: z.string().max(80).optional(),
  hospitalId: z.string().min(1).max(80),
  hospitalName: z.string().trim().min(1).max(140).optional(),
  patientSummary: z.string().max(300).optional(),
  patientCount: z.number().int().min(1).max(50).default(1),
  coordinator: CoordinatorSchema.optional(),
  currentCapacity: CapacityStateSchema.nullable().optional(),
  history: z.array(HistoryTurnSchema).max(20).default([]),
  message: z.string().max(1200).optional(),
  forceRefreshCapacity: z.boolean().optional(),
  scriptVersion: z.string().max(60).optional(),
  deflectedBefore: z.boolean().optional(),
});

const CAPACITY_QUERY_RE =
  /\b(bed|beds|capacity|availab|open|census|accept|room|icu|diversion|surge|space|eta|transfer|update|recheck|refresh|status)\b/i;
const REFRESH_QUERY_RE = /\b(again|recheck|refresh|new|latest|re-?check|another|updated)\b/i;

const PRENOTIF_CLINICAL_Q_RE =
  /\b(age|old|tbsa|percent|weight|kg|kilo|fluid|parkland|brooke|lactated|ringer|lab|potassium|creatinine|lactate|co\b|cyanide|allerg|med|medication|morphine|fentanyl|pain|intubat|airway|vent|mode|helicopter|ground|vital|bp|pressure|heart\s*rate|gcs|repeat|what\s+happened|mechanism|how\s+bad)\b|\?/i;
const PRENOTIF_ACK_RE =
  /\b(yes|yeah|yep|heard|got\s*it|copy|roger|received|we\s+have\s+it|acknowledged|ready|prep|preparing|confirm|will\s+do|thank)\b/i;

export async function POST(req: Request) {
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const parsed = RequestSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: "validation failed", details: parsed.error.flatten() }, { status: 422 });
  }

  const input = parsed.data;
  const guest = await isClerkGuest();
  const ctx = await lookupHospitalContext(input.hospitalId, input.hospitalName);
  const callId = input.callId?.trim() || `sim_${randomUUID().slice(0, 12)}`;

  // Mode A: Judge / clinician calls the Receiving Hospital — AI simulates the hospital answering
  if (input.callRole === "transfer_center") {
    const profile = ctx.tierProfile;
    const coordinator = input.coordinator ?? pickCoordinatorPersona(profile);

    if (input.action === "answer") {
      return NextResponse.json({
        callId,
        hospitalId: ctx.hospitalId,
        hospitalName: ctx.name,
        tierLabel: profile.tierLabel,
        coordinator,
        reply: `${ctx.name} transfer desk, ${coordinator.name} speaking. How can I help your team today?`,
        capacityUpdate: null,
        capacityUpdatedNow: false,
        llmProvider: "deterministic",
      });
    }

    const userMsg = (input.message ?? "").trim();
    if (!userMsg) {
      return NextResponse.json({ error: "message is required" }, { status: 422 });
    }

    const asksCapacity = Boolean(input.forceRefreshCapacity || CAPACITY_QUERY_RE.test(userMsg));
    const wantsFresh = Boolean(input.forceRefreshCapacity || REFRESH_QUERY_RE.test(userMsg) || !input.currentCapacity);

    let activeCapacity: SimulatedCapacityUpdate | null = input.currentCapacity ?? null;
    let capacityUpdatedNow = false;

    if (asksCapacity && wantsFresh) {
      activeCapacity = generateRealisticBedUpdate({
        context: ctx,
        scenario: "random",
        coordinator,
        previousBeds: input.currentCapacity?.bedsAvailable ?? null,
      });
      capacityUpdatedNow = true;
      if (!guest) await persistCapacityUpdate(activeCapacity, {
        caseId: input.caseId,
        callId: `${callId}_${Date.now().toString(36)}`,
        source: "manual",
        simulated: true,
        deliveryMode: "simulate_web",
        resolvedUuid: ctx.resolvedUuid,
      });
    }

    const capacityFacts = activeCapacity
      ? `Current real-time ${profile.unitName} (${profile.tierLabel}) status: ${activeCapacity.bedsAvailable} open ${profile.bedTypeLabel} (${activeCapacity.available}), ${
          typeof activeCapacity.pediatricBedsAvailable === "number"
            ? `${activeCapacity.pediatricBedsAvailable} pediatric-ready bed(s), `
            : ""
        }${
          typeof activeCapacity.etaMinutes === "number"
            ? `estimated acceptance decision ETA ${activeCapacity.etaMinutes} minutes`
            : "unit on diversion / unable to accept right now"
        }. Operational note: "${activeCapacity.unitNote}".`
      : `No bed count was requested yet; greet professionally as ${profile.tierLabel} and offer to check ${profile.bedTypeLabel}.`;

    let reply = "";
    let llmProvider = "deterministic";

    if (asksCapacity && activeCapacity) {
      if (activeCapacity.available === "full" || activeCapacity.bedsAvailable === 0) {
        reply = `Let me check our live ${profile.unitName} board — right now we have 0 open ${profile.bedUnitPlural} available. ${activeCapacity.unitNote} I'd recommend keeping your backup center queued.`;
      } else {
        const bedWord = activeCapacity.bedsAvailable === 1 ? profile.bedUnitSingular : profile.bedUnitPlural;
        const pedsText =
          typeof activeCapacity.pediatricBedsAvailable === "number" && activeCapacity.pediatricBedsAvailable > 0
            ? ` (${activeCapacity.pediatricBedsAvailable} pediatric-ready)`
            : "";
        reply = `I just checked our ${profile.unitName} board — we currently have ${activeCapacity.bedsAvailable} open ${bedWord}${pedsText}. ${activeCapacity.unitNote} Our receiving team can confirm a decision in about ${activeCapacity.etaMinutes ?? 10} minutes.`;
      }
    } else {
      reply = `Copy that, ${coordinator.name} here at ${ctx.name} (${profile.tierLabel}). Let me know if you need an updated count of ${profile.bedTypeLabel}, acceptance ETA, or want our charge nurse on the line.`;
    }

    try {
      const res = await graniteChat({
        system: `You are ${coordinator.name}, ${coordinator.role} at ${ctx.name} (${profile.tierLabel}), answering a live phone call from a referring emergency clinician or EMS dispatcher.
Respond naturally in 2-3 concise spoken sentences (plain prose, no markdown or bullets).
${input.patientSummary ? `Referring case context: ${input.patientSummary} (${input.patientCount} patient(s)).` : ""}
${capacityFacts}
HARD RULES:
- If the caller asks about beds, capacity, availability, acceptance, or ETA, you MUST state the exact numeral "${activeCapacity?.bedsAvailable ?? "unknown"}"${typeof activeCapacity?.etaMinutes === "number" ? ` and ETA "${activeCapacity.etaMinutes} minutes"` : ""}.
- Never invent extra beds beyond the facts above.`,
        user: userMsg,
        messages: input.history.slice(-8).map((t) => ({
          role: t.speaker === "hospital" ? ("assistant" as const) : ("user" as const),
          content: t.text,
        })),
        maxTokens: 180,
        temperature: 0.25,
        timeoutMs: 6_000,
      });
      if (res?.text) {
        const cleaned = res.text.replace(/\s+/g, " ").trim();
        const valid =
          cleaned.length > 0 &&
          cleaned.length <= 480 &&
          !/[*#\[\]]/.test(cleaned) &&
          (!asksCapacity ||
            !activeCapacity ||
            new RegExp(`\\b${activeCapacity.bedsAvailable}\\b`).test(cleaned));
        if (valid) {
          reply = cleaned;
          llmProvider = res.provider;
        }
      }
    } catch {
      // Keep deterministic reply on LLM timeout/error
    }

    return NextResponse.json({
      callId,
      hospitalId: ctx.hospitalId,
      hospitalName: ctx.name,
      tierLabel: profile.tierLabel,
      coordinator,
      reply,
      capacityUpdate: activeCapacity,
      capacityUpdatedNow,
      llmProvider,
    });
  }

  // Mode B: Judge roleplays as the Receiving Hospital answering Triaggent AI's outbound call
  const hospitalText = (input.message ?? "").trim();
  if (!hospitalText) {
    return NextResponse.json({ error: "message is required" }, { status: 422 });
  }

  if (input.purpose === "prenotification") {
    const isQuestion = PRENOTIF_CLINICAL_Q_RE.test(hospitalText);
    const isAck = PRENOTIF_ACK_RE.test(hospitalText);

    if (isQuestion) {
      return NextResponse.json({
        callId,
        hospitalId: ctx.hospitalId,
        hospitalName: ctx.name,
        ended: false,
        guardrailTriggered: true,
        outcome: null,
        reply:
          "I am an automated pre-notification only and cannot answer clinical questions. A physician will follow up directly. Did you hear the pre-notification?",
      });
    }

    if (isAck) {
      const outcome = input.deflectedBefore ? "prenotif_deflected" : "prenotif_acknowledged";
      if (!guest) await persistPrenotifCallOutcome({
        callId,
        caseId: input.caseId,
        hospitalId: ctx.hospitalId,
        scriptVersion: input.scriptVersion ?? "prenotification-v2-rag",
        outcome,
        simulated: true,
        deliveryMode: "simulate_web",
      });
      return NextResponse.json({
        callId,
        hospitalId: ctx.hospitalId,
        hospitalName: ctx.name,
        ended: true,
        guardrailTriggered: false,
        outcome,
        reply: "Thank you. A physician will follow up directly with full clinical handoff. Goodbye.",
      });
    }

    return NextResponse.json({
      callId,
      hospitalId: ctx.hospitalId,
      hospitalName: ctx.name,
      ended: false,
      guardrailTriggered: false,
      outcome: null,
      reply: "Did you hear the pre-notification?",
    });
  }

  // Judge-as-hospital capacity roleplay
  const profile = ctx.tierProfile;
  const extracted = await parseHospitalCapacityReply(hospitalText);
  const now = new Date();
  const expires = new Date(now.getTime() + 30 * 60 * 1000);
  const capacityUpdate: SimulatedCapacityUpdate = {
    hospitalId: ctx.hospitalId,
    hospitalName: ctx.name,
    tierLabel: profile.tierLabel,
    bedTypeLabel: profile.bedTypeLabel,
    available: extracted.available,
    bedsAvailable: extracted.bedsAvailable,
    pediatricBedsAvailable: ctx.pediatricCapable ? (extracted.available === "available" ? Math.min(1, extracted.bedsAvailable) : 0) : null,
    etaMinutes: extracted.etaMinutes,
    confidence: 0.95,
    coordinatorName: "Receiving Desk (Judge Roleplay)",
    coordinatorRole: `${profile.tierLabel} Staff`,
    unitNote: extracted.notes || "Reported live during roleplay capacity checkup.",
    observedAt: now.toISOString(),
    expiresAt: expires.toISOString(),
  };

  if (!guest) await persistCapacityUpdate(capacityUpdate, {
    caseId: input.caseId,
    callId,
    source: "retell",
    simulated: true,
    deliveryMode: "simulate_web",
    resolvedUuid: ctx.resolvedUuid,
  });

  const unitWord = capacityUpdate.bedsAvailable === 1 ? profile.bedUnitSingular : profile.bedUnitPlural;
  const agentReadback =
    capacityUpdate.available === "full" || capacityUpdate.bedsAvailable === 0
      ? `Understood — logging 0 open ${profile.bedUnitPlural} at ${ctx.name} and updating the triage routing board now. Thank you for the update. Goodbye.`
      : `Copy that — confirming ${capacityUpdate.bedsAvailable} open ${unitWord} at ${ctx.name}${typeof capacityUpdate.etaMinutes === "number" ? ` with an estimated ${capacityUpdate.etaMinutes}-minute decision ETA` : ""}. Updating the referring physician's dashboard now. Thank you!`;

  return NextResponse.json({
    callId,
    hospitalId: ctx.hospitalId,
    hospitalName: ctx.name,
    ended: true,
    capacityUpdate,
    capacityUpdatedNow: true,
    reply: agentReadback,
  });
}
