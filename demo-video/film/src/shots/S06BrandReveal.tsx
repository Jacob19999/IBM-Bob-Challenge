// S6 · Brand reveal — `letterspace-materialize` (demos/opening/letterspace-materialize/LetterspaceMaterialize.tsx).
// Kept: single-line skeleton glyphs at wide tracking, every letter starts and finishes on the same frame
// (pathLength-normalised), pre-glow over the last 30% then a crystallising flash that falls off.
// Changed: the dusk-lake backdrop becomes the film's "night shift → clinical daylight" flip — when the
// strokes close, a circular daylight reveal opens from the wordmark (whole-frame impact #1), "Burn" strokes
// turn from white to ink, "Route" stays emergency orange (the app's two-tone wordmark). Hold ≥ 30 f.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { EASE, bezier, ramp } from '../fixtures/Polish';
import { Stage } from '../fixtures/Look';
import { LOOK_DARK, LOOK_LIGHT } from '../theme';
import { C, FONT_UI } from '../tokens';

// 64-high glyph boxes: baseline 59, x-height 22, cap/ascender 5. Stroke order = draw order.
const GLYPHS: Record<string, { w: number; d: string }> = {
  B: { w: 44, d: 'M 6 59 L 6 5 L 23 5 C 33 5, 37 10, 37 17.5 C 37 25, 32 30.5, 23 30.5 L 6 30.5 M 23 30.5 C 34 30.5, 39 37, 39 44.5 C 39 53, 33 59, 23 59 L 6 59' },
  R: { w: 44, d: 'M 6 59 L 6 5 L 24 5 C 34 5, 39 11, 39 19 C 39 27, 33 32.5, 24 32.5 L 6 32.5 M 23 32.5 L 40 59' },
  u: { w: 41, d: 'M 5 22 L 5 44 C 5 54, 11 59, 20.5 59 C 30 59, 36 53, 36 43 M 36 22 L 36 59' },
  r: { w: 28, d: 'M 5 22 L 5 59 M 5 38 C 5 27, 13 22, 24 23' },
  n: { w: 41, d: 'M 5 22 L 5 59 M 5 38 C 5 27, 12 22, 20.5 22 C 30 22, 36 27, 36 37 L 36 59' },
  o: { w: 46, d: 'M 23 22 A 18.5 18.5 0 0 0 23 59 A 18.5 18.5 0 0 0 23 22' },
  t: { w: 26, d: 'M 12 8 L 12 59 M 3 22 L 23 22' },
  e: { w: 46, d: 'M 4.5 40.5 L 41.5 40.5 A 18.5 18.5 0 1 0 37.2 52.4' },
};
const WORD = 'BurnRoute';
const ORANGE_FROM = 4; // "Route"
const GLYPH_SCALE = 2.05;
const GLYPH_H = 64 * GLYPH_SCALE;
const TRACK = 34;
const START = 14;
const DUR = 52;
const FLIP = START + DUR; // strokes close → daylight opens
const MARK_Y = 470;
const strokeEase = bezier(0.5, 0, 0.3, 1);

const mixRgb = (a: number[], b: number[], t: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;

const Word: React.FC<{ e: number; glowAmt: number; day: number }> = ({ e, glowAmt, day }) => (
  <div style={{ display: 'flex', gap: TRACK, alignItems: 'center' }}>
    {WORD.split('').map((ch, li) => {
      const g = GLYPHS[ch];
      const orange = li >= ORANGE_FROM;
      const stroke = orange ? mixRgb([251, 146, 60], [234, 88, 12], day) : mixRgb([241, 245, 249], [11, 27, 45], day);
      const glowC = orange ? '234,88,12' : day > 0.5 ? '29,78,216' : '241,245,249';
      return (
        <svg key={li} width={g.w * GLYPH_SCALE} height={GLYPH_H} viewBox={`0 0 ${g.w} 64`} style={{ overflow: 'visible', display: 'block' }}>
          {e > 0 && (
            <path d={g.d} fill="none" stroke={stroke} strokeWidth={7 / GLYPH_SCALE} strokeLinecap="round" strokeLinejoin="round"
              pathLength={1} strokeDasharray={1} strokeDashoffset={1 - e}
              style={{ filter: `drop-shadow(0 0 ${((5 + glowAmt * 12) / GLYPH_SCALE).toFixed(2)}px rgba(${glowC},${(0.25 + glowAmt * 0.4).toFixed(2)}))` }} />
          )}
        </svg>
      );
    })}
  </div>
);

export const S06BrandReveal: React.FC = () => {
  const frame = useCurrentFrame();
  const e = ramp(frame, START, DUR, strokeEase);
  const rise = ramp(frame, START + DUR * 0.7, DUR * 0.3, EASE.swift);
  const fall = 1 - ramp(frame, FLIP, 16, EASE.out);
  const glowAmt = e >= 1 ? fall : rise;

  // Daylight reveal: a circle from the wordmark centre, snappy, ~14 f; then a slow settle.
  const open = ramp(frame, FLIP - 2, 16, EASE.snappy);
  const radius = open * 1500;
  const day = ramp(frame, FLIP, 12, EASE.out);
  const hit = ramp(frame, FLIP - 2, 4, EASE.out) * (1 - ramp(frame, FLIP + 2, 14, EASE.out)); // soft white bloom on the hit
  const sub = ramp(frame, FLIP + 12, 18, EASE.snappy);
  const push = 1 + 0.03 * ramp(frame, 0, 180, EASE.smooth);

  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Stage look={LOOK_DARK} keyLight={{ x: 0.5, y: 0.35 }} fill={null} intensity={0.4} vignette={0.6} />
      <div style={{ position: 'absolute', inset: 0, clipPath: `circle(${radius.toFixed(1)}px at 960px ${MARK_Y}px)` }}>
        <Stage look={LOOK_LIGHT} keyLight={{ x: 0.5, y: 0.1 }} fill={{ x: 0.85, y: 0.95 }} />
      </div>
      <AbsoluteFill style={{ opacity: hit * 0.7, background: `radial-gradient(ellipse 60% 50% at 50% ${MARK_Y / 10.8}%, rgba(255,250,240,1), rgba(255,250,240,0) 70%)` }} />
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${push.toFixed(4)})`, transformOrigin: `50% ${MARK_Y}px` }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: MARK_Y - GLYPH_H / 2, height: GLYPH_H, display: 'flex', justifyContent: 'center' }}>
          <Word e={e} glowAmt={glowAmt} day={day} />
        </div>
        <div style={{
          position: 'absolute', left: 0, right: 0, top: MARK_Y + GLYPH_H / 2 + 56, textAlign: 'center', fontFamily: FONT_UI, fontSize: 44, fontWeight: 500,
          color: C.ink500, letterSpacing: `${(0.02 + (1 - sub) * 0.2).toFixed(3)}em`, opacity: sub, transform: `translateY(${((1 - sub) * 16).toFixed(2)}px)`,
        }}>
          Burn transfer, <span style={{ color: C.ink900, fontWeight: 650 }}>verified.</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};
