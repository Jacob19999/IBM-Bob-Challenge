"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClinicalGraphEdge, ClinicalGraphNode } from "@triaggent/clinical-rag/types";
import {
  NODE_COLOR,
  edgeKeyOf,
  formatCollectionLabel,
  formatTierShort,
  getEdgeMeta,
  getGraphPalette,
  getNodeMeta,
} from "./knowledge-theme";

export { NODE_COLOR, edgeKeyOf };

interface Pt {
  x: number;
  y: number;
}

interface ViewState {
  k: number;
  x: number;
  y: number;
}

type HoverTarget =
  | { kind: "node"; id: string }
  | { kind: "edge"; key: string; edge: ClinicalGraphEdge }
  | null;

const TAU = Math.PI * 2;
const LABEL_FONT = "500 11.5px var(--font-inter), ui-sans-serif, system-ui, sans-serif";
const REL_FONT = "500 10px ui-monospace, SFMono-Regular, Menlo, monospace";

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function nodeRadius(n: ClinicalGraphNode, isFocus: boolean, isHighlight: boolean): number {
  const base = 6 + Math.min(10, Math.log2(1 + Math.max(0, n.mention_count)) * 1.45);
  if (isFocus) return Math.max(13, base + 3);
  if (isHighlight) return base + 1.5;
  return base;
}

function clipText(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function groupAngle(group: string): number {
  switch (group) {
    case "alert":
      return -Math.PI * 0.72;
    case "action":
      return -Math.PI * 0.15;
    case "rule":
      return Math.PI * 0.35;
    default:
      return Math.PI * 0.85;
  }
}

function relaxLayout(
  nodes: ClinicalGraphNode[],
  edges: ClinicalGraphEdge[],
  opts: {
    prevPositions?: Map<string, Pt>;
    incremental: boolean;
    focusNodeId?: string | null;
    highlightSet?: Set<string>;
  },
): Map<string, Pt> {
  const pos = new Map<string, Pt>();
  const adj = new Map<string, string[]>();
  for (const n of nodes) adj.set(n.id, []);
  const links = edges.filter((e) => e.source !== e.target && adj.has(e.source) && adj.has(e.target));
  for (const e of links) {
    adj.get(e.source)!.push(e.target);
    adj.get(e.target)!.push(e.source);
  }

  const spread = Math.max(260, Math.sqrt(Math.max(1, nodes.length)) * 68);

  if (opts.incremental && opts.prevPositions && opts.prevPositions.size > 0) {
    for (const n of nodes) {
      const existing = opts.prevPositions.get(n.id);
      if (existing) {
        pos.set(n.id, { x: existing.x, y: existing.y });
      }
    }
    for (const n of nodes) {
      if (pos.has(n.id)) continue;
      const placedNeighbors = (adj.get(n.id) ?? []).map((id) => pos.get(id)).filter((p): p is Pt => Boolean(p));
      const ang = hashStr(n.id) * TAU;
      if (placedNeighbors.length > 0) {
        const ax = placedNeighbors.reduce((s, p) => s + p.x, 0) / placedNeighbors.length;
        const ay = placedNeighbors.reduce((s, p) => s + p.y, 0) / placedNeighbors.length;
        const dist = 85 + hashStr(`${n.id}#d`) * 55;
        pos.set(n.id, { x: ax + Math.cos(ang) * dist, y: ay + Math.sin(ang) * dist });
      } else {
        const r = spread * (0.45 + 0.35 * hashStr(`${n.id}#r`));
        pos.set(n.id, { x: Math.cos(ang) * r, y: Math.sin(ang) * r });
      }
    }
  } else {
    for (const n of nodes) {
      if (opts.focusNodeId && n.id === opts.focusNodeId) {
        pos.set(n.id, { x: 0, y: 0 });
        continue;
      }
      const meta = getNodeMeta(n.type);
      const isHl = opts.highlightSet?.has(n.id) ?? false;
      const baseAngle = groupAngle(meta.group);
      const jitter = (hashStr(n.id) - 0.5) * 1.15;
      const r = isHl
        ? spread * (0.18 + 0.24 * hashStr(`${n.id}#r`))
        : spread * (0.38 + 0.52 * hashStr(`${n.id}#r`));
      pos.set(n.id, {
        x: Math.cos(baseAngle + jitter) * r,
        y: Math.sin(baseAngle + jitter) * r,
      });
    }
  }

  const ids = nodes.map((n) => n.id);
  const k = Math.max(64, Math.sqrt((spread * spread * 3.4) / Math.max(1, nodes.length)) * 0.78);
  const ticks = opts.incremental ? 85 : 160;
  let temp = opts.incremental ? spread * 0.14 : spread * 0.34;

  for (let tick = 0; tick < ticks; tick++) {
    const disp = new Map<string, Pt>(ids.map((id) => [id, { x: 0, y: 0 }]));

    for (let i = 0; i < ids.length; i++) {
      const idA = ids[i]!;
      const a = pos.get(idA)!;
      for (let j = i + 1; j < ids.length; j++) {
        const idB = ids[j]!;
        const b = pos.get(idB)!;
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 0.04) {
          dx = 0.2;
          dy = 0.17;
          d2 = 0.0689;
        }
        const d = Math.sqrt(d2);
        const f = (k * k) / d;
        const ux = (dx / d) * f;
        const uy = (dy / d) * f;
        const da = disp.get(idA)!;
        const db = disp.get(idB)!;
        da.x += ux;
        da.y += uy;
        db.x -= ux;
        db.y -= uy;
      }
    }

    for (const e of links) {
      const a = pos.get(e.source)!;
      const b = pos.get(e.target)!;
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const d = Math.max(0.1, Math.sqrt(dx * dx + dy * dy));
      const ideal = e.source === opts.focusNodeId || e.target === opts.focusNodeId ? k * 0.9 : k * 1.15;
      const f = ((d - ideal) * 0.55) + (d * d) / (k * 3.2);
      const ux = (dx / d) * f;
      const uy = (dy / d) * f;
      const da = disp.get(e.source)!;
      const db = disp.get(e.target)!;
      da.x -= ux;
      da.y -= uy;
      db.x += ux;
      db.y += uy;
    }

    for (const id of ids) {
      if (opts.focusNodeId && id === opts.focusNodeId) {
        pos.set(id, { x: 0, y: 0 });
        continue;
      }
      const p = pos.get(id)!;
      const d = disp.get(id)!;
      const gravity = opts.highlightSet?.has(id) ? 0.09 : 0.045;
      d.x += -p.x * gravity;
      d.y += -p.y * gravity;
      const len = Math.max(0.01, Math.sqrt(d.x * d.x + d.y * d.y));
      const step = Math.min(len, temp);
      p.x += (d.x / len) * step;
      p.y += (d.y / len) * step;
    }

    temp *= 0.965;
  }

  return pos;
}

