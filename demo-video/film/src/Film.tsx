import React from 'react';
import { AbsoluteFill, Sequence } from 'remotion';
import { ensureFonts } from './fonts';
import { C, FONT_UI, SHOTS } from './tokens';
import { SHOT_COMPONENTS } from './shots';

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
    </AbsoluteFill>
  );
};
