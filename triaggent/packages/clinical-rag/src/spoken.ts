import { cautionPhrasing } from "./chat-prose.js";
import type { BurnDecision } from "@triaggent/shared";
import { ABSTENTION_MESSAGE } from "./types.js";
import type { EvidenceSnapshot, MathReceipt, VerifiedClaim } from "./types.js";
import {
  countWords,
  numericTokens,
  shortSourceTitle,
  speakableQuoteSentence,
  speakUnits,
  toPlainSpeech,
  truncateWords,
} from "./text-utils.js";

// Spoken-mode rendering for the hands-free responder voice call. Pure: no
// corpus access, no LLM — it only re-voices already-verified material.

export const VOICE_MAX_WORDS = 65;

export const SPOKEN_ABSTENTION =
  "Not established in the verified Triaggent clinical corpus; consult Medical Control or the receiving ABA burn center.";

const FORMULA_FRAGMENT_RX = /[=|{}]|(?:[<>]\s*\d[^.]{0,8}[<>]\s*\d)|\bx\s*\d|\d\s*x\b|_{2,}/i;

export function spokenSourceName(sourceNum: number | undefined, snapshot: EvidenceSnapshot): string | null {
  if (!sourceNum) return null;
  const p = snapshot.passages.find((x) => x.sourceNum === sourceNum);
  return p ? shortSourceTitle(p.doc_title) : null;
}

export function spokenRoutingSentence(
  routing?: { burnDecision: BurnDecision; abaMet: boolean; abaTriggers: string[] },
): string | null {
  if (!routing?.abaMet) return null;
  const { burnDecision } = routing;
  if (burnDecision.routePolicy === "trauma_first_then_burn_center") {
    return "Meets ABA trauma-first criteria: stabilize life-threatening trauma at a Level 1 trauma center before burn transfer.";
  }
  if (burnDecision.referralLevel === "transfer_now" && burnDecision.preferredFacilityType === "pediatric_burn") {
    return "Meets ABA transfer criteria: arrange immediate transfer to a pediatric burn center after stabilization.";
  }
  if (burnDecision.referralLevel === "transfer_now") {
    return "Meets ABA transfer criteria: arrange immediate transfer to a verified burn center after stabilization.";
  }
  if (burnDecision.referralLevel === "immediate_consult_transfer_consideration") {
    return "Meets ABA referral criteria: initiate immediate burn center consultation and transfer consideration.";
  }
  return null;
}

export function spokenFluidSentence(receipt: MathReceipt | undefined, snapshot: EvidenceSnapshot): string | null {
  if (!receipt) return null;
  if (receipt.status === "verified_computed" && typeof receipt.first8hRateMlHr === "number") {
    const src = spokenSourceName(receipt.formulaSourceNum, snapshot);
    return src
      ? `Per ${src}, start Lactated Ringer's at ${receipt.first8hRateMlHr} milliliters per hour for the first 8 hours.`
      : `The verified formula gives Lactated Ringer's at ${receipt.first8hRateMlHr} milliliters per hour for the first 8 hours.`;
  }
  if (receipt.status === "abstained_missing_weight") {
    return "Weight is not recorded, so the calculated fluid rate is withheld until weight is confirmed on exam.";
  }
  return "A formal burn resuscitation formula is not indicated for these inputs; follow Medical Control.";
}

/** One spoken sentence per verified claim: "Per <source>: <verbatim sentence>." */
export function spokenClaimSentence(claim: VerifiedClaim, maxWords = 30): string | null {
  const span = claim.verifiedSpans[0];
  if (!span) return null;
  if (claim.origin === "granite" && claim.auditMethod === "granite_isolated_quote_audit") {
    const clean = toPlainSpeech(claim.text);
    const spanNums = new Set(numericTokens(span.quote));
    if (
      countWords(clean) >= 5 &&
      countWords(clean) <= maxWords &&
      !FORMULA_FRAGMENT_RX.test(clean) &&
      numericTokens(clean).every((n) => spanNums.has(n))
    ) {
      const p = cautionPhrasing(claim, clean);
      if (p) {
        return p.avoid
          ? `Per ${shortSourceTitle(span.docTitle)}, one thing to avoid: ${speakUnits(p.text)}`
          : `Per ${shortSourceTitle(span.docTitle)}: ${speakUnits(p.text)}`;
      }
    }
  }
  const sentence = speakableQuoteSentence(span.quote, maxWords);
  // Formula fragments (">40<80kg", "%TBSA x 10 =") do not survive text-to-speech.
  if (!sentence || FORMULA_FRAGMENT_RX.test(sentence)) return null;
  // A "Don't"-list item ("Apply ice—it can worsen the damage") must never be
  // read out as an instruction.
  const p = cautionPhrasing(claim, sentence);
  if (!p) return null;
  if (p.avoid) return `Per ${shortSourceTitle(span.docTitle)}, one thing to avoid: ${speakUnits(p.text)}`;
  return `Per ${shortSourceTitle(span.docTitle)}: ${speakUnits(p.text)}`;
}

export function composeSpokenAnswer(args: {
  abstained: boolean;
  mathReceipt?: MathReceipt;
  routing?: { burnDecision: BurnDecision; abaMet: boolean; abaTriggers: string[] };
  claims: VerifiedClaim[];
  snapshot: EvidenceSnapshot;
  maxWords?: number;
}): string {
  const max = args.maxWords ?? VOICE_MAX_WORDS;
  if (args.abstained) {
    const fluid =
      args.mathReceipt?.status === "abstained_missing_weight"
        ? ` ${spokenFluidSentence(args.mathReceipt, args.snapshot)}`
        : "";
    return truncateWords(`${SPOKEN_ABSTENTION}${fluid}`, max);
  }
  const parts: string[] = [];
  const route = spokenRoutingSentence(args.routing);
  if (route) parts.push(route);
  const fluid = spokenFluidSentence(args.mathReceipt, args.snapshot);
  if (fluid && countWords([...parts, fluid].join(" ")) <= max) parts.push(fluid);
  for (const c of args.claims) {
    const s = spokenClaimSentence(c);
    if (!s) continue;
    if (countWords([...parts, s].join(" ")) > max) continue;
    parts.push(s);
    if (parts.length >= 3) break;
  }
  if (parts.length === 0) return truncateWords(SPOKEN_ABSTENTION, max);
  const closing = "Verify with Medical Control.";
  if (countWords([...parts, closing].join(" ")) <= max) parts.push(closing);
  return truncateWords(parts.join(" "), max);
}

/** Exported for UIs that show the canonical abstention sentence verbatim. */
export { ABSTENTION_MESSAGE };
