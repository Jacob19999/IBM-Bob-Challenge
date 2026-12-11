// S18 · Lockup — `logo-shrink-wordmark-lockup` (demos/outro/logo-shrink-wordmark-lockup/LogoShrinkWordmarkLockup.tsx).
// Kept from the demo (timeline in normalised t over 132 f, design px ×4): a cut ring (two arcs −32°→122° and +180°)
// collapses 5.4→1 (inOutCubic 0.02–0.28) with a 6% brake overshoot (0.26–0.37) while spinning −150° (outCubic); the gap
// heals into a solid O (0.10–0.28) and the mark crossfades in on the brake (0.24–0.32) together with one thin shockwave
// (0.28–0.46); two scaled ghost trails only while it is fast; a halo collapsing with the ring; the icon slides aside
// (0.34–0.47) so the group centres; wordmark letters stagger in left to right from 0.46 (opacity, 8 px slide, 2.5 px focus
// blur); the motto fades in late (0.72–0.84) and rises 3 px.
// Changed: BurnRoute colours on the daylight stage — the ring and halo are emergency orange, the mark is the app's own logo
// (ink tile, orange flame, white pulse line, from apps/web/public/burnroute-logo.svg), the wordmark is IBM Plex Sans 700
// "Burn" ink + "Route" orange; after the demo's 132 f the URL and the not-for-clinical-use line settle and the poster holds.
// Lead-in (before S18_LOCK): the narration's three short phrases set as a centred stack, each landing on its spoken word
// (key word in the colour the film used for it: route blue, fluids orange, confirmed-bed green), then clearing upward
// with a blur just before the ring collapse starts.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../fixtures/Motion';
import { EASE, Grain, ramp } from '../fixtures/Polish';
import { Stage } from '../fixtures/Look';
import { LOOK_LIGHT } from '../theme';
import { C, FONT_DISPLAY, FONT_UI } from '../tokens';
import { S18_LOCK, voWordFrame } from '../vo';

const L = LOOK_LIGHT;
const T_LEN = 132;
const K = 4; // design px → screen px
const ICON = 30 * K;
const MARK = 32 * K;
const GAP = 9 * K;
const WORD = 'BurnRoute';
const STAGGER = (0.7 - 0.46) / WORD.length;
const DT = 1 / (T_LEN - 1);
const CY = 500;

const arcPath = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const p = (a: number) => [cx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180)];
  const [x0, y0] = p(a0);
  const [x1, y1] = p(a1);
  return `M${x0.toFixed(2)},${y0.toFixed(2)} A${r},${r} 0 ${Math.abs(a1 - a0) > 180 ? 1 : 0} 1 ${x1.toFixed(2)},${y1.toFixed(2)}`;
};
const Arcs: React.FC<{ col: string; w: number; blur: number; opacity: number }> = ({ col, w, blur, opacity }) => (
  <g opacity={opacity}>
    {[[-32, 122], [148, 302]].map(([b0, b1], i) => (
      <path key={i} d={arcPath(15, 15, 10.5, b0, b1)} fill="none" stroke={col} strokeWidth={w} strokeLinecap="round" style={blur ? { filter: `blur(${blur}px)` } : undefined} />
    ))}
  </g>
);

const scaleAt = (t: number) => lerp(seg(t, 0.02, 0.28, E.inOutCubic), 5.4, 1) * (1 + Math.sin(seg(t, 0.26, 0.37) * Math.PI) * 0.06);
const spinAt = (t: number) => -150 * seg(t, 0, 0.3, E.outCubic);

