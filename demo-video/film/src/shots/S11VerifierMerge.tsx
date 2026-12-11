// S11 · Two-stage verifier — `bezier-source-converge-merge`
// (demos/ui-entrance/bezier-source-converge-merge/BezierSourceConvergeMerge.tsx).
// Kept from the demo: 480×270 design stage; four source nodes on porcelain discs pop in (≈8% overshoot, staggered),
// thin bezier curves draw on left→right with a grey→ink gradient, accent packets with comet tails ride the curves,
// nodes slide along their curves into the merge point with the three-stage shrink (size→15→0), the merge badge
// does an outBack bump + one receive ripple, curves erase from the source end, the camera pans to recentre, and
// the closing caption deepens word by word. Arc-length tables are precomputed (deterministic, no DOM).
// Changed: the sources are four real corpus documents (labels fade before they're absorbed), the merge point is
// the verifier (shield check), and on merge it emits two outcomes: an admitted (green) and a withheld (red) claim.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { DesignStage, E, lerp, seg } from '../fixtures/Motion';
import { EASE, softShadow } from '../fixtures/Polish';
import { Stage } from '../fixtures/Look';
import { LOOK_LIGHT, MONO } from '../theme';
import { C, FONT_UI } from '../tokens';

const T_LEN = 190; // the demo's normalised timeline is mapped onto 190 f; 20 f of hold follow
const TXT = '#0b1b2d';
const DIM = '#c4c9d2';
const LINE = 'rgba(11,27,45,0.09)';
const ACCENT = '#1d4ed8';
const ACCENT_HI = '#5b7fe8';
const GO = '#059669';
const STOP = '#dc2626';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const h2r = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mixC = (p: number, a: string, b: string) => {
  const A = h2r(a), B = h2r(b), q = clamp01(p);
  return `rgb(${Math.round(A[0] + (B[0] - A[0]) * q)},${Math.round(A[1] + (B[1] - A[1]) * q)},${Math.round(A[2] + (B[2] - A[2]) * q)})`;
};

const NX = 150;
const XC = 322;
const YC = 128;
const SRCS = [
  { y: 52, label: 'ABA Referral Guidelines', c: '#2a2c33' },
  { y: 102, label: 'WHO Burns Fact Sheet', c: '#4b4e57' },
  { y: 152, label: 'JTS Burn Care CPG', c: '#6d7079' },
  { y: 202, label: 'Minnesota Burn Surge Plan', c: '#8f929c' },
];
type Pt = { x: number; y: number };
const cubic = (y0: number, u: number): Pt => {
  const v = 1 - u;
  return {
    x: v * v * v * NX + 3 * v * v * u * (NX + 96) + 3 * v * u * u * (NX + 120) + u * u * u * XC,
    y: v * v * v * y0 + 3 * v * v * u * y0 + 3 * v * u * u * YC + u * u * u * YC,
  };
};
const SAMPLES = 1200;
const mkGeom = (y0: number) => {
  const cum: number[] = [0];
  let px = NX, py = y0, acc = 0;
  for (let k = 1; k <= SAMPLES; k++) {
    const p = cubic(y0, k / SAMPLES);
    acc += Math.hypot(p.x - px, p.y - py);
    cum.push(acc);
    px = p.x; py = p.y;
  }
  const pointAt = (s: number): Pt => {
    const target = Math.max(0, Math.min(acc, s));
    let lo = 0, hi = SAMPLES;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] < target) lo = mid + 1; else hi = mid;
    }
    const i = Math.max(1, lo);
    const s0 = cum[i - 1], s1 = cum[i];
    return cubic(y0, (i - 1 + (s1 > s0 ? (target - s0) / (s1 - s0) : 0)) / SAMPLES);
  };
  return { len: acc, pointAt };
};
const GEOMS = SRCS.map((s) => mkGeom(s.y));
const NODE = 36;
const BADGE = 46;
const TAIL = 9;
const TAIL_GAP = 0.0055;
const SHIFT = 388 - 240; // recentre the badge + outcome chips

const CAP_WORDS = ['103', 'docs', '·', '4,616', 'passages', '·', 'fail-closed'];
const CAP_ST = 0.78 / CAP_WORDS.length;
const CAP_WIN = CAP_ST * 1.5;

const DocIcon = () => (
  <>
    <path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10.5A.5.5 0 0 1 6.5 20V4a.5.5 0 0 1 .5-.5z" />
    <path d="M14 3.5V8h4" />
    <path d="M9 12h6M9 15.5h4" />
  </>
);

