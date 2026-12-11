// S4 · Under-referral — `paper-title-card` + DigitRoll (demos/typography/paper-title-card/PaperTitleCard.tsx),
// re-skinned from paper to BurnRoute's dark canvas. A big "66%" rolls in, then the sentence presses in
// word by word (scale 1.28→1 + blur→0), one accent word ("transfer") with the accent underline drawing under it.
// Source: Huang, Forst & Friedman, J Burn Care Res 2021 — 66% of patients treated in facilities without
// specialised burn teams met ABA referral criteria (Illinois, 2010–2015).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { Stage } from '../fixtures/Look';
import { EASE, ramp } from '../fixtures/Polish';
import { LOOK_DARK, SourceLine } from '../theme';
import { C, FONT_DISPLAY } from '../tokens';

const WORDS: { text: string; accent?: boolean; br?: boolean }[] = [
  { text: 'of' }, { text: 'patients' }, { text: 'treated' }, { text: 'outside' }, { text: 'a' }, { text: 'burn' }, { text: 'center', br: true },
  { text: 'met' }, { text: 'the' }, { text: 'criteria' }, { text: 'for' }, { text: 'transfer.', accent: true },
];
const DIGITS = '0123456789';

const BigRoll: React.FC<{ value: string; delay: number; size: number }> = ({ value, delay, size }) => {
  const frame = useCurrentFrame();
  const lineH = size * 1.05;
  return (
    <span style={{ display: 'inline-flex', overflow: 'hidden', height: lineH, alignItems: 'flex-start' }}>
      {value.split('').map((ch, i) => {
        const target = DIGITS.indexOf(ch);
        if (target < 0) return <span key={i} style={{ fontSize: size * 0.62, lineHeight: `${lineH}px`, marginLeft: size * 0.02 }}>{ch}</span>;
        const t = interpolate(frame, [delay + i * 4, delay + i * 4 + 26], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.25, 0.8, 0.25, 1) });
        const offset = (10 + target) * t * lineH;
        return (
          <span key={i} style={{ display: 'inline-block', height: lineH }}>
            <span style={{ display: 'block', transform: `translateY(${-offset}px)` }}>
              {(DIGITS + DIGITS).split('').map((d, j) => (
                <span key={j} style={{ display: 'block', lineHeight: `${lineH}px`, fontVariantNumeric: 'tabular-nums' }}>{d}</span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
};

export const S04UnderReferral: React.FC = () => {
  const frame = useCurrentFrame();
  const numT = ramp(frame, 0, 14, EASE.out);
  const W0 = 30; // words start after the number lands
  const underline = interpolate(frame, [W0 + 12 * 4 + 6, W0 + 12 * 4 + 26], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.3, 0, 0.2, 1) });
  const pulse = ramp(frame, 26, 10, EASE.out) * (1 - ramp(frame, 36, 30, EASE.out));

  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Stage look={LOOK_DARK} keyLight={{ x: 0.5, y: 0.3 }} fill={null} intensity={0.45} vignette={0.6} />
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ textAlign: 'center', marginTop: -40 }}>
          <div style={{
            fontFamily: FONT_DISPLAY, fontSize: 300, fontWeight: 700, color: '#fb923c', letterSpacing: '-0.04em', lineHeight: 1,
            opacity: numT, textShadow: `0 0 ${(40 + 60 * pulse).toFixed(0)}px rgba(234,88,12,${(0.25 + 0.35 * pulse).toFixed(2)})`,
          }}>
            <BigRoll value="66%" delay={2} size={300} />
          </div>
          <div style={{
            marginTop: 34, fontFamily: FONT_DISPLAY, fontSize: 64, fontWeight: 600, lineHeight: 1.2, color: C.onDark, letterSpacing: '-0.015em',
            display: 'flex', flexWrap: 'wrap', justifyContent: 'center', columnGap: '0.26em', maxWidth: 1500,
          }}>
            {WORDS.map((w, i) => {
              const d = W0 + i * 4;
              const t = interpolate(frame, [d, d + 9], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.2, 0.75, 0.3, 1) });
              return (
                <React.Fragment key={i}>
                  <span style={{ position: 'relative', display: 'inline-block', opacity: t, transform: `scale(${1.28 - 0.28 * t})`, filter: `blur(${(1 - t) * 7}px)`, color: w.accent ? '#fb923c' : undefined }}>
                    {w.text}
                    {w.accent && (
                      <span style={{ position: 'absolute', left: 0, right: '0.25em', bottom: -10, height: 6, borderRadius: 3, background: C.emergency, transform: `scaleX(${underline})`, transformOrigin: '0 50%' }} />
                    )}
                  </span>
                  {w.br && <span style={{ flexBasis: '100%', height: 0 }} />}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      </AbsoluteFill>
      <SourceLine text="Illinois statewide data, 2010–2015 · Huang et al., J Burn Care Res 2021" at={60} />
    </AbsoluteFill>
  );
};
