// S17 · Built with — `exploded-view` (demos/camera/space-camera-moves/ExplodedView.tsx).
// Kept from the demo: 3/4 axonometric base (perspective 2400, rotateX 54° · rotateZ −34°, preserve-3d); the camera pulls
// back (×0.84) and drops while the stack is tall, orbits rotateZ +10° and lifts the tilt 4° while hovering; layers rise
// along the page normal on springs (damping 15, stiffness 120) staggered 5 f, layers higher on the page rising higher;
// depth anchors: per-layer shadows on the base that drift, blur and fade with height, a thickness edge behind each layer,
// dashed slots on the base; numbered callouts anchored at the projected outer-edge midpoint (same matrix as the CSS),
// leader drawn 8 f then label rising 12 f, staggered 6 f; callouts leave with an ease-in, layers return in reverse
// (ease-in 14 f, 3 f apart); the landing sinks 8 px with a damped bounce and the contact shadow tightens (no shake),
// one sheen pass; the camera slides right and a title rises word by word top-left.
// Changed: the layers are slices of the real Technical Architecture modal (page capture arch-modal.png): stats row,
// layer 1 (web edge), layer 2 (API + voice), layer 3A (rules + routing), layer 3B (verified RAG + Granite); timings
// stretched to 300 f for the narration; nav blue for the callouts; the title names the IBM tools.
import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { EASE, Grain, mix, ramp } from '../fixtures/Polish';
import { Sheen, Stage, TextReveal, alpha, springAt } from '../fixtures/Look';
import { LOOK_LIGHT, MONO } from '../theme';
import { C, FONT_UI } from '../tokens';

const L = LOOK_LIGHT;
const ACC = '#1d4ed8';
const TEX = 'textures/arch-modal.png';
// modal bounds in the 1920×1080 CSS capture
const MX = 448;
const MY = 54;
const W = 1023;
const H = 972;
const R = 22;
const PERSP = 2400;
const EXPLODE = 34;
const STAGGER = 5;
const ASSEMBLE = 186;
const BACK = 3;
const BACK_DUR = 14;

type Layer = { key: string; x: number; y: number; w: number; h: number; z: number; r: number; side: 'L' | 'R'; label: { n: string; t: string; d: string } };
// page coords = capture CSS − (MX, MY); bottom → top
const LAYERS: Layer[] = [
  { key: 'l3a', x: 25, y: 702, w: 480, h: 205, z: 150, r: 16, side: 'L', label: { n: '03', t: 'ABA rules + routing', d: 'B01–B17 · road and air ETAs' } },
  { key: 'l3b', x: 519, y: 702, w: 480, h: 205, z: 230, r: 16, side: 'R', label: { n: '04', t: 'Verified RAG', d: 'IBM Granite, quote-checked' } },
  { key: 'l2', x: 25, y: 463, w: 974, h: 182, z: 340, r: 16, side: 'R', label: { n: '02', t: 'API + voice agent', d: 'Rank · triage · Retell calls' } },
  { key: 'l1', x: 25, y: 243, w: 974, h: 162, z: 460, r: 16, side: 'L', label: { n: '01', t: 'Command edge', d: 'Intake · map · copilot' } },
  { key: 'stats', x: 25, y: 160, w: 974, h: 66, z: 590, r: 14, side: 'R', label: { n: '05', t: 'Clinical corpus', d: '103 docs · IBM Docling' } },
];
const N = LAYERS.length;

const Slice: React.FC<{ x: number; y: number }> = ({ x, y }) => (
  <Img src={staticFile(TEX)} style={{ position: 'absolute', left: -(MX + x), top: -(MY + y), width: 1920, height: 1080, maxWidth: 'none' }} />
);

type Cam = { rx: number; rz: number; s: number; cx: number; cy: number };
const camAt = (f: number): Cam => {
  const orbit = ramp(f, 40, 140, EASE.smooth);
  const push = ramp(f, 0, 300, EASE.smooth);
  const outro = ramp(f, 214, 34, EASE.smooth);
  const tall = ramp(f, 30, 44, EASE.smooth) * (1 - ramp(f, 184, 32, EASE.smooth));
  return {
    rx: mix(54, 50, orbit),
    rz: mix(-34, -32, ramp(f, 0, 40, EASE.out)) + 10 * orbit,
    s: mix(0.76, 0.64, tall) * mix(1, 1.04, push),
    cx: mix(-20, 200, outro),
    cy: mix(30, 170, tall) + 80 * outro,
  };
};
const project = (c: Cam, px: number, py: number, pz: number) => {
  const X = px - W / 2, Y = py - H / 2;
  const a = (c.rz * Math.PI) / 180, b = (c.rx * Math.PI) / 180;
  const x1 = X * Math.cos(a) - Y * Math.sin(a);
  const y1 = X * Math.sin(a) + Y * Math.cos(a);
  const y2 = y1 * Math.cos(b) - pz * Math.sin(b);
  const z2 = y1 * Math.sin(b) + pz * Math.cos(b);
  const x4 = x1 * c.s + c.cx, y4 = y2 * c.s + c.cy;
  const k = PERSP / (PERSP - z2);
  return { x: 960 + x4 * k, y: 540 + y4 * k };
};
const layerP = (f: number, i: number) => {
  const up = springAt(f, EXPLODE + i * STAGGER, { damping: 15, stiffness: 120 });
  const down = ramp(f, ASSEMBLE + (N - 1 - i) * BACK, BACK_DUR, EASE.exit);
  return up * (1 - down);
};
const CLOSE = ASSEMBLE + (N - 1) * BACK + BACK_DUR;

