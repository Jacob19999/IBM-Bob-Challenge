// S10 · Clinical copilot — real recording R2 in a ScreenCard, then `draw-svg-trace`
// (demos/ui-entrance/draw-svg-trace/DrawSvgTrace.tsx) circles the cited source.
// Kept from the demo: crop marks grow from the four corners first (snappy, 2f stagger), then an ink line with a
// tapered three-dash pen head and a round nib runs the rounded rect (in-out cubic), closure = 2f to pure black and
// 6→11px, 6f fall-off, crop marks pop out; the trace then hands off to a thin outline; second use: a hand-drawn
// marker underline (18f out-cubic, pen head follows) under the key words. Changed: the target is the copilot's
// "Cited source · verbatim corpus span" box, the marker colour is the app's emergency orange, and a camera push
// toward the box comes first so the quoted span is readable.
// When R2 arrives: set CLIPS.R2 and adjust BOX/UL so they sit on the cited-source box at frames ≥ TRACE0.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { Stage, alpha } from '../fixtures/Look';
import { EASE, mix, ramp } from '../fixtures/Polish';
import { CARD_W, ScreenCard } from '../ScreenCard';
import { CLIPS, CLIP_START } from '../clips';
import { LOOK_LIGHT, LowerThird } from '../theme';
import { C } from '../tokens';

const DUR = 300;
// Placeholder camera over copilot-full.png (CSS px): content column, pan from the chat to the warnings
const PX = 370;
const PK = 1.356; // CSS → card px
const PY0 = 2540;
const PY1 = 3620;
// Cited-source box and the quote underline, in card content px
const BOX = { x: 130, y: 282, w: 640, h: 262 };
const RX = 14;
const UL = { x: 214, y: 356, w: 452 }; // under the cited source title
const UL_PATH = 'M4,14 C70,6 150,18 230,9 S290,10 300,8';
const CARD_X = (1920 - CARD_W) / 2;
const CARD_Y = 67;
const BAR = 46;
const PUSH0 = 140;
const TRACE0 = 172;
const TRACE1 = 208;
const PEN = 0.04;

const rrPoint = (u: number, x: number, y: number, w: number, h: number, r: number): [number, number] => {
  const sx = w - 2 * r, sy = h - 2 * r, arc = (Math.PI * r) / 2;
  const Ltot = 2 * sx + 2 * sy + 4 * arc;
  let s = (((u % 1) + 1) % 1) * Ltot;
  const segs: Array<[number, (k: number) => [number, number]]> = [
    [sx, (k) => [x + r + k * sx, y]],
    [arc, (k) => [x + w - r + r * Math.sin((k * Math.PI) / 2), y + r - r * Math.cos((k * Math.PI) / 2)]],
    [sy, (k) => [x + w, y + r + k * sy]],
    [arc, (k) => [x + w - r + r * Math.cos((k * Math.PI) / 2), y + h - r + r * Math.sin((k * Math.PI) / 2)]],
    [sx, (k) => [x + w - r - k * sx, y + h]],
    [arc, (k) => [x + r - r * Math.sin((k * Math.PI) / 2), y + h - r + r * Math.cos((k * Math.PI) / 2)]],
    [sy, (k) => [x, y + h - r - k * sy]],
    [arc, (k) => [x + r - r * Math.cos((k * Math.PI) / 2), y + r - r * Math.sin((k * Math.PI) / 2)]],
  ];
  for (const [len, f] of segs) {
    if (s <= len) return f(len > 0 ? s / len : 0);
    s -= len;
  }
  return [x + r, y];
};

