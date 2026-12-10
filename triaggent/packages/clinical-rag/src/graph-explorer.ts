import { getCorpusIndex, tokenizeClinical, type CorpusIndex } from "./corpus-loader.js";
import { RELATION_PRIORITY, TIER_WEIGHT } from "./planner-retriever.js";
import type {
  ClinicalGraphEdge,
  ClinicalGraphNode,
  ClinicalPath,
  ClinicalPathResult,
  CorpusDocumentsResult,
  GraphOverview,
  GraphQueryParams,
  GraphQueryResult,
  ManifestDocument,
  PassageDetail,
} from "./types.js";

// ---------------------------------------------------------------------------
// Full GV100 Knowledge Graph explorer queries (6,896 nodes / 5,058 edges).
// Everything here is deterministic and read-only over the cached CorpusIndex.
// ---------------------------------------------------------------------------

export const AUTHORITY_TIERS = [
  "1_mandatory_standard",
  "2_clinical_practice_guideline",
  "3_regional_protocol_order_set",
  "4_peer_reviewed_reference",
  "5_product_rule",
] as const;

const MAX_LIMIT_NODES = 150;
const DEFAULT_LIMIT_NODES = 80;
const MAX_LIMIT_EDGES = 300;
const DEFAULT_LIMIT_EDGES = 160;

interface NodeEntry {
  node: ClinicalGraphNode;
  labelLower: string;
  tokens: string[];
  degree: number;
}

/**
 * Function / question words ignored when matching free text against graph
 * concepts (tokenizeClinical keeps 2-letter words such as "is", "of").
 */
const MATCH_STOPWORDS = new Set([
  "a", "an", "as", "at", "be", "by", "do", "if", "in", "is", "it", "of", "on", "or", "so", "to", "up", "we",
  "my", "me", "no", "vs", "what", "how", "when", "where", "which", "who", "why", "should", "would", "could",
  "does", "did", "doing", "there", "their", "they", "them", "these", "those", "about", "after", "before",
  "than", "then", "you", "your", "our", "its", "also", "been", "being", "give", "given", "run", "tell",
  "need", "needs", "best", "much", "many", "some", "more", "most", "very", "into", "onto", "over", "under",
  "each", "other", "such", "only", "same", "while", "where", "whether", "please", "show", "explain",
]);

export function matchTokens(text: string): string[] {
  return tokenizeClinical(text).filter((t) => !MATCH_STOPWORDS.has(t));
}

const nodeEntryCache = new WeakMap<CorpusIndex, NodeEntry[]>();

function nodeEntries(index: CorpusIndex): NodeEntry[] {
  const cached = nodeEntryCache.get(index);
  if (cached) return cached;
  const entries: NodeEntry[] = [];
  for (const node of index.nodesById.values()) {
    entries.push({
      node,
      labelLower: node.label.toLowerCase(),
      tokens: Array.from(new Set(matchTokens(node.label))),
      degree: index.edgesByNodeId.get(node.id)?.length ?? 0,
    });
  }
  nodeEntryCache.set(index, entries);
  return entries;
}

export function edgeKey(ed: ClinicalGraphEdge): string {
  return `${ed.source}|${ed.relation}|${ed.target}`;
}

export function edgeWeight(ed: ClinicalGraphEdge): number {
  const priority = RELATION_PRIORITY.has(ed.relation) ? 1.2 : 1;
  return (TIER_WEIGHT[ed.best_authority_tier] ?? 1) * Math.log2(2 + ed.support_count) * priority;
}

function hubScore(e: NodeEntry): number {
  return e.node.mention_count + e.degree;
}

/**
 * Rank graph nodes against free text.
 * - mode "search" (typeahead): exact > prefix > substring > token coverage, ties by mention_count.
 * - mode "query" (natural-language question): nodes whose full label appears inside the
 *   question, then nodes whose every content token is covered by the question.
 */