const COLX = { L: 470, R: 1450 };
const Callouts: React.FC<{ f: number; cam: Cam }> = ({ f, cam }) => {
  const items = LAYERS.map((ly, i) => {
    const z = ly.z * layerP(f, i) + 2;
    const cs = [[ly.x, ly.y], [ly.x + ly.w, ly.y], [ly.x, ly.y + ly.h], [ly.x + ly.w, ly.y + ly.h]].map(([x, y]) => project(cam, x, y, z));
    cs.sort((u, v) => (ly.side === 'L' ? u.x - v.x : v.x - u.x));
    return { ly, i, a: { x: (cs[0].x + cs[1].x) / 2, y: (cs[0].y + cs[1].y) / 2 } };
  });
  const placed: { it: (typeof items)[number]; y: number }[] = [];
  (['L', 'R'] as const).forEach((sd) => {
    const col = items.filter((it) => it.ly.side === sd).sort((u, v) => u.a.y - v.a.y);
    const ys: number[] = [];
    col.forEach((it, k) => { ys[k] = k === 0 ? Math.max(150, it.a.y) : Math.max(ys[k - 1] + 130, it.a.y); });
    const over = (ys[ys.length - 1] ?? 0) - 940;
    col.forEach((it, k) => placed.push({ it, y: ys[k] - Math.max(0, over) }));
  });
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {placed.map(({ it, y: ly }) => {
        const start = 70 + it.i * 6;
        const draw = ramp(f, start, 8, EASE.out);
        const rise = ramp(f, start + 6, 12, EASE.snappy);
        const out = ramp(f, 176 + (N - 1 - it.i) * 2, 8, EASE.exit);
        if (draw <= 0 || out >= 1) return null;
        const left = it.ly.side === 'L';
        const ax = it.a.x, ay = it.a.y;
        const ex = left ? COLX.L + 24 : COLX.R - 24;
        const kx = left ? Math.min(ax - 40, ex + 70) : Math.max(ax + 40, ex - 70);
        const len = Math.abs(kx - ax) + Math.hypot(ex - kx, ly - ay);
        const lab = it.ly.label;
        return (
          <React.Fragment key={it.ly.key}>
            <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0, opacity: 1 - out }}>
              <path d={`M${ax},${ay} L${kx},${ay} L${ex},${ly}`} fill="none" stroke={ACC} strokeWidth={2.5} strokeDasharray={`${len} ${len}`} strokeDashoffset={len * (1 - draw)} strokeLinejoin="round" />
              <circle cx={ax} cy={ay} r={9 * Math.min(1, draw * 3)} fill={ACC} stroke="#fff" strokeWidth={4} />
            </svg>
            <div style={{
              position: 'absolute', top: ly - 32, opacity: rise * (1 - out),
              ...(left ? { right: 1920 - COLX.L, textAlign: 'right' as const } : { left: COLX.R }),
              transform: `translateY(${(1 - rise) * 22 + out * -10}px)`,
            }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, justifyContent: left ? 'flex-end' : 'flex-start' }}>
                <span style={{ fontFamily: MONO, fontSize: 24, fontWeight: 700, color: ACC }}>{lab.n}</span>
                <span style={{ fontSize: 40, fontWeight: 760, letterSpacing: '-0.02em', color: L.ink, whiteSpace: 'nowrap' }}>{lab.t}</span>
              </div>
              <div style={{ fontSize: 28, fontWeight: 450, color: L.ink2, marginTop: 4, whiteSpace: 'nowrap' }}>{lab.d}</div>
            </div>
          </React.Fragment>
        );
      })}
    </AbsoluteFill>
  );
};

