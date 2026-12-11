// usage: node process.mjs <takesdir> <outdir(public/audio/vo)> <vojson>
import fs from 'fs'; import path from 'path'; import { execFileSync } from 'child_process';
import { H } from './env.mjs';
const FF = process.env.FFMPEG || 'ffmpeg';
const [takes, out, vojson] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const ff = (args) => execFileSync(FF, ['-hide_banner', '-nostats', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const ffErr = (args) => { try { return execFileSync(FF, ['-hide_banner', '-nostats', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) + ''; } catch (e) { return String(e.stderr); } };
const stderrOf = (args) => { const r = require_spawn(args); return r; };
import { spawnSync } from 'child_process';
function require_spawn(args) { const r = spawnSync(FF, ['-hide_banner', '-nostats', ...args], { encoding: 'utf8' }); return r.stderr; }
const result = {};
for (const f of fs.readdirSync(takes).filter((f) => f.endsWith('.json')).sort()) {
  const meta = JSON.parse(fs.readFileSync(path.join(takes, f), 'utf8'));
  const id = meta.id;
  const src = path.join(takes, `${id}-multi.wav`);
  // agent = the louder channel
  const vols = [0, 1].map((c) => +(/mean_volume: (-?[\d.]+)/.exec(stderrOf(['-i', src, '-af', `pan=mono|c0=c${c},volumedetect`, '-f', 'null', '-']))?.[1] ?? -99));
  const ch = vols[0] > vols[1] ? 0 : 1;
  const sd = stderrOf(['-i', src, '-af', `pan=mono|c0=c${ch},silencedetect=n=-48dB:d=0.35`, '-f', 'null', '-']);
  const total = +(/Duration: (\d+):(\d+):([\d.]+)/.exec(stderrOf(['-i', src]))?.slice(1).reduce((a, v, i) => a + v * [3600, 60, 1][i], 0));
  const ends = [...sd.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
  const starts = [...sd.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]);
  const speechStart = starts[0] === 0 ? ends[0] : 0;
  const lastStart = starts.filter((s) => s > speechStart).pop();
  const speechEnd = lastStart ?? total;
  const a = Math.max(0, speechStart - 0.06), b = speechEnd + 0.18;
  // word timings from Retell (relative to call); align by first word start vs detected onset
  const g = await (await fetch(`https://api.retellai.com/v2/get-call/${meta.call_id}`, { headers: H })).json();
  const words = (g.transcript_object || []).filter((t) => t.role === 'agent').flatMap((t) => t.words || []);
  const off = words.length ? speechStart - words[0].start : 0;
  const tmp = path.join(out, `${id}.tmp.wav`);
  ff(['-y', '-i', src, '-af', `pan=mono|c0=c${ch},atrim=${a.toFixed(3)}:${b.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:d=0.01,areverse,afade=t=in:d=0.08,areverse,aresample=48000:resampler=soxr`, '-c:a', 'pcm_s16le', tmp]);
  const I = +[...stderrOf(['-i', tmp, '-af', 'ebur128', '-f', 'null', '-']).matchAll(/I:\s+(-?[\d.]+) LUFS/g)].pop()[1];
  const gain = -17 - I;
  ff(['-y', '-i', tmp, '-af', `volume=${gain.toFixed(2)}dB,alimiter=limit=0.89:level=disabled`, '-c:a', 'pcm_s16le', path.join(out, `${id}.wav`)]);
  fs.unlinkSync(tmp);
  const dur = b - a;
  result[id] = {
    file: `audio/vo/${id}.wav`, sec: +dur.toFixed(3), frames: Math.ceil(dur * 30), lufsIn: I,
    words: words.map((w) => ({ w: w.word, s: +(w.start + off - a).toFixed(3), e: +(w.end + off - a).toFixed(3) })),
  };
  console.log(id, 'ch', ch, 'speech', speechStart.toFixed(2), '-', speechEnd.toFixed(2), 'dur', dur.toFixed(2), 's', 'I', I, 'words', words.length, 'off', off.toFixed(2));
}
fs.writeFileSync(vojson, JSON.stringify(result, null, 1));