export function matchGraphNodes(
  text: string,
  opts?: { mode?: "search" | "query"; limit?: number; extraTokens?: string[] },
): Array<{ node: ClinicalGraphNode; score: number }> {
  const index = getCorpusIndex();
  const mode = opts?.mode ?? "search";
  const limit = opts?.limit ?? 12;
  const q = text.toLowerCase().replace(/\s+/g, " ").trim();
  if (!q) return [];
  const qTokens = new Set([
    ...matchTokens(q),
    ...(opts?.extraTokens ?? []).filter((t) => !MATCH_STOPWORDS.has(t)),
  ]);
  const out: Array<{ node: ClinicalGraphNode; score: number; tie: number }> = [];

  for (const e of nodeEntries(index)) {
    const label = e.labelLower;
    let score = 0;
    if (label === q) {
      score = 100;
    } else if (mode === "search" && q.length >= 2 && label.startsWith(q)) {
      score = 60;
    } else if (label.length >= 4 && e.tokens.length > 0 && q.includes(label)) {
      score = 40 + e.tokens.length * 3;
    } else if (mode === "search" && q.length >= 3 && label.includes(q)) {
      score = 30;
    } else if (e.tokens.length > 0) {
      let hits = 0;
      for (const t of e.tokens) if (qTokens.has(t)) hits += 1;
      if (hits > 0) {
        const coverage = hits / e.tokens.length;
        if (coverage === 1) score = 20 + hits * 2;
        else if (hits >= 2) score = 10 * coverage;
      }
    }
    if (score > 0) out.push({ node: e.node, score, tie: hubScore(e) });
  }

  out.sort((a, b) => b.score - a.score || b.tie - a.tie);
  return out.slice(0, limit).map(({ node, score }) => ({ node, score }));
}

/** Resolve a user-supplied node reference (exact id, case-insensitive id, or best text match). */
export function resolveNodeId(ref: string): string | null {
  const index = getCorpusIndex();
  if (index.nodesById.has(ref)) return ref;
  const lower = ref.toLowerCase().trim();
  if (index.nodesById.has(lower)) return lower;
  const best = matchGraphNodes(lower, { mode: "search", limit: 1 })[0];
  return best ? best.node.id : null;
}

function nodePasses(
  node: ClinicalGraphNode | undefined,
  p: Pick<GraphQueryParams, "nodeTypes" | "authorityTiers" | "collections">,
): boolean {
  if (!node) return false;
  if (p.nodeTypes?.length && !p.nodeTypes.includes(node.type)) return false;
  if (p.authorityTiers?.length && !p.authorityTiers.includes(node.best_authority_tier)) return false;
  if (p.collections?.length && !node.collections.some((c) => p.collections!.includes(c))) return false;
  return true;
}

function edgePasses(
  index: CorpusIndex,
  ed: ClinicalGraphEdge,
  p: Pick<GraphQueryParams, "relations" | "authorityTiers" | "collections">,
): boolean {
  if (p.relations?.length && !p.relations.includes(ed.relation)) return false;
  if (p.authorityTiers?.length && !p.authorityTiers.includes(ed.best_authority_tier)) return false;
  if (p.collections?.length) {
    const ok = ed.evidence.some((ev) => {
      const passage = index.passageById.get(ev.passage_id);
      return passage ? p.collections!.includes(passage.collection) : false;
    });
    if (!ok) return false;
  }
  return true;
}

function clampInt(v: number | undefined, def: number, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return def;
  return Math.max(min, Math.min(max, Math.round(v)));
}