// BurnRoute mark (from burnroute-logo.svg, the 72×72 tile at x 4, y 12)
const Mark: React.FC<{ size: number; opacity: number }> = ({ size, opacity }) => (
  <svg width={size} height={size} viewBox="4 12 72 72" style={{ position: 'absolute', left: (ICON - size) / 2, top: (ICON - size) / 2, opacity, overflow: 'visible', filter: 'drop-shadow(0 10px 18px rgba(11,27,45,0.22))' }}>
    <rect x="4" y="12" width="72" height="72" rx="18" fill="#0B1B2D" />
    <path d="M40 24C40 24 53 35.5 53 48C53 55.18 47.18 61 40 61C32.82 61 27 55.18 27 48C27 42.5 29.9 37.8 33.6 34.4C33.4 37.9 35.2 40.3 37.8 41.2C36.9 35.5 38.2 29.2 40 24Z" fill="#EA580C" />
    <path d="M16 68H29L34 59L40 73L46 62L50 68H64" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </svg>
);

const PHRASES = [
  { pre: 'The right ', key: 'center.', col: '#1d4ed8', word: 0 },
  { pre: 'The right ', key: 'fluids.', col: '#ea580c', word: 3 },
  { pre: 'A confirmed ', key: 'bed.', col: '#059669', word: 6 },
];
const EXIT = S18_LOCK - 8;

const LeadIn: React.FC<{ f: number }> = ({ f }) => {
  if (f >= S18_LOCK + 2) return null;
  const out = ramp(f, EXIT, 10, EASE.exit);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 540 - 142, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14,
      opacity: 1 - out, transform: `translateY(${(-24 * out).toFixed(2)}px)`, filter: out > 0.001 ? `blur(${(8 * out).toFixed(2)}px)` : undefined }}>
      {PHRASES.map((p, i) => {
        const k = ramp(f, voWordFrame('S18', p.word) - 3, 14, EASE.out);
        return (
          <div key={i} style={{ fontFamily: FONT_DISPLAY, fontSize: 76, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.12, color: C.ink900,
            opacity: k, transform: `translateY(${((1 - k) * 18).toFixed(2)}px)`, filter: k < 0.999 ? `blur(${((1 - k) * 6).toFixed(2)}px)` : undefined }}>
            {p.pre}<span style={{ color: p.col }}>{p.key}</span>
          </div>
        );
      })}
    </div>
  );
};

