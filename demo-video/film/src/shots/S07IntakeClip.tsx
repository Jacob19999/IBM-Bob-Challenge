// S7 · Intake → run — real screen recording R1 in a 16:9 ScreenCard (ClipCard's role), light canvas.
// Card rises in from S6's daylight, slow push-in while the clip plays; the cut into S8 is a
// `shot-transitions · flash-cut` (camera push accelerates; the white bloom straddles the cut, see Film.tsx).
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { Stage } from '../fixtures/Look';
import { EASE, mix, ramp } from '../fixtures/Polish';
import { ScreenCard } from '../ScreenCard';
import { CLIPS, CLIP_START } from '../clips';
import { LOOK_LIGHT, LowerThird } from '../theme';

const DUR = 330;

export const S07IntakeClip: React.FC = () => {
  const f = useCurrentFrame();
  const enter = ramp(f, 0, 26, EASE.snappy);
  const push = mix(1, 1.04, ramp(f, 20, DUR - 40, EASE.smooth));
  const rush = Math.pow(ramp(f, DUR - 12, 12, EASE.linear), 2); // flash-cut: accelerate into the cut
  const s = mix(0.94, 1, enter) * push * (1 + 0.22 * rush);
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Stage look={LOOK_LIGHT} keyLight={{ x: 0.5, y: 0.05 }} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ transform: `translateY(${mix(90, -18, enter).toFixed(2)}px) scale(${s.toFixed(4)})`, opacity: enter }}>
          <ScreenCard
            clip={CLIPS.R1}
            startFrom={CLIP_START.R1}
            url="burn-route.vercel.app/intake"
            label="R1 screen recording · intake → run"
            placeholder={{ src: 'textures/intake-result-full.png', texW: 1920, texH: 4785, x: 222, scale: 1.3, y0: 40, y1: 1830, dur: DUR - 20 }}
          />
        </div>
      </AbsoluteFill>
      <LowerThird text="No EHR login · no patient identifiers · synthetic case" at={34} until={DUR - 26} />
    </AbsoluteFill>
  );
};
