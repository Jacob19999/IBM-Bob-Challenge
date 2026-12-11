// S2 · Four questions — `pill-slot-cycle` (demos/typography/pill-slot-cycle/PillSlotCycle.tsx), BurnRoute dark.
// Fixed stem "Four questions:" + a pill that rolls one slot per spoken question. Instead of the demo's
// closing sentence (it would need a different stem), the last pill stays and a sub-line lands under the row:
// "Today: memory and phone trees." Swap frames are props so they can be re-timed to the recorded VO.
import React, { useLayoutEffect, useRef, useState } from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { EASE, mix, ramp } from '../fixtures/Polish';
import { Stage } from '../fixtures/Look';
import { LOOK_DARK } from '../theme';
import { C, FONT_DISPLAY, FONT_UI } from '../tokens';

type IconKey = 'center' | 'which' | 'mode' | 'bed';
const PILLS: { label: string; icon: IconKey }[] = [
  { label: 'Burn center?', icon: 'center' },
  { label: 'Which one?', icon: 'which' },
  { label: 'Ground or air?', icon: 'mode' },
  { label: 'Open bed?', icon: 'bed' },
];
const STEM = 'Four questions:';
const SWAP = 8;
const STEM_LEFT = 250;
const STEM_GAP = 36;

// Default beats (frames inside S2), matched to script §1 at ~150 wpm. Re-time from the VO take.
// Re-timed to the narration take: each pill lands ~4 f before its question is spoken.
export const S2_BEATS = { pills: [88, 139, 160, 198], sub: 270 };

const Icon: React.FC<{ k: IconKey }> = ({ k }) => {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg width={34} height={34} viewBox="0 0 24 24" style={{ display: 'block' }}>
      {k === 'center' && (<><path d="M4 20V8l8-4 8 4v12" {...p} /><path d="M12 9v6M9 12h6M4 20h16" {...p} /></>)}
      {k === 'which' && (<><path d="M12 21s-6-5.2-6-10a6 6 0 0 1 12 0c0 4.8-6 10-6 10z" {...p} /><circle cx="12" cy="11" r="2.2" {...p} /></>)}
      {k === 'mode' && (<><path d="M3 15h11V8H3zM14 11h4l3 3v1h-7" {...p} /><circle cx="7" cy="17.5" r="1.6" {...p} /><circle cx="17" cy="17.5" r="1.6" {...p} /></>)}
      {k === 'bed' && (<><path d="M3 19V6M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6" {...p} /><circle cx="7" cy="11" r="2" {...p} /></>)}
    </svg>
  );
};

const Pill: React.FC<{ label: string; icon: IconKey; lift?: number; style?: React.CSSProperties }> = ({ label, icon, lift = 0, style }) => (
  <div style={{
    display: 'inline-flex', alignItems: 'center', gap: 18, padding: '14px 40px 14px 18px', borderRadius: 999,
    background: 'linear-gradient(180deg, #1d2530 0%, #161c25 100%)',
    border: '1px solid rgba(255,255,255,0.12)',
    boxShadow: `inset 0 1px 0 rgba(255,255,255,0.08), 0 ${(6 + lift * 24).toFixed(1)}px ${(18 + lift * 40).toFixed(1)}px rgba(0,0,0,${(0.35 + lift * 0.2).toFixed(2)})`,
    fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 72, letterSpacing: '-0.02em', color: C.onDark, whiteSpace: 'nowrap', ...style,
  }}>
    <span style={{
      width: 66, height: 66, borderRadius: 18, background: C.emergencySoft, boxShadow: 'inset 0 0 0 1px rgba(234,88,12,0.3)',
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: '#fb923c', flexShrink: 0,
    }}><Icon k={icon} /></span>
    {label}
  </div>
);

const VBlur: React.FC<{ id: string; std: number }> = ({ id, std }) => (
  <svg width={0} height={0} style={{ position: 'absolute' }} aria-hidden>
    <filter id={id} x="-10%" y="-60%" width="120%" height="220%"><feGaussianBlur stdDeviation={`0 ${std.toFixed(2)}`} /></filter>
  </svg>
);
const inYAt = (bf: number) => mix(120, 0, ramp(bf, 0, SWAP, EASE.snappy));
const outYAt = (bf: number) => mix(0, -130, ramp(bf, 0, SWAP - 1, EASE.exit));

