# Sound layer

The SFX and the night drone are synthesised from code. The daytime music is one downloaded track (below).

- `node scripts/sound/synth.mjs` (from `film/`) writes the SFX one-shots to `public/audio/sfx/` and the synthesised bed to `public/audio/music/synth-bed.wav` (both git-ignored), plus `src/sfxInfo.json` (each sound's length and energy-peak offset in frames). It reads `SHOTS` from `src/tokens.ts`, so re-run it after re-timing shots.
- Music: the synthesised A-minor drone plays under the night section (S1–S5) and is cut on the S6 flip. From the flip, the bed is "Your Breath" by Eugenio Mininni (Mixkit, ~96 BPM electronica), starting on its drop. Licence: Mixkit Stock Music Free License. It allows YouTube and social video, commercial or not, with no attribution. It forbids CDs/DVDs, TV/radio broadcast, video games, remixing into a music-only track, and registering the track with Content ID or any rights service. If a platform claims it, forward the claim to team@mixkit.co.
- `node scripts/sound/music.mjs` builds `public/audio/music/music-bed.wav` from `synth-bed.wav` and `public/audio/music/mixkit-634.mp3` (download it from https://assets.mixkit.co/music/634/634.mp3). Under the call, where the music is ducked, a jump of exactly 4 bars makes the track's outro begin on the S18 lockup. Re-run it after re-timing shots.
- SFX: monitor beep, ticks, mouse click, whooshes, riser, low impact, thump, chime, shimmer, camera shutter, marker scribble, typing, digit roll.
- `src/sfx.ts` is the cue sheet: each cue is shot + local event frame, aligned on onset, energy peak or end, minus the AAC output offset (1.28 f). Music is ducked to 55 % under narration and to 20 % under the call. The music `<Audio>` is behind the `bgm` prop: `--props=props-nobgm.json` renders the no-music version, which keeps the SFX.
- `node scripts/sound/xcorr.mjs <render.wav> <sfx> <frame> …` measures where a sound landed in a render (cross-correlation), to check alignment.
