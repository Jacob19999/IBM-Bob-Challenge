import { getCorpusIndex, tokenizeClinical } from "./corpus-loader.js";
import { matchTokens } from "./graph-explorer.js";
import { colloquialClinicalTerms, extractQueryTbsa, isTbsaEstimationQuery } from "./query-retriever.js";
import type {
  CandidateClaim,
  ClaimCategory,
  ClinicalGraphEdge,
  EpistemicKind,
  EvidenceSnapshot,
  SnapshotPassage,
} from "./types.js";

// ---------------------------------------------------------------------------
// Deterministic (offline) claim candidates for free-form questions.
//
// Every candidate carries the exact verbatim quote it rests on, so the
// Flightline gate can re-verify it with exactSpan() against the frozen
// snapshot. Nothing here paraphrases clinical content.
// ---------------------------------------------------------------------------

/** Words that carry no clinical signal in a question ("how do I treat a burn"). */
const GENERIC_QUERY_TOKENS = new Set([
  "burn", "burns", "burned", "patient", "patients", "treat", "treating", "treatment", "manage",
  "managing", "management", "care", "injury", "injuries", "injured", "use", "using", "get", "first",
  "responder", "responders", "guidance", "guideline", "guidelines", "protocol", "protocols",
  "recommend", "recommended", "recommendation", "recommendations", "say", "says", "corpus", "source",
  "sources", "verified", "clinical", "the", "and", "for", "with", "are", "can", "this", "that",
  "from", "have", "has", "any", "all", "ems", "case", "current", "active", "not", "do", "we", "i",
  "dont", "don't", "according", "evidence", "document", "documents", "question", "answer", "ok",
  "okay", "thanks", "hi", "hello", "know", "want", "like", "just", "now", "here", "will",
  "guy", "guys", "dude", "man", "woman", "lady", "person", "someone", "somebody", "friend", "buddy", "user",
  "kid", "kids", "pt", "put", "got", "happened", "happen", "right", "true", "confirm", "type", "types", "kind",
  // Spoken filler (voice mode): greetings, hedges and "talk to me about" framing.
  "hey", "hiya", "yo", "um", "umm", "uh", "uhh", "erm", "hmm", "please", "pls", "thank", "thx", "cheers",
  "talk", "tell", "explain", "walk", "through", "more", "bit", "little", "quick", "quickly", "again",
  "me", "us", "you", "could", "would", "mind", "wondering", "curious", "wanted", "need", "needs",
  "actually", "basically", "maybe", "really", "so", "well", "anyway", "agent", "assistant", "burnroute",
]);

/**
 * Light stemmer so "decontaminate" ≈ "decontamination", "acids" ≈ "acid",
 * "applied" ≈ "apply" ≈ "applying".
 */
export function stemToken(t: string): string {
  let s = t.toLowerCase();
  if (s.length > 4 && /(ied|ies)$/.test(s)) s = `${s.slice(0, -3)}y`;
  else if (s.length > 7 && s.endsWith("ments")) s = s.slice(0, -5);
  else if (s.length > 6 && s.endsWith("ment")) s = s.slice(0, -4);
  else if (s.length > 5 && s.endsWith("ing")) s = s.slice(0, -3);
  else if (s.length > 5 && s.endsWith("ed") && !s.endsWith("eed")) s = s.slice(0, -2);
  else if (s.length > 4 && s.endsWith("s") && !s.endsWith("ss")) s = s.slice(0, -1);
  if (s.length > 4 && s.endsWith("e") && !s.endsWith("ee")) s = s.slice(0, -1);
  return s.length > 7 ? s.slice(0, 7) : s;
}

