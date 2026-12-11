# Demo video: handoff notes

The plan of record is [storyboard.md](storyboard.md) (shot table §5, tokens §3, data-safety rules §7), with narration in [script.md](script.md) and sources in [research-notes.md](research-notes.md). The build is a Remotion project in `film/`, made with the Video ShotCraft skill (`~/.claude/skills/video-shotcraft`) in its autonomous mode.

## State (2026-12-10, evening)

All 18 shots are built, typechecked and checked on stills. The film is 5,313 frames (2:57.1) at 30 fps. Shot lengths were re-timed to the narration takes (`SHOTS` in `src/tokens.ts`); S15 stays 700 f for the call. The latest render is `film/out/rough-cut-v2-vo.mp4` (git-ignored): picture, narration and the real call audio, with no music or SFX yet.

Narration: generated with Retell, one web call per shot (voice `11labs-Kate`), cleaned to −17 LUFS in `public/audio/vo/` (git-ignored), with word timings in `src/voTakes.json`. Cue placement is in `src/vo.ts`: 12 f into each shot by default; S14 starts at 30 so "…picks up the phone" ends on the click; S18 is split so the three phrases play over the lead-in and "BurnRoute: ready when seconds matter" lands on the wordmark. S2's pill beats follow the spoken questions. To regenerate or swap a voice, see `film/scripts/vo/README.md`.

