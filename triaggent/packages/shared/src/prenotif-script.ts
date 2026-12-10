import type { Mechanism, RoutePolicy } from "./types.js";

// Pure template used to generate the pre-notification brief read aloud to a
// receiving hospital. Lives in @triaggent/shared (not voice-agents) so the
// client-side preview can import it without dragging in AWS SDK / Supabase /
// Anthropic deps that voice-agents ships. The server's /prenotify handler
// imports the same function so what the physician previews is byte-identical
// to what ElevenLabs synthesizes.

// Verified clinical handoff summary extracted deterministically (NO LLM) from
// a verified ClinicalTriageBundle. Client-safe: plain structured fields only.
export interface PrenotifRagSummary {
  routePolicy?: RoutePolicy;
  /** AST-verified hours 0–8 Lactated Ringer's rate; null when withheld. */
  fluidRateMlHr?: number | null;
  weightPending?: boolean;
  airwayAlert?: string | null;
  chemicalAgentProtocol?: string | null;
  stagedTraumaLeg1?: string | null;
  topContraindication?: string | null;
  verifiedSourceTitles?: string[];
}

export const PRENOTIF_AIRWAY_ALERT = "Suspected airway involvement; prepare early airway team";
const CHEM_PENDING_TAIL = "decontamination status to be confirmed on arrival";
const ROUTE_POLICIES: RoutePolicy[] = [
  "local_treat_and_consult",
  "direct_burn_center",
  "stabilize_local_then_burn_center",
  "trauma_first_then_burn_center",
];

/**
 * Corpus-free sanitizer for a client-supplied RAG summary (used where the
 * verified corpus is not available, e.g. the AWS Lambda pre-notify handler).
 * Keeps only structured, non-free-text fields: numbers, enums, the fixed
 * airway alert, a character-filtered staged leg name and the fixed
 * chemical-pending clause. Free-text quotes and source titles are dropped
 * because they cannot be verified against the corpus here.
 */
