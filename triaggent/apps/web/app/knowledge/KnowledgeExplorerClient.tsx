"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ClinicalGraphEdge,
  ClinicalGraphNode,
  ClinicalPathResult,
  EvidenceSnapshot,
  GraphOverview,
  GraphQueryResult,
  KnowledgeQueryResult,
  PassageDetail,
  SnapshotPassage,
} from "@triaggent/clinical-rag/types";
import { useAppExperience } from "../components/AppExperienceProvider";
import { ChevronDownIcon, CloseIcon, CompassIcon, PhoneIcon, SparklesIcon } from "../components/ui";
import { VoiceCallModal } from "../components/VoiceCallModal";
import { SourceReaderDrawer, type SourceReaderSelection } from "../intake/SourceReaderDrawer";
import { AgentChatDock } from "./AgentChatDock";
import { CorpusDeskOverlay } from "./CorpusDeskOverlay";
import { KnowledgeGraphCanvas } from "./KnowledgeGraphCanvas";
import { NodeInspectorPanel } from "./NodeInspectorPanel";
import {
  CURATED_HUB_QUERIES,
  QUICK_PATH_PRESETS,
  STARTER_AGENT_QUERIES,
  edgeKeyOf,
  formatCollectionLabel,
  formatTierShort,
  getEdgeMeta,
  getNodeMeta,
} from "./knowledge-theme";

type TopView = "graph" | "corpus";
type RightTab = "chat" | "inspector";
type GraphSourceKind = "hub" | "search" | "focus" | "query" | "path";
type MobileSheetMode = "peek" | "split" | "expanded";

interface FilterChip {
  kind: "nodeType" | "relation" | "tier" | "collection";
  value: string;
  label: string;
  color: string;
}

interface PaletteItem {
  key: string;
  kind: "agent" | "node" | "chip" | "query";
  title: string;
  subtitle: string;
  badge?: string;
  color?: string;
  act: () => void;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const json = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
  return json;
}

function toggleSet<T>(set: Set<T>, val: T): Set<T> {
  const next = new Set(set);
  if (next.has(val)) next.delete(val);
  else next.add(val);
  return next;
}

