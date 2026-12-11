# Demo video: handoff notes

The plan of record is [storyboard.md](storyboard.md) (shot table §5, tokens §3, data-safety rules §7), with narration in [script.md](script.md) and sources in [research-notes.md](research-notes.md). The build is a Remotion project in `film/`, made with the Video ShotCraft skill (`~/.claude/skills/video-shotcraft`) in its autonomous mode.

## State (2026-12-10)

| Shots | Status |
|---|---|
| S1 Cold open (`text-as-mask`) | Built, and checked on stills (frames 100 / 200 / 216). |
| S2 Four questions (`pill-slot-cycle`) | Built and typechecked. No still checked yet. Swap frames are in `S2_BEATS`; re-time them to the VO. |
| S3 135 of 6,200 (`unit-dot-swarm-regroup`) | Built and typechecked. No still checked yet. Draws 6,200 SVG dots, so watch render time. |
| S4 66% (`paper-title-card` + digit roll) | Built and typechecked. No still checked yet. |
| S5 Minnesota dive (`drone-dive-landing`) | Built and typechecked. No still checked yet. Velocity blur replaces CameraMotionBlur, which isn't installed. |
| S6–S18 | Not built. `Film.tsx` renders a labelled placeholder for any shot missing from `src/shots/index.ts`. |

Next steps: check S2–S5 on stills, then build S6–S18 per storyboard §5. For each shot, read the card's demo TSX in `~/.claude/skills/video-shotcraft/demos/…` (the path is in storyboard §4) and adapt it to BurnRoute tokens. Don't rewrite shots from memory. After that, add sound (Freesound, per the skill's `references/sfx-sourcing.md`), have an independent subagent review the cut, and render both versions (with and without BGM).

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
| `receiving-center` | live site | S9, S16 | Hennepin, 84 min (AWS Location), "1 bed · Retell call-back". |
| `routing-view` | live site | S9 | |
| `referral-decision` | live site | S8 | Two-leg plan. |
| `fluid-receipt`, `transfer-audit`, `case-evidence`, `copilot-filters` | local build | S12, S13, S11 | |
| `arch-modal` | local build | S17 | |

The local run shows "6 beds · Cache (< 30 min)" with a haversine-fallback warning. Use only its capacity column, cropped, in S14, if you want the cached-count "before" state.

## Rules to keep

- Never write the user's phone number anywhere.
- Blur the Judge Phone Override field (value and placeholder) in every frame of R3.
- Never show the Phone Link Messages view.
- Don't name the Heatmap Hackathon, its team, or the O1 Summit in the video. Label the Minnesota numbers by method only.
- User recordings R1–R5 and the narration go in `demo-video/raw/` and `demo-video/audio/`, which git ignores. Until they exist, use placeholders.
