// S13 · Transfer packet — `document-typewriter-reveal`
// (demos/ui-entrance/document-typewriter-reveal/DocumentTypewriterReveal.tsx).
// Kept from the demo: the real page writes itself two blocks at a time (a paper-coloured cover anchored right
// narrows over 9f, bezier(0.4,0,0.6,1), cue = 8 + 4.4·group), exactly one caret rides the newest reveal front;
// a monotone-Hermite 3D camera starts as an oblique close-up (zoom 1.45, rotY −16°) on the heading and pulls back
// to the whole window, then tilts slightly and lifts to make room for a closing line that rises word by word;
// floating window with rounded corners, hairline edge, backlight and a long drop shadow; 0.4% hold push.
// Changed: the page is the real transfer-paperwork audit (page capture transfer-audit.png, texture px); covers
// use each card's sampled background; the status pills pop when their row is written, and the two
// clinician-confirm fields get an amber outline drawn on them that stays (the "stay outlined" beat).
import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { EASE, ramp } from '../fixtures/Polish';
import { Stage, TextReveal, alpha } from '../fixtures/Look';
import { LOOK_LIGHT } from '../theme';
import { C, FONT_UI } from '../tokens';

const PAGE_W = 2176;
const PAGE_H = 1006;
const W = '#ffffff';
const G = 'rgb(247,254,251)';
const A = 'rgb(255,253,247)';
const CARET = '#1d4ed8';
const AMBER = '#d97706';

type Block = { x: number; y: number; w: number; h: number; bg: string };
const b = (x: number, y: number, w: number, h: number, bg: string): Block => ({ x, y, w, h, bg });
// groups write together (left/right columns in parallel)
const GROUPS: Block[][] = [
  [b(50, 50, 705, 32, W), b(1316, 52, 810, 72, W)],
  [b(50, 90, 865, 32, W)],
  [b(76, 175, 420, 34, G), b(1122, 175, 370, 34, G)],
  [b(76, 224, 146, 34, G), b(1122, 224, 294, 34, G)],
  [b(76, 268, 686, 42, G), b(1122, 268, 555, 42, G)],
  [b(76, 375, 312, 34, G), b(1122, 375, 428, 34, G)],
  [b(76, 423, 676, 34, G), b(1122, 423, 680, 34, G)],
  [b(76, 466, 534, 46, G), b(1122, 470, 470, 32, G)],
  [b(76, 573, 468, 34, G), b(1122, 573, 536, 34, A)],
  [b(76, 621, 550, 34, G), b(1122, 621, 920, 72, A)],
  [b(76, 668, 430, 32, G), b(1122, 702, 928, 44, A)],
  [b(76, 809, 404, 34, A)],
  [b(76, 857, 836, 34, A)],
  [b(76, 904, 468, 32, A)],
];
const cueFor = (g: number) => 8 + g * 4.4;
const WIPE = 9;
const REVEAL_EASE = Easing.bezier(0.4, 0, 0.6, 1);
// status pills, revealed after their row's value group
const PILLS: (Block & { after: number })[] = [
  { ...b(950, 166, 108, 52, G), after: 3 }, { ...b(1996, 166, 108, 52, G), after: 3 },
  { ...b(950, 364, 108, 52, G), after: 6 }, { ...b(1996, 364, 108, 52, G), after: 6 },
  { ...b(950, 564, 108, 52, G), after: 9 }, { ...b(1978, 562, 126, 56, A), after: 9 },
  { ...b(932, 798, 126, 56, A), after: 12 },
];
const CONFIRM_CARDS = [
  { x: 1098, y: 548, w: 1026, h: 214, at: 84 },
  { x: 52, y: 782, w: 1026, h: 172, at: 92 },
];