/** Corpus + graph statistics, distributions, top hubs and sample high-authority edges. */
export function getGraphOverview(opts?: { topNodes?: number; topEdges?: number }): GraphOverview {
  const index = getCorpusIndex();
  const topNodes = clampInt(opts?.topNodes, 24, 1, 100);
  const topEdges = clampInt(opts?.topEdges, 24, 1, 100);

  const nodeTypeCounts: Record<string, number> = {};
  for (const n of index.nodesById.values()) {
    nodeTypeCounts[n.type] = (nodeTypeCounts[n.type] ?? 0) + 1;
  }
  const relationCounts: Record<string, number> = {};
  for (const ed of index.edges) {
    relationCounts[ed.relation] = (relationCounts[ed.relation] ?? 0) + 1;
  }

  const topHubs = nodeEntries(index)
    .slice()
    .sort((a, b) => hubScore(b) - hubScore(a))
    .slice(0, topNodes)
    .map((e) => ({ ...e.node, degree: e.degree }));

  // Two strongest edges per relation keeps the sample diverse.
  const byRelation = new Map<string, ClinicalGraphEdge[]>();
  for (const ed of index.edges) {
    const list = byRelation.get(ed.relation) ?? [];
    list.push(ed);
    byRelation.set(ed.relation, list);
  }
  const sampleEdges: ClinicalGraphEdge[] = [];
  for (const list of byRelation.values()) {
    list.sort((a, b) => edgeWeight(b) - edgeWeight(a));
    sampleEdges.push(...list.slice(0, 2));
  }
  sampleEdges.sort((a, b) => edgeWeight(b) - edgeWeight(a));

  return {
    corpusVersion: index.corpusVersion,
    corpusSha256: index.corpusSha256,
    documentCount: index.documents.length || index.passagesByDocId.size,
    passageCount: index.passages.length,
    graphStats: index.graphStats,
    nodeTypeCounts,
    relationCounts,
    collections: index.collectionsMeta,
    parsers: index.parsersMeta,
    clinicalTagCounts: index.clinicalTagCounts,
    authorityTiers: [...AUTHORITY_TIERS],
    topHubs,
    sampleEdges: sampleEdges.slice(0, topEdges),
  };
}

/**
 * Filtered graph search / neighborhood expansion with hard caps
 * (limitNodes <= 150, limitEdges <= 300).
 */
