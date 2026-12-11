import React from 'react';
import { useCurrentFrame } from 'remotion';
import type { Look } from './fixtures/Look';
import { EASE, ramp } from './fixtures/Polish';
import { C, FONT_UI } from './tokens';
import { INTER_WOFF2_B64 } from './fontData';

// BurnRoute looks in ShotCraft's Look shape, so Stage / TextReveal etc. can be reused.
export const LOOK_DARK = {
  name: 'midnight', dark: true, bg: ['#121821', '#0b0f14', '#06080b'], light: '#ea580c',
  surface: '#141a22', surface2: '#1a212b', line: 'rgba(255,255,255,0.10)',
  ink: '#f1f5f9', ink2: '#94a3b8', ink3: '#64748b', accent: '#ea580c', accent2: '#f59e0b', onAccent: '#0b0f14', shadow: '#000000',
} as unknown as Look;
export const LOOK_LIGHT = {
  name: 'porcelain', dark: false, bg: ['#f8fafc', '#f4f6fa', '#e9edf3'], light: '#ffffff',
  surface: '#ffffff', surface2: '#f8fafc', line: 'rgba(11,27,45,0.10)',
  ink: '#0b1b2d', ink2: '#475569', ink3: '#94a3b8', accent: '#ea580c', accent2: '#c7d6f5', onAccent: '#ffffff', shadow: '#0b1b2d',
} as unknown as Look;

// @font-face block for SVG data-URL images (they cannot see document fonts).
export const SVG_FONT_FACE = `<style>@font-face{font-family:'InterEmbed';src:url(data:font/woff2;base64,${INTER_WOFF2_B64}) format('woff2');font-weight:100 900;}</style>`;

// Small caps eyebrow.
export const Eyebrow: React.FC<{ children: React.ReactNode; color?: string; style?: React.CSSProperties }> = ({ children, color = C.emergency, style }) => (
  <div style={{ fontFamily: FONT_UI, fontSize: 24, fontWeight: 650, letterSpacing: '0.16em', textTransform: 'uppercase', color, ...style }}>{children}</div>
);

// Citation / source line, bottom-left. Fades in at `at`.
export const SourceLine: React.FC<{ text: string; at?: number; dark?: boolean; bottom?: number; plate?: boolean }> = ({ text, at = 12, dark = true, bottom = 56, plate = false }) => {
  const f = useCurrentFrame();
  const t = ramp(f, at, 16, EASE.out);
  return (
    <div style={{
      position: 'absolute', left: 96, bottom, fontFamily: FONT_UI, fontSize: 24, fontWeight: 500,
      color: dark ? C.onDarkMuted : C.ink500, opacity: t, transform: `translateY(${(1 - t) * 8}px)`,
      display: 'flex', alignItems: 'center', gap: 12,
      ...(plate ? { padding: '8px 16px', borderRadius: 12, background: dark ? 'rgba(11,15,20,0.78)' : 'rgba(255,255,255,0.88)', boxShadow: '0 4px 14px rgba(11,27,45,0.10)' } : {}),
    }}>
      <span style={{ width: 18, height: 2, background: dark ? 'rgba(148,163,184,0.6)' : 'rgba(71,85,105,0.5)' }} />{text}
    </div>
  );
};

// Lower-third caption pill (storyboard "Caption / overlay" column).
export const LowerThird: React.FC<{ text: string; at?: number; until?: number; dark?: boolean; tone?: 'neutral' | 'go' | 'emergency' }> = ({ text, at = 10, until, dark = false, tone = 'neutral' }) => {
  const f = useCurrentFrame();
  const tin = ramp(f, at, 14, EASE.snappy);
  const tout = until !== undefined ? ramp(f, until, 10, EASE.exit) : 0;
  const t = tin * (1 - tout);
  const dot = tone === 'go' ? C.go : tone === 'emergency' ? C.emergency : C.nav;
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 54, display: 'flex', justifyContent: 'center', opacity: t, transform: `translateY(${(1 - tin) * 14}px)` }}>
      <div style={{
        display: 'inline-flex', alignItems: 'center', gap: 14, padding: '14px 28px', borderRadius: 999,
        background: dark ? 'rgba(20,26,34,0.86)' : 'rgba(255,255,255,0.92)',
        boxShadow: dark ? '0 0 0 1px rgba(255,255,255,0.10), 0 12px 32px rgba(0,0,0,0.35)' : '0 0 0 1px rgba(11,27,45,0.08), 0 12px 32px rgba(11,27,45,0.12)',
        fontFamily: FONT_UI, fontSize: 30, fontWeight: 600, letterSpacing: '-0.01em', color: dark ? C.onDark : C.ink900,
      }}>
        <span style={{ width: 10, height: 10, borderRadius: 5, background: dot }} />{text}
      </div>
    </div>
  );
};

// Basemap attribution for any shot showing the app's Leaflet/CARTO map.
export const MapCredit: React.FC<{ dark?: boolean }> = ({ dark = true }) => (
  <div style={{ position: 'absolute', right: 28, bottom: 20, fontFamily: FONT_UI, fontSize: 16, color: dark ? 'rgba(148,163,184,0.75)' : 'rgba(71,85,105,0.8)' }}>
    Map © OpenStreetMap contributors · © CARTO
  </div>
);

// Mono for machine labels: Consolas ships with Windows (the render host); never fall back to Courier.
export const MONO = "Consolas, 'Cascadia Mono', 'SF Mono', Menlo, monospace";
export const MONO_ADV = 0.55; // advance width per em
