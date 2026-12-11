// S16 · Bed confirmed — `crash-zoom-punch` (demos/camera/crash-zoom-punch/CrashZoomReal.tsx).
// Kept from the demo: wide hold with the window leaning back (13°→11°) and an imperceptible push (0.70→0.72-style);
// four corner marks closing from 150 px to 14 px around the target (snappy 16 f); a wind-up (zoom −4%, lean +1.5°, marks
// breathe out); a 6 f push in log space with a strong ease-in to a 6% overshoot peak, lean straightening on the same curve;
// a damped-cosine settle (2.48→2.34, τ 2.2, period 5.2); time-sampled motion blur only on the push (≈200° shutter,
// samples spaced ≤6 px, per-layer smear); an exposure flash at the hit (exp decay over ~8 f); the surroundings dimmed and
// the target lifted with an outline; a follow move that slides the target to the left golden position; a right-hand
// readout (eyebrow → big number rising char by char → hairline → two lines) and a slow tail push.
// Changed: the world is the real receiving-center card — the capture from before this call (1 bed) swaps to the capture
// after it (2 beds) on the hit frame, so the punch is the moment the phone answer lands; light stage (clinical daylight),
// nav-blue marks turning go-green on the hit; a quote card from the real transcript closes the hold. Whole-frame impact #2.
import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { EASE, Grain, mix, ramp } from '../fixtures/Polish';
import { Stage, TextReveal, alpha } from '../fixtures/Look';
import { LOOK_LIGHT, LowerThird } from '../theme';
import { FONT_UI } from '../tokens';

const L = LOOK_LIGHT;
const NAV = '#1d4ed8';
const GO = '#059669';
const ORANGE = '#ea580c';
const PRE = 'textures/receiving-center.png';
const POST = 'textures/receiving-center-post.png';
const W = 1088;
const H = 941;
const COL = { x: 546, y: 222, w: 186, h: 172 };
const TARGET = { cx: COL.x + COL.w / 2, cy: COL.y + COL.h / 2 };
const WIN_C = { x: W / 2, y: H / 2 };

const PUSH = 40;
const HIT = 46;
const PEAK = 2.48;
const REST = 2.34;
const SHIFT = 56;
const COL_X_END = 600;

const camAt = (f: number) => {
  const settle = ramp(f, 0, 34, EASE.smooth);
  const wind = ramp(f, 34, 6, EASE.smooth);
  const z0 = mix(0.86, 0.88, settle) * mix(1, 0.96, wind);
  const tilt0 = mix(13, 11, settle) + 1.5 * wind;
  const wideSx = 960 + (TARGET.cx - WIN_C.x) * z0;
  const wideSy = 540 + (TARGET.cy - WIN_C.y) * z0;
  let zoom = z0;
  let k = 0;
  if (f >= PUSH && f < HIT) {
    const p = ramp(f, PUSH, HIT - PUSH, EASE.exit);
    zoom = Math.exp(mix(Math.log(z0), Math.log(PEAK), p));
    k = p;
  } else if (f >= HIT) {
    const t = f - HIT;
    zoom = REST + (PEAK - REST) * Math.exp(-t / 2.2) * Math.cos((Math.PI * t) / 5.2);
    zoom *= 1 + 0.02 * ramp(f, 110, 190, EASE.smooth);
    k = 1;
  }
  const tilt = f >= PUSH ? tilt0 * (1 - ramp(f, PUSH, HIT - PUSH, EASE.exit)) : tilt0;
  const shift = ramp(f, SHIFT, 22, EASE.swift);
  const sx = mix(wideSx, mix(960, COL_X_END, shift), k);
  const sy = mix(wideSy, 540, k);
  return { zoom, sx, sy, tilt };
};

