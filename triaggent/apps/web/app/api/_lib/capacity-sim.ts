// Server-only module: realistic hospital-answering call simulation &
// randomized bed capacity updates across all hospital tiers, plus Supabase persistence.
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

export type HospitalTierKey = "burn" | "peds" | "l1" | "l2" | "l3" | "l4_l5" | "cah" | "ed";

export interface HospitalTierProfile {
  tierKey: HospitalTierKey;
  tierLabel: string;
  unitName: string;
  bedTypeLabel: string;
  bedUnitSingular: string;
  bedUnitPlural: string;
  defaultMaxOpen: number;
  coordinators: ReadonlyArray<HospitalCoordinatorPersona>;
  availableNotes: ReadonlyArray<string>;
  tightNotes: ReadonlyArray<string>;
  fullNotes: ReadonlyArray<string>;
}

export interface HospitalSimContext {
  hospitalId: string;
  resolvedUuid: string | null;
  name: string;
  city: string | null;
  state: string | null;
  bedsBurn: number | null;
  bedsTotal: number | null;
  pediatricCapable: boolean;
  abaVerified: boolean;
  capabilities: string[];
  tierProfile: HospitalTierProfile;
}

export interface HospitalCoordinatorPersona {
  name: string;
  role: string;
}

export interface SimulatedCapacityUpdate {
  hospitalId: string;
  hospitalName: string;
  tierLabel?: string;
  bedTypeLabel?: string;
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

const OFFLINE_SLUG_TO_UUID: Record<string, string> = {
  "mn-hennepin-burn": "ef703075-df7f-489f-87aa-b0dc3ca59eee",
  "mn-regions-burn": "0ccff013-5dfb-4ef9-8150-7615c81b1f1d",
  "mn-miller-dwan": "e0d43478-20e6-4b50-8445-e1b987c51a44",
  "mn-mayo-saintmarys": "d44f77e3-c648-4050-88dd-ebfa48a14ccb",
  "mn-childrens-mpls": "bc1db8bc-b3fd-4b35-b6cd-767c8b3fc483",
};

const TIER_PROFILES: Record<HospitalTierKey, HospitalTierProfile> = {
  burn: {
    tierKey: "burn",
    tierLabel: "ABA Verified Burn Center",
    unitName: "Burn ICU",
    bedTypeLabel: "Burn ICU beds",
    bedUnitSingular: "burn bed",
    bedUnitPlural: "burn beds",
    defaultMaxOpen: 6,
    coordinators: [
      { name: "Sarah", role: "Burn ICU Charge RN" },
      { name: "Marcus", role: "Burn Transfer Coordinator" },
      { name: "Elena", role: "Burn Unit Charge Nurse" },
      { name: "Priya", role: "Burn Trauma Charge RN" },
    ],
    availableNotes: [
      "Burn ICU isolation rooms prepped; negative-pressure suite ready.",
      "Burn step-down and acute ICU beds open; burn attending on service.",
      "Open burn resuscitation bay with respiratory therapy standing by.",
      "Receiving burn team cleared for direct admission; helipad active.",
    ],
    tightNotes: [
      "One acute burn bed open immediately; second room turning over in 45 minutes.",
      "Single burn ICU bed currently open — recommend confirming quickly before shift surge.",
      "One monitored burn bed available now; OR/wound team on call.",
    ],
    fullNotes: [
      "All burn ICU and step-down beds currently occupied; on temporary burn diversion.",
      "Burn unit at 100% capacity with two incoming ground transfers; unable to accept right now.",
      "No open burn beds this shift; next expected discharge assessment in 3 hours.",
    ],
  },
  peds: {
    tierKey: "peds",
    tierLabel: "Pediatric Burn / PICU",
    unitName: "Pediatric Burn & PICU",
    bedTypeLabel: "Pediatric burn / PICU beds",
    bedUnitSingular: "pediatric burn bed",
    bedUnitPlural: "pediatric burn beds",
    defaultMaxOpen: 5,
    coordinators: [
      { name: "Hannah", role: "PICU Charge RN" },
      { name: "David", role: "Pediatric Access Coordinator" },
      { name: "Claire", role: "Pediatric Burn Charge Nurse" },
    ],
    availableNotes: [
      "PICU isolation room ready with pediatric airway and fluid resuscitation team.",
      "Pediatric burn bay open; child-life and pediatric surgery on standby.",
      "Open monitored pediatric ICU bed; helipad cleared for air transport.",
    ],
    tightNotes: [
      "One pediatric ICU bed open now; another step-down bed expected after rounds.",
      "Single PICU isolation bed open — notify pediatric transport team if confirming.",
    ],
    fullNotes: [
      "All PICU and pediatric burn beds occupied right now; on pediatric diversion.",
      "Pediatric ICU currently at full census; unable to accept an inpatient transfer.",
    ],
  },
  l1: {
    tierKey: "l1",
    tierLabel: "Level 1 Trauma Center",
    unitName: "Level 1 Trauma & Surgical ICU",
    bedTypeLabel: "Trauma ICU / stabilization beds",
    bedUnitSingular: "trauma ICU bed",
    bedUnitPlural: "trauma ICU beds",
    defaultMaxOpen: 6,
    coordinators: [
      { name: "Jordan", role: "Level 1 Transfer Center RN" },
      { name: "Marcus", role: "Trauma ICU Charge RN" },
      { name: "Rachel", role: "Access & Transfer Desk RN" },
    ],
    availableNotes: [
      "Trauma resuscitation bay and surgical ICU bed open; trauma surgery in-house 24/7.",
      "Level 1 trauma ICU bed cleared; airway and burn stabilization team ready.",
      "ICU capacity open for acute trauma/burn stabilization and staged burn transfer if needed.",
    ],
    tightNotes: [
      "One surgical ICU bed open now; trauma OR currently active so confirm promptly.",
      "Single trauma ICU bed remaining this shift; ED trauma bays open for initial stabilization.",
    ],
    fullNotes: [
      "Trauma ICU currently full across all surgical pods; on temporary ICU diversion.",
      "Zero open trauma ICU beds right now due to two simultaneous level-1 activations.",
    ],
  },
  l2: {
    tierKey: "l2",
    tierLabel: "Level 2 Trauma Center",
    unitName: "Critical Care & Trauma Unit",
    bedTypeLabel: "ICU / trauma stabilization beds",
    bedUnitSingular: "ICU bed",
    bedUnitPlural: "ICU beds",
    defaultMaxOpen: 5,
    coordinators: [
      { name: "Elena", role: "Critical Care Charge RN" },
      { name: "David", role: "Transfer Desk Coordinator" },
      { name: "Nora", role: "House Nursing Supervisor" },
    ],
    availableNotes: [
      "Mixed medical-surgical ICU bed open; emergency stabilization and airway team ready.",
      "Level 2 trauma bay open for acute resuscitation and initial burn stabilization.",
    ],
    tightNotes: [
      "One monitored ICU bed open right now; step-down beds full.",
      "Single critical care bed open — can stabilize immediately while coordinating definitive burn transfer.",
    ],
    fullNotes: [
      "All ICU beds occupied; ED stabilization only until a regional burn bed clears.",
      "Critical care unit at capacity; unable to accept inpatient ICU transfers at this hour.",
    ],
  },
  l3: {
    tierKey: "l3",
    tierLabel: "Level 3 Trauma Center",
    unitName: "ED Trauma & Stabilization",
    bedTypeLabel: "ED trauma / stabilization bays",
    bedUnitSingular: "stabilization bay",
    bedUnitPlural: "stabilization bays",
    defaultMaxOpen: 4,
    coordinators: [
      { name: "Tyler", role: "ED Charge RN" },
      { name: "Megan", role: "House Nursing Supervisor" },
      { name: "Kevin", role: "Bed Control RN" },
    ],
    availableNotes: [
      "Level 3 trauma bay open for airway stabilization, Parkland fluids, and outbound burn transfer prep.",
      "ED resuscitation bays clear; emergency physician and respiratory therapy available immediately.",
    ],
    tightNotes: [
      "One trauma stabilization bay open right now; high ED volume otherwise.",
      "Single monitored stabilization bay open — can initiate resuscitation and arrange definitive burn transfer.",
    ],
    fullNotes: [
      "All ED trauma and monitored bays currently occupied; divert to a higher-level trauma or burn center.",
      "ED at capacity with EMS holding; unable to accept inbound transfers right now.",
    ],
  },
  l4_l5: {
    tierKey: "l4_l5",
    tierLabel: "Level 4/5 Trauma Center",
    unitName: "Emergency Stabilization",
    bedTypeLabel: "ED stabilization bays",
    bedUnitSingular: "stabilization bay",
    bedUnitPlural: "stabilization bays",
    defaultMaxOpen: 3,
    coordinators: [
      { name: "Brenda", role: "ED Charge RN" },
      { name: "Sam", role: "Rural Trauma Nurse Lead" },
      { name: "Alicia", role: "Nursing Supervisor" },
    ],
    availableNotes: [
      "ED stabilization bay open for airway/IV access and fluid resuscitation prior to definitive burn center transfer.",
      "Trauma stabilization bay ready; helipad available for rapid outbound HEMS transfer.",
    ],
    tightNotes: [
      "One acute stabilization bay open now; limited inpatient telemetry so plan early burn transfer.",
      "Single resuscitation bay clear; emergency provider on duty for stabilization.",
    ],
    fullNotes: [
      "Both acute ED stabilization bays currently in use; recommend bypassing directly to a burn or Level 1/2 center.",
      "No open monitored bays at this moment.",
    ],
  },
  cah: {
    tierKey: "cah",
    tierLabel: "Critical Access Hospital",
    unitName: "CAH Emergency Stabilization",
    bedTypeLabel: "CAH ED stabilization bays",
    bedUnitSingular: "stabilization bay",
    bedUnitPlural: "stabilization bays",
    defaultMaxOpen: 2,
    coordinators: [
      { name: "Donna", role: "CAH ED Charge RN" },
      { name: "Greg", role: "Nursing Supervisor" },
      { name: "Lisa", role: "Rural ED Coordinator" },
    ],
    availableNotes: [
      "Critical Access ED stabilization bay open for airway protection and fluid initiation while awaiting HEMS/ground transfer.",
      "Acute bay clear; rural ED team ready to stabilize and package for burn center transport.",
    ],
    tightNotes: [
      "One ED stabilization bay open in our 25-bed Critical Access facility; no inpatient burn unit.",
      "Single resuscitation room open for immediate stabilization only.",
    ],
    fullNotes: [
      "All ED stabilization bays currently occupied; bypass directly to a regional trauma or burn center.",
      "CAH ED bays full right now; unable to receive.",
    ],
  },
  ed: {
    tierKey: "ed",
    tierLabel: "Community Emergency Dept",
    unitName: "Emergency Department",
    bedTypeLabel: "ED treatment / stabilization bays",
    bedUnitSingular: "ED bay",
    bedUnitPlural: "ED bays",
    defaultMaxOpen: 4,
    coordinators: [
      { name: "Alex", role: "ED Charge RN" },
      { name: "Taylor", role: "Bed Control RN" },
      { name: "Morgan", role: "ED Flow Coordinator" },
    ],
    availableNotes: [
      "Monitored ED resuscitation bay open for immediate stabilization and burn transfer coordination.",
      "Community ED acute care bay ready; airway and IV fluid team available.",
    ],
    tightNotes: [
      "One monitored ED bay open right now; waiting room busy.",
      "Single resuscitation room available for initial stabilization only.",
    ],
    fullNotes: [
      "Emergency department on temporary saturation diversion with zero open monitored bays.",
      "All acute ED bays currently occupied.",
    ],
  },
};

export function deriveHospitalTierProfile(capabilities: string[], name = ""): HospitalTierProfile {
  const caps = new Set(capabilities);
  const lower = name.toLowerCase();
  if (caps.has("aba_verified_burn") || lower.includes("burn center")) {
    return TIER_PROFILES.burn;
  }
  if (caps.has("pediatric_burn") || caps.has("pediatric_trauma_l1") || lower.includes("children")) {
    return TIER_PROFILES.peds;
  }
  if (caps.has("level_1_trauma")) return TIER_PROFILES.l1;
  if (caps.has("level_2_trauma") || caps.has("pediatric_trauma_l2")) return TIER_PROFILES.l2;
  if (caps.has("level_3_trauma") || caps.has("pediatric_trauma_l3")) return TIER_PROFILES.l3;
  if (caps.has("level_4_trauma") || caps.has("level_5_trauma")) return TIER_PROFILES.l4_l5;
  if (caps.has("critical_access") || lower.includes("critical access")) return TIER_PROFILES.cah;
  if (caps.has("emergency_department")) return TIER_PROFILES.ed;
  return TIER_PROFILES.burn;
}

export function pickCoordinatorPersona(profile: HospitalTierProfile = TIER_PROFILES.burn): HospitalCoordinatorPersona {
  return profile.coordinators[randomInt(0, profile.coordinators.length)]!;
}

/**
 * Resolves an incoming hospitalId (either a UUID or an offline slug like "mn-hennepin-burn")
 * to its real Supabase `hospitals.id` UUID when Supabase is configured.
 */
export async function resolveHospitalUuidByNameOrSlug(
  hospitalId?: string | null,
  hospitalName?: string | null,
): Promise<string | null> {
  if (hospitalId && UUID_RE.test(hospitalId)) return hospitalId;
  if (hospitalId && OFFLINE_SLUG_TO_UUID[hospitalId]) {
    return OFFLINE_SLUG_TO_UUID[hospitalId]!;
  }
  if (!hasSupabaseServiceConfig() || !hospitalName?.trim()) return null;
  try {
    const safe = hospitalName.trim().replace(/[%_]/g, (c) => `\\${c}`);
    const { data } = await supabaseService()
      .from("hospitals")
      .select("id")
      .ilike("name", safe)
      .limit(1);
    const id = (data?.[0] as { id?: string } | undefined)?.id;
    return id && UUID_RE.test(id) ? id : null;
  } catch {
    return null;
  }
}

export async function lookupHospitalContext(
  hospitalId: string,
  fallbackName?: string,
): Promise<HospitalSimContext> {
  const offlineById = OFFLINE_MN_HOSPITALS.find((h) => h.hospitalId === hospitalId);
  const resolvedUuid = await resolveHospitalUuidByNameOrSlug(
    hospitalId,
    fallbackName ?? offlineById?.name,
  );
  const queryId = resolvedUuid ?? (UUID_RE.test(hospitalId) ? hospitalId : null);

  if (hasSupabaseServiceConfig() && queryId) {
    try {
      const db = supabaseService();
      const [hospRes, capRes] = await Promise.all([
        db
          .from("hospitals")
          .select("id, name, city, state, beds_burn, beds_total, metadata")
          .eq("id", queryId)
          .maybeSingle(),
        db
          .from("hospital_capabilities")
          .select("capability_tag")
          .eq("hospital_id", queryId),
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
        const caps = (capRes.data ?? []).map((c: { capability_tag: string }) => c.capability_tag);
        const tags = new Set(caps);
        const name = fallbackName?.trim() || row.name;
        const tierProfile = deriveHospitalTierProfile(caps, name);
        return {
          hospitalId,
          resolvedUuid: row.id,
          name,
          city: row.city ?? null,
          state: row.state ?? null,
          bedsBurn: typeof row.beds_burn === "number" ? row.beds_burn : null,
          bedsTotal: typeof row.beds_total === "number" ? row.beds_total : null,
          pediatricCapable:
            tags.has("pediatric_burn") ||
            tags.has("pediatric_trauma_l1") ||
            tags.has("pediatric_trauma_l2"),
          abaVerified: tags.has("aba_verified_burn"),
          capabilities: caps,
          tierProfile,
        };
      }
    } catch {
      // Fall back cleanly below
    }
  }

  if (offlineById) {
    const caps = [...offlineById.capabilities];
    const name = fallbackName?.trim() || offlineById.name;
    return {
      hospitalId,
      resolvedUuid: OFFLINE_SLUG_TO_UUID[hospitalId] ?? null,
      name,
      city: offlineById.city,
      state: offlineById.state,
      bedsBurn: offlineById.bedsAvailable,
      bedsTotal: offlineById.bedsAvailable + 4,
      pediatricCapable: offlineById.capabilities.includes("pediatric_burn"),
      abaVerified: offlineById.capabilities.includes("aba_verified_burn"),
      capabilities: caps,
      tierProfile: deriveHospitalTierProfile(caps, name),
    };
  }

  const offlineMeta = getOfflineHospitalMetadata(hospitalId);
  const name = fallbackName?.trim() || "Receiving Hospital";
  return {
    hospitalId,
    resolvedUuid: null,
    name,
    city: null,
    state: null,
    bedsBurn: offlineMeta?.bedsAvailable ?? null,
    bedsTotal: null,
    pediatricCapable: false,
    abaVerified: false,
    capabilities: [],
    tierProfile: deriveHospitalTierProfile([], name),
  };
}

export function generateRealisticBedUpdate(opts: {
  context: HospitalSimContext;
  scenario?: CapacityScenario;
  coordinator?: HospitalCoordinatorPersona;
  previousBeds?: number | null;
}): SimulatedCapacityUpdate {
  const profile = opts.context.tierProfile;
  const persona = opts.coordinator ?? pickCoordinatorPersona(profile);
  const maxRealistic =
    opts.context.bedsBurn && opts.context.bedsBurn > 0
      ? Math.min(profile.defaultMaxOpen, Math.max(3, Math.round(opts.context.bedsBurn * 0.45)))
      : profile.defaultMaxOpen;

  let resolvedScenario: "available" | "tight" | "full";
  if (opts.scenario && opts.scenario !== "random") {
    resolvedScenario = opts.scenario;
  } else {
    const roll = randomInt(0, 100);
    if (roll < 65) resolvedScenario = "available";
    else if (roll < 85) resolvedScenario = "tight";
    else resolvedScenario = "full";
  }

  let bedsAvailable = 0;
  let available: "available" | "full" = "available";
  let etaMinutes: number | null = null;
  let confidence = 0.92;
  let unitNote = profile.availableNotes[randomInt(0, profile.availableNotes.length)]!;

  if (resolvedScenario === "available") {
    const low = Math.min(2, maxRealistic);
    bedsAvailable = randomInt(low, maxRealistic + 1);
    if (
      typeof opts.previousBeds === "number" &&
      bedsAvailable === opts.previousBeds &&
      maxRealistic >= 3
    ) {
      bedsAvailable = bedsAvailable >= maxRealistic ? bedsAvailable - 1 : bedsAvailable + 1;
    }
    etaMinutes = randomInt(1, 4) * 5;
    confidence = 0.92;
    unitNote = profile.availableNotes[randomInt(0, profile.availableNotes.length)]!;
  } else if (resolvedScenario === "tight") {
    bedsAvailable = 1;
    etaMinutes = randomInt(2, 5) * 5;
    confidence = 0.88;
    unitNote = profile.tightNotes[randomInt(0, profile.tightNotes.length)]!;
  } else {
    bedsAvailable = 0;
    available = "full";
    etaMinutes = null;
    confidence = 0.9;
    unitNote = profile.fullNotes[randomInt(0, profile.fullNotes.length)]!;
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
    tierLabel: profile.tierLabel,
    bedTypeLabel: profile.bedTypeLabel,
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

function deterministicHospitalReply(
  update: SimulatedCapacityUpdate,
  profile: HospitalTierProfile,
  patientCount = 1,
): string {
  if (update.available === "full" || update.bedsAvailable === 0) {
    return `${update.unitNote} Right now we have 0 open ${profile.bedUnitPlural} available, so we cannot accept a transfer at this moment.`;
  }
  const bedWord = update.bedsAvailable === 1 ? profile.bedUnitSingular : profile.bedUnitPlural;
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
      ? ` Our ${profile.unitName} team can give a formal acceptance decision in about ${update.etaMinutes} minutes.`
      : "";
  return `Yes, we currently have ${update.bedsAvailable} open ${bedWord}${pedsClause}. ${update.unitNote}${etaClause}${countNote}`;
}

export async function buildCapacityCheckupDialogue(opts: {
  context: HospitalSimContext;
  update: SimulatedCapacityUpdate;
  patientSummary?: string;
  patientCount?: number;
}): Promise<{ turns: SimulatedCallTurn[]; llmProvider: string }> {
  const { update, context } = opts;
  const profile = context.tierProfile;
  const pcount = opts.patientCount ?? 1;
  const hospitalLabel = `${update.coordinatorName} (${update.coordinatorRole} · ${update.hospitalName})`;

  const greetingTurn: SimulatedCallTurn = {
    speaker: "hospital",
    speakerLabel: hospitalLabel,
    text: `${update.hospitalName} transfer desk, ${update.coordinatorName} speaking. How can I help you?`,
  };

  const normalizedSummary = opts.patientSummary?.trim().replace(/\b(\d+)\s*yo\b/gi, "$1 year old");
  const caseClause = normalizedSummary
    ? ` We are routing ${pcount > 1 ? `${pcount} patients (${normalizedSummary})` : `a patient (${normalizedSummary})`}.`
    : pcount > 1
      ? ` We are checking capacity for ${pcount} burn patients.`
      : "";

  const agentAskTurn: SimulatedCallTurn = {
    speaker: "agent",
    speakerLabel: "Triaggent AI Capacity Agent",
    text: `Hi ${update.coordinatorName}, this is an automated AI agent calling via Triaggent on behalf of a referring physician. This call may be recorded.${caseClause} Do you currently have open ${profile.bedUnitPlural} in your ${profile.unitName}, how many are available, and what is your realistic ETA for an acceptance decision?`,
  };

  let hospitalReplyText = deterministicHospitalReply(update, profile, pcount);
  let llmProvider = "deterministic";

  try {
    const res = await graniteChat({
      system: `You are ${update.coordinatorName}, ${update.coordinatorRole} at ${update.hospitalName} (${profile.tierLabel}), answering a brief phone capacity check from an automated medical triage agent.
Speak naturally in 2-3 concise spoken sentences.
HARD CONSTRAINTS:
- You MUST state the exact open count for ${profile.bedTypeLabel} as the numeral "${update.bedsAvailable}".
- Status is "${update.available}" (${update.bedsAvailable === 0 ? "full / no beds" : "open capacity available"}).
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

  const unitWord = update.bedsAvailable === 1 ? profile.bedUnitSingular : profile.bedUnitPlural;
  const agentConfirmTurn: SimulatedCallTurn =
    update.available === "full" || update.bedsAvailable === 0
      ? {
          speaker: "agent",
          speakerLabel: "Triaggent AI Capacity Agent",
          text: `Understood, logging 0 open ${profile.bedUnitPlural} at ${update.hospitalName} and checking alternate centers. Thank you for the quick update, ${update.coordinatorName}.`,
        }
      : {
          speaker: "agent",
          speakerLabel: "Triaggent AI Capacity Agent",
          text: `Copy that — confirming ${update.bedsAvailable} open ${unitWord} at ${update.hospitalName}${typeof update.etaMinutes === "number" ? ` with an estimated ${update.etaMinutes}-minute decision window` : ""}. Updating the referring physician's routing board now. Thank you, ${update.coordinatorName}.`,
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
      text: "Yes, we heard the pre-notification and are alerting the receiving team now.",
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

/** Parses Retell's `"Agent: ...\nUser: ..."` transcript string into structured call turns. */
export function parseRetellTranscript(
  transcript: string | null | undefined,
  hospitalName: string,
): SimulatedCallTurn[] {
  if (!transcript || !transcript.trim()) return [];
  const lines = transcript.split(/\r?\n/);
  const turns: SimulatedCallTurn[] = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const m = /^(Agent|User):\s*(.*)$/i.exec(line);
    if (m) {
      const who = m[1]!.toLowerCase();
      const text = m[2]!.trim();
      if (!text) continue;
      turns.push({
        speaker: who === "agent" ? "agent" : "hospital",
        speakerLabel:
          who === "agent"
            ? "Triaggent AI Agent"
            : `${hospitalName} Respondent (Phone)`,
        text,
      });
    } else if (turns.length > 0) {
      turns[turns.length - 1]!.text += ` ${line}`;
    } else {
      turns.push({
        speaker: "hospital",
        speakerLabel: `${hospitalName} Transcript`,
        text: line,
      });
    }
  }
  return turns;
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

  let etaMinutes: number | null = null;
  const etaMatch = lower.match(/(\d{1,3})\s*(?:min|minute|minutes|m\b)/);
  if (etaMatch) {
    const val = Number(etaMatch[1]);
    if (Number.isFinite(val) && val > 0 && val <= 240) etaMinutes = val;
  } else if (/half\s*(?:an\s*)?hour|30\s*min/.test(lower)) {
    etaMinutes = 30;
  }

  if (/\b(full|no\s+beds?|zero\s+beds?|0\s+beds?|diversion|at\s+capacity|cannot\s+accept|can't\s+accept|none\s+open|no\s+bays?)\b/.test(lower)) {
    return {
      available: "full",
      bedsAvailable: 0,
      etaMinutes: null,
      notes: text.trim().slice(0, 200),
    };
  }

  const digitBedMatch = lower.match(/\b(\d{1,2})\s*(?:burn\s*|icu\s*|trauma\s*|ed\s*)?(?:beds?|bays?|rooms?|open|available)\b/);
  if (digitBedMatch) {
    const count = Number(digitBedMatch[1]);
    return {
      available: count > 0 ? "available" : "full",
      bedsAvailable: count,
      etaMinutes: count > 0 ? (etaMinutes ?? 10) : null,
      notes: text.trim().slice(0, 200),
    };
  }

  const wordBedMatch = lower.match(
    /\b(zero|none|one|two|three|four|five|six|seven|eight|nine|ten)\b/,
  );
  if (wordBedMatch && /\b(bed|beds|bay|bays|open|available|have|yes)\b/.test(lower)) {
    const count = WORD_NUMBERS[wordBedMatch[1]!] ?? 1;
    return {
      available: count > 0 ? "available" : "full",
      bedsAvailable: count,
      etaMinutes: count > 0 ? (etaMinutes ?? 10) : null,
      notes: text.trim().slice(0, 200),
    };
  }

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

  if (/\b(yes|have\s+(?:a\s+)?(?:bed|bay)|open|available|can\s+accept|send\s+them)\b/.test(lower)) {
    return {
      available: "available",
      bedsAvailable: 1,
      etaMinutes: etaMinutes ?? 10,
      notes: text.trim().slice(0, 200),
    };
  }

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

export interface CapacityCallDetail {
  etaMinutes: number | null;
  unitNote: string | null;
  coordinator: string | null;
  transcriptTurns: SimulatedCallTurn[];
}

/**
 * Extracts ETA, unit summary note, coordinator, and call transcript turns from
 * `capacity_signals.raw_payload`, falling back to `call_log.raw_webhook` in a
 * single batched query for live Retell calls whose transcript lives in webhook logs.
 */
export async function extractCapacityCallDetails(
  rows: Array<{
    hospitalId: string;
    hospitalName?: string;
    rawPayload?: Record<string, unknown> | null;
  }>,
): Promise<Map<string, CapacityCallDetail>> {
  const details = new Map<string, CapacityCallDetail>();
  const pendingCallIds = new Map<string, { hospitalId: string; hospitalName: string }>();

  for (const row of rows) {
    const rp = row.rawPayload ?? {};
    const etaRaw = rp.eta_minutes;
    const etaMinutes =
      typeof etaRaw === "number" && Number.isFinite(etaRaw)
        ? Math.max(0, Math.round(etaRaw))
        : null;
    const unitNote = typeof rp.unit_note === "string" && rp.unit_note.trim() ? rp.unit_note.trim() : null;
    const coordinator =
      typeof rp.coordinator === "string" && rp.coordinator.trim() ? rp.coordinator.trim() : null;

    const rawTurns = Array.isArray(rp.transcript_turns) ? rp.transcript_turns : [];
    const transcriptTurns: SimulatedCallTurn[] = rawTurns
      .filter(
        (t): t is SimulatedCallTurn =>
          Boolean(t) &&
          typeof t === "object" &&
          typeof (t as SimulatedCallTurn).text === "string" &&
          typeof (t as SimulatedCallTurn).speakerLabel === "string",
      )
      .map((t) => ({
        speaker:
          t.speaker === "hospital" || t.speaker === "clinician" ? t.speaker : "agent",
        speakerLabel: t.speakerLabel,
        text: t.text,
      }));

    details.set(row.hospitalId, { etaMinutes, unitNote, coordinator, transcriptTurns });

    const callId = typeof rp.call_id === "string" ? rp.call_id.trim() : "";
    if (callId && transcriptTurns.length === 0) {
      pendingCallIds.set(callId, {
        hospitalId: row.hospitalId,
        hospitalName: row.hospitalName ?? "Receiving Hospital",
      });
    }
  }

  if (pendingCallIds.size > 0 && hasSupabaseServiceConfig()) {
    try {
      const { data: logs } = await supabaseService()
        .from("call_log")
        .select("retell_call_id, raw_webhook")
        .in("retell_call_id", Array.from(pendingCallIds.keys()));
      for (const log of logs ?? []) {
        const callId = log.retell_call_id as string | null;
        if (!callId) continue;
        const target = pendingCallIds.get(callId);
        if (!target) continue;
        const existing = details.get(target.hospitalId);
        if (!existing) continue;
        const callObj = (log.raw_webhook as { call?: Record<string, unknown> } | null)?.call;
        if (!callObj) continue;
        const transcriptStr = typeof callObj.transcript === "string" ? callObj.transcript : null;
        const parsedTurns = parseRetellTranscript(transcriptStr, target.hospitalName);
        if (parsedTurns.length > 0) {
          existing.transcriptTurns = parsedTurns;
        }
        const analysis = callObj.call_analysis as Record<string, unknown> | undefined;
        if (!existing.unitNote && typeof analysis?.call_summary === "string" && analysis.call_summary.trim()) {
          existing.unitNote = analysis.call_summary.trim();
        }
        const custom = analysis?.custom_analysis_data as Record<string, unknown> | undefined;
        if (existing.etaMinutes === null && typeof custom?.eta_minutes === "number") {
          existing.etaMinutes = Math.max(0, Math.round(custom.eta_minutes));
        }
      }
    } catch {
      /* non-blocking: return what we extracted from raw_payload */
    }
  }

  return details;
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
    resolvedUuid?: string | null;
    turns?: SimulatedCallTurn[];
  },
): Promise<{ persistedSignal: boolean; persistedCallLog: boolean }> {
  let persistedSignal = false;
  let persistedCallLog = false;

  const hospitalUuid =
    meta.resolvedUuid ??
    (await resolveHospitalUuidByNameOrSlug(update.hospitalId, update.hospitalName));

  if (hasSupabaseServiceConfig() && hospitalUuid) {
    const db = supabaseService();
    const safeCaseId = await resolveSafeCaseId(meta.caseId);

    try {
      const { error: sigErr } = await db.from("capacity_signals").insert({
        hospital_id: hospitalUuid,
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
          tier_label: update.tierLabel ?? null,
          bed_type: update.bedTypeLabel ?? null,
          judge_phone_masked: meta.maskedPhone ?? null,
          transcript_turns: meta.turns ? meta.turns.slice(0, 30) : null,
        },
      });
      persistedSignal = !sigErr;
      if (sigErr) console.error("[capacity-sim] capacity_signals insert failed:", sigErr.message);
    } catch (err) {
      console.error("[capacity-sim] capacity_signals exception:", err instanceof Error ? err.message : err);
    }

    try {
      const outcome = update.available === "available" ? "bed_available" : "no_bed";
      const { error: callErr } = await db.from("call_log").upsert(
        {
          case_id: safeCaseId,
          hospital_id: hospitalUuid,
          retell_call_id: meta.callId,
          call_type: "capacity",
          direction: "outbound",
          script_version: meta.simulated ? "capacity-sim-v1" : "capacity-v2",
          started_at: update.observedAt,
          ended_at: new Date().toISOString(),
          duration_seconds: meta.durationSeconds ?? 28,
          outcome,
          ai_disclosed: meta.source === "retell",
        },
        { onConflict: "retell_call_id" },
      );
      persistedCallLog = !callErr;
      if (callErr) console.error("[capacity-sim] call_log upsert failed:", callErr.message);
    } catch (err) {
      console.error("[capacity-sim] call_log exception:", err instanceof Error ? err.message : err);
    }
  }

  auditNonBlocking(
    meta.simulated ? "capacity_check_simulated" : "capacity_check_logged",
    {
      call_id: meta.callId,
      hospital_id: hospitalUuid ?? update.hospitalId,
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
  hospitalName?: string;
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
    const safeHospId = await resolveHospitalUuidByNameOrSlug(opts.hospitalId, opts.hospitalName);

    try {
      await db.from("call_log").upsert(
        {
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
        },
        { onConflict: "retell_call_id" },
      );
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