export const S17BuiltWith: React.FC = () => {
  const f = useCurrentFrame();
  const cam = camAt(f);
  const crouch = -6 * (ramp(f, 28, 6, EASE.out) * (1 - ramp(f, EXPLODE, 6, EASE.out)));
  const since = f - CLOSE;
  const thud = since >= 0 ? 8 * Math.exp(-since / 3) * Math.cos(since * 0.9) : 0;
  const spread = ramp(f, EXPLODE, 30, EASE.out) * (1 - ramp(f, ASSEMBLE, CLOSE - ASSEMBLE, EASE.exit));
  const sheen = ramp(f, CLOSE + 4, 24, EASE.swift);

  return (
    <AbsoluteFill style={{ overflow: 'hidden', fontFamily: FONT_UI }}>
      <Stage look={L} keyLight={{ x: 0.36, y: 0.05 }} fill={{ x: 0.85, y: 0.9 }} vignette={0.12} grain={0} />
      <AbsoluteFill style={{ perspective: PERSP }}>
        <div style={{
          position: 'absolute', left: 960 - W / 2, top: 540 - H / 2, width: W, height: H, transformStyle: 'preserve-3d',
          transform: `translate(${cam.cx}px, ${cam.cy + thud}px) scale(${cam.s}) rotateX(${cam.rx}deg) rotateZ(${cam.rz}deg)`,
        }}>
          <div style={{
            position: 'absolute', left: -20, top: 10, width: W + 40, height: H + 40, borderRadius: R + 20,
            background: alpha('#0b1b2d', 0.26 - 0.08 * spread + 0.06 * Math.max(0, thud / 8)),
            filter: `blur(${40 - 10 * Math.max(0, thud / 8)}px)`, transform: 'translateZ(-30px) translate(30px, 40px)',
          }} />
          <div style={{ position: 'absolute', inset: 0, borderRadius: R, background: '#c9d3e6', transform: 'translateZ(-14px)' }} />
          {/* base: the whole modal, with dashed slots where the layers lifted from */}
          <div style={{ position: 'absolute', inset: 0, borderRadius: R, overflow: 'hidden', background: '#f8fafc' }}>
            <Slice x={0} y={0} />
            <div style={{ position: 'absolute', inset: 0, background: '#f1f4f9', opacity: 0.9 * Math.min(1, spread * 1.6) }} />
            {LAYERS.map((ly) => (
              <div key={ly.key} style={{
                position: 'absolute', left: ly.x + 6, top: ly.y + 6, width: ly.w - 12, height: ly.h - 12, borderRadius: Math.max(8, ly.r - 4),
                border: `3px dashed ${alpha(ACC, 0.3)}`, background: alpha(ACC, 0.03), boxSizing: 'border-box', opacity: Math.min(1, spread * 2),
              }} />
            ))}
            <Sheen progress={sheen} color="#ffffff" strength={0.6} width={0.18} />
          </div>
          {LAYERS.map((ly, i) => {
            const p = Math.max(0, layerP(f, i));
            if (p < 0.01) return null;
            const h = ly.z * p;
            return (
              <div key={`sh-${ly.key}`} style={{
                position: 'absolute', left: ly.x + h * 0.18, top: ly.y + h * 0.26, width: ly.w, height: ly.h, borderRadius: ly.r,
                background: alpha('#0b1b2d', 0.3), filter: `blur(${(10 + h * 0.09).toFixed(1)}px)`, opacity: Math.min(1, p * 1.5) * (0.8 - h / 1400),
                transform: 'translateZ(1px)',
              }} />
            );
          })}
          {LAYERS.map((ly, i) => {
            const p = layerP(f, i);
            const z = ly.z * p + 2;
            const box: React.CSSProperties = { position: 'absolute', left: ly.x, top: ly.y, width: ly.w, height: ly.h, borderRadius: ly.r };
            const lifted = Math.min(1, Math.max(0, p) * 4);
            return (
              <React.Fragment key={ly.key}>
                {lifted > 0.02 && <div style={{ ...box, background: '#b9c6de', transform: `translateZ(${Math.max(2.5, z - 8 + crouch).toFixed(2)}px)` }} />}
                <div style={{ ...box, overflow: 'hidden', background: '#fff', transform: `translateZ(${(z + crouch).toFixed(2)}px)`, boxShadow: lifted > 0.02 ? `0 0 0 2px ${alpha('#ffffff', 0.9 * lifted)}` : undefined }}>
                  <Slice x={ly.x} y={ly.y} />
                </div>
              </React.Fragment>
            );
          })}
        </div>
      </AbsoluteFill>

      <Callouts f={f} cam={cam} />

      {/* closing title */}
      <div style={{ position: 'absolute', left: 120, top: 110 }}>
        <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: '0.18em', color: ACC, opacity: ramp(f, 220, 14, EASE.out) }}>THE STACK</div>
        <div style={{ fontSize: 96, fontWeight: 780, letterSpacing: '-0.035em', color: C.ink900, marginTop: 14, lineHeight: 1.05 }}>
          <TextReveal text="Built with IBM Bob." by="word" variant="rise" start={224} each={18} gap={5} />
        </div>
        <div style={{ fontSize: 36, fontWeight: 450, color: L.ink2, marginTop: 22, opacity: ramp(f, 238, 14, EASE.out), transform: `translateY(${(1 - ramp(f, 238, 14, EASE.out)) * 16}px)` }}>
          IBM Granite reasoning · IBM Docling document parsing
        </div>
      </div>
      <Grain opacity={0.035} blend="overlay" />
    </AbsoluteFill>
  );
};