const World: React.FC<{ f: number; lift: number; lock: number; breath: number; post: number }> = ({ f, lift, lock, breath, post }) => {
  const { zoom, sx, sy, tilt } = camAt(f);
  const tx = sx - TARGET.cx * zoom;
  const ty = sy - TARGET.cy * zoom;
  const pad = mix(150, 14, lock) + 8 * breath;
  const sw = 3 / zoom;
  const arm = 34 / Math.max(1, zoom * 0.7);
  const bx = COL.x - pad, by = COL.y - pad, bw = COL.w + pad * 2, bh = COL.h + pad * 2;
  const markColor = post > 0.5 ? GO : NAV;
  return (
    <AbsoluteFill style={{ perspective: 1800, perspectiveOrigin: '50% 40%' }}>
      <AbsoluteFill style={{ transform: tilt > 0.01 ? `rotateX(${tilt.toFixed(3)}deg)` : undefined, transformOrigin: '50% 60%' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', transform: `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${zoom.toFixed(5)})` }}>
          <div style={{ position: 'absolute', width: W, height: H, borderRadius: 14, boxShadow: '0 2px 4px rgba(11,27,45,0.06), 0 30px 70px -20px rgba(11,27,45,0.28)' }} />
          <div style={{ position: 'absolute', width: W, height: H, opacity: 1 - 0.5 * lift, filter: lift > 0.01 ? `saturate(${(1 - 0.85 * lift).toFixed(3)})` : undefined }}>
            <Img src={staticFile(PRE)} style={{ position: 'absolute', width: W, height: H, borderRadius: 14 }} />
            {post > 0 && <Img src={staticFile(POST)} style={{ position: 'absolute', width: W, height: H, borderRadius: 14, opacity: post }} />}
          </div>
          {/* target lifted with a go-green outline */}
          {lift > 0.001 && (
            <div style={{
              position: 'absolute', left: COL.x - 6, top: COL.y - 6, width: COL.w + 12, height: COL.h + 12, borderRadius: 8, overflow: 'hidden', background: '#fffaf6',
              transform: `translateY(${(-4 * lift).toFixed(2)}px)`,
              boxShadow: `0 0 0 ${(1.4 * lift).toFixed(2)}px ${alpha(GO, 0.7 * lift)}, 0 0 ${(18 * lift).toFixed(1)}px ${alpha(GO, 0.22 * lift)}, 0 ${(10 * lift).toFixed(1)}px ${(26 * lift).toFixed(1)}px -8px rgba(11,27,45,${(0.3 * lift).toFixed(3)})`,
            }}>
              <Img src={staticFile(POST)} style={{ position: 'absolute', left: -(COL.x - 6), top: -(COL.y - 6), width: W, height: H, maxWidth: 'none' }} />
            </div>
          )}
          {lock > 0.001 && (
            <svg width={W} height={H} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', opacity: Math.min(1, lock * 4) }}>
              <g fill="none" stroke={markColor} strokeWidth={sw} strokeLinecap="round">
                <path d={`M ${bx} ${by + arm} V ${by} H ${bx + arm}`} />
                <path d={`M ${bx + bw - arm} ${by} H ${bx + bw} V ${by + arm}`} />
                <path d={`M ${bx} ${by + bh - arm} V ${by + bh} H ${bx + arm}`} />
                <path d={`M ${bx + bw - arm} ${by + bh} H ${bx + bw} V ${by + bh - arm}`} />
              </g>
            </svg>
          )}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const SHUTTER = 0.55;
const samplesAt = (f: number) => {
  const a = camAt(f), b = camAt(f - SHUTTER);
  const edge = Math.abs(a.zoom - b.zoom) * 1100 + Math.hypot(a.sx - b.sx, a.sy - b.sy) + Math.abs(a.tilt - b.tilt) * 30;
  return Math.max(1, Math.min(24, Math.ceil(edge / 6)));
};
const smearAt = (f: number, n: number) => {
  const a = camAt(f), b = camAt(f - SHUTTER);
  const edge = Math.abs(a.zoom - b.zoom) * 1100 + Math.hypot(a.sx - b.sx, a.sy - b.sy);
  const fast = Math.min(1, Math.max(0, (edge - 60) / 200));
  return Math.min(4, (edge / Math.max(1, n)) * 0.6 * fast);
};

export const S16BedConfirmed: React.FC = () => {
  const frame = useCurrentFrame();
  const lock = ramp(frame, 14, 16, EASE.snappy);
  const breath = ramp(frame, 34, 6, EASE.smooth) * (1 - ramp(frame, PUSH, 4, EASE.exit));
  const lift = ramp(frame, HIT + 1, 16, EASE.out);
  const post = ramp(frame, HIT - 1, 2, EASE.linear);
  const flash = frame >= HIT ? Math.exp(-(frame - HIT) / 3) : 0;
  const n = frame >= PUSH && frame <= HIT + 1 ? samplesAt(frame) : 1;
  const smear = n > 1 ? smearAt(frame, n) : 0;
  const cam = camAt(frame);
  const scrim = ramp(frame, 58, 14, EASE.out);
  const scrimX = cam.sx + (COL.w / 2) * cam.zoom + 60;
  const quote = ramp(frame, 150, 16, EASE.snappy);

  return (
    <AbsoluteFill style={{ fontFamily: FONT_UI, overflow: 'hidden' }}>
      <Stage look={L} keyLight={{ x: 0.5, y: 0.0 }} fill={{ x: 0.5, y: 1.05 }} vignette={0.12} grain={0}>
        {n > 1 ? (
          Array.from({ length: n }, (_, i) => (
            <AbsoluteFill key={i} style={{ opacity: 1 / (i + 1), filter: smear > 0.3 ? `blur(${smear.toFixed(2)}px)` : undefined }}>
              <World f={frame - (SHUTTER * i) / (n - 1)} lift={lift} lock={lock} breath={breath} post={post} />
            </AbsoluteFill>
          ))
        ) : (
          <World f={frame} lift={lift} lock={lock} breath={breath} post={post} />
        )}
      </Stage>

      {/* exposure flash at the hit: bright, faintly green */}
      {flash > 0.01 && (
        <AbsoluteFill style={{ background: `radial-gradient(ellipse 60% 65% at ${(cam.sx / 19.2).toFixed(1)}% 50%, rgba(255,255,255,${(0.85 * flash).toFixed(3)}) 0%, ${alpha(GO, 0.18 * flash)} 55%, ${alpha(GO, 0)} 85%)` }} />
      )}

      {/* right readout */}
      {frame >= 58 && (
        <>
          <div style={{ position: 'absolute', inset: 0, opacity: scrim, background: `linear-gradient(90deg, rgba(244,246,250,0) ${scrimX.toFixed(1)}px, rgba(244,246,250,0.95) ${(scrimX + 90).toFixed(1)}px, rgba(244,246,250,0.97) 100%)` }} />
          <div style={{ position: 'absolute', left: 1060, top: 250, width: 760, color: L.ink }}>
            <div style={{ fontSize: 26, fontWeight: 700, letterSpacing: '0.2em', color: GO, display: 'flex', alignItems: 'center', gap: 14, opacity: ramp(frame, 68, 10, EASE.out), transform: `translateY(${(14 * (1 - ramp(frame, 68, 14, EASE.snappy))).toFixed(2)}px)` }}>
              <svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke={GO} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
              CONFIRMED BY PHONE
            </div>
            <div style={{ marginTop: 12, fontSize: 150, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.02, overflow: 'hidden', paddingBottom: 8 }}>
              <TextReveal text="2 beds" by="char" variant="rise" start={71} each={18} gap={2.2} ease={EASE.snappy} />
            </div>
            <div style={{ height: 2, width: 560, marginTop: 22, background: 'rgba(11,27,45,0.14)', transform: `scaleX(${ramp(frame, 76, 22, EASE.snappy).toFixed(4)})`, transformOrigin: '0 50%' }} />
            <div style={{ marginTop: 26, fontSize: 40, fontWeight: 600, color: L.ink, letterSpacing: '-0.015em' }}>
              <TextReveal text="Acceptance decision in ~20 min" by="word" variant="blur" start={79} each={16} gap={4} ease={EASE.out} />
            </div>
            <div style={{ marginTop: 10, fontSize: 32, fontWeight: 500, color: L.ink2 }}>
              <TextReveal text="Fed straight back into the ranking" by="word" variant="blur" start={84} each={15} gap={3} ease={EASE.out} />
            </div>
            {/* quote from the real transcript */}
            <div style={{ marginTop: 44, opacity: quote, transform: `translateY(${((1 - quote) * 18).toFixed(2)}px)` }}>
              <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: '0.14em', color: ORANGE, marginBottom: 8 }}>BURN CENTER · ON THE CALL</div>
              <div style={{ display: 'inline-block', padding: '16px 24px', borderRadius: 22, borderBottomLeftRadius: 8, background: '#fff', fontSize: 32, fontWeight: 500, color: L.ink, boxShadow: `0 0 0 1.5px ${alpha(ORANGE, 0.35)}, 0 14px 30px -16px rgba(11,27,45,0.25)` }}>
                “I do have two beds available.”
              </div>
            </div>
          </div>
        </>
      )}

      <LowerThird text="Demo call · role-played answer · bed counts simulated" at={120} />
      <Grain opacity={0.035} blend="overlay" />
    </AbsoluteFill>
  );
};