export function queryGraph(params: GraphQueryParams): GraphQueryResult {
  const index = getCorpusIndex();
  const limitNodes = clampInt(params.limitNodes, DEFAULT_LIMIT_NODES, 1, MAX_LIMIT_NODES);
  const limitEdges = clampInt(params.limitEdges, DEFAULT_LIMIT_EDGES, 0, MAX_LIMIT_EDGES);
  const hops: 1 | 2 = params.hops === 2 ? 2 : 1;

  const nodeIds = new Set<string>();
  const edgeMap = new Map<string, ClinicalGraphEdge>();
  let seedNodeIds: string[] = [];

  if (params.centerNodeId) {
    const center = resolveNodeId(params.centerNodeId);
    if (center) {
      seedNodeIds = [center];
      nodeIds.add(center);
      let frontier = [center];
      for (let h = 0; h < hops; h += 1) {
        const next: string[] = [];
        for (const nid of frontier) {
          for (const ed of index.edgesByNodeId.get(nid) ?? []) {
            if (!edgePasses(index, ed, params)) continue;
            const other = ed.source === nid ? ed.target : ed.source;
            if (other !== center && !nodePasses(index.nodesById.get(other), params)) continue;
            edgeMap.set(edgeKey(ed), ed);
            if (!nodeIds.has(other)) {
              nodeIds.add(other);
              next.push(other);
            }
          }
        }
        frontier = next;
      }
    }
  } else if (params.q && params.q.trim()) {
    const seeds = matchGraphNodes(params.q, { mode: "search", limit: 400 })
      .filter((m) => nodePasses(m.node, params))
      .slice(0, Math.max(1, Math.min(24, Math.floor(limitNodes / 3))));
    seedNodeIds = seeds.map((s) => s.node.id);
    for (const s of seedNodeIds) nodeIds.add(s);
    for (const nid of seedNodeIds) {
      for (const ed of index.edgesByNodeId.get(nid) ?? []) {
        if (!edgePasses(index, ed, params)) continue;
        const other = ed.source === nid ? ed.target : ed.source;
        if (!nodeIds.has(other) && !nodePasses(index.nodesById.get(other), params)) continue;
        edgeMap.set(edgeKey(ed), ed);
        nodeIds.add(other);
      }
    }
  } else {
    const hubs = nodeEntries(index)
      .filter((e) => nodePasses(e.node, params))
      .sort((a, b) => hubScore(b) - hubScore(a))
      .slice(0, Math.max(1, Math.floor(limitNodes * 0.5)));
    seedNodeIds = hubs.map((h) => h.node.id);
    for (const h of seedNodeIds) nodeIds.add(h);
    const candidateEdges = index.edges
      .filter(
        (ed) =>
          edgePasses(index, ed, params) &&
          nodePasses(index.nodesById.get(ed.source), params) &&
          nodePasses(index.nodesById.get(ed.target), params),
      )
      .sort((a, b) => edgeWeight(b) - edgeWeight(a));
    for (const ed of candidateEdges) {
      if (nodeIds.has(ed.source) || nodeIds.has(ed.target) || edgeMap.size < limitEdges / 2) {
        edgeMap.set(edgeKey(ed), ed);
        nodeIds.add(ed.source);
        nodeIds.add(ed.target);
      }
      if (edgeMap.size >= limitEdges * 2) break;
    }
  }

  const totalMatchedNodes = nodeIds.size;
  const totalMatchedEdges = edgeMap.size;

  // Truncate: seeds first, then nodes by hub score.
  const seedSet = new Set(seedNodeIds);
  const rankedNodes = Array.from(nodeIds)
    .map((id) => index.nodesById.get(id))
    .filter((n): n is ClinicalGraphNode => Boolean(n))
    .sort((a, b) => {
      const sa = seedSet.has(a.id) ? 1 : 0;
      const sb = seedSet.has(b.id) ? 1 : 0;
      if (sa !== sb) return sb - sa;
      const da = a.mention_count + (index.edgesByNodeId.get(a.id)?.length ?? 0);
      const db = b.mention_count + (index.edgesByNodeId.get(b.id)?.length ?? 0);
      return db - da;
    })
    .slice(0, limitNodes);
  const keptIds = new Set(rankedNodes.map((n) => n.id));
  const keptEdges = Array.from(edgeMap.values())
    .filter((ed) => keptIds.has(ed.source) && keptIds.has(ed.target))
    .sort((a, b) => edgeWeight(b) - edgeWeight(a))
    .slice(0, limitEdges);

  return {
    nodes: rankedNodes,
    edges: keptEdges,
    totalMatchedNodes,
    totalMatchedEdges,
    truncated: rankedNodes.length < totalMatchedNodes || keptEdges.length < totalMatchedEdges,
    seedNodeIds: seedNodeIds.filter((id) => keptIds.has(id)),
  };
}

/**
 * Lexical concept family: the node itself plus nodes whose label contains its
 * label as a whole-word phrase ("hydrofluoric acid" → "hydrofluoric acid burn",
 * "dermal hydrofluoric acid exposure", …). Used only to bridge the absence of
 * entity resolution in the extraction graph; bridges are reported separately
 * from verified evidence edges.
 */
