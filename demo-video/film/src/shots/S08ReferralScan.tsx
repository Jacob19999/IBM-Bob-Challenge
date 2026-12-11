// S8 · Referral decision — `scanline-annotate-focus` (demos/effects/scanline-annotate-focus/ScanlineAnnotateFocus.tsx).
// Kept from the demo: strictly uniform machine scanline with a 140px "read" wash + dot matrix behind it,
// side carets with a Y readout, corner brackets that spring in from 76px out (damping 15, one overshoot) when
// the line crosses a block's bottom edge (≥4f apart), a 3f focus flash, a mono tag that wipes in and types,
// and a status row counting findings. Changed: the page is the real intake result (page capture
// intake-result-full.png, CSS 380..1540 × 1750..2290) and the machine colour is the app's nav blue.
import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { EASE, ramp, softShadow } from '../fixtures/Polish';
import { Stage, alpha, springAt } from '../fixtures/Look';
import { LOOK_LIGHT, LowerThird, MONO, MONO_ADV } from '../theme';
import { C, FONT_UI } from '../tokens';

const MACHINE = '#1d4ed8';
const INK = C.ink900;
const INK3 = '#94a3b8';

// Visible page region (CSS px of the 1920-wide page) and its on-screen scale
const VX = 380;
const VY = 1750;
const VW = 1160;
const VH = 472;
const K = 1.32;
const CHROME = 46;
const WW = Math.round(VW * K);
const WH = Math.round(VH * K) + CHROME;
const WX = Math.round((1920 - WW) / 2);
const WY = 236;

const SCAN0 = 12;
const SCAN1 = 136;
const Y0 = -20;
const Y1 = WH + 20;
const scanY = (f: number) => Y0 + (Y1 - Y0) * Math.min(1, Math.max(0, (f - SCAN0) / (SCAN1 - SCAN0)));
const frameAtY = (y: number) => SCAN0 + ((y - Y0) / (Y1 - Y0)) * (SCAN1 - SCAN0);

type Tag = 'right' | 'below';
type Target = { key: string; x: number; y: number; w: number; h: number; head: string; detail: string; tag: Tag; ft: number };
// Boxes in CSS px relative to (VX, VY); converted to window px below.
const RAW: Omit<Target, 'ft'>[] = [
  { key: 'criteria', x: 60, y: 73, w: 622, h: 20, head: 'CRITERIA', detail: '3 met', tag: 'right' },
  { key: 'acuity', x: 64, y: 176, w: 412, h: 26, head: 'ACUITY', detail: 'transfer now', tag: 'right' },
  { key: 'rules', x: 209, y: 265, w: 426, h: 21, head: 'RULES', detail: 'B03 · B05 · B15', tag: 'right' },
  { key: 'leg1', x: 64, y: 299, w: 516, h: 78, head: 'LEG 1', detail: 'trauma center', tag: 'below' },
  { key: 'leg2', x: 580, y: 299, w: 518, h: 78, head: 'LEG 2', detail: 'burn center', tag: 'below' },
];
const TARGETS: Target[] = (() => {
  const ts = RAW.map((t) => ({ ...t, x: t.x * K, y: CHROME + t.y * K, w: t.w * K, h: t.h * K, ft: 0 }));
  let prev = -99;
  for (const t of [...ts].sort((a, b) => a.y + a.h - (b.y + b.h))) {
    t.ft = Math.max(frameAtY(t.y + t.h), prev + 4);
    prev = t.ft;
  }
  return ts;
})();
const LAST_FIRE = Math.max(...TARGETS.map((t) => t.ft));

const Page: React.FC = () => (
  <div style={{ position: 'absolute', inset: 0, background: C.canvasLight }}>
    <Img src={staticFile('textures/intake-result-full.png')} style={{ position: 'absolute', left: -VX * K, top: CHROME - VY * K, width: 1920 * K, height: 4785 * K }} />
    <div style={{ position: 'absolute', left: 0, top: 0, width: WW, height: CHROME, background: 'rgb(236 239 244)', borderBottom: '1px solid rgb(226 232 240)', display: 'flex', alignItems: 'center', gap: 10, padding: '0 18px', boxSizing: 'border-box' }}>
      {['#f87171', '#fbbf24', '#34d399'].map((c) => <span key={c} style={{ width: 13, height: 13, borderRadius: 7, background: c, opacity: 0.85 }} />)}
      <div style={{ marginLeft: 18, width: 520, height: 28, borderRadius: 14, background: '#fff', display: 'flex', alignItems: 'center', padding: '0 16px', fontFamily: FONT_UI, fontSize: 17, color: C.ink500, boxShadow: 'inset 0 0 0 1px rgb(226 232 240)' }}>
        burn-route.vercel.app/intake
      </div>
    </div>
  </div>
);

