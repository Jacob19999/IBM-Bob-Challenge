// S3 · 135 of ~6,200 — `chart-live-moves · unit-dot-swarm-regroup` (demos/data/chart-live-moves/UnitDotSwarmRegroupV2.tsx).
// Same "one batch of dots migrates" grammar, at true scale: one dot per U.S. hospital (6,200).
// Act 0: dots pop in scattered → Act 1: they file into a field → Act 2: 135 turn orange and regroup
// into their own small cluster; the field dims → Act 3: label on the dimmed majority ("most burn care happens here").
// Source: Ivanko et al., J Burn Care Res 2024 ("approximately 6200 hospitals … only 135 have a burn center").
import React, { useMemo } from 'react';
import { AbsoluteFill, spring, useCurrentFrame } from 'remotion';
import { EASE, mix, ramp } from '../fixtures/Polish';
import { Stage, TextReveal } from '../fixtures/Look';
import { LOOK_DARK, SourceLine } from '../theme';
import { C, FONT_DISPLAY, FONT_UI } from '../tokens';

const N = 6200;
const NB = 135;
const COLS = 124;
const ROWS = Math.ceil(N / COLS); // 50
const SP = 9.6;
const R = 3.1;
const GX = 150;
const GY = 330;
const GW = (COLS - 1) * SP;
const GH = (ROWS - 1) * SP;
// Burn-centre cluster on the right (Vogel spiral)
const CCX = 1600;
const CCY = 570;
const VOGEL = 8.2;
const RB = 5.2;

const rnd = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
type P2 = [number, number];

const M1 = 14; // file into the field
const BURN_ON = 62; // 135 turn orange
const M2 = 92; // regroup
const LABEL3 = 150;

