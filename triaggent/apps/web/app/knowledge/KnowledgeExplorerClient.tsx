"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  BurnVisualObservation,
  ClinicalGraphEdge,
  ClinicalGraphNode,
  ClinicalPathResult,
  CorpusDocumentsResult,
  CorpusPassage,
  EvidenceSnapshot,
  GraphOverview,
  GraphQueryResult,
  KnowledgeQueryResult,
  ManifestDocument,
  PassageDetail,
} from "@triaggent/clinical-rag/types";
import type { CaseInput, Mechanism } from "@triaggent/shared";
import { Badge, Button, Card, PhoneIcon, SectionLabel } from "../components/ui";
import { BurnPhotoUploader } from "../components/BurnPhotoUploader";
import { VoiceCallModal } from "../components/VoiceCallModal";
import { CitedResponseCard } from "../intake/CitedResponseCard";
import { MathReceiptCompact, ToolTraceAccordion, WithheldAccordion } from "../intake/ClinicalChatPanel";
import { SourceReaderDrawer, type SourceReaderSelection } from "../intake/SourceReaderDrawer";
import { KnowledgeGraphCanvas, NODE_COLOR, edgeKeyOf } from "./KnowledgeGraphCanvas";

type Mode = "graph" | "query" | "documents";

const STARTER_QUERIES = [
  "What is the antidote for hydrofluoric acid burns?",
  "When should an adult burn patient be transferred to a burn center?",
  "What should never be applied to a fresh burn?",
  "Signs of inhalation injury that require early intubation",
  "How do you calculate Parkland fluid resuscitation?",
  "Electrical injury monitoring after high-voltage exposure",
];

const MECHANISMS: Mechanism[] = ["flame", "scald", "chemical", "electrical", "contact", "inhalation", "other"];

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const json = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
  return json;
}

function toggle<T>(set: Set<T>, v: T): Set<T> {
  const next = new Set(set);
  if (next.has(v)) next.delete(v);
  else next.add(v);
  return next;
}