function conceptFamily(index: CorpusIndex, nodeId: string, limit = 40): string[] {
  const node = index.nodesById.get(nodeId);
  if (!node) return [nodeId];
  const label = node.label.toLowerCase();
  if (label.length < 4) return [nodeId];
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const rx = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`);
  const members = nodeEntries(index)
    .filter((e) => e.node.id !== nodeId && e.degree > 0 && rx.test(e.labelLower))
    .sort((a, b) => hubScore(b) - hubScore(a))
    .slice(0, limit)
    .map((e) => e.node.id);
  return [nodeId, ...members];
}

/**
 * Undirected shortest-path search between two clinical concepts. Tries exact
 * nodes first; if no path exists within maxDepth, searches between the two
 * lexical concept families (alias hops do not count toward maxDepth).
 */
export function findClinicalPaths(params: {
  fromNodeId: string;
  toNodeId: string;
  maxDepth?: number;
  maxPaths?: number;
}): ClinicalPathResult {
  const index = getCorpusIndex();
  const maxDepth = clampInt(params.maxDepth, 3, 1, 4);
  const maxPaths = clampInt(params.maxPaths, 3, 1, 5);
  const fromId = resolveNodeId(params.fromNodeId);
  const toId = resolveNodeId(params.toNodeId);
  const fromNode = fromId ? index.nodesById.get(fromId) ?? null : null;
  const toNode = toId ? index.nodesById.get(toId) ?? null : null;
  if (!fromId || !toId || !fromNode || !toNode) {
    return { fromNode, toNode, resolution: "none", paths: [] };
  }
  if (fromId === toId) {
    return { fromNode, toNode, resolution: "direct", paths: [{ nodeIds: [fromId], edges: [], aliasBridges: [] }] };
  }

  const bestEdgeBetween = (a: string, b: string): ClinicalGraphEdge | null => {
    let best: ClinicalGraphEdge | null = null;
    for (const ed of index.edgesByNodeId.get(a) ?? []) {
      if ((ed.source === a && ed.target === b) || (ed.source === b && ed.target === a)) {
        if (!best || edgeWeight(ed) > edgeWeight(best)) best = ed;
      }
    }
    return best;
  };

  const search = (sources: string[], targets: Set<string>) => {
    const dist = new Map<string, number>();
    const parents = new Map<string, string[]>();
    for (const s of sources) dist.set(s, 0);
    let frontier = [...sources];
    const hits: string[] = [];
    for (const s of sources) if (targets.has(s)) hits.push(s);
    for (let depth = 1; depth <= maxDepth && frontier.length > 0 && hits.length === 0; depth += 1) {
      const next: string[] = [];
      for (const nid of frontier) {
        for (const ed of index.edgesByNodeId.get(nid) ?? []) {
          const other = ed.source === nid ? ed.target : ed.source;
          const d = dist.get(other);
          if (d === undefined) {
            dist.set(other, depth);
            parents.set(other, [nid]);
            next.push(other);
            if (targets.has(other)) hits.push(other);
          } else if (d === depth) {
            const ps = parents.get(other)!;
            if (!ps.includes(nid)) ps.push(nid);
          }
        }
      }
      frontier = next;
    }
    return { dist, parents, hits };
  };

  const enumerate = (
    parents: Map<string, string[]>,
    sourceSet: Set<string>,
    hits: string[],
  ): ClinicalPath[] => {
    const out: ClinicalPath[] = [];
    const seen = new Set<string>();
    const walk = (nid: string, acc: string[]) => {
      if (out.length >= maxPaths) return;
      if (sourceSet.has(nid)) {
        let nodeIds = [nid, ...acc];
        const aliasBridges: Array<{ from: string; to: string }> = [];
        if (nodeIds[0] !== fromId) {
          aliasBridges.push({ from: fromId, to: nodeIds[0]! });
          nodeIds = [fromId, ...nodeIds];
        }
        if (nodeIds[nodeIds.length - 1] !== toId) {
          aliasBridges.push({ from: nodeIds[nodeIds.length - 1]!, to: toId });
          nodeIds = [...nodeIds, toId];
        }
        const key = nodeIds.join("→");
        if (seen.has(key)) return;
        seen.add(key);
        const edges: ClinicalGraphEdge[] = [];
        for (let i = 0; i < nodeIds.length - 1; i += 1) {
          const ed = bestEdgeBetween(nodeIds[i]!, nodeIds[i + 1]!);
          if (ed) edges.push(ed);
        }
        out.push({ nodeIds, edges, aliasBridges });
        return;
      }
      const ps = (parents.get(nid) ?? []).slice().sort((x, y) => {
        const ex = bestEdgeBetween(x, nid);
        const ey = bestEdgeBetween(y, nid);
        return (ey ? edgeWeight(ey) : 0) - (ex ? edgeWeight(ex) : 0);
      });
      for (const p of ps) walk(p, [nid, ...acc]);
    };
    for (const h of hits) walk(h, []);
    return out;
  };

  // 1. Exact endpoints.
  const direct = search([fromId], new Set([toId]));
  if (direct.hits.length > 0) {
    return {
      fromNode,
      toNode,
      resolution: "direct",
      paths: enumerate(direct.parents, new Set([fromId]), direct.hits),
    };
  }

  // 2. Concept families (lexical alias bridging at either end).
  const fromFam = conceptFamily(index, fromId);
  const toFam = new Set(conceptFamily(index, toId));
  const fam = search(fromFam, toFam);
  if (fam.hits.length === 0) return { fromNode, toNode, resolution: "none", paths: [] };
  // Prefer hits whose path is shortest (BFS order already guarantees minimal depth).
  const paths = enumerate(fam.parents, new Set(fromFam), fam.hits).sort(
    (a, b) => a.nodeIds.length - b.nodeIds.length || a.aliasBridges.length - b.aliasBridges.length,
  );
  return { fromNode, toNode, resolution: "concept_family", paths };
}

/** Filter the 103-document manifest. */
export function listCorpusDocuments(params?: {
  collection?: string;
  tag?: string;
  parser?: string;
  q?: string;
}): CorpusDocumentsResult {
  const index = getCorpusIndex();
  const q = params?.q?.toLowerCase().trim();
  const documents: ManifestDocument[] = index.documents.filter((d) => {
    if (params?.collection && d.collection !== params.collection) return false;
    if (params?.parser && d.parser_used !== params.parser) return false;
    if (params?.tag && !d.clinical_tags.includes(params.tag)) return false;
    if (q) {
      const hay = `${d.title} ${d.publisher ?? ""} ${d.doc_id}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  return { total: documents.length, documents };
}

