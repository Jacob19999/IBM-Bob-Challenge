// S14 · Stale bed counts — `freeze-annotate` (demos/rhythm/speed-ramp-freeze/FreezeAnnotateReal.tsx).
// Kept from the demo: the subject is already moving on frame 1; the freeze is an instant cut to slope 0 (no ease-in) with a
// 3–4 f shutter flash, four viewfinder brackets springing in (damping 16, stiffness 260) and the LIVE chip switching to
// ❚❚ PAUSED; the target is lifted (−16 px, ×1.03, deeper shadow) while everything else fades and desaturates; one
// marker stroke draws a superellipse loop (1.08 turns, radius closing 4%, not closed, feTurbulence wobble) in 10 f, then
// an arrow shaft 6 f + head 3 f, a bold annotation rising word by word, a hand underline, a signature line; ink fades and a
// comment pin is left on the target; the thaw starts with an ease-in (smootherstep) and moves on.
// Changed: the subject is the real receiving-center card (page capture receiving-center.png, the state before the call);
// the motion is a camera pan along its metrics row rather than a card rail; the marker is the app's nav blue; the
// signature is the cited statistic; after the thaw the camera lands on the real "Re-check beds (Call)" button and a cursor
// presses it, with the ring pulse that S15 opens on.
import React, { useId } from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { EASE, Grain, SpeedBlur, mix, ramp, velocity } from '../fixtures/Polish';
import { Stage, TextReveal, alpha, springAt } from '../fixtures/Look';
import { LOOK_LIGHT, LowerThird, MONO, SourceLine } from '../theme';
import { FONT_UI } from '../tokens';

const L = LOOK_LIGHT;
const INK = '#1d4ed8';
const TEX = 'textures/receiving-center.png';
const W = 1088;
const H = 941;
// capacity column and the re-check button, card CSS px (same capture S9 uses)
const COL = { x: 546, y: 222, w: 186, h: 172 };
const BTN = { x: 624, y: 377 };

const FREEZE = 50;
const THAW = 186;
const LAND = 212;
const CLICK = 232;
const smoother = (t: number) => t * t * t * (t * (6 * t - 15) + 10);

const camAt = (f: number) => {
  if (f <= FREEZE) return { cx: mix(420, 673, Math.max(0, f) / FREEZE), cy: 300, s: 2.0 };
  if (f <= THAW) return { cx: 673, cy: 300, s: 2.0 };
  const t = smoother(Math.min(1, (f - THAW) / (LAND - THAW)));
  return { cx: mix(673, BTN.x, t), cy: mix(300, BTN.y - 40, t), s: mix(2.0, 2.6, t) };
};
const toScreen = (f: number, x: number, y: number) => {
  const c = camAt(f);
  return { x: 960 + (x - c.cx) * c.s, y: 540 + (y - c.cy) * c.s };
};

// marker loop around the capacity column at the freeze
const CX = 960 + (COL.x + COL.w / 2 - 673) * 2;
const CY = 540 + (COL.y + COL.h / 2 - 300) * 2 - 16;
const RX = 1.16 * COL.w;
const RY = 1.2 * COL.h;
const loopPath = (() => {
  const N = 140;
  const a0 = -2.3;
  const pts: string[] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const a = a0 + u * Math.PI * 2 * 1.08;
    const k = 1 - 0.04 * u;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    pts.push(`${(CX + Math.sign(c) * Math.pow(Math.abs(c), 2 / 3) * RX * k).toFixed(1)} ${(CY + Math.sign(sn) * Math.pow(Math.abs(sn), 2 / 3) * RY * k).toFixed(1)}`);
  }
  return `M ${pts.join(' L ')}`;
})();