| Shot | Technique | Notes |
|---|---|---|
| S1–S5 | text-as-mask · pill-slot-cycle · unit-dot-swarm-regroup · paper-title-card · drone-dive-landing | Night section. |
| S6 | letterspace-materialize | Night → daylight flip (whole-frame impact #1). |
| S7 | ScreenCard | **R1 placeholder** (pans the intake capture). Set `CLIPS.R1` when the recording exists. |
| S8 | scanline-annotate-focus | Referral decision. |
| S9 | cursor-flyover | Receiving-center card, four stops. |
| S10 | ScreenCard + draw-svg-trace | **R2 placeholder** (copilot capture). |
| S11 | bezier-source-converge-merge | Real corpus titles, two-stage verifier. |
| S12 | scan-bracket-sweep | Fluid receipt. |
| S13 | document-typewriter-reveal | Transfer packet. |
| S14 | freeze-annotate | Pre-call card (1 bed), "Still true?", then a cursor presses Re-check beds (Call). |
| S15 | radial-ripple-phone-chips → voice-waveform-live | The owner's phone recording of the live call (`public/clips/R3-call.mp4`) and its audio (`public/audio/call/call.wav`), both git-ignored. Edit: source 5.7–17.33 s (ring, answer, the agent's opening), then a marked 20 s skip, then 37.2–48.9 s (the answer "I do have two beds available…", thanks, call ended). Waveform bars come from `src/callEnvelope.json` (RMS per frame). Transcript bubbles follow phrase spans measured from the audio's pauses. |
| S16 | crash-zoom-punch | Pre-call capture (1 bed) swaps to the post-call capture (2 beds) on the hit (whole-frame impact #2). |
| S17 | exploded-view | Slices of the real architecture modal. "Built with IBM Bob." |
| S18 | logo-shrink-wordmark-lockup | BurnRoute mark from `apps/web/public/burnroute-logo.svg`. |

The source recording is `demo-video/screen recording.mp4` (HEVC 1080p60, rotated −90°; git-ignored via `*.mp4`). To rebuild the derived files from `film/`:

```
ffmpeg -i "../screen recording.mp4" -vf "fps=30,format=yuv420p" -c:v libx264 -crf 18 -c:a aac public/clips/R3-call.mp4
ffmpeg -i "../screen recording.mp4" -vn -ac 1 -ar 48000 -af "highpass=f=90,afftdn=nf=-42:tn=1,volume=10dB,alimiter=limit=0.9:level=disabled" public/audio/call/call.wav
```

Sound: synthesised effects and night drone; from the S6 flip the music is "Your Breath" (Eugenio Mininni, Mixkit Stock Music Free License: YouTube OK, no attribution, never register it with Content ID). See `film/scripts/sound/README.md`; rebuild the bed with `node scripts/sound/music.mjs`. The cue sheet is `src/sfx.ts`. The music ducks under narration and nearly drops out under the call. Final renders: `out/burnroute-demo.mp4` (with music) and `out/burnroute-demo-nobgm.mp4` (`--props=props-nobgm.json`, effects kept).

Render check: after every full render, run `node scripts/flicker.mjs <file>`. With 12 parallel tabs, a render once showed stale S17 callouts on single frames: a browser repaint race, not code; stills and other renders were clean. Hits that appear in every render are real fast motion, not glitches: frames 192–203 (S1 rush), 380–439 (S2), 892–901 (S4 digit roll), 2225–2462 (S9 camera), 2727, 3457, 3728 (S15 footage), 4422 (S16 hit), 4874 (S17 title). Anything else, especially in S17, means re-render. Renders use `--concurrency=8`.

Next steps: an independent subagent review; R1 and R2 recordings to replace the S7/S10 placeholders.

The owner decided their phone number need not be blurred in the call footage. The footage crop (`CROP` in S15) still hides the laptop's tab and bookmark bars, which show third-party names.

## Project layout (`film/`)

- `src/tokens.ts`: BurnRoute colors, fonts, and the shot frame table (`SHOTS`, 5,100 f at 30 fps). Keep it in step with storyboard §5.
- `src/theme.tsx`: `LOOK_DARK` and `LOOK_LIGHT` (ShotCraft `Look` shape), plus the `Eyebrow`, `SourceLine` and `LowerThird` components and `SVG_FONT_FACE`.
- `src/fonts.ts`: loads the app's own Inter and IBM Plex Sans from `public/fonts` (copied from the Next build).
- `src/fontData.ts`: Inter as base64. SVG data-URL masks can't see document fonts, so S1 embeds it this way.
- `src/fixtures/`, `src/lib/`: copied from ShotCraft (`demos/_fixtures`, `assets/lib`).
- `src/shots/SNN*.tsx`: one file per shot, each registered in `src/shots/index.ts`.
- `public/textures/`: page captures at 2x. `src/layout.json` holds element boxes.
- `scripts/capture.mjs`: re-takes the textures (`node scripts/capture.mjs <dir with puppeteer-core> [only=admin,intake,intakeLocal,arch]`).
  - It uses Remotion's chrome-headless-shell.
  - The Regional Ops maps and the routing card come from the **live site**, which has real road ETAs.
  - The copilot, evidence and transfer panels and the architecture modal come from the **local dev server**, because the live deploy lags the working tree.
- `scripts/dev-demo-mode.mjs`: starts the local app on :3000 with the Clerk vars blanked (demo mode, no sign-in). It's in `.claude/launch.json` as `burnroute-demo-mode`, which git ignores.

## Commands (from `film/`)

- `node_modules` is a junction to the skill template's `node_modules`. To recreate it: `New-Item -ItemType Junction -Path node_modules -Target $HOME\.claude\skills\video-shotcraft\template\node_modules`
- Typecheck: `npx tsc --noEmit -p .`
- Still: `npx remotion still src/index.ts BurnRouteDemo out/qa/x.png --frame=N --scale=0.5`
- Render: `npx remotion render src/index.ts BurnRouteDemo out/burnroute-demo.mp4`
- ffmpeg isn't on this shell's PATH. Prepend `C:/Users/tngzj/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.1-full_build/bin`.

## Texture notes

| Texture | Source | Shot | Note |
|---|---|---|---|
| `map-minnesota-dark` | BEI composite layer | S1 | |
| `map-minnesota-travel-dark` | Travel Burden layer | S5 | |
| `receiving-center` | live site | S9, S14, S16 | Hennepin, 84 min (AWS Location), "1 bed · Retell call-back". The pre-call state. |
| `receiving-center-post`, `call-details` | live site (`callState` job) | S16 | After the owner's call: "2 beds", and the hover panel with the transcript. |
| `routing-view` | live site | S9 | |
| `referral-decision` | live site | S8 | Two-leg plan. |
| `fluid-receipt`, `transfer-audit`, `case-evidence`, `copilot-filters` | local build | S12, S13, S11 | |
| `arch-modal` | local build | S17 | |

The local run shows "6 beds · Cache (< 30 min)" with a haversine-fallback warning. Use only its capacity column, cropped, in S14, if you want the cached-count "before" state.

## Rules to keep

- Never write the user's phone number anywhere.
- Keep the browser tab and bookmark bars out of any footage (they show third-party names). The owner waived blurring their own phone number in the call footage.
- Never show the Phone Link Messages view.
- Don't name the Heatmap Hackathon, its team, or the O1 Summit in the video. Label the Minnesota numbers by method only.
- User recordings R1–R5 and the narration go in `demo-video/raw/` and `demo-video/audio/`, which git ignores. Until they exist, use placeholders.
