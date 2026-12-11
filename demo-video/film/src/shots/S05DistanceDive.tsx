// S5 · Distance — `space-camera-moves · drone-dive-landing` (demos/camera/space-camera-moves/DroneDiveLanding.tsx).
// The plane is BurnRoute's real Minnesota map with the Travel Burden layer (live-site capture, dark theme),
// hovering over a dotted floor. The camera starts high and tilted, pre-lifts, dives (ease-in cubic) and
// cushions down (ease-out quint) onto a red rural tract in the northwest; then two readouts settle.
// CameraMotionBlur is replaced by a velocity-scaled blur (the package isn't installed; ShotCraft's own fallback).
// Data: road-network analysis of 1,505 MN census tracts — rural median 124 min vs urban 19 min.
import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { Stage } from '../fixtures/Look';
import { EASE, mix, ramp } from '../fixtures/Polish';
import { LOOK_DARK, MapCredit, SourceLine } from '../theme';
import { C, FONT_DISPLAY, FONT_UI } from '../tokens';

const PW = 1100; // plane size (map texture 874×810 CSS @2x)
const PH = Math.round(PW * 810 / 874);
const HERO = { cx: 418, cy: 330 }; // red NW tract, in plane px
const DIVE_START = 30;
const DIVE_END = 58;
const LAND_END = 82;
const DIVE_SHARE = 0.8;
const PRE_LIFT = 0.025;
const LIFT = 160;
const END_SCALE = 1.62;

const travel = (frame: number) => {
  const pre = -PRE_LIFT * ramp(frame, 6, DIVE_START - 6, EASE.smooth);
  if (frame < DIVE_START) return pre;
  const pDive = interpolate(frame, [DIVE_START, DIVE_END], [-PRE_LIFT, DIVE_SHARE], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.cubic) });
  if (frame < DIVE_END) return pDive;
  return DIVE_SHARE + interpolate(frame, [DIVE_END, LAND_END], [0, 1 - DIVE_SHARE], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.poly(5)) });
};

const FLOOR = { x: -2600, y: -1800, w: 6400, h: 4600 };

const Readout: React.FC<{ label: string; value: string; unit: string; color: string; at: number }> = ({ label, value, unit, color, at }) => {
  const f = useCurrentFrame();
  const t = ramp(f, at, 16, EASE.snappy);
  return (
    <div style={{
      opacity: t, transform: `translateX(${((1 - t) * 40).toFixed(1)}px)`, padding: '26px 34px', borderRadius: 22, width: 420,
      background: 'rgba(17,22,30,0.88)', boxShadow: '0 0 0 1px rgba(255,255,255,0.10), 0 20px 50px rgba(0,0,0,0.45)',
    }}>
      <div style={{ fontFamily: FONT_UI, fontSize: 22, fontWeight: 650, letterSpacing: '0.16em', color: C.onDarkMuted, textTransform: 'uppercase' }}>{label}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginTop: 6 }}>
        <span style={{ fontFamily: FONT_DISPLAY, fontSize: 104, fontWeight: 700, color, letterSpacing: '-0.03em', fontVariantNumeric: 'tabular-nums' }}>{value}</span>
        <span style={{ fontFamily: FONT_UI, fontSize: 34, fontWeight: 500, color: C.onDarkMuted }}>{unit}</span>
      </div>
      <div style={{ fontFamily: FONT_UI, fontSize: 24, color: C.onDarkMuted }}>median drive to a burn center</div>
    </div>
  );
};