const clock = (f: number) => {
  const total = 30 * (14 * 3600 + 2 * 60 + 11) + Math.floor(Math.min(f, FREEZE) + Math.max(0, f - THAW));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(total / 108000) % 24)}:${p(Math.floor(total / 1800) % 60)}:${p(Math.floor(total / 30) % 60)}`;
};

const Bracket: React.FC<{ x: number; y: number; sx: 1 | -1; sy: 1 | -1; s: number }> = ({ x, y, sx, sy, s }) => (
  <div style={{
    position: 'absolute', left: sx === 1 ? x : x - 64, top: sy === 1 ? y : y - 64, width: 64, height: 64,
    borderLeft: sx === 1 ? `4px solid ${INK}` : undefined, borderRight: sx === -1 ? `4px solid ${INK}` : undefined,
    borderTop: sy === 1 ? `4px solid ${INK}` : undefined, borderBottom: sy === -1 ? `4px solid ${INK}` : undefined,
    transform: `translate(${(-sx * (1 - s) * 40).toFixed(1)}px, ${(-sy * (1 - s) * 40).toFixed(1)}px)`, opacity: Math.min(1, s * 1.5),
  }} />
);

const Cursor: React.FC<{ press: number }> = ({ press }) => (
  <svg viewBox="0 0 24 24" width={44} height={44} style={{
    position: 'absolute', left: -3, top: -2, overflow: 'visible',
    filter: 'drop-shadow(0 2px 2px rgba(12,26,58,0.35)) drop-shadow(0 8px 12px rgba(12,26,58,0.25))',
    transform: `scale(${(1 - 0.16 * press).toFixed(3)})`, transformOrigin: '3px 2px',
  }}>
    <path d="M4.5 2.5 L4.5 19.2 L8.9 15 L11.9 21.6 L14.9 20.3 L11.9 13.8 L18.2 13.4 Z" fill="#0d1324" stroke="#ffffff" strokeWidth={1.6} strokeLinejoin="round" />
  </svg>
);

export const S14StaleBeds: React.FC = () => {
  const frame = useCurrentFrame();
  const roughId = `rough-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const cam = camAt(frame);
  const vx = velocity((f) => toScreen(f, 0, 0).x, frame);
  const vy = velocity((f) => toScreen(f, 0, 0).y, frame);
  const frozen = frame >= FREEZE && frame < THAW;

  const focus = ramp(frame, FREEZE, 10, EASE.snappy) * (1 - ramp(frame, THAW - 8, 12, EASE.swift));
  const flash = frame >= FREEZE ? 1 - ramp(frame, FREEZE, 4, EASE.out) : 0;
  const bracket = (frame >= FREEZE ? springAt(frame, FREEZE, { damping: 16, stiffness: 260 }) : 0) * (1 - ramp(frame, THAW - 10, 8, EASE.exit));

  const draw = ramp(frame, 59, 10, EASE.swift);
  const shaft = ramp(frame, 69, 6, EASE.out);
  const head = ramp(frame, 75, 3, EASE.out);
  const under = ramp(frame, 86, 10, EASE.swift);
  const sign = ramp(frame, 94, 12, EASE.out);
  const fade = 1 - ramp(frame, THAW - 10, 8, EASE.out);
  const showInk = frame >= 59 && fade > 0.001;
  const pin = frame >= THAW - 10 ? springAt(frame, THAW - 10, { damping: 13, stiffness: 240 }) : 0;

  // annotation block (upper right) and arrow into the loop's upper-right edge
  const NOTE_X = 1300;
  const NOTE_Y = 150;
  const ax0 = NOTE_X - 16, ay0 = NOTE_Y + 150;
  const ax1 = CX + RX * 0.72, ay1 = CY - RY * 0.8;
  const qx = ax1 + 40, qy = ay0 + 6;
  const arrowD = `M ${ax0} ${ay0} Q ${qx} ${qy} ${ax1} ${ay1}`;
  const ang = Math.atan2(ay1 - qy, ax1 - qx);
  const wing = (s: number) => `M ${ax1.toFixed(1)} ${ay1.toFixed(1)} L ${(ax1 - Math.cos(ang + s * 0.5) * 34).toFixed(1)} ${(ay1 - Math.sin(ang + s * 0.5) * 34).toFixed(1)}`;

  // cursor → re-check button → press → ring pulses
  const btn = toScreen(frame, BTN.x, BTN.y);
  const cIn = ramp(frame, LAND - 4, 22, EASE.swift);
  const curX = mix(1560, btn.x + 10, cIn);
  const curY = mix(980, btn.y + 6, cIn);
  const press = frame >= CLICK ? Math.max(0, 1 - Math.abs(frame - CLICK - 3) / 4) : 0;
  const curOp = ramp(frame, LAND - 4, 6, EASE.out);
  const pulses = [0, 16, 32].map((k) => {
    const t0 = CLICK + 2 + k;
    if (frame < t0) return null;
    const p = ((frame - t0) % 48) / 48;
    return { p, o: (1 - p) * ramp(frame, t0, 4, EASE.out) };
  });

  // card target (capacity column) lifted during the freeze
  const lift = focus;

  return (
    <AbsoluteFill style={{ fontFamily: FONT_UI, overflow: 'hidden' }}>
      <Stage look={L} keyLight={{ x: 0.5, y: 0.1 }} fill={{ x: 0.5, y: 1.0 }} vignette={0.12} grain={0} />

      <SpeedBlur vx={frozen ? 0 : vx} vy={frozen ? 0 : vy} amount={0.18} max={26}>
        <div style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', transform: `translate(${(960 - cam.cx * cam.s).toFixed(2)}px, ${(540 - cam.cy * cam.s).toFixed(2)}px) scale(${cam.s.toFixed(4)})` }}>
          <div style={{ position: 'absolute', width: W, height: H, borderRadius: 14, boxShadow: '0 2px 4px rgba(11,27,45,0.06), 0 24px 60px -18px rgba(11,27,45,0.22)' }} />
          <Img src={staticFile(TEX)} style={{
            position: 'absolute', width: W, height: H, borderRadius: 14, display: 'block',
            opacity: 1 - 0.45 * focus, filter: focus > 0.01 ? `saturate(${(1 - 0.85 * focus).toFixed(3)})` : undefined,
          }} />
          {/* the capacity column, lifted out of the card */}
          <div style={{
            position: 'absolute', left: COL.x - 8, top: COL.y - 8, width: COL.w + 16, height: COL.h + 16, overflow: 'hidden', borderRadius: 10,
            transform: `translateY(${(-8 * lift).toFixed(2)}px) scale(${(1 + 0.03 * lift).toFixed(4)})`, transformOrigin: '50% 50%',
            boxShadow: lift > 0.01 ? `0 2px 4px rgba(11,27,45,${(0.08 * lift).toFixed(3)}), 0 ${(12 * lift).toFixed(1)}px ${(30 * lift).toFixed(1)}px -8px rgba(11,27,45,${(0.3 * lift).toFixed(3)})` : undefined,
            background: '#fffaf6',
          }}>
            <Img src={staticFile(TEX)} style={{ position: 'absolute', left: -(COL.x - 8), top: -(COL.y - 8), width: W, height: H, maxWidth: 'none' }} />
            {pin > 0.001 && (
              <div style={{
                position: 'absolute', right: 4, top: 4, width: 24, height: 24, borderRadius: '12px 12px 12px 3px', background: INK, color: '#fff',
                display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 800,
                transform: `scale(${pin.toFixed(4)})`, transformOrigin: '0% 100%', boxShadow: `0 4px 10px -3px ${alpha(INK, 0.6)}`,
              }}>?</div>
            )}
          </div>
        </div>
      </SpeedBlur>

      {/* ring pulses from the pressed button (S15 opens on the same pulses) */}
      {pulses.map((q, i) => q && q.o > 0.01 && (
        <div key={i} style={{ position: 'absolute', left: btn.x - 200, top: btn.y - 200, width: 400, height: 400, borderRadius: '50%', border: `3px solid ${alpha(INK, 0.45 * q.o)}`, transform: `scale(${(0.5 + 1.6 * q.p).toFixed(4)})` }} />
      ))}

      {/* top-left: LIVE → PAUSED + clock */}
      <div style={{ position: 'absolute', left: 84, top: 84, display: 'flex', alignItems: 'center', gap: 18, padding: '10px 22px 10px 10px', borderRadius: 18, background: 'rgba(255,255,255,0.94)', boxShadow: '0 0 0 1px rgba(11,27,45,0.06), 0 10px 28px -10px rgba(11,27,45,0.25)' }}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 12, padding: '10px 18px', borderRadius: 12,
          background: frozen ? INK : 'rgba(11,27,45,0.06)', color: frozen ? '#fff' : L.ink2,
          fontFamily: MONO, fontSize: 24, fontWeight: 700, letterSpacing: '0.12em',
        }}>
          {frozen ? (
            <span style={{ display: 'flex', gap: 5 }}><span style={{ width: 6, height: 20, background: '#fff', borderRadius: 1 }} /><span style={{ width: 6, height: 20, background: '#fff', borderRadius: 1 }} /></span>
          ) : (
            <span style={{ width: 12, height: 12, borderRadius: 6, background: '#dc2626' }} />
          )}
          {frozen ? 'PAUSED' : 'LIVE'}
        </div>
        <span style={{ fontFamily: MONO, fontSize: 28, fontWeight: 600, color: frozen ? INK : L.ink2 }}>{clock(frame)}</span>
      </div>

      {/* ink: loop + arrow + underline */}
      {showInk && (
        <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: fade, mixBlendMode: 'multiply' }}>
          <defs>
            <filter id={roughId}>
              <feTurbulence type="fractalNoise" baseFrequency="0.022" numOctaves="2" seed="11" result="n" />
              <feDisplacementMap in="SourceGraphic" in2="n" scale="6" />
            </filter>
          </defs>
          <g filter={`url(#${roughId})`} fill="none" stroke={INK} strokeLinecap="round" strokeLinejoin="round" opacity={0.92}>
            <path d={loopPath} strokeWidth={11} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - draw} transform={`rotate(-3 ${CX} ${CY})`} />
            {shaft > 0 && <path d={arrowD} strokeWidth={8} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - shaft} />}
            {head > 0 && (<><path d={wing(1)} strokeWidth={8} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - head} /><path d={wing(-1)} strokeWidth={8} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - head} /></>)}
            {under > 0 && <path d={`M ${NOTE_X + 4} ${NOTE_Y + 96} C ${NOTE_X + 130} ${NOTE_Y + 88} ${NOTE_X + 300} ${NOTE_Y + 92} ${NOTE_X + 430} ${NOTE_Y + 84}`} strokeWidth={8} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - under} />}
          </g>
        </svg>
      )}
      {showInk && frame >= 71 && (
        <div style={{ position: 'absolute', left: NOTE_X, top: NOTE_Y, opacity: fade, transform: 'rotate(-2deg)', transformOrigin: '0% 100%' }}>
          <div style={{ fontSize: 72, fontWeight: 820, letterSpacing: '-0.03em', color: INK, whiteSpace: 'nowrap' }}>
            <TextReveal text="Still true?" by="word" variant="rise" start={71} each={14} gap={3} />
          </div>
        </div>
      )}
      {showInk && sign > 0 && (
        <div style={{
          position: 'absolute', left: NOTE_X + 4, top: NOTE_Y + 118, width: 520, opacity: sign * fade, transform: `translateY(${mix(10, 0, sign).toFixed(2)}px)`,
          fontSize: 30, fontWeight: 550, lineHeight: 1.3, color: L.ink2,
        }}>
          Burn centers run at or over capacity daily. A bed count is only as fresh as its last check.
        </div>
      )}

      {/* viewfinder brackets (only while held) */}
      {bracket > 0.001 && (
        <AbsoluteFill style={{ pointerEvents: 'none' }}>
          <Bracket x={48} y={48} sx={1} sy={1} s={bracket} />
          <Bracket x={1872} y={48} sx={-1} sy={1} s={bracket} />
          <Bracket x={48} y={1032} sx={1} sy={-1} s={bracket} />
          <Bracket x={1872} y={1032} sx={-1} sy={-1} s={bracket} />
        </AbsoluteFill>
      )}

      {/* cursor */}
      {curOp > 0.01 && (
        <div style={{ position: 'absolute', left: curX, top: curY, opacity: curOp }}>
          <Cursor press={press} />
        </div>
      )}

      <div style={{ opacity: 1 - ramp(frame, THAW - 10, 10, EASE.exit) }}>
        <SourceLine text="Lovick et al., Burns 2023 · doi:10.1016/j.burns.2023.10.020" at={96} dark={false} bottom={56} plate />
      </div>
      <LowerThird text="So BurnRoute picks up the phone" at={CLICK + 6} />

      {flash > 0.001 && <AbsoluteFill style={{ background: '#ffffff', opacity: 0.7 * flash, pointerEvents: 'none' }} />}
      <Grain opacity={0.035} blend="overlay" />
    </AbsoluteFill>
  );
};
