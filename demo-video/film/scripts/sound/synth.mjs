// Synthesises the film's sound layer: SFX one-shots (public/audio/sfx/*.wav) and the music bed (public/audio/music/bed.wav).
// Everything is generated from code (no downloads, no licences); deterministic (seeded PRNG). Music sections follow SHOTS in
// src/tokens.ts, so re-run after re-timing:  node scripts/sound/synth.mjs
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../..');
const SR = 48000;
const TAU = Math.PI * 2;

// ---------- utils ----------
const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const writeWav = (file, chans) => {
  const n = chans[0].length, nc = chans.length;
  const buf = Buffer.alloc(44 + n * nc * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * nc * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(nc, 22); buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * nc * 2, 28); buf.writeUInt16LE(nc * 2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * nc * 2, 40);
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) { const v = Math.max(-1, Math.min(1, chans[c][i])); buf.writeInt16LE(Math.round(v * 32767), o); o += 2; }
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, buf);
};
const normalize = (chans, peak) => { let m = 1e-9; for (const ch of chans) for (const v of ch) m = Math.max(m, Math.abs(v)); const g = peak / m; for (const ch of chans) for (let i = 0; i < ch.length; i++) ch[i] *= g; return chans; };
// state-variable filter (Chamberlin), returns {lp,bp,hp}
const svf = () => { let lp = 0, bp = 0; return (x, fc, q = 0.7) => { const f = 2 * Math.sin(Math.PI * Math.min(fc, SR / 6) / SR); const hp = x - lp - bp / q; bp += f * hp; lp += f * bp; return { lp, bp, hp }; }; };
const onePoleLP = () => { let y = 0; return (x, fc) => { const a = 1 - Math.exp(-TAU * fc / SR); y += a * (x - y); return y; }; };
const env = (t, a, d) => (t < 0 ? 0 : t < a ? t / a : Math.exp(-(t - a) / d));
// small stereo reverb (Freeverb-style)
const reverb = (inL, inR, { room = 0.84, damp = 0.25, wet = 0.3 } = {}) => {
  const sc = SR / 44100, combs = [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116], alls = [556, 441, 341, 225];
  const mk = (spread) => ({ c: combs.map((d) => ({ b: new Float32Array(Math.round((d + spread) * sc)), i: 0, s: 0 })), a: alls.map((d) => ({ b: new Float32Array(Math.round((d + spread) * sc)), i: 0 })) });
  const run = (x, R) => { let out = 0; for (const c of R.c) { const y = c.b[c.i]; c.s = y * (1 - damp) + c.s * damp; c.b[c.i] = x + c.s * room; c.i = (c.i + 1) % c.b.length; out += y; } for (const a of R.a) { const bo = a.b[a.i]; const y = -out + bo; a.b[a.i] = out + bo * 0.5; a.i = (a.i + 1) % a.b.length; out = y; } return out; };
  const L = mk(0), Rr = mk(23), n = inL.length, oL = new Float32Array(n), oR = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (inL[i] + inR[i]) * 0.015; oL[i] = inL[i] * (1 - wet) + run(x, L) * wet; oR[i] = inR[i] * (1 - wet) + run(x, Rr) * wet; }
  return [oL, oR];
};
const mono = (sec) => new Float32Array(Math.ceil(sec * SR));

