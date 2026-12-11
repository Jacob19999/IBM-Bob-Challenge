// Conversational composition of a verified chat answer.
//
// The gate decides WHAT may be said (admitted claims with exact spans, AST
// math, rules-engine routing). This module only decides HOW it reads: short
// plain-language paragraphs with inline [n] citations instead of a bullet
// dump. It never introduces a fact: every sentence is either the verified
// Granite lead, an admitted claim (Granite text or a verbatim quote sentence),
// or a fixed template filled from the AST receipt / routing engine.

import type { MathReceipt, VerifiedClaim } from "./types.js";
import { countWords, speakableQuoteSentence } from "./text-utils.js";

const RATE_SENTENCE_RX = /\b\d{2,5}(?:\.\d+)?\s*(?:ml|milliliters?)\s*(?:\/|per)\s*h(?:ou)?r\b/i;
const DANGLING_START_RX = /^(?:these|this|those|they|it|its|such|both|either|he|she|the above|as above)\b/i;
// A verbatim span only joins the prose when it reads as a statement: it has a
// finite verb and does not open on a connective, preposition or unit left over
// from the sentence it was cut from ("combined with…", "mL/hr in first 8 hrs").
const VERB_RX =
  /\b(?:is|are|was|were|be|been|being|can|could|should|may|might|must|will|would|has|have|had|do|does|did|avoid|apply|use|cool|remove|irrigate|give|administer|consider|transfer|refer|reduce[sd]?|recommend(?:s|ed)?|advise[sd]?|cause[sd]?|require[sd]?|include[sd]?|indicate[sd]?|lead[s]?|tend[s]?|increase[sd]?|decrease[sd]?|need[s]?|treat|monitor|obtain|maintain|keep|cover|elevate|wash|flush|titrate)\b/i;
const BAD_FRAGMENT_START_RX =
  /^(?:and|or|but|nor|with|without|combined|in|of|for|to|by|from|as|at|on|into|than|then|while|when|where|whereas|which|that|including|also|because|if|so|ml|mg|kg|hrs?|per|via|e\.g\.|i\.e\.)\b/i;
const LIST_MARK_RX = /\s[-–—]\s|\s\/\s.*\s\/\s|:\s|\b(?:systematic review|meta-analysis|et al)\b/i;
const PROSE_PEDIATRIC_RX = /\b(?:pediatric|paediatric|infants?|neonates?|newborns?|toddlers?|children|child(?:'s)?|young\s+children)\b/i;
const PROSE_ADULT_RX = /\badults?\b/i;

function isPopulationMismatch(text: string, population?: "adult" | "pediatric"): boolean {
  if (population === "adult") return PROSE_PEDIATRIC_RX.test(text);
  if (population === "pediatric") return PROSE_ADULT_RX.test(text) && !PROSE_PEDIATRIC_RX.test(text);
  return false;
}

function readsAsStatement(text: string): boolean {
  // A list lead-in ("…when any one of the following applies:") is not a statement.
  if (/:\s*$/.test(text.trim())) return false;
  return VERB_RX.test(text) && !BAD_FRAGMENT_START_RX.test(text) && !LIST_MARK_RX.test(text);
}

/** Markdown list/emphasis markup around a verbatim item ("- **Partial-thickness…**"). */
function stripListMarkup(text: string): string {
  return text
    .replace(/^\s*(?:[-*•]|\d{1,2}[.)])\s+/, "")
    .replace(/\*\*|__/g, "")
    .trim();
}

/** The span sits in a referral/transfer criteria list. */
function isCriteriaListItem(c: VerifiedClaim): boolean {
  const span = c.verifiedSpans[0];
  const where = `${span?.sectionPath ?? ""} ${c.title}`;
  return /\b(?:refer(?:ral|red)?|transfer)\b/i.test(where) && /\b(?:criteri\w*|should be referred|referred to|transfer is appropriate|referral)\b/i.test(where);
}

const MAX_EXTRA_SENTENCES = 3;
const MAX_WORDS = 190;

function refsOf(c: VerifiedClaim): number[] {
  return Array.from(new Set(c.verifiedSpans.map((s) => s.sourceNum)));
}

function refTag(refs: number[]): string {
  return refs.map((n) => `[${n}]`).join("");
}

function tokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/\[\d+\]/g, " ")
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length > 3),
  );
}

function overlap(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const t of a) if (b.has(t)) shared += 1;
  return shared / Math.min(a.size, b.size);
}

