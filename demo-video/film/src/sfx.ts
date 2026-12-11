// Sound layer: synthesised SFX one-shots + music bed (scripts/sound/synth.mjs → public/audio/sfx, public/audio/music).
// Cues are written as shot + local frame of the on-screen event, never absolute frames (sound-design §4.5).
// Alignment (sound-design §4.6): Sequence.from = target − source lag − output offset. Percussive sounds are aligned on
// their onset (lag 0); whooshes/risers on their measured energy peak (sfxInfo.json peakF) or, for risers, their end.
import info from './sfxInfo.json';
import { SHOTS, TOTAL } from './tokens';
import { VO_CUES, S18_LOCK } from './vo';

type Src = keyof typeof info;
const OUTPUT_AUDIO_OFFSET_F = 1.28; // AAC priming (2048 samples @ 48 kHz) in Remotion's mp4 output; re-measure if the pipeline changes
const at = (shot: string, f: number) => SHOTS.find(([id]) => id === shot)![1] + f;
type Align = 'onset' | 'peak' | 'end';
const cue = (shot: string, f: number, src: Src, volume: number, align: Align = 'onset') => {
  const lag = align === 'onset' ? 0 : align === 'peak' ? info[src].peakF : info[src].sec * 30 - 1;
  return { from: Math.max(0, Math.round(at(shot, f) - lag - OUTPUT_AUDIO_OFFSET_F)), src, volume, frames: Math.ceil(info[src].sec * 30) };
};

export const SFX_CUES = [
  // S1 cold open: a quiet ER monitor under the opening line, then the rush into the title
  ...[6, 32, 58, 84, 110, 136, 162].map((f, i) => cue('S1', f, 'beep', 0.16 - i * 0.012)),
  cue('S1', 208, 'whooshLong', 0.32, 'peak'),
  // S2 pills land on each spoken question
  ...[88, 139, 160, 198].map((f, i) => cue('S2', f, i % 2 ? 'tickB' : 'tick', 0.24)),
  // S3 the 135 burn centres light up, then gather
  cue('S3', 62, 'shimmer', 0.24), cue('S3', 106, 'whoosh', 0.22, 'peak'),
  // S4 the 66 % rolls in, then the pulse
  cue('S4', 0, 'digits', 0.18), cue('S4', 26, 'thump', 0.34),
  // S5 drone dive and landing
  cue('S5', 56, 'whooshLong', 0.34, 'peak'), cue('S5', 60, 'thump', 0.3),
  // S6 night → day flip (whole-frame impact #1): riser → impact → sparkle
  cue('S6', 66, 'riser', 0.24, 'end'), cue('S6', 66, 'impact', 0.34), cue('S6', 69, 'shimmer', 0.2),
  // S8 flash cut, then a tick as each finding is tagged
  cue('S8', 0, 'whoosh', 0.22, 'peak'),
  ...[45, 70, 90, 111].map((f, i) => cue('S8', f, i % 2 ? 'tickB' : 'tick', 0.2 - i * 0.02)),
  // S9 the cursor's four clicks
  ...[52, 110, 168, 226].map((f) => cue('S9', f, 'click', 0.32)),
  // S10 push-in and the source trace
  cue('S10', 150, 'whoosh', 0.14, 'peak'), cue('S10', 172, 'marker', 0.1),
  // S11 sources appear, converge, verified
  ...[4, 12, 19, 27].map((f, i) => cue('S11', f, i % 2 ? 'tickB' : 'tick', 0.12)),
  cue('S11', 134, 'whooshLong', 0.18, 'peak'), cue('S11', 137, 'chime', 0.3),
  // S12 scan band, done
  cue('S12', 34, 'whooshLong', 0.1, 'peak'), cue('S12', 143, 'tick', 0.14),
  // S13 the packet types itself, confirmation cards
  cue('S13', 8, 'typing', 0.15), cue('S13', 84, 'tick', 0.18), cue('S13', 92, 'tickB', 0.15),
  // S14 freeze (shutter), marker loop, thaw move, the Re-check click
  cue('S14', 50, 'shutter', 0.34), cue('S14', 59, 'marker', 0.2), cue('S14', 205, 'whoosh', 0.2, 'peak'),
  cue('S14', 232, 'click', 0.36), cue('S14', 235, 'chimeSoft', 0.12),
  // S15: none — the real call audio plays
  // S16 crash zoom (whole-frame impact #2): riser → hit → confirmation
  cue('S16', 46, 'riserShort', 0.3, 'end'), cue('S16', 46, 'impact', 0.52), cue('S16', 48, 'chime', 0.28), cue('S16', 150, 'tick', 0.14),
  // S17 explode, callouts, assemble, title
  cue('S17', 50, 'whooshLong', 0.24, 'peak'),
  ...[70, 76, 82, 88, 94].map((f, i) => cue('S17', f, i % 2 ? 'tickB' : 'tick', 0.15 - i * 0.015)),
  cue('S17', 200, 'whooshRev', 0.2, 'peak'), cue('S17', 224, 'thump', 0.24),
  // S18 ring collapse → mark lands with the shockwave → sparkle
  cue('S18', S18_LOCK + 34, 'whooshLong', 0.26, 'peak'), cue('S18', S18_LOCK + 38, 'impact', 0.36), cue('S18', S18_LOCK + 40, 'shimmer', 0.24),
];

// Music bed level per frame: base level, ducked under narration (8-frame ramps) and nearly out under the call.
export const MUSIC = 'audio/music/music-bed2.wav';
const BASE = 0.5, VO_DUCK = 0.25, CALL_DUCK = 0.2;
const s15 = at('S15', 0), callEnd = at('S16', 46);
const vo = new Float32Array(TOTAL + 1);
for (const c of VO_CUES) for (let f = c.at - 10; f <= c.at + c.frames + 10; f++) {
  if (f < 0 || f > TOTAL) continue;
  const k = Math.min(1, (f - (c.at - 10)) / 8, (c.at + c.frames + 10 - f) / 8);
  vo[f] = Math.max(vo[f], k);
}
export const musicVolume = (f: number) => {
  const i = Math.max(0, Math.min(TOTAL, Math.round(f)));
  const call = Math.min(1, Math.max(0, (f - (s15 - 15)) / 15), Math.max(0, (callEnd - f) / 6));
  const duck = 1 - (1 - VO_DUCK) * vo[i];
  return BASE * duck * (1 - (1 - CALL_DUCK) * Math.max(0, call));
};