const Outcome: React.FC<{ t: number; at: number; y: number; ok: boolean; head: string; text: string }> = ({ t, at, y, ok, head, text }) => {
  const a = seg(t, at, at + 0.07, EASE.overshoot);
  const o = seg(t, at, at + 0.04, EASE.out);
  const col = ok ? GO : STOP;
  return (
    <div style={{
      position: 'absolute', left: XC + BADGE / 2 + 14, top: y, height: 22, display: 'flex', alignItems: 'center', gap: 5, padding: '0 8px 0 6px',
      borderRadius: 11, background: '#fff', border: `0.75px solid ${ok ? 'rgba(5,150,105,0.35)' : 'rgba(220,38,38,0.35)'}`,
      boxShadow: softShadow(3, { strength: 0.7 }), whiteSpace: 'nowrap', opacity: o,
      transform: `translateX(${((1 - a) * -10).toFixed(2)}px) scale(${(0.9 + 0.1 * a).toFixed(3)})`, transformOrigin: 'left center',
    }}>
      <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke={col} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
        {ok ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <><circle cx="12" cy="12" r="8.5" /><path d="M6 18L18 6" /></>}
      </svg>
      <span style={{ font: `700 6.2px ${MONO}`, letterSpacing: '0.06em', color: col }}>{head}</span>
      <span style={{ font: `500 6.6px ${FONT_UI}`, color: ok ? TXT : '#64748b' }}>{text}</span>
    </div>
  );
};

