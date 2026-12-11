// BurnRoute design tokens, from triaggent/apps/web/app/globals.css + layout.tsx.
// Storyboard §3 — "Night shift → clinical daylight". No separate promo skin.
export const C = {
  canvasLight: 'rgb(244 246 250)',
  canvasDark: 'rgb(11 15 20)',
  surfaceDark: 'rgb(20 26 34)',
  lineDark: 'rgba(255,255,255,0.10)',
  surfaceLight: '#ffffff',
  lineLight: 'rgb(226 232 240)',
  ink900: 'rgb(11 27 45)',
  ink700: 'rgb(51 65 85)',
  ink500: 'rgb(71 85 105)',
  ink300: 'rgb(148 163 184)',
  onDark: 'rgb(241 245 249)',
  onDarkMuted: 'rgb(148 163 184)',
  emergency: 'rgb(234 88 12)',
  emergencySoft: 'rgba(234,88,12,0.16)',
  go: 'rgb(5 150 105)',
  goSoft: 'rgba(5,150,105,0.14)',
  stop: 'rgb(220 38 38)',
  stopSoft: 'rgba(220,38,38,0.12)',
  nav: 'rgb(29 78 216)',
  navSoft: 'rgba(29,78,216,0.12)',
} as const;

export const FONT_UI = "'Inter', 'Segoe UI', system-ui, sans-serif";
export const FONT_DISPLAY = "'IBM Plex Sans', 'Inter', 'Segoe UI', system-ui, sans-serif";

// Motion tokens: main moves ~24 f, bezier(0.2,0,0,1) ease-out, no overshoot.
export const FPS = 30;

// Shot table (frames). Keep in sync with demo-video/storyboard.md §5.
export const SHOTS = [
  ['S1', 0, 240], ['S2', 240, 630], ['S3', 630, 885], ['S4', 885, 1155],
  ['S5', 1155, 1395], ['S6', 1395, 1575], ['S7', 1575, 1905], ['S8', 1905, 2187],
  ['S9', 2187, 2517], ['S10', 2517, 2847], ['S11', 2847, 3092], ['S12', 3092, 3242],
  ['S13', 3242, 3407], ['S14', 3407, 3677], ['S15', 3677, 4377], ['S16', 4377, 4662],
  ['S17', 4662, 4962], ['S18', 4962, 5313],
] as const;
export const TOTAL = 5313;
