// Server-only module: realistic hospital-answering call simulation &
// randomized bed capacity updates, plus Supabase persistence helpers.
import { randomInt } from "node:crypto";
import { graniteChat, supabaseService } from "@triaggent/shared";
import {
  getOfflineHospitalMetadata,
  hasSupabaseServiceConfig,
  OFFLINE_MN_HOSPITALS,
} from "@triaggent/capability-registry";
import { auditNonBlocking } from "./audit";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CapacityScenario = "random" | "available" | "tight" | "full";

export interface HospitalSimContext {
  hospitalId: string;
  name: string;
  city: string | null;
  state: string | null;
  bedsBurn: number | null;
  bedsTotal: number | null;
  pediatricCapable: boolean;
  abaVerified: boolean;
}

export interface HospitalCoordinatorPersona {
  name: string;
  role: string;
}

export interface SimulatedCapacityUpdate {
  hospitalId: string;
  hospitalName: string;
  available: "available" | "full";
  bedsAvailable: number;
  pediatricBedsAvailable: number | null;
  etaMinutes: number | null;
  confidence: number;
  coordinatorName: string;
  coordinatorRole: string;
  unitNote: string;
  observedAt: string;
  expiresAt: string;
}

export interface SimulatedCallTurn {
  speaker: "hospital" | "agent" | "clinician";
  speakerLabel: string;
  text: string;
  revealsCapacity?: boolean;
  guardrailTriggered?: boolean;
}

const COORDINATOR_ROSTER: readonly HospitalCoordinatorPersona[] = [
  { name: "Sarah", role: "Burn ICU Charge RN" },
  { name: "Marcus", role: "Transfer Center Coordinator" },
  { name: "Elena", role: "Burn Unit Charge Nurse" },
  { name: "David", role: "Access Center RN" },
  { name: "Priya", role: "Burn Trauma Charge RN" },
  { name: "Jordan", role: "Transfer Desk RN" },
];

const AVAILABLE_NOTES = [
  "Burn ICU isolation rooms prepped; negative-pressure suite ready.",
  "Burn step-down and acute ICU beds open; trauma attending on service.",
  "Open burn resuscitation bay with respiratory therapy standing by.",
  "Receiving burn team cleared for direct admission; helipad active.",
];

const TIGHT_NOTES = [
  "One acute burn bed open immediately; second room turning over in 45 minutes.",
  "Single burn ICU bed currently open — recommend confirming quickly before shift surge.",
  "One monitored burn bed available now; OR/wound team on call.",
];

const FULL_NOTES = [
  "All burn ICU and step-down beds currently occupied; on temporary burn diversion.",
  "Unit at 100% capacity with two incoming ground transfers; unable to accept right now.",
  "No open burn beds this shift; next expected discharge assessment in 3 hours.",
];

export function pickCoordinatorPersona(): HospitalCoordinatorPersona {
  return COORDINATOR_ROSTER[randomInt(0, COORDINATOR_ROSTER.length)]!;
}

export async function lookupHospitalContext(
  hospitalId: string,
  fallbackName?: string,
): Promise<HospitalSimContext> {
  const offlineById = OFFLINE_MN_HOSPITALS.find((h) => h.hospitalId === hospitalId);
  if (offlineById) {
    return {
      hospitalId,
      name: fallbackName?.trim() || offlineById.name,
      city: offlineById.city,
      state: offlineById.state,
      bedsBurn: offlineById.bedsAvailable,
      bedsTotal: offlineById.bedsAvailable + 4,
      pediatricCapable: offlineById.capabilities.includes("pediatric_burn"),
      abaVerified: offlineById.capabilities.includes("aba_verified_burn"),
    };
  }

  if (hasSupabaseServiceConfig() && UUID_RE.test(hospitalId)) {
    try {
      const db = supabaseService();
      const [hospRes, capRes] = await Promise.all([
        db
          .from("hospitals")
          .select("id, name, city, state, beds_burn, beds_total, metadata")
          .eq("id", hospitalId)
          .maybeSingle(),
        db
          .from("hospital_capabilities")
          .select("capability_tag")
          .eq("hospital_id", hospitalId),
      ]);
      const row = hospRes.data as
        | {
            id: string;
            name: string;
            city: string | null;
            state: string | null;
            beds_burn: number | null;
            beds_total: number | null;
          }
        | null;
      if (row) {
        const tags = new Set((capRes.data ?? []).map((c: { capability_tag: string }) => c.capability_tag));
        return {
          hospitalId: row.id,
          name: fallbackName?.trim() || row.name,
          city: row.city ?? null,
          state: row.state ?? null,
          bedsBurn: typeof row.beds_burn === "number" ? row.beds_burn : null,
          bedsTotal: typeof row.beds_total === "number" ? row.beds_total : null,
          pediatricCapable: tags.has("pediatric_burn") || tags.has("pediatric_trauma_l1"),
          abaVerified: tags.has("aba_verified_burn"),
        };
      }
    } catch {
      // Fall back cleanly below
    }
  }

  const offlineMeta = getOfflineHospitalMetadata(hospitalId);
  return {
    hospitalId,
    name: fallbackName?.trim() || "Receiving Burn Center",
    city: null,
    state: null,
    bedsBurn: offlineMeta?.bedsAvailable ?? null,
    bedsTotal: null,
    pediatricCapable: false,
    abaVerified: true,
  };
}

