// S9 · Routing & transport — `cursor-flyover` (demos/camera/cursor-flyover/CursorFlyover.tsx).
// Kept from the demo: overview → four stops → pull back to an overview "family photo"; the cursor is the hand
// (leaves first, swift 16f on a light arc), the camera is the eye (starts 2f later, CAM_EASE 20f, ~8% hop out
// between stops, directional speed blur); the cursor aims for a beat, presses (scale 0.84, overshoot back) and
// leaves a ripple; every click gets an immediate on-screen response; cursor is constant 40px on screen.
// Changed: the world is the real receiving-center card (page capture receiving-center.png, 1088×941 CSS),
// and since a capture can't change state, the "response" is a nav-blue focus ring springing onto the block
// plus a mono callout — all four stay on screen for the final pull-back.
// Stop order follows the VO: capability → capacity → drive time (ground vs air) → air gate.
import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { EASE, SpeedBlur, bezier, mix, ramp, softShadow } from '../fixtures/Polish';
import { Stage, alpha, springAt } from '../fixtures/Look';
import { LOOK_LIGHT, LowerThird, MONO, MONO_ADV, SourceLine } from '../theme';

const ACC = '#1d4ed8';
const WW = 1088;
const WH = 941;

type Box = { x: number; y: number; w: number; h: number };
type Stop = { cam: { x: number; y: number; s: number }; click: { x: number; y: number }; box: Box; call: { x: number; y: number; text: string; alignRight?: boolean } };
const STOPS: Stop[] = [
  { cam: { x: 300, y: 150, s: 2.0 }, click: { x: 74, y: 166 }, box: { x: 33, y: 155, w: 322, h: 22 }, call: { x: 372, y: 153, text: 'CAPABILITY · ABA + pediatric' } },
  { cam: { x: 690, y: 290, s: 2.1 }, click: { x: 624, y: 377 }, box: { x: 548, y: 222, w: 250, h: 170 }, call: { x: 552, y: 186, text: 'BEDS · 1 open · via call-back' } },
  { cam: { x: 240, y: 300, s: 2.1 }, click: { x: 315, y: 261 }, box: { x: 28, y: 217, w: 392, h: 178 }, call: { x: 292, y: 344, text: 'ETA · ground 84 · air 81 min' } },
  { cam: { x: 544, y: 432, s: 1.72 }, click: { x: 197, y: 425 }, box: { x: 33, y: 407, w: 1021, h: 53 }, call: { x: 1040, y: 420, text: 'AIR GATE · must save ≥20 min', alignRight: true } },
];
const CAM0 = { x: WW / 2, y: WH / 2 + 10, s: 0.97 };
const LEG0 = 30;
const LEG = 58;
const legStart = (k: number) => LEG0 + k * LEG;
const clickAt = (k: number) => legStart(k) + 22;
const BACK = 264;
const CAM_EASE = bezier(0.55, 0, 0.18, 1);

const camAt = (f: number) => {
  let { x, y, s } = CAM0;
  s *= mix(0.94, 1, ramp(f, 0, 22, EASE.snappy));
  let hop = 0;
  for (let k = 0; k < 4; k++) {
    const u = ramp(f, legStart(k) + 2, 20, CAM_EASE);
    const to = STOPS[k].cam;
    x = mix(x, to.x, u); y = mix(y, to.y, u); s = mix(s, to.s, u);
    if (k > 0 && u > 0 && u < 1) hop = 0.08 * Math.sin(Math.PI * u);
  }
  const b = ramp(f, BACK, 24, EASE.smooth);
  x = mix(x, CAM0.x, b); y = mix(y, CAM0.y, b); s = mix(s, CAM0.s, b);
  s *= (1 - hop) * (1 + 0.012 * ramp(f, BACK + 24, 42, EASE.smooth));
  return { x, y, s };
};

const cursorAt = (f: number) => {
  let x = WW / 2 + 30, y = WH / 2 + 60;
  for (let k = 0; k < 4; k++) {
    const u = ramp(f, legStart(k), 16, EASE.swift);
    const to = STOPS[k].click;
    const dx = to.x - x, dy = to.y - y;
    const len = Math.max(1, Math.hypot(dx, dy));
    const bow = Math.sin(Math.PI * u) * Math.min(40, len * 0.12);
    const nx = mix(x, to.x, u) + (-dy / len) * bow;
    const ny = mix(y, to.y, u) + (dx / len) * bow;
    x = nx; y = ny;
  }
  return { x, y };
};

