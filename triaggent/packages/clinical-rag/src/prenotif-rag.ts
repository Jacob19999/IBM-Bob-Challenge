// CLIENT-SAFE: type-only imports + pure text helpers. Builds the deterministic
// PrenotifRagSummary from an already-verified ClinicalTriageBundle so the
// pre-notification preview and the spoken call match byte-for-byte.
import type { PrenotifRagSummary } from "@triaggent/shared";
import { shortSourceTitle, speakableQuoteSentence } from "./text-utils.js";
import type { ClinicalTriageBundle, VerifiedClaim } from "./types.js";

const NEGATION_RX = /\b(do not|don't|never|avoid|not|no|should not|must not)\b/i;
const UNSPEAKABLE_RX = /[<>=|{}]|\bx\s*\d|\d\s*x\b|_{2,}/i;

function firstSpeakable(claims: VerifiedClaim[], opts: { requireNegation?: boolean; maxWords: number }): { text: string; docTitle: string } | null {
  for (const c of claims) {
    if (c.status !== "supported") continue;
    const span = c.verifiedSpans[0];
    if (!span) continue;
    const s = speakableQuoteSentence(span.quote, opts.maxWords);
    if (!s || UNSPEAKABLE_RX.test(s)) continue;
    if (opts.requireNegation && !NEGATION_RX.test(s)) continue;
    return { text: s.replace(/[.!?]+$/, ""), docTitle: span.docTitle };
  }
  return null;
}

export interface PrenotifRagContext {
  inhalationInjury?: boolean;
  chemicalAgent?: string | null;
  /** Leg-1 Level 1 trauma center name when the route policy is trauma-first. */
  stagedTraumaLeg1?: string | null;
}

export function buildPrenotifRagSummary(
  triage: ClinicalTriageBundle,
  ctx: PrenotifRagContext = {},
): PrenotifRagSummary {
  const r = triage.fluidReceipt;
  // verifiedSourceTitles[0] is spoken as the fluid-rate source, so it may only
  // ever be the passage the AST formula was quoted from.
  const titles: string[] = [];
  const addTitle = (t?: string) => {
    if (!t) return;
    const s = shortSourceTitle(t);
    if (s && !titles.includes(s)) titles.push(s);
  };
  let fluidRateMlHr: number | null = null;
  if (r.status === "verified_computed" && typeof r.first8hRateMlHr === "number") {
    fluidRateMlHr = r.first8hRateMlHr;
    const p = r.formulaSourceNum ? triage.snapshot.passages.find((x) => x.sourceNum === r.formulaSourceNum) : undefined;
    addTitle(p?.doc_title);
  }

  const airwayFlag =
    Boolean(ctx.inhalationInjury) ||
    triage.burnDecision.reasonCodes.some((c) => /inhal|airway/i.test(c)) ||
    triage.redFlagPrompts.some((c) => c.status === "supported" && c.category === "airway");

  let chemicalAgentProtocol: string | null = null;
  const chemical = Boolean(ctx.chemicalAgent) || triage.burnDecision.reasonCodes.some((c) => /chem/i.test(c));
  if (chemical) {
    const decon = firstSpeakable(
      [...triage.stabilizationProcedures, ...triage.contraindications].filter((c) => c.category === "mechanism_decon"),
      { maxWords: 22 },
    );
    const agent = ctx.chemicalAgent?.trim();
    if (decon) {
      chemicalAgentProtocol = `${agent ? `${agent}; ` : ""}${decon.text}`;
      addTitle(decon.docTitle);
    } else if (agent) {
      chemicalAgentProtocol = `${agent}; decontamination status to be confirmed on arrival`;
    }
  }

  const dnd = firstSpeakable(triage.contraindications, { requireNegation: true, maxWords: 20 });
  if (dnd) addTitle(dnd.docTitle);
  const formulaTitle =
    fluidRateMlHr !== null && r.formulaSourceNum
      ? triage.snapshot.passages.find((x) => x.sourceNum === r.formulaSourceNum)?.doc_title
      : undefined;
  const verifiedSourceTitles = fluidRateMlHr !== null && !formulaTitle ? [] : titles.slice(0, 3);

  return {
    routePolicy: triage.burnDecision.routePolicy,
    fluidRateMlHr,
    weightPending: r.status === "abstained_missing_weight",
    airwayAlert: airwayFlag ? "Suspected airway involvement; prepare early airway team" : null,
    chemicalAgentProtocol,
    stagedTraumaLeg1:
      triage.burnDecision.routePolicy === "trauma_first_then_burn_center" ? ctx.stagedTraumaLeg1 ?? null : null,
    topContraindication: dnd?.text ?? null,
    verifiedSourceTitles,
  };
}