type Cam = { cx: number; cy: number; zoom: number; rotX: number; rotY: number; sx: number; sy: number };
const ANCHORS: (Cam & { frame: number })[] = [
  { frame: 0, cx: 640, cy: 220, zoom: 1.45, rotX: 7, rotY: -16, sx: 0, sy: 0 },
  { frame: 26, cx: 820, cy: 330, zoom: 1.15, rotX: 5, rotY: -11, sx: 0, sy: 0 },
  { frame: 70, cx: 1088, cy: 503, zoom: 0.78, rotX: 3, rotY: -5, sx: 0, sy: -10 },
  { frame: 112, cx: 1088, cy: 503, zoom: 0.7, rotX: 8, rotY: -3, sx: 0, sy: -76 },
  { frame: 180, cx: 1088, cy: 503, zoom: 0.703, rotX: 8, rotY: -3, sx: 0, sy: -78 },
];
const PARAMS: (keyof Cam)[] = ['cx', 'cy', 'zoom', 'rotX', 'rotY', 'sx', 'sy'];
const hermite = (xs: number[], ys: number[]) => {
  const n = xs.length;
  const d = xs.slice(0, -1).map((x, i) => (ys[i + 1] - ys[i]) / (xs[i + 1] - x));
  const m = xs.map((_, i) => (i === 0 || i === n - 1 ? 0 : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], c = m[i + 1] / d[i], h = a * a + c * c;
    if (h > 9) { const k = 3 / Math.sqrt(h); m[i] = k * a * d[i]; m[i + 1] = k * c * d[i]; }
  }
  return (x: number) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
};
const CURVES = Object.fromEntries(PARAMS.map((p) => [p, hermite(ANCHORS.map((k) => k.frame), ANCHORS.map((k) => k[p]))])) as Record<keyof Cam, (x: number) => number>;
const camAt = (f: number): Cam => Object.fromEntries(PARAMS.map((p) => [p, CURVES[p](f)])) as Cam;
const PERSP = 2200;