const Focus: React.FC<{ k: number; f: number }> = ({ k, f }) => {
  const st = STOPS[k];
  const c = clickAt(k) + 2;
  if (f < c) return null;
  const sp = springAt(f, c, { damping: 15, stiffness: 210 });
  const pad = 4 + 22 * (1 - sp);
  const flash = ramp(f, c, 3, EASE.out) * (1 - ramp(f, c + 3, 14, EASE.out));
  const { x, y, w, h } = st.box;
  const callIn = ramp(f, c + 4, 12, EASE.snappy);
  const chars = Math.min(st.call.text.length, Math.floor((f - c - 4) * 2.4 + 1));
  const cw = Math.round(st.call.text.length * 15 * MONO_ADV + 18);
  return (
    <>
      <div style={{
        position: 'absolute', left: x - pad, top: y - pad, width: w + pad * 2, height: h + pad * 2, borderRadius: 10,
        border: `2.2px solid ${alpha(ACC, Math.min(1, sp))}`, background: alpha(ACC, 0.05 + 0.08 * flash), boxSizing: 'border-box',
      }} />
      {f >= c + 4 && (
        <div style={{
          position: 'absolute', top: st.call.y, left: st.call.alignRight ? st.call.x - cw : st.call.x, width: cw, height: 26, borderRadius: 6,
          background: ACC, color: '#fff', font: `600 15px ${MONO}`, whiteSpace: 'pre', display: 'flex', alignItems: 'center', paddingLeft: 9, boxSizing: 'border-box',
          opacity: callIn, transform: `translateY(${((1 - callIn) * 5).toFixed(2)}px)`, boxShadow: `0 6px 14px -6px ${alpha('#0c1a5a', 0.5)}`,
        }}>
          {st.call.text.slice(0, Math.max(0, chars))}
        </div>
      )}
    </>
  );
};

const Cursor: React.FC<{ press: number }> = ({ press }) => (
  <svg viewBox="0 0 24 24" width={40} height={40} style={{
    position: 'absolute', left: -3, top: -2, overflow: 'visible',
    filter: 'drop-shadow(0 2px 2px rgba(12,26,58,0.35)) drop-shadow(0 8px 12px rgba(12,26,58,0.25))',
    transform: `scale(${(1 - 0.16 * press).toFixed(3)})`, transformOrigin: '3px 2px',
  }}>
    <path d="M4.5 2.5 L4.5 19.2 L8.9 15 L11.9 21.6 L14.9 20.3 L11.9 13.8 L18.2 13.4 Z" fill="#0d1324" stroke="#ffffff" strokeWidth={1.6} strokeLinejoin="round" />
  </svg>
);

export const S09RoutingFlyover: React.FC = () => {
  const frame = useCurrentFrame();
  const cam = camAt(frame);
  const scr = (f: number) => {
    const c = camAt(f);
    return { x: 960 - c.x * c.s, y: 540 - c.y * c.s };
  };
  const a = scr(frame + 0.5), b = scr(frame - 0.5);
  const cur = cursorAt(frame);
  const cx = 960 + (cur.x - cam.x) * cam.s;
  const cy = 540 + (cur.y - cam.y) * cam.s;
  let press = 0;
  let ripple = -1;
  for (let k = 0; k < 4; k++) {
    const pf = frame - clickAt(k);
    if (pf > -2 && pf < 8) press = Math.max(press, pf < 1 ? ramp(pf, -2, 3, EASE.swift) : 1 - ramp(pf, 1, 6, EASE.overshoot));
    if (pf >= 0 && pf < 18) ripple = pf / 18;
  }
  const intro = ramp(frame, 0, 14, EASE.out);
  const cursorOut = 1 - ramp(frame, BACK, 14, EASE.exit);
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Stage look={LOOK_LIGHT} keyLight={{ x: 0.5, y: -0.1 }} fill={{ x: 0.1, y: 1 }} />
      <SpeedBlur vx={a.x - b.x} vy={a.y - b.y} amount={0.09} max={8}>
        <div style={{
          position: 'absolute', left: 0, top: 0, width: WW, height: WH, transformOrigin: '0 0',
          transform: `translate(${(960 - cam.x * cam.s).toFixed(2)}px, ${(540 - cam.y * cam.s).toFixed(2)}px) scale(${cam.s.toFixed(5)})`,
          opacity: intro,
        }}>
          <div style={{ position: 'absolute', inset: 0, borderRadius: 18, overflow: 'hidden', background: '#fff', boxShadow: `0 0 0 1px rgba(11,27,45,0.08), ${softShadow(24, { color: '#0b1b2d', strength: 1.1 })}` }}>
            <Img src={staticFile('textures/receiving-center.png')} style={{ width: WW, height: WH, display: 'block' }} />
          </div>
          {STOPS.map((_, k) => <Focus key={k} k={k} f={frame} />)}
        </div>
      </SpeedBlur>
      {ripple >= 0 && (
        <div style={{
          position: 'absolute', left: cx - 40, top: cy - 40, width: 80, height: 80, borderRadius: 40,
          border: `3px solid ${alpha(ACC, (1 - ripple) * 0.9)}`, background: alpha(ACC, (1 - ripple) * 0.12),
          transform: `scale(${(0.3 + EASE.out(ripple) * 1.2).toFixed(3)})`,
        }} />
      )}
      <div style={{ position: 'absolute', left: cx, top: cy, opacity: intro * cursorOut }}>
        <Cursor press={press} />
      </div>
      <SourceLine text="Demo case · bed counts simulated" dark={false} at={20} plate bottom={44} />
      <LowerThird text="Ground vs air · live NOAA weather gate" at={150} until={318} />
    </AbsoluteFill>
  );
};