export function generateRealisticBedUpdate(opts: {
  context: HospitalSimContext;
  scenario?: CapacityScenario;
  coordinator?: HospitalCoordinatorPersona;
  previousBeds?: number | null;
}): SimulatedCapacityUpdate {
  const persona = opts.coordinator ?? pickCoordinatorPersona();
  const maxRealistic =
    opts.context.bedsBurn && opts.context.bedsBurn > 0
      ? Math.min(6, Math.max(3, Math.round(opts.context.bedsBurn * 0.45)))
      : 5;

  let resolvedScenario: "available" | "tight" | "full";
  if (opts.scenario && opts.scenario !== "random") {
    resolvedScenario = opts.scenario;
  } else {
    // Weighted random draw: 65% available, 20% tight (1 bed), 15% full (0 beds)
    const roll = randomInt(0, 100);
    if (roll < 65) resolvedScenario = "available";
    else if (roll < 85) resolvedScenario = "tight";
    else resolvedScenario = "full";
  }

  let bedsAvailable = 0;
  let available: "available" | "full" = "available";
  let etaMinutes: number | null = null;
  let confidence = 0.92;
  let unitNote = AVAILABLE_NOTES[randomInt(0, AVAILABLE_NOTES.length)]!;

  if (resolvedScenario === "available") {
    const low = Math.min(2, maxRealistic);
    bedsAvailable = randomInt(low, maxRealistic + 1);
    // Avoid returning identical consecutive counts when re-checking in demo
    if (
      typeof opts.previousBeds === "number" &&
      bedsAvailable === opts.previousBeds &&
      maxRealistic >= 3
    ) {
      bedsAvailable = bedsAvailable >= maxRealistic ? bedsAvailable - 1 : bedsAvailable + 1;
    }
    etaMinutes = randomInt(1, 4) * 5; // 5, 10, or 15 min
    confidence = 0.92;
    unitNote = AVAILABLE_NOTES[randomInt(0, AVAILABLE_NOTES.length)]!;
  } else if (resolvedScenario === "tight") {
    bedsAvailable = 1;
    etaMinutes = randomInt(2, 5) * 5; // 10, 15, or 20 min
    confidence = 0.88;
    unitNote = TIGHT_NOTES[randomInt(0, TIGHT_NOTES.length)]!;
  } else {
    bedsAvailable = 0;
    available = "full";
    etaMinutes = null;
    confidence = 0.9;
    unitNote = FULL_NOTES[randomInt(0, FULL_NOTES.length)]!;
  }

  const pediatricBedsAvailable = opts.context.pediatricCapable
    ? available === "available"
      ? randomInt(0, Math.min(2, bedsAvailable) + 1)
      : 0
    : null;

  const now = new Date();
  const expires = new Date(now.getTime() + 30 * 60 * 1000);

  return {
    hospitalId: opts.context.hospitalId,
    hospitalName: opts.context.name,
    available,
    bedsAvailable,
    pediatricBedsAvailable,
    etaMinutes,
    confidence,
    coordinatorName: persona.name,
    coordinatorRole: persona.role,
    unitNote,
    observedAt: now.toISOString(),
    expiresAt: expires.toISOString(),
  };
}