export const S05DistanceDive: React.FC = () => {
  const frame = useCurrentFrame();
  const p = travel(frame);
  const v = Math.abs(travel(frame + 0.5) - travel(frame - 0.5));
  const blur = Math.min(7, v * 90);

  const R0 = 55;
  const S0 = 0.8;
  const rotX = mix(R0, 0, p);
  const scale = mix(S0, END_SCALE, p);
  // The transform origin is the hero point, so it stays put on screen at (tx + cx, ty + cy).
  // Start: place it where it sits when the whole plane is centred; end: at (720, 560), leaving room for readouts.
  const startX = 960 + (HERO.cx - PW / 2) * S0;
  const startY = 540 + (HERO.cy - PH / 2) * S0 * Math.cos((R0 * Math.PI) / 180);
  const tx = mix(startX - HERO.cx, 720 - HERO.cx, p);
  const ty = mix(startY - HERO.cy, 560 - HERO.cy, p);
  const lift = LIFT * Math.pow(1 - Math.min(1, Math.max(0, p)), 1.4);
  const shOp = interpolate(p, [0, 0.9, 1], [0.5, 0.3, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  const ring = ramp(frame, LAND_END - 4, 18, EASE.out);
  const ringPulse = (frame - LAND_END) / 36;
  const focus = ramp(frame, LAND_END - 6, 22, EASE.out);

  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Stage look={LOOK_DARK} keyLight={{ x: 0.5, y: 0.05 }} fill={null} intensity={0.3} vignette={0.5} />
      <AbsoluteFill style={{ perspective: 1500, filter: blur > 0.4 ? `blur(${blur.toFixed(2)}px)` : undefined }}>
        <div style={{
          position: 'absolute', width: PW, height: PH, left: 0, top: 0, transformOrigin: `${HERO.cx}px ${HERO.cy}px`,
          transform: `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) rotateX(${rotX.toFixed(3)}deg) scale(${scale.toFixed(5)})`,
          transformStyle: 'preserve-3d',
        }}>
          <div style={{
            position: 'absolute', left: FLOOR.x, top: FLOOR.y, width: FLOOR.w, height: FLOOR.h,
            backgroundImage: 'radial-gradient(circle at 3px 3px, rgba(148,163,184,0.22) 2px, rgba(148,163,184,0) 3px)', backgroundSize: '44px 44px',
            WebkitMaskImage: `radial-gradient(ellipse ${FLOOR.w * 0.3}px ${FLOOR.h * 0.34}px at ${-FLOOR.x + PW / 2}px ${-FLOOR.y + PH / 2}px, #000 30%, transparent 100%)`,
            opacity: 1 - 0.6 * Math.min(1, Math.max(0, p)),
          }} />
          <div style={{ position: 'absolute', left: 0, top: 0, width: PW, height: PH, borderRadius: 18, background: '#000', opacity: shOp, filter: `blur(${(24 + lift * 0.4).toFixed(1)}px)`, transform: `translate3d(${(lift * 0.1).toFixed(1)}px, ${(lift * 0.22).toFixed(1)}px, 1px)` }} />
          <div style={{ position: 'absolute', left: 0, top: 0, width: PW, height: PH, borderRadius: 16, overflow: 'hidden', transform: `translateZ(${lift.toFixed(2)}px)`, boxShadow: '0 0 0 1px rgba(255,255,255,0.10)' }}>
            <Img src={staticFile('textures/map-minnesota-travel-dark.png')} style={{ width: PW, height: PH, display: 'block', transform: 'scale(1.1)', transformOrigin: '50% 50%' }} />
          </div>
        </div>
      </AbsoluteFill>
      {/* Landing focus: soft darkening away from the landed tract + a pulsing marker */}
      <AbsoluteFill style={{ opacity: focus, background: 'radial-gradient(520px 420px at 720px 560px, rgba(11,15,20,0) 40%, rgba(11,15,20,0.55) 100%)' }} />
      {ring > 0 && (
        <div style={{ position: 'absolute', left: 720, top: 560, width: 0, height: 0 }}>
          {[0, 0.5].map((o) => {
            const k = ((ringPulse + o) % 1 + 1) % 1;
            return <div key={o} style={{ position: 'absolute', left: -60 * (0.4 + k), top: -60 * (0.4 + k), width: 120 * (0.4 + k), height: 120 * (0.4 + k), borderRadius: '50%', border: '3px solid #fb923c', opacity: ring * (1 - k) * 0.9 }} />;
          })}
          <div style={{ position: 'absolute', left: -12, top: -12, width: 24, height: 24, borderRadius: 12, background: C.emergency, boxShadow: '0 0 0 5px rgba(255,255,255,0.9)', opacity: ring }} />
          <div style={{ position: 'absolute', left: -150, top: 40, width: 300, textAlign: 'center', fontFamily: FONT_UI, fontSize: 26, fontWeight: 650, color: C.onDark, opacity: ring, textShadow: '0 2px 10px rgba(0,0,0,0.8)' }}>Rural ED · northwest MN</div>
        </div>
      )}
      <div style={{ position: 'absolute', right: 120, top: 250, display: 'flex', flexDirection: 'column', gap: 26 }}>
        <Readout label="Rural Minnesota" value="124" unit="min" color="#f87171" at={LAND_END + 14} />
        <Readout label="Urban Minnesota" value="19" unit="min" color="#34d399" at={LAND_END + 30} />
      </div>
      <div style={{ position: 'absolute', left: 96, top: 92, opacity: ramp(frame, 4, 16, EASE.out) }}>
        <div style={{ fontFamily: FONT_UI, fontSize: 24, fontWeight: 650, letterSpacing: '0.16em', color: '#fb923c', textTransform: 'uppercase' }}>Minnesota · travel burden</div>
      </div>
      <MapCredit />
      <SourceLine text="Median drive to a burn center · road-network analysis, 1,505 MN census tracts" at={LAND_END + 20} />
    </AbsoluteFill>
  );
};
