// S1 · Cold open — `text-as-mask` (demos/opening/text-as-mask/TextAsMask.tsx), re-skinned to BurnRoute dark.
// A giant "2 AM" is cut out of the dark canvas; inside the letters the real Minnesota regional-ops map
// (live-site capture, dark theme) drifts. Then the camera rushes through the M's stem and the map takes over.
// Timing (240 f): 0–20 wipe in · 20–176 drift · 176–184 breath · 184–208 rush · 208–214 land · hold.
import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { EASE, bezier, ramp } from '../fixtures/Polish';
import { Stage } from '../fixtures/Look';
import { LOOK_DARK, MapCredit, SVG_FONT_FACE } from '../theme';
import { C, FONT_UI } from '../tokens';

const L = LOOK_DARK;
const WORD = '2 AM';
const FS = 560;
const BASE_Y = 742;
const TEXT_ATTRS = `x="960" y="${BASE_Y}" font-family="InterEmbed" font-size="${FS}" font-weight="900" letter-spacing="-24" text-anchor="middle"`;
const svg = (fill: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">${SVG_FONT_FACE}<text ${TEXT_ATTRS} fill="${fill}">${WORD}</text></svg>`;
const MASK_URL = `url("data:image/svg+xml,${encodeURIComponent(svg('white'))}")`;
const RIM_URL = `data:image/svg+xml,${encodeURIComponent(svg('#ea580c'))}`;

// Zoom origin: the M's right stem (measured on a rendered still).
export const S1_ORIGIN = { x: 1596, y: 540 };
const MAX_S = 44;

const IN_END = 20;
const DRIFT0 = 20;
const DRIFT1 = 176;
const BREATH0 = 176;
const RUSH0 = 184;
const RUSH1 = 208;
const LAND1 = 214;
const MAP_S0 = 1.3;

// The map texture (map-minnesota-dark.png = 874×810 CSS px @2x). Cover the frame with headroom for drift.
const MapLayer: React.FC = () => (
  <AbsoluteFill style={{ background: C.canvasDark }}>
    <Img src={staticFile('textures/map-minnesota-dark.png')} style={{ position: 'absolute', left: -420, top: -800, width: 2700, height: 2502, objectFit: 'cover' }} />
    <AbsoluteFill style={{ background: 'radial-gradient(ellipse 75% 70% at 50% 45%, rgba(11,15,20,0) 55%, rgba(11,15,20,0.55) 100%)' }} />
  </AbsoluteFill>
);

export const S01ColdOpen: React.FC = () => {
  const f = useCurrentFrame();
  const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
  const ORIGIN = `${S1_ORIGIN.x}px ${S1_ORIGIN.y}px`;

  const intro = ramp(f, 0, IN_END, EASE.snappy);
  const wipe = ramp(f, 0, 18, EASE.out);
  const introS = 1.04 - 0.04 * intro;

  const breath = ramp(f, BREATH0, RUSH0 - BREATH0, EASE.swift);
  const rush = Math.pow(ramp(f, RUSH0, RUSH1 - RUSH0, EASE.linear), 1.8);
  const s0 = introS * (1 - 0.035 * breath);
  const maskS = s0 * Math.pow(MAX_S / s0, rush);
  const cdx = (960 - S1_ORIGIN.x) * rush;
  const cdy = (540 - S1_ORIGIN.y) * rush;
  const wrapT = `translate(${cdx.toFixed(2)}px, ${cdy.toFixed(2)}px) scale(${maskS})`;
  const innerT = `scale(${1 / maskS}) translate(${(-cdx).toFixed(2)}px, ${(-cdy).toFixed(2)}px)`;

  // Map drift: slow diagonal pan (both ends eased), then settles to framing on the rush.
  const drift = ramp(f, DRIFT0, DRIFT1 - DRIFT0, bezier(0.3, 0, 0.7, 1));
  const land = ramp(f, RUSH0, LAND1 - RUSH0, EASE.snappy);
  const dx = (120 - 240 * drift) * (1 - land);
  const dy = (-60 + 160 * drift) * (1 - land);
  const mapS = MAP_S0 + (1 - MAP_S0) * land;
  const cover = interpolate(rush, [0.86, 0.95], [0, 1], clamp);
  const rim = 1 - interpolate(rush, [0, 0.25], [0, 1], clamp);
  const eyebrow = ramp(f, 8, 20, EASE.out);
  const out = 1 - ramp(f, BREATH0, 10, EASE.exit);

  const map = (
    <div style={{ position: 'absolute', inset: 0, transform: `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px) scale(${mapS.toFixed(4)})`, transformOrigin: '50% 50%' }}>
      <MapLayer />
    </div>
  );
  const clipBottom = `inset(0 0 ${((1 - wipe) * (1080 - BASE_Y + FS * 0.74)).toFixed(1)}px 0)`;

  return (
    <AbsoluteFill style={{ background: L.bg[1], overflow: 'hidden' }}>
      <Stage look={L} keyLight={{ x: 0.5, y: 0.0 }} fill={null} vignette={0.6} intensity={0.35} />

      {/* Thin emergency-orange rim glow behind the cut-out (the only accent in the frame) */}
      <img src={RIM_URL} style={{
        position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, opacity: 0.32 * rim * intro, filter: 'blur(18px)',
        transform: wrapT, transformOrigin: ORIGIN, clipPath: clipBottom,
      }} />

      <div style={{
        position: 'absolute', inset: 0, transform: wrapT, transformOrigin: ORIGIN, clipPath: clipBottom,
        WebkitMaskImage: MASK_URL, maskImage: MASK_URL, WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
        WebkitMaskSize: '1920px 1080px', maskSize: '1920px 1080px',
      }}>
        <div style={{ position: 'absolute', inset: 0, transform: innerT, transformOrigin: ORIGIN }}>{map}</div>
      </div>

      {cover > 0 && <div style={{ position: 'absolute', inset: 0, opacity: cover }}>{map}</div>}
      <div style={{ opacity: cover }}><MapCredit /></div>

      <div style={{ position: 'absolute', top: 196, width: '100%', textAlign: 'center', opacity: eyebrow * out }}>
        <span style={{ fontFamily: FONT_UI, fontSize: 30, fontWeight: 650, color: C.onDarkMuted, letterSpacing: `${(0.18 + (1 - eyebrow) * 0.3).toFixed(3)}em`, textTransform: 'uppercase' }}>
          Rural emergency department
        </span>
      </div>
      <div style={{
        position: 'absolute', top: BASE_Y + 70, width: '100%', textAlign: 'center', fontFamily: FONT_UI, fontSize: 36, fontWeight: 500,
        color: C.onDarkMuted, opacity: ramp(f, 22, 18, EASE.out) * out, transform: `translateY(${((1 - ramp(f, 22, 18, EASE.out)) * 14).toFixed(2)}px)`,
      }}>
        Minnesota · <span style={{ color: C.onDark, fontWeight: 650 }}>one badly burned patient</span>
      </div>
    </AbsoluteFill>
  );
};
