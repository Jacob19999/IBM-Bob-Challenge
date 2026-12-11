import crypto from "node:crypto";
import { allMechanisms, type CaseInput } from "@triaggent/shared";
import { getCorpusIndex, tokenizeClinical } from "./corpus-loader.js";
import { edgeKey, matchGraphNodes } from "./graph-explorer.js";
import { RELATION_PRIORITY, TIER_WEIGHT } from "./planner-retriever.js";
import type {
  BurnVisualObservation,
  ClinicalGraphEdge,
  ClinicalGraphNode,
  CorpusPassage,
  EvidenceSnapshot,
  FreeformQueryFilters,
  SnapshotPassage,
} from "./types.js";

export interface FreeformQueryOptions {
  query: string;
  caseInput?: Partial<CaseInput>;
  visualObservation?: BurnVisualObservation;
  filters?: FreeformQueryFilters;
  /** default 14, clamped 1..20 */
  maxPassages?: number;
}

export interface QuerySnapshotResult {
  snapshot: EvidenceSnapshot;
  matchedNodeIds: string[];
  querySubgraph: {
    nodes: ClinicalGraphNode[];
    edges: ClinicalGraphEdge[];
  };
}

/**
 * Lay / responder phrasing mapped to the clinical vocabulary the corpus uses
 * ("spilled hot coffee" → scald first aid). Used both for BM25 expansion and,
 * via colloquialClinicalTerms(), as primary claim-matching terms.
 */
const COLLOQUIAL: Array<{ rx: RegExp; expansion: string }> = [
  {
    rx: /\b(coffee|tea|soup|kettle|boiling|hot (?:water|liquid|drink|oil|grease|bath)|spill(?:ed)?|splash(?:ed)? (?:with|by) hot)\b/i,
    expansion: "scald burn first aid cool running water",
  },
  { rx: /\b(kid|kids|son|daughter|toddler|my child|little one)\b/i, expansion: "pediatric children" },
  {
    rx: /\b(zap(?:ped)?|electrocut\w*|power ?lines?|live wire|outlet|got shocked)\b/i,
    expansion: "electrical injury cardiac monitoring ecg",
  },
  { rx: /\b(breath(?:ed|ing) (?:in )?smoke|smoke inhal\w*|house fire)\b/i, expansion: "smoke inhalation injury airway" },
  { rx: /\bsunburn(?:ed|t)?\b/i, expansion: "superficial first degree burn" },
  { rx: /\b(blood ?(?:tests?|work|draws?|levels?)|lab(?:oratory)? (?:tests?|work|values?)|labs)\b/i, expansion: "laboratory tests levels" },
  {
    rx: /\btransfer (?:forms?|paperwork|packets?|documents?|documentation|records?|summary)\b/i,
    expansion: "transferring hospital sends receiving facility medical records",
  },
  {
    rx: /\b(drain cleaner|oven cleaner|bleach|battery acid|pool chemicals?|wet cement|concrete|caustic|lye)\b/i,
    expansion: "chemical burn alkali acid irrigation water decontamination",
  },
];

/** Clinical terms implied by lay phrasing in the question (empty when none). */
export function colloquialClinicalTerms(query: string): string {
  return COLLOQUIAL.filter((c) => c.rx.test(query))
    .map((c) => c.expansion)
    .join(" ");
}

export const ACTION_QUERY_RX =
  /\b(what (?:should|do|to) (?:i |we |you )?do|what now|next steps?|first steps?|how (?:do i|should (?:i|we)|to) (?:manage|treat|stabiliz\w*|handle|care)|recommend\w*|initial (?:care|management|steps?)|action plan|manag\w*|stabiliz\w*)\b/i;

const TBSA_ESTIMATION_RX =
  /\b(rule of nines|lund[- ]?browder|palm method|how (?:do i|to|does)[^?]{0,30}(?:estimate|calculate|measure|determine)|what is (?:tbsa|total body surface area|the rule of nines)|define tbsa|counted in (?:the )?tbsa)\b/i;