export function sanitizeRagSummaryStructural(raw: unknown): PrenotifRagSummary | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const rate =
    typeof r.fluidRateMlHr === "number" && Number.isFinite(r.fluidRateMlHr) && r.fluidRateMlHr > 0 && r.fluidRateMlHr < 5000
      ? Math.round(r.fluidRateMlHr)
      : null;
  let chemical: string | null = null;
  if (typeof r.chemicalAgentProtocol === "string" && r.chemicalAgentProtocol.endsWith(`; ${CHEM_PENDING_TAIL}`)) {
    const agent = r.chemicalAgentProtocol.slice(0, -(CHEM_PENDING_TAIL.length + 2)).replace(/[^A-Za-z0-9 ()%.,-]/g, "").trim().slice(0, 60);
    if (agent) chemical = `${agent}; ${CHEM_PENDING_TAIL}`;
  }
  return {
    routePolicy: ROUTE_POLICIES.includes(r.routePolicy as RoutePolicy) ? (r.routePolicy as RoutePolicy) : undefined,
    fluidRateMlHr: rate,
    weightPending: rate === null && r.weightPending === true,
    airwayAlert: r.airwayAlert === PRENOTIF_AIRWAY_ALERT ? PRENOTIF_AIRWAY_ALERT : null,
    chemicalAgentProtocol: chemical,
    stagedTraumaLeg1:
      typeof r.stagedTraumaLeg1 === "string" ? r.stagedTraumaLeg1.replace(/[^A-Za-z0-9 '&().,-]/g, "").trim().slice(0, 80) || null : null,
    topContraindication: null,
    verifiedSourceTitles: [],
  };
}

export interface PrenotifCaseFields {
  ageYears: number;
  tbsaPercent: number;
  mechanism: Mechanism;
  additionalMechanisms?: Mechanism[] | null;
  inhalationInjury: boolean;
  ragSummary?: PrenotifRagSummary;
}

/** Collapse whitespace, strip control chars and cap length for spoken clauses. */
function clauseText(s: string | null | undefined, max = 140): string | null {
  if (typeof s !== "string") return null;
  const cleaned = s.replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().replace(/[.;,:\s]+$/, "");
  if (!cleaned) return null;
  return cleaned.length > max ? `${cleaned.slice(0, max).replace(/\s+\S*$/, "")}` : cleaned;
}

/**
 * Deterministic verified-handoff clauses appended to the pre-notification.
 * Every value comes from the verified triage bundle (AST math receipt, rule
 * engine route policy, gate-admitted contraindication) — nothing is generated.
 */
export function renderRagHandoffClauses(r: PrenotifRagSummary | undefined): string[] {
  if (!r) return [];
  const out: string[] = [];
  const source = clauseText(r.verifiedSourceTitles?.[0], 80);
  if (typeof r.fluidRateMlHr === "number" && Number.isFinite(r.fluidRateMlHr) && r.fluidRateMlHr > 0) {
    out.push(
      `Verified guidance: Lactated Ringer's started at ${Math.round(r.fluidRateMlHr)} milliliters per hour${source ? ` per ${source}` : ""}.`,
    );
  } else if (r.weightPending) {
    out.push("Patient weight pending exam confirmation; calculated fluid rate withheld.");
  }
  const airway = clauseText(r.airwayAlert);
  if (airway) out.push(`${airway}.`);
  const chem = clauseText(r.chemicalAgentProtocol);
  if (chem) out.push(`Chemical exposure: ${chem}.`);
  if (r.routePolicy === "trauma_first_then_burn_center") {
    const leg1 = clauseText(r.stagedTraumaLeg1, 80);
    out.push(`Route policy: Level 1 trauma stabilization prior to burn transfer${leg1 ? ` at ${leg1}` : ""}.`);
  }
  const dnd = clauseText(r.topContraindication);
  if (dnd) out.push(`Verified caution: ${dnd}.`);
  return out;
}

export interface PrenotifHospital {
  name: string;
  transportMinutes: number;
  transportMode: "ground" | "air";
  // Per-hospital transfer protocol, scraped from the receiving facility's
  // public burn-center page (see scripts/scrape-regions-burn.ts). Only
  // populated for hospitals we've scraped; absent for all others so the
  // baseline script is unchanged.
  transferProtocol?: PrenotifTransferProtocol;
}

export interface PrenotifTransferProtocol {
  acceptsCriteria?: string;
  requiredFields?: string[];
  sourceUrl?: string;
}

function renderTransferProtocol(h: PrenotifHospital): string | null {
  const p = h.transferProtocol;
  if (!p) return null;
  const parts: string[] = [];
  if (p.acceptsCriteria && p.acceptsCriteria.trim().length > 0) {
    parts.push(`${h.name} transfer criteria: ${p.acceptsCriteria.trim()}`);
  }
  if (p.requiredFields && p.requiredFields.length > 0) {
    parts.push(`Please be ready to receive the following handoff details: ${p.requiredFields.join(", ")}.`);
  }
  return parts.length > 0 ? parts.join(" ") : null;
}

export const PRENOTIF_SCRIPT_VERSION = "prenotification-v2-rag";

export function buildPrenotifScript(
  c: PrenotifCaseFields,
  h: PrenotifHospital,
  referring: string,
): string {
  const extras = (c.additionalMechanisms ?? []).filter((m) => m !== c.mechanism);
  const mechanismPhrase =
    extras.length > 0
      ? `${c.mechanism} mechanism with concurrent ${extras.join(" and ")}`
      : `${c.mechanism} mechanism`;
  const airway = c.inhalationInjury
    ? "Airway involvement suspected."
    : "Airway currently patent.";
  const eta = `${h.transportMinutes} minutes by ${h.transportMode}`;
  const protocol = renderTransferProtocol(h);
  return [
    `This is an automated pre-notification from ${referring} via Triaggent.`,
    `Incoming burn patient: ${c.ageYears} year old, ${c.tbsaPercent} percent total body surface area, ${mechanismPhrase}.`,
    airway,
    `Estimated time of arrival approximately ${eta}.`,
    ...renderRagHandoffClauses(c.ragSummary),
    ...(protocol ? [protocol] : []),
    `Please prepare to receive. A physician will follow up directly with full clinical handoff. End of pre-notification.`,
  ].join(" ");
}

// Mass-casualty variant: a single pre-notification read aloud to one
// receiving hospital listing every patient being routed to that hospital
// from the same incident, with the scene total so the nurse understands
// whether this is an isolated inflow or an MCI response (impacts surge
// decisions — call in extra staff, open a second bay). Patients going to
// *other* hospitals from the same incident are only referenced in
// aggregate via sceneTotalPatients.
export function buildCohortPrenotifScript(
  patients: PrenotifCaseFields[],
  h: PrenotifHospital,
  referring: string,
  sceneTotalPatients: number,
): string {
  if (patients.length === 0) {
    throw new Error("buildCohortPrenotifScript requires at least one patient");
  }
  if (patients.length === 1 && sceneTotalPatients <= 1) {
    return buildPrenotifScript(patients[0]!, h, referring);
  }
  const hereCount = patients.length;
  const patientSentences = patients.map((p, i) => {
    const extras = (p.additionalMechanisms ?? []).filter((m) => m !== p.mechanism);
    const mechanismPhrase =
      extras.length > 0
        ? `${p.mechanism} mechanism with concurrent ${extras.join(" and ")}`
        : `${p.mechanism} mechanism`;
    const airway = p.inhalationInjury
      ? "airway involvement suspected"
      : "airway patent";
    const rag = renderRagHandoffClauses(p.ragSummary);
    return [
      `Patient ${i + 1}: ${p.ageYears} year old, ${p.tbsaPercent} percent total body surface area, ${mechanismPhrase}, ${airway}.`,
      ...rag,
    ].join(" ");
  });
  const eta = `${h.transportMinutes} minutes by ${h.transportMode}`;
  const hereNoun = hereCount === 1 ? "1 patient" : `${hereCount} patients`;
  const sceneLine =
    sceneTotalPatients > hereCount
      ? `Mass-casualty incident — ${sceneTotalPatients} total patients, ${hereCount} routed to your facility.`
      : `Mass-casualty incident — ${sceneTotalPatients} total patients, all routed to your facility.`;
  const protocol = renderTransferProtocol(h);
  return [
    `This is an automated pre-notification from ${referring} via Triaggent.`,
    sceneLine,
    ...patientSentences,
    `Estimated time of arrival approximately ${eta} for all ${hereNoun}.`,
    ...(protocol ? [protocol] : []),
    `Please prepare to receive ${hereNoun}. A physician will follow up directly with full clinical handoff. End of pre-notification.`,
  ].join(" ");
}
