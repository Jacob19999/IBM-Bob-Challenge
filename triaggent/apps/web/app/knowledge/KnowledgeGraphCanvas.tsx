"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent } from "react";
import type { ClinicalGraphEdge, ClinicalGraphNode } from "@triaggent/clinical-rag/types";

// Dependency-free SVG force-directed canvas: deterministic seeded layout
// (ring per node type), 120 synchronous relaxation ticks, then frozen
// coordinates. Drag nodes, wheel-zoom, drag-pan, reset-fit, hover
// neighborhoods and subgraph highlight mode.

export const NODE_COLOR: Record<string, string> = {
  contraindication: "#DC2626",
  red_flag: "#EA580C",
  stabilization_procedure: "#059669",
  antidote_or_agent: "#059669",
  referral_criterion: "#2563EB",
  threshold_or_formula: "#2563EB",
  transfer_requirement: "#2563EB",
  clinical_finding: "#475569",
  burn_mechanism: "#D97706",
  anatomic_site: "#475569",
  population: "#D97706",
  hospital_capability: "#475569",
};

const EDGE_STYLE: Record<string, { color: string; dash?: string }> = {
  do_not_do: { color: "#DC2626", dash: "5 4" },
  contraindicated_in: { color: "#DC2626", dash: "5 4" },
  triggers_referral: { color: "#2563EB" },
  staged_before: { color: "#2563EB" },
  indicates_stabilization: { color: "#059669" },
  antidote_for: { color: "#059669" },
  warns_red_flag: { color: "#EA580C" },
};

export const edgeKeyOf = (e: Pick<ClinicalGraphEdge, "source" | "relation" | "target">) =>
  `${e.source}|${e.relation}|${e.target}`;

interface Pt {
  x: number;
  y: number;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function nodeRadius(n: ClinicalGraphNode): number {
  return 5 + Math.min(11, Math.log2(1 + Math.max(0, n.mention_count)) * 1.6);
}

function layout(nodes: ClinicalGraphNode[], edges: ClinicalGraphEdge[], W: number, H: number): Map<string, Pt> {
  const types = Array.from(new Set(nodes.map((n) => n.type))).sort();
  const pos = new Map<string, Pt>();
  const cx = W / 2;
  const cy = H / 2;
  nodes.forEach((n) => {
    const ti = types.indexOf(n.type);
    const angle = (ti / Math.max(1, types.length)) * Math.PI * 2 + hash(n.id) * 0.9;
    const r = Math.min(W, H) * (0.18 + 0.22 * hash(`${n.id}#r`));
    pos.set(n.id, { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r });
  });
  const ids = nodes.map((n) => n.id);
  const links = edges.filter((e) => pos.has(e.source) && pos.has(e.target) && e.source !== e.target);
  const area = W * H;
  const k = Math.sqrt(area / Math.max(1, nodes.length)) * 0.62;
  let temp = Math.min(W, H) / 8;
  for (let tick = 0; tick < 120; tick++) {
    const disp = new Map<string, Pt>(ids.map((id) => [id, { x: 0, y: 0 }]));
    for (let i = 0; i < ids.length; i++) {
      const a = pos.get(ids[i]!)!;
      for (let j = i + 1; j < ids.length; j++) {
        const b = pos.get(ids[j]!)!;
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 0.01) {
          dx = 0.1;
          dy = 0.1;
          d2 = 0.02;
        }
        const d = Math.sqrt(d2);
        const f = (k * k) / d; // Coulomb repulsion
        const da = disp.get(ids[i]!)!;
        const db = disp.get(ids[j]!)!;
        da.x += (dx / d) * f;
        da.y += (dy / d) * f;
        db.x -= (dx / d) * f;
        db.y -= (dy / d) * f;
      }
    }
    for (const e of links) {
      const a = pos.get(e.source)!;
      const b = pos.get(e.target)!;
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const d = Math.max(0.1, Math.sqrt(dx * dx + dy * dy));
      const f = (d * d) / k; // Hooke spring
      const da = disp.get(e.source)!;
      const db = disp.get(e.target)!;
      da.x -= (dx / d) * f;
      da.y -= (dy / d) * f;
      db.x += (dx / d) * f;
      db.y += (dy / d) * f;
    }
    for (const id of ids) {
      const p = pos.get(id)!;
      const d = disp.get(id)!;
      d.x += (cx - p.x) * 0.04 * k; // center gravity
      d.y += (cy - p.y) * 0.04 * k;
      const len = Math.max(0.01, Math.sqrt(d.x * d.x + d.y * d.y));
      p.x += (d.x / len) * Math.min(len, temp);
      p.y += (d.y / len) * Math.min(len, temp);
      p.x = Math.min(W - 20, Math.max(20, p.x));
      p.y = Math.min(H - 20, Math.max(20, p.y));
    }
    temp *= 0.965;
  }
  return pos;
}