const Bracket: React.FC<{ t: Target; frame: number }> = ({ t, frame }) => {
  const f = frame - t.ft;
  if (f < 0) return null;
  const s = springAt(frame, t.ft, { damping: 15, stiffness: 210 });
  const pad = 76 * (1 - s) + 8;
  const op = Math.min(1, f / 3);
  const arm = 34 - 12 * ramp(frame, t.ft + 3, 12, EASE.out);
  const flash = ramp(frame, t.ft + 3, 3, EASE.out) * (1 - ramp(frame, t.ft + 6, 12, EASE.out));
  const x = t.x - pad;
  const y = t.y - pad;
  const w = t.w + pad * 2;
  const h = t.h + pad * 2;
  const d = [
    `M${x} ${y + arm}V${y}H${x + arm}`,
    `M${x + w - arm} ${y}H${x + w}V${y + arm}`,
    `M${x + w} ${y + h - arm}V${y + h}H${x + w - arm}`,
    `M${x + arm} ${y + h}H${x}V${y + h - arm}`,
  ].join('');
  return (
    <>
      <div style={{ position: 'absolute', left: t.x - 8, top: t.y - 8, width: t.w + 16, height: t.h + 16, borderRadius: 8, background: alpha(MACHINE, 0.075 * flash), boxShadow: `inset 0 0 0 2px ${alpha(MACHINE, 0.4 * flash)}` }} />
      <svg width={WW} height={WH} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', opacity: op }}>
        <path d={d} fill="none" stroke={MACHINE} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </>
  );
};

const TAG_H = 50;
const CHAR_W = MONO_ADV * 32;
const tagWidth = (t: Target) => Math.round((t.head.length + 3 + t.detail.length) * CHAR_W + 34);

const Label: React.FC<{ t: Target; frame: number }> = ({ t, frame }) => {
  const s0 = t.ft + 5;
  if (frame < s0) return null;
  const rise = ramp(frame, s0, 12, EASE.out);
  const pop = ramp(frame, s0, 4, EASE.out);
  const full = `${t.head} · ${t.detail}`;
  const typedF = Math.min(full.length, (frame - s0) * 2.2 + 1);
  const typed = Math.floor(typedF);
  const w = tagWidth(t);
  const wNow = Math.min(w, typedF * CHAR_W + 34);
  const typing = typed < full.length;
  const x = t.tag === 'right' ? t.x + t.w + 22 : t.x;
  const y = t.tag === 'right' ? t.y + (t.h - TAG_H) / 2 : t.y + t.h + 16;
  const head = full.slice(0, Math.min(typed, t.head.length));
  const rest = typed > t.head.length ? full.slice(t.head.length, typed) : '';
  return (
    <div style={{
      position: 'absolute', left: x, top: y, width: wNow, height: TAG_H, borderRadius: 10, background: MACHINE,
      boxShadow: `0 10px 22px -10px ${alpha('#0c1a5a', 0.55)}, inset 0 1px 0 rgba(255,255,255,0.22)`,
      opacity: pop, overflow: 'hidden', transform: `translateY(${((1 - rise) * 8).toFixed(2)}px)`,
      display: 'flex', alignItems: 'center', paddingLeft: 17, boxSizing: 'border-box',
      font: `600 32px ${MONO}`, letterSpacing: 0, whiteSpace: 'pre', color: '#ffffff',
    }}>
      <span style={{ fontWeight: 750 }}>{head}</span>
      <span style={{ color: 'rgba(255,255,255,0.8)', fontWeight: 500 }}>{rest}</span>
      {typing && <span style={{ display: 'inline-block', width: 14, height: 30, marginLeft: 2, background: 'rgba(255,255,255,0.85)' }} />}
    </div>
  );
};

