// S12 · Fluid receipt — `scan-bracket-sweep` (demos/effects/scan-bracket-sweep/ScanBracketSweep.tsx).
// Kept from the demo: the document pops to centre (scale 0.86→1, snappy; opacity leads at ×3, shadow tightens as
// it lands), four round-capped L brackets drop in staggered from 8 design-px outside with a light overshoot, then a
// scan band makes 5 back-and-forth passes (slow at the ends, fast in the middle, a 12% dwell at each end) with a
// bright core, symmetric soft glow and a multiply tail trailing toward where it came from whose length follows the
// speed; the band gently lights what it passes; the document itself never moves. Timeline in normalised t over 150 f.
// Changed: the document is the real fluid receipt (page capture fluid-receipt.png); design px ×4 → screen px;
// the scan light is the app's nav blue; "rows" are the receipt's four blocks.
import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../fixtures/Motion';
import { EASE, Grain, softShadow } from '../fixtures/Polish';
import { Stage } from '../fixtures/Look';
import { LOOK_LIGHT, LowerThird } from '../theme';
import { C } from '../tokens';

const DURATION = 150;
const SCAN = '29,78,216';
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const inOutSin = (x: number) => 0.5 - Math.cos(Math.PI * clamp01(x)) / 2;

const TEX_W = 2176;
const TEX_H = 820;
const DW = 1520;
const K = DW / TEX_W;
const DH = Math.round(TEX_H * K);
const DX = (1920 - DW) / 2;
const DY = Math.round((1080 - DH) / 2) - 24;
// receipt blocks (texture px, y range) lit by the band
const BLOCKS = [
  { y0: 40, y1: 232 },
  { y0: 256, y1: 402 },
  { y0: 426, y1: 548 },
  { y0: 572, y1: 770 },
];
const CS = 120;
const OUT = 30;
const CORNERS = [
  { left: -OUT, top: -OUT, d: `M3 ${CS - 3}V3h${CS - 6}`, dx: 1, dy: 1 },
  { left: DW + OUT - CS, top: -OUT, d: `M3 3h${CS - 6}v${CS - 6}`, dx: -1, dy: 1 },
  { left: DW + OUT - CS, top: DH + OUT - CS, d: `M${CS - 3} 3v${CS - 6}H3`, dx: -1, dy: -1 },
  { left: -OUT, top: DH + OUT - CS, d: `M${CS - 3} ${CS - 3}H3V3`, dx: 1, dy: -1 },
];
const PASSES = 5;
const TAIL = 82 * (DH / 178); // demo: 82 design px on a 178-tall document

const scanAt = (t: number) => {
  const sp = seg(t, 0.17, 0.95, E.linear);
  const raw = sp * PASSES;
  const pi = Math.min(PASSES - 1, Math.floor(raw));
  const local = clamp01((raw - pi) / 0.88);
  const dir = pi % 2 === 0 ? 1 : -1;
  const prog = inOutSin(local);
  return { y: dir > 0 ? prog * DH : DH - prog * DH, dir };
};

export const S12FluidReceipt: React.FC = () => {
  const frame = useCurrentFrame();
  const t = Math.min(1, frame / (DURATION - 1));
  const dt = 1 / (DURATION - 1);
  const dp = seg(t, 0, 0.11, EASE.snappy);
  const elev = lerp(dp, 22, 6);
  const { y, dir } = scanAt(t);
  const speed = Math.abs(scanAt(t + dt / 2).y - scanAt(t - dt / 2).y);
  const PEAK = (DH * Math.PI) / 2 / (((0.78 * DURATION) / PASSES) * 0.88);
  const tail = TAIL * Math.pow(clamp01(speed / PEAK), 0.75);
  const clipOp = seg(t, 0.16, 0.2) * (1 - seg(t, 0.93, 0.99));
  const lit = (cy: number, h: number) => clipOp * Math.exp(-Math.pow((y - cy) / Math.max(28, h * 0.45), 2));

  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Stage look={LOOK_LIGHT} keyLight={{ x: 0.5, y: 0.3 }} vignette={0.16} />
      <div style={{ position: 'absolute', left: DX, top: DY, width: DW, height: DH }}>
        <div style={{
          position: 'absolute', inset: 0, borderRadius: 24, overflow: 'hidden', background: '#fff',
          boxShadow: `0 0 0 1px rgba(11,27,45,0.08), ${softShadow(elev, { color: '#0b1b2d', strength: 1.1 })}`,
          transformOrigin: '50% 50%', transform: `scale(${lerp(dp, 0.86, 1).toFixed(4)})`, opacity: clamp01(dp * 3),
        }}>
          <Img src={staticFile('textures/fluid-receipt.png')} style={{ width: DW, height: DH, display: 'block' }} />
          {BLOCKS.map((b, i) => {
            const top = b.y0 * K, h = (b.y1 - b.y0) * K;
            const L = lit(top + h / 2, h);
            return <div key={i} style={{ position: 'absolute', left: 24, right: 24, top: top - 6, height: h + 12, borderRadius: 12, background: `rgba(${SCAN},${(L * 0.07).toFixed(3)})` }} />;
          })}
        </div>

        <div style={{ position: 'absolute', inset: 0, borderRadius: 24, overflow: 'hidden', pointerEvents: 'none', opacity: clipOp }}>
          <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 0, transform: `translateY(${y.toFixed(2)}px)` }}>
            <div style={{
              position: 'absolute', left: 0, right: 0, height: tail, top: dir > 0 ? -tail : 0, mixBlendMode: 'multiply',
              background: dir > 0
                ? `linear-gradient(180deg, rgba(${SCAN},0) 0%, rgba(${SCAN},0.06) 55%, rgba(${SCAN},0.2) 100%)`
                : `linear-gradient(0deg, rgba(${SCAN},0) 0%, rgba(${SCAN},0.06) 55%, rgba(${SCAN},0.2) 100%)`,
            }} />
            <div style={{ position: 'absolute', left: 0, right: 0, top: -20, height: 40, background: `linear-gradient(180deg, rgba(${SCAN},0) 0%, rgba(${SCAN},0.22) 50%, rgba(${SCAN},0) 100%)` }} />
            <div style={{
              position: 'absolute', left: 0, right: 0, top: -2.4, height: 4.8,
              background: `linear-gradient(90deg, rgba(${SCAN},0.55) 0%, rgb(${SCAN}) 18%, #7b9cff 50%, rgb(${SCAN}) 82%, rgba(${SCAN},0.55) 100%)`,
              boxShadow: `0 0 10px rgba(${SCAN},0.75)`,
            }} />
          </div>
        </div>

        {CORNERS.map((c, i) => {
          const t0 = 0.08 + i * 0.022;
          const a = seg(t, t0, t0 + 0.03);
          const p = EASE.overshoot(clamp01((t - t0) / 0.055));
          const off = (1 - p) * 32;
          return (
            <svg key={i} width={CS} height={CS} viewBox={`0 0 ${CS} ${CS}`} style={{
              position: 'absolute', left: c.left, top: c.top, overflow: 'visible', opacity: a,
              transform: `translate(${(-off * c.dx).toFixed(2)}px,${(-off * c.dy).toFixed(2)}px)`,
            }}>
              <path d={c.d} fill="none" stroke={C.ink900} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          );
        })}
      </div>
      <Grain opacity={0.045} />
      <LowerThird text="Inputs · formula · citation" at={24} until={DURATION - 10} />
    </AbsoluteFill>
  );
};
