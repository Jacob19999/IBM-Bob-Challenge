import { getCorpusIndex } from "./corpus-loader.js";
import { matchTokens } from "./graph-explorer.js";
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
]);

/**
 * Light stemmer so "decontaminate" ≈ "decontamination", "acids" ≈ "acid",
 * "applied" ≈ "apply" ≈ "applying".
 */
export function stemToken(t: string): string {
  let s = t.toLowerCase();
  if (s.length > 4 && /(ied|ies)$/.test(s)) s = `${s.slice(0, -3)}y`;
  else if (s.length > 5 && s.endsWith("ing")) s = s.slice(0, -3);
  else if (s.length > 5 && s.endsWith("ed") && !s.endsWith("eed")) s = s.slice(0, -2);
  else if (s.length > 4 && s.endsWith("s") && !s.endsWith("ss")) s = s.slice(0, -1);
  return s.length > 7 ? s.slice(0, 7) : s;
}

const QUERY_NEGATION_RX = /\b(not|never|avoid|don'?t|shouldn'?t|mustn'?t|contraindicat\w*)\b/i;
const TEXT_NEGATION_RX = /\b(do not|don't|never|avoid|should not|must not|is not recommended|contraindicated)\b/i;

export function queryContentTokens(query: string): string[] {
  return Array.from(
    new Set(matchTokens(query).filter((t) => !GENERIC_QUERY_TOKENS.has(t) && !/^\d+(\.\d+)?%?$/.test(t))),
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
  if (/how (do|should|to)|steps?|stabiliz|manage|treat|decontam|irrigat|cool|dress|cover/.test(q)) out.add("stabilization");
  if (/antidote|hydroxocobalamin|gluconate|cyanide|methemoglobin/.test(q)) out.add("antidote");
  if (/fluid|parkland|brooke|ringer|\blr\b|\bml\b|rate|bolus|resuscitat|urine|\buop\b/.test(q)) out.add("fluid");
  if (/airway|intubat|inhal|stridor|hoarse|soot|smoke|oxygen|carbon monoxide|\bco\b/.test(q)) out.add("airway");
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
    text: quote,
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

  const relevance = (text: string): { hits: number; extra: number } => {
    const stems = new Set(matchTokens(text).map(stemToken));
    let hits = negatedQuery && TEXT_NEGATION_RX.test(text) ? 1 : 0;
    let extra = 0;
    for (const s of primaryStems) if (stems.has(s)) hits += 1;
    for (const s of extraStems) if (stems.has(s)) extra += 1;
    return { hits, extra };
  };

  // 1. Graph edges grounded in the snapshot.
  const edgePool = new Map<string, ClinicalGraphEdge>();
  for (const ed of [...(opts.extraEdges ?? []), ...snapshot.activeGraphEdges]) {
    edgePool.set(`${ed.source}|${ed.relation}|${ed.target}`, ed);
  }
  const intentRelations = new Set(Array.from(intents).flatMap((i) => INTENT_RELATIONS[i]));
  const scoredEdges = Array.from(edgePool.values())
    .map((ed) => {
      const r = relevance(`${ed.source} ${ed.target} ${ed.conditions.join(" ")}`);
      const q = relevance(ed.evidence[0]?.quote ?? "");
      const intentBoost = intentRelations.has(ed.relation) ? 1.5 : 0;
      const score = r.hits * 2 + q.hits + 0.5 * (r.extra + q.extra) + intentBoost;
      const eligible =
        primaryStems.size === 0
          ? intentBoost > 0
          : r.hits + q.hits >= minHits || (r.hits >= 1 && intentBoost > 0);
      return { ed, score, eligible };
    })
    .filter((x) => x.eligible)
    .sort((a, b) => b.score - a.score);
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
  if (primaryStems.size > 0) {
    interface Cand {
      p: SnapshotPassage;
      s: string;
      score: number;
    }
    const cands: Cand[] = [];
    for (const p of snapshot.passages) {
      const sentences = p.text
        .split(/(?<=[.!?])\s+|\n+/)
        .map((s) => s.trim())
        // Skip markdown table rows — poor, context-free quotations.
        .filter((s) => s.length >= 30 && s.length <= 340 && (s.match(/\|/g)?.length ?? 0) < 2);
      for (const s of sentences) {
        const r = relevance(s);
        if (r.hits < minHits) continue;
        let score = r.hits * 2 + 0.5 * r.extra;
        if (DIRECTIVE_RX.test(s)) score += 1;
        if (intents.has("contraindication") && categorizeClinicalText(s) === "contraindication") score += 1.5;
        score += Math.max(0, 0.6 - p.sourceNum * 0.03); // mild retrieval-rank prior
        if (p.authority_tier.startsWith("5_")) score -= 1.5; // product/spec rules rank below clinical guidance
        if (opts.population === "adult" && /\b(pediatric|paediatric|child|children|infant)/i.test(s)) score -= 2;
        if (opts.population === "pediatric" && /\badults?\b/i.test(s) && !/\b(child|pediatric)/i.test(s)) score -= 2;
        cands.push({ p, s, score });
      }
    }
    cands.sort((a, b) => b.score - a.score);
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
      const category = categorizeClinicalText(c.s);
      claims.push({
        id: `${prefix}_ext_${c.p.sourceNum}_${n}`,
        category,
        epistemicKind: epistemicFor(category),
        title: `${CATEGORY_TITLE[category]} — ${clip(c.p.section_path.split(/\s*[>›/]\s*/).pop() || c.p.doc_title, 48)}`,
        text: key,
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
export function findUnknownEntities(query: string): string[] {
  const index = getCorpusIndex();
  const out: string[] = [];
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