function Chip({ active, onClick, children, color }: { active: boolean; onClick: () => void; children: React.ReactNode; color?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition ${
        active ? "border-ink-800 bg-ink-900 text-white" : "border-ink-200 bg-white text-ink-700 hover:border-ink-300"
      }`}
    >
      {color && <span className="h-2 w-2 rounded-full" style={{ background: color }} />}
      {children}
    </button>
  );
}

export function KnowledgeExplorerClient({ initialQuery, initialMode }: { initialQuery?: string; initialMode?: Mode }) {
  const [mode, setMode] = useState<Mode>(initialMode ?? "graph");
  const [overview, setOverview] = useState<GraphOverview | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [drawerSel, setDrawerSel] = useState<SourceReaderSelection | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);

  useEffect(() => {
    getJson<GraphOverview>("/api/knowledge/overview")
      .then(setOverview)
      .catch((e: unknown) => setOverviewError(e instanceof Error ? e.message : String(e)));
  }, []);

  const openPassageById = useCallback(async (passageId: string, quote?: string) => {
    try {
      const d = await getJson<PassageDetail>(`/api/knowledge/passages/${encodeURIComponent(passageId)}`);
      setDrawerSel({ passage: d.passage, highlightSpan: quote ? { quote } : undefined, snapshot: null });
    } catch {
      /* passage unavailable */
    }
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-eyebrow text-emergency-700">Verified Clinical Knowledge</div>
          <h1 className="mt-1.5 font-display text-[24px] font-semibold leading-tight tracking-tight text-ink-900 sm:text-[30px]">
            Knowledge Explorer
          </h1>
          <p className="mt-1.5 max-w-2xl text-[13px] text-ink-500">
            Browse the GV100 protocol graph, ask grounded questions, and read every source passage verbatim.
            {overview && (
              <>
                {" "}
                {overview.documentCount} documents · {overview.passageCount.toLocaleString()} passages ·{" "}
                {overview.graphStats.node_count.toLocaleString()} nodes · {overview.graphStats.edge_count.toLocaleString()} verified edges.
              </>
            )}
          </p>
          {overviewError && <p className="mt-1 text-[12px] text-stop-700">Overview unavailable: {overviewError}</p>}
        </div>
        <Button type="button" variant="emergency" size="sm" onClick={() => setVoiceOpen(true)}>
          <PhoneIcon className="h-4 w-4" /> Live RAG Voice Call
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-1.5 rounded-clinical border border-ink-100 bg-canvas-100 p-1.5">
        {(
          [
            ["graph", "Graph Explorer"],
            ["query", "Clinical Query Workbench"],
            ["documents", "Document Corpus"],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`min-h-[40px] rounded-xl px-2 text-[12px] font-semibold transition sm:text-[13px] ${
              mode === m ? "bg-white text-ink-900 shadow-sm" : "text-ink-600 hover:text-ink-900"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className={mode === "graph" ? "" : "hidden"}>
        <GraphExplorer overview={overview} initialQuery={initialQuery} onOpenPassage={openPassageById} />
      </div>
      <div className={mode === "query" ? "" : "hidden"}>
        <QueryWorkbench
          overview={overview}
          initialQuestion={initialMode === "query" ? initialQuery : undefined}
          onOpenSnapshotPassage={(p, q, snap) => setDrawerSel({ passage: p, highlightSpan: q ? { quote: q } : undefined, snapshot: snap })}
          onOpenPassage={openPassageById}
        />
      </div>
      <div className={mode === "documents" ? "" : "hidden"}>
        <DocumentBrowser overview={overview} onOpenPassage={openPassageById} />
      </div>

      <SourceReaderDrawer selection={drawerSel} onClose={() => setDrawerSel(null)} />
      <VoiceCallModal
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        onOpenSource={(p, q) => setDrawerSel({ passage: p, highlightSpan: q ? { quote: q } : undefined, snapshot: null })}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Graph Explorer
// ---------------------------------------------------------------------------

function GraphExplorer({
  overview,
  initialQuery,
  onOpenPassage,
}: {
  overview: GraphOverview | null;
  initialQuery?: string;
  onOpenPassage: (passageId: string, quote?: string) => void;
}) {
  const [q, setQ] = useState(initialQuery ?? "");
  const [nodeTypes, setNodeTypes] = useState<Set<string>>(new Set());
  const [relations, setRelations] = useState<Set<string>>(new Set());
  const [tiers, setTiers] = useState<Set<string>>(new Set());
  const [collections, setCollections] = useState<Set<string>>(new Set());
  const [graph, setGraph] = useState<{ nodes: ClinicalGraphNode[]; edges: ClinicalGraphEdge[] }>({ nodes: [], edges: [] });
  const [meta, setMeta] = useState<Pick<GraphQueryResult, "totalMatchedNodes" | "totalMatchedEdges" | "truncated" | "seedNodeIds"> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<ClinicalGraphNode | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<ClinicalGraphEdge | null>(null);
  const [pathFrom, setPathFrom] = useState("hydrofluoric acid");
  const [pathTo, setPathTo] = useState("calcium gluconate");
  const [path, setPath] = useState<(ClinicalPathResult & { nodes: ClinicalGraphNode[] }) | null>(null);
  const [pathBusy, setPathBusy] = useState(false);

  const filterParams = useCallback(() => {
    const p = new URLSearchParams();
    if (nodeTypes.size) p.set("nodeTypes", [...nodeTypes].join(","));
    if (relations.size) p.set("relations", [...relations].join(","));
    if (tiers.size) p.set("authorityTiers", [...tiers].join(","));
    if (collections.size) p.set("collections", [...collections].join(","));
    return p;
  }, [nodeTypes, relations, tiers, collections]);

  const runQuery = useCallback(
    async (opts: { q?: string; centerNodeId?: string; merge?: boolean }) => {
      setLoading(true);
      setError(null);
      try {
        const p = filterParams();
        if (opts.q) p.set("q", opts.q);
        if (opts.centerNodeId) {
          p.set("centerNodeId", opts.centerNodeId);
          p.set("hops", "1");
        }
        p.set("limitNodes", opts.merge ? "40" : "90");
        p.set("limitEdges", opts.merge ? "60" : "140");
        const r = await getJson<GraphQueryResult>(`/api/knowledge/graph?${p.toString()}`);
        setMeta({ totalMatchedNodes: r.totalMatchedNodes, totalMatchedEdges: r.totalMatchedEdges, truncated: r.truncated, seedNodeIds: r.seedNodeIds });
        setGraph((prev) => {
          if (!opts.merge) return { nodes: r.nodes, edges: r.edges };
          const nodes = new Map(prev.nodes.map((n) => [n.id, n]));
          for (const n of r.nodes) nodes.set(n.id, n);
          const edges = new Map(prev.edges.map((e) => [edgeKeyOf(e), e]));
          for (const e of r.edges) edges.set(edgeKeyOf(e), e);
          return { nodes: [...nodes.values()].slice(0, 220), edges: [...edges.values()].slice(0, 360) };
        });
        if (!opts.merge) setPath(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    },
    [filterParams],
  );

  // Initial load: the requested concept, otherwise the top hub's neighborhood.
  useEffect(() => {
    if (initialQuery) {
      void runQuery({ q: initialQuery });
      return;
    }
    if (overview?.topHubs[0]) void runQuery({ centerNodeId: overview.topHubs[0].id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overview?.corpusSha256]);

  async function findPath() {
    if (!pathFrom.trim() || !pathTo.trim()) return;
    setPathBusy(true);
    try {
      const r = await getJson<ClinicalPathResult & { nodes: ClinicalGraphNode[] }>(
        `/api/knowledge/path?from=${encodeURIComponent(pathFrom.trim())}&to=${encodeURIComponent(pathTo.trim())}&maxDepth=4&maxPaths=3`,
      );
      setPath(r);
      if (r.paths.length) {
        setGraph((prev) => {
          const nodes = new Map(prev.nodes.map((n) => [n.id, n]));
          for (const n of r.nodes) nodes.set(n.id, n);
          const edges = new Map(prev.edges.map((e) => [edgeKeyOf(e), e]));
          for (const p of r.paths) for (const e of p.edges) edges.set(edgeKeyOf(e), e);
          return { nodes: [...nodes.values()], edges: [...edges.values()] };
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPathBusy(false);
    }
  }

  const pathEdgeKeys = useMemo(() => path?.paths.flatMap((p) => p.edges.map(edgeKeyOf)) ?? [], [path]);
  const pathNodeIds = useMemo(() => path?.paths.flatMap((p) => p.nodeIds) ?? [], [path]);
  const highlightIds = pathNodeIds.length ? pathNodeIds : meta?.seedNodeIds ?? [];
  const connected = useMemo(
    () => (selectedNode ? graph.edges.filter((e) => e.source === selectedNode.id || e.target === selectedNode.id) : []),
    [selectedNode, graph.edges],
  );
  const labelOf = (id: string) => graph.nodes.find((n) => n.id === id)?.label ?? id;

  return (
    <div className="grid gap-3 lg:grid-cols-[250px_1fr_300px]">
      {/* Left rail */}
      <Card padding="md" className="space-y-3 lg:max-h-[760px] lg:overflow-y-auto">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim()) void runQuery({ q: q.trim() });
          }}
          className="space-y-1.5"
        >
          <SectionLabel>Search concepts</SectionLabel>
          <div className="flex gap-1.5">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="e.g. escharotomy, cyanide"
              className="min-h-[36px] min-w-0 flex-1 rounded-lg border border-ink-200 px-2.5 text-[12px] focus:border-nav-400 focus:outline-none"
            />
            <Button type="submit" size="sm" variant="primary" disabled={loading}>
              Go
            </Button>
          </div>
          {meta && meta.seedNodeIds.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {meta.seedNodeIds.slice(0, 8).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => void runQuery({ centerNodeId: id })}
                  className="max-w-full truncate rounded-md bg-warn-50 px-1.5 py-0.5 text-left text-[10px] text-warn-900 hover:bg-warn-100"
                >
                  {labelOf(id)}
                </button>
              ))}
            </div>
          )}
        </form>

        {overview && (
          <>
            <div className="space-y-1.5">
              <SectionLabel>Node types</SectionLabel>
              <div className="flex flex-wrap gap-1">
                {Object.entries(overview.nodeTypeCounts).map(([t, n]) => (
                  <Chip key={t} active={nodeTypes.has(t)} color={NODE_COLOR[t]} onClick={() => setNodeTypes((s) => toggle(s, t))}>
                    {t.replaceAll("_", " ")} <span className="opacity-60">{n}</span>
                  </Chip>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <SectionLabel>Relations</SectionLabel>
              <div className="flex flex-wrap gap-1">
                {Object.entries(overview.relationCounts).map(([r, n]) => (
                  <Chip key={r} active={relations.has(r)} onClick={() => setRelations((s) => toggle(s, r))}>
                    {r} <span className="opacity-60">{n}</span>
                  </Chip>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <SectionLabel>Authority tier</SectionLabel>
              {overview.authorityTiers.map((t) => (
                <label key={t} className="flex items-center gap-1.5 text-[11px] text-ink-700">
                  <input type="checkbox" checked={tiers.has(t)} onChange={() => setTiers((s) => toggle(s, t))} />
                  {t}
                </label>
              ))}
            </div>
            <div className="space-y-1.5">
              <SectionLabel>Collections</SectionLabel>
              <div className="flex flex-wrap gap-1">
                {Object.keys(overview.collections).map((c) => (
                  <Chip key={c} active={collections.has(c)} onClick={() => setCollections((s) => toggle(s, c))}>
                    {c.replaceAll("_", " ")}
                  </Chip>
                ))}
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              fullWidth
              onClick={() => void runQuery(q.trim() ? { q: q.trim() } : { centerNodeId: overview.topHubs[0]?.id })}
            >
              Apply filters
            </Button>
          </>
        )}

        <div className="space-y-1.5 border-t border-ink-100 pt-3">
          <SectionLabel>Path finder</SectionLabel>
          <input
            value={pathFrom}
            onChange={(e) => setPathFrom(e.target.value)}
            placeholder="From concept"
            className="min-h-[34px] w-full rounded-lg border border-ink-200 px-2.5 text-[12px]"
          />
          <input
            value={pathTo}
            onChange={(e) => setPathTo(e.target.value)}
            placeholder="To concept"
            className="min-h-[34px] w-full rounded-lg border border-ink-200 px-2.5 text-[12px]"
          />
          <Button type="button" size="sm" variant="primary" fullWidth disabled={pathBusy} onClick={() => void findPath()}>
            {pathBusy ? "Searching…" : "Find verified path"}
          </Button>
          {path && (
            <div className="text-[11px] text-ink-600">
              {path.paths.length === 0
                ? "No verified reasoning chain found within 4 hops."
                : `${path.paths.length} path${path.paths.length === 1 ? "" : "s"} · ${path.resolution === "concept_family" ? "via concept-family alias" : "direct"}`}
            </div>
          )}
        </div>
      </Card>

      {/* Center canvas */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-500">
          <span>
            Showing {graph.nodes.length} of {overview?.graphStats.node_count.toLocaleString() ?? "6,896"} nodes · {graph.edges.length} of{" "}
            {overview?.graphStats.edge_count.toLocaleString() ?? "5,058"} verified edges
            {meta?.truncated ? " (truncated)" : ""}
          </span>
          <span>Double-click a node to expand · drag to rearrange · scroll to zoom</span>
        </div>
        {error && <div className="text-[12px] text-stop-700">{error}</div>}
        <KnowledgeGraphCanvas
          nodes={graph.nodes}
          edges={graph.edges}
          highlightNodeIds={highlightIds}
          highlightEdgeKeys={pathEdgeKeys}
          aliasBridges={path?.paths.flatMap((p) => p.aliasBridges)}
          selectedNodeId={selectedNode?.id}
          selectedEdgeKey={selectedEdge ? edgeKeyOf(selectedEdge) : null}
          onSelectNode={(n) => {
            setSelectedNode(n);
            setSelectedEdge(null);
          }}
          onSelectEdge={(e) => {
            setSelectedEdge(e);
            setSelectedNode(null);
          }}
          onExpandNode={(n) => void runQuery({ centerNodeId: n.id, merge: true })}
          height={600}
        />
      </div>

      {/* Right inspector */}
      <Card padding="md" className="space-y-3 lg:max-h-[760px] lg:overflow-y-auto">
        <SectionLabel>Evidence inspector</SectionLabel>
        {!selectedNode && !selectedEdge && !path?.paths.length && (
          <p className="text-[12px] text-ink-500">Select a node or edge to see its verbatim evidence quotes.</p>
        )}
        {selectedNode && (
          <div className="space-y-2">
            <div className="font-display text-[15px] font-semibold text-ink-900">{selectedNode.label}</div>
            <div className="flex flex-wrap gap-1">
              <Badge tone="neutral" size="sm">{selectedNode.type.replaceAll("_", " ")}</Badge>
              <Badge tone="info" size="sm">{selectedNode.best_authority_tier}</Badge>
              <Badge tone="neutral" size="sm">{selectedNode.mention_count} mentions</Badge>
            </div>
            <div className="text-[11px] text-ink-500">Collections: {selectedNode.collections.join(", ")}</div>
            <button
              type="button"
              onClick={() => void runQuery({ centerNodeId: selectedNode.id, merge: true })}
              className="text-[11px] font-semibold text-nav-700 hover:underline"
            >
              Expand 1-hop neighborhood
            </button>
            {connected.slice(0, 12).map((e) => (
              <EdgeEvidence key={edgeKeyOf(e)} edge={e} labelOf={labelOf} onOpenPassage={onOpenPassage} compact />
            ))}
          </div>
        )}
        {selectedEdge && <EdgeEvidence edge={selectedEdge} labelOf={labelOf} onOpenPassage={onOpenPassage} />}
        {!selectedNode && !selectedEdge && path && path.paths.length > 0 && (
          <div className="space-y-3">
            {path.paths.map((p, i) => (
              <div key={i} className="space-y-1.5 rounded-xl border border-nav-100 bg-nav-50/40 p-2">
                <div className="text-[11px] font-semibold text-nav-800">
                  Path {i + 1}: {p.nodeIds.map(labelOf).join(" → ")}
                </div>
                {p.edges.map((e) => (
                  <EdgeEvidence key={edgeKeyOf(e)} edge={e} labelOf={labelOf} onOpenPassage={onOpenPassage} compact />
                ))}
                {p.aliasBridges.length > 0 && (
                  <div className="text-[10px] text-violet-700">Dotted links are lexical concept aliases, not evidence edges.</div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function EdgeEvidence({
  edge,
  labelOf,
  onOpenPassage,
  compact,
}: {
  edge: ClinicalGraphEdge;
  labelOf: (id: string) => string;
  onOpenPassage: (passageId: string, quote?: string) => void;
  compact?: boolean;
}) {
  const quotes = compact ? edge.evidence.slice(0, 1) : edge.evidence;
  return (
    <div className="space-y-1.5 rounded-xl border border-ink-100 bg-white p-2">
      <div className="text-[11px] text-ink-800">
        <span className="font-semibold">{labelOf(edge.source)}</span>{" "}
        <span className="font-mono text-nav-700">—{edge.relation}→</span> <span className="font-semibold">{labelOf(edge.target)}</span>
      </div>
      {edge.conditions.length > 0 && <div className="text-[10px] text-ink-500">If: {edge.conditions.join("; ")}</div>}
      {quotes.map((ev, i) => (
        <div key={`${ev.passage_id}-${i}`} className="rounded-lg bg-canvas-50 p-1.5">
          <blockquote className="text-[11px] leading-snug text-ink-800">&ldquo;{ev.quote}&rdquo;</blockquote>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-1">
            <span className="text-[10px] text-ink-500">
              {ev.doc_title} · p.{ev.page_start}
            </span>
            <button
              type="button"
              onClick={() => onOpenPassage(ev.passage_id, ev.quote)}
              className="rounded-md border border-emergency-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-emergency-800 hover:bg-emergency-50"
            >
              Inspect Passage
            </button>
          </div>
        </div>
      ))}
      {compact && edge.evidence.length > 1 && (
        <div className="text-[10px] text-ink-400">+{edge.evidence.length - 1} more verbatim quotes</div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Clinical Query Workbench
// ---------------------------------------------------------------------------

function QueryWorkbench({
  overview,
  initialQuestion,
  onOpenSnapshotPassage,
  onOpenPassage,
}: {
  overview: GraphOverview | null;
  initialQuestion?: string;
  onOpenSnapshotPassage: (p: CorpusPassage & { sourceNum?: number }, quote: string | undefined, snap: EvidenceSnapshot) => void;
  onOpenPassage: (passageId: string, quote?: string) => void;
}) {
  const [question, setQuestion] = useState(initialQuestion ?? "");
  const [visual, setVisual] = useState<BurnVisualObservation | null>(null);
  const [ctxOpen, setCtxOpen] = useState(false);
  const [age, setAge] = useState("");
  const [weight, setWeight] = useState("");
  const [tbsa, setTbsa] = useState("");
  const [mechanism, setMechanism] = useState<Mechanism | "">("");
  const [scopeCollections, setScopeCollections] = useState<Set<string>>(new Set());
  const [scopeTiers, setScopeTiers] = useState<Set<string>>(new Set());
  const [history, setHistory] = useState<Array<{ role: "user" | "assistant"; content: string }>>([]);
  const [result, setResult] = useState<KnowledgeQueryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<ClinicalGraphEdge | null>(null);

  const caseInput = useMemo<Partial<CaseInput> | undefined>(() => {
    const c: Partial<CaseInput> = {};
    if (age.trim()) c.ageYears = Number(age);
    if (weight.trim()) c.weightKg = Number(weight);
    if (tbsa.trim()) c.tbsaPercent = Number(tbsa);
    if (mechanism) c.mechanism = mechanism;
    return Object.keys(c).length ? c : undefined;
  }, [age, weight, tbsa, mechanism]);

  async function ask(text: string, followUp = false) {
    const q = text.trim();
    if (!q || busy) return;
    setBusy(true);
    setError(null);
    try {
      const nextHistory = followUp ? history : [];
      const r = await getJson<KnowledgeQueryResult>("/api/knowledge/query", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          question: q,
          history: nextHistory.slice(-12),
          caseInput,
          visualObservation: visual ?? undefined,
          filters: {
            collections: scopeCollections.size ? [...scopeCollections] : undefined,
            authorityTiers: scopeTiers.size ? [...scopeTiers] : undefined,
          },
        }),
      });
      setResult(r);
      setSelectedEdge(null);
      setHistory([...nextHistory, { role: "user" as const, content: q }, { role: "assistant" as const, content: r.answer.slice(0, 4000) }].slice(-12));
      setQuestion(followUp ? "" : q);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (initialQuestion) void ask(initialQuestion);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openByNum = (sourceNum: number, quote?: string) => {
    if (!result) return;
    const p = result.snapshot.passages.find((x) => x.sourceNum === sourceNum);
    if (p) onOpenSnapshotPassage(p, quote, result.snapshot);
  };
  const subgraphLabel = (id: string) => result?.querySubgraph.nodes.find((n) => n.id === id)?.label ?? id;

  return (
    <div className="space-y-3">
      <Card padding="md" className="space-y-3">
        <SectionLabel>Ask a clinical question</SectionLabel>
        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="e.g. What is the first-line treatment for hydrofluoric acid skin exposure?"
          className="w-full rounded-xl border border-ink-200 px-3 py-2 text-[13px] focus:border-nav-400 focus:outline-none"
        />
        <div className="flex flex-wrap gap-1.5">
          {STARTER_QUERIES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setQuestion(s);
                void ask(s);
              }}
              className="rounded-full border border-ink-200 bg-white px-2.5 py-0.5 text-[11px] text-ink-700 hover:bg-nav-50"
            >
              {s}
            </button>
          ))}
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1.5">
            <div className="text-[12px] font-semibold text-ink-800">Optional burn photo</div>
            <BurnPhotoUploader variant="full" caseContext={caseInput} value={visual} onChange={setVisual} />
          </div>
          <div className="space-y-2">
            <button type="button" onClick={() => setCtxOpen((o) => !o)} className="text-[12px] font-semibold text-nav-700 hover:underline">
              {ctxOpen ? "Hide" : "Add"} optional patient context
            </button>
            {ctxOpen && (
              <div className="grid grid-cols-2 gap-2">
                <input value={age} onChange={(e) => setAge(e.target.value)} inputMode="numeric" placeholder="Age (years)" className="min-h-[34px] rounded-lg border border-ink-200 px-2 text-[12px]" />
                <input value={weight} onChange={(e) => setWeight(e.target.value)} inputMode="decimal" placeholder="Weight (kg)" className="min-h-[34px] rounded-lg border border-ink-200 px-2 text-[12px]" />
                <input value={tbsa} onChange={(e) => setTbsa(e.target.value)} inputMode="decimal" placeholder="TBSA %" className="min-h-[34px] rounded-lg border border-ink-200 px-2 text-[12px]" />
                <select value={mechanism} onChange={(e) => setMechanism(e.target.value as Mechanism | "")} className="min-h-[34px] rounded-lg border border-ink-200 px-2 text-[12px]">
                  <option value="">Mechanism</option>
                  {MECHANISMS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {overview && (
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-ink-600">Scope (optional)</div>
                <div className="flex flex-wrap gap-1">
                  {Object.keys(overview.collections).map((c) => (
                    <Chip key={c} active={scopeCollections.has(c)} onClick={() => setScopeCollections((s) => toggle(s, c))}>
                      {c.replaceAll("_", " ")}
                    </Chip>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1">
                  {overview.authorityTiers.map((t) => (
                    <Chip key={t} active={scopeTiers.has(t)} onClick={() => setScopeTiers((s) => toggle(s, t))}>
                      {t}
                    </Chip>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center justify-end gap-2">
          {error && <span className="text-[12px] text-stop-700">{error}</span>}
          <Button type="button" variant="primary" size="md" disabled={busy || !question.trim()} onClick={() => void ask(question)}>
            {busy ? "Retrieving & verifying…" : "Ask"}
          </Button>
        </div>
      </Card>

      {result && (
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="space-y-2.5">
            <Card padding="md" className="space-y-2.5">
              <div className="flex flex-wrap gap-1.5">
                {result.abstained ? (
                  <Badge tone="warn" size="sm">Abstained — insufficient verified evidence</Badge>
                ) : (
                  <Badge tone="go" size="sm">Verified · {result.claims.length} cited claims</Badge>
                )}
                <Badge tone="neutral" size="sm">Snapshot {result.verificationReceipt.snapshotId}</Badge>
              </div>
              <div className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink-900">{result.answer}</div>
              {result.mathReceipt && <MathReceiptCompact receipt={result.mathReceipt} onOpenSource={openByNum} />}
              {result.claims.map((c) => (
                <CitedResponseCard key={c.id} claim={c} onOpenSource={openByNum} />
              ))}
              <ToolTraceAccordion response={result} />
              <WithheldAccordion claims={result.withheldClaims} />
              <div className="rounded-xl border border-ink-100 bg-canvas-50 p-2.5 text-[11px] text-ink-600">
                <div className="font-semibold text-ink-800">Verification receipt</div>
                {result.verificationReceipt.admittedCount} admitted · {result.verificationReceipt.withheldCount} withheld ·{" "}
                {result.verificationReceipt.spanVerifiedCount} exact spans · {result.verificationReceipt.isolatedQuoteAuditedCount} isolated
                audits · corpus {result.verificationReceipt.corpusSha256.slice(0, 12)}… · {result.elapsedMs} ms
              </div>
              {result.followUpPrompts.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-ink-600">Ask follow-up</div>
                  <div className="flex flex-wrap gap-1.5">
                    {result.followUpPrompts.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => void ask(f, true)}
                        className="rounded-full border border-nav-200 bg-nav-50 px-2.5 py-0.5 text-[11px] text-nav-800 hover:bg-nav-100"
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="text-[10px] text-ink-400">{result.disclaimer}</div>
            </Card>
          </div>
          <div className="space-y-2">
            <div className="text-[11px] text-ink-500">
              Query evidence subgraph · {result.querySubgraph.nodes.length} nodes · {result.querySubgraph.edges.length} edges · highlighted =
              matched concepts
            </div>
            <KnowledgeGraphCanvas
              nodes={result.querySubgraph.nodes}
              edges={result.querySubgraph.edges}
              highlightNodeIds={result.querySubgraph.matchedNodeIds}
              selectedEdgeKey={selectedEdge ? edgeKeyOf(selectedEdge) : null}
              onSelectEdge={setSelectedEdge}
              height={460}
            />
            {selectedEdge && <EdgeEvidence edge={selectedEdge} labelOf={subgraphLabel} onOpenPassage={onOpenPassage} />}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Document Corpus Browser
// ---------------------------------------------------------------------------

interface DocPassageRow {
  passage_id: string;
  section_path: string;
  page_start: number;
  word_count: number;
}

function DocumentBrowser({
  overview,
  onOpenPassage,
}: {
  overview: GraphOverview | null;
  onOpenPassage: (passageId: string, quote?: string) => void;
}) {
  const [docs, setDocs] = useState<ManifestDocument[]>([]);
  const [total, setTotal] = useState(0);
  const [collection, setCollection] = useState("");
  const [parser, setParser] = useState("");
  const [tag, setTag] = useState("");
  const [q, setQ] = useState("");
  const [selectedDoc, setSelectedDoc] = useState<{ document: ManifestDocument | null; passages: DocPassageRow[] } | null>(null);
  const [detail, setDetail] = useState<PassageDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const p = new URLSearchParams();
    if (collection) p.set("collection", collection);
    if (parser) p.set("parser", parser);
    if (tag) p.set("tag", tag);
    if (q.trim()) p.set("q", q.trim());
    try {
      const r = await getJson<CorpusDocumentsResult>(`/api/knowledge/documents?${p.toString()}`);
      setDocs(r.documents);
      setTotal(r.total);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [collection, parser, tag, q]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collection, parser, tag]);

  async function openDoc(docId: string) {
    setDetail(null);
    try {
      setSelectedDoc(await getJson<{ document: ManifestDocument | null; passages: DocPassageRow[] }>(`/api/knowledge/documents?docId=${encodeURIComponent(docId)}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function openPassage(id: string) {
    try {
      setDetail(await getJson<PassageDetail>(`/api/knowledge/passages/${encodeURIComponent(id)}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="grid gap-3 lg:grid-cols-[1.1fr_1fr]">
      <Card padding="md" className="space-y-2.5">
        <div className="flex flex-wrap gap-1.5">
          <select value={collection} onChange={(e) => setCollection(e.target.value)} className="min-h-[34px] rounded-lg border border-ink-200 px-2 text-[12px]">
            <option value="">All collections</option>
            {overview && Object.keys(overview.collections).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={parser} onChange={(e) => setParser(e.target.value)} className="min-h-[34px] rounded-lg border border-ink-200 px-2 text-[12px]">
            <option value="">All parsers</option>
            {overview && Object.keys(overview.parsers).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={tag} onChange={(e) => setTag(e.target.value)} className="min-h-[34px] rounded-lg border border-ink-200 px-2 text-[12px]">
            <option value="">All clinical tags</option>
            {overview &&
              Object.entries(overview.clinicalTagCounts)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 40)
                .map(([t]) => <option key={t} value={t}>{t}</option>)}
          </select>
          <form
            className="flex flex-1 gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              void load();
            }}
          >
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title search" className="min-h-[34px] min-w-0 flex-1 rounded-lg border border-ink-200 px-2 text-[12px]" />
            <Button type="submit" size="sm" variant="secondary">Search</Button>
          </form>
        </div>
        {error && <div className="text-[12px] text-stop-700">{error}</div>}
        <div className="text-[11px] text-ink-500">{total} documents</div>
        <div className="max-h-[620px] divide-y divide-ink-100 overflow-y-auto rounded-xl border border-ink-100">
          {docs.map((d) => (
            <button
              key={d.doc_id}
              type="button"
              onClick={() => void openDoc(d.doc_id)}
              className={`block w-full px-3 py-2 text-left hover:bg-canvas-50 ${selectedDoc?.document?.doc_id === d.doc_id ? "bg-nav-50" : ""}`}
            >
              <div className="text-[12px] font-semibold text-ink-900">{d.title}</div>
              <div className="mt-0.5 text-[10px] text-ink-500">
                {d.publisher ? `${d.publisher} · ` : ""}
                {d.collection} · {d.authority_tier} · {d.parser_used} · {d.passage_count} passages
              </div>
            </button>
          ))}
        </div>
      </Card>

      <Card padding="md" className="space-y-2.5">
        {!selectedDoc && <p className="text-[12px] text-ink-500">Select a document to browse its passages.</p>}
        {selectedDoc && (
          <>
            <div>
              <div className="font-display text-[15px] font-semibold text-ink-900">{selectedDoc.document?.title}</div>
              {selectedDoc.document?.source_url && (
                <a href={selectedDoc.document.source_url} target="_blank" rel="noopener noreferrer" className="text-[11px] font-semibold text-nav-700 hover:underline">
                  Publisher source ↗
                </a>
              )}
            </div>
            <div className="max-h-[220px] space-y-1 overflow-y-auto">
              {selectedDoc.passages.map((p) => (
                <button
                  key={p.passage_id}
                  type="button"
                  onClick={() => void openPassage(p.passage_id)}
                  className={`block w-full rounded-lg px-2 py-1 text-left text-[11px] hover:bg-canvas-50 ${detail?.passage.passage_id === p.passage_id ? "bg-warn-50" : ""}`}
                >
                  <span className="font-mono text-ink-500">p.{p.page_start}</span> {p.section_path}{" "}
                  <span className="text-ink-400">({p.word_count} w)</span>
                </button>
              ))}
            </div>
          </>
        )}
        {detail && (
          <div className="space-y-2 border-t border-ink-100 pt-2">
            <div className="flex items-center justify-between gap-2">
              <SectionLabel>Passage</SectionLabel>
              <button type="button" onClick={() => onOpenPassage(detail.passage.passage_id)} className="text-[11px] font-semibold text-nav-700 hover:underline">
                Open in reader
              </button>
            </div>
            <div className="max-h-[200px] overflow-y-auto whitespace-pre-wrap rounded-xl bg-canvas-50 p-2.5 text-[12px] leading-relaxed text-ink-800">
              {detail.passage.text}
            </div>
            {detail.connectedEdges.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-ink-700">GV100 graph triples from this passage</div>
                {detail.connectedEdges.slice(0, 10).map((e) => (
                  <div key={edgeKeyOf(e)} className="text-[11px] text-ink-700">
                    {e.source} <span className="font-mono text-nav-700">—{e.relation}→</span> {e.target}
                  </div>
                ))}
              </div>
            )}
            {detail.semanticNeighbors.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-ink-700">Qwen3-8B semantic neighbors</div>
                {detail.semanticNeighbors.slice(0, 6).map((n) => (
                  <button
                    key={n.passage.passage_id}
                    type="button"
                    onClick={() => void openPassage(n.passage.passage_id)}
                    className="block w-full truncate text-left text-[11px] text-nav-800 hover:underline"
                  >
                    {n.score.toFixed(2)} · {n.passage.doc_title} — {n.passage.section_path}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
