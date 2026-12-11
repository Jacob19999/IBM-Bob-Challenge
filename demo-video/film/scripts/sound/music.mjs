// Builds the music bed (public/audio/music/music-bed.wav) from two parts:
//  - the synthesised night drone (synth-bed.wav, from synth.mjs) for the cold open, cut at the brand flip;
//  - "Your Breath" by Eugenio Mininni (Mixkit, Stock Music Free License) from the flip to the end.
//    Download: https://assets.mixkit.co/music/634/634.mp3 → public/audio/music/mixkit-634.mp3
// The track's drop (88.37 s in the source) lands on the flip. A beat-aligned jump of exactly 4 bars,
// hidden under the phone call where the music is ducked, makes its outro start on the logo lockup.
// usage (from film/): node scripts/sound/music.mjs   (needs ffmpeg on PATH or FFMPEG=...)
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FF = process.env.FFMPEG || 'ffmpeg';
const M = (f) => path.join(ROOT, 'public/audio/music', f);
const shots = fs.readFileSync(path.join(ROOT, 'src/tokens.ts'), 'utf8');
const shotStart = (id) => +shots.match(new RegExp(`\\['${id}',\\s*(\\d+)`))[1];
const TOTAL = +shots.match(/TOTAL\s*=\s*(\d+)/)?.[1] || 5313;

const FPS = 30, BEAT = 60 / 95.7;
const FLIP = (shotStart('S6') + 66) / FPS; // night → day cut (S6 impact)
const DROP = 88.37; // source onset of the drop
const OFF_A = DROP - FLIP; // source time = film time + OFF_A
const OFF_B = OFF_A - 16 * BEAT; // 4 bars back: outro begins on the S18 lockup
const X = (shotStart('S15') + 300) / FPS; // jump point, mid-call (music ducked to 20 %)
const XF = 1.5, END = TOTAL / FPS, TAIL = 2.0;
const GAIN_DB = -8.5; // track level relative to the source master

const f = (x) => x.toFixed(3);
const graph = [
  `[0:a]atrim=0:${f(FLIP + 0.06)},afade=t=out:st=${f(FLIP)}:d=0.06,aresample=48000[n]`,
  `[1:a]atrim=${f(FLIP + OFF_A)}:${f(X + XF / 2 + OFF_A)},asetpts=PTS-STARTPTS,afade=t=in:d=0.005,afade=t=out:st=${f(X - XF / 2 - FLIP)}:d=${XF},volume=${GAIN_DB}dB,aresample=48000,adelay=${Math.round(FLIP * 1000)}:all=1[a]`,
  `[1:a]atrim=${f(X - XF / 2 + OFF_B)}:${f(END + OFF_B)},asetpts=PTS-STARTPTS,afade=t=in:d=${XF},afade=t=out:st=${f(END - TAIL - (X - XF / 2))}:d=${TAIL},volume=${GAIN_DB}dB,aresample=48000,adelay=${Math.round((X - XF / 2) * 1000)}:all=1[b]`,
  `[n][a][b]amix=inputs=3:normalize=0:duration=longest,atrim=0:${f(END)}[out]`,
].join(';');
const r = spawnSync(FF, ['-v', 'error', '-y', '-i', M('synth-bed.wav'), '-i', M('mixkit-634.mp3'), '-filter_complex', graph, '-map', '[out]', '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', M('music-bed.wav')], { stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status ?? 1);
console.log(`music-bed.wav: flip ${f(FLIP)} s, jump ${f(X)} s, lockup source ${f((shotStart('S18') + 136 + 38) / FPS + OFF_B)} s`);