const PURE_FLUID_TOPIC_RX = /\b(parkland|brooke|urine output|uop|albumin|fluid creep|catheter)\b/i;

export function extractQueryTbsa(query: string): number | null {
  const explicit = query.match(/\btbsa\s*(?:of|is|=|:|at|around|about)?\s*(\d{1,3}(?:\.\d)?)\b/i);
  if (explicit) {
    const n = Number(explicit[1]);
    if (n >= 0 && n <= 100) return n;
  }
  if (/\b(tbsa|burn(?:ed|s)?|body\s+surface)\b/i.test(query)) {
    const pct = query.match(/\b(\d{1,3}(?:\.\d)?)\s*(?:%|percent)\b/i);
    if (pct) {
      const n = Number(pct[1]);
      if (n >= 0 && n <= 100) return n;
    }
  }
  return null;
}

export function isTbsaEstimationQuery(query: string): boolean {
  return TBSA_ESTIMATION_RX.test(query);
}

function extractQueryAge(query: string): number | undefined {
  const explicit = query.match(/\b(\d{1,3})\s*(?:-|\s)?(?:years?|yrs?|y\/o|yo|year-old)\b/i);
  if (explicit) {
    const n = Number(explicit[1]);
    if (n >= 0 && n <= 120) return n;
  }
  const spoken = query.match(
    /\b(?:age(?:d|\s+of|\s+is)?|(?:patient|user|person|victim|child|kid|boy|girl|teen|teenager|male|female|he|she|they)\s+(?:is|'s|are)|and\s+is)\s+(\d{1,3})\b(?!\s*(?:%|percent|kg|kgs|kilo|lb|lbs|ml|mg|min|hr|hour|cm|mm|v|kv|f|c|°))/i,
  );
  if (spoken) {
    const n = Number(spoken[1]);
    if (n >= 0 && n <= 120) return n;
  }
  return undefined;
}

export function clinicalScenarioTerms(query: string, caseInput?: Partial<CaseInput>): string {
  if (isTbsaEstimationQuery(query) || PURE_FLUID_TOPIC_RX.test(query)) return "";
  const queryTbsa = extractQueryTbsa(query);
  const tbsa =
    queryTbsa ??
    (typeof caseInput?.tbsaPercent === "number" && caseInput.tbsaPercent > 0 ? caseInput.tbsaPercent : null);
  if (tbsa === null || tbsa <= 0) return "";
  if (!ACTION_QUERY_RX.test(query)) return "";

  const parts: string[] = [];
  if (tbsa >= 20) {
    parts.push(
      "major burn initial management stabilization airway breathing circulation fluid resuscitation lactated ringer burn center referral transfer hypothermia sterile dry dressing",
    );
  } else if (tbsa >= 10) {
    parts.push("burn center referral transfer initial management stabilization airway wound care");
  } else {
    parts.push("burn first aid cool running water wound care");
  }

  const age = typeof caseInput?.ageYears === "number" ? caseInput.ageYears : extractQueryAge(query);
  if (typeof age === "number" && age < 18) {
    parts.push("pediatric burn center");
    if (age < 14) parts.push("children");
  }
  return parts.join(" ");
}

/** Deterministic burn-care abbreviation / synonym expansion. */
const SYNONYMS: Array<{ rx: RegExp; expansion: string }> = [
  { rx: /\bhf\b|hydrofluoric/i, expansion: "hydrofluoric acid calcium gluconate" },
  { rx: /\blr\b|ringer/i, expansion: "lactated ringer" },
  { rx: /\bparkland\b|\bbrooke\b/i, expansion: "2 ml 4 ml fluid resuscitation tbsa" },
  { rx: /\bco\b|carbon monoxide|\bcyanide\b/i, expansion: "carbon monoxide cyanide hydroxocobalamin carboxyhemoglobin" },
  { rx: /escharotomy/i, expansion: "circumferential compartment syndrome" },
  { rx: /\baba\b/i, expansion: "american burn association referral criteria" },
  { rx: /\bemtala\b/i, expansion: "interfacility transfer certificate stabilizing" },
  { rx: /\buop\b|urine output/i, expansion: "urine output ml kg hr titrate" },
  { rx: /\binhal|smoke|stridor|hoarse/i, expansion: "inhalation injury airway intubation" },
  { rx: /\bairway\b|red[- ]?flags?/i, expansion: "stridor hoarseness soot carbonaceous sputum facial burns inhalation injury intubation" },
  { rx: /\bice\b|cool(ing)?\b/i, expansion: "cool running water hypothermia do not apply ice" },
  { rx: /\bpeds?\b|pediatric|child|infant/i, expansion: "pediatric children" },
  { rx: /electric|voltage|lightning/i, expansion: "electrical injury cardiac monitoring myoglobin" },
  { rx: /chemical|acid|alkali|lime|decon/i, expansion: "chemical burn decontamination irrigation brush off" },
  ...COLLOQUIAL,
];

export function expandClinicalQuery(query: string): string {
  const adds: string[] = [];
  for (const s of SYNONYMS) {
    if (s.rx.test(query)) adds.push(s.expansion);
  }
  if (/\btbsa\b/i.test(query) && (extractQueryTbsa(query) === null || isTbsaEstimationQuery(query))) {
    adds.push("total body surface area rule of nines");
  }
  const scenario = clinicalScenarioTerms(query);
  if (scenario) adds.push(scenario);
  return adds.join(" ");
}

function caseSupplementalQuery(c: Partial<CaseInput>): string | null {
  const parts: string[] = [];
  if (c.mechanism) {
    parts.push(...allMechanisms({ mechanism: c.mechanism, additionalMechanisms: c.additionalMechanisms }));
  }
  if (typeof c.ageYears === "number") parts.push(c.ageYears < 14 ? "pediatric children" : "adult");
  if (typeof c.tbsaPercent === "number" && c.tbsaPercent >= 20) parts.push("major burn");
  if (c.burnDepth && c.burnDepth !== "unknown") parts.push(c.burnDepth.replace(/_/g, " "));
  if (c.burnRegions?.length) parts.push(...c.burnRegions.map((r) => r.replace(/_/g, " ")));
  if (c.inhalationSigns?.length) parts.push(...c.inhalationSigns.map((s) => s.replace(/_/g, " ")));
  if (c.inhalationInjury) parts.push("inhalation injury airway");
  if (c.concomitantTrauma) parts.push("concomitant trauma");
  if (c.chemicalAgent) parts.push(c.chemicalAgent);
  if (c.electricalVoltage && c.electricalVoltage !== "none") parts.push(`${c.electricalVoltage} voltage electrical`);
  return parts.length ? `burn ${parts.join(" ")}` : null;
}

export function passagePassesFilters(p: CorpusPassage, f?: FreeformQueryFilters): boolean {
  if (!f) return true;
  if (f.collections?.length && !f.collections.includes(p.collection)) return false;
  if (f.authorityTiers?.length && !f.authorityTiers.includes(p.authority_tier)) return false;
  if (f.clinicalTags?.length && !p.clinical_tags.some((t) => f.clinicalTags!.includes(t))) return false;
  return true;
}

/**
 * General-purpose free-form hybrid retriever for chat, voice and the Knowledge
 * Query Workbench. Freezes a 1-indexed EvidenceSnapshot [1..N].
 */
export function buildQueryEvidenceSnapshot(opts: FreeformQueryOptions): QuerySnapshotResult {
  const index = getCorpusIndex();
  const maxPassages = Math.max(1, Math.min(20, Math.round(opts.maxPassages ?? 14)));
  const kRrf = 60;
  const filters = opts.filters;

  // 1. Query decomposition + synonym expansion
  const query = opts.query.trim();
  const subQueries: string[] = [];
  if (query) subQueries.push(query);
  const expansion = expandClinicalQuery(query);
  if (expansion) subQueries.push(`${query} ${expansion}`);
  const scenario = clinicalScenarioTerms(query, opts.caseInput);
  if (scenario && !expansion.includes(scenario)) subQueries.push(`${query} ${scenario}`);
  if (opts.caseInput) {
    const sup = caseSupplementalQuery(opts.caseInput);
    if (sup) subQueries.push(`${sup} ${query}`.trim());
  }
  const visualTerms = opts.visualObservation?.ragQueryTerms ?? [];
  if (visualTerms.length) subQueries.push(visualTerms.join(" "));
  // Rare-term channel: synonym expansion can drown the question's specific
  // subject ("ammonia" under generic smoke-inhalation passages), so rare query
  // terms get a sub-query of their own, weighted twice.
  const rare = Array.from(new Set(tokenizeClinical(query))).filter((t) => {
    const df = index.termDocFreq(t);
    return t.length >= 4 && df >= 1 && df <= 45 && /[a-z]/.test(t);
  });
  if (rare.length) subQueries.push(`${rare.join(" ")} ${rare.join(" ")} ${query}`);

  interface CandidateScore {
    passage: CorpusPassage;
    score: number;
    channels: Set<SnapshotPassage["retrievalChannels"][number]>;
  }
  const pool = new Map<string, CandidateScore>();
  const addScore = (
    p: CorpusPassage,
    delta: number,
    channel: SnapshotPassage["retrievalChannels"][number],
  ) => {
    if (!passagePassesFilters(p, filters)) return;
    const tierMult = TIER_WEIGHT[p.authority_tier] ?? 1.0;
    const existing = pool.get(p.passage_id);
    if (!existing) {
      pool.set(p.passage_id, { passage: p, score: delta * tierMult, channels: new Set([channel]) });
    } else {
      existing.score += delta * tierMult;
      existing.channels.add(channel);
    }
  };

  // 2. Channel 1 — filtered BM25 + RRF (k = 60) + tier weight. When filters are
  //    narrow, widen the BM25 window so filtered candidates still surface.
  const bm25TopK = filters && (filters.collections?.length || filters.authorityTiers?.length || filters.clinicalTags?.length) ? 120 : 24;
  for (const sq of subQueries) {
    const hits = index.bm25Search(sq, bm25TopK).filter((h) => passagePassesFilters(h.passage, filters));
    hits.slice(0, 24).forEach((hit, rank) => addScore(hit.passage, 1 / (kRrf + rank + 1), "bm25"));
  }

  // 3. Channel 2 — Qwen3-Embedding-8B semantic neighbor expansion
  const topSeeds = Array.from(pool.values()).sort((a, b) => b.score - a.score).slice(0, 8);
  for (const seed of topSeeds) {
    const neighbors = index.neighborsByPassageId.get(seed.passage.passage_id) ?? [];
    for (const nb of neighbors.slice(0, 4)) {
      if (nb.score < 0.62) continue;
      const nbPassage = index.passageById.get(nb.passage_id);
      if (nbPassage) addScore(nbPassage, 0.014 * nb.score, "qwen3_neighbor");
    }
  }

  // 4. Channel 3 — GV100 entity matching + 1-hop traversal
  const extraRetrievalTerms = [expansion, scenario && !expansion.includes(scenario) ? scenario : ""].filter(Boolean).join(" ");
  const matchText = [query, ...visualTerms].join(" ");
  const matched = matchGraphNodes(matchText, {
    mode: "query",
    limit: 12,
    extraTokens: tokenizeClinical(extraRetrievalTerms),
  });
  const matchedNodeIds = matched.map((m) => m.node.id);
  const edgeCandidates = new Map<string, { edge: ClinicalGraphEdge; score: number }>();
  const qTokens = new Set(tokenizeClinical(`${query} ${extraRetrievalTerms}`));
  const edgeRelevance = (ed: ClinicalGraphEdge): number => {
    const toks = tokenizeClinical(`${ed.source} ${ed.target} ${ed.conditions.join(" ")}`);
    let hits = 0;
    for (const t of toks) if (qTokens.has(t)) hits += 1;
    return hits;
  };
  for (const m of matched) {
    for (const ed of index.edgesByNodeId.get(m.node.id) ?? []) {
      const priority = RELATION_PRIORITY.has(ed.relation) ? 2 : 1;
      const score =
        priority * (TIER_WEIGHT[ed.best_authority_tier] ?? 1) * (1 + edgeRelevance(ed)) * Math.log2(2 + ed.support_count) +
        m.score / 25;
      const k = edgeKey(ed);
      const prev = edgeCandidates.get(k);
      if (!prev || prev.score < score) edgeCandidates.set(k, { edge: ed, score });
    }
  }
  for (const seed of topSeeds) {
    for (const ed of index.edgesByPassageId.get(seed.passage.passage_id) ?? []) {
      if (!RELATION_PRIORITY.has(ed.relation)) continue;
      const k = edgeKey(ed);
      if (!edgeCandidates.has(k)) {
        edgeCandidates.set(k, { edge: ed, score: 1 + edgeRelevance(ed) });
      }
    }
  }
  const rankedEdges = Array.from(edgeCandidates.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 40)
    .map((x) => x.edge);
  for (const ed of rankedEdges) {
    const boost =
      ed.relation === "do_not_do" || ed.relation === "contraindicated_in" || ed.relation === "triggers_referral"
        ? 0.015
        : 0.01;
    for (const ev of ed.evidence.slice(0, 2)) {
      const gp = index.passageById.get(ev.passage_id);
      if (gp) addScore(gp, boost, "gv100_graph");
    }
  }

  // 5. Diversity + freezing
  const ranked = Array.from(pool.values()).sort((a, b) => b.score - a.score);
  const selected: CandidateScore[] = [];
  const docCounts = new Map<string, number>();
  const parentSeen = new Set<string>();
  const pickPass = (docCap: number) => {
    for (const item of ranked) {
      if (selected.length >= maxPassages) return;
      if (item.passage.word_count < 20) continue;
      if (selected.includes(item)) continue;
      const dCount = docCounts.get(item.passage.doc_id) ?? 0;
      const pKey = item.passage.parent_id ?? item.passage.passage_id;
      if (dCount >= docCap || parentSeen.has(pKey)) continue;
      selected.push(item);
      docCounts.set(item.passage.doc_id, dCount + 1);
      parentSeen.add(pKey);
    }
  };
  pickPass(2);
  if (selected.length < maxPassages) pickPass(3);

  const passages: SnapshotPassage[] = selected.map((item, i) => ({
    ...item.passage,
    sourceNum: i + 1,
    retrievalScore: Math.round(item.score * 10000) / 10000,
    retrievalChannels: Array.from(item.channels),
  }));

  const snapshotIds = new Set(passages.map((p) => p.passage_id));
  const activeGraphEdges = rankedEdges
    .filter((ed) => ed.evidence.some((ev) => snapshotIds.has(ev.passage_id)))
    .slice(0, 24);

  // Query subgraph: matched nodes + edges grounded in this snapshot (or adjacent to a match).
  const subEdges = new Map<string, ClinicalGraphEdge>();
  for (const ed of activeGraphEdges) subEdges.set(edgeKey(ed), ed);
  for (const ed of rankedEdges) {
    if (subEdges.size >= 40) break;
    subEdges.set(edgeKey(ed), ed);
  }
  const subNodeIds = new Set<string>(matchedNodeIds);
  for (const ed of subEdges.values()) {
    subNodeIds.add(ed.source);
    subNodeIds.add(ed.target);
  }
  const subNodes = Array.from(subNodeIds)
    .map((id) => index.nodesById.get(id))
    .filter((n): n is ClinicalGraphNode => Boolean(n));

  const snapshot: EvidenceSnapshot = {
    snapshotId: `qsnap_${crypto.randomUUID().slice(0, 12)}`,
    createdAt: new Date().toISOString(),
    corpusVersion: index.corpusVersion,
    corpusSha256: index.corpusSha256,
    graphSchema: index.graphSchema,
    graphStats: index.graphStats,
    plannerSubQueries: subQueries,
    passages,
    activeGraphEdges,
  };

  return {
    snapshot,
    matchedNodeIds,
    querySubgraph: { nodes: subNodes, edges: Array.from(subEdges.values()) },
  };
}
