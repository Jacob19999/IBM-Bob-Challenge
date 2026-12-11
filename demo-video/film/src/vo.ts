// Narration: one Retell web-call take per shot (agent channel, trimmed, -17 LUFS) in public/audio/vo/ (git-ignored).
// voTakes.json holds each take's length and Retell's word timings (seconds into the trimmed take).
// A cue starts LEAD frames into its shot unless `at` says otherwise; `from`/`to` (seconds) play part of a take.
import takes from './voTakes.json';
import { SHOTS } from './tokens';

type Take = { file: string; sec: number; frames: number; words: { w: string; s: number; e: number }[] };
export const VO_TAKES = takes as Record<string, Take>;
const LEAD = 12;
export const S18_LOCK = 136; // S18 frame where the ring collapse starts (after the three spoken phrases)
const SPEC: { id: string; shot: string; at?: number; from?: number; to?: number }[] = [
  ...['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10', 'S11', 'S12', 'S13', 'S16', 'S17'].map((shot) => ({ id: `S${shot.slice(1).padStart(2, '0')}`, shot })),
  { id: 'S14', shot: 'S14', at: 30 }, // "…picks up the phone" ends on the Re-check click (232)
  { id: 'S18', shot: 'S18', to: 4.3 }, // "The right center. The right fluids. A confirmed bed."
  { id: 'S18', shot: 'S18', at: S18_LOCK + 58, from: 4.4 }, // "BurnRoute: ready when seconds matter." on the wordmark
];
const start = (shot: string) => SHOTS.find(([id]) => id === shot)![1];
export const VO_CUES = SPEC.filter((c) => VO_TAKES[c.id]).map((c) => {
  const t = VO_TAKES[c.id];
  const from = c.from ?? 0;
  const to = c.to ?? t.sec;
  return { key: `${c.id}-${from}`, id: c.id, at: start(c.shot) + (c.at ?? LEAD), trimBefore: Math.round(from * 30), frames: Math.ceil((to - from) * 30), file: t.file };
});
// Frame (within its shot, for a default-placed cue) where word n of a take starts.
export const voWordFrame = (id: string, n: number, at = LEAD) => at + Math.round((VO_TAKES[id]?.words[n]?.s ?? 0) * 30);
