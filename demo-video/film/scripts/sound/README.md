# Sound layer

Everything here is synthesised from code: no downloads, no third-party licences.

- `node scripts/sound/synth.mjs` (from `film/`) writes the SFX one-shots to `public/audio/sfx/` and the music bed to `public/audio/music/bed.wav` (both git-ignored), plus `src/sfxInfo.json` (each sound's length and energy-peak offset in frames). It reads `SHOTS` from `src/tokens.ts`, so re-run it after re-timing shots.
- Music: an A-minor drone for the night section (S1–S5); at the S6 flip it brightens into a 96 BPM plucked arpeggio over Fmaj7–C–Am7–G. Under the call (S15) it drops to a quiet pad. It comes back on the S16 hit and resolves to C major as the S18 mark lands.
- SFX: monitor beep, ticks, mouse click, whooshes, riser, low impact, thump, chime, shimmer, camera shutter, marker scribble, typing, digit roll.
- `src/sfx.ts` is the cue sheet: each cue is shot + local event frame, aligned on onset, energy peak or end, minus the AAC output offset (1.28 f). Music is ducked to 40 % under narration and to 20 % under the call. The music `<Audio>` is behind the `bgm` prop: `--props=props-nobgm.json` renders the no-music version, which keeps the SFX.
- `node scripts/sound/xcorr.mjs <render.wav> <sfx> <frame> …` measures where a sound landed in a render (cross-correlation), to check alignment.
