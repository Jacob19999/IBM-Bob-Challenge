"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  ClinicalGraphEdge,
  ClinicalGraphNode,
  ClinicalPathResult,
  GraphOverview,
  GraphQueryResult,
} from "@triaggent/clinical-rag/types";
import {
  EDGE_GROUP_LABEL,
  type EdgeGroup,
  edgeKeyOf,
  formatTierShort,
  getEdgeMeta,
  getNodeMeta,
} from "./knowledge-theme";

interface GroupedNeighborItem {
  edge: ClinicalGraphEdge;
  neighborId: string;
  neighborNode: ClinicalGraphNode | null;
  direction: "out" | "in";
  onCanvas: boolean;
  isQueryMatch: boolean;
  group: EdgeGroup;
  priority: number;
}

export function NodeInspectorPanel({
  overview,
  graph,
  selectedNode,
  selectedEdge,
  activePath,
  activeQueryQuestion,
  matchedNodeIds,
  onSelectNode,
  onSelectEdge,
  onFocusNode,
  onMergeNodesAndEdges,
  onAskAgent,
  onSetPathEndpoint,
  onOpenPassage,
  onSwitchToChat,
}: {
  overview: GraphOverview | null;
  graph: { nodes: ClinicalGraphNode[]; edges: ClinicalGraphEdge[] };
  selectedNode: ClinicalGraphNode | null;
  selectedEdge: ClinicalGraphEdge | null;
  activePath: (ClinicalPathResult & { nodes: ClinicalGraphNode[] }) | null;
  activeQueryQuestion: string | null;
  matchedNodeIds: Set<string>;
  onSelectNode: (node: ClinicalGraphNode) => void;
  onSelectEdge: (edge: ClinicalGraphEdge) => void;
  onFocusNode: (node: ClinicalGraphNode) => void;
  onMergeNodesAndEdges: (
    nodes: ClinicalGraphNode[],
    edges: ClinicalGraphEdge[],
    selectNode?: ClinicalGraphNode,
  ) => void;
  onAskAgent: (prompt: string) => void;
  onSetPathEndpoint: (which: "from" | "to", label: string) => void;
  onOpenPassage: (passageId: string, quote?: string) => void;
  onSwitchToChat: () => void;
}) {
  const neighborCacheRef = useRef<Map<string, GraphQueryResult>>(new Map());
  const [fetchedNeighborhood, setFetchedNeighborhood] = useState<{
    nodeId: string;
    data: GraphQueryResult | null;
    loading: boolean;
  }>({ nodeId: "", data: null, loading: false });

  useEffect(() => {
    if (!selectedNode) {
      setFetchedNeighborhood({ nodeId: "", data: null, loading: false });
      return;
    }
    const cached = neighborCacheRef.current.get(selectedNode.id);
    if (cached) {
      setFetchedNeighborhood({ nodeId: selectedNode.id, data: cached, loading: false });
      return;
    }

    let cancelled = false;
    setFetchedNeighborhood({ nodeId: selectedNode.id, data: null, loading: true });
    fetch(
      `/api/knowledge/graph?centerNodeId=${encodeURIComponent(selectedNode.id)}&hops=1&limitNodes=50&limitEdges=80`,
    )
      .then(async (res) => {
        const json = (await res.json()) as GraphQueryResult & { error?: string };
        if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
        return json;
      })
      .then((data) => {
        neighborCacheRef.current.set(selectedNode.id, data);
        if (!cancelled) {
          setFetchedNeighborhood({ nodeId: selectedNode.id, data, loading: false });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFetchedNeighborhood({ nodeId: selectedNode.id, data: null, loading: false });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedNode]);

  const canvasNodeMap = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes]);
  const canvasEdgeKeys = useMemo(() => new Set(graph.edges.map(edgeKeyOf)), [graph.edges]);

  const fetchedNodeMap = useMemo(() => {
    const m = new Map<string, ClinicalGraphNode>();
    if (fetchedNeighborhood.nodeId === selectedNode?.id && fetchedNeighborhood.data) {
      for (const n of fetchedNeighborhood.data.nodes) m.set(n.id, n);
    }
    return m;
  }, [fetchedNeighborhood, selectedNode?.id]);

  const labelOf = (id: string) =>
    canvasNodeMap.get(id)?.label ??
    fetchedNodeMap.get(id)?.label ??
    activePath?.nodes.find((n) => n.id === id)?.label ??
    id;

  const nodeNeighbors = useMemo(() => {
    if (!selectedNode) return { groups: [] as Array<{ group: EdgeGroup; items: GroupedNeighborItem[] }>, unexpandedCount: 0, allFetchedNodes: [] as ClinicalGraphNode[], allFetchedEdges: [] as ClinicalGraphEdge[] };

    const mergedEdges = new Map<string, ClinicalGraphEdge>();
    for (const e of graph.edges) {
      if (e.source === selectedNode.id || e.target === selectedNode.id) {
        mergedEdges.set(edgeKeyOf(e), e);
      }
    }
    const fetchedData =
      fetchedNeighborhood.nodeId === selectedNode.id ? fetchedNeighborhood.data : null;
    if (fetchedData) {
      for (const e of fetchedData.edges) {
        if (e.source === selectedNode.id || e.target === selectedNode.id) {
          if (!mergedEdges.has(edgeKeyOf(e))) mergedEdges.set(edgeKeyOf(e), e);
        }
      }
    }

    const items: GroupedNeighborItem[] = [];
    let unexpandedCount = 0;

    for (const e of mergedEdges.values()) {
      const key = edgeKeyOf(e);
      const onCanvas = canvasEdgeKeys.has(key);
      if (!onCanvas) unexpandedCount++;
      const direction: "out" | "in" = e.source === selectedNode.id ? "out" : "in";
      const neighborId = direction === "out" ? e.target : e.source;
      const neighborNode = canvasNodeMap.get(neighborId) ?? fetchedNodeMap.get(neighborId) ?? null;
      const em = getEdgeMeta(e.relation);
      items.push({
        edge: e,
        neighborId,
        neighborNode,
        direction,
        onCanvas,
        isQueryMatch: matchedNodeIds.has(neighborId),
        group: em.group,
        priority: em.priority,
      });
    }

    // Sort: query matches first, then priority, then support count
    items.sort((a, b) => {
      if (a.isQueryMatch !== b.isQueryMatch) return a.isQueryMatch ? -1 : 1;
      if (a.priority !== b.priority) return a.priority - b.priority;
      if (a.onCanvas !== b.onCanvas) return a.onCanvas ? -1 : 1;
      return b.edge.support_count - a.edge.support_count;
    });

    const groupOrder: EdgeGroup[] = ["contraindication", "red_flag", "action", "referral", "other"];
    const byGroup = new Map<EdgeGroup, GroupedNeighborItem[]>();
    for (const g of groupOrder) byGroup.set(g, []);
    for (const it of items) byGroup.get(it.group)!.push(it);

    return {
      groups: groupOrder
        .map((g) => ({ group: g, items: byGroup.get(g)! }))
        .filter((x) => x.items.length > 0),
      unexpandedCount,
      allFetchedNodes: fetchedData?.nodes ?? [],
      allFetchedEdges: fetchedData?.edges ?? [],
    };
  }, [
    selectedNode,
    graph.edges,
    fetchedNeighborhood,
    canvasEdgeKeys,
    canvasNodeMap,
    fetchedNodeMap,
    matchedNodeIds,
  ]);

  // ------------------------------------------------------------------ 1. Selected Node
  if (selectedNode) {
    const meta = getNodeMeta(selectedNode.type);
    const isMatch = matchedNodeIds.has(selectedNode.id);

    return (
      <div className="h-full space-y-4 overflow-y-auto px-4 py-3.5">
        {/* Header */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.08em]">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: meta.color }} />
            <span className="text-ink-600 dark:text-[#b4bcc5]">{meta.label}</span>
            <span className="text-ink-300 dark:text-[#838d97]">·</span>
            <span className="text-ink-500 dark:text-[#838d97]">{formatTierShort(selectedNode.best_authority_tier)}</span>
            {isMatch && (
              <span className="rounded border border-emergency-200 bg-emergency-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-emergency-700 dark:border-[#ffe9b8]/50 dark:bg-[#ffe9b8]/15 dark:text-[#ffe9b8]">
                Query Match
              </span>
            )}
          </div>
          <h2 className="font-display text-[18px] font-semibold leading-snug text-ink-900 dark:text-[#e9ecf0]">
            {selectedNode.label}
          </h2>
          <div className="text-[12px] text-ink-500 dark:text-[#838d97]">
            {selectedNode.mention_count} corpus mentions · {selectedNode.collections.join(", ")}
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onFocusNode(selectedNode)}
            className="rounded-xl bg-ink-900 px-3 py-1.5 text-[12px] font-semibold text-white transition hover:bg-ink-700 dark:bg-[#e9ecf0] dark:text-[#0d0f12] dark:hover:bg-white"
          >
            Focus graph here
          </button>
          {nodeNeighbors.unexpandedCount > 0 && (
            <button
              type="button"
              onClick={() =>
                onMergeNodesAndEdges(nodeNeighbors.allFetchedNodes, nodeNeighbors.allFetchedEdges, selectedNode)
              }
              className="rounded-xl border border-nav-200 bg-nav-50 px-3 py-1.5 text-[12px] font-semibold text-nav-700 transition hover:bg-nav-100 dark:border-[#3987e5]/50 dark:bg-[#3987e5]/15 dark:text-[#8bbded] dark:hover:bg-[#3987e5]/25"
            >
              Pull +{nodeNeighbors.unexpandedCount} neighbors
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onAskAgent(
                activeQueryQuestion
                  ? `How does "${selectedNode.label}" relate to: ${activeQueryQuestion}`
                  : `What are the verified clinical guidelines, contraindications, and transfer implications for "${selectedNode.label}"?`,
              )
            }
            className="rounded-xl border border-emergency-200 bg-emergency-50 px-3 py-1.5 text-[12px] font-semibold text-emergency-700 transition hover:bg-emergency-100/70 dark:border-[#272d34] dark:bg-[#1a1e24] dark:text-[#ffe9b8] dark:hover:border-[#ffe9b8]/60 dark:hover:bg-[#232931]"
          >
            Ask Agent →
          </button>
        </div>

        {/* Quick path endpoints */}
        <div className="flex items-center gap-2 text-[11.5px] text-ink-500 dark:text-[#838d97]">
          <span>Path:</span>
          <button
            type="button"
            onClick={() => onSetPathEndpoint("from", selectedNode.label)}
            className="rounded-lg border border-ink-200 bg-canvas-50 px-2.5 py-0.5 font-mono text-[10.5px] text-ink-700 hover:border-ink-300 hover:text-ink-900 dark:border-[#272d34] dark:bg-[#14181d] dark:text-[#b4bcc5] dark:hover:border-[#46515c] dark:hover:text-[#e9ecf0]"
          >
            Set From
          </button>
          <button
            type="button"
            onClick={() => onSetPathEndpoint("to", selectedNode.label)}
            className="rounded-lg border border-ink-200 bg-canvas-50 px-2.5 py-0.5 font-mono text-[10.5px] text-ink-700 hover:border-ink-300 hover:text-ink-900 dark:border-[#272d34] dark:bg-[#14181d] dark:text-[#b4bcc5] dark:hover:border-[#46515c] dark:hover:text-[#e9ecf0]"
          >
            Set To
          </button>
        </div>

        {/* Neighbor Navigator grouped by clinical role */}
        <div className="space-y-3 border-t border-ink-100 pt-3.5 dark:border-[#1d2228]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.09em] text-ink-400 dark:text-[#838d97]">
              Navigate neighboring knowledge
            </span>
            {fetchedNeighborhood.loading && (
              <span className="font-mono text-[10px] text-ink-400 dark:text-[#838d97]">Loading corpus links…</span>
            )}
          </div>

          {nodeNeighbors.groups.length === 0 && !fetchedNeighborhood.loading && (
            <p className="text-[12.5px] text-ink-500 dark:text-[#838d97]">
              No verified edges found for this concept in the current graph.
            </p>
          )}

          {nodeNeighbors.groups.map(({ group, items }) => (
            <div key={group} className="space-y-2">
              <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink-600 dark:text-[#b4bcc5]">
                {EDGE_GROUP_LABEL[group]} ({items.length})
              </div>
              <div className="space-y-2">
                {items.slice(0, 12).map((item) => {
                  const em = getEdgeMeta(item.edge.relation);
                  const nMeta = item.neighborNode ? getNodeMeta(item.neighborNode.type) : null;
                  const neighborTitle = item.neighborNode?.label ?? labelOf(item.neighborId);
                  const firstEv = item.edge.evidence[0];

                  return (
                    <div
                      key={edgeKeyOf(item.edge)}
                      className="rounded-xl border border-ink-200 bg-canvas-50 p-3 transition hover:border-ink-300 dark:border-[#272d34] dark:bg-[#1a1e24] dark:hover:border-[#37404a]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (item.neighborNode) {
                              if (!item.onCanvas) {
                                onMergeNodesAndEdges([item.neighborNode], [item.edge], item.neighborNode);
                              } else {
                                onSelectNode(item.neighborNode);
                              }
                            }
                          }}
                          className="group min-w-0 flex-1 text-left"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
                            <span style={{ color: em.color }}>
                              {item.direction === "out" ? "→" : "←"} {item.edge.relation}
                            </span>
                            {item.isQueryMatch && (
                              <span className="rounded bg-emergency-50 px-1 text-emergency-700 dark:bg-[#ffe9b8]/15 dark:text-[#ffe9b8]">
                                match
                              </span>
                            )}
                            {!item.onCanvas && (
                              <span className="rounded bg-nav-50 px-1 text-nav-700 dark:bg-[#3987e5]/15 dark:text-[#8bbded]">
                                + corpus
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex items-center gap-1.5 text-[13px] font-semibold text-ink-900 group-hover:text-emergency-600 dark:text-[#e9ecf0] dark:group-hover:text-[#ffe9b8]">
                            {nMeta && (
                              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: nMeta.color }} />
                            )}
                            <span className="truncate">{neighborTitle}</span>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onAskAgent(
                              activeQueryQuestion
                                ? `In the context of "${activeQueryQuestion}", explain "${selectedNode.label}" (${item.edge.relation}) "${neighborTitle}".`
                                : `Explain the clinical relationship: "${selectedNode.label}" ${item.edge.relation} "${neighborTitle}".`,
                            )
                          }
                          title="Ask Agent about this neighbor"
                          className="shrink-0 rounded-md border border-ink-200 bg-white px-2 py-0.5 font-mono text-[10.5px] font-medium text-ink-600 hover:border-emergency-300 hover:text-emergency-700 dark:border-[#272d34] dark:bg-[#14181d] dark:text-[#b4bcc5] dark:hover:border-[#ffe9b8]/50 dark:hover:text-[#ffe9b8]"
                        >
                          Ask
                        </button>
                      </div>

                      {item.edge.conditions.length > 0 && (
                        <div className="mt-1 text-[11px] text-warn-700 dark:text-[#e8ab68]">
                          If: {item.edge.conditions.join("; ")}
                        </div>
                      )}

                      {firstEv && (
                        <div className="mt-2 rounded-lg border border-ink-200 bg-white p-2 dark:border-[#272d34] dark:bg-[#14181d]">
                          <blockquote className="line-clamp-2 text-[11.5px] italic leading-snug text-ink-700 dark:text-[#b4bcc5]">
                            &ldquo;{firstEv.quote}&rdquo;
                          </blockquote>
                          <div className="mt-1.5 flex items-center justify-between gap-2">
                            <span className="truncate font-mono text-[10px] text-ink-400 dark:text-[#838d97]">
                              {firstEv.doc_title} · p.{firstEv.page_start}
                            </span>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onSelectEdge(item.edge)}
                                className="text-[10.5px] font-medium text-ink-500 hover:text-ink-900 dark:text-[#838d97] dark:hover:text-[#e9ecf0]"
                              >
                                {item.edge.evidence.length > 1 ? `+${item.edge.evidence.length - 1} quotes` : "Details"}
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenPassage(firstEv.passage_id, firstEv.quote)}
                                className="rounded border border-emergency-200 bg-emergency-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-emergency-700 hover:bg-emergency-100/70 dark:border-[#e8ab68]/40 dark:bg-[#1a1e24] dark:text-[#e8ab68] dark:hover:bg-[#232931]"
                              >
                                Read →
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Sample passages anchored to this node */}
        {selectedNode.sample_passages.length > 0 && (
          <div className="space-y-1.5 border-t border-ink-100 pt-3.5 dark:border-[#1d2228]">
            <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.09em] text-ink-400 dark:text-[#838d97]">
              Direct corpus passages ({selectedNode.sample_passages.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {selectedNode.sample_passages.slice(0, 6).map((pid) => (
                <button
                  key={pid}
                  type="button"
                  onClick={() => onOpenPassage(pid, selectedNode.label)}
                  className="rounded-lg border border-ink-200 bg-canvas-50 px-2 py-1 font-mono text-[10.5px] text-ink-700 hover:border-emergency-300 hover:text-emergency-700 dark:border-[#272d34] dark:bg-[#14181d] dark:text-[#b4bcc5] dark:hover:border-[#e8ab68]/50 dark:hover:text-[#e8ab68]"
                >
                  {pid}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------------ 2. Selected Edge
  if (selectedEdge) {
    const em = getEdgeMeta(selectedEdge.relation);
    const srcNode = canvasNodeMap.get(selectedEdge.source) ?? null;
    const tgtNode = canvasNodeMap.get(selectedEdge.target) ?? null;

    return (
      <div className="h-full space-y-3.5 overflow-y-auto px-4 py-3.5">
        <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.09em]" style={{ color: em.color }}>
          {selectedEdge.relation} · {formatTierShort(selectedEdge.best_authority_tier)}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[14.5px] font-semibold text-ink-900 dark:text-[#e9ecf0]">
          <button
            type="button"
            disabled={!srcNode}
            onClick={() => srcNode && onSelectNode(srcNode)}
            className="rounded-lg border border-ink-200 bg-canvas-50 px-2.5 py-1 text-left hover:border-ink-300 disabled:opacity-60 dark:border-[#272d34] dark:bg-[#1a1e24] dark:hover:border-[#46515c]"
          >
            {labelOf(selectedEdge.source)}
          </button>
          <span className="font-mono text-[12px] text-ink-400 dark:text-[#838d97]">→</span>
          <button
            type="button"
            disabled={!tgtNode}
            onClick={() => tgtNode && onSelectNode(tgtNode)}
            className="rounded-lg border border-ink-200 bg-canvas-50 px-2.5 py-1 text-left hover:border-ink-300 disabled:opacity-60 dark:border-[#272d34] dark:bg-[#1a1e24] dark:hover:border-[#46515c]"
          >
            {labelOf(selectedEdge.target)}
          </button>
        </div>

        <div className="text-[12px] text-ink-500 dark:text-[#838d97]">
          {selectedEdge.support_count} verified triple mention{selectedEdge.support_count === 1 ? "" : "s"} ·{" "}
          {selectedEdge.evidence.length} verbatim quote{selectedEdge.evidence.length === 1 ? "" : "s"}
        </div>

        {selectedEdge.conditions.length > 0 && (
          <div className="rounded-xl border border-warn-200 bg-warn-50 px-3 py-2 text-[12px] text-warn-900 dark:border-[#e8ab68]/30 dark:bg-[#e8ab68]/10 dark:text-[#ffe9b8]">
            Condition: {selectedEdge.conditions.join("; ")}
          </div>
        )}

        <button
          type="button"
          onClick={() =>
            onAskAgent(
              `Explain the clinical evidence for "${labelOf(selectedEdge.source)}" ${selectedEdge.relation} "${labelOf(selectedEdge.target)}".`,
            )
          }
          className="w-full rounded-xl border border-emergency-200 bg-emergency-50 px-3.5 py-2 text-[12.5px] font-semibold text-emergency-700 transition hover:bg-emergency-100/70 dark:border-[#272d34] dark:bg-[#1a1e24] dark:text-[#ffe9b8] dark:hover:border-[#ffe9b8]/50 dark:hover:bg-[#232931]"
        >
          Ask Clinical Agent about this relationship →
        </button>

        <div className="space-y-2.5 border-t border-ink-100 pt-3.5 dark:border-[#1d2228]">
          <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.09em] text-ink-400 dark:text-[#838d97]">
            Verbatim corpus evidence
          </div>
          {selectedEdge.evidence.map((ev, idx) => (
            <div key={`${ev.passage_id}-${idx}`} className="rounded-xl border border-ink-200 bg-canvas-50 p-3 dark:border-[#272d34] dark:bg-[#1a1e24]">
              <blockquote className="text-[12.5px] italic leading-relaxed text-ink-900 dark:text-[#e9ecf0]">
                &ldquo;{ev.quote}&rdquo;
              </blockquote>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-ink-500 dark:text-[#838d97]">
                  {ev.doc_title} · p.{ev.page_start} · {formatTierShort(ev.authority_tier)}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenPassage(ev.passage_id, ev.quote)}
                  className="rounded-md border border-emergency-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-emergency-700 hover:bg-emergency-50 dark:border-[#e8ab68]/40 dark:bg-[#14181d] dark:text-[#e8ab68] dark:hover:bg-[#232931]"
                >
                  Inspect Passage →
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------ 3. Active Path
  if (activePath && activePath.paths.length > 0) {
    return (
      <div className="h-full space-y-3.5 overflow-y-auto px-4 py-3.5">
        <div>
          <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.09em] text-ink-400 dark:text-[#838d97]">
            Verified Reasoning Chains
          </div>
          <h2 className="mt-1 font-display text-[17px] font-semibold text-ink-900 dark:text-[#e9ecf0]">
            {activePath.fromNode?.label} → {activePath.toNode?.label}
          </h2>
          <p className="mt-0.5 text-[12px] text-ink-600 dark:text-[#b4bcc5]">
            {activePath.paths.length} verified path{activePath.paths.length === 1 ? "" : "s"} ·{" "}
            {activePath.resolution === "concept_family" ? "Includes lexical concept-family alias hop" : "Direct evidence chain"}
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            onAskAgent(
              `Trace the verified clinical reasoning chain from "${activePath.fromNode?.label}" to "${activePath.toNode?.label}".`,
            )
          }
          className="w-full rounded-xl border border-emergency-200 bg-emergency-50 px-3.5 py-2 text-[12.5px] font-semibold text-emergency-700 transition hover:bg-emergency-100/70 dark:border-[#272d34] dark:bg-[#1a1e24] dark:text-[#ffe9b8] dark:hover:border-[#ffe9b8]/50 dark:hover:bg-[#232931]"
        >
          Ask Agent to explain this chain →
        </button>

        {activePath.paths.map((p, idx) => (
          <div key={idx} className="space-y-2 rounded-xl border border-nav-200 bg-nav-50/40 p-3 dark:border-[#3987e5]/35 dark:bg-[#14181d]">
            <div className="font-mono text-[10.5px] font-semibold text-nav-700 dark:text-[#8bbded]">Path {idx + 1}</div>
            <div className="flex flex-wrap items-center gap-1">
              {p.nodeIds.map((nid, j) => {
                const n = canvasNodeMap.get(nid) ?? activePath.nodes.find((x) => x.id === nid);
                return (
                  <span key={`${nid}-${j}`} className="inline-flex items-center gap-1">
                    {j > 0 && <span className="font-mono text-[10px] text-ink-400 dark:text-[#838d97]">→</span>}
                    <button
                      type="button"
                      onClick={() => n && onSelectNode(n)}
                      className="rounded-md border border-ink-200 bg-white px-2 py-0.5 text-[11.5px] font-medium text-ink-900 hover:border-emergency-300 dark:border-[#272d34] dark:bg-[#1a1e24] dark:text-[#e9ecf0] dark:hover:border-[#ffe9b8]/50"
                    >
                      {labelOf(nid)}
                    </button>
                  </span>
                );
              })}
            </div>

            {p.edges.map((ed) => {
              const ev = ed.evidence[0];
              return (
                <div key={edgeKeyOf(ed)} className="rounded-lg border border-ink-200 bg-white p-2.5 dark:border-[#272d34] dark:bg-[#1a1e24]">
                  <div className="font-mono text-[10.5px]" style={{ color: getEdgeMeta(ed.relation).color }}>
                    {labelOf(ed.source)} —{ed.relation}→ {labelOf(ed.target)}
                  </div>
                  {ev && (
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="line-clamp-2 text-[11.5px] italic text-ink-600 dark:text-[#b4bcc5]">&ldquo;{ev.quote}&rdquo;</span>
                      <button
                        type="button"
                        onClick={() => onOpenPassage(ev.passage_id, ev.quote)}
                        className="shrink-0 rounded border border-emergency-200 bg-emergency-50 px-2 py-0.5 text-[10.5px] font-semibold text-emergency-700 dark:border-[#e8ab68]/40 dark:bg-transparent dark:text-[#e8ab68]"
                      >
                        Read
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            {p.aliasBridges.length > 0 && (
              <div className="text-[11px] text-nav-700 dark:text-[#a78bfa]">
                Dotted violet links indicate lexical concept aliases, not evidence edges.
              </div>
            )}
          </div>
        ))}
      </div>
    );
  }

  // ------------------------------------------------------------------ 4. Welcome / Default Inspector
  return (
    <div className="h-full space-y-4 overflow-y-auto px-4 py-3.5">
      <div>
        <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.09em] text-ink-400 dark:text-[#838d97]">
          GV100 Protocol Graph
        </div>
        <h2 className="mt-1 font-display text-[18px] font-semibold text-ink-900 dark:text-[#e9ecf0]">
          Select any node or ask the Clinical Agent.
        </h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-ink-600 dark:text-[#b4bcc5]">
          Click a concept on the canvas to inspect its verbatim quotes and walk its neighboring contraindications,
          antidotes, and referral criteria.
        </p>
      </div>

      {overview && (
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-ink-200 border-t-2 border-t-nav-600 bg-canvas-50 p-3 dark:border-[#272d34] dark:border-t-[#3987e5] dark:bg-[#1a1e24]">
            <div className="font-mono text-[10px] uppercase text-ink-400 dark:text-[#838d97]">Corpus</div>
            <div className="mt-0.5 font-display text-[20px] font-semibold text-ink-900 dark:text-[#e9ecf0]">{overview.documentCount}</div>
            <div className="text-[11px] text-ink-500 dark:text-[#838d97]">Verified clinical docs</div>
          </div>
          <div className="rounded-xl border border-ink-200 border-t-2 border-t-emergency-500 bg-canvas-50 p-3 dark:border-[#272d34] dark:border-t-[#e8ab68] dark:bg-[#1a1e24]">
            <div className="font-mono text-[10px] uppercase text-ink-400 dark:text-[#838d97]">Graph Edges</div>
            <div className="mt-0.5 font-display text-[20px] font-semibold text-ink-900 dark:text-[#e9ecf0]">
              {overview.graphStats.edge_count.toLocaleString()}
            </div>
            <div className="text-[11px] text-ink-500 dark:text-[#838d97]">Verbatim-backed triples</div>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onSwitchToChat}
        className="w-full rounded-xl bg-ink-900 px-3.5 py-2.5 text-[13px] font-semibold text-white transition hover:bg-ink-700 dark:bg-[#e9ecf0] dark:text-[#0d0f12] dark:hover:bg-white"
      >
        Open Agent Chat →
      </button>

      {overview && overview.topHubs.length > 0 && (
        <div className="space-y-1.5 border-t border-ink-100 pt-3.5 dark:border-[#1d2228]">
          <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.09em] text-ink-400 dark:text-[#838d97]">
            Top clinical hubs · click to focus
          </div>
          <div className="space-y-1">
            {overview.topHubs.slice(0, 12).map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => onFocusNode(h)}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-ink-800 transition hover:bg-canvas-100 dark:text-[#e9ecf0] dark:hover:bg-[#232931]"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ background: getNodeMeta(h.type).color }}
                  />
                  <span className="truncate font-medium">{h.label}</span>
                </span>
                <span className="shrink-0 font-mono text-[11px] text-ink-400 dark:text-[#838d97]">{h.degree} links</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