export const S18Lockup: React.FC = () => {
  const f0 = useCurrentFrame();
  const f = Math.max(0, f0 - S18_LOCK); // lockup clock
  const lockIn = ramp(f0, S18_LOCK - 2, 6, EASE.out);
  const t = Math.min(1, f / (T_LEN - 1));
  const s = scaleAt(t);
  const spin = spinAt(t);
  const shift = seg(t, 0.34, 0.47, E.inOutCubic);
  const heal = seg(t, 0.1, 0.28, E.inOutQuad);
  const markIn = seg(t, 0.24, 0.32, E.inOutQuad);
  const trail = Math.min(1, Math.abs(scaleAt(t) - scaleAt(t - DT)) / 0.35);
  const wave = seg(t, 0.28, 0.46, E.outCubic);
  const haloR = lerp(seg(t, 0.02, 0.3, E.inOutCubic), 150, 34) * K;
  const haloA = 0.5 - 0.32 * seg(t, 0.3, 0.5, E.outCubic);
  const motto = seg(t, 0.72, 0.84, E.outQuad);
  const url = ramp(f, 140, 16, EASE.out);
  const note = ramp(f, 154, 16, EASE.out);

  const icon = (sc: number, rot: number, opacity: number, ghost = false) => (
    <div style={{ position: 'absolute', left: 0, top: 0, width: ICON, height: ICON, transform: `scale(${sc})`, opacity }}>
      <svg viewBox="0 0 30 30" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', transform: `rotate(${rot}deg)` }}>
        <Arcs col="rgba(234,88,12,0.45)" w={6.5} blur={2.5} opacity={1 - heal} />
        {!ghost && <Arcs col={heal > 0.5 ? '#0b1b2d' : '#ea580c'} w={3.4} blur={0} opacity={(1 - heal * 0.75) * (1 - markIn)} />}
        {!ghost && <circle cx={15} cy={15} r={10.5} fill="none" stroke="#0b1b2d" strokeWidth={5.5} opacity={heal * (1 - markIn)} />}
      </svg>
      {!ghost && markIn > 0 && <Mark size={MARK} opacity={markIn} />}
    </div>
  );

  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Stage look={L} keyLight={{ x: 0.5, y: 0.2 }} fill={null} vignette={0.12} grain={0} />
      <LeadIn f={f0} />
      <AbsoluteFill style={{ opacity: lockIn }}>
      {/* halo collapsing with the ring (orange on daylight) */}
      <div style={{
        position: 'absolute', left: 960 - haloR, top: CY - haloR, width: haloR * 2, height: haloR * 2, borderRadius: '50%', opacity: haloA,
        background: 'radial-gradient(circle, rgba(234,88,12,0.22) 0%, rgba(234,88,12,0.07) 38%, rgba(234,88,12,0) 70%)',
      }} />
      {wave > 0 && wave < 1 && (
        <div style={{
          position: 'absolute', left: 960 - lerp(wave, 16, 70) * K, top: CY - lerp(wave, 16, 70) * K, width: lerp(wave, 32, 140) * K, height: lerp(wave, 32, 140) * K,
          borderRadius: '50%', boxSizing: 'border-box', border: `${lerp(wave, 0.9, 0.25) * K}px solid rgba(234,88,12,${(0.5 * (1 - wave)).toFixed(3)})`,
        }} />
      )}

      {/* lockup row: icon + wordmark; translateX goes from "icon centred" to "group centred" (−50% of the row) */}
      <div style={{
        position: 'absolute', left: 960, top: CY - ICON / 2, height: ICON, display: 'flex', alignItems: 'center', gap: GAP, whiteSpace: 'nowrap',
        transform: `translateX(calc(${(-ICON / 2) * (1 - shift)}px + ${(-50 * shift).toFixed(3)}%))`,
      }}>
        <div style={{ position: 'relative', width: ICON, height: ICON, flex: 'none' }}>
          {trail > 0.02 && icon(scaleAt(t - 2 * DT), spinAt(t - 2 * DT), 0.16 * trail, true)}
          {trail > 0.02 && icon(scaleAt(t - DT), spinAt(t - DT), 0.3 * trail, true)}
          {icon(s, spin, 1)}
        </div>
        <div style={{ display: 'flex', fontFamily: FONT_DISPLAY, fontSize: 22 * K, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1 }}>
          {[...WORD].map((ch, i) => {
            const lk = seg(t, 0.46 + i * STAGGER, 0.46 + i * STAGGER + 0.1, E.outCubic);
            return (
              <span key={i} style={{
                color: i >= 4 ? C.emergency : C.ink900, opacity: lk, whiteSpace: 'pre',
                transform: `translateX(${lerp(lk, 8 * K, 0)}px)`, filter: lk < 0.999 ? `blur(${lerp(lk, 2.5 * K, 0).toFixed(2)}px)` : undefined,
              }}>{ch}</span>
            );
          })}
        </div>
      </div>

      {/* motto */}
      <div style={{
        position: 'absolute', left: 0, right: 0, top: CY + 34 * K - 8, textAlign: 'center', color: C.emergency, fontFamily: FONT_UI,
        fontSize: 40, fontWeight: 650, letterSpacing: '0.2em', opacity: motto, transform: `translateY(${lerp(seg(t, 0.72, 0.86, E.outCubic), 12, 0)}px)`,
      }}>
        READY WHEN SECONDS MATTER
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: CY + 34 * K + 70, textAlign: 'center', fontFamily: FONT_UI, fontSize: 38, fontWeight: 600, color: C.ink700, opacity: url, transform: `translateY(${((1 - url) * 10).toFixed(2)}px)` }}>
        burn-route.vercel.app
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 64, textAlign: 'center', fontFamily: FONT_UI, fontSize: 26, fontWeight: 500, color: C.ink500, opacity: note }}>
        Demo build · synthetic data · not for clinical use
      </div>
      </AbsoluteFill>
      <Grain opacity={0.035} blend="overlay" />
    </AbsoluteFill>
  );
};