const Trace: React.FC<{ frame: number }> = ({ frame }) => {
  const INK = C.ink900;
  const p = interpolate(frame, [TRACE0, TRACE1], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
  const flash = frame < TRACE1 + 2 ? ramp(frame, TRACE1, 2, EASE.linear) : 1 - ramp(frame, TRACE1 + 2, 6, EASE.out);
  const strokeW = 5 + flash * 5;
  const strokeColor = flash > 0.5 ? '#000000' : INK;
  const traceOp = 1 - ramp(frame, TRACE1 + 6, 10, EASE.linear);
  const ringOp = ramp(frame, TRACE1 + 6, 10, EASE.linear);
  const penOp = interpolate(p, [0, 0.02, 0.97, 0.995], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const [nx, ny] = rrPoint(p, 0, 0, BOX.w, BOX.h, RX);
  const marksIn = (k: number) => ramp(frame, TRACE0 - 14 + k * 2, 12, EASE.snappy);
  const marksPop = ramp(frame, TRACE1, 10, EASE.out);
  const marksOp = 1 - ramp(frame, TRACE1 + 2, 12, EASE.out);
  const up = interpolate(frame, [TRACE1 + 22, TRACE1 + 40], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const upenOp = interpolate(up, [0, 0.04, 0.92, 0.99], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  if (frame < TRACE0 - 14) return null;
  return (
    <>
      <div style={{ position: 'absolute', left: BOX.x - 4, top: BOX.y - 4, width: BOX.w + 8, height: BOX.h + 8, borderRadius: RX + 4, border: `3px solid ${alpha('#ea580c', 0.9)}`, boxSizing: 'border-box', opacity: ringOp }} />
      {marksOp > 0.001 && (
        <svg width={1600} height={900} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', opacity: marksOp }}>
          {[[BOX.x, BOX.y, -1, -1], [BOX.x + BOX.w, BOX.y, 1, -1], [BOX.x + BOX.w, BOX.y + BOX.h, 1, 1], [BOX.x, BOX.y + BOX.h, -1, 1]].map(([x, y, sx, sy], k) => {
            const t = marksIn(k);
            const off = 20 + 18 * marksPop;
            const len = 40 * t;
            const ox = x + sx * off, oy = y + sy * off;
            return (
              <g key={k} stroke={C.ink500} strokeWidth={2.5} strokeLinecap="round">
                <line x1={ox} y1={oy} x2={ox - sx * len} y2={oy} opacity={t} />
                <line x1={ox} y1={oy} x2={ox} y2={oy - sy * len} opacity={t} />
                <circle cx={ox} cy={oy} r={3.5} fill="#ea580c" stroke="none" opacity={t} />
              </g>
            );
          })}
        </svg>
      )}
      {traceOp > 0.001 && frame >= TRACE0 && (
        <svg width={BOX.w} height={BOX.h} style={{ position: 'absolute', left: BOX.x, top: BOX.y, overflow: 'visible', opacity: traceOp }}>
          <rect x={0} y={0} width={BOX.w} height={BOX.h} rx={RX} fill="none" stroke={strokeColor} strokeWidth={strokeW}
            pathLength={1} strokeDasharray="1" strokeDashoffset={1 - p} strokeLinecap="round" />
          {penOp > 0 && [{ len: PEN, w: 5.4 }, { len: PEN * 0.6, w: 7 }, { len: PEN * 0.28, w: 8.6 }].map(({ len, w }, k) => (
            <rect key={k} x={0} y={0} width={BOX.w} height={BOX.h} rx={RX} fill="none" stroke={INK} strokeWidth={w} opacity={penOp}
              pathLength={1} strokeDasharray={`${len} ${1 - len}`} strokeDashoffset={len - p} strokeLinecap="round" />
          ))}
          {penOp > 0 && (
            <g opacity={penOp}>
              <circle cx={nx + 1.5} cy={ny + 4} r={9} fill="rgba(11,27,45,0.16)" />
              <circle cx={nx} cy={ny} r={6.5} fill={INK} />
              <circle cx={nx - 2} cy={ny - 2.2} r={1.8} fill="rgba(255,255,255,0.4)" />
            </g>
          )}
        </svg>
      )}
      {up > 0.001 && (
        <svg width={UL.w} height={24} viewBox="0 0 300 24" preserveAspectRatio="none" style={{ position: 'absolute', left: UL.x, top: UL.y, overflow: 'visible' }}>
          <path d={UL_PATH} fill="none" stroke="#ea580c" strokeWidth={7} strokeLinecap="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - up} opacity={0.85} />
          {upenOp > 0 && <path d={UL_PATH} fill="none" stroke="#ea580c" strokeWidth={10} strokeLinecap="round" pathLength={1} strokeDasharray="0.06 0.94" strokeDashoffset={0.06 - up} opacity={upenOp} />}
        </svg>
      )}
    </>
  );
};

export const S10CopilotClip: React.FC = () => {
  const f = useCurrentFrame();
  const enter = ramp(f, 0, 24, EASE.snappy);
  const push = mix(1, 1.2, ramp(f, PUSH0, 30, EASE.smooth)) * (1 + 0.009 * ramp(f, 230, 70, EASE.smooth));
  // push toward the box centre (screen px)
  const ox = CARD_X + BOX.x + BOX.w / 2;
  const oy = CARD_Y + BAR + BOX.y + BOX.h / 2;
  const pu = ramp(f, PUSH0, 30, EASE.smooth);
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Stage look={LOOK_LIGHT} keyLight={{ x: 0.5, y: 0.05 }} />
      <div style={{ position: 'absolute', inset: 0, transform: `translate(${((960 - ox) * pu).toFixed(2)}px, ${((560 - oy) * pu).toFixed(2)}px) scale(${push.toFixed(5)})`, transformOrigin: `${ox}px ${oy}px` }}>
        <div style={{ position: 'absolute', left: CARD_X, top: CARD_Y, transform: `translateY(${mix(60, 0, enter).toFixed(2)}px)`, opacity: enter }}>
          <ScreenCard
            clip={CLIPS.R2}
            startFrom={CLIP_START.R2}
            url="burn-route.vercel.app/intake · Clinical copilot"
            label="R2 screen recording · copilot chat"
            placeholder={{ src: 'textures/copilot-full.png', texW: 1920, texH: 8424, x: PX, scale: (PK * 1920) / CARD_W, y0: PY0, y1: PY1, dur: PUSH0 }}
          >
            <Trace frame={f} />
          </ScreenCard>
        </div>
      </div>
      <LowerThird text="Every claim quoted from its source" at={TRACE1 + 4} until={DUR - 14} />
    </AbsoluteFill>
  );
};