export const S02FourQuestions: React.FC<{ beats?: typeof S2_BEATS }> = ({ beats = S2_BEATS }) => {
  const frame = useCurrentFrame();
  const measureRef = useRef<HTMLDivElement>(null);
  const [rowW, setRowW] = useState(1400);
  useLayoutEffect(() => { if (measureRef.current) setRowW(measureRef.current.offsetWidth || 1400); }, []);

  const stemT = ramp(frame, 0, 14, EASE.out);
  const B = beats.pills;
  let idx = -1;
  for (let i = 0; i < B.length; i++) if (frame >= B[i]) idx = i;
  const beatFrame = idx >= 0 ? frame - B[idx] : 0;

  // After the last question lands, the row slides up a little and centres; the sub-line rises below.
  const subT = ramp(frame, beats.sub, 18, EASE.snappy);
  const centerT = ramp(frame, beats.sub - 6, 26, EASE.smooth);
  const shiftX = centerT * ((1920 - rowW) / 2 - STEM_LEFT);
  const shiftY = -70 * centerT;

  const stemStyle: React.CSSProperties = { fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 96, color: C.onDark, letterSpacing: '-0.03em', whiteSpace: 'nowrap' };

  let slot: React.ReactNode = null;
  if (idx >= 0) {
    const incoming = PILLS[idx];
    const outgoing = idx > 0 ? PILLS[idx - 1] : null;
    const inT = ramp(beatFrame, 0, SWAP, EASE.snappy);
    const inY = inYAt(beatFrame);
    const inBlur = Math.min(14, Math.abs(inYAt(beatFrame + 0.5) - inYAt(beatFrame - 0.5)) * 0.55);
    const outT = ramp(beatFrame, 0, SWAP - 1, EASE.exit);
    const outY = outYAt(beatFrame);
    const outBlur = Math.min(12, Math.abs(outYAt(beatFrame + 0.5) - outYAt(beatFrame - 0.5)) * 0.45);
    slot = (
      <div style={{ position: 'relative', display: 'inline-block', perspective: 1400 }}>
        <VBlur id="s2-in" std={inBlur} />
        <VBlur id="s2-out" std={outBlur} />
        <Pill label={incoming.label} icon={incoming.icon} style={{ visibility: 'hidden' }} />
        {outgoing && outT < 1 && (
          <div style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '50% 100%', transform: `translateY(${outY.toFixed(2)}px) rotateX(${(34 * outT).toFixed(2)}deg) scale(${mix(1, 0.94, outT).toFixed(4)})`, opacity: 1 - outT, filter: outBlur > 0.3 ? 'url(#s2-out)' : undefined }}>
            <Pill label={outgoing.label} icon={outgoing.icon} lift={outT} />
          </div>
        )}
        <div style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '50% 0%', transform: `translateY(${inY.toFixed(2)}px) rotateX(${(-38 * (1 - inT)).toFixed(2)}deg) scale(${mix(0.94, 1, inT).toFixed(4)})`, opacity: idx === 0 ? inT : Math.min(1, inT * 1.6), filter: inBlur > 0.3 ? 'url(#s2-in)' : undefined }}>
          <Pill label={incoming.label} icon={incoming.icon} lift={1 - inT} />
        </div>
      </div>
    );
  }

  // Progress ticks: four small dots under the row, one fills per question.
  const ticks = PILLS.map((_, i) => ramp(frame, B[i], 10, EASE.out));

  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Stage look={LOOK_DARK} keyLight={{ x: 0.35, y: 0.2 }} fill={null} intensity={0.35} vignette={0.6} />
      <div ref={measureRef} style={{ position: 'absolute', visibility: 'hidden', display: 'flex', alignItems: 'center', gap: STEM_GAP }}>
        <span style={stemStyle}>{STEM}</span>
        <Pill label={PILLS[PILLS.length - 1].label} icon={PILLS[PILLS.length - 1].icon} />
      </div>
      <div style={{
        position: 'absolute', left: STEM_LEFT, top: 520, display: 'flex', alignItems: 'center', gap: STEM_GAP,
        transform: `translate(${shiftX.toFixed(2)}px, calc(-50% + ${((1 - stemT) * 50 + shiftY).toFixed(2)}px))`,
        opacity: stemT, filter: stemT < 0.98 ? `blur(${((1 - stemT) * 6).toFixed(2)}px)` : undefined,
      }}>
        <span style={stemStyle}>{STEM}</span>
        {slot}
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 640 + shiftY, display: 'flex', justifyContent: 'center', gap: 18, opacity: stemT * (1 - subT) }}>
        {ticks.map((t, i) => (
          <span key={i} style={{ width: 14, height: 14, borderRadius: 7, background: t > 0 ? `rgba(234,88,12,${(0.25 + 0.75 * t).toFixed(2)})` : 'rgba(255,255,255,0.14)' }} />
        ))}
      </div>
      <div style={{
        position: 'absolute', left: 0, right: 0, top: 600, textAlign: 'center', fontFamily: FONT_UI, fontSize: 52, fontWeight: 500,
        color: C.onDarkMuted, opacity: subT, transform: `translateY(${((1 - subT) * 24).toFixed(2)}px)`, letterSpacing: '-0.01em',
      }}>
        Today: <span style={{ color: C.onDark, fontWeight: 650 }}>memory and phone trees.</span>
      </div>
    </AbsoluteFill>
  );
};
