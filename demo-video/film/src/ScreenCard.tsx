// ScreenCard — 16:9 sibling of ShotCraft's ClipCard (assets/lib/ClipCard.tsx is square-only).
// A browser-window card that plays one of your screen recordings (OffthreadVideo, trimmed with startFrom),
// or, until the file exists, a placeholder built from the matching page capture with a visible tag.
import React from 'react';
import { Img, OffthreadVideo, staticFile, useCurrentFrame } from 'remotion';
import { C, FONT_UI } from './tokens';

export const CARD_W = 1600;
export const CARD_H = 900;
const BAR = 46;

export type Placeholder = {
  src: string; // texture under public/
  texW: number; // texture size in CSS px (captures are @2x)
  texH: number;
  // camera over the texture: y offset (CSS px) at the start and end of the shot, optional scale
  y0: number;
  y1: number;
  x?: number;
  scale?: number;
  dur: number;
};

export const ScreenCard: React.FC<{
  clip: string | null; // path under public/, e.g. 'clips/R1.mp4'
  startFrom?: number;
  url: string;
  placeholder: Placeholder;
  label: string; // shown on the placeholder only
  volume?: number;
  children?: React.ReactNode; // overlays in card coordinates (blur boxes, annotations)
}> = ({ clip, startFrom = 0, url, placeholder: p, label, volume = 0, children }) => {
  const f = useCurrentFrame();
  const t = Math.min(1, Math.max(0, f / p.dur));
  const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const viewW = CARD_W;
  const k = (viewW / p.texW) * (p.scale ?? 1);
  const y = p.y0 + (p.y1 - p.y0) * ease;
  return (
    <div style={{
      width: CARD_W, height: CARD_H + BAR, borderRadius: 18, overflow: 'hidden', background: '#fff',
      boxShadow: '0 0 0 1px rgba(11,27,45,0.10), 0 30px 80px rgba(11,27,45,0.22), 0 8px 20px rgba(11,27,45,0.10)',
    }}>
      <div style={{ height: BAR, display: 'flex', alignItems: 'center', gap: 10, padding: '0 18px', background: 'rgb(236 239 244)', borderBottom: '1px solid rgb(226 232 240)' }}>
        {['#f87171', '#fbbf24', '#34d399'].map((c) => <span key={c} style={{ width: 13, height: 13, borderRadius: 7, background: c, opacity: 0.85 }} />)}
        <div style={{ marginLeft: 18, flex: 1, maxWidth: 620, height: 28, borderRadius: 14, background: '#fff', display: 'flex', alignItems: 'center', padding: '0 16px', fontFamily: FONT_UI, fontSize: 17, color: C.ink500, boxShadow: 'inset 0 0 0 1px rgb(226 232 240)' }}>
          {url}
        </div>
      </div>
      <div style={{ position: 'relative', width: CARD_W, height: CARD_H, overflow: 'hidden', background: C.canvasLight }}>
        {clip ? (
          <OffthreadVideo src={staticFile(clip)} startFrom={startFrom} volume={volume} muted={volume === 0} style={{ width: CARD_W, height: CARD_H, objectFit: 'cover' }} />
        ) : (
          <>
            <Img src={staticFile(p.src)} style={{
              position: 'absolute', left: -(p.x ?? 0) * k, top: -y * k, width: p.texW * k, height: p.texH * k,
            }} />
            <div style={{
              position: 'absolute', right: 20, top: 18, padding: '8px 14px', borderRadius: 10, background: 'rgba(11,27,45,0.82)', color: '#fff',
              fontFamily: FONT_UI, fontSize: 18, fontWeight: 600, letterSpacing: '0.04em',
            }}>PLACEHOLDER · {label}</div>
          </>
        )}
        {children}
      </div>
    </div>
  );
};