export const S11VerifierMerge: React.FC = () => {
  const frame = useCurrentFrame();
  const t = Math.min(1, frame / T_LEN);
  const conv = seg(t, 0.34, 0.74, E.inOutCubic);
  const erase = seg(t, 0.78, 0.9, E.outQuad);
  const pkCycle = (seg(t, 0.1, 0.74, E.linear) * 2) % 1;
  const pan = seg(t, 0.76, 0.93, EASE.smooth);
  const bp = seg(t, 0.16, 0.26, E.outCubic);
  const badgeScale = lerp(bp, 0.7, 1) * (1 + seg(t, 0.7, 0.78, E.outBack) * 0.12 - seg(t, 0.78, 0.86, E.outQuad) * 0.12);
  const ripple = seg(t, 0.72, 0.86, EASE.out);
  const capShow = seg(t, 0.84, 0.9, EASE.out);
  const capInn = seg(t, 0.84, 0.95);
  const labelsOut = seg(t, 0.3, 0.4, EASE.out);
  const verified = seg(t, 0.72, 0.78, EASE.out);
  const hold = 1 + 0.012 * seg(frame, T_LEN, T_LEN + 20, EASE.smooth);

  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Stage look={LOOK_LIGHT} keyLight={{ x: 0.62, y: 0.3 }} fill={{ x: 0.1, y: 0.9 }} vignette={0.15} />
      <AbsoluteFill style={{ transform: `scale(${hold.toFixed(5)})` }}>
        <DesignStage bg="transparent" raster="zoom">
          <div style={{ position: 'absolute', inset: 0, transform: `translateX(${(-pan * SHIFT).toFixed(2)}px)`, fontFamily: FONT_UI }}>
            <svg width={480} height={270} viewBox="0 0 480 270" style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
              <defs>
                <linearGradient id="s11-stroke" gradientUnits="userSpaceOnUse" x1={NX} y1={0} x2={XC} y2={0}>
                  <stop offset="0" stopColor="#b8bdc8" />
                  <stop offset="0.45" stopColor="#7c8290" />
                  <stop offset="1" stopColor="#1e293b" />
                </linearGradient>
              </defs>
              {SRCS.map((s, i) => {
                const { len } = GEOMS[i];
                const draw = seg(t, 0.04 + i * 0.045, 0.04 + i * 0.045 + 0.17, E.outQuad);
                const off = erase > 0 ? -erase * len : len * (1 - draw);
                return (
                  <path key={i} d={`M ${NX},${s.y} C ${NX + 96},${s.y} ${NX + 120},${YC} ${XC},${YC}`} fill="none" stroke="url(#s11-stroke)" strokeWidth={0.9}
                    strokeLinecap="round" strokeDasharray={len} strokeDashoffset={off.toFixed(1)} opacity={(draw * (1 - clamp01((erase - 0.85) / 0.15))).toFixed(3)} />
                );
              })}
            </svg>

            {SRCS.map((s, i) => {
              const { len, pointAt } = GEOMS[i];
              const tt = conv;
              const pt = pointAt(len * tt);
              const size = tt < 0.75 ? lerp(tt / 0.75, NODE, 15) : lerp((tt - 0.75) / 0.25, 15, 0);
              const appear = seg(t, 0.02 + i * 0.04, 0.02 + i * 0.04 + 0.1, EASE.overshoot);
              const appearOp = seg(t, 0.02 + i * 0.04, 0.02 + i * 0.04 + 0.06, EASE.out);
              const ph = (pkCycle + i * 0.13) % 1;
              const pkOn = seg(t, 0.1, 0.16) * (1 - seg(t, 0.7, 0.76));
              const pkOp = pkOn * (1 - Math.abs(ph - 0.5) * 0.6);
              const k = size / NODE;
              return (
                <React.Fragment key={i}>
                  <div style={{
                    position: 'absolute', right: 480 - (NX - NODE / 2 - 8), top: s.y - 6, height: 12, display: 'flex', alignItems: 'center', whiteSpace: 'nowrap',
                    font: `550 8px ${FONT_UI}`, color: C.ink500, opacity: appearOp * (1 - labelsOut), transform: `translateX(${(labelsOut * 6).toFixed(2)}px)`,
                  }}>{s.label}</div>
                  {pkOp > 0.01 && Array.from({ length: TAIL }, (_, j) => TAIL - j).map((j) => {
                    const pj = ph - j * TAIL_GAP;
                    if (pj < 0) return null;
                    const q = pointAt(len * pj);
                    const r = 2.6 * (1 - j / (TAIL + 1));
                    return <div key={`t${j}`} style={{ position: 'absolute', left: 0, top: 0, width: r * 2, height: r * 2, borderRadius: '50%', background: ACCENT, transform: `translate(${(q.x - r).toFixed(2)}px,${(q.y - r).toFixed(2)}px)`, opacity: (pkOp * 0.38 * (1 - j / (TAIL + 1))).toFixed(3) }} />;
                  })}
                  {pkOp > 0.01 && (() => {
                    const q = pointAt(len * ph);
                    return <div style={{ position: 'absolute', left: 0, top: 0, width: 6, height: 6, borderRadius: '50%', background: `radial-gradient(circle at 35% 35%, ${ACCENT_HI}, ${ACCENT})`, boxShadow: '0 0 0 1.5px rgba(29,78,216,0.16), 0 1px 3px rgba(29,78,216,0.45)', transform: `translate(${(q.x - 3).toFixed(2)}px,${(q.y - 3).toFixed(2)}px)`, opacity: pkOp.toFixed(3) }} />;
                  })()}
                  <div style={{
                    position: 'absolute', left: 0, top: 0, borderRadius: '50%', background: 'linear-gradient(180deg, #ffffff 0%, #f5f6f8 100%)', border: `0.5px solid ${LINE}`, boxSizing: 'border-box',
                    boxShadow: `inset 0 0.5px 0 #fff, ${softShadow(2 + 4 * k, { strength: 0.8 })}`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: s.c,
                    width: Math.max(0.1, size), height: Math.max(0.1, size),
                    transform: `translate(${(pt.x - size / 2).toFixed(2)}px,${(pt.y - size / 2).toFixed(2)}px) scale(${appear.toFixed(3)})`,
                    opacity: (appearOp * (tt > 0.92 ? clamp01((1 - tt) / 0.08) : 1)).toFixed(3),
                  }}>
                    <svg width={Math.max(0.1, size * 0.48)} height={Math.max(0.1, size * 0.48)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"><DocIcon /></svg>
                  </div>
                </React.Fragment>
              );
            })}

            <div style={{ position: 'absolute', left: XC - BADGE / 2, top: YC - BADGE / 2, width: BADGE, height: BADGE, borderRadius: '50%', border: `0.75px solid ${GO}`, boxSizing: 'border-box', transform: `scale(${lerp(ripple, 1, 2.1)})`, opacity: ripple > 0 && ripple < 1 ? (1 - ripple) * 0.55 : 0 }} />
            <div style={{
              position: 'absolute', width: BADGE, height: BADGE, left: XC - BADGE / 2, top: YC - BADGE / 2, borderRadius: '50%', background: 'linear-gradient(180deg, #ffffff 0%, #f5f6f8 100%)',
              border: `0.5px solid ${LINE}`, boxSizing: 'border-box', boxShadow: `inset 0 0.5px 0 #fff, ${softShadow(8, { strength: 1 })}`, display: 'flex', alignItems: 'center', justifyContent: 'center',
              opacity: bp, transform: `scale(${badgeScale})`,
            }}>
              <svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={mixC(verified, '#1e293b', GO)} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3l7 3v5.5c0 4.3-3 7.7-7 9-4-1.3-7-4.7-7-9V6z" />
                <path d="M8.8 12.2l2.3 2.3 4.3-4.6" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - verified} />
              </svg>
            </div>
            <div style={{ position: 'absolute', left: XC - 60, width: 120, top: YC + BADGE / 2 + 7, textAlign: 'center', font: `600 6.4px ${MONO}`, letterSpacing: '0.12em', color: C.ink500, opacity: bp }}>
              TWO-STAGE VERIFIER
            </div>
            <Outcome t={t} at={0.75} y={YC - 26} ok head="ADMITTED" text="quoted from a verbatim span" />
            <Outcome t={t} at={0.8} y={YC + 4} ok={false} head="WITHHELD" text="no supporting span" />
          </div>

          <div style={{ position: 'absolute', left: 0, right: 0, top: 204, display: 'flex', justifyContent: 'center', whiteSpace: 'nowrap', opacity: capShow, transform: `translateY(${((1 - capShow) * 4).toFixed(2)}px)` }}>
            {CAP_WORDS.map((w, i) => {
              const q = clamp01((capInn - i * CAP_ST) / CAP_WIN);
              return <span key={i} style={{ font: `650 12px/1.25 ${FONT_UI}`, color: mixC(q, DIM, TXT), letterSpacing: (-0.012 - 0.02 * (1 - q)).toFixed(4) + 'em', marginRight: i === CAP_WORDS.length - 1 ? 0 : 4 }}>{w}</span>;
            })}
          </div>
        </DesignStage>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
