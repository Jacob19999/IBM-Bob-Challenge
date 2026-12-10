import {
  CaseInputSchema,
  type CaseInput,
  type CapabilityTag,
  type ScoreBreakdown,
  type ScoreBreakdownItem,
} from "@triaggent/shared";
import type { CriteriaPack, CandidateContext } from "@triaggent/routing-engine";
import { evaluateBurnDecision, evaluateCase, uniqueRequiredTags } from "./rules.js";
import { claudeReasoningPass, graniteReasoningPass } from "./claude-reasoning.js";

// Scoring weights applied on top of rule hits.
const CAP_TAG_WEIGHTS: Partial<Record<CapabilityTag, number>> = {
  aba_verified_burn: 10,
  pediatric_burn: 6,
  level_1_trauma: 4,
  hems_landing_zone: 2,
};

const CAP_TAG_LABELS: Partial<Record<CapabilityTag, string>> = {
  aba_verified_burn: "ABA Verified Burn Center",
  pediatric_burn: "Pediatric Burn Center",
  level_1_trauma: "Level 1 Trauma Center",
  hems_landing_zone: "HEMS Landing Zone",
};

const RULE_LABELS: Record<string, string> = {
  "tbsa_>40": "TBSA >40% critical burn",
  "tbsa_20_40": "TBSA 20–40% high-priority",
  "tbsa_10_20": "TBSA 10–20% ABA threshold",
  "tbsa_<10": "TBSA <10% sub-threshold",
  full_thickness_burn: "Full-thickness (3rd degree) burn",
  high_risk_region: "High-risk anatomic region",
  chemical_burn: "Chemical burn mechanism",
  low_voltage_electrical: "Low-voltage electrical (<1000V)",
  electrical_burn: "High-voltage electrical / lightning",
  inhalation_mechanism: "Inhalation mechanism",
  inhalation_injury: "Suspected inhalation injury / airway",
  pediatric: "Pediatric patient (<18 yrs)",
  trauma_dominant: "Concomitant trauma-dominant",
  comorbidities: "Significant comorbidities",
  poorly_controlled_pain: "Poorly controlled burn pain",
};

function computeScoreBreakdown(caseInput: CaseInput, candidate: CandidateContext): ScoreBreakdown {
  const have = new Set(candidate.capabilities);
  const items: ScoreBreakdownItem[] = [];
  let rulePoints = 0;
  let capabilityPoints = 0;
  let penaltyPoints = 0;

  const hits = evaluateCase(caseInput);
  for (const hit of hits) {
    if (!hit.tag) continue;
    const matched = have.has(hit.tag);
    if (matched) rulePoints += hit.weight;
    items.push({
      label: RULE_LABELS[hit.rule] ?? hit.rule.replace(/_/g, " "),
      tag: hit.tag,
      points: matched ? hit.weight : 0,
      category: "clinical_rule",
      matched,
      rationale: matched
        ? hit.rationale
        : `${hit.rationale} (center lacks ${CAP_TAG_LABELS[hit.tag] ?? hit.tag})`,
    });
  }

  for (const [tag, weight] of Object.entries(CAP_TAG_WEIGHTS) as Array<[CapabilityTag, number]>) {
    const matched = have.has(tag);
    if (matched) capabilityPoints += weight;
    items.push({
      label: CAP_TAG_LABELS[tag] ?? tag.replace(/_/g, " "),
      tag,
      points: matched ? weight : 0,
      category: "facility_capability",
      matched,
    });
  }

  if (caseInput.ageYears < 18 && !have.has("pediatric_burn")) {
    penaltyPoints -= 3;
    items.push({
      label: "Pediatric center gap",
      tag: "pediatric_burn",
      points: -3,
      category: "penalty",
      matched: true,
      rationale: "Non-pediatric burn center receives −3 weighting for pediatric (<18 yr) patient.",
    });
  }

  return {
    total: rulePoints + capabilityPoints + penaltyPoints,
    rulePoints,
    capabilityPoints,
    penaltyPoints,
    items,
  };
}

export const burnPack: CriteriaPack<CaseInput> = {
  specialty: "burn",
  version: "0.2.0",

  validate(input) {
    return CaseInputSchema.parse(input);
  },

  requiredCapabilities(caseInput) {
    const decision = evaluateBurnDecision(caseInput);
    if (decision.routePolicy === "trauma_first_then_burn_center") {
      // Primary first-leg candidates must hold Level 1 trauma capability.
      return ["level_1_trauma"];
    }
    const hits = evaluateCase(caseInput);
    const tags = uniqueRequiredTags(hits);
    // Always require ABA verification as the floor for a burn case.
    if (!tags.includes("aba_verified_burn")) tags.push("aba_verified_burn");
    // Pediatric age always prefers pediatric burn.
    if (caseInput.ageYears < 18 && !tags.includes("pediatric_burn")) tags.push("pediatric_burn");
    return tags;
  },

  score(caseInput, candidate: CandidateContext) {
    return computeScoreBreakdown(caseInput, candidate).total;
  },

  scoreBreakdown(caseInput, candidate: CandidateContext) {
    return computeScoreBreakdown(caseInput, candidate);
  },

  reasoning(caseInput, candidate: CandidateContext) {
    const hits = evaluateCase(caseInput);
    const have = new Set(candidate.capabilities);
    const satisfied = hits.filter((h) => h.tag && have.has(h.tag));
    const unmet = hits.filter((h) => h.tag && !have.has(h.tag));

    const lines: string[] = [];
    lines.push(`${candidate.name} — ${candidate.distanceMiles.toFixed(1)} mi from scene.`);
    lines.push(`Capabilities: ${candidate.capabilities.join(", ") || "none recorded"}.`);

    if (satisfied.length) {
      lines.push("Matches:");
      for (const h of satisfied) lines.push(`  • ${h.rationale}`);
    }
    if (unmet.length) {
      lines.push("Gaps:");
      for (const h of unmet) lines.push(`  • ${h.rationale} (center lacks ${h.tag})`);
    }

    return lines.join("\n");
  },

  async enrichReasoning(caseInput, candidates: CandidateContext[]) {
    return claudeReasoningPass(caseInput, candidates);
  },
};

export default burnPack;
export { evaluateBurnDecision, evaluateCase, uniqueRequiredTags, classifyAbaCriteria } from "./rules.js";
export { claudeReasoningPass, graniteReasoningPass } from "./claude-reasoning.js";
export { ABA_CRITERIA_GROUNDING } from "./grounding.js";