/** Passage + sibling section context + Qwen3 semantic neighbors + GV100 edges. */
export function getPassageDetail(passageId: string): PassageDetail | null {
  const index = getCorpusIndex();
  const passage = index.passageById.get(passageId);
  if (!passage) return null;

  const docPassages = index.passagesByDocId.get(passage.doc_id) ?? [];
  const pos = docPassages.findIndex((p) => p.passage_id === passage.passage_id);
  const siblingPassages = docPassages.filter((p, i) => {
    if (p.passage_id === passage.passage_id) return false;
    if (passage.parent_id && p.parent_id === passage.parent_id) return true;
    return Math.abs(i - pos) <= 1;
  });

  const semanticNeighbors = (index.neighborsByPassageId.get(passageId) ?? [])
    .map((nb) => {
      const p = index.passageById.get(nb.passage_id);
      return p ? { passage: p, score: Math.round(nb.score * 1000) / 1000 } : null;
    })
    .filter((x): x is { passage: (typeof index.passages)[number]; score: number } => Boolean(x))
    .slice(0, 8);

  return {
    passage,
    document: index.documentsById.get(passage.doc_id) ?? null,
    siblingPassages,
    semanticNeighbors,
    connectedEdges: index.edgesByPassageId.get(passageId) ?? [],
  };
}

/** All passages of one document (for the Document Corpus Browser). */
export function getDocumentPassages(docId: string): {
  document: ManifestDocument | null;
  passages: Array<{
    passage_id: string;
    section_path: string;
    page_start: number;
    word_count: number;
    clinical_tags: string[];
    text: string;
    edgeCount: number;
    neighborCount: number;
  }>;
} {
  const index = getCorpusIndex();
  return {
    document: index.documentsById.get(docId) ?? null,
    passages: (index.passagesByDocId.get(docId) ?? []).map((p) => ({
      passage_id: p.passage_id,
      section_path: p.section_path,
      page_start: p.page_start,
      word_count: p.word_count,
      clinical_tags: p.clinical_tags,
      text: p.text,
      edgeCount: index.edgesByPassageId.get(p.passage_id)?.length ?? 0,
      neighborCount: index.neighborsByPassageId.get(p.passage_id)?.length ?? 0,
    })),
  };
}