export const S13TransferPacket: React.FC = () => {
  const frame = useCurrentFrame();
  const cam = camAt(frame);
  // one caret: the newest block still being written (last block of the newest active group)
  let caret: Block | null = null;
  let caretCue = 0;
  GROUPS.forEach((g, gi) => {
    const cue = cueFor(gi);
    if (frame >= cue && frame <= cue + WIPE + 2) { caret = g[g.length - 1]; caretCue = cue; }
  });
  const idleBlink = frame < cueFor(0) ? (Math.floor(frame / 4) % 2 === 0 ? 1 : 0.25) : 0;
  const tagIn = ramp(frame, 104, 20, EASE.out);

  return (
    <AbsoluteFill style={{ fontFamily: FONT_UI, overflow: 'hidden' }}>
      <Stage look={LOOK_LIGHT} keyLight={{ x: 0.5, y: 0.02 }} fill={{ x: 0.88, y: 0.95 }} />
      <AbsoluteFill style={{ transform: `translate(${cam.sx.toFixed(2)}px, ${cam.sy.toFixed(2)}px)` }}>
        <div style={{ position: 'absolute', inset: 0, perspective: `${(PERSP * cam.zoom).toFixed(2)}px`, perspectiveOrigin: '960px 540px' }}>
          <div style={{
            position: 'absolute', width: PAGE_W, height: PAGE_H, zoom: cam.zoom,
            transform: `translate(${(960 / cam.zoom - cam.cx).toFixed(3)}px, ${(540 / cam.zoom - cam.cy).toFixed(3)}px) rotateY(${cam.rotY.toFixed(3)}deg) rotateX(${cam.rotX.toFixed(3)}deg)`,
            transformOrigin: `${cam.cx.toFixed(2)}px ${cam.cy.toFixed(2)}px`, transformStyle: 'preserve-3d',
          }}>
            <div style={{
              position: 'absolute', left: -260, top: -220, width: PAGE_W + 520, height: PAGE_H + 440, pointerEvents: 'none',
              background: `radial-gradient(ellipse 50% 50% at 50% 50%, ${alpha('#1d4ed8', 0.12)} 0%, ${alpha('#ea580c', 0.05)} 55%, transparent 72%)`,
              transform: 'translateZ(-40px)',
            }} />
            <div style={{
              position: 'absolute', left: 0, top: 0, width: PAGE_W, height: PAGE_H, borderRadius: 30, overflow: 'hidden', background: W,
              boxShadow: `0 0 0 2px ${alpha('#0b1b2d', 0.06)}, 0 70px 160px -30px ${alpha('#0b1b2d', 0.35)}, 0 20px 60px ${alpha('#0b1b2d', 0.14)}`,
            }}>
              <Img src={staticFile('textures/transfer-audit.png')} style={{ position: 'absolute', width: PAGE_W, height: PAGE_H }} />
              {PILLS.map((p, i) => {
                const at = cueFor(p.after) + WIPE + 2;
                const o = 1 - ramp(frame, at, 5, EASE.out);
                const ring = ramp(frame, at, 14, EASE.out);
                return (
                  <React.Fragment key={`p${i}`}>
                    {o > 0 && <div style={{ position: 'absolute', left: p.x, top: p.y, width: p.w, height: p.h, background: p.bg, opacity: o }} />}
                    {frame >= at && ring < 1 && (
                      <div style={{ position: 'absolute', left: p.x + 4, top: p.y + 4, width: p.w - 8, height: p.h - 8, borderRadius: 22, border: `3px solid ${alpha(p.bg === A ? AMBER : '#059669', (1 - ring) * 0.8)}`, transform: `scale(${(1 + ring * 0.35).toFixed(3)})` }} />
                    )}
                  </React.Fragment>
                );
              })}
              {GROUPS.map((g, gi) => {
                const cue = cueFor(gi);
                const coverT = interpolate(frame, [cue, cue + WIPE], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: REVEAL_EASE });
                if (coverT <= 0) return null;
                return g.map((p, k) => (
                  <div key={`${gi}-${k}`} style={{ position: 'absolute', left: p.x - 4, top: p.y, width: p.w + 12, height: p.h, overflow: 'hidden' }}>
                    <div style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: `${coverT * 100}%`, background: p.bg }} />
                  </div>
                ));
              })}
              {caret && (() => {
                const p = caret as Block;
                const coverT = interpolate(frame, [caretCue, caretCue + WIPE], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: REVEAL_EASE });
                const x = p.x - 4 + (p.w + 12) * (1 - coverT);
                const h = Math.min(38, p.h - 2);
                return (
                  <div style={{
                    position: 'absolute', left: Math.min(x, p.x + p.w + 6), top: p.y + (p.h - h) / 2, width: 4, height: h, background: CARET, borderRadius: 2,
                    boxShadow: `0 0 10px ${alpha(CARET, 0.55)}`,
                    opacity: coverT > 0 ? 1 : interpolate(frame, [caretCue + WIPE, caretCue + WIPE + 2], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
                  }} />
                );
              })()}
              {idleBlink > 0 && <div style={{ position: 'absolute', left: 46, top: 50, width: 4, height: 32, background: CARET, borderRadius: 2, opacity: idleBlink }} />}
              {CONFIRM_CARDS.map((c, i) => {
                const draw = interpolate(frame, [c.at, c.at + 16], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.3, 0, 0.2, 1) });
                if (draw <= 0) return null;
                const breathe = 0.75 + 0.25 * Math.sin((frame - c.at) / 9);
                return (
                  <svg key={`c${i}`} width={c.w + 16} height={c.h + 16} style={{ position: 'absolute', left: c.x - 8, top: c.y - 8, overflow: 'visible' }}>
                    <rect x={3} y={3} width={c.w + 10} height={c.h + 10} rx={30} fill="none" stroke={AMBER} strokeWidth={5} strokeDasharray="18 12"
                      opacity={draw >= 1 ? breathe : 1} style={{ clipPath: `inset(0 ${((1 - draw) * 100).toFixed(2)}% 0 0)` }} />
                  </svg>
                );
              })}
            </div>
          </div>
        </div>
      </AbsoluteFill>
      <div style={{ position: 'absolute', left: 200, top: 900, display: 'flex', alignItems: 'baseline', fontSize: 72, fontWeight: 760, letterSpacing: '-0.025em', color: C.ink900, opacity: tagIn > 0 ? 1 : 0 }}>
        <TextReveal text="Ready for" by="word" variant="rise" start={104} each={16} gap={3} />
        <TextReveal text="clinician sign-off." by="word" variant="rise" start={112} each={16} gap={3} style={{ color: C.emergency, marginLeft: '0.26em' }} />
      </div>
    </AbsoluteFill>
  );
};
