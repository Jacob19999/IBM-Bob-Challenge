// Measures where SFX land in a render: node scripts/sound/xcorr.mjs <render.wav (mono 48k s16)> <sfx name> <expected frame> [...]
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readWav = (f) => { const b = fs.readFileSync(f); let o = 12; while (b.toString('ascii', o, o + 4) !== 'data') o += 8 + b.readUInt32LE(o + 4); const n = b.readUInt32LE(o + 4) / 2, ch = b.readUInt16LE(22); const x = new Float32Array(Math.floor(n / ch)); for (let i = 0; i < x.length; i++) { let s = 0; for (let c = 0; c < ch; c++) s += b.readInt16LE(o + 8 + (i * ch + c) * 2); x[i] = s / ch / 32768; } return x; };
const [render, ...pairs] = process.argv.slice(2);
const y = readWav(render);
for (let k = 0; k < pairs.length; k += 2) {
  const tpl = readWav(path.join(ROOT, 'public/audio/sfx', `${pairs[k]}.wav`)).subarray(0, 2400); // first 50 ms
  const exp = Math.round(+pairs[k + 1] / 30 * 48000);
  let best = -1, at = 0; const tn = Math.sqrt(tpl.reduce((a, v) => a + v * v, 0));
  for (let lag = -9600; lag <= 9600; lag += 4) { const s0 = exp + lag; if (s0 < 0) continue; let d = 0, e = 0; for (let i = 0; i < tpl.length; i++) { const v = y[s0 + i] || 0; d += v * tpl[i]; e += v * v; } const c = d / (tn * Math.sqrt(e) + 1e-9); if (c > best) { best = c; at = lag; } }
  console.log(pairs[k], 'expected frame', pairs[k + 1], 'measured offset', (at / 48000 * 30).toFixed(2), 'f', 'corr', best.toFixed(2));
}
