// Pure string helpers shared by chat, voice, vision and the client-safe
// pre-notification summary builder. ZERO imports — safe in "use client" code.

/** Short, speakable source attribution ("ABA Burn First Aid Guidance"). */
export function shortSourceTitle(title: string): string {
  let t = title
    .replace(/\([^)]*\)/g, " ")
    .replace(/American Burn Association/gi, "ABA")
    .replace(/Joint Trauma System/gi, "JTS")
    .replace(/Clinical Practice Guideline/gi, "Guideline")
    .replace(/\s[—–-]\s/g, " ")
    .replace(/:\s*/g, " ")
    .replace(/\b\d[\d.,/-]*\b/g, " ")
    .replace(/[“”"]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  let words = t.split(" ");
  if (words.length > 7) words = words.slice(0, 7);
  // Never end a spoken title on a connector ("... Fact Sheet and").
  while (words.length > 1 && /^(and|or|of|the|for|in|on|with|to|a|an|by|from|&)$/i.test(words[words.length - 1]!)) words.pop();
  return words.join(" ").replace(/[\s,;:.&-]+$/, "");
}

export function countWords(text: string): number {
  const m = text.trim().match(/\S+/g);
  return m ? m.length : 0;
}

export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?])\s+(?=[A-Z"“(])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Every numeric token in a string (used by spoken-number audits). */
export function numericTokens(text: string): number[] {
  return (text.match(/\b\d+(?:\.\d+)?\b/g) ?? []).map(Number);
}

/** Strip markdown, bullets, bracketed refs and emphasis for TTS. */
export function toPlainSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\[(\d+)\]/g, " ")
    .replace(/[*_`#>|]+/g, " ")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export function truncateWords(text: string, maxWords: number): string {
  const words = text.trim().split(/\s+/);
  if (words.length <= maxWords) return text.trim();
  const cut = words.slice(0, maxWords).join(" ");
  // Prefer ending on a sentence boundary inside the budget.
  const lastStop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  if (lastStop > cut.length * 0.5) return cut.slice(0, lastStop + 1);
  return `${cut.replace(/[,;:\s]+$/, "")}.`;
}

/**
 * Pick a single short, self-contained sentence from a verbatim quote so it can
 * be spoken or shown inline. Returns null rather than cutting a sentence in
 * half (a truncated contraindication could lose its qualifier).
 */
export function speakableQuoteSentence(quote: string, maxWords = 28): string | null {
  const cleaned = quote
    .replace(/\[[^\]]{1,12}\]/g, " ")
    .replace(/\(\s*\d+(?:[,–-]\s*\d+)*\s*\)/g, " ")
    .replace(/[•▪◦●○■□◆◇▶►]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const sentences = cleaned
    .split(/(?<=[.!?;])\s+/)
    .map((s) => s.replace(/^\s*[-*]\s+/, "").trim())
    // Whole sentences only: a span that starts mid-sentence ("or to provide...") is not speakable.
    .filter((s) => countWords(s) >= 5 && /^[A-Z"“(]/.test(s));
  for (const s of sentences) {
    if (countWords(s) <= maxWords) return s.replace(/[;:,\s]+$/, "").replace(/([^.!?])$/, "$1.");
  }
  return null;
}

/** "%"→"percent", "mL"→"milliliters" etc. so TTS reads clinical units naturally. */
export function speakUnits(text: string): string {
  return text
    .replace(/(?:>=|≥)\s*(\d)/g, "at least $1")
    .replace(/(?:<=|≤)\s*(\d)/g, "at most $1")
    .replace(/>\s*(\d)/g, "greater than $1")
    .replace(/<\s*(\d)/g, "less than $1")
    .replace(/(\d)\s*%/g, "$1 percent")
    .replace(/\bmL\/kg\/h(?:r)?\b/gi, "milliliters per kilogram per hour")
    .replace(/\bmL\/h(?:r)?\b/gi, "milliliters per hour")
    .replace(/(\d)\s*mL\b/gi, "$1 milliliters")
    .replace(/(\d)\s*kg\b/gi, "$1 kilograms")
    .replace(/\bTBSA\b/g, "T B S A")
    .replace(/[“”"]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