// ---------- SFX ----------
const SFX = {};
SFX.beep = () => { const o = mono(0.25); for (let i = 0; i < o.length; i++) { const t = i / SR; const a = t < 0.005 ? t / 0.005 : t < 0.11 ? 1 : Math.max(0, 1 - (t - 0.11) / 0.05); o[i] = a * (Math.sin(TAU * 988 * t) * 0.8 + Math.sin(TAU * 1976 * t) * 0.12); } return [o]; };
SFX.tick = (seed = 1, f0 = 2600) => () => { const r = mulberry(seed), o = mono(0.12), hp = svf(); for (let i = 0; i < o.length; i++) { const t = i / SR; const n = hp(r() * 2 - 1, 4200, 1.2).bp; o[i] = env(t, 0.0008, 0.004) * n * 0.9 + env(t, 0.001, 0.018) * Math.sin(TAU * f0 * t) * 0.5 + env(t, 0.001, 0.03) * Math.sin(TAU * f0 * 0.5 * t) * 0.18; } return [o]; };
SFX.click = () => { const r = mulberry(7), o = mono(0.15), f = svf(); for (let i = 0; i < o.length; i++) { const t = i / SR; const n = f(r() * 2 - 1, 3000, 1.5).bp; o[i] = (env(t, 0.0005, 0.006) + 0.6 * env(t - 0.055, 0.0005, 0.005)) * n + env(t, 0.001, 0.012) * Math.sin(TAU * 1400 * t) * 0.35; } return [o]; };
SFX.whoosh = (len = 0.75, peak = 0.38, f1 = 350, f2 = 2600, seed = 3) => () => { const r = mulberry(seed), oL = mono(len), oR = mono(len), fL = svf(), fR = svf(); for (let i = 0; i < oL.length; i++) { const t = i / SR; const u = t / len; const k = t < peak ? Math.pow(t / peak, 2.2) : Math.pow(Math.max(0, 1 - (t - peak) / (len - peak)), 1.6); const fc = t < peak ? f1 + (f2 - f1) * Math.pow(t / peak, 1.5) : f2 - (f2 - f1) * 0.7 * ((t - peak) / (len - peak)); const pan = 0.5 + 0.35 * (u - 0.5) * 2; oL[i] = fL(r() * 2 - 1, fc, 0.9).bp * k * (1 - pan) * 2; oR[i] = fR(r() * 2 - 1, fc * 1.04, 0.9).bp * k * pan * 2; } return [oL, oR]; };
SFX.impact = () => { const r = mulberry(11), oL = mono(2.2), lp = svf(); let ph = 0; for (let i = 0; i < oL.length; i++) { const t = i / SR; const f = 42 + 58 * Math.exp(-t / 0.09); ph += TAU * f / SR; const body = Math.tanh(1.6 * Math.sin(ph)) * env(t, 0.002, 0.42) * 0.9; const crack = lp(r() * 2 - 1, 1800, 0.8).lp * env(t, 0.0005, 0.03) * 0.8; const tail = lp(r() * 2 - 1, 300, 0.7).lp * env(t, 0.01, 0.6) * 0.25; oL[i] = body + crack + tail; } const oR = Float32Array.from(oL); return reverb(oL, oR, { room: 0.82, wet: 0.22 }); };
SFX.thump = () => { const o = mono(0.6); let ph = 0; for (let i = 0; i < o.length; i++) { const t = i / SR; ph += TAU * (55 + 35 * Math.exp(-t / 0.05)) / SR; o[i] = Math.sin(ph) * env(t, 0.003, 0.13); } return [o]; };
SFX.chime = (notes = [880, 1318.5], gap = 0.085) => () => { const oL = mono(2.2); notes.forEach((f0, k) => { const t0 = k * gap; for (let i = Math.floor(t0 * SR); i < oL.length; i++) { const t = i / SR - t0; oL[i] += (Math.sin(TAU * f0 * t) * env(t, 0.002, 0.7) + Math.sin(TAU * f0 * 2.76 * t) * 0.25 * env(t, 0.001, 0.18) + Math.sin(TAU * f0 * 5.4 * t) * 0.08 * env(t, 0.001, 0.06)) * (k ? 0.8 : 1); } }); const oR = Float32Array.from(oL); return reverb(oL, oR, { room: 0.86, wet: 0.35 }); };
SFX.shimmer = () => { const r = mulberry(21), oL = mono(1.6), oR = mono(1.6); for (let k = 0; k < 14; k++) { const t0 = r() * 0.5, f = 2200 + r() * 4200, pan = r(); for (let i = Math.floor(t0 * SR); i < oL.length; i++) { const t = i / SR - t0; const v = Math.sin(TAU * f * t) * env(t, 0.004, 0.25) * 0.12; oL[i] += v * (1 - pan); oR[i] += v * pan; } } return reverb(oL, oR, { room: 0.88, wet: 0.45 }); };
SFX.riser = (len = 1.6) => () => { const r = mulberry(31), oL = mono(len + 0.05), oR = mono(len + 0.05), fL = svf(), fR = svf(); for (let i = 0; i < oL.length; i++) { const t = i / SR, u = Math.min(1, t / len); const k = Math.pow(u, 2.4) * (t > len ? Math.max(0, 1 - (t - len) / 0.05) : 1); const fc = 250 * Math.pow(18, u); oL[i] = (fL(r() * 2 - 1, fc, 2.2).bp + 0.3 * Math.sin(TAU * (180 + 520 * u * u) * t)) * k; oR[i] = (fR(r() * 2 - 1, fc * 1.03, 2.2).bp + 0.3 * Math.sin(TAU * (181 + 524 * u * u) * t)) * k; } return [oL, oR]; };
SFX.shutter = () => { const r = mulberry(41), o = mono(0.3), f = svf(); for (let i = 0; i < o.length; i++) { const t = i / SR; const n = f(r() * 2 - 1, 2400, 0.9).bp; o[i] = (env(t, 0.0005, 0.01) + 0.8 * env(t - 0.07, 0.0005, 0.014)) * n + env(t, 0.002, 0.05) * Math.sin(TAU * 160 * t) * 0.3; } return [o]; };
SFX.marker = (len = 0.65) => () => { const r = mulberry(51), o = mono(len), f = svf(); for (let i = 0; i < o.length; i++) { const t = i / SR; const am = 0.55 + 0.45 * Math.sin(TAU * 11 * t + 1.3 * Math.sin(TAU * 3 * t)); const k = Math.min(1, t / 0.03) * Math.min(1, (len - t) / 0.08); o[i] = f(r() * 2 - 1, 3600 + 900 * Math.sin(TAU * 7 * t), 1.6).bp * am * k; } return [o]; };
SFX.typing = (len = 1.9, seed = 61) => () => { const r = mulberry(seed), o = mono(len + 0.1); let t0 = 0.0; const key = SFX.tick(seed, 1800)()[0]; while (t0 < len) { const g = 0.45 + r() * 0.55, s0 = Math.floor(t0 * SR); for (let i = 0; i < key.length && s0 + i < o.length; i++) o[s0 + i] += key[i] * g; t0 += 0.045 + r() * 0.07; } return [o]; };
SFX.digits = () => { const o = mono(0.6); const key = SFX.tick(71, 3200)()[0]; for (let k = 0; k < 9; k++) { const t0 = 0.48 * Math.pow(k / 8, 1.6); const s0 = Math.floor(t0 * SR); for (let i = 0; i < key.length && s0 + i < o.length; i++) o[s0 + i] += key[i] * (0.5 + 0.5 * k / 8); } return [o]; };

