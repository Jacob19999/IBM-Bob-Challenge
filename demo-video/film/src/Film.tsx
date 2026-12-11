import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile } from 'remotion';
import { ensureFonts } from './fonts';
import { C, FONT_UI, SHOTS } from './tokens';
import { SHOT_COMPONENTS } from './shots';
import { FlashCut } from './lib/FlashCut';
import { VO_CUES } from './vo';

// Flash-cuts that straddle a shot boundary (bloom peaks at ~40% of its duration = the cut).
const FLASH_CUTS = [{ at: SHOTS.find(([id]) => id === 'S8')![1], dur: 12 }];

export type FilmProps = { bgm: boolean };
export const filmSchemaDefaults: FilmProps = { bgm: true };

const Placeholder: React.FC<{ id: string }> = ({ id }) => (
  <AbsoluteFill style={{ background: C.canvasLight, alignItems: 'center', justifyContent: 'center',
    fontFamily: FONT_UI, color: C.ink500, fontSize: 48 }}>{id}</AbsoluteFill>
);

export const Film: React.FC<FilmProps> = () => {
  ensureFonts();
  return (
    <AbsoluteFill style={{ background: C.canvasDark }}>
      {SHOTS.map(([id, from, to]) => {
        const Comp = SHOT_COMPONENTS[id];
        return (
          <Sequence key={id} from={from} durationInFrames={to - from} name={id}>
            {Comp ? <Comp /> : <Placeholder id={id} />}
          </Sequence>
        );
      })}
      {VO_CUES.map(({ key, at, frames, trimBefore, file }) => (
        <Sequence key={key} from={at} durationInFrames={frames} name={`VO ${key}`} layout="none">
          <Audio src={staticFile(file)} trimBefore={trimBefore} />
        </Sequence>
      ))}
      {FLASH_CUTS.map(({ at, dur }) => (
        <Sequence key={at} from={at - Math.round(dur * 0.4)} durationInFrames={dur} name={`flash@${at}`}>
          <FlashCut duration={dur} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