export function KnowledgeExplorerClient({
  initialQuery,
  initialMode,
}: {
  initialQuery?: string;
  initialMode?: "graph" | "query" | "documents";
}) {
  const { theme } = useAppExperience();
  const [view, setView] = useState<TopView>(initialMode === "documents" ? "corpus" : "graph");
  const [rightTab, setRightTab] = useState<RightTab>("chat");
  const [rightDockWide, setRightDockWide] = useState(false);
  const [leftOpen, setLeftOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(true);
  const [viewportWidth, setViewportWidth] = useState(1440);
  const [mobileSheet, setMobileSheet] = useState<MobileSheetMode>("peek");

  // Corpus & graph state
  const [overview, setOverview] = useState<GraphOverview | null>(null);
  const [overviewErr, setOverviewErr] = useState<string | null>(null);
  const [graph, setGraph] = useState<{ nodes: ClinicalGraphNode[]; edges: ClinicalGraphEdge[] }>({
    nodes: [],
    edges: [],
  });
  const [graphSource, setGraphSource] = useState<GraphSourceKind>("hub");
  const [graphLabel, setGraphLabel] = useState<string>("Top Clinical Hubs");
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);
  const [seedNodeIds, setSeedNodeIds] = useState<string[]>([]);
  const [selectedNode, setSelectedNode] = useState<ClinicalGraphNode | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<ClinicalGraphEdge | null>(null);
  const [trail, setTrail] = useState<Array<{ id: string; label: string }>>([]);
  const [graphLoading, setGraphLoading] = useState(false);
  const [graphError, setGraphError] = useState<string | null>(null);

  // Filters & graph display controls
  const [nodeTypes, setNodeTypes] = useState<Set<string>>(new Set());
  const [relations, setRelations] = useState<Set<string>>(new Set());
  const [tiers, setTiers] = useState<Set<string>>(new Set());
  const [collections, setCollections] = useState<Set<string>>(new Set());
  const [hops, setHops] = useState<1 | 2>(1);
  const [limitNodes, setLimitNodes] = useState(80);
  const [showAllLabels, setShowAllLabels] = useState(false);

  // Path finder
  const [pathFrom, setPathFrom] = useState("hydrofluoric acid");
  const [pathTo, setPathTo] = useState("calcium gluconate");
  const [activePath, setActivePath] = useState<(ClinicalPathResult & { nodes: ClinicalGraphNode[] }) | null>(null);
  const [pathBusy, setPathBusy] = useState(false);

  // Agent Chat synchronization
  const [activeTurnId, setActiveTurnId] = useState<string | null>(null);
  const [lastQuerySnapshot, setLastQuerySnapshot] = useState<{
    turnId: string;
    question: string;
    result: KnowledgeQueryResult;
  } | null>(null);
  const [pendingPrompt, setPendingPrompt] = useState<{ id: number; text: string } | null>(null);
  const promptCounterRef = useRef(0);

  // Omnibar & palette
  const [omniText, setOmniText] = useState("");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteIdx, setPaletteIdx] = useState(0);
  const [omniMatches, setOmniMatches] = useState<ClinicalGraphNode[]>([]);
  const omniInputRef = useRef<HTMLInputElement>(null);

  // Drawers & Modals
  const [drawerSel, setDrawerSel] = useState<SourceReaderSelection | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const guideDialogRef = useRef<HTMLDialogElement>(null);

  // Responsive layout sync
  const leftInitRef = useRef(false);
  useEffect(() => {
    const sync = () => {
      const w = window.innerWidth;
      setViewportWidth(w);
      setIsDesktop(w >= 1024);
      if (!leftInitRef.current) {
        leftInitRef.current = true;
        setLeftOpen(w >= 1440);
      } else if (w < 1024) {
        setLeftOpen(false);
      }
    };
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, []);

  // Keyboard shortcuts (`/` or `Ctrl+K` to focus omnibar, `Escape` to clear/close)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName ?? "";
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if ((e.key === "/" && !typing) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        omniInputRef.current?.focus();
        omniInputRef.current?.select();
      } else if (e.key === "Escape" && !typing && !drawerSel && !voiceOpen) {
        if (paletteOpen) {
          setPaletteOpen(false);
        } else if (selectedNode || selectedEdge) {
          setSelectedNode(null);
          setSelectedEdge(null);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerSel, paletteOpen, selectedEdge, selectedNode, voiceOpen]);

  const filterParams = useCallback(() => {
    const p = new URLSearchParams();
    if (nodeTypes.size) p.set("nodeTypes", [...nodeTypes].join(","));
    if (relations.size) p.set("relations", [...relations].join(","));
    if (tiers.size) p.set("authorityTiers", [...tiers].join(","));
    if (collections.size) p.set("collections", [...collections].join(","));
    return p;
  }, [collections, nodeTypes, relations, tiers]);

  const runGraphQuery = useCallback(
    async (opts: {
      q?: string;
      centerNodeId?: string;
      merge?: boolean;
      sourceKind?: GraphSourceKind;
      label?: string;
      selectCenter?: boolean;
      openInspector?: boolean;
    }) => {
      setGraphLoading(true);
      setGraphError(null);
      try {
        const p = filterParams();
        if (opts.q) p.set("q", opts.q);
        if (opts.centerNodeId) {
          p.set("centerNodeId", opts.centerNodeId);
          p.set("hops", String(hops));
        }
        p.set("limitNodes", String(opts.merge ? 48 : limitNodes));
        p.set("limitEdges", String(opts.merge ? 80 : Math.min(260, limitNodes * 2)));

        const r = await getJson<GraphQueryResult>(`/api/knowledge/graph?${p.toString()}`);
        setSeedNodeIds(r.seedNodeIds);
        setGraph((prev) => {
          if (!opts.merge) return { nodes: r.nodes, edges: r.edges };
          const nodes = new Map(prev.nodes.map((n) => [n.id, n]));
          for (const n of r.nodes) nodes.set(n.id, n);
          const edges = new Map(prev.edges.map((e) => [edgeKeyOf(e), e]));
          for (const e of r.edges) edges.set(edgeKeyOf(e), e);
          return {
            nodes: [...nodes.values()].slice(0, 200),
            edges: [...edges.values()].slice(0, 340),
          };
        });

        if (!opts.merge) {
          setActivePath(null);
          if (opts.sourceKind) setGraphSource(opts.sourceKind);
          if (opts.label) setGraphLabel(opts.label);
          setFocusNodeId(opts.centerNodeId ? (r.seedNodeIds[0] ?? null) : null);
          setSelectedEdge(null);

          if (opts.selectCenter && r.seedNodeIds[0]) {
            const centerNode = r.nodes.find((n) => n.id === r.seedNodeIds[0]) ?? null;
            setSelectedNode(centerNode);
            if (centerNode) {
              setTrail((prev) => {
                const filtered = prev.filter((x) => x.id !== centerNode.id);
                return [...filtered, { id: centerNode.id, label: centerNode.label }].slice(-6);
              });
            }
          } else {
            setSelectedNode(null);
          }
        }

        if (opts.openInspector) {
          setRightTab("inspector");
          if (!isDesktop) setMobileSheet("split");
        }
      } catch (e) {
        setGraphError(e instanceof Error ? e.message : String(e));
      } finally {
        setGraphLoading(false);
      }
    },
    [filterParams, hops, isDesktop, limitNodes],
  );

  // Dispatch prompt into Agent Chat
  const triggerAgentPrompt = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    promptCounterRef.current += 1;
    setView("graph");
    setRightTab("chat");
    if (!isDesktop) setMobileSheet("split");
    setPendingPrompt({ id: promptCounterRef.current, text: trimmed });
  }, [isDesktop]);

  // Initial overview fetch + initial route mode hydration
  const initializedRef = useRef(false);
  useEffect(() => {
    getJson<GraphOverview>("/api/knowledge/overview")
      .then((ov) => {
        setOverview(ov);
        if (initializedRef.current) return;
        initializedRef.current = true;

        if (initialMode === "query" && initialQuery) {
          setView("graph");
          setRightTab("chat");
          promptCounterRef.current += 1;
          setPendingPrompt({ id: promptCounterRef.current, text: initialQuery });
          return;
        }
        if (initialQuery && initialMode !== "documents") {
          setView("graph");
          setOmniText(initialQuery);
          void runGraphQuery({
            q: initialQuery,
            sourceKind: "search",
            label: `Search: ${initialQuery}`,
            selectCenter: true,
            openInspector: true,
          });
          return;
        }
        if (ov.topHubs[0]) {
          void runGraphQuery({
            centerNodeId: ov.topHubs[0].id,
            sourceKind: "hub",
            label: ov.topHubs[0].label,
            selectCenter: false,
          });
        }
      })
      .catch((e: unknown) => setOverviewErr(e instanceof Error ? e.message : String(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-run graph query when scope filters or hop/limit controls change (after initial load)
  const filterSig = useMemo(
    () =>
      JSON.stringify({
        nt: [...nodeTypes].sort(),
        rel: [...relations].sort(),
        tr: [...tiers].sort(),
        col: [...collections].sort(),
        hops,
        limitNodes,
      }),
    [collections, hops, limitNodes, nodeTypes, relations, tiers],
  );
  const prevFilterSigRef = useRef(filterSig);
  useEffect(() => {
    if (prevFilterSigRef.current === filterSig) return;
    prevFilterSigRef.current = filterSig;
    if (!overview) return;

    if (graphSource === "focus" && focusNodeId) {
      void runGraphQuery({
        centerNodeId: focusNodeId,
        sourceKind: "focus",
        label: graphLabel,
        selectCenter: true,
      });
    } else if (graphSource === "search" && omniText.trim()) {
      void runGraphQuery({
        q: omniText.trim(),
        sourceKind: "search",
        label: `Search: ${omniText.trim()}`,
      });
    } else if (graphSource === "hub" && overview.topHubs[0]) {
      void runGraphQuery({
        centerNodeId: focusNodeId ?? overview.topHubs[0].id,
        sourceKind: "hub",
        label: graphLabel,
      });
    }
  }, [filterSig, focusNodeId, graphLabel, graphSource, omniText, overview, runGraphQuery]);

  // Debounced concept typeahead for Omnibar
  useEffect(() => {
    const q = omniText.trim();
    if (!q || q.length < 2) {
      setOmniMatches([]);
      return;
    }
    const timer = window.setTimeout(() => {
      getJson<GraphQueryResult>(
        `/api/knowledge/graph?q=${encodeURIComponent(q)}&limitNodes=10&limitEdges=0`,
      )
        .then((r) => setOmniMatches(r.nodes.slice(0, 7)))
        .catch(() => setOmniMatches([]));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [omniText]);

  // Sync Agent Chat querySubgraph onto live canvas
  const handleQuerySubgraph = useCallback(
    (turnId: string, question: string, result: KnowledgeQueryResult) => {
      setActiveTurnId(turnId);
      setLastQuerySnapshot({ turnId, question, result });
      setGraph({
        nodes: result.querySubgraph.nodes,
        edges: result.querySubgraph.edges,
      });
      setSeedNodeIds(result.querySubgraph.matchedNodeIds);
      setFocusNodeId(null);
      setActivePath(null);
      setSelectedEdge(null);
      const firstMatched =
        result.querySubgraph.nodes.find((n) => result.querySubgraph.matchedNodeIds.includes(n.id)) ?? null;
      setSelectedNode(firstMatched);
      setGraphSource("query");
      setGraphLabel(question.length > 44 ? `${question.slice(0, 43)}…` : question);
      setView("graph");
    },
    [],
  );

  const restoreLastQuerySubgraph = useCallback(() => {
    if (!lastQuerySnapshot) return;
    handleQuerySubgraph(lastQuerySnapshot.turnId, lastQuerySnapshot.question, lastQuerySnapshot.result);
    setRightTab("chat");
  }, [handleQuerySubgraph, lastQuerySnapshot]);

  const findPath = useCallback(
    async (fromArg?: string, toArg?: string) => {
      const from = (fromArg ?? pathFrom).trim();
      const to = (toArg ?? pathTo).trim();
      if (!from || !to) return;
      setPathBusy(true);
      setGraphError(null);
      try {
        const r = await getJson<ClinicalPathResult & { nodes: ClinicalGraphNode[] }>(
          `/api/knowledge/path?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&maxDepth=4&maxPaths=3`,
        );
        setActivePath(r);
        setSelectedNode(null);
        setSelectedEdge(null);
        setGraphSource("path");
        setGraphLabel(`${r.fromNode?.label ?? from} → ${r.toNode?.label ?? to}`);
        if (r.paths.length > 0) {
          setGraph((prev) => {
            const nodes = new Map(prev.nodes.map((n) => [n.id, n]));
            for (const n of r.nodes) nodes.set(n.id, n);
            const edges = new Map(prev.edges.map((e) => [edgeKeyOf(e), e]));
            for (const p of r.paths) for (const e of p.edges) edges.set(edgeKeyOf(e), e);
            return { nodes: [...nodes.values()], edges: [...edges.values()] };
          });
          setRightTab("inspector");
          if (!isDesktop) setMobileSheet("split");
        }
      } catch (e) {
        setGraphError(e instanceof Error ? e.message : String(e));
      } finally {
        setPathBusy(false);
      }
    },
    [isDesktop, pathFrom, pathTo],
  );

  const mergeNodesAndEdges = useCallback(
    (newNodes: ClinicalGraphNode[], newEdges: ClinicalGraphEdge[], nextSelect?: ClinicalGraphNode) => {
      setGraph((prev) => {
        const nodes = new Map(prev.nodes.map((n) => [n.id, n]));
        for (const n of newNodes) nodes.set(n.id, n);
        const edges = new Map(prev.edges.map((e) => [edgeKeyOf(e), e]));
        for (const e of newEdges) edges.set(edgeKeyOf(e), e);
        return {
          nodes: [...nodes.values()].slice(0, 220),
          edges: [...edges.values()].slice(0, 360),
        };
      });
      if (nextSelect) {
        setSelectedNode(nextSelect);
        setSelectedEdge(null);
        setTrail((prev) => {
          const filtered = prev.filter((x) => x.id !== nextSelect.id);
          return [...filtered, { id: nextSelect.id, label: nextSelect.label }].slice(-6);
        });
      }
    },
    [],
  );

  const openPassageById = useCallback(async (passageId: string, quote?: string) => {
    try {
      const d = await getJson<PassageDetail>(`/api/knowledge/passages/${encodeURIComponent(passageId)}`);
      setDrawerSel({ passage: d.passage, highlightSpan: quote ? { quote } : undefined, snapshot: null });
    } catch {
      /* ignore unavailable passage */
    }
  }, []);

  const openSnapshotPassage = useCallback(
    (p: SnapshotPassage, quote: string | undefined, snap: EvidenceSnapshot) => {
      setDrawerSel({ passage: p, highlightSpan: quote ? { quote } : undefined, snapshot: snap });
    },
    [],
  );

  // Active filter chips shown in the Omnibar
  const activeChips = useMemo<FilterChip[]>(() => {
    const chips: FilterChip[] = [];
    for (const t of nodeTypes) {
      chips.push({ kind: "nodeType", value: t, label: getNodeMeta(t).short, color: getNodeMeta(t).color });
    }
    for (const r of relations) {
      chips.push({ kind: "relation", value: r, label: r, color: getEdgeMeta(r).color });
    }
    for (const tr of tiers) {
      chips.push({ kind: "tier", value: tr, label: formatTierShort(tr), color: "#8bbded" });
    }
    for (const c of collections) {
      chips.push({ kind: "collection", value: c, label: c.replaceAll("_", " "), color: "#e8ab68" });
    }
    return chips;
  }, [collections, nodeTypes, relations, tiers]);

  const removeChip = useCallback((c: FilterChip) => {
    if (c.kind === "nodeType") setNodeTypes((s) => toggleSet(s, c.value));
    else if (c.kind === "relation") setRelations((s) => toggleSet(s, c.value));
    else if (c.kind === "tier") setTiers((s) => toggleSet(s, c.value));
    else if (c.kind === "collection") setCollections((s) => toggleSet(s, c.value));
  }, []);

  // Build Omnibar Palette Items
  const paletteItems = useMemo<PaletteItem[]>(() => {
    const q = omniText.trim();
    const qLower = q.toLowerCase();
    const items: PaletteItem[] = [];

    if (!q) {
      for (const hub of CURATED_HUB_QUERIES) {
        items.push({
          key: `hub-${hub}`,
          kind: "node",
          title: hub,
          subtitle: "Focus GV100 neighborhood on canvas",
          badge: "hub",
          color: "#e8ab68",
          act: () => {
            setOmniText("");
            setPaletteOpen(false);
            setView("graph");
            void runGraphQuery({
              centerNodeId: hub,
              sourceKind: "focus",
              label: hub,
              selectCenter: true,
              openInspector: true,
            });
          },
        });
      }
      for (const sq of STARTER_AGENT_QUERIES.slice(0, 4)) {
        items.push({
          key: `sq-${sq}`,
          kind: "agent",
          title: sq,
          subtitle: "Ask grounded Clinical Agent & show evidence subgraph",
          badge: "agent",
          color: "#3987e5",
          act: () => {
            setOmniText("");
            setPaletteOpen(false);
            triggerAgentPrompt(sq);
          },
        });
      }
      return items;
    }

    items.push({
      key: `ask-${q}`,
      kind: "agent",
      title: `Ask Clinical Agent: “${q}”`,
      subtitle: "Run multi-tool RAG + graph traversal & sync evidence subgraph",
      badge: "Enter",
      color: "#ffe9b8",
      act: () => {
        setOmniText("");
        setPaletteOpen(false);
        triggerAgentPrompt(q);
      },
    });

    items.push({
      key: `search-graph-${q}`,
      kind: "query",
      title: `Search concepts matching “${q}”`,
      subtitle: "Show matching GV100 concepts & 1-hop neighborhood on canvas",
      badge: "graph",
      color: "#6ba9ed",
      act: () => {
        setPaletteOpen(false);
        setView("graph");
        void runGraphQuery({
          q,
          sourceKind: "search",
          label: `Search: ${q}`,
          selectCenter: true,
          openInspector: true,
        });
      },
    });

    for (const n of omniMatches) {
      const m = getNodeMeta(n.type);
      items.push({
        key: `node-${n.id}`,
        kind: "node",
        title: n.label,
        subtitle: `${m.label} · ${formatTierShort(n.best_authority_tier)} · ${n.mention_count} mentions`,
        badge: "focus",
        color: m.color,
        act: () => {
          setOmniText("");
          setPaletteOpen(false);
          setView("graph");
          void runGraphQuery({
            centerNodeId: n.id,
            sourceKind: "focus",
            label: n.label,
            selectCenter: true,
            openInspector: true,
          });
        },
      });
    }

    if (overview) {
      for (const t of Object.keys(overview.nodeTypeCounts)) {
        if (t.replaceAll("_", " ").includes(qLower)) {
          const m = getNodeMeta(t);
          items.push({
            key: `nt-${t}`,
            kind: "chip",
            title: `Filter node type: ${m.label}`,
            subtitle: `${overview.nodeTypeCounts[t]} nodes in GV100 graph`,
            badge: "filter",
            color: m.color,
            act: () => {
              setNodeTypes((s) => toggleSet(s, t));
              setOmniText("");
              setPaletteOpen(false);
            },
          });
        }
      }
      for (const rel of Object.keys(overview.relationCounts)) {
        if (rel.replaceAll("_", " ").includes(qLower)) {
          items.push({
            key: `rel-${rel}`,
            kind: "chip",
            title: `Filter relation: ${rel}`,
            subtitle: `${overview.relationCounts[rel]} verified edges`,
            badge: "filter",
            color: getEdgeMeta(rel).color,
            act: () => {
              setRelations((s) => toggleSet(s, rel));
              setOmniText("");
              setPaletteOpen(false);
            },
          });
        }
      }
    }

    return items;
  }, [omniMatches, omniText, overview, runGraphQuery, triggerAgentPrompt]);

  useEffect(() => {
    setPaletteIdx(0);
  }, [paletteItems.length]);

  const pathEdgeKeys = useMemo(
    () => activePath?.paths.flatMap((p) => p.edges.map(edgeKeyOf)) ?? [],
    [activePath],
  );
  const pathNodeIds = useMemo(() => activePath?.paths.flatMap((p) => p.nodeIds) ?? [], [activePath]);
  const highlightNodeIds = pathNodeIds.length > 0 ? pathNodeIds : seedNodeIds;
  const matchedNodeSet = useMemo(() => new Set(highlightNodeIds), [highlightNodeIds]);

  const rightDockWidth = useMemo(() => {
    if (viewportWidth >= 1536) return rightDockWide ? 740 : 580;
    if (viewportWidth >= 1400) return rightDockWide ? 680 : 540;
    if (viewportWidth >= 1200) return rightDockWide ? 620 : 500;
    return rightDockWide ? 560 : 460;
  }, [rightDockWide, viewportWidth]);

  const leftInset = isDesktop && leftOpen ? 284 : 0;
  const rightInset = isDesktop ? rightDockWidth + 16 : 0;

  const sourceBadgeText =
    graphSource === "query"
      ? "QUERY SUBGRAPH"
      : graphSource === "focus"
        ? "CONCEPT FOCUS"
        : graphSource === "path"
          ? "REASONING PATH"
          : graphSource === "search"
            ? "CONCEPT SEARCH"
            : "HUB OVERVIEW";

  const mobilePanelOpen = mobileSheet !== "peek";

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-canvas text-ink-900 dark:bg-[#0b0f14] dark:text-[#e9ecf0]">
      {/* ------------------------------------------------------------------ Cohesive Workspace Sub-Toolbar */}
      <div className="relative z-20 flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-ink-100 bg-white/95 px-3 py-2 backdrop-blur-md dark:border-[#26303d] dark:bg-[#11161d]/95 sm:gap-2.5 sm:px-5">
        {/* Workspace Identity */}
        <div className="sr-only items-center gap-2.5 sm:not-sr-only sm:flex">
          <span
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-ink-200 bg-canvas-50 shadow-sm dark:border-[#2a3444] dark:bg-[#181f2a]"
          >
            <svg width="18" height="18" viewBox="0 0 24 24">
              <g fill="none" stroke="currentColor" strokeWidth="1.5" className="text-ink-400 dark:text-[#838d97]">
                <path d="M5 17 12 6l7 11M5 17h14M12 6v11" />
              </g>
              <circle cx="12" cy="6" r="2.6" fill="#EA580C" />
              <rect x="2.6" y="14.6" width="4.8" height="4.8" rx="1" fill="#3B82F6" />
              <rect x="16.6" y="14.6" width="4.8" height="4.8" rx="1" fill="#EF4444" />
              <circle cx="12" cy="17" r="1.9" fill="#10B981" />
            </svg>
          </span>
          <div className="leading-tight">
            <div className="flex items-center gap-2">
              <h1 className="font-display text-[15px] font-semibold tracking-tight text-ink-900 dark:text-[#eef2f6]">
                Knowledge Explorer
              </h1>
              <span className="hidden rounded-full border border-nav-100 bg-nav-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-nav-700 dark:border-nav-700/50 dark:bg-nav-900/40 dark:text-nav-100 sm:inline-flex">
                GV100
              </span>
            </div>
            <div className="hidden font-mono text-[10.5px] text-ink-400 dark:text-[#838d97] md:block">
              {overview
                ? `${overview.documentCount} docs · ${overview.graphStats.node_count.toLocaleString()} nodes · ${overview.graphStats.edge_count.toLocaleString()} edges`
                : "Loading GV100 clinical protocol graph…"}
            </div>
          </div>
        </div>

        {/* Command Omnibar */}
        <div className="relative order-1 min-w-0 flex-1 basis-full sm:order-3 lg:order-2 lg:mx-auto lg:max-w-[660px] lg:basis-auto">
          <div
            onClick={() => omniInputRef.current?.focus()}
            className="flex min-h-[38px] flex-wrap items-center gap-1.5 rounded-xl border border-ink-200 bg-canvas-50 px-2.5 py-1 transition focus-within:border-nav-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-nav-500/15 dark:border-[#26303d] dark:bg-[#161d27] dark:focus-within:border-[#475569] dark:focus-within:bg-[#131820] dark:focus-within:ring-white/5"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0 text-ink-400 dark:text-[#838d97]">
              <circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <path d="m10.5 10.5 3.2 3.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>

            {activeChips.map((chip) => (
              <span
                key={`${chip.kind}-${chip.value}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-ink-200 bg-white px-2 py-0.5 text-[11px] font-medium text-ink-800 shadow-sm dark:border-[#2a3444] dark:bg-[#1e2632] dark:text-[#e9ecf0]"
              >
                <span className="h-2 w-2 rounded-full" style={{ background: chip.color }} />
                <span className="max-w-[140px] truncate">{chip.label}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeChip(chip);
                  }}
                  aria-label={`Remove filter ${chip.label}`}
                  className="text-ink-400 hover:text-ink-900 dark:text-[#838d97] dark:hover:text-[#e9ecf0]"
                >
                  ×
                </button>
              </span>
            ))}

            <input
              ref={omniInputRef}
              data-tour="knowledge-search"
              type="search"
              aria-label="Search concepts or ask a question"
              value={omniText}
              onChange={(e) => {
                setOmniText(e.target.value);
                setPaletteOpen(true);
              }}
              onFocus={() => setPaletteOpen(true)}
              onBlur={() => window.setTimeout(() => setPaletteOpen(false), 140)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" && paletteItems.length > 0) {
                  e.preventDefault();
                  setPaletteIdx((i) => (i + 1) % paletteItems.length);
                } else if (e.key === "ArrowUp" && paletteItems.length > 0) {
                  e.preventDefault();
                  setPaletteIdx((i) => (i - 1 + paletteItems.length) % paletteItems.length);
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  const item = paletteItems[paletteIdx];
                  if (item) item.act();
                  else if (omniText.trim()) triggerAgentPrompt(omniText.trim());
                } else if (e.key === "Escape") {
                  setPaletteOpen(false);
                  omniInputRef.current?.blur();
                } else if (e.key === "Backspace" && !omniText && activeChips.length > 0) {
                  removeChip(activeChips[activeChips.length - 1]!);
                }
              }}
              placeholder="Search concepts or ask a question"
              className="min-w-[120px] flex-1 bg-transparent py-1 text-sm text-ink-900 placeholder:text-ink-400 focus:outline-none dark:text-[#e9ecf0] dark:placeholder:text-[#838d97] sm:min-w-[150px] sm:text-[12.5px]"
            />
            <kbd className="hidden rounded border border-ink-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-ink-400 dark:border-[#2a3444] dark:bg-[#11161d] dark:text-[#838d97] sm:inline">
              /
            </kbd>
          </div>

          {/* Omnibar Dropdown Palette */}
          {paletteOpen && paletteItems.length > 0 && (
            <div
              role="listbox"
              aria-label="Search and agent actions"
              className="absolute inset-x-0 top-[calc(100%+6px)] z-50 max-h-[min(50dvh,440px)] overflow-y-auto rounded-2xl border border-ink-200 bg-white p-1.5 shadow-card-hover dark:border-[#2a3444] dark:bg-[#131820]"
            >
              {paletteItems.map((it, idx) => (
                <button
                  key={it.key}
                  type="button"
                  role="option"
                  aria-selected={idx === paletteIdx}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseMove={() => setPaletteIdx(idx)}
                  onClick={() => it.act()}
                  className={`grid w-full grid-cols-[14px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                    idx === paletteIdx
                      ? "bg-canvas-100 dark:bg-[#202936]"
                      : "hover:bg-canvas-50 dark:hover:bg-[#181f2a]"
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ background: it.color ?? "#94a3b8" }}
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-[12.5px] font-medium text-ink-900 dark:text-[#e9ecf0]">
                      {it.title}
                    </span>
                    <span className="block truncate text-[11px] text-ink-500 dark:text-[#838d97]">
                      {it.subtitle}
                    </span>
                  </span>
                  {it.badge && (
                    <span className="rounded border border-ink-200 bg-canvas-50 px-1.5 py-0.5 font-mono text-[10px] text-ink-600 dark:border-[#2a3444] dark:bg-[#11161d] dark:text-[#b4bcc5]">
                      {it.badge}
                    </span>
                  )}
                </button>
              ))}
              <div className="mt-1 flex flex-wrap gap-3 border-t border-ink-100 px-2.5 pt-1.5 font-mono text-[10px] text-ink-400 dark:border-[#1f2733] dark:text-[#838d97]">
                <span>↑↓ move</span>
                <span>↵ run</span>
                <span>esc close</span>
                <span>⌫ pop filter</span>
              </div>
            </div>
          )}
        </div>

        {/* Right Controls */}
        <div className="order-2 flex w-full items-center gap-2 sm:ml-auto sm:w-auto sm:gap-1.5 lg:order-3 lg:ml-0">
          <div
            className="inline-flex overflow-hidden rounded-xl border border-ink-200 bg-canvas-50 p-0.5 dark:border-[#26303d] dark:bg-[#0d1117]"
            role="group"
            aria-label="Workspace view"
          >
            <button
              type="button"
              onClick={() => setView("graph")}
              aria-pressed={view === "graph"}
              className={`min-h-9 rounded-lg px-3 py-1 text-[12px] font-semibold transition sm:min-h-0 ${
                view === "graph"
                  ? "bg-white text-ink-900 shadow-sm dark:bg-[#1f2937] dark:text-[#eef2f6]"
                  : "text-ink-500 hover:text-ink-900 dark:text-[#b4bcc5] dark:hover:text-[#e9ecf0]"
              }`}
            >
              Graph
            </button>
            <button
              type="button"
              onClick={() => setView("corpus")}
              aria-pressed={view === "corpus"}
              className={`min-h-9 rounded-lg px-3 py-1 text-[12px] font-semibold transition sm:min-h-0 ${
                view === "corpus"
                  ? "bg-white text-ink-900 shadow-sm dark:bg-[#1f2937] dark:text-[#eef2f6]"
                  : "text-ink-500 hover:text-ink-900 dark:text-[#b4bcc5] dark:hover:text-[#e9ecf0]"
              }`}
            >
              Corpus
            </button>
            <button
              type="button"
              onClick={() => guideDialogRef.current?.showModal()}
              title="How to read the graph & agent verification"
              aria-label="How to read the graph"
              className="min-h-9 rounded-lg px-2.5 py-1 text-[12px] text-ink-500 transition hover:bg-white hover:text-ink-900 dark:text-[#b4bcc5] dark:hover:bg-[#1f2937] dark:hover:text-[#e9ecf0] sm:min-h-0"
            >
              ⓘ
            </button>
          </div>

          {view === "graph" && (
            <button
              type="button"
              onClick={() => setLeftOpen((o) => !o)}
              aria-pressed={leftOpen}
              className={`ml-auto h-10 rounded-xl border px-3 text-[12px] font-semibold transition sm:ml-0 sm:h-8 ${
                leftOpen
                  ? "border-nav-600 bg-nav-50 text-nav-800 dark:border-nav-500/60 dark:bg-nav-900/40 dark:text-nav-100"
                  : "border-ink-200 bg-white text-ink-700 hover:border-ink-300 hover:text-ink-900 dark:border-[#26303d] dark:bg-[#181f2a] dark:text-[#b4bcc5] dark:hover:border-[#3b4758] dark:hover:text-[#e9ecf0]"
              }`}
            >
              <span className="sm:hidden">Filters</span>
              <span className="hidden sm:inline">Explore &amp; Filters</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setVoiceOpen(true)}
            title="Open BurnRoute Voice Agent"
            aria-label="Voice Copilot"
            className="inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-xl border border-emergency-200 bg-emergency-50 px-2.5 text-[12px] font-semibold text-emergency-700 transition hover:border-emergency-300 hover:bg-emergency-100/70 dark:border-emergency-700/60 dark:bg-emergency-800/30 dark:text-emergency-100 dark:hover:bg-emergency-800/45 sm:h-8 sm:px-3"
          >
            <PhoneIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Voice Copilot</span>
          </button>
        </div>
      </div>

      {/* ------------------------------------------------------------------ Full-Bleed Stage */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {view === "corpus" ? (
          <CorpusDeskOverlay
            overview={overview}
            onOpenPassage={openPassageById}
            onJumpToGraphConcept={(concept) => {
              setView("graph");
              void runGraphQuery({
                centerNodeId: concept,
                sourceKind: "focus",
                label: concept,
                selectCenter: true,
                openInspector: true,
              });
            }}
            onAskAboutPassage={(passage) => {
              triggerAgentPrompt(
                `Summarize the verified clinical guidance in ${passage.doc_title} (${passage.section_path}, p.${passage.page_start}) [${passage.passage_id}] and highlight its key protocol links.`,
              );
            }}
          />
        ) : (
          <>
            {/* Graph Canvas */}
            <div className="absolute inset-x-0 bottom-[calc(3.25rem+env(safe-area-inset-bottom))] top-0 lg:bottom-0">
              <KnowledgeGraphCanvas
                nodes={graph.nodes}
                edges={graph.edges}
                focusNodeId={focusNodeId}
                highlightNodeIds={highlightNodeIds}
                highlightEdgeKeys={pathEdgeKeys}
                aliasBridges={activePath?.paths.flatMap((p) => p.aliasBridges)}
                selectedNodeId={selectedNode?.id ?? null}
                selectedEdgeKey={selectedEdge ? edgeKeyOf(selectedEdge) : null}
                showAllLabels={showAllLabels}
                leftInset={leftInset}
                rightInset={rightInset}
                theme={theme}
                hudSummary={graphLoading ? "updating…" : undefined}
                onSelectNode={(n) => {
                  setSelectedNode(n);
                  setSelectedEdge(null);
                  setRightTab("inspector");
                  if (!isDesktop) setMobileSheet("split");
                }}
                onSelectEdge={(e) => {
                  setSelectedEdge(e);
                  setSelectedNode(null);
                  setRightTab("inspector");
                  if (!isDesktop) setMobileSheet("split");
                }}
                onExpandNode={(n) => {
                  void runGraphQuery({ centerNodeId: n.id, merge: true });
                  setSelectedNode(n);
                }}
                onClearSelection={() => {
                  setSelectedNode(null);
                  setSelectedEdge(null);
                }}
              />
            </div>

            {/* Top-center Breadcrumb Trail */}
            <div
              className="pointer-events-none absolute top-3 z-10 flex flex-wrap items-center gap-1.5"
              style={{
                left: leftInset + 14,
                right: rightInset + 14,
              }}
            >
              <div className="pointer-events-auto inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-xl border border-ink-200 bg-white/95 px-2.5 py-1 text-[11px] shadow-card backdrop-blur-md dark:border-[#26303d] dark:bg-[#131820]/90">
                <span className="hidden font-mono text-[10px] font-semibold uppercase tracking-wider text-emergency-600 dark:text-[#ffe9b8] sm:inline">
                  {sourceBadgeText}
                </span>
                <span className="max-w-[220px] truncate font-medium text-ink-900 dark:text-[#e9ecf0]">
                  {graphLabel}
                </span>

                {trail.length > 0 && (
                  <div className="hidden items-center gap-1 border-l border-ink-200 pl-2 dark:border-[#26303d] sm:flex">
                    {trail.map((item, idx) => (
                      <span key={item.id} className="inline-flex items-center gap-1">
                        {idx > 0 && <span className="text-ink-300 dark:text-[#838d97]">›</span>}
                        <button
                          type="button"
                          onClick={() =>
                            void runGraphQuery({
                              centerNodeId: item.id,
                              sourceKind: "focus",
                              label: item.label,
                              selectCenter: true,
                              openInspector: true,
                            })
                          }
                          className={`max-w-[110px] truncate rounded px-1.5 py-0.5 font-mono text-[10px] ${
                            selectedNode?.id === item.id || focusNodeId === item.id
                              ? "bg-emergency-50 font-semibold text-emergency-700 dark:bg-[#232931] dark:text-[#ffe9b8]"
                              : "text-ink-500 hover:text-ink-900 dark:text-[#838d97] dark:hover:text-[#e9ecf0]"
                          }`}
                        >
                          {item.label}
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {lastQuerySnapshot && graphSource !== "query" && (
                  <button
                    type="button"
                    onClick={restoreLastQuerySubgraph}
                    className="ml-1 rounded-md border border-nav-200 bg-nav-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-nav-700 hover:bg-nav-100 dark:border-[#3987e5]/50 dark:bg-[#3987e5]/15 dark:text-[#8bbded] dark:hover:bg-[#3987e5]/25"
                  >
                    ↩ Back to Query Subgraph
                  </button>
                )}
              </div>

              {(graphError || overviewErr) && (
                <div className="pointer-events-auto rounded-xl border border-stop-200 bg-stop-50 px-2.5 py-1 text-[11px] font-medium text-stop-700 dark:border-[#ef4444]/40 dark:bg-[#131820]/95 dark:text-[#fca5a5]">
                  {graphError ?? overviewErr}
                </div>
              )}
            </div>

            {/* Floating Left Panel: Explore & Filters */}
            {leftOpen && (
              <aside
                aria-label="Explore filters and path finder"
                className="absolute bottom-3 left-3 top-3 z-30 flex w-[min(272px,calc(100%-24px))] flex-col gap-4 overflow-y-auto rounded-2xl border border-ink-200 bg-white/95 p-3.5 shadow-card-hover backdrop-blur-md dark:border-[#26303d] dark:bg-[#131820]/95"
              >
                <div className="flex items-center justify-between border-b border-ink-100 pb-2 dark:border-[#1f2733] lg:hidden">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-900 dark:text-[#e9ecf0]">
                    Explore &amp; Filters
                  </span>
                  <button
                    type="button"
                    onClick={() => setLeftOpen(false)}
                    className="rounded-lg border border-ink-200 px-2 py-0.5 text-[11px] text-ink-600 dark:border-[#26303d] dark:text-[#b4bcc5]"
                  >
                    Done
                  </button>
                </div>

                {/* Curated Hubs */}
                <section className="space-y-1.5">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.09em] text-ink-400 dark:text-[#838d97]">
                    Start here · Clinical Hubs
                  </div>
                  <div className="space-y-0.5">
                    {CURATED_HUB_QUERIES.map((hub) => (
                      <button
                        key={hub}
                        type="button"
                        onClick={() => {
                          if (!isDesktop) setLeftOpen(false);
                          void runGraphQuery({
                            centerNodeId: hub,
                            sourceKind: "focus",
                            label: hub,
                            selectCenter: true,
                            openInspector: true,
                          });
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[12px] font-medium text-ink-800 transition hover:bg-canvas-100 dark:text-[#e9ecf0] dark:hover:bg-[#202936]"
                      >
                        <span className="truncate">{hub}</span>
                        <span className="font-mono text-[10px] text-ink-400 dark:text-[#838d97]">focus</span>
                      </button>
                    ))}
                  </div>
                </section>

                {/* Path Finder */}
                <section className="space-y-1.5 border-t border-ink-100 pt-3 dark:border-[#1f2733]">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.09em] text-ink-400 dark:text-[#838d97]">
                    Path Finder
                  </div>
                  <input
                    value={pathFrom}
                    onChange={(e) => setPathFrom(e.target.value)}
                    placeholder="From concept"
                    className="h-8 w-full rounded-lg border border-ink-200 bg-canvas-50 px-2.5 text-[12px] text-ink-900 placeholder:text-ink-400 focus:border-nav-500 focus:outline-none dark:border-[#2a3444] dark:bg-[#0d1117] dark:text-[#e9ecf0] dark:placeholder:text-[#838d97] dark:focus:border-[#475569]"
                  />
                  <input
                    value={pathTo}
                    onChange={(e) => setPathTo(e.target.value)}
                    placeholder="To concept"
                    className="h-8 w-full rounded-lg border border-ink-200 bg-canvas-50 px-2.5 text-[12px] text-ink-900 placeholder:text-ink-400 focus:border-nav-500 focus:outline-none dark:border-[#2a3444] dark:bg-[#0d1117] dark:text-[#e9ecf0] dark:placeholder:text-[#838d97] dark:focus:border-[#475569]"
                  />
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={pathBusy}
                      onClick={() => void findPath()}
                      className="flex-1 rounded-lg bg-ink-900 py-1.5 text-[11.5px] font-semibold text-white transition hover:bg-ink-700 disabled:opacity-50 dark:bg-[#eef2f6] dark:text-[#0b0f14] dark:hover:bg-white"
                    >
                      {pathBusy ? "Searching…" : "Find path"}
                    </button>
                    <button
                      type="button"
                      title="Swap endpoints"
                      onClick={() => {
                        setPathFrom(pathTo);
                        setPathTo(pathFrom);
                      }}
                      className="rounded-lg border border-ink-200 bg-canvas-50 px-2.5 text-[12px] text-ink-600 hover:text-ink-900 dark:border-[#2a3444] dark:bg-[#181f2a] dark:text-[#b4bcc5] dark:hover:text-[#e9ecf0]"
                    >
                      ⇄
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {QUICK_PATH_PRESETS.map((pr) => (
                      <button
                        key={pr.label}
                        type="button"
                        onClick={() => {
                          setPathFrom(pr.from);
                          setPathTo(pr.to);
                          void findPath(pr.from, pr.to);
                        }}
                        className="rounded-md border border-ink-200 bg-canvas-50 px-1.5 py-0.5 text-[10px] text-ink-600 hover:border-ink-300 hover:text-ink-900 dark:border-[#2a3444] dark:bg-[#181f2a] dark:text-[#b4bcc5] dark:hover:border-[#46515c] dark:hover:text-[#e9ecf0]"
                      >
                        {pr.label}
                      </button>
                    ))}
                  </div>
                  {activePath && (
                    <div className="text-[11px] text-ink-600 dark:text-[#b4bcc5]">
                      {activePath.paths.length === 0
                        ? "No verified chain found within 4 hops."
                        : `${activePath.paths.length} verified path${activePath.paths.length === 1 ? "" : "s"}`}
                    </div>
                  )}
                </section>

                {/* Scope Filters */}
                {overview && (
                  <section className="space-y-2.5 border-t border-ink-100 pt-3 dark:border-[#1f2733]">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.09em] text-ink-400 dark:text-[#838d97]">
                        Graph &amp; Agent Scope
                      </span>
                      {activeChips.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setNodeTypes(new Set());
                            setRelations(new Set());
                            setTiers(new Set());
                            setCollections(new Set());
                          }}
                          className="text-[10.5px] font-medium text-ink-500 underline hover:text-ink-900 dark:text-[#b4bcc5] dark:hover:text-[#e9ecf0]"
                        >
                          Clear
                        </button>
                      )}
                    </div>

                    <div className="space-y-1">
                      <div className="text-[11px] font-medium text-ink-600 dark:text-[#b4bcc5]">Node types</div>
                      <div className="flex flex-wrap gap-1">
                        {Object.entries(overview.nodeTypeCounts).map(([t, count]) => {
                          const active = nodeTypes.has(t);
                          const m = getNodeMeta(t);
                          return (
                            <button
                              key={t}
                              type="button"
                              onClick={() => setNodeTypes((s) => toggleSet(s, t))}
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] transition ${
                                active
                                  ? "border-ink-900 bg-ink-900 font-semibold text-white dark:border-[#eef2f6] dark:bg-[#eef2f6] dark:text-[#0b0f14]"
                                  : "border-ink-200 bg-canvas-50 text-ink-700 hover:border-ink-300 dark:border-[#2a3444] dark:bg-[#181f2a] dark:text-[#b4bcc5] dark:hover:border-[#46515c]"
                              }`}
                            >
                              <span className="h-1.5 w-1.5 rounded-full" style={{ background: m.color }} />
                              <span>{m.short}</span>
                              <span className="opacity-65">{count}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="text-[11px] font-medium text-ink-600 dark:text-[#b4bcc5]">Relations</div>
                      <div className="flex flex-wrap gap-1">
                        {Object.entries(overview.relationCounts).map(([r, count]) => {
                          const active = relations.has(r);
                          const em = getEdgeMeta(r);
                          return (
                            <button
                              key={r}
                              type="button"
                              onClick={() => setRelations((s) => toggleSet(s, r))}
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] transition ${
                                active
                                  ? "border-ink-900 bg-ink-900 font-semibold text-white dark:border-[#eef2f6] dark:bg-[#eef2f6] dark:text-[#0b0f14]"
                                  : "border-ink-200 bg-canvas-50 text-ink-700 hover:border-ink-300 dark:border-[#2a3444] dark:bg-[#181f2a] dark:text-[#b4bcc5] dark:hover:border-[#46515c]"
                              }`}
                            >
                              <span className="h-1.5 w-2.5 rounded-sm" style={{ background: em.color }} />
                              <span>{r}</span>
                              <span className="opacity-65">{count}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="text-[11px] font-medium text-ink-600 dark:text-[#b4bcc5]">Authority tiers</div>
                      <div className="space-y-0.5">
                        {overview.authorityTiers.map((tr) => (
                          <label key={tr} className="flex cursor-pointer items-center gap-1.5 text-[11px] text-ink-700 dark:text-[#b4bcc5]">
                            <input
                              type="checkbox"
                              checked={tiers.has(tr)}
                              onChange={() => setTiers((s) => toggleSet(s, tr))}
                              className="accent-emergency-600 dark:accent-[#e9ecf0]"
                            />
                            <span>{formatTierShort(tr)}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="text-[11px] font-medium text-ink-600 dark:text-[#b4bcc5]">Collections</div>
                      <div className="flex flex-wrap gap-1">
                        {Object.keys(overview.collections).map((c) => {
                          const active = collections.has(c);
                          return (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setCollections((s) => toggleSet(s, c))}
                              className={`rounded-full border px-2 py-0.5 text-[10.5px] transition ${
                                active
                                  ? "border-ink-900 bg-ink-900 font-semibold text-white dark:border-[#eef2f6] dark:bg-[#eef2f6] dark:text-[#0b0f14]"
                                  : "border-ink-200 bg-canvas-50 text-ink-700 hover:border-ink-300 dark:border-[#2a3444] dark:bg-[#181f2a] dark:text-[#b4bcc5] dark:hover:border-[#46515c]"
                              }`}
                            >
                              {formatCollectionLabel(c)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </section>
                )}

                {/* Display Settings */}
                <section className="space-y-2 border-t border-ink-100 pt-3 dark:border-[#1f2733]">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.09em] text-ink-400 dark:text-[#838d97]">
                    Display
                  </div>
                  <div className="flex items-center justify-between text-[11.5px] text-ink-600 dark:text-[#b4bcc5]">
                    <span>Expansion hops</span>
                    <div className="inline-flex overflow-hidden rounded-lg border border-ink-200 dark:border-[#2a3444]">
                      {([1, 2] as const).map((h) => (
                        <button
                          key={h}
                          type="button"
                          onClick={() => setHops(h)}
                          className={`px-2 py-0.5 font-mono text-[10.5px] ${
                            hops === h
                              ? "bg-ink-900 font-semibold text-white dark:bg-[#eef2f6] dark:text-[#0b0f14]"
                              : "bg-canvas-50 text-ink-600 dark:bg-[#181f2a] dark:text-[#b4bcc5]"
                          }`}
                        >
                          {h}-hop
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="block space-y-1 text-[11.5px] text-ink-600 dark:text-[#b4bcc5]">
                    <div className="flex justify-between">
                      <span>Max nodes</span>
                      <span className="font-mono">{limitNodes}</span>
                    </div>
                    <input
                      type="range"
                      min={30}
                      max={140}
                      step={10}
                      value={limitNodes}
                      onChange={(e) => setLimitNodes(Number(e.target.value))}
                      className="w-full accent-emergency-600 dark:accent-[#e9ecf0]"
                    />
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-[11.5px] text-ink-600 dark:text-[#b4bcc5]">
                    <input
                      type="checkbox"
                      checked={showAllLabels}
                      onChange={(e) => setShowAllLabels(e.target.checked)}
                      className="accent-emergency-600 dark:accent-[#e9ecf0]"
                    />
                    <span>Show all node labels</span>
                  </label>
                </section>

                {/* Semantic Legend */}
                <section className="space-y-1.5 border-t border-ink-100 pb-2 pt-3 dark:border-[#1f2733]">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.09em] text-ink-400 dark:text-[#838d97]">
                    Legend
                  </div>
                  <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-[10.5px] text-ink-600 dark:text-[#b4bcc5]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-block h-2.5 w-2.5 rotate-45 bg-[#ef4444]" />
                      Contraindication
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-block h-2.5 w-2.5 rotate-45 bg-[#f97316]" />
                      Red Flag
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#199e70]" />
                      Procedure / Antidote
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#3987e5]" />
                      Referral / Formula
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#e8ab68]" />
                      Mechanism / Pop
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-emergency-600 dark:border-[#ffe9b8]" />
                      Query Match
                    </span>
                  </div>
                </section>
              </aside>
            )}

            {/* Floating Right Dock: Larger Agent Chat + Neighbor Inspector */}
            <aside
              aria-label="Clinical Agent and Evidence Inspector"
              style={isDesktop ? { width: `${rightDockWidth}px` } : undefined}
              className={`absolute z-20 flex flex-col overflow-hidden rounded-2xl border border-ink-200 bg-white/95 shadow-card-hover backdrop-blur-md transition-[height,width] duration-150 dark:border-[#26303d] dark:bg-[#131820]/95 ${
                isDesktop
                  ? "bottom-3 right-3 top-3"
                  : `bottom-[calc(0.5rem+env(safe-area-inset-bottom))] left-2 right-2 ${
                      mobileSheet === "peek"
                        ? "h-12"
                        : mobileSheet === "expanded"
                          ? "h-[calc(100%-1rem-env(safe-area-inset-bottom))]"
                          : "h-[min(51%,420px)]"
                    }`
              }`}
            >
              {/* Mobile Sheet Header Bar */}
              {!isDesktop && (
                <div className="flex h-[46px] shrink-0 items-center gap-1 border-b border-ink-100 bg-white px-1.5 dark:border-[#26303d] dark:bg-[#131820]">
                  {([
                    { tab: "inspector", label: "Inspector", Icon: CompassIcon },
                    { tab: "chat", label: "Agent chat", Icon: SparklesIcon },
                  ] as const).map(({ tab, label, Icon }) => {
                    const active = mobilePanelOpen && rightTab === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        aria-controls="knowledge-mobile-panel"
                        aria-expanded={active}
                        onClick={() => {
                          setRightTab(tab);
                          setMobileSheet(active ? "peek" : mobileSheet === "expanded" ? "expanded" : "split");
                        }}
                        className={`flex min-h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-[12px] font-semibold ${
                          active
                            ? "bg-nav-50 text-nav-900 dark:bg-[#1f2937] dark:text-[#eef2f6]"
                            : "text-ink-700 hover:bg-canvas-100 dark:text-[#cbd5e1] dark:hover:bg-[#202936]"
                        }`}
                      >
                        <Icon aria-hidden className="h-4 w-4 shrink-0 text-nav-700 dark:text-[#8bbded]" />
                        <span>{label}</span>
                        {tab === "inspector" && (selectedNode || selectedEdge) && (
                          <span aria-label="Selection available" className="h-1.5 w-1.5 shrink-0 rounded-full bg-emergency-500" />
                        )}
                      </button>
                    );
                  })}
                  {mobilePanelOpen && (
                    <>
                      <button
                        type="button"
                        onClick={() => setMobileSheet(mobileSheet === "expanded" ? "split" : "expanded")}
                        className="min-h-10 shrink-0 px-2 text-[11px] font-semibold text-ink-700 dark:text-[#cbd5e1]"
                      >
                        {mobileSheet === "expanded" ? "Split view" : "Expand"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setMobileSheet("peek")}
                        aria-label="Close panel and show graph"
                        className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-ink-700 hover:bg-canvas-100 dark:text-[#cbd5e1] dark:hover:bg-[#202936]"
                      >
                        <ChevronDownIcon aria-hidden className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Enlarged Dock Tab Header */}
              {isDesktop && (
              <div
                className="flex shrink-0 items-center justify-between gap-2.5 border-b border-ink-100 bg-canvas-50/70 px-4 py-2.5 dark:border-[#26303d] dark:bg-[#11161d]/90"
              >
                <div className="grid flex-1 grid-cols-2 gap-1.5 rounded-xl border border-ink-200 bg-canvas-100 p-1 dark:border-[#26303d] dark:bg-[#0b0f14]">
                  <button
                    type="button"
                    onClick={() => setRightTab("chat")}
                    className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-[13.5px] font-semibold transition ${
                      rightTab === "chat"
                        ? "bg-white text-ink-900 shadow-sm dark:bg-[#1f2937] dark:text-[#eef2f6]"
                        : "text-ink-500 hover:text-ink-900 dark:text-[#94a3b8] dark:hover:text-[#e9ecf0]"
                    }`}
                  >
                    <SparklesIcon className="h-4 w-4 text-emergency-600 dark:text-emergency-500" />
                    <span>Agent Chat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab("inspector")}
                    className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-[13.5px] font-semibold transition ${
                      rightTab === "inspector"
                        ? "bg-white text-ink-900 shadow-sm dark:bg-[#1f2937] dark:text-[#eef2f6]"
                        : "text-ink-500 hover:text-ink-900 dark:text-[#94a3b8] dark:hover:text-[#e9ecf0]"
                    }`}
                  >
                    <CompassIcon className="h-4 w-4 text-nav-700 dark:text-nav-500" />
                    <span>Inspector</span>
                    {(selectedNode || selectedEdge) && (
                      <span className="h-2 w-2 rounded-full bg-emergency-500 dark:bg-[#ffe9b8]" />
                    )}
                  </button>
                </div>

                  <button
                    type="button"
                    onClick={() => setRightDockWide((w) => !w)}
                    title={rightDockWide ? "Standard panel width" : "Expand panel width"}
                    aria-label={rightDockWide ? "Standard panel width" : "Expand panel width"}
                    className="inline-flex h-10 items-center justify-center rounded-xl border border-ink-200 bg-white px-2.5 font-mono text-[12px] font-semibold text-ink-600 transition hover:border-ink-300 hover:text-ink-900 dark:border-[#2a3444] dark:bg-[#181f2a] dark:text-[#b4bcc5] dark:hover:border-[#46515c] dark:hover:text-[#e9ecf0]"
                  >
                    {rightDockWide ? "⇥" : "⇤"}
                  </button>
              </div>
              )}

              {/* Tab Content: keep AgentChatDock mounted to preserve conversation state */}
              <div id="knowledge-mobile-panel" className={`min-h-0 flex-1 ${!isDesktop && !mobilePanelOpen ? "hidden" : ""}`}>
                <div className={rightTab === "chat" ? "h-full" : "hidden"}>
                  <AgentChatDock
                    overview={overview}
                    scopeCollections={collections}
                    scopeTiers={tiers}
                    selectedNode={selectedNode}
                    activeTurnId={activeTurnId}
                    pendingPrompt={pendingPrompt}
                    onConsumePendingPrompt={() => setPendingPrompt(null)}
                    onQuerySubgraph={handleQuerySubgraph}
                    onSelectGraphNodeById={(nodeId) => {
                      const n = graph.nodes.find((x) => x.id === nodeId);
                      if (n) {
                        setSelectedNode(n);
                        setSelectedEdge(null);
                        setRightTab("inspector");
                      } else {
                        void runGraphQuery({
                          centerNodeId: nodeId,
                          sourceKind: "focus",
                          label: nodeId,
                          selectCenter: true,
                          openInspector: true,
                        });
                      }
                    }}
                    onOpenSnapshotPassage={openSnapshotPassage}
                  />
                </div>

                {rightTab === "inspector" && (
                  <NodeInspectorPanel
                    overview={overview}
                    graph={graph}
                    selectedNode={selectedNode}
                    selectedEdge={selectedEdge}
                    activePath={activePath}
                    activeQueryQuestion={lastQuerySnapshot?.question ?? null}
                    matchedNodeIds={matchedNodeSet}
                    onSelectNode={(n) => {
                      setSelectedNode(n);
                      setSelectedEdge(null);
                    }}
                    onSelectEdge={(e) => {
                      setSelectedEdge(e);
                      setSelectedNode(null);
                    }}
                    onFocusNode={(n) => {
                      if (!isDesktop) setMobileSheet("peek");
                      void runGraphQuery({
                        centerNodeId: n.id,
                        sourceKind: "focus",
                        label: n.label,
                        selectCenter: true,
                        openInspector: isDesktop,
                      });
                    }}
                    onMergeNodesAndEdges={mergeNodesAndEdges}
                    onAskAgent={triggerAgentPrompt}
                    onSetPathEndpoint={(which, label) => {
                      setLeftOpen(true);
                      if (which === "from") setPathFrom(label);
                      else setPathTo(label);
                    }}
                    onOpenPassage={openPassageById}
                    onSwitchToChat={() => setRightTab("chat")}
                  />
                )}
              </div>
            </aside>
          </>
        )}
      </div>

      {/* Guide Modal */}
      <dialog
        ref={guideDialogRef}
        aria-labelledby="kg-guide-title"
        onClick={(e) => {
          const box = guideDialogRef.current?.getBoundingClientRect();
          if (
            box &&
            e.target === guideDialogRef.current &&
            (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
          ) {
            guideDialogRef.current?.close();
          }
        }}
        className="max-h-[85dvh] w-[min(540px,calc(100%-24px))] rounded-2xl border border-ink-200 bg-white p-5 text-ink-900 shadow-2xl backdrop:bg-ink-900/50 dark:border-[#26303d] dark:bg-[#131820] dark:text-[#e9ecf0] dark:backdrop:bg-black/70"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="kg-guide-title" className="font-display text-[18px] font-semibold">
            Reading the GV100 Knowledge Graph &amp; Agent
          </h2>
          <button
            type="button"
            onClick={() => guideDialogRef.current?.close()}
            aria-label="Close guide"
            className="rounded-lg border border-ink-200 p-1.5 text-ink-500 hover:text-ink-900 dark:border-[#26303d] dark:text-[#b4bcc5] dark:hover:text-[#e9ecf0]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-3 space-y-3 text-[13px] leading-relaxed text-ink-600 dark:text-[#b4bcc5]">
          <p>
            <strong className="text-ink-900 dark:text-[#e9ecf0]">Semantic shapes &amp; colors.</strong> Red/orange diamonds mark
            contraindications and airway/systemic red flags; green squares mark stabilization procedures and antidotes;
            blue squares mark referral criteria and resuscitation formulas; amber/slate circles mark burn mechanisms,
            populations, and clinical findings.
          </p>
          <p>
            <strong className="text-ink-900 dark:text-[#e9ecf0]">Agent Chat syncs onto the graph.</strong> Every clinical question runs
            bounded tool-calling RAG and updates the canvas with its matched GV100 evidence subgraph (highlighted with
            warm amber/orange halos).
          </p>
          <p>
            <strong className="text-ink-900 dark:text-[#e9ecf0]">Navigate neighboring knowledge.</strong> Click any node to open the
            Inspector, view its prioritized clinical links (contraindications, red flags, stabilization, transfer), pull
            adjacent corpus links onto the canvas, read verbatim quotes, or ask the Agent directly about that link.
          </p>
          <p className="border-t border-ink-100 pt-2.5 text-[11.5px] text-ink-400 dark:border-[#26303d] dark:text-[#838d97]">
            Every claim emitted by the Clinical Agent is Flightline span-verified against the 103-document corpus or
            computed via AST math; unsupported proposals are withheld.
          </p>
        </div>
      </dialog>

      <SourceReaderDrawer selection={drawerSel} theme={theme} onClose={() => setDrawerSel(null)} />
      <VoiceCallModal
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        onOpenSource={(p, q) =>
          setDrawerSel({ passage: p, highlightSpan: q ? { quote: q } : undefined, snapshot: null })
        }
      />
    </div>
  );
}