const SFX_FILES = {
  beep: SFX.beep, tick: SFX.tick(1, 2600), tickB: SFX.tick(2, 2200), click: SFX.click, whoosh: SFX.whoosh(), whooshLong: SFX.whoosh(1.1, 0.62, 260, 2200, 4),
  whooshRev: SFX.whoosh(0.8, 0.62, 2400, 500, 5), impact: SFX.impact, thump: SFX.thump, chime: SFX.chime(), chimeSoft: SFX.chime([659.25], 0),
  shimmer: SFX.shimmer, riser: SFX.riser(1.6), riserShort: SFX.riser(0.9), shutter: SFX.shutter, marker: SFX.marker(), typing: SFX.typing(), digits: SFX.digits,
};
const info = {};
for (const [name, fn] of Object.entries(SFX_FILES)) {
  const ch = normalize(fn(), 0.89);
  // peak (10 ms RMS) offset in frames, for alignment
  const w = SR / 100; let best = 0, at = 0;
  for (let i = 0; i + w < ch[0].length; i += w) { let s = 0; for (let j = 0; j < w; j++) s += ch[0][i + j] ** 2; if (s > best) { best = s; at = i; } }
  info[name] = { sec: +(ch[0].length / SR).toFixed(3), peakF: +((at / SR) * 30).toFixed(2) };
  writeWav(path.join(ROOT, 'public/audio/sfx', `${name}.wav`), ch);
}
fs.writeFileSync(path.join(ROOT, 'src/sfxInfo.json'), JSON.stringify(info, null, 1));