const QUERY_NEGATION_RX = /\b(not|never|avoid|don'?t|shouldn'?t|mustn'?t|contraindicat\w*)\b/i;
const TEXT_NEGATION_RX = /\b(do not|don't|never|avoid|should not|must not|not recommended|contraindicated|refrain)\b/i;

// "Don't" lists (e.g. "### Don't / ✘ Apply ice—it can worsen the damage.")
// put the negation in a heading or marker, so a bare item read on its own
// would sound like an instruction. Such items are re-framed before they can
// become claim text (the verified quote itself stays verbatim).
const NEG_HEADING_RX =
  /^\s*(?:#{1,6}\s*)?(?:don'?t|do not|avoid|what not to do|things to avoid|never|contraindications?)\b\s*:?\s*$/i;
const NEG_ITEM_RX = /^\s*[✘✗❌×]\s*/;
const HEADING_RX = /^\s*#{1,6}\s/;
const IMPERATIVE_RX =
  /^(apply|use|break|delay|pop|put|give|rub|place|remove|wrap|cover|induce|attempt|administer|flush|irrigate|leave|immerse|cool|drink|eat|touch|pull|peel)\b/i;
/** Navigation / publication boilerplate that is never clinical content. */
const BOILERPLATE_RX =
  /official publication|revisor of statutes|table of (?:sections|chapters|contents)|\bauthenticate\b|search minnesota statutes|all rights reserved|copyright ©|creative commons|^doi:|https?:\/\/|begin your search|enter a name|web archive|archived for historical|this (?:web )?page|click here|skip to (?:main )?content/i;

/** Corpus passage frequency at or below which a query term marks the question's subject. */
const ANCHOR_MAX_DF = 45;

/** Re-frame a bare "Don't" item ("Apply ice—…") as an explicit prohibition. */
export function negatedItemText(text: string): string {
  const body = text.replace(NEG_ITEM_RX, "").trim();
  if (TEXT_NEGATION_RX.test(body) || !IMPERATIVE_RX.test(body)) return body;
  return `Do not: ${body.charAt(0).toLowerCase()}${body.slice(1)}`;
}

/** Split a passage into sentences, flagging those that sit under a "Don't" list. */
export function passageSentences(text: string): Array<{ s: string; negList: boolean }> {
  const out: Array<{ s: string; negList: boolean }> = [];
  let negSection = false;
  for (const line of text.split(/\n+/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (NEG_HEADING_RX.test(trimmed)) {
      negSection = true;
      continue;
    }
    if (HEADING_RX.test(trimmed)) negSection = false;
    const lineNeg = NEG_ITEM_RX.test(trimmed);
    for (const part of trimmed.split(/(?<=[.!?])\s+/)) {
      const s = part.trim();
      if (!s) continue;
      const negList = (negSection || lineNeg || NEG_ITEM_RX.test(s)) && !TEXT_NEGATION_RX.test(s);
      out.push({ s, negList });
    }
  }
  return out;
}

export function queryContentTokens(query: string): string[] {
  return Array.from(
    new Set(
      matchTokens(query).filter(
        (t) => !GENERIC_QUERY_TOKENS.has(t) && (!/^\d+(\.\d+)?%?$/.test(t) || /^\d{2,}\.\d{2,}$/.test(t)),
      ),
    ),
  );
}

export type QueryIntent =
  | "contraindication"
  | "red_flag"
  | "transfer"
  | "stabilization"
  | "antidote"
  | "fluid"
  | "airway";

export function detectQueryIntents(query: string): Set<QueryIntent> {
  const q = query.toLowerCase();
  const out = new Set<QueryIntent>();
  if (/\b(not|never|avoid|contraindicat\w*|don'?t|shouldn'?t|mustn'?t|unsafe|harm\w*|danger\w*)\b/.test(q)) {
    out.add("contraindication");
  }
  if (/red[- ]?flag|warning sign|danger sign|watch for|deteriorat|complication/.test(q)) out.add("red_flag");
  if (/transfer|refer|receiving|burn cent|trauma cent|emtala|requirement|capabilit|document/.test(q)) out.add("transfer");
  if (/what (?:should|do|to) (?:i |we |you )?do|what now|next steps?|first steps?|recommend\w*|initial (?:care|management)|how (?:do|should|to)|steps?|stabiliz|manage|treat|decontam|irrigat|cool|dress|cover/.test(q)) out.add("stabilization");
  if (/antidote|hydroxocobalamin|gluconate|cyanide|methemoglobin/.test(q)) out.add("antidote");
  if (/fluid|parkland|brooke|ringer|\blr\b|\bml\b|rate|bolus|resuscitat|urine|\buop\b/.test(q)) out.add("fluid");
  if (/airway|intubat|inhal|stridor|hoarse|soot|smoke|oxygen|carbon monoxide|\bco\b/.test(q)) out.add("airway");
  if (out.has("stabilization") && !isTbsaEstimationQuery(query)) {
    const tbsa = extractQueryTbsa(query);
    if (tbsa !== null && tbsa >= 10) out.add("transfer");
    if (tbsa !== null && tbsa >= 20) out.add("fluid");
  }
  return out;
}

export function categorizeClinicalText(text: string): ClaimCategory {
  const lower = text.toLowerCase();
  if (/\b(do not|don't|never|avoid|contraindicat\w*|should not|must not|is not recommended)\b/.test(lower)) {
    return "contraindication";
  }
  if (/airway|intubat|inhal|stridor|hoarse|soot|oxygen|carbon monoxide|cyanide|bronch/.test(lower)) return "airway";
  if (/fluid|ringer|lactated|urine|resuscitat|bolus|ml\/kg|crystalloid|colloid|albumin/.test(lower)) return "circulation";
  if (/chemical|acid|alkali|gluconate|decontam|irrigat|electr|voltage|cardiac monitor|lightning|phosphorus|hydrofluoric/.test(lower)) {
    return "mechanism_decon";
  }
  if (/transfer|refer|burn cent|emtala|receiving|trauma cent|transport/.test(lower)) return "transfer_rule";
  if (/red flag|compartment|escharotomy|circumferential|hypotension|warning|deteriorat/.test(lower)) return "red_flag";
  return "wound_thermal";
}

function epistemicFor(category: ClaimCategory, relation?: string): EpistemicKind {
  if (category === "contraindication") return "Contraindication";
  if (relation === "documented_on" || relation === "requires_capability") return "Facility Requirement";
  if (category === "transfer_rule" || category === "red_flag") return "Published Rule";
  return "Protocol Procedure";
}

const CATEGORY_TITLE: Record<ClaimCategory, string> = {
  contraindication: "Verified Caution",
  airway: "Airway / Inhalation",
  circulation: "Circulation & Fluids",
  mechanism_decon: "Mechanism & Decontamination",
  wound_thermal: "Wound & Thermal Care",
  transfer_rule: "Referral / Transfer Rule",
  red_flag: "Red-Flag Prompt",
  unresolved: "Verify",
};

function clip(s: string, max: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).replace(/\s+\S*$/, "")}…` : t;
}

function cleanQuote(q: string): string {
  return q.replace(/\s+/g, " ").trim();
}

const DEDUPE_STOP = new Set(["of", "for", "if", "the", "a", "an", "to", "and", "or", "in", "is", "be"]);
function quoteKeyTokens(q: string): Set<string> {
  return new Set((q.toLowerCase().match(/[a-z0-9%]+/g) ?? []).filter((t) => !DEDUPE_STOP.has(t)));
}

/** True when two quotes say the same thing (worksheet variants, repeated boilerplate). */
export function nearDuplicateQuote(a: string, b: string): boolean {
  const ta = quoteKeyTokens(a);
  const tb = quoteKeyTokens(b);
  if (ta.size === 0 || tb.size === 0) return false;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter += 1;
  return inter / (ta.size + tb.size - inter) >= 0.75;
}

/** Turn one verified GV100 edge into a candidate claim that quotes its evidence verbatim. */
export function edgeToCandidateClaim(
  ed: ClinicalGraphEdge,
  passageById: Map<string, SnapshotPassage>,
  id: string,
): CandidateClaim | null {
  const ev = ed.evidence.find((e) => passageById.has(e.passage_id));
  if (!ev) return null;
  const p = passageById.get(ev.passage_id)!;
  const quote = cleanQuote(ev.quote);
  if (quote.length < 12) return null;

  let category: ClaimCategory;
  if (ed.relation === "do_not_do" || ed.relation === "contraindicated_in") category = "contraindication";
  else if (ed.relation === "warns_red_flag") category = "red_flag";
  else if (
    ed.relation === "triggers_referral" ||
    ed.relation === "documented_on" ||
    ed.relation === "requires_capability"
  ) {
    category = "transfer_rule";
  } else {
    category = categorizeClinicalText(`${ed.source} ${ed.target} ${quote}`);
    // A positive relation should never be filed under "contraindication" just
    // because its quote contains a negation; keep the safety guard active.
    if (category === "contraindication") category = categorizeClinicalText(`${ed.source} ${ed.target}`);
    if (category === "contraindication") category = "wound_thermal";
  }

  const text = category === "contraindication" ? negatedItemText(quote) : quote;
  const relLabel = ed.relation.replaceAll("_", " ");
  const title =
    category === "contraindication"
      ? `Caution: ${clip(ed.relation === "contraindicated_in" ? `${ed.source} in ${ed.target}` : `${ed.source} → ${ed.target}`, 72)}`
      : `${clip(ed.source, 40)} → ${clip(ed.target, 40)}`;

  return {
    id,
    category,
    epistemicKind: epistemicFor(category, ed.relation),
    title,
    text,
    condition: ed.conditions[0] ? `${ed.conditions[0]} (${relLabel})` : relLabel,
    refs: [p.sourceNum],
    proposedQuotes: [{ sourceNum: p.sourceNum, quote: ev.quote }],
    origin: "gv100_graph",
  };
}

const INTENT_RELATIONS: Record<QueryIntent, string[]> = {
  contraindication: ["do_not_do", "contraindicated_in"],
  red_flag: ["warns_red_flag"],
  transfer: ["triggers_referral", "requires_capability", "documented_on", "staged_before"],
  stabilization: ["indicates_stabilization", "antidote_for", "staged_before"],
  antidote: ["antidote_for"],
  fluid: ["calculated_by", "indicates_stabilization", "requires_input"],
  airway: ["indicates_stabilization", "warns_red_flag"],
};

const DIRECTIVE_RX =
  /\b(should|must|recommend\w*|do not|never|avoid|administer|irrigate|flush|remove|apply|consider|cover|cool|intubat\w*|transfer|refer|monitor|begin|start|titrat\w*|brush)\b/i;

const DEFINITION_BOILERPLATE_RX =
  /\b(?:is a (?:quick )?(?:method|tool|chart|way|formula) (?:used )?(?:by|to)|is defined as|variability in body surface area|estimate total burn surface area|estimates the tbsa|provides the most accurate estimations of tbsa|estimate body total surface area|this estimation helps|measurement of the initial burn surface area|rule of nines)\b/i;

const MINOR_BURN_OR_ORAL_RX =
  /\b(?:<\s*1[05]\s*%|\bless than 1[05]\s*%|oral intake of (?:water|electrolyte)|rectal infusion|formal resuscitation may not be required)\b/i;

export const PEDIATRIC_POP_RX =
  /\b(?:pediatric|paediatric|infants?|neonates?|newborns?|toddlers?|children|child(?:'s)?|young\s+children)\b/i;
export const ADULT_POP_RX = /\badults?\b/i;

export function popMismatchPenalty(text: string, population?: "adult" | "pediatric"): number {
  if (population === "adult" && PEDIATRIC_POP_RX.test(text)) return 6;
  if (population === "pediatric" && ADULT_POP_RX.test(text) && !PEDIATRIC_POP_RX.test(text)) return 6;
  return 0;
}

const MECH_TEXT_RX: Record<string, RegExp> = {
  flame: /\b(?:flame|thermal|fire|smoke|heat)\b/i,
  scald: /\b(?:scald|hot (?:liquid|water|oil)|steam)\b/i,
  chemical: /\b(?:chemical|acid|alkali|lye|hydrofluoric|decontam|irrigat)\b/i,
  electrical: /\b(?:electrical|electric|voltage|lightning|cardiac|arrhythmia|myoglobin)\b/i,
  contact: /\b(?:contact|thermal|hot surface)\b/i,
  inhalation: /\b(?:inhalation|smoke|airway|carbon monoxide|cyanide|intubat|stridor)\b/i,
};

function mechRelevanceBonus(text: string, mechanisms?: string[]): number {
  if (!mechanisms?.length) return 0;
  for (const m of mechanisms) {
    const rx = MECH_TEXT_RX[m];
    if (rx && rx.test(text)) return 1.5;
  }
  return 0;
}

export interface BuildClaimsOptions {
  maxExtractive?: number;
  maxGraph?: number;
  /** Additional relevance tokens (synonym expansion, case/photo terms) — half weight. */
  extraTokens?: string[];
  idPrefix?: string;
  /** Prefer these graph edges (e.g. tool traversal results) when grounded in the snapshot. */
  extraEdges?: ClinicalGraphEdge[];
  /** Active patient population — quotes aimed at the other population rank lower. */
  population?: "adult" | "pediatric";
  /** Active patient %TBSA — penalizes minor-burn (<15%) or oral/rectal fluid claims for major burns (>=20%). */
  tbsaPercent?: number;
  /** Active burn mechanism(s) — boosts matching mechanism guidance. */
  mechanisms?: string[];
}

/**
 * Build deterministic candidate claims for a free-form question from the
 * frozen snapshot: (1) GV100 edges relevant to the query whose evidence lies
 * in the snapshot, (2) the best query-matching verbatim sentences.
 */
export function buildQueryCandidateClaims(
  snapshot: EvidenceSnapshot,
  query: string,
  opts: BuildClaimsOptions = {},
): CandidateClaim[] {
  const maxExtractive = opts.maxExtractive ?? 4;
  const maxGraph = opts.maxGraph ?? 3;
  const prefix = opts.idPrefix ?? "q";
  const passageById = new Map(snapshot.passages.map((p) => [p.passage_id, p]));
  // Negation words are matched once via TEXT_NEGATION_RX below, not as tokens.
  const primary = queryContentTokens(query).filter((t) => !QUERY_NEGATION_RX.test(t));
  const primaryStems = new Set(primary.map(stemToken));
  const extraStems = new Set(
    (opts.extraTokens ?? []).map(stemToken).filter((s) => s.length >= 2 && !primaryStems.has(s)),
  );
  const intents = detectQueryIntents(query);
  // A negated question ("what should never be applied…") counts a negated
  // directive in the text ("Do not apply…") as one matched concept, since
  // negation words are stopwords for token matching.
  const negatedQuery = QUERY_NEGATION_RX.test(query);
  const minHits = Math.min(2, primaryStems.size + (negatedQuery ? 1 : 0));
  const claims: CandidateClaim[] = [];
  const usedQuotes = new Set<string>();
  // Rare query terms (e.g. "phenol", "ammonia", "ice") name the subject of the
  // question: when any candidate mentions one, candidates that mention none
  // are off-subject and dropped; when none does, only strong matches remain.
  const index = getCorpusIndex();
  const anchorStems = new Set(
    primary
      .filter((t) => {
        const df = index.termDocFreq(t);
        return df >= 1 && df <= ANCHOR_MAX_DF;
      })
      .map(stemToken),
  );
  // A rare term that is itself a clinical entity in the GV100 graph ("phenol",
  // "ammonia", "ice") is the subject of the question on its own: a sentence
  // naming it counts as two matched concepts.
  const ENTITY_TYPES_EXCLUDED = new Set(["population", "hospital_capability", "transfer_requirement"]);
  const entityStems = new Set(
    primary
      .filter((t) => {
        const df = index.termDocFreq(t);
        const node = index.nodesById.get(t);
        return df >= 1 && df <= ANCHOR_MAX_DF && node !== undefined && !ENTITY_TYPES_EXCLUDED.has(node.type);
      })
      .map(stemToken),
  );

  interface Match {
    matched: Set<string>;
    extra: number;
    neg: boolean;
  }
  const match = (text: string, negList = false): Match => {
    const stems = new Set(matchTokens(text).map(stemToken));
    const matched = new Set<string>();
    for (const s of primaryStems) if (stems.has(s)) matched.add(s);
    let extra = 0;
    for (const s of extraStems) if (stems.has(s)) extra += 1;
    return { matched, extra, neg: negatedQuery && (negList || TEXT_NEGATION_RX.test(text)) };
  };
  /** Distinct query concepts covered across several matches (a term counts once). */
  const combine = (...ms: Match[]): { hits: number; anchor: boolean } => {
    const u = new Set<string>();
    for (const m of ms) for (const s of m.matched) u.add(s);
    const entityHits = Array.from(u).filter((s) => entityStems.has(s)).length;
    return {
      hits: u.size + entityHits + (ms.some((m) => m.neg) ? 1 : 0),
      anchor: Array.from(u).some((s) => anchorStems.has(s)),
    };
  };
  // The document title + section heading are context for every sentence under
  // them ("Ammonia › Signs and Symptoms"), counted only when they name ≥2 of
  // the question's concepts.
  const contextMatch = new Map<string, Match>();
  const titleOf = (p: SnapshotPassage): Match => {
    const key = `${p.doc_id}|${p.section_path}`;
    let m = contextMatch.get(key);
    if (!m) {
      m = match(`${p.doc_title} ${p.section_path}`);
      if (m.matched.size < 2) m = { matched: new Set(), extra: 0, neg: false };
      contextMatch.set(key, m);
    }
    return m;
  };
  /** Candidates naming a rare query term rank first; others still compete. */
  const ANCHOR_BONUS = 3;

  // 1. Graph edges grounded in the snapshot.
  const penalizeDefinitions =
    intents.has("stabilization") && !isTbsaEstimationQuery(query) && !/^\s*(?:what (?:is|are)|define)\b/i.test(query);
  const edgePool = new Map<string, ClinicalGraphEdge>();
  for (const ed of [...(opts.extraEdges ?? []), ...snapshot.activeGraphEdges]) {
    edgePool.set(`${ed.source}|${ed.relation}|${ed.target}`, ed);
  }
  const intentRelations = new Set(Array.from(intents).flatMap((i) => INTENT_RELATIONS[i]));
  const edgeCands = Array.from(edgePool.values())
    .map((ed) => {
      const r = match(`${ed.source} ${ed.target} ${ed.conditions.join(" ")}`);
      const q = match(ed.evidence[0]?.quote ?? "", ed.relation === "do_not_do");
      const u = combine(r, q);
      const intentBoost = intentRelations.has(ed.relation) ? 1.5 : 0;
      const defPenalty =
        penalizeDefinitions && DEFINITION_BOILERPLATE_RX.test(`${ed.source} ${ed.target} ${ed.evidence[0]?.quote ?? ""}`)
          ? 3.5
          : 0;
      const edgeText = `${ed.source} ${ed.target} ${ed.conditions.join(" ")} ${ed.evidence[0]?.quote ?? ""}`;
      const minorPenalty =
        typeof opts.tbsaPercent === "number" &&
          opts.tbsaPercent >= 20 &&
          MINOR_BURN_OR_ORAL_RX.test(`${ed.source} ${ed.target} ${ed.evidence[0]?.quote ?? ""}`)
          ? 4
          : 0;
      const popPen = popMismatchPenalty(edgeText, opts.population);
      const mechBoost = mechRelevanceBonus(edgeText, opts.mechanisms);
      const score = r.matched.size * 2 + u.hits + 0.5 * (r.extra + q.extra) + intentBoost + mechBoost - defPenalty - minorPenalty - popPen;
      const eligible =
        primaryStems.size === 0
          ? intentBoost > 0
          : u.hits >= minHits || (r.matched.size >= 1 && intentBoost > 0);
      return { ed, score: score + (u.anchor ? ANCHOR_BONUS : 0), eligible, hits: u.hits, anchor: u.anchor };
    })
    .filter((x) => x.eligible);

  // Sentence candidates are scored up front so the anchor gate sees both pools.
  interface Cand {
    p: SnapshotPassage;
    s: string;
    negList: boolean;
    score: number;
    hits: number;
    anchor: boolean;
  }
  const cands: Cand[] = [];
  if (primaryStems.size > 0) {
    for (const p of snapshot.passages) {
      const title = titleOf(p);
      for (const { s, negList } of passageSentences(p.text)) {
        // Skip markdown headings, markdown table rows (context-free), and publication boilerplate.
        if (HEADING_RX.test(s) || s.length < 30 || s.length > 340 || (s.match(/\|/g)?.length ?? 0) >= 2 || BOILERPLATE_RX.test(s)) continue;
        const own = match(s, negList);
        const u = combine(own, title);
        if (u.hits < minHits) continue;
        let score = combine(own).hits * 2 + (u.hits - combine(own).hits) * 0.75 + 0.5 * own.extra;
        if (DIRECTIVE_RX.test(s)) score += 1;
        const category = negList ? "contraindication" : categorizeClinicalText(s);
        if (intents.has("contraindication") && category === "contraindication") score += 1.5;
        if (intents.has("transfer") && category === "transfer_rule") score += 1.5;
        if (intents.has("fluid") && category === "circulation") score += 1.5;
        if (intents.has("airway") && category === "airway") score += 1.5;
        if (intents.has("red_flag") && category === "red_flag") score += 1.5;
        if (penalizeDefinitions && DEFINITION_BOILERPLATE_RX.test(s)) score -= 3.5;
        if (typeof opts.tbsaPercent === "number" && opts.tbsaPercent >= 20 && MINOR_BURN_OR_ORAL_RX.test(s)) score -= 4;
        score += Math.max(0, 0.6 - p.sourceNum * 0.03); // mild retrieval-rank prior
        if (p.authority_tier.startsWith("5_")) score -= 1.5; // product/spec rules rank below clinical guidance
        score -= popMismatchPenalty(s, opts.population);
        score += mechRelevanceBonus(s, opts.mechanisms);
        if (u.anchor) score += ANCHOR_BONUS;
        cands.push({ p, s, negList, score, hits: u.hits, anchor: u.anchor });
      }
    }
  }
  const scoredEdges = edgeCands.sort((a, b) => b.score - a.score);
  const sentenceCands = cands.sort((a, b) => b.score - a.score);
  for (const { ed } of scoredEdges) {
    if (claims.length >= maxGraph) break;
    const c = edgeToCandidateClaim(ed, passageById, `${prefix}_gv_${claims.length}`);
    if (!c) continue;
    const q = cleanQuote(c.proposedQuotes![0]!.quote);
    if (usedQuotes.has(q) || Array.from(usedQuotes).some((u) => nearDuplicateQuote(u, q))) continue;
    usedQuotes.add(q);
    claims.push(c);
  }

  // 2. Best verbatim sentences.
  {
    const cands = sentenceCands;
    const perPassage = new Map<number, number>();
    let added = 0;
    for (const c of cands) {
      if (added >= maxExtractive) break;
      const key = cleanQuote(c.s);
      if (
        usedQuotes.has(key) ||
        Array.from(usedQuotes).some((u) => u.includes(key) || key.includes(u) || nearDuplicateQuote(u, key))
      ) {
        continue;
      }
      const n = perPassage.get(c.p.sourceNum) ?? 0;
      if (n >= 2) continue;
      perPassage.set(c.p.sourceNum, n + 1);
      usedQuotes.add(key);
      const category: ClaimCategory = c.negList ? "contraindication" : categorizeClinicalText(c.s);
      claims.push({
        id: `${prefix}_ext_${c.p.sourceNum}_${n}`,
        category,
        epistemicKind: epistemicFor(category),
        title: `${CATEGORY_TITLE[category]} — ${clip(c.p.section_path.split(/\s*[>›/]\s*/).pop() || c.p.doc_title, 48)}`,
        text: c.negList ? negatedItemText(key) : key,
        condition: `Per ${c.p.doc_title}`,
        refs: [c.p.sourceNum],
        proposedQuotes: [{ sourceNum: c.p.sourceNum, quote: c.s }],
        origin: "extractive",
      });
      added += 1;
    }
  }

  return claims;
}

/**
 * Out-of-corpus entity detection. Identifier-like tokens in the question
 * (product / drug codes such as "XYZ-999") whose alphabetic parts are
 * absent from the 103-document corpus mean the question is about something the
 * corpus cannot speak to — the agent must abstain rather than answer around it.
 */
let vocabCache: { tokens: Set<string>; stems: Set<string>; byInitial: Map<string, string[]> } | null = null;
function corpusVocabulary() {
  if (vocabCache) return vocabCache;
  const tokens = new Set<string>();
  for (const p of getCorpusIndex().passages) for (const t of tokenizeClinical(p.text)) tokens.add(t);
  const stems = new Set(Array.from(tokens, stemToken));
  const byInitial = new Map<string, string[]>();
  for (const t of tokens) {
    if (!/^[a-z]{4,}$/.test(t)) continue;
    const list = byInitial.get(t[0]!) ?? [];
    list.push(t);
    byInitial.set(t[0]!, list);
  }
  vocabCache = { tokens, stems, byInitial };
  return vocabCache;
}

/** Optimal-string-alignment distance (adjacent transpositions count once), capped. */
function editDistance(a: string, b: string, cap: number): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) d[0]![j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    let rowMin = Infinity;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2]![j - 2]! + 1);
      d[i]![j] = v;
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > cap) return cap + 1;
  }
  return d[a.length]![b.length]!;
}

/** A plausible misspelling of a corpus word ("hydroflouric", "escarotomy"). */
function isLikelyTypo(word: string): boolean {
  if (word.length < 5) return false;
  const cap = word.length >= 8 ? 2 : 1;
  return (corpusVocabulary().byInitial.get(word[0]!) ?? []).some((t) => editDistance(word, t, cap) <= cap);
}

const VERB_PREV = new Set(["i", "we", "you", "they", "he", "she", "it", "to", "can", "should", "must", "will", "would", "could", "did", "do", "does", "be", "been", "get", "got"]);

/**
 * Plain words the question is about that never occur in the corpus ("hot tar",
 * "bicycle tire"): nouns that are not lay phrasing, verb forms or misspellings.
 */
function unknownSubjectWords(query: string): string[] {
  const vocab = corpusVocabulary();
  const words = query.toLowerCase().match(/[a-z][a-z'-]*[a-z]|[a-z]/g) ?? [];
  const content = new Set(queryContentTokens(query));
  const out: string[] = [];
  words.forEach((w, i) => {
    if (w.length < 3 || !content.has(w) || /['-]/.test(w)) return;
    if (vocab.tokens.has(w) || vocab.stems.has(stemToken(w))) return;
    if (/(?:ed|ing|ly|ize|ise)$/.test(w)) return; // verb / adverb forms
    if (VERB_PREV.has(words[i - 1] ?? "")) return; // "I buy", "to fix"
    if (colloquialClinicalTerms(w)) return; // "coffee", "zapped" map to clinical terms
    if (isLikelyTypo(w)) return;
    out.push(w);
  });
  return out;
}

export function findUnknownEntities(query: string): string[] {
  const index = getCorpusIndex();
  const out: string[] = unknownSubjectWords(query);
  const raw = query.match(/[A-Za-z0-9][A-Za-z0-9-]*[A-Za-z0-9]/g) ?? [];
  for (const tok of raw) {
    const hasLetter = /[A-Za-z]/.test(tok);
    const hasDigit = /\d/.test(tok);
    // Only product/drug-code shaped tokens (letters + digits). Plain ALL-CAPS
    // words are usually emphasis ("NOT", "STAT"), not entities.
    if (!(hasLetter && hasDigit)) continue;
    if (/^\d+(st|nd|rd|th|yo|y|kg|ml|mg|hr|h|min|v|kv)$/i.test(tok)) continue; // ordinals & units
    // Judge only the alphabetic parts: bare numbers ("999") occur all over the corpus.
    const alphaParts = tok
      .toLowerCase()
      .split("-")
      .filter((p) => p.length >= 2 && /[a-z]/.test(p));
    if (alphaParts.length === 0) continue;
    const known =
      index.termDocFreq(tok.toLowerCase()) > 0 || alphaParts.every((p) => index.termDocFreq(p) > 0);
    if (!known) out.push(tok);
  }
  return Array.from(new Set(out));
}
