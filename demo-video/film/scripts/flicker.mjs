// Finds one-frame glitches in a render: a region where frame n differs from both n−1 and n+1 while n−1 ≈ n+1.
// usage: node scripts/flicker.mjs <video.mp4>   (needs ffmpeg on PATH)
import { spawn } from 'child_process';
const W = 192, H = 108, CW = 16, CH = 12, GX = W / CW, GY = H / CH, FS = W * H;
const file = process.argv[2];
const ff = spawn('ffmpeg', ['-v', 'error', '-i', file, '-vf', `scale=${W}:${H}:flags=area,format=gray`, '-f', 'rawvideo', '-']);
let buf = Buffer.alloc(0); const frames = []; let n = 0; const hits = [];
const cellDiff = (a, b, cx, cy) => { let s = 0; for (let y = cy * CH; y < (cy + 1) * CH; y++) for (let x = cx * CW; x < (cx + 1) * CW; x++) s += Math.abs(a[y * W + x] - b[y * W + x]); return s / (CW * CH); };
const check = () => {
  if (frames.length < 3) return;
  const [p, c, q] = frames.slice(-3); const idx = n - 2; let worst = 0, cell = null;
  for (let cy = 0; cy < GY; cy++) for (let cx = 0; cx < GX; cx++) {
    const a = cellDiff(c, p, cx, cy), b = cellDiff(c, q, cx, cy); const m = Math.min(a, b); if (m < 5) continue;
    const d = cellDiff(p, q, cx, cy); if (d < m / 3 && m > worst) { worst = m; cell = [cx, cy]; }
  }
  if (cell) hits.push({ frame: idx, t: (idx / 30).toFixed(2), cell, strength: worst.toFixed(1) });
};
ff.stdout.on('data', (d) => { buf = Buffer.concat([buf, d]); while (buf.length >= FS) { frames.push(Uint8Array.from(buf.subarray(0, FS))); buf = buf.subarray(FS); if (frames.length > 3) frames.shift(); n++; check(); } });
ff.on('close', () => { console.log(`${n} frames, ${hits.length} suspected one-frame glitches`); for (const h of hits) console.log(`frame ${h.frame} (${h.t}s) cell ${h.cell} Δ${h.strength}`); });