function pairCurveOffset(edges: ClinicalGraphEdge[]): Map<string, number> {
  const groups = new Map<string, ClinicalGraphEdge[]>();
  for (const e of edges) {
    if (e.source === e.target) continue;
    const pairKey = e.source < e.target ? `${e.source}||${e.target}` : `${e.target}||${e.source}`;
    const list = groups.get(pairKey) ?? [];
    list.push(e);
    groups.set(pairKey, list);
  }
  const offsets = new Map<string, number>();
  for (const list of groups.values()) {
    if (list.length === 1) {
      offsets.set(edgeKeyOf(list[0]!), 0);
      continue;
    }
    const mid = (list.length - 1) / 2;
    list.forEach((e, idx) => {
      const sign = e.source < e.target ? 1 : -1;
      offsets.set(edgeKeyOf(e), (idx - mid) * 26 * sign);
    });
  }
  return offsets;
}

function quadPoint(a: Pt, c: Pt, b: Pt, t: number): Pt {
  const mt = 1 - t;
  return {
    x: mt * mt * a.x + 2 * mt * t * c.x + t * t * b.x,
    y: mt * mt * a.y + 2 * mt * t * c.y + t * t * b.y,
  };
}

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const wx = p.x - a.x;
  const wy = p.y - a.y;
  const len2 = vx * vx + vy * vy;
  if (len2 < 0.001) return Math.hypot(wx, wy);
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / len2));
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