export const S08ReferralScan: React.FC = () => {
  const frame = useCurrentFrame();
  const ly = scanY(frame);
  const lineOn = ramp(frame, SCAN0 - 4, 5, EASE.out) * (1 - ramp(frame, SCAN1, 8, EASE.exit));
  const fired = TARGETS.filter((t) => frame >= t.ft).length;
  const done = ramp(frame, LAST_FIRE + 8, 8, EASE.out);
  const push = 1 + 0.03 * ramp(frame, 0, 240, EASE.swift);
  const statusIn = ramp(frame, 0, 10, EASE.out);
  const scanProg = Math.min(1, Math.max(0, (frame - SCAN0) / (SCAN1 - SCAN0)));

  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Stage look={LOOK_LIGHT} keyLight={{ x: 0.3, y: 0.05 }} fill={{ x: 0.9, y: 0.95 }} vignette={0.2} />
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${push.toFixed(5)})`, transformOrigin: '50% 52%' }}>
        <div style={{ position: 'absolute', left: WX, top: WY - 82, width: WW, height: 48, opacity: statusIn, font: `600 28px ${MONO}`, color: INK, display: 'flex', alignItems: 'center' }}>
          <div style={{ width: 14, height: 14, borderRadius: 7, marginRight: 16, background: done > 0.5 ? MACHINE : alpha(MACHINE, 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(frame / 3))), boxShadow: `0 0 0 6px ${alpha(MACHINE, 0.12)}` }} />
          <span style={{ color: done > 0.5 ? MACHINE : INK, letterSpacing: '0.06em' }}>{done > 0.5 ? 'REFERRAL DECIDED' : 'APPLYING ABA CRITERIA'}</span>
          <span style={{ color: INK3, marginLeft: 18, fontWeight: 500 }}>synthetic case</span>
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 20 }}>
            <div style={{ width: 220, height: 6, borderRadius: 3, background: alpha(INK, 0.1), overflow: 'hidden' }}>
              <div style={{ width: `${(scanProg * 100).toFixed(2)}%`, height: '100%', background: MACHINE, borderRadius: 3 }} />
            </div>
            <span style={{ fontVariantNumeric: 'tabular-nums', letterSpacing: '0.04em' }}>
              <span style={{ color: INK3, fontWeight: 500 }}>FINDINGS </span>
              <span style={{ color: fired === TARGETS.length ? MACHINE : INK }}>{String(fired).padStart(2, '0')}</span>
              <span style={{ color: INK3 }}> / {String(TARGETS.length).padStart(2, '0')}</span>
            </span>
          </div>
        </div>

        <div style={{ position: 'absolute', left: WX, top: WY, width: WW, height: WH, borderRadius: 18, overflow: 'hidden', boxShadow: `${softShadow(30, { color: '#0b1b2d', strength: 1.1 })}, 0 0 0 1px ${alpha(INK, 0.08)}` }}>
          <Page />
          {lineOn > 0.01 && (
            <>
              <div style={{ position: 'absolute', left: 0, width: WW, top: ly - 140, height: 140, opacity: lineOn, background: `linear-gradient(180deg, ${alpha(MACHINE, 0)} 0%, ${alpha(MACHINE, 0.05)} 60%, ${alpha(MACHINE, 0.13)} 100%)` }} />
              <div style={{
                position: 'absolute', left: 0, width: WW, top: ly - 90, height: 90, opacity: lineOn * 0.8,
                backgroundImage: `radial-gradient(circle, ${alpha(MACHINE, 0.55)} 1.3px, transparent 1.9px)`, backgroundSize: '18px 18px',
                WebkitMaskImage: 'linear-gradient(180deg, transparent, #000)', maskImage: 'linear-gradient(180deg, transparent, #000)',
              }} />
              <div style={{ position: 'absolute', left: 0, width: WW, top: ly - 1.5, height: 3, opacity: lineOn, background: MACHINE, boxShadow: `0 0 10px ${alpha(MACHINE, 0.55)}, 0 0 28px ${alpha(MACHINE, 0.3)}` }} />
            </>
          )}
        </div>

        {lineOn > 0.01 && (
          <div style={{ opacity: lineOn }}>
            <svg width={22} height={26} viewBox="0 0 22 26" style={{ position: 'absolute', left: WX - 30, top: WY + ly - 13 }}>
              <path d="M2 2 L20 13 L2 24 Z" fill={MACHINE} />
            </svg>
            <svg width={22} height={26} viewBox="0 0 22 26" style={{ position: 'absolute', left: WX + WW + 8, top: WY + ly - 13 }}>
              <path d="M20 2 L2 13 L20 24 Z" fill={MACHINE} />
            </svg>
            <div style={{ position: 'absolute', left: WX - 150, top: WY + ly - 14, width: 112, textAlign: 'right', font: `600 22px ${MONO}`, color: MACHINE, fontVariantNumeric: 'tabular-nums' }}>
              Y {String(Math.max(0, Math.round(ly))).padStart(4, '0')}
            </div>
          </div>
        )}

        <div style={{ position: 'absolute', left: WX, top: WY, width: WW, height: WH }}>
          {TARGETS.map((t) => <Bracket key={t.key} t={t} frame={frame} />)}
          {TARGETS.map((t) => <Label key={t.key} t={t} frame={frame} />)}
        </div>
      </div>
      <LowerThird text="American Burn Association criteria · rules B01–B17" at={24} until={226} />
    </AbsoluteFill>
  );
};