export const S03Hospitals: React.FC = () => {
  const frame = useCurrentFrame();

  // Pick 135 hospitals spread across the field (deterministic).
  const burnIdx = useMemo(() => {
    const picked = new Map<number, number>();
    let k = 0;
    for (let s = 0; picked.size < NB; s++) {
      const i = Math.floor(rnd(s, 3) * N);
      if (!picked.has(i)) picked.set(i, k++);
    }
    return picked;
  }, []);

  const grid = (i: number): P2 => [GX + (i % COLS) * SP, GY + Math.floor(i / COLS) * SP];
  const scatter = (i: number): P2 => [80 + rnd(i, 1) * 1760, 120 + rnd(i, 2) * 860];
  const clusterPos = (k: number): P2 => {
    const kk = k + 0.5;
    const r = VOGEL * Math.sqrt(kk);
    const a = kk * 2.39996;
    return [CCX + r * Math.cos(a), CCY + r * Math.sin(a)];
  };

  const toGrid = (i: number) => ramp(frame, M1 + (i % COLS) / COLS * 14 + rnd(i, 5) * 6, 26, EASE.snappy);
  const pop = (i: number) => ramp(frame, rnd(i, 7) * 12, 10, EASE.out);
  const dim = ramp(frame, M2, 24, EASE.swift);
  const relight = ramp(frame, LABEL3, 20, EASE.out);
  const fieldAlpha = mix(0.55, 0.2, dim) + 0.12 * relight;

  // Grey field as one SVG (6,065 circles).
  const greys: React.ReactNode[] = [];
  for (let i = 0; i < N; i++) {
    if (burnIdx.has(i)) continue;
    const t = toGrid(i);
    const s = scatter(i);
    const g = grid(i);
    const x = mix(s[0], g[0], t);
    const y = mix(s[1], g[1], t);
    const r = R * pop(i);
    if (r <= 0.05) continue;
    greys.push(<circle key={i} cx={x.toFixed(1)} cy={y.toFixed(1)} r={r.toFixed(2)} />);
  }

  // Burn centres: grid → glow orange → regroup with a spring (staggered by x so it reads as a sweep).
  const burns: React.ReactNode[] = [];
  burnIdx.forEach((k, i) => {
    const t = toGrid(i);
    const s = scatter(i);
    const g = grid(i);
    let p: P2 = [mix(s[0], g[0], t), mix(s[1], g[1], t)];
    const on = ramp(frame, BURN_ON + (g[0] - GX) / GW * 10, 10, EASE.out);
    const mig = spring({ frame: frame - M2 - (g[0] - GX) / GW * 14 - rnd(i, 9) * 4, fps: 30, config: { damping: 15, stiffness: 120, mass: 0.9 }, durationInFrames: 30 });
    const c = clusterPos(k);
    p = [mix(p[0], c[0], mig), mix(p[1], c[1], mig)];
    const r = mix(R, RB, Math.min(1, mig)) * pop(i) * (1 + 0.5 * on * (1 - Math.min(1, mig)));
    burns.push(
      <g key={i}>
        {on > 0 && <circle cx={p[0].toFixed(1)} cy={p[1].toFixed(1)} r={(r * 3).toFixed(2)} fill={C.emergency} opacity={(0.22 * on * (1 - 0.6 * Math.min(1, mig))).toFixed(3)} />}
        <circle cx={p[0].toFixed(1)} cy={p[1].toFixed(1)} r={r.toFixed(2)} fill={on > 0 ? `rgba(234,88,12,${(0.4 + 0.6 * on).toFixed(2)})` : `rgba(148,163,184,${fieldAlpha.toFixed(2)})`} />
      </g>,
    );
  });

  const numT = ramp(frame, M2 + 26, 16, EASE.snappy);
  const bracketT = ramp(frame, LABEL3, 18, EASE.snappy);
  const cam = mix(1, 1.025, ramp(frame, M2, 148, EASE.smooth));

  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Stage look={LOOK_DARK} keyLight={{ x: 0.5, y: 0.1 }} fill={null} intensity={0.3} vignette={0.55} />
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${cam.toFixed(5)})`, transformOrigin: '50% 55%' }}>
        <div style={{ position: 'absolute', left: 144, top: 120, fontFamily: FONT_DISPLAY, fontSize: 80, fontWeight: 650, letterSpacing: '-0.025em', color: C.onDark, whiteSpace: 'nowrap' }}>
          <div style={{ position: 'absolute', left: 0, top: 0 }}>
            <TextReveal text="~6,200 U.S. hospitals" by="word" variant="rise" start={4} each={16} gap={3} out={{ start: M2 - 6, dur: 10 }} />
          </div>
          <div style={{ position: 'absolute', left: 0, top: 0 }}>
            <TextReveal text="Only 135 have a burn center" by="word" variant="rise" start={M2 + 4} each={16} gap={3}
              unitStyle={(i) => (i === 1 ? { color: '#fb923c' } : {})} />
          </div>
        </div>
        <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
          <g fill={`rgba(148,163,184,${fieldAlpha.toFixed(3)})`}>{greys}</g>
          {burns}
        </svg>
        {/* Cluster label */}
        <div style={{ position: 'absolute', left: CCX - 220, top: CCY + 118, width: 440, textAlign: 'center', opacity: numT, transform: `translateY(${((1 - numT) * 16).toFixed(2)}px)` }}>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 88, fontWeight: 700, color: '#fb923c', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>135</div>
          <div style={{ fontFamily: FONT_UI, fontSize: 28, fontWeight: 600, letterSpacing: '0.14em', color: C.onDarkMuted, textTransform: 'uppercase' }}>burn centers</div>
        </div>
        {/* Majority label */}
        <div style={{ position: 'absolute', left: GX, top: GY + GH + 30, width: GW, opacity: bracketT }}>
          <div style={{ height: 2, background: 'rgba(148,163,184,0.5)', transform: `scaleX(${bracketT})`, transformOrigin: '0 50%' }} />
          <div style={{ marginTop: 18, fontFamily: FONT_UI, fontSize: 34, fontWeight: 500, color: C.onDarkMuted }}>
            <span style={{ color: C.onDark, fontWeight: 650 }}>Most burn care</span> happens in hospitals without one.
          </div>
        </div>
      </div>
      <SourceLine text="Each dot is one U.S. hospital · Ivanko et al., J Burn Care Res 2024" at={40} />
    </AbsoluteFill>
  );
};