// ---------- music bed ----------
const tok = fs.readFileSync(path.join(ROOT, 'src/tokens.ts'), 'utf8');
const SH = Object.fromEntries([...tok.matchAll(/\['(S\d+)', (\d+), (\d+)\]/g)].map((m) => [m[1], [+m[2] / 30, +m[3] / 30]]));
const TOTAL = +/export const TOTAL = (\d+)/.exec(tok)[1] / 30;
const tFlip = SH.S6[0] + 66 / 30;           // S6 night → day flip
const tCall = SH.S15[0], tHit = SH.S16[0] + 46 / 30, tLock = SH.S18[0] + (136 + 38) / 30; // mark lands
const LEN = TOTAL + 0.5;
const N = Math.ceil(LEN * SR);
const L = new Float32Array(N), R = new Float32Array(N);
const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
// soft-saw wavetable
const TB = 4096, table = new Float32Array(TB);
for (let i = 0; i < TB; i++) { let v = 0; for (let h = 1; h <= 10; h++) v += Math.sin(TAU * h * i / TB) / Math.pow(h, 1.6); table[i] = v * 0.6; }
// chord timeline: [start, end, notes(midi), cutoff, level]
const BEAT = 60 / 96, BAR = 4 * BEAT;
const night = [[0, 14, [45, 48, 52, 57]], [14, 28, [41, 45, 48, 52]], [28, 38, [38, 45, 50, 53]], [38, tFlip, [40, 44, 47, 52]]];
const dayProg = [[41, 45, 48, 52], [36, 43, 48, 52], [45, 48, 52, 55], [43, 47, 50, 55]]; // Fmaj7, C, Am7, G
const chords = night.map(([a, b, n]) => ({ a, b, n, cut: 520, lvl: 0.9 }));
for (let t = tFlip, k = 0; t < tCall; t += 2 * BAR, k++) chords.push({ a: t, b: Math.min(tCall, t + 2 * BAR), n: dayProg[k % 4], cut: 1500, lvl: 0.75 });
chords.push({ a: tCall, b: tHit, n: [45, 52, 59, 64], cut: 650, lvl: 0.55 });
const endProg = [[41, 45, 48, 52], [43, 47, 50, 55], [45, 48, 52, 55], [41, 45, 48, 55]];
for (let t = tHit, k = 0; t < tLock; t += 2 * BAR, k++) chords.push({ a: t, b: Math.min(tLock, t + 2 * BAR), n: endProg[k % 4], cut: 1700, lvl: 0.8 });
chords.push({ a: tLock, b: LEN, n: [36, 43, 48, 52, 55], cut: 1900, lvl: 0.9 });
// pad: per chord, 3 detuned voices per note, slow crossfade
const XF = 1.6;
const lpL = onePoleLP(), lpR = onePoleLP();
const padL = new Float32Array(N), padR = new Float32Array(N);
for (const c of chords) {
  const s0 = Math.max(0, Math.floor((c.a - XF / 2) * SR)), s1 = Math.min(N, Math.ceil((c.b + XF / 2) * SR));
  c.n.forEach((m, ni) => [-6, 0, 6].forEach((cents, vi) => {
    const f = midi(m + 12) * Math.pow(2, cents / 1200); let ph = ((ni * 7 + vi * 13) % 97) / 97 * TB; const inc = f * TB / SR; const pan = 0.5 + (vi - 1) * 0.35;
    for (let i = s0; i < s1; i++) { const t = i / SR; const a = Math.min(1, (t - (c.a - XF / 2)) / XF) * Math.min(1, ((c.b + XF / 2) - t) / XF); ph += inc; if (ph >= TB) ph -= TB; const v = table[ph | 0] * a * c.lvl * 0.06; padL[i] += v * (1 - pan) * 2; padR[i] += v * pan * 2; }
  }));
}
// cutoff follows the section
const cutAt = (t) => { for (const c of chords) if (t >= c.a && t < c.b) return c.cut; return 1200; };
let cut = 500;
for (let i = 0; i < N; i++) { if (i % 64 === 0) cut += (cutAt(i / SR) - cut) * 0.02; L[i] += lpL(padL[i], cut); R[i] += lpR(padR[i], cut * 1.05); }
// sub drone in the night section and the call
for (let i = 0; i < N; i++) { const t = i / SR; const a = (t < tFlip ? Math.min(1, t / 4) * Math.min(1, (tFlip - t) / 0.4) : 0) + (t > tCall && t < tHit ? Math.min(1, (t - tCall) / 1.5) * Math.min(1, (tHit - t) / 0.3) * 0.6 : 0); const v = Math.sin(TAU * midi(45) * t) * 0.05 * a * (0.8 + 0.2 * Math.sin(TAU * 0.11 * t)); L[i] += v; R[i] += v; }
// plucks (Karplus-Strong) on eighth notes, day + end sections
const r = mulberry(99);
const pluck = (t0, m, vel, pan) => { const f = midi(m), per = Math.round(SR / f), buf = new Float32Array(per); for (let j = 0; j < per; j++) buf[j] = (r() * 2 - 1); let idx = 0, last = 0; const s0 = Math.floor(t0 * SR), len = Math.floor(1.8 * SR); const lp = onePoleLP(); for (let j = 0; j < len && s0 + j < N; j++) { const y = buf[idx]; const nx = buf[(idx + 1) % per]; buf[idx] = 0.4985 * (y + nx); idx = (idx + 1) % per; const v = lp(y, 3200) * vel * 0.13; L[s0 + j] += v * (1 - pan); R[s0 + j] += v * pan; last = y; } };
const PAT = [0, 2, 1, 3, 2, 1, 3, 2]; // indices into chord tones (+12)
const playArp = (a, b, prog, fadeIn) => { for (let t = a, k = 0; t < b - 0.05; t += BEAT / 2, k++) { const ci = Math.floor((t - a) / (2 * BAR)) % prog.length; const notes = prog[ci]; const m = notes[PAT[k % 8] % notes.length] + 12 + (k % 8 === 0 ? 12 : 0); const accent = k % 8 === 0 ? 1 : k % 2 === 0 ? 0.75 : 0.55; const fi = Math.min(1, (t - a) / fadeIn); pluck(t, m, accent * (0.85 + 0.3 * r()) * fi, 0.3 + 0.4 * r()); } };
playArp(tFlip, tCall - 0.3, dayProg, 4 * BAR);
playArp(tHit, tLock - 0.2, endProg, BAR);
// final chord pluck strum on the lock
[48, 55, 60, 64, 67].forEach((m, k) => pluck(tLock + k * 0.035, m, 0.9, 0.3 + k * 0.1));
// soft bass on chord roots (day/end)
for (const c of chords) if (c.cut > 1000) { const f = midi(c.n[0] < 40 ? c.n[0] + 12 : c.n[0]); for (let i = Math.floor(c.a * SR); i < Math.min(N, c.b * SR); i++) { const t = i / SR - c.a; const v = Math.sin(TAU * f * t) * env(t, 0.03, 1.4) * 0.07; L[i] += v; R[i] += v; } }
// master: reverb, high-pass (keeps the low end clear for the voice), fades, normalise
let [ML, MR] = reverb(L, R, { room: 0.86, damp: 0.3, wet: 0.32 });
{ const hL = svf(), hR = svf(), hL2 = svf(), hR2 = svf(); for (let i = 0; i < N; i++) { ML[i] = hL2(hL(ML[i], 90, 0.7).hp, 90, 0.7).hp; MR[i] = hR2(hR(MR[i], 90, 0.7).hp, 90, 0.7).hp; } }
for (let i = 0; i < N; i++) { const t = i / SR; const g = Math.min(1, t / 2.5) * Math.min(1, Math.max(0, (LEN - t) / 3.2)); ML[i] *= g; MR[i] *= g; }
normalize([ML, MR], 0.7);
writeWav(path.join(ROOT, 'public/audio/music/synth-bed.wav'), [ML, MR]);
console.log('sfx', Object.keys(info).length, 'music', LEN.toFixed(1), 's; flip', tFlip.toFixed(2), 'call', tCall.toFixed(2), 'hit', tHit.toFixed(2), 'lock', tLock.toFixed(2));