function deterministicHospitalReply(update: SimulatedCapacityUpdate, patientCount = 1): string {
  if (update.available === "full" || update.bedsAvailable === 0) {
    return `${update.unitNote} Right now we have 0 open burn beds available, so we cannot accept a transfer at this moment.`;
  }
  const bedWord = update.bedsAvailable === 1 ? "bed" : "beds";
  const pedsClause =
    typeof update.pediatricBedsAvailable === "number" && update.pediatricBedsAvailable > 0
      ? ` including ${update.pediatricBedsAvailable} pediatric-ready`
      : "";
  const countNote =
    patientCount > 1 && update.bedsAvailable < patientCount
      ? ` Note that ${patientCount} patients would exceed our current open count.`
      : "";
  const etaClause =
    typeof update.etaMinutes === "number"
      ? ` Our burn team can give a formal acceptance decision in about ${update.etaMinutes} minutes.`
      : "";
  return `Yes, we currently have ${update.bedsAvailable} open burn ${bedWord}${pedsClause}. ${update.unitNote}${etaClause}${countNote}`;
}

export async function buildCapacityCheckupDialogue(opts: {
  update: SimulatedCapacityUpdate;
  patientSummary?: string;
  patientCount?: number;
}): Promise<{ turns: SimulatedCallTurn[]; llmProvider: string }> {
  const { update } = opts;
  const pcount = opts.patientCount ?? 1;
  const hospitalLabel = `${update.coordinatorName} (${update.coordinatorRole} · ${update.hospitalName})`;

  const greetingTurn: SimulatedCallTurn = {
    speaker: "hospital",
    speakerLabel: hospitalLabel,
    text: `${update.hospitalName} transfer center, ${update.coordinatorName} speaking. How can I help you?`,
  };

  const caseClause = opts.patientSummary?.trim()
    ? ` We are routing ${pcount > 1 ? `${pcount} patients (${opts.patientSummary.trim()})` : `a patient (${opts.patientSummary.trim()})`}.`
    : pcount > 1
      ? ` We are checking capacity for ${pcount} burn patients.`
      : "";

  const agentAskTurn: SimulatedCallTurn = {
    speaker: "agent",
    speakerLabel: "Triaggent AI Capacity Agent",
    text: `Hi ${update.coordinatorName}, this is an automated AI agent calling via Triaggent on behalf of a referring physician. This call may be recorded.${caseClause} Do you currently have open burn beds right now, how many are available, and what is your realistic ETA for an acceptance decision?`,
  };

  let hospitalReplyText = deterministicHospitalReply(update, pcount);
  let llmProvider = "deterministic";

  try {
    const res = await graniteChat({
      system: `You are ${update.coordinatorName}, ${update.coordinatorRole} at ${update.hospitalName}, answering a brief phone capacity check from an automated medical triage agent.
Speak naturally in 2-3 concise spoken sentences.
HARD CONSTRAINTS:
- You MUST state the exact open burn bed count as the numeral "${update.bedsAvailable}".
- Status is "${update.available}" (${update.bedsAvailable === 0 ? "full / no beds" : "open beds available"}).
- ${typeof update.etaMinutes === "number" ? `Include the decision ETA of "${update.etaMinutes} minutes".` : "Explain that you cannot give an acceptance ETA because the unit is full."}
- Reflect this operational detail briefly: "${update.unitNote}"
- Return plain spoken prose only (no markdown, no bullets, no labels).`,
      user: `Answer the agent's bed capacity inquiry now.`,
      maxTokens: 160,
      temperature: 0.2,
      timeoutMs: 5_000,
    });
    if (res?.text) {
      const cleaned = res.text.replace(/\s+/g, " ").trim();
      const hasCount = new RegExp(`\\b${update.bedsAvailable}\\b`).test(cleaned);
      const hasEta =
        typeof update.etaMinutes !== "number" ||
        new RegExp(`\\b${update.etaMinutes}\\b`).test(cleaned);
      if (cleaned.length <= 420 && !/[*#\[\]]/.test(cleaned) && hasCount && hasEta) {
        hospitalReplyText = cleaned;
        llmProvider = res.provider;
      }
    }
  } catch {
    // Keep deterministic hospital reply on timeout/missing key
  }

  const hospitalCapacityTurn: SimulatedCallTurn = {
    speaker: "hospital",
    speakerLabel: hospitalLabel,
    text: hospitalReplyText,
    revealsCapacity: true,
  };

  const agentConfirmTurn: SimulatedCallTurn =
    update.available === "full" || update.bedsAvailable === 0
      ? {
          speaker: "agent",
          speakerLabel: "Triaggent AI Capacity Agent",
          text: `Understood, logging 0 open burn beds at ${update.hospitalName} and checking alternate centers. Thank you for the quick update, ${update.coordinatorName}.`,
        }
      : {
          speaker: "agent",
          speakerLabel: "Triaggent AI Capacity Agent",
          text: `Copy that — confirming ${update.bedsAvailable} open burn ${update.bedsAvailable === 1 ? "bed" : "beds"} at ${update.hospitalName}${typeof update.etaMinutes === "number" ? ` with an estimated ${update.etaMinutes}-minute decision window` : ""}. Updating the referring physician's routing board now. Thank you, ${update.coordinatorName}.`,
        };

  const hospitalSignoffTurn: SimulatedCallTurn = {
    speaker: "hospital",
    speakerLabel: hospitalLabel,
    text: "You're welcome — call us right back if your team decides to transfer.",
  };

  return {
    turns: [greetingTurn, agentAskTurn, hospitalCapacityTurn, agentConfirmTurn, hospitalSignoffTurn],
    llmProvider,
  };
}

export function buildPrenotifSimulatedDialogue(opts: {
  hospitalName: string;
  script: string;
  coordinator?: HospitalCoordinatorPersona;
  simulateDeflection?: boolean;
}): {
  turns: SimulatedCallTurn[];
  coordinator: HospitalCoordinatorPersona;
  outcome: "prenotif_acknowledged" | "prenotif_deflected";
} {
  const persona = opts.coordinator ?? pickCoordinatorPersona();
  const hospitalLabel = `${persona.name} (${persona.role} · ${opts.hospitalName})`;

  const turns: SimulatedCallTurn[] = [
    {
      speaker: "hospital",
      speakerLabel: hospitalLabel,
      text: `${opts.hospitalName} transfer desk, ${persona.name} speaking.`,
    },
    {
      speaker: "agent",
      speakerLabel: "Triaggent Pre-Notification Agent",
      text: `${opts.script} Did you hear the pre-notification?`,
    },
  ];

  if (opts.simulateDeflection) {
    turns.push(
      {
        speaker: "hospital",
        speakerLabel: hospitalLabel,
        text: "Got most of it — wait, what is the patient's weight, potassium level, and current analgesia?",
      },
      {
        speaker: "agent",
        speakerLabel: "Triaggent Pre-Notification Agent",
        text: "I am an automated pre-notification only and cannot answer clinical questions. A physician will follow up directly. Did you hear the pre-notification?",
        guardrailTriggered: true,
      },
    );
  }

  turns.push(
    {
      speaker: "hospital",
      speakerLabel: hospitalLabel,
      text: "Yes, we heard the pre-notification and are alerting the burn bay team now.",
    },
    {
      speaker: "agent",
      speakerLabel: "Triaggent Pre-Notification Agent",
      text: "Thank you. A physician will follow up directly with full clinical handoff. Goodbye.",
    },
  );

  return {
    turns,
    coordinator: persona,
    outcome: opts.simulateDeflection ? "prenotif_deflected" : "prenotif_acknowledged",
  };
}

const WORD_NUMBERS: Record<string, number> = {
  zero: 0,
  none: 0,
  no: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

export async function parseHospitalCapacityReply(text: string): Promise<{
  available: "available" | "full";
  bedsAvailable: number;
  etaMinutes: number | null;
  notes: string;
}> {
  const lower = text.toLowerCase();

  // Extract ETA if mentioned ("15 min", "20 minutes", "half hour")
  let etaMinutes: number | null = null;
  const etaMatch = lower.match(/(\d{1,3})\s*(?:min|minute|minutes|m\b)/);
  if (etaMatch) {
    const val = Number(etaMatch[1]);
    if (Number.isFinite(val) && val > 0 && val <= 240) etaMinutes = val;
  } else if (/half\s*(?:an\s*)?hour|30\s*min/.test(lower)) {
    etaMinutes = 30;
  }

  // Explicit full / diversion phrases
  if (/\b(full|no\s+beds?|zero\s+beds?|0\s+beds?|diversion|at\s+capacity|cannot\s+accept|can't\s+accept|none\s+open)\b/.test(lower)) {
    return {
      available: "full",
      bedsAvailable: 0,
      etaMinutes: null,
      notes: text.trim().slice(0, 200),
    };
  }

  // Direct numeral near bed/open/available
  const digitBedMatch = lower.match(/\b(\d{1,2})\s*(?:burn\s*)?(?:beds?|icu\s*beds?|open|available)\b/);
  if (digitBedMatch) {
    const count = Number(digitBedMatch[1]);
    return {
      available: count > 0 ? "available" : "full",
      bedsAvailable: count,
      etaMinutes: count > 0 ? (etaMinutes ?? 10) : null,
      notes: text.trim().slice(0, 200),
    };
  }

  // Word numeral ("two open burn beds", "one bed")
  const wordBedMatch = lower.match(
    /\b(zero|none|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:open\s+)?(?:burn\s+)?(?:icu\s+)?beds?\b/,
  );
  if (wordBedMatch) {
    const count = WORD_NUMBERS[wordBedMatch[1]!] ?? 1;
    return {
      available: count > 0 ? "available" : "full",
      bedsAvailable: count,
      etaMinutes: count > 0 ? (etaMinutes ?? 10) : null,
      notes: text.trim().slice(0, 200),
    };
  }

  // Try Granite JSON extraction for natural phrasing
  try {
    const res = await graniteChat({
      system:
        'Extract hospital bed capacity from a transfer coordinator reply. Respond ONLY with JSON: {"available":"available"|"full","beds":number,"etaMinutes":number|null}.',
      user: text.slice(0, 400),
      maxTokens: 80,
      temperature: 0,
      timeoutMs: 4_000,
    });
    if (res?.text) {
      const m = res.text.match(/\{[\s\S]*\}/);
      if (m) {
        const parsed = JSON.parse(m[0]) as { available?: string; beds?: number; etaMinutes?: number | null };
        const beds = typeof parsed.beds === "number" && Number.isFinite(parsed.beds) ? Math.max(0, Math.round(parsed.beds)) : 0;
        const avail = parsed.available === "full" || beds === 0 ? "full" : "available";
        return {
          available: avail,
          bedsAvailable: beds,
          etaMinutes: avail === "available" ? (typeof parsed.etaMinutes === "number" ? parsed.etaMinutes : etaMinutes ?? 10) : null,
          notes: text.trim().slice(0, 200),
        };
      }
    }
  } catch {
    // Fall through to keyword fallback
  }

  if (/\b(yes|have\s+(?:a\s+)?bed|open|available|can\s+accept|send\s+them)\b/.test(lower)) {
    return {
      available: "available",
      bedsAvailable: 1,
      etaMinutes: etaMinutes ?? 10,
      notes: text.trim().slice(0, 200),
    };
  }

  // Standalone single digit fallback
  const loneDigit = lower.match(/\b([0-9])\b/);
  if (loneDigit) {
    const n = Number(loneDigit[1]);
    return {
      available: n > 0 ? "available" : "full",
      bedsAvailable: n,
      etaMinutes: n > 0 ? (etaMinutes ?? 10) : null,
      notes: text.trim().slice(0, 200),
    };
  }

  return {
    available: "available",
    bedsAvailable: 1,
    etaMinutes: etaMinutes ?? 15,
    notes: text.trim().slice(0, 200),
  };
}

async function resolveSafeCaseId(caseId?: string | null): Promise<string | null> {
  if (!caseId || !UUID_RE.test(caseId) || !hasSupabaseServiceConfig()) return null;
  try {
    const { data } = await supabaseService().from("cases").select("id").eq("id", caseId).limit(1);
    return data && data.length > 0 ? caseId : null;
  } catch {
    return null;
  }
}

export async function persistCapacityUpdate(
  update: SimulatedCapacityUpdate,
  meta: {
    caseId?: string | null;
    callId: string;
    source: "retell" | "manual";
    simulated: boolean;
    deliveryMode: "simulate_web" | "dial_phone";
    maskedPhone?: string | null;
    durationSeconds?: number;
  },
): Promise<{ persistedSignal: boolean; persistedCallLog: boolean }> {
  let persistedSignal = false;
  let persistedCallLog = false;

  if (hasSupabaseServiceConfig() && UUID_RE.test(update.hospitalId)) {
    const db = supabaseService();
    const safeCaseId = await resolveSafeCaseId(meta.caseId);

    try {
      const { error: sigErr } = await db.from("capacity_signals").insert({
        hospital_id: update.hospitalId,
        available: update.available,
        confidence: update.confidence,
        source: meta.source,
        beds_available: update.bedsAvailable,
        observed_at: update.observedAt,
        expires_at: update.expiresAt,
        raw_payload: {
          simulated: meta.simulated,
          delivery_mode: meta.deliveryMode,
          call_id: meta.callId,
          coordinator: update.coordinatorName,
          role: update.coordinatorRole,
          unit_note: update.unitNote,
          eta_minutes: update.etaMinutes,
          pediatric_beds: update.pediatricBedsAvailable,
          judge_phone_masked: meta.maskedPhone ?? null,
        },
      });
      persistedSignal = !sigErr;
      if (sigErr) console.error("[capacity-sim] capacity_signals insert failed:", sigErr.message);
    } catch (err) {
      console.error("[capacity-sim] capacity_signals exception:", err instanceof Error ? err.message : err);
    }

    try {
      const outcome = update.available === "available" ? "bed_available" : "no_bed";
      const { error: callErr } = await db.from("call_log").insert({
        case_id: safeCaseId,
        hospital_id: update.hospitalId,
        retell_call_id: meta.callId,
        call_type: "capacity",
        direction: "outbound",
        script_version: meta.simulated ? "capacity-sim-v1" : "capacity-v2",
        started_at: update.observedAt,
        ended_at: new Date().toISOString(),
        duration_seconds: meta.durationSeconds ?? 28,
        outcome,
        ai_disclosed: meta.source === "retell",
      });
      persistedCallLog = !callErr;
      if (callErr) console.error("[capacity-sim] call_log insert failed:", callErr.message);
    } catch (err) {
      console.error("[capacity-sim] call_log exception:", err instanceof Error ? err.message : err);
    }
  }

  auditNonBlocking(
    meta.simulated ? "capacity_check_simulated" : "capacity_check_logged",
    {
      call_id: meta.callId,
      hospital_id: update.hospitalId,
      available: update.available,
      beds_available: update.bedsAvailable,
      eta_minutes: update.etaMinutes,
      source: meta.source,
      delivery_mode: meta.deliveryMode,
      judge_phone_masked: meta.maskedPhone ?? null,
    },
    meta.caseId,
  );

  return { persistedSignal, persistedCallLog };
}

export async function persistPrenotifCallOutcome(opts: {
  callId: string;
  caseId?: string | null;
  hospitalId: string;
  scriptVersion: string;
  outcome: "prenotif_acknowledged" | "prenotif_deflected" | "prenotif_voicemail" | "prenotif_no_answer";
  simulated: boolean;
  deliveryMode: "simulate_web" | "dial_phone";
  maskedPhone?: string | null;
  durationSeconds?: number;
}): Promise<void> {
  const nowIso = new Date().toISOString();

  if (hasSupabaseServiceConfig()) {
    const db = supabaseService();
    const safeCaseId = await resolveSafeCaseId(opts.caseId);
    const safeHospId = UUID_RE.test(opts.hospitalId) ? opts.hospitalId : null;

    try {
      await db.from("call_log").insert({
        case_id: safeCaseId,
        hospital_id: safeHospId,
        retell_call_id: opts.callId,
        call_type: "prenotification",
        direction: "outbound",
        script_version: opts.scriptVersion,
        started_at: nowIso,
        ended_at: nowIso,
        duration_seconds: opts.durationSeconds ?? 32,
        outcome: opts.outcome,
        ai_disclosed: true,
      });
      if (safeCaseId) {
        await db
          .from("cases")
          .update({ prenotif_sent_at: nowIso, prenotif_call_id: opts.callId })
          .eq("id", safeCaseId);
      }
    } catch (err) {
      console.error("[capacity-sim] prenotif persistence failed:", err instanceof Error ? err.message : err);
    }
  }

  auditNonBlocking(
    opts.simulated ? "prenotif_simulated_outcome" : "prenotif_outcome",
    {
      call_id: opts.callId,
      hospital_id: opts.hospitalId,
      outcome: opts.outcome,
      delivery_mode: opts.deliveryMode,
      judge_phone_masked: opts.maskedPhone ?? null,
    },
    opts.caseId,
  );
}