export function KnowledgeGraphCanvas({
  nodes,
  edges,
  focusNodeId,
  highlightNodeIds,
  highlightEdgeKeys,
  aliasBridges,
  selectedNodeId,
  selectedEdgeKey,
  showAllLabels = false,
  leftInset = 0,
  rightInset = 0,
  theme = "dark",
  hudSummary,
  onSelectNode,
  onSelectEdge,
  onExpandNode,
  onClearSelection,
}: {
  nodes: ClinicalGraphNode[];
  edges: ClinicalGraphEdge[];
  focusNodeId?: string | null;
  highlightNodeIds?: string[];
  highlightEdgeKeys?: string[];
  aliasBridges?: Array<{ from: string; to: string }>;
  selectedNodeId?: string | null;
  selectedEdgeKey?: string | null;
  showAllLabels?: boolean;
  leftInset?: number;
  rightInset?: number;
  theme?: "light" | "dark";
  hudSummary?: string;
  onSelectNode?: (n: ClinicalGraphNode) => void;
  onSelectEdge?: (e: ClinicalGraphEdge) => void;
  onExpandNode?: (n: ClinicalGraphNode) => void;
  onClearSelection?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sizeRef = useRef<{ w: number; h: number; dpr: number }>({ w: 960, h: 640, dpr: 1 });
  const positionsRef = useRef<Map<string, Pt>>(new Map());
  const prevNodeIdsRef = useRef<Set<string>>(new Set());
  const prevFocusRef = useRef<string | null | undefined>(undefined);
  const viewRef = useRef<ViewState>({ k: 1, x: 480, y: 320 });
  const hoverRef = useRef<HoverTarget>(null);
  const rafRef = useRef<number>(0);

  const dragRef = useRef<
    | { kind: "node"; id: string; startX: number; startY: number; moved: boolean }
    | { kind: "pan"; startX: number; startY: number; vx: number; vy: number; moved: boolean }
    | null
  >(null);

  const [tooltip, setTooltip] = useState<{
    target: NonNullable<HoverTarget>;
    x: number;
    y: number;
  } | null>(null);

  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const highlightSet = useMemo(() => new Set(highlightNodeIds ?? []), [highlightNodeIds]);
  const highlightEdgeSet = useMemo(() => new Set(highlightEdgeKeys ?? []), [highlightEdgeKeys]);
  const curveOffsets = useMemo(() => pairCurveOffset(edges), [edges]);

  const incidentByNode = useMemo(() => {
    const m = new Map<string, ClinicalGraphEdge[]>();
    for (const e of edges) {
      if (!m.has(e.source)) m.set(e.source, []);
      if (!m.has(e.target)) m.set(e.target, []);
      m.get(e.source)!.push(e);
      if (e.target !== e.source) m.get(e.target)!.push(e);
    }
    return m;
  }, [edges]);

  const openArea = useCallback(() => {
    const { w, h } = sizeRef.current;
    const x0 = Math.min(w - 60, leftInset + 24);
    const x1 = Math.max(x0 + 80, w - rightInset - 24);
    const y0 = 56;
    const y1 = Math.max(y0 + 80, h - 54);
    return { x0, x1, y0, y1 };
  }, [leftInset, rightInset]);

  const fitToView = useCallback(
    (targetIds?: string[]) => {
      const pos = positionsRef.current;
      const list = (targetIds && targetIds.length > 0 ? targetIds : nodes.map((n) => n.id))
        .map((id) => pos.get(id))
        .filter((p): p is Pt => Boolean(p));
      const area = openArea();
      const aw = Math.max(120, area.x1 - area.x0);
      const ah = Math.max(120, area.y1 - area.y0);
      const cxScreen = (area.x0 + area.x1) / 2;
      const cyScreen = (area.y0 + area.y1) / 2;

      if (list.length === 0) {
        viewRef.current = { k: 1, x: cxScreen, y: cyScreen };
        return;
      }

      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of list) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const spanW = Math.max(140, maxX - minX + 110);
      const spanH = Math.max(140, maxY - minY + 110);
      const k = Math.min(2.2, Math.max(0.32, Math.min(aw / spanW, ah / spanH) * 0.92));
      const gcx = (minX + maxX) / 2;
      const gcy = (minY + maxY) / 2;
      viewRef.current = {
        k,
        x: cxScreen - gcx * k,
        y: cyScreen - gcy * k,
      };
    },
    [nodes, openArea],
  );

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const pal = getGraphPalette(theme);
    const { w, h, dpr } = sizeRef.current;
    const compactLabels = w < 640 && !showAllLabels;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle blueprint dot grid
    const v = viewRef.current;
    const step = 48 * v.k;
    if (step >= 18) {
      const ox = ((v.x % step) + step) % step;
      const oy = ((v.y % step) + step) % step;
      ctx.fillStyle = pal.dot;
      for (let gx = ox; gx < w; gx += step) {
        for (let gy = oy; gy < h; gy += step) {
          ctx.fillRect(gx, gy, 1.2, 1.2);
        }
      }
    }

    if (nodes.length === 0) return;

    const pos = positionsRef.current;
    const toScreen = (p: Pt): Pt => ({ x: v.x + p.x * v.k, y: v.y + p.y * v.k });

    const hov = hoverRef.current;
    const activeNodeId = hov?.kind === "node" ? hov.id : selectedNodeId ?? null;
    const activeNeighbors = new Set<string>();
    if (activeNodeId) {
      activeNeighbors.add(activeNodeId);
      for (const e of incidentByNode.get(activeNodeId) ?? []) {
        activeNeighbors.add(e.source);
        activeNeighbors.add(e.target);
      }
    }
    const activeEdgeKey = hov?.kind === "edge" ? hov.key : selectedEdgeKey ?? null;
    const activeEdgeEndpoints = new Set<string>();
    if (activeEdgeKey) {
      const ed = edges.find((e) => edgeKeyOf(e) === activeEdgeKey);
      if (ed) {
        activeEdgeEndpoints.add(ed.source);
        activeEdgeEndpoints.add(ed.target);
      }
    }

    const highlightMode = highlightSet.size > 0 || highlightEdgeSet.size > 0;

    // 1. Alias bridges (concept-family dashed violet links)
    if (aliasBridges && aliasBridges.length > 0) {
      ctx.save();
      ctx.setLineDash([3, 5]);
      ctx.strokeStyle = "#a78bfa";
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.8;
      for (const b of aliasBridges) {
        const pa = pos.get(b.from);
        const pb = pos.get(b.to);
        if (!pa || !pb) continue;
        const sa = toScreen(pa);
        const sb = toScreen(pb);
        ctx.beginPath();
        ctx.moveTo(sa.x, sa.y);
        ctx.lineTo(sb.x, sb.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Edges with directional arrows & semantic styles
    const edgeMidLabels: Array<{ x: number; y: number; text: string; color: string }> = [];

    for (const e of edges) {
      const pa = pos.get(e.source);
      const pb = pos.get(e.target);
      if (!pa || !pb) continue;
      const sa = toScreen(pa);
      const sb = toScreen(pb);
      const key = edgeKeyOf(e);
      const em = getEdgeMeta(e.relation);

      const isIncidentToActive = activeNodeId ? e.source === activeNodeId || e.target === activeNodeId : false;
      const isSelectedEdge = activeEdgeKey === key;
      const isHighlightedEdge = highlightEdgeSet.has(key) || (highlightSet.has(e.source) && highlightSet.has(e.target));

      let alpha = 0.52;
      if (hov?.kind === "node") {
        alpha = isIncidentToActive ? 0.96 : 0.08;
      } else if (hov?.kind === "edge") {
        alpha = isSelectedEdge ? 1 : 0.1;
      } else if (selectedEdgeKey) {
        alpha = isSelectedEdge ? 1 : 0.16;
      } else if (selectedNodeId) {
        alpha = isIncidentToActive ? 0.94 : highlightMode && isHighlightedEdge ? 0.45 : 0.14;
      } else if (highlightMode) {
        alpha = isHighlightedEdge ? 0.92 : 0.14;
      }

      const targetNode = nodeById.get(e.target);
      const targetR = targetNode
        ? nodeRadius(targetNode, targetNode.id === focusNodeId, highlightSet.has(targetNode.id)) * Math.min(1.25, Math.max(0.78, Math.sqrt(v.k)))
        : 8;

      const dx = sb.x - sa.x;
      const dy = sb.y - sa.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const offset = (curveOffsets.get(key) ?? 0) * Math.min(1.3, Math.max(0.65, v.k));
      const nx = -dy / len;
      const ny = dx / len;
      const ctrl = {
        x: (sa.x + sb.x) / 2 + nx * offset,
        y: (sa.y + sb.y) / 2 + ny * offset,
      };

      ctx.save();
      const focusConnection = focusNodeId === e.source || focusNodeId === e.target;
      ctx.globalAlpha = compactLabels && !isSelectedEdge && !isHighlightedEdge
        ? Math.max(alpha * 0.65, focusConnection && !activeNodeId && !activeEdgeKey ? 0.2 : 0.1)
        : alpha;
      ctx.strokeStyle = em.color;
      const baseW = 1 + Math.min(2.2, Math.log2(1 + Math.max(0, e.support_count)) * 0.65);
      ctx.lineWidth = isSelectedEdge ? baseW + 1.8 : isIncidentToActive || isHighlightedEdge ? baseW + 0.6 : baseW;
      ctx.setLineDash(em.dash ?? []);
      ctx.beginPath();
      ctx.moveTo(sa.x, sa.y);
      if (Math.abs(offset) > 0.5) {
        ctx.quadraticCurveTo(ctrl.x, ctrl.y, sb.x, sb.y);
      } else {
        ctx.lineTo(sb.x, sb.y);
      }
      ctx.stroke();

      // Arrowhead near target perimeter
      if (len > targetR + 10) {
        const endRef = Math.abs(offset) > 0.5 ? ctrl : sa;
        const adx = sb.x - endRef.x;
        const ady = sb.y - endRef.y;
        const alen = Math.max(1, Math.hypot(adx, ady));
        const ux = adx / alen;
        const uy = ady / alen;
        const tipX = sb.x - ux * (targetR + 4);
        const tipY = sb.y - uy * (targetR + 4);
        const arrowLen = isSelectedEdge || isIncidentToActive ? 8 : 6.5;
        const arrowW = 3.4;
        ctx.setLineDash([]);
        ctx.fillStyle = em.color;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX - ux * arrowLen + uy * arrowW, tipY - uy * arrowLen - ux * arrowW);
        ctx.lineTo(tipX - ux * arrowLen - uy * arrowW, tipY - uy * arrowLen + ux * arrowW);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      if (isSelectedEdge || (!compactLabels && isIncidentToActive && (hov?.kind === "node" || (selectedNodeId && edgeMidLabels.length < 10)))) {
        const mid = Math.abs(offset) > 0.5 ? quadPoint(sa, ctrl, sb, 0.5) : { x: (sa.x + sb.x) / 2, y: (sa.y + sb.y) / 2 };
        edgeMidLabels.push({ x: mid.x, y: mid.y, text: e.relation, color: em.color });
      }
    }

    // 3. Nodes (radial glows + semantic shapes)
    const scaleR = Math.min(1.3, Math.max(0.72, Math.sqrt(v.k)));
    const labelCandidates: Array<{
      x: number;
      y: number;
      r: number;
      text: string;
      priority: number;
      bright: boolean;
    }> = [];

    for (const n of nodes) {
      const p = pos.get(n.id);
      if (!p) continue;
      const s = toScreen(p);
      if (s.x < -60 || s.y < -60 || s.x > w + 60 || s.y > h + 60) continue;

      const isFocus = n.id === focusNodeId;
      const isHighlight = highlightSet.has(n.id);
      const isSelected = n.id === selectedNodeId;
      const isHovered = hov?.kind === "node" && hov.id === n.id;
      const meta = getNodeMeta(n.type);
      const r = nodeRadius(n, isFocus, isHighlight) * scaleR;

      let dim = false;
      if (hov?.kind === "node") {
        dim = !activeNeighbors.has(n.id);
      } else if (hov?.kind === "edge") {
        dim = !activeEdgeEndpoints.has(n.id);
      } else if (selectedEdgeKey) {
        dim = !activeEdgeEndpoints.has(n.id);
      } else if (selectedNodeId) {
        dim = !activeNeighbors.has(n.id) && !(highlightMode && isHighlight);
      } else if (highlightMode) {
        dim = !isHighlight;
      }

      ctx.save();
      ctx.globalAlpha = dim ? (compactLabels && !activeNodeId && !activeEdgeKey ? 0.38 : 0.16) : 1;

      // Ambient glow for Focus node or Query-matched nodes
      if ((isFocus || isHighlight || isSelected) && !dim) {
        const glowRad = r * (isFocus ? 3.3 : 2.6);
        const grad = ctx.createRadialGradient(s.x, s.y, r * 0.3, s.x, s.y, glowRad);
        if (isFocus) {
          grad.addColorStop(0, pal.glowFocus);
          grad.addColorStop(1, "rgba(0, 0, 0, 0)");
        } else {
          grad.addColorStop(0, pal.glowHighlight);
          grad.addColorStop(1, "rgba(0, 0, 0, 0)");
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(s.x, s.y, glowRad, 0, TAU);
        ctx.fill();
      }

      // Draw shape
      ctx.beginPath();
      if (meta.shape === "diamond") {
        const d = r * 1.18;
        ctx.moveTo(s.x, s.y - d);
        ctx.lineTo(s.x + d, s.y);
        ctx.lineTo(s.x, s.y + d);
        ctx.lineTo(s.x - d, s.y);
        ctx.closePath();
      } else if (meta.shape === "square") {
        const side = r * 1.75;
        const half = side / 2;
        if (ctx.roundRect) {
          ctx.roundRect(s.x - half, s.y - half, side, side, Math.min(4.5, r * 0.4));
        } else {
          ctx.rect(s.x - half, s.y - half, side, side);
        }
      } else {
        ctx.arc(s.x, s.y, r, 0, TAU);
      }
      ctx.fillStyle = meta.color;
      ctx.fill();
      ctx.lineWidth = isSelected ? 2.4 : 1.8;
      ctx.strokeStyle = isSelected ? pal.ink : pal.bg;
      ctx.stroke();

      // Highlight ring
      if (isHighlight && !isSelected) {
        ctx.beginPath();
        ctx.arc(s.x, s.y, r + 4.5, 0, TAU);
        ctx.strokeStyle = pal.lit;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // Selection / hover outer ring
      if (isSelected || isHovered) {
        ctx.beginPath();
        ctx.arc(s.x, s.y, r + (isSelected ? 5.5 : 3.5), 0, TAU);
        ctx.strokeStyle = isSelected ? pal.ink : pal.ink2;
        ctx.lineWidth = isSelected ? 1.8 : 1.2;
        ctx.stroke();
      }
      ctx.restore();

      const shouldCandidate =
        showAllLabels ||
        isFocus ||
        isSelected ||
        isHovered ||
        isHighlight ||
        (activeNodeId && activeNeighbors.has(n.id)) ||
        activeEdgeEndpoints.has(n.id) ||
        n.mention_count >= 16 ||
        nodes.length <= 45 ||
        v.k >= 1.35;

      if (shouldCandidate && !dim) {
        const priority =
          (isHovered ? 1000 : 0) +
          (isSelected ? 900 : 0) +
          (isFocus ? 800 : 0) +
          (isHighlight ? 500 : 0) +
          (activeNodeId && activeNeighbors.has(n.id) ? 300 : 0) +
          Math.min(100, n.mention_count);
        labelCandidates.push({
          x: s.x,
          y: s.y,
          r,
          text: clipText(n.label, isSelected || isHovered || isFocus ? 42 : 28),
          priority,
          bright: Boolean(isFocus || isSelected || isHovered || isHighlight),
        });
      }
    }

    // 4. Edge relation pills (drawn before node labels so nodes stay readable)
    if (edgeMidLabels.length > 0) {
      ctx.save();
      ctx.font = REL_FONT;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const ml of edgeMidLabels) {
        const tw = ctx.measureText(ml.text).width + 10;
        const th = 16;
        ctx.fillStyle = pal.pillBg;
        ctx.strokeStyle = pal.line;
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(ml.x - tw / 2, ml.y - th / 2, tw, th, 4);
        else ctx.rect(ml.x - tw / 2, ml.y - th / 2, tw, th);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ml.color;
        ctx.fillText(ml.text, ml.x, ml.y + 0.5);
      }
      ctx.restore();
    }

    // 5. Decluttered node labels with background halo
    labelCandidates.sort((a, b) => b.priority - a.priority);
    const placedBoxes: Array<[number, number, number, number]> = [];
    ctx.save();
    ctx.font = LABEL_FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";

    for (const c of labelCandidates) {
      if (compactLabels && placedBoxes.length >= 7) break;
      const ly = c.y + c.r + 11;
      const tw = ctx.measureText(c.text).width + 10;
      const th = 15;
      const box: [number, number, number, number] = [c.x - tw / 2, ly - th / 2, c.x + tw / 2, ly + th / 2];
      if (compactLabels && (box[0] < 4 || box[1] < 4 || box[2] > w - 4 || box[3] > h - 4)) continue;
      if (!showAllLabels && (compactLabels || c.priority < 800)) {
        const collides = placedBoxes.some(
          (b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]),
        );
        if (collides) continue;
      }
      placedBoxes.push(box);
      ctx.lineWidth = 4;
      ctx.strokeStyle = pal.bg;
      ctx.strokeText(c.text, c.x, ly);
      ctx.fillStyle = c.bright ? pal.ink : pal.ink2;
      ctx.fillText(c.text, c.x, ly);
    }
    ctx.restore();
  }, [
    aliasBridges,
    curveOffsets,
    edges,
    focusNodeId,
    highlightEdgeSet,
    highlightSet,
    incidentByNode,
    nodeById,
    nodes,
    selectedEdgeKey,
    selectedNodeId,
    showAllLabels,
    theme,
  ]);

  const scheduleDraw = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      draw();
    });
  }, [draw]);

  // ResizeObserver for crisp HiDPI rendering
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(240, Math.round(rect.width));
      const h = Math.max(240, Math.round(rect.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      sizeRef.current = { w, h, dpr };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      scheduleDraw();
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);
    return () => {
      ro.disconnect();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [scheduleDraw]);

  // Layout update when nodes/edges/focusNodeId change
  useEffect(() => {
    const prevIds = prevNodeIdsRef.current;
    const nextIds = new Set(nodes.map((n) => n.id));
    let overlap = 0;
    for (const id of nextIds) if (prevIds.has(id)) overlap++;
    const sameFocus = prevFocusRef.current === focusNodeId;
    const incremental =
      sameFocus &&
      prevIds.size > 0 &&
      overlap >= Math.min(prevIds.size, nextIds.size) * 0.5 &&
      positionsRef.current.size > 0;

    positionsRef.current = relaxLayout(nodes, edges, {
      prevPositions: positionsRef.current,
      incremental,
      focusNodeId,
      highlightSet,
    });
    prevNodeIdsRef.current = nextIds;
    prevFocusRef.current = focusNodeId;

    if (!incremental) {
      fitToView();
    }
    scheduleDraw();
  }, [nodes, edges, focusNodeId, highlightSet, fitToView, scheduleDraw]);

  // Redraw when visual-only props change
  useEffect(() => {
    scheduleDraw();
  }, [
    selectedNodeId,
    selectedEdgeKey,
    highlightEdgeKeys,
    aliasBridges,
    showAllLabels,
    leftInset,
    rightInset,
    theme,
    scheduleDraw,
  ]);

  // Ensure externally selected node is visible in openArea
  useEffect(() => {
    if (!selectedNodeId) return;
    const p = positionsRef.current.get(selectedNodeId);
    if (!p) return;
    const v = viewRef.current;
    const sx = v.x + p.x * v.k;
    const sy = v.y + p.y * v.k;
    const area = openArea();
    const pad = 42;
    if (sx < area.x0 + pad || sx > area.x1 - pad || sy < area.y0 + pad || sy > area.y1 - pad) {
      const cx = (area.x0 + area.x1) / 2;
      const cy = (area.y0 + area.y1) / 2;
      viewRef.current = { ...v, x: cx - p.x * v.k, y: cy - p.y * v.k };
      scheduleDraw();
    }
  }, [selectedNodeId, openArea, scheduleDraw]);

  const hitTest = useCallback(
    (sx: number, sy: number): HoverTarget => {
      const v = viewRef.current;
      const pos = positionsRef.current;
      const scaleR = Math.min(1.3, Math.max(0.72, Math.sqrt(v.k)));

      // Check nodes top-down (reverse render order)
      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i]!;
        const p = pos.get(n.id);
        if (!p) continue;
        const nx = v.x + p.x * v.k;
        const ny = v.y + p.y * v.k;
        const r = nodeRadius(n, n.id === focusNodeId, highlightSet.has(n.id)) * scaleR + 5;
        if (Math.hypot(sx - nx, sy - ny) <= r) {
          return { kind: "node", id: n.id };
        }
      }

      // Check edges
      const pt = { x: sx, y: sy };
      const kScale = Math.min(1.3, Math.max(0.65, v.k));
      for (const e of edges) {
        const pa = pos.get(e.source);
        const pb = pos.get(e.target);
        if (!pa || !pb) continue;
        const sa = { x: v.x + pa.x * v.k, y: v.y + pa.y * v.k };
        const sb = { x: v.x + pb.x * v.k, y: v.y + pb.y * v.k };
        const key = edgeKeyOf(e);
        const offset = (curveOffsets.get(key) ?? 0) * kScale;
        if (Math.abs(offset) <= 0.5) {
          if (distToSegment(pt, sa, sb) <= 7) {
            return { kind: "edge", key, edge: e };
          }
        } else {
          const dx = sb.x - sa.x;
          const dy = sb.y - sa.y;
          const len = Math.max(1, Math.hypot(dx, dy));
          const ctrl = { x: (sa.x + sb.x) / 2 + (-dy / len) * offset, y: (sa.y + sb.y) / 2 + (dx / len) * offset };
          const mid = quadPoint(sa, ctrl, sb, 0.5);
          if (distToSegment(pt, sa, mid) <= 7 || distToSegment(pt, mid, sb) <= 7) {
            return { kind: "edge", key, edge: e };
          }
        }
      }
      return null;
    },
    [curveOffsets, edges, focusNodeId, highlightSet, nodes],
  );

  // Non-passive wheel listener for smooth cursor-anchored zoom
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
      const v = viewRef.current;
      const nextK = Math.min(4.5, Math.max(0.28, v.k * factor));
      viewRef.current = {
        k: nextK,
        x: sx - ((sx - v.x) * nextK) / v.k,
        y: sy - ((sy - v.y) * nextK) / v.k,
      };
      scheduleDraw();
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [scheduleDraw]);

  function zoomBy(factor: number) {
    const area = openArea();
    const cx = (area.x0 + area.x1) / 2;
    const cy = (area.y0 + area.y1) / 2;
    const v = viewRef.current;
    const nextK = Math.min(4.5, Math.max(0.28, v.k * factor));
    viewRef.current = {
      k: nextK,
      x: cx - ((cx - v.x) * nextK) / v.k,
      y: cy - ((cy - v.y) * nextK) / v.k,
    };
    scheduleDraw();
  }

  function relayout() {
    positionsRef.current = relaxLayout(nodes, edges, {
      incremental: false,
      focusNodeId,
      highlightSet,
    });
    fitToView();
    scheduleDraw();
  }

  function localCoords(clientX: number, clientY: number): [number, number] {
    const canvas = canvasRef.current;
    if (!canvas) return [0, 0];
    const r = canvas.getBoundingClientRect();
    return [clientX - r.left, clientY - r.top];
  }

  function sameHover(a: HoverTarget, b: HoverTarget): boolean {
    if (!a && !b) return true;
    if (!a || !b || a.kind !== b.kind) return false;
    return a.kind === "node" ? a.id === (b as { id: string }).id : a.key === (b as { key: string }).key;
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const [sx, sy] = localCoords(e.clientX, e.clientY);
    const hit = hitTest(sx, sy);
    if (hit?.kind === "node") {
      dragRef.current = { kind: "node", id: hit.id, startX: sx, startY: sy, moved: false };
    } else {
      const v = viewRef.current;
      dragRef.current = { kind: "pan", startX: sx, startY: sy, vx: v.x, vy: v.y, moved: false };
    }
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const [sx, sy] = localCoords(e.clientX, e.clientY);
    const d = dragRef.current;
    if (d) {
      if (Math.hypot(sx - d.startX, sy - d.startY) > 4) d.moved = true;
      if (d.kind === "pan") {
        viewRef.current = {
          ...viewRef.current,
          x: d.vx + (sx - d.startX),
          y: d.vy + (sy - d.startY),
        };
        scheduleDraw();
      } else {
        const v = viewRef.current;
        positionsRef.current.set(d.id, {
          x: (sx - v.x) / v.k,
          y: (sy - v.y) / v.k,
        });
        setTooltip(null);
        scheduleDraw();
      }
      return;
    }

    const hit = hitTest(sx, sy);
    if (!sameHover(hoverRef.current, hit)) {
      hoverRef.current = hit;
      scheduleDraw();
    }
    if (hit && e.pointerType !== "touch") {
      setTooltip({ target: hit, x: sx, y: sy });
    } else {
      setTooltip(null);
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    const [sx, sy] = localCoords(e.clientX, e.clientY);
    if (!d.moved) {
      const hit = hitTest(sx, sy);
      if (hit?.kind === "node") {
        const n = nodeById.get(hit.id);
        if (n) onSelectNode?.(n);
      } else if (hit?.kind === "edge") {
        onSelectEdge?.(hit.edge);
      } else {
        onClearSelection?.();
      }
    }
  }

  function handleDoubleClick(e: React.MouseEvent<HTMLCanvasElement>) {
    const [sx, sy] = localCoords(e.clientX, e.clientY);
    const hit = hitTest(sx, sy);
    if (hit?.kind === "node") {
      const n = nodeById.get(hit.id);
      if (n) onExpandNode?.(n);
    }
  }

  const hoveredNode = tooltip?.target.kind === "node" ? nodeById.get(tooltip.target.id) : null;
  const hoveredEdge = tooltip?.target.kind === "edge" ? tooltip.target.edge : null;

  const hoverNodeDetails = useMemo(() => {
    if (!hoveredNode) return null;
    const meta = getNodeMeta(hoveredNode.type);
    const incident = incidentByNode.get(hoveredNode.id) ?? [];
    let outCount = 0;
    let inCount = 0;
    for (const ed of incident) {
      if (ed.source === hoveredNode.id) outCount += 1;
      if (ed.target === hoveredNode.id) inCount += 1;
    }
    const sortedEdges = [...incident].sort((a, b) => {
      const pa = getEdgeMeta(a.relation).priority;
      const pb = getEdgeMeta(b.relation).priority;
      if (pa !== pb) return pa - pb;
      return (b.support_count ?? 0) - (a.support_count ?? 0);
    });
    const topEdges = sortedEdges.slice(0, 4);
    const featuredEdge = sortedEdges.find((ed) => Boolean(ed.evidence?.[0]?.quote));
    const featuredEvidence = featuredEdge?.evidence?.[0] ?? null;
    const collections = Array.isArray(hoveredNode.collections) ? hoveredNode.collections : [];
    const passagesCount = Array.isArray(hoveredNode.sample_passages) ? hoveredNode.sample_passages.length : 0;

    return {
      meta,
      totalLinks: incident.length,
      outCount,
      inCount,
      topEdges,
      moreLinksCount: Math.max(0, incident.length - topEdges.length),
      featuredEvidence,
      collections,
      passagesCount,
      isFocus: hoveredNode.id === focusNodeId,
      isMatch: highlightSet.has(hoveredNode.id),
    };
  }, [focusNodeId, highlightSet, hoveredNode, incidentByNode]);

  const tooltipPos = useMemo(() => {
    if (!tooltip) return null;
    const cardW = 356;
    const cardH = hoveredNode ? 330 : 220;
    const availRight = sizeRef.current.w - rightInset - 8;
    const left =
      tooltip.x + 18 + cardW > availRight
        ? Math.max(12, tooltip.x - cardW - 18)
        : Math.max(12, tooltip.x + 18);
    const top =
      tooltip.y + 18 + cardH > sizeRef.current.h - 12
        ? Math.max(12, Math.min(sizeRef.current.h - cardH - 12, tooltip.y - cardH + 20))
        : Math.max(12, tooltip.y + 18);
    return { left, top };
  }, [hoveredNode, rightInset, tooltip]);

  return (
    <div ref={containerRef} className="relative h-full w-full select-none overflow-hidden bg-canvas dark:bg-[#0b0f14]">
      {nodes.length === 0 ? (
        <div className="flex h-full w-full items-center justify-center p-6 text-center text-[13px] text-ink-500 dark:text-[#838d97]">
          No graph concepts match the active scope filters. Clear filters or ask the Clinical Agent to load an evidence subgraph.
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          className={`block h-full w-full touch-none ${tooltip ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            dragRef.current = null;
            hoverRef.current = null;
            setTooltip(null);
            scheduleDraw();
          }}
          onDoubleClick={handleDoubleClick}
          role="img"
          aria-label={`Interactive clinical knowledge graph with ${nodes.length} concepts and ${edges.length} verified edges`}
        />
      )}

      {/* Rich Floating Hover Tooltip */}
      {tooltip && tooltipPos && (hoveredNode || hoveredEdge) && (
        <div
          className="pointer-events-none absolute z-30 w-[356px] max-w-[calc(100%-24px)] space-y-2.5 rounded-2xl border border-ink-200 bg-white/95 p-3.5 text-[12px] text-ink-900 shadow-card-hover backdrop-blur-md dark:border-[#2a3444] dark:bg-[#131820]/95 dark:text-[#e9ecf0]"
          style={{
            left: tooltipPos.left,
            top: tooltipPos.top,
          }}
        >
          {hoveredNode && hoverNodeDetails && (
            <>
              {/* Header: Shape indicator + Type + Tier + Badges */}
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-ink-500 dark:text-[#b4bcc5]">
                  {hoverNodeDetails.meta.shape === "diamond" ? (
                    <span
                      className="inline-block h-2.5 w-2.5 rotate-45"
                      style={{ background: hoverNodeDetails.meta.color }}
                    />
                  ) : hoverNodeDetails.meta.shape === "square" ? (
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-[3px]"
                      style={{ background: hoverNodeDetails.meta.color }}
                    />
                  ) : (
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-full"
                      style={{ background: hoverNodeDetails.meta.color }}
                    />
                  )}
                  <span className="font-semibold text-ink-700 dark:text-[#cbd5e1]">{hoverNodeDetails.meta.label}</span>
                  <span>·</span>
                  <span>{formatTierShort(hoveredNode.best_authority_tier)}</span>
                </div>
                <div className="flex items-center gap-1">
                  {hoverNodeDetails.isFocus && (
                    <span className="rounded-md border border-nav-200 bg-nav-50 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-nav-700 dark:border-[#3987e5]/50 dark:bg-[#3987e5]/15 dark:text-[#8bbded]">
                      Focus Hub
                    </span>
                  )}
                  {hoverNodeDetails.isMatch && (
                    <span className="rounded-md border border-emergency-200 bg-emergency-50 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-emergency-700 dark:border-[#ffe9b8]/50 dark:bg-[#ffe9b8]/15 dark:text-[#ffe9b8]">
                      Query Match
                    </span>
                  )}
                </div>
              </div>

              {/* Concept Label */}
              <div className="line-clamp-2 font-display text-[14px] font-semibold leading-snug text-ink-900 dark:text-[#eef2f6]">
                {hoveredNode.label}
              </div>

              {/* 3-stat Metrics Strip */}
              <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-ink-100 bg-canvas-50 p-2 dark:border-[#232b36] dark:bg-[#0f141b]">
                <div>
                  <div className="font-mono text-[9.5px] uppercase text-ink-400 dark:text-[#838d97]">Mentions</div>
                  <div className="font-display text-[13px] font-semibold text-ink-900 dark:text-[#eef2f6]">
                    {hoveredNode.mention_count}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[9.5px] uppercase text-ink-400 dark:text-[#838d97]">Visible Links</div>
                  <div className="font-display text-[13px] font-semibold text-ink-900 dark:text-[#eef2f6]">
                    {hoverNodeDetails.totalLinks}
                    <span className="ml-1 font-mono text-[9.5px] font-normal text-ink-400 dark:text-[#838d97]">
                      ({hoverNodeDetails.outCount}→/{hoverNodeDetails.inCount}←)
                    </span>
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[9.5px] uppercase text-ink-400 dark:text-[#838d97]">Passages</div>
                  <div className="font-display text-[13px] font-semibold text-ink-900 dark:text-[#eef2f6]">
                    {hoverNodeDetails.passagesCount}
                  </div>
                </div>
              </div>

              {/* Collections Badges */}
              {hoverNodeDetails.collections.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {hoverNodeDetails.collections.slice(0, 4).map((col) => (
                    <span
                      key={col}
                      className="rounded-md border border-ink-200 bg-canvas-50 px-1.5 py-0.5 font-mono text-[9.5px] text-ink-600 dark:border-[#2a3444] dark:bg-[#181f2a] dark:text-[#b4bcc5]"
                    >
                      {formatCollectionLabel(col)}
                    </span>
                  ))}
                  {hoverNodeDetails.collections.length > 4 && (
                    <span className="font-mono text-[9.5px] text-ink-400 dark:text-[#838d97]">
                      +{hoverNodeDetails.collections.length - 4}
                    </span>
                  )}
                </div>
              )}

              {/* Prioritized Clinical Relationships */}
              {hoverNodeDetails.topEdges.length > 0 && (
                <div className="space-y-1 border-t border-ink-100 pt-2 dark:border-[#232b36]">
                  <div className="font-mono text-[9.5px] font-semibold uppercase tracking-wider text-ink-400 dark:text-[#838d97]">
                    Key Clinical Links
                  </div>
                  <div className="space-y-1">
                    {hoverNodeDetails.topEdges.map((ed) => {
                      const isOut = ed.source === hoveredNode.id;
                      const otherId = isOut ? ed.target : ed.source;
                      const otherNode = nodeById.get(otherId);
                      const otherLabel = otherNode?.label ?? otherId;
                      const em = getEdgeMeta(ed.relation);
                      const cond = Array.isArray(ed.conditions) && ed.conditions.length > 0 ? ed.conditions[0] : null;
                      return (
                        <div key={edgeKeyOf(ed)} className="space-y-0.5 text-[11px]">
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span
                                className="shrink-0 rounded px-1 py-0.5 font-mono text-[9.5px] font-semibold"
                                style={{
                                  color: em.color,
                                  backgroundColor: `${em.color}18`,
                                }}
                              >
                                {isOut ? "→" : "←"} {ed.relation}
                              </span>
                              {otherNode && (
                                <span
                                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                                  style={{ background: getNodeMeta(otherNode.type).color }}
                                />
                              )}
                              <span className="truncate font-medium text-ink-900 dark:text-[#e9ecf0]">
                                {otherLabel}
                              </span>
                            </div>
                            <span className="shrink-0 font-mono text-[9.5px] text-ink-400 dark:text-[#838d97]">
                              ×{ed.support_count}
                            </span>
                          </div>
                          {cond && (
                            <div className="truncate pl-1 font-mono text-[9.5px] text-warn-700 dark:text-[#e8ab68]">
                              If: {cond}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {hoverNodeDetails.moreLinksCount > 0 && (
                      <div className="font-mono text-[9.5px] text-ink-400 dark:text-[#838d97]">
                        +{hoverNodeDetails.moreLinksCount} more link{hoverNodeDetails.moreLinksCount === 1 ? "" : "s"} in Inspector
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Featured Verbatim Clinical Evidence */}
              {hoverNodeDetails.featuredEvidence && (
                <div className="rounded-xl border border-ink-200 bg-canvas-50 p-2 dark:border-[#2a3444] dark:bg-[#0f141b]">
                  <blockquote className="line-clamp-3 text-[11px] italic leading-snug text-ink-700 dark:text-[#cbd5e1]">
                    &ldquo;{hoverNodeDetails.featuredEvidence.quote}&rdquo;
                  </blockquote>
                  <div className="mt-1 truncate font-mono text-[9.5px] text-ink-400 dark:text-[#838d97]">
                    {hoverNodeDetails.featuredEvidence.doc_title} · p.{hoverNodeDetails.featuredEvidence.page_start} ·{" "}
                    {formatTierShort(hoverNodeDetails.featuredEvidence.authority_tier)}
                  </div>
                </div>
              )}

              <div className="border-t border-ink-100 pt-1.5 font-mono text-[9.5px] text-ink-400 dark:border-[#232b36] dark:text-[#838d97]">
                Click to inspect · Double-click to expand · Drag to reposition
              </div>
            </>
          )}

          {hoveredEdge && (
            <>
              <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-wider">
                <span className="font-semibold" style={{ color: getEdgeMeta(hoveredEdge.relation).color }}>
                  {hoveredEdge.relation} · {formatTierShort(hoveredEdge.best_authority_tier)}
                </span>
                <span className="text-ink-400 dark:text-[#838d97]">×{hoveredEdge.support_count} support</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] font-semibold text-ink-900 dark:text-[#eef2f6]">
                <span className="inline-flex items-center gap-1">
                  {nodeById.get(hoveredEdge.source) && (
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ background: getNodeMeta(nodeById.get(hoveredEdge.source)!.type).color }}
                    />
                  )}
                  <span>{nodeById.get(hoveredEdge.source)?.label ?? hoveredEdge.source}</span>
                </span>
                <span className="font-mono text-[11px] text-ink-400 dark:text-[#838d97]">→</span>
                <span className="inline-flex items-center gap-1">
                  {nodeById.get(hoveredEdge.target) && (
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ background: getNodeMeta(nodeById.get(hoveredEdge.target)!.type).color }}
                    />
                  )}
                  <span>{nodeById.get(hoveredEdge.target)?.label ?? hoveredEdge.target}</span>
                </span>
              </div>
              {Array.isArray(hoveredEdge.conditions) && hoveredEdge.conditions.length > 0 && (
                <div className="rounded-lg border border-warn-200 bg-warn-50 px-2 py-1 font-mono text-[10px] text-warn-800 dark:border-[#e8ab68]/30 dark:bg-[#e8ab68]/10 dark:text-[#ffe9b8]">
                  If: {hoveredEdge.conditions.join("; ")}
                </div>
              )}
              {hoveredEdge.evidence?.[0] && (
                <div className="rounded-xl border border-ink-200 bg-canvas-50 p-2 dark:border-[#2a3444] dark:bg-[#0f141b]">
                  <blockquote className="line-clamp-3 text-[11px] italic leading-snug text-ink-700 dark:text-[#cbd5e1]">
                    &ldquo;{hoveredEdge.evidence[0].quote}&rdquo;
                  </blockquote>
                  <div className="mt-1 truncate font-mono text-[9.5px] text-ink-400 dark:text-[#838d97]">
                    {hoveredEdge.evidence[0].doc_title} · p.{hoveredEdge.evidence[0].page_start}
                  </div>
                </div>
              )}
              <div className="border-t border-ink-100 pt-1.5 font-mono text-[9.5px] text-ink-400 dark:border-[#232b36] dark:text-[#838d97]">
                {hoveredEdge.evidence?.length ?? 0} verbatim quote{(hoveredEdge.evidence?.length ?? 0) === 1 ? "" : "s"} · Click to inspect all
              </div>
            </>
          )}
        </div>
      )}

      {/* Bottom-left monospace HUD */}
      <div
        className="pointer-events-none absolute bottom-3 z-10 hidden flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-ink-500 dark:text-[#838d97] lg:flex"
        style={{ left: leftInset + 14, right: rightInset + 150 }}
      >
        <span>
          <b className="font-medium text-ink-800 dark:text-[#b4bcc5]">{nodes.length}</b> concepts ·{" "}
          <b className="font-medium text-ink-800 dark:text-[#b4bcc5]">{edges.length}</b> edges
        </span>
        {highlightSet.size > 0 && (
          <span>
            <b className="font-medium text-emergency-600 dark:text-[#ffe9b8]">{highlightSet.size}</b> query-matched
          </span>
        )}
        {hudSummary && <span>{hudSummary}</span>}
        <span>drag nodes · scroll to zoom · double-click to expand 1-hop</span>
      </div>

      {/* Bottom-right zoom & fit toolbar */}
      <div
        className="absolute bottom-3 z-10 flex gap-1"
        style={{ right: rightInset + 14 }}
      >
        <button
          type="button"
          onClick={() => zoomBy(1.25)}
          title="Zoom in"
          aria-label="Zoom in"
          className="h-10 w-10 rounded-lg border border-ink-200 bg-white/95 text-[15px] text-ink-600 shadow-sm transition hover:border-ink-300 hover:text-ink-900 dark:border-[#272d34] dark:bg-[#13161b]/95 dark:text-[#b4bcc5] dark:hover:border-[#46515c] dark:hover:text-[#e9ecf0] lg:h-8 lg:w-8"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => zoomBy(1 / 1.25)}
          title="Zoom out"
          aria-label="Zoom out"
          className="h-10 w-10 rounded-lg border border-ink-200 bg-white/95 text-[15px] text-ink-600 shadow-sm transition hover:border-ink-300 hover:text-ink-900 dark:border-[#272d34] dark:bg-[#13161b]/95 dark:text-[#b4bcc5] dark:hover:border-[#46515c] dark:hover:text-[#e9ecf0] lg:h-8 lg:w-8"
        >
          −
        </button>
        <button
          type="button"
          onClick={() => {
            fitToView();
            scheduleDraw();
          }}
          title="Fit graph to view"
          aria-label="Fit graph to view"
          className="h-10 min-w-10 rounded-lg border border-ink-200 bg-white/95 px-2.5 font-mono text-[11px] text-ink-600 shadow-sm transition hover:border-ink-300 hover:text-ink-900 dark:border-[#272d34] dark:bg-[#13161b]/95 dark:text-[#b4bcc5] dark:hover:border-[#46515c] dark:hover:text-[#e9ecf0] lg:h-8 lg:min-w-0"
        >
          Fit
        </button>
        <button
          type="button"
          onClick={relayout}
          title="Re-run force layout"
          aria-label="Re-run force layout"
          className="hidden h-8 rounded-lg border border-ink-200 bg-white/95 px-2.5 font-mono text-[11px] text-ink-600 shadow-sm transition hover:border-ink-300 hover:text-ink-900 dark:border-[#272d34] dark:bg-[#13161b]/95 dark:text-[#b4bcc5] dark:hover:border-[#46515c] dark:hover:text-[#e9ecf0] lg:block"
        >
          Layout
        </button>
      </div>
    </div>
  );
}