function ensureStop(s: string): string {
  const t = s.trim().replace(/[;:,\s]+$/, "");
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

/** Insert the citation before the final punctuation: "… water [1]." */
function withRefs(sentence: string, refs: number[]): string {
  // Granite claim text may already carry its markers ("… arrest [2]."): drop
  // trailing ones and re-add the claim's verified refs exactly once.
  const s = ensureStop(sentence.trim().replace(/(?:\s*\[\d+\])+(?=\s*[.!?]?\s*$)/, ""));
  if (refs.length === 0) return s;
  return `${s.slice(0, -1)} ${refTag(refs)}${s.slice(-1)}`;
}

const NOTE_VERBS = ["notes that", "adds that", "points out that"];

/** The sentence carries its own polarity ("Do not…", "…avoid using ice", "…not recommended"). */
const NEGATION_RX = /\b(?:not|never|avoid|avoided|avoiding|don['’]t|no|refrain|contraindicated|instead of|rather than)\b/i;
/** Checklist marks that carry polarity on their own ("✘ Delay medical care…"). */
const DONT_MARK_RX = /^\s*[✘✗❌×✖]\s*/;
const DO_MARK_RX = /^\s*[✔✓☑]\s*/;

function isCautionClaim(c: VerifiedClaim): boolean {
  return c.category === "contraindication" || /^caution\b/i.test(c.title) || /^do not:/i.test(c.text);
}

/** Drop in-quote reference markers ("[21]", "(4, 5)") so they never become fake chips. */
function stripInlineRefs(text: string): string {
  return text
    .replace(/\s*\[[^\]]{1,12}\]/g, "")
    .replace(/\s*\(\s*\d+(?:\s*[,–-]\s*\d+)*\s*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export interface CautionPhrasing {
  /** The sentence to show or speak (marks stripped). */
  text: string;
  /** True when the text is a bare item from a "Don't" list and must be framed as something to avoid. */
  avoid: boolean;
}

/**
 * Phrase a verbatim span without losing its polarity. Protocol "Don't" lists
 * put the negation in the heading (or a ✘ mark), so the span itself can read
 * as an instruction ("Apply ice—it can worsen the damage"). Returns null when
 * the polarity cannot be shown faithfully. Exported for the spoken composer.
 */
export function cautionPhrasing(c: VerifiedClaim, sentence: string): CautionPhrasing | null {
  let s = sentence.trim();
  const dontMarked = DONT_MARK_RX.test(s);
  s = s.replace(DONT_MARK_RX, "").replace(DO_MARK_RX, "").trim();
  if (!s) return null;
  if (dontMarked) return NEGATION_RX.test(s) ? null : { text: s, avoid: true }; // "✘ Don't…" is ambiguous
  if (!isCautionClaim(c) || NEGATION_RX.test(s)) return { text: s, avoid: false };
  if (/^do not:/i.test(c.text) || /^caution\b/i.test(c.title)) return { text: s, avoid: true };
  return null;
}

function avoidFramed(text: string): string {
  return `One source lists this among things to avoid: “${text.replace(/[.;:,\s]+$/, "")}”`;
}

/**
 * One readable sentence for an admitted claim, or null if the claim cannot be
 * phrased without cutting a verbatim span mid-thought or flipping a caution.
 */
export function claimSentence(c: VerifiedClaim, index = 0): string | null {
  const refs = refsOf(c);
  const render = (p: CautionPhrasing | null) => (p ? withRefs(p.avoid ? avoidFramed(p.text) : p.text, refs) : null);
  if (c.origin === "granite") {
    const text = c.text.trim();
    return text ? render(cautionPhrasing(c, text)) : null;
  }
  const span = c.verifiedSpans[0];
  if (!span) return null;
  // A list lead-in ("…when any one of the following applies:") never stands alone.
  if (/:\s*$/.test(span.quote.trim())) return null;
  const raw = speakableQuoteSentence(stripListMarkup(span.quote), 40);
  const sentence = raw ? stripListMarkup(raw) : null;
  if (sentence) {
    // A bare item from a referral-criteria list ("Partial-thickness burns
    // greater than 10% TBSA") is quoted as a listed criterion, verbatim.
    if (!VERB_RX.test(sentence) && isCriteriaListItem(c) && countWords(sentence) <= 25 && !/:\s*$/.test(sentence)) {
      return withRefs(`One listed referral criterion is “${sentence.replace(/[.;:,\s]+$/, "")}”`, refs);
    }
    if (DANGLING_START_RX.test(sentence) || !readsAsStatement(sentence)) return null;
    return render(cautionPhrasing(c, sentence));
  }
  // A lowercase fragment ("approximately 20 minutes is commonly advised…")
  // reads naturally after a reporting verb, still verbatim.
  const frag = stripInlineRefs(span.quote);
  if (!/^[a-z]/.test(frag) || countWords(frag) < 5 || countWords(frag) > 40) return null;
  if (DANGLING_START_RX.test(frag) || !readsAsStatement(frag)) return null;
  const p = cautionPhrasing(c, frag);
  if (!p) return null;
  if (p.avoid) return render(p);
  const verb = isCautionClaim(c) ? "cautions that" : NOTE_VERBS[index % NOTE_VERBS.length]!;
  return withRefs(`One source ${verb} ${p.text}`, refs);
}

export function conversationalFluidSentence(receipt: MathReceipt): string {
  if (receipt.status === "verified_computed") {
    const ref = receipt.formulaSourceNum ? ` [${receipt.formulaSourceNum}]` : "";
    return (
      `Using the recorded weight, the ${receipt.formulaName} works out to ${receipt.first8hRateMlHr} mL/hr of Lactated Ringer's ` +
      `for hours 0–8 (${receipt.first8hMl} mL), then ${receipt.next16hRateMlHr} mL/hr for hours 8–24, ${receipt.total24hMl} mL over 24 hours${ref}. ` +
      `That arithmetic is checked by the math engine, not the language model; titrate to urine output.`
    );
  }
  if (receipt.status === "abstained_missing_weight") {
    return "I can't give a fluid rate yet because the patient's weight isn't recorded, and I never assume a default weight. Confirm the weight in kg and ask again, and I'll compute the Lactated Ringer's rate.";
  }
  return `A formal burn-resuscitation formula isn't indicated for the current inputs. ${receipt.clinicalCaveat}`;
}

function dropRateSentences(paragraph: string): string {
  return paragraph
    .split(/(?<=[.!?])\s+/)
    .filter((s) => !RATE_SENTENCE_RX.test(s))
    .join(" ")
    .trim();
}

/**
 * When no admitted span reads as a standalone statement, quote the closest one
 * verbatim (marked as a quote) instead of paraphrasing it.
 */
function closestQuoteSentence(claims: VerifiedClaim[]): string | null {
  const c = claims[0];
  const span = c?.verifiedSpans[0];
  if (!c || !span) return null;
  const words = stripInlineRefs(span.quote).split(" ");
  const limit = c.category === "contraindication" ? 60 : 40;
  const p = cautionPhrasing(c, words.length > limit ? `${words.slice(0, limit).join(" ")}…` : words.join(" "));
  if (!p) return null;
  if (p.avoid) return withRefs(avoidFramed(p.text), refsOf(c));
  const quote = p.text;
  return `The closest verified wording I found is: “${quote.replace(/[.;:,\s]+$/, "")}” ${refTag(refsOf(c))}. Tap the source to read it in context.`;
}

export interface ChatProseInput {
  /** Granite lead that already passed verifyDirectAnswer (or empty). */
  verifiedLead: string;
  claims: VerifiedClaim[];
  mathReceipt?: MathReceipt;
  fluidNote?: string;
  routingSentence?: string;
  /** Strip any sentence carrying an hourly fluid rate (weight unknown). */
  suppressRates: boolean;
  /** Active patient population — suppresses off-population sentences (e.g., infant quotes for adults) when clean guidance exists. */
  population?: "adult" | "pediatric";
  /** Second safety layer: re-run the verifier's guards on each composed sentence. */
  isSafeSentence?: (sentence: string) => boolean;
}

/** Compose the conversational answer: lead, supporting points, math, routing. */
export function composeChatProse(input: ChatProseInput): string {
  const paragraphs: string[] = [];
  const said: Set<string>[] = [];
  const lead = input.verifiedLead.trim();
  const leadRefs = new Set(Array.from(lead.matchAll(/\[(\d+)\]/g)).map((m) => Number(m[1])));
  if (lead) {
    paragraphs.push(lead);
    said.push(tokens(lead));
  }

  const extras: string[] = [];
  const mismatchedExtras: string[] = [];
  const budget = lead ? MAX_EXTRA_SENTENCES - 1 : MAX_EXTRA_SENTENCES + 1;
  input.claims.forEach((c, i) => {
    const s = claimSentence(c, i);
    if (!s || (input.isSafeSentence && !input.isSafeSentence(s))) return;
    if (isPopulationMismatch(s, input.population)) {
      mismatchedExtras.push(s);
      return;
    }
    if (extras.length >= budget) return;
    const t = tokens(s);
    // Already covered by the lead or an earlier sentence.
    const coveredRefs = refsOf(c).every((r) => leadRefs.has(r));
    if (said.some((prev) => overlap(t, prev) >= (coveredRefs ? 0.35 : 0.6))) return;
    extras.push(s);
    said.push(t);
  });
  if (!lead && extras.length === 0) {
    for (const s of mismatchedExtras) {
      if (extras.length >= budget) break;
      const t = tokens(s);
      if (said.some((prev) => overlap(t, prev) >= 0.6)) continue;
      extras.push(s);
      said.push(t);
    }
  }
  if (extras.length) {
    paragraphs.push(extras.join(" "));
  } else if (!lead) {
    const fallback = closestQuoteSentence(input.claims);
    if (fallback && (!input.isSafeSentence || input.isSafeSentence(fallback))) paragraphs.push(fallback);
  }

  if (input.mathReceipt) paragraphs.push(conversationalFluidSentence(input.mathReceipt));
  if (input.fluidNote) paragraphs.push(input.fluidNote);
  if (input.routingSentence) paragraphs.push(input.routingSentence);

  let out = paragraphs.map((p) => (input.suppressRates ? dropRateSentences(p) : p)).filter(Boolean);
  // Keep it chat-sized: drop trailing supporting sentences first, never the
  // lead, math or routing paragraphs.
  while (countWords(out.join(" ")) > MAX_WORDS && extras.length > 1) {
    extras.pop();
    const idx = out.findIndex((p) => p.startsWith(extras[0] ?? "\u0000"));
    if (idx >= 0) out[idx] = extras.join(" ");
    else break;
  }
  out = out.filter(Boolean);
  return out.join("\n\n");
}
