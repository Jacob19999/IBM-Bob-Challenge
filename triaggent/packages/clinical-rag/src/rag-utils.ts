import type { BurnDecision, CaseInput } from "@triaggent/shared";
import { evaluateBurnDecision } from "@triaggent/criteria-pack-burn";

// Pure helpers shared by chat, voice and vision surfaces. No Node built-ins.
export {
  countWords,
  numericTokens,
  shortSourceTitle,
  speakableQuoteSentence,
  speakUnits,
  splitSentences,
  toPlainSpeech,
  truncateWords,
} from "./text-utils.js";

export const CDS_DISCLAIMER =
  "Clinical Decision Support Reference (21st Century Cures Act §3060 Non-Device CDS) — Not autonomous medical diagnosis or treatment. Verify all actions against local EMS standing orders and Medical Control; final decisions rest with treating medical professionals.";

/** Autonomous-diagnosis phrasing prohibited by the §3060 non-device CDS guard. */
export const DIAGNOSTIC_PHRASE_RX =
  /\b(confirmed diagnosis|definitive diagnosis|patient is diagnosed with|ai diagnosis|is diagnosed with|we diagnose|diagnosis is confirmed)\b/i;

/**
 * Guard-neutral placeholder age used ONLY to run verifier safety guards when
 * no patient age is known (free-form chat / knowledge queries). 16 sits between
 * the pediatric (<14) and adult (>=18) formula guards so neither population
 * guard fires on population-agnostic reference questions. Never displayed,
 * never used for math (fluid math requires a real age + weight + TBSA).
 */
const GUARD_NEUTRAL_AGE = 16;

export function neutralBurnDecision(): BurnDecision {
  return {
    referralLevel: "immediate_consult_transfer_consideration",
    routePolicy: "direct_burn_center",
    transportUrgency: "urgent",
    requiredCapabilities: [],
    preferredFacilityType: "adult_burn",
    showPhysicianOverride: true,
    reasonCodes: [],
    summary: "No active case — general reference query (no routing decision computed).",
  };
}

export interface EffectiveCase {
  caseInput: CaseInput;
  burnDecision: BurnDecision;
  /** True when age, TBSA and mechanism are known (rule engine is meaningful). */
  hasClinicalCase: boolean;
}

/** Turn a full or partial case into something the verifier guards can run against. */
export function resolveEffectiveCase(
  partial?: Partial<CaseInput> | null,
  knownDecision?: BurnDecision,
): EffectiveCase {
  const p = partial ?? {};
  const hasClinicalCase =
    typeof p.ageYears === "number" &&
    typeof p.tbsaPercent === "number" &&
    (typeof p.mechanism === "string" || p.tbsaPercent > 0);
  const caseInput: CaseInput = {
    patientLocation: p.patientLocation ?? { lat: 0, lng: 0 },
    ageYears: typeof p.ageYears === "number" ? p.ageYears : GUARD_NEUTRAL_AGE,
    weightKg: typeof p.weightKg === "number" && p.weightKg > 0 ? p.weightKg : undefined,
    tbsaPercent: typeof p.tbsaPercent === "number" ? p.tbsaPercent : 0,
    mechanism: p.mechanism ?? "other",
    additionalMechanisms: (p.additionalMechanisms ?? []).filter((m) => m !== (p.mechanism ?? "other")),
    inhalationInjury: Boolean(p.inhalationInjury),
    comorbidities: p.comorbidities ?? [],
    notes: p.notes,
    burnDepth: p.burnDepth,
    burnRegions: p.burnRegions,
    electricalVoltage: p.electricalVoltage,
    inhalationSigns: p.inhalationSigns,
    poorlyControlledPain: p.poorlyControlledPain,
    concomitantTrauma: p.concomitantTrauma,
    traumaDominant: p.traumaDominant,
    specialRehabNeeds: p.specialRehabNeeds,
    transferOriginType: p.transferOriginType,
    chemicalAgent: p.chemicalAgent,
    patientCount: p.patientCount ?? 1,
    patients: undefined,
  };
  let burnDecision = knownDecision;
  if (!burnDecision) {
    burnDecision = hasClinicalCase ? evaluateBurnDecision(caseInput) : neutralBurnDecision();
  }
  return { caseInput, burnDecision, hasClinicalCase };
}

export function safeJsonObject(text: string): Record<string, unknown> | null {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const v = JSON.parse(m[0]) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
