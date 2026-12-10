import { ABSTENTION_MESSAGE } from "./types.js";
import type { EvidenceSnapshot, MathReceipt, VerifiedClaim } from "./types.js";
import {
  countWords,
  shortSourceTitle,
  speakableQuoteSentence,
  speakUnits,
  truncateWords,
} from "./text-utils.js";

// Spoken-mode rendering for the hands-free responder voice call. Pure: no
// corpus access, no LLM — it only re-voices already-verified material.

export const VOICE_MAX_WORDS = 65;

export const SPOKEN_ABSTENTION =
  "Not established in the verified Triaggent clinical corpus; consult Medical Control or the receiving ABA burn center.";

export function spokenSourceName(sourceNum: number | undefined, snapshot: EvidenceSnapshot): string | null {
  if (!sourceNum) return null;
  const p = snapshot.passages.find((x) => x.sourceNum === sourceNum);
  return p ? shortSourceTitle(p.doc_title) : null;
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
export function spokenClaimSentence(claim: VerifiedClaim, maxWords = 24): string | null {
  const span = claim.verifiedSpans[0];
  if (!span) return null;
  const sentence = speakableQuoteSentence(span.quote, maxWords);
  // Formula fragments (">40<80kg", "%TBSA x 10 =") do not survive text-to-speech.
  if (!sentence || /[<>=|{}]|\bx\s*\d|\d\s*x\b|_{2,}/i.test(sentence)) return null;
  return `Per ${shortSourceTitle(span.docTitle)}: ${speakUnits(sentence)}`;
}

export function composeSpokenAnswer(args: {
  abstained: boolean;
  mathReceipt?: MathReceipt;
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
  const fluid = spokenFluidSentence(args.mathReceipt, args.snapshot);
  if (fluid) parts.push(fluid);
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