export function KnowledgeGraphCanvas({
  nodes,
  edges,
  highlightNodeIds,
  highlightEdgeKeys,
  aliasBridges,
  selectedNodeId,
  selectedEdgeKey,
  onSelectNode,
  onSelectEdge,
  onExpandNode,
  height = 520,
}: {
  nodes: ClinicalGraphNode[];
  edges: ClinicalGraphEdge[];
  highlightNodeIds?: string[];
  highlightEdgeKeys?: string[];
  aliasBridges?: Array<{ from: string; to: string }>;
  selectedNodeId?: string | null;
  selectedEdgeKey?: string | null;
  onSelectNode?: (n: ClinicalGraphNode) => void;
  onSelectEdge?: (e: ClinicalGraphEdge) => void;
  onExpandNode?: (n: ClinicalGraphNode) => void;
  height?: number;
}) {
  const W = 1000;
  const H = Math.round((height / 520) * 620);
  const layoutKey = useMemo(
    () => `${nodes.map((n) => n.id).join(",")}::${edges.length}`,
    [nodes, edges.length],
  );
  const [positions, setPositions] = useState<Map<string, Pt>>(new Map());
  const [view, setView] = useState({ k: 1, x: 0, y: 0 });
  const [hoverId, setHoverId] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<
    | { kind: "node"; id: string; moved: boolean }
    | { kind: "pan"; sx: number; sy: number; vx: number; vy: number }
    | null
  >(null);

  useEffect(() => {
    setPositions(layout(nodes, edges, W, H));
    setView({ k: 1, x: 0, y: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey, H]);

  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const highlight = useMemo(() => new Set(highlightNodeIds ?? []), [highlightNodeIds]);
  const highlightEdges = useMemo(() => new Set(highlightEdgeKeys ?? []), [highlightEdgeKeys]);
  const highlightMode = highlight.size > 0 || highlightEdges.size > 0;
  const neighbors = useMemo(() => {
    if (!hoverId) return null;
    const s = new Set<string>([hoverId]);
    for (const e of edges) {
      if (e.source === hoverId) s.add(e.target);
      if (e.target === hoverId) s.add(e.source);
    }
    return s;
  }, [hoverId, edges]);

  function toGraph(clientX: number, clientY: number): Pt {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const r = svg.getBoundingClientRect();
    const sx = ((clientX - r.left) / r.width) * W;
    const sy = ((clientY - r.top) / r.height) * H;
    return { x: (sx - view.x) / view.k, y: (sy - view.y) / view.k };
  }

  function onWheel(e: WheelEvent<SVGSVGElement>) {
    const svg = svgRef.current;
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * W;
    const sy = ((e.clientY - r.top) / r.height) * H;
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    setView((v) => {
      const k = Math.min(4, Math.max(0.35, v.k * factor));
      return { k, x: sx - ((sx - v.x) * k) / v.k, y: sy - ((sy - v.y) * k) / v.k };
    });
  }

  function onBackgroundDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (e.target !== e.currentTarget && (e.target as Element).getAttribute("data-bg") !== "1") return;
    drag.current = { kind: "pan", sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  }

  function onMove(e: ReactPointerEvent<SVGSVGElement>) {
    const d = drag.current;
    if (!d) return;
    if (d.kind === "pan") {
      const svg = svgRef.current;
      if (!svg) return;
      const r = svg.getBoundingClientRect();
      setView((v) => ({
        ...v,
        x: d.vx + ((e.clientX - d.sx) / r.width) * W,
        y: d.vy + ((e.clientY - d.sy) / r.height) * H,
      }));
    } else {
      d.moved = true;
      const p = toGraph(e.clientX, e.clientY);
      setPositions((prev) => {
        const next = new Map(prev);
        next.set(d.id, p);
        return next;
      });
    }
  }

  function onUp() {
    drag.current = null;
  }

  if (nodes.length === 0) {
    return (
      <div className="flex items-center justify-center rounded-clinical border border-dashed border-ink-200 bg-canvas-50 text-[12px] text-ink-500" style={{ height }}>
        No graph nodes match the current filters.
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-clinical border border-ink-100 bg-white" style={{ height }}>
      <div className="absolute right-2 top-2 z-10 flex gap-1">
        <button
          type="button"
          onClick={() => setView((v) => ({ ...v, k: Math.min(4, v.k * 1.2) }))}
          className="h-7 w-7 rounded-md border border-ink-200 bg-white text-[14px] font-semibold text-ink-700 hover:bg-ink-50"
          aria-label="Zoom in"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => setView((v) => ({ ...v, k: Math.max(0.35, v.k / 1.2) }))}
          className="h-7 w-7 rounded-md border border-ink-200 bg-white text-[14px] font-semibold text-ink-700 hover:bg-ink-50"
          aria-label="Zoom out"
        >
          −
        </button>
        <button
          type="button"
          onClick={() => {
            setPositions(layout(nodes, edges, W, H));
            setView({ k: 1, x: 0, y: 0 });
          }}
          className="h-7 rounded-md border border-ink-200 bg-white px-2 text-[11px] font-semibold text-ink-700 hover:bg-ink-50"
        >
          Reset Fit
        </button>
      </div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="h-full w-full touch-none select-none"
        onWheel={onWheel}
        onPointerDown={onBackgroundDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerLeave={onUp}
        role="img"
        aria-label={`Knowledge graph with ${nodes.length} nodes and ${edges.length} edges`}
      >
        <rect data-bg="1" x={0} y={0} width={W} height={H} fill="transparent" />
        <defs>
          <marker id="kg-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#94A3B8" />
          </marker>
        </defs>
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {(aliasBridges ?? []).map((b) => {
            const a = positions.get(b.from);
            const c = positions.get(b.to);
            if (!a || !c) return null;
            return (
              <line key={`alias-${b.from}-${b.to}`} x1={a.x} y1={a.y} x2={c.x} y2={c.y} stroke="#7C3AED" strokeWidth={1.6} strokeDasharray="2 4">
                <title>Same concept (lexical alias — not an evidence edge)</title>
              </line>
            );
          })}
          {edges.map((e) => {
            const a = positions.get(e.source);
            const b = positions.get(e.target);
            if (!a || !b) return null;
            const key = edgeKeyOf(e);
            const style = EDGE_STYLE[e.relation] ?? { color: "#94A3B8" };
            const inHover = neighbors ? neighbors.has(e.source) && neighbors.has(e.target) && (e.source === hoverId || e.target === hoverId) : false;
            const dim =
              (neighbors && !inHover) ||
              (highlightMode && !highlightEdges.has(key) && !(highlight.has(e.source) && highlight.has(e.target)));
            const selected = selectedEdgeKey === key;
            return (
              <g key={key} opacity={dim ? 0.12 : 1}>
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={style.color}
                  strokeWidth={selected ? 3.2 : highlightEdges.has(key) ? 2.6 : 1.3}
                  strokeDasharray={style.dash}
                  markerEnd="url(#kg-arrow)"
                />
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="transparent"
                  strokeWidth={10}
                  className="cursor-pointer"
                  onClick={() => onSelectEdge?.(e)}
                >
                  <title>{`${nodeById.get(e.source)?.label ?? e.source} —${e.relation}→ ${nodeById.get(e.target)?.label ?? e.target} (${e.evidence.length} quotes)`}</title>
                </line>
                {(inHover || selected) && (
                  <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 4} textAnchor="middle" fontSize={11} fill={style.color} className="pointer-events-none font-mono">
                    {e.relation}
                  </text>
                )}
              </g>
            );
          })}
          {nodes.map((n) => {
            const p = positions.get(n.id);
            if (!p) return null;
            const r = nodeRadius(n);
            const color = NODE_COLOR[n.type] ?? "#64748B";
            const dim = (neighbors && !neighbors.has(n.id)) || (highlightMode && !highlight.has(n.id));
            const selected = selectedNodeId === n.id;
            const showLabel = selected || hoverId === n.id || neighbors?.has(n.id) || highlight.has(n.id) || n.mention_count >= 25 || nodes.length <= 40;
            return (
              <g
                key={n.id}
                transform={`translate(${p.x} ${p.y})`}
                opacity={dim ? 0.18 : 1}
                className="cursor-pointer"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  drag.current = { kind: "node", id: n.id, moved: false };
                  svgRef.current?.setPointerCapture?.(e.pointerId);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  const d = drag.current;
                  drag.current = null;
                  if (d && d.kind === "node" && !d.moved) onSelectNode?.(n);
                }}
                onDoubleClick={() => onExpandNode?.(n)}
                onPointerEnter={() => setHoverId(n.id)}
                onPointerLeave={() => setHoverId((h) => (h === n.id ? null : h))}
              >
                <circle r={r + (selected ? 4 : 0)} fill={color} fillOpacity={0.9} stroke={selected ? "#0F172A" : "#fff"} strokeWidth={selected ? 2.5 : 1.5} />
                {highlight.has(n.id) && <circle r={r + 5} fill="none" stroke="#F59E0B" strokeWidth={2} />}
                {showLabel && (
                  <text y={-r - 4} textAnchor="middle" fontSize={11} fill="#0F172A" stroke="#fff" strokeWidth={3} paintOrder="stroke" className="pointer-events-none">
                    {n.label.length > 34 ? `${n.label.slice(0, 33)}…` : n.label}
                  </text>
                )}
                <title>{`${n.label} · ${n.type} · ${n.mention_count} mentions`}</title>
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
