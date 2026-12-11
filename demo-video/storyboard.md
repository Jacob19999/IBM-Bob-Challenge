# BurnRoute demo video: design spec and storyboard

This is the planning spec for the video, built with Video ShotCraft (Remotion, 1920×1080, 30 fps). The script is in [script.md](script.md).
Mode: **autonomous** (ShotCraft's "自主自由创作"). Because of the deadline, this spec is the single review point. After you approve it, the build runs straight through to a rendered MP4.

## 1 · Product brief

| | |
|---|---|
| Product | BurnRoute (Triaggent): burn-transfer decision support for rural EDs and first responders |
| Audience | IBM AI Builders Challenge judges. They score technical execution, innovation, challenge fit and real-world impact, and feasibility. |
| One-line pitch | A burn specialist's playbook for the hospital that doesn't have one. |
| Must show | (1) the problem, (2) its impact in sourced numbers, (3) the **working prototype** in real recordings, (4) the **Retell phone call**, (5) how IBM Bob, Granite and Docling were used |
| Format | ≤3:00 (target 2:50), 16:9, English narration, captions burned in, uploaded to YouTube as Unlisted |

## 2 · From requirements to execution

| Requirement | Evidence | What it changes in the build |
|---|---|---|
| "Shows the working prototype" | Submission rules | The app beats (S7, S10, S16) use **real screen recordings** in ShotCraft's `ClipCard`. Stylized shots use **real page captures** (`PageCam`), never hand-drawn copies of the UI. |
| Narrated video | Submission rules | Shot timing follows the voice-over, not music beats. BGM stays low and ducks under the voice, and is cut out entirely during the call. Two versions get rendered: with BGM and without. |
| Phone call | User request | The real Retell call audio plays in S15. Captions come from Retell's transcript word timings, and a waveform is driven by the actual audio. |
| Clinical credibility | `Demo build · FDA §3060 CDS · not for clinical use` footer in the app | Calm, serious motion. "Synthetic data / simulated hospital" labels on screen. A not-for-clinical-use line in the outro. |
| Bob usage | Project page requirement | S17 names Bob, Granite and Docling over the architecture diagram. |

## 3 · Visual direction: "Night shift → clinical daylight"

The problem and impact sections (S1–S5) run on BurnRoute's own **dark-mode** tokens, using emergency orange only for danger. The brand reveal (S6) flips to the **light clinical canvas** and stays light through the app and the call. The dark-to-light flip is the only "big" move in the video.

Tokens come from `triaggent/apps/web/app/globals.css` and `layout.tsx`. There is no separate promo skin.

| Token | Value | Use |
|---|---|---|
| Canvas (light) | `rgb(244 246 250)` | App and call sections |
| Canvas (dark) | `rgb(11 15 20)` | Problem and impact |
| Ink-900 | `rgb(11 27 45)` | Headlines on light |
| Ink-500 | `rgb(71 85 105)` | Captions and sources |
| Emergency-600 | `rgb(234 88 12)` | Danger, problem stats, single accent words |
| Go-600 | `rgb(5 150 105)` | Confirmed bed, admitted claims |
| Stop-600 | `rgb(220 38 38)` | Withheld claims, weather no-go |
| Nav-700 | `rgb(29 78 216)` | Routes, flylines, links |
| Type | Inter (UI, captions), IBM Plex Sans (titles) | Follows the app |

**Motion tokens** (ShotCraft preset: *professional trust* blended toward *calm care*): main moves take about 24 f with `bezier(0.2,0,0,1)` ease-out. No overshoot except on true landings. No squash. No handheld shake. Brand and stat holds last at least 30 f, and batch moves rest 15 f at the end. There are at most 2 whole-frame impacts in the video: the S6 theme flip and the S16 bed confirmation.

## 4 · Mapping functions to shots

Every card name and style key was checked against `gallery/api/library.json`. Each technique leads in only one shot.

| Function | Card · style | Demo source (`~/.claude/skills/video-shotcraft/demos/…`) |
|---|---|---|
| Cold open | `text-as-mask` | `opening/text-as-mask/` |
| Four open questions | `pill-slot-cycle` | `typography/pill-slot-cycle/` |
| Few hospitals have a burn center | `chart-live-moves · unit-dot-swarm-regroup` | `data/chart-live-moves/` |
| Under-referral stat | `paper-title-card` + `DigitRoll` | `typography/paper-title-card/PaperTitleCard.tsx` |
| Minnesota access map → dive into rural MN | `space-camera-moves · drone-dive-landing` | `camera/space-camera-moves/DroneDiveLanding.tsx` |
| Brand reveal + dark→light | `letterspace-materialize` | `opening/letterspace-materialize/LetterspaceMaterialize.tsx` |
| Intake → run (real recording) | `ClipCard` + `shot-transitions · flash-cut` | `assets/lib/ClipCard`, `transition/shot-transitions/` |
| ABA referral rules | `scanline-annotate-focus` | `effects/scanline-annotate-focus/` |
| Routing, ground vs air, weather gate | `cursor-flyover` | `camera/cursor-flyover/` |
| Cited copilot (real recording) | `ClipCard` + `draw-svg-trace` | `ui-entrance/draw-svg-trace/` |
| Two-stage verifier | `bezier-source-converge-merge` | `ui-entrance/bezier-source-converge-merge/` |
| Fluid math receipt | `scan-bracket-sweep` | `effects/scan-bracket-sweep/` |
| Transfer packet | `document-typewriter-reveal` | `ui-entrance/document-typewriter-reveal/DocumentTypewriterReveal.tsx` |
| Stale bed count | `speed-ramp-freeze · freeze-annotate` | `rhythm/speed-ramp-freeze/FreezeAnnotateReal.tsx` |
| Incoming call | `radial-ripple-phone-chips` | `effects/radial-ripple-phone-chips/` |
| Live call audio | `voice-waveform-live` | `interaction/voice-waveform-live/` |
| Bed confirmed | `crash-zoom-punch` | `camera/crash-zoom-punch/` |
| Architecture / built with Bob | `space-camera-moves · exploded-view` | `camera/space-camera-moves/ExplodedView.tsx` |
| Sign-off | `logo-shrink-wordmark-lockup` (re-skinned to BurnRoute tokens) | `outro/logo-shrink-wordmark-lockup/` |

## 5 · Storyboard (30 fps, 5,100 f = 2:50)

Source key: **R** = your screen or call recording, **T** = page capture I take with ShotCraft's capture script, **G** = drawn in Remotion, **A** = audio.

| # | Time | Frames | Shot (card) | On screen | Source | Caption / overlay | Transition · SFX |
|---|---|---|---|---|---|---|---|
| S1 | 0:00 | 0–240 | `text-as-mask` | Giant "2 AM" cut out of the dark canvas. Inside the letters, the Minnesota ops map drifts slowly (dark mode). | T: `/admin` Minnesota map | "Rural ED · 2:00 AM" | Fade from black · low room tone, distant monitor beep |
| S2 | 0:08 | 240–660 | `pill-slot-cycle` | A fixed stem "Unknown:" with a pill that cycles **Transfer? → Which center? → Ground or air? → Open bed?**, one swap per spoken question | G | n/a | Soft tick on each swap |
| S3 | 0:22 | 660–900 | `unit-dot-swarm-regroup` | A field of dots, one for each of the ~6,200 U.S. hospitals. Only 135 light up orange as burn centers, and the rest dim. | G | "135 of ~6,200 U.S. hospitals have a burn center · Ivanko et al., J Burn Care Res 2024" | Whoosh |
| S4 | 0:30 | 900–1170 | `paper-title-card` + `DigitRoll` | A dark card. "66%" rolls up, then the subline "of burn patients treated outside a burn center met the ABA criteria for transfer". | G | "Illinois statewide data, 2010–2015 · Huang et al., J Burn Care Res 2021" | Soft impact on landing |
| S5 | 0:39 | 1170–1410 | `drone-dive-landing` | A burn-care access map. It starts on the U.S. county view, dives into Minnesota's census-tract map, and lands on a red rural tract in the northwest. Two readouts settle: **Rural 124 min · Urban 19 min** (median drive). | T: access-map dashboard (`Heatmap_Hackathon_public/outputs/dashboard/`). Crop out any title, team or event branding. | "Median drive to a burn center · road-network analysis, 1,505 MN census tracts" | Air rush → landing thud |
| S6 | 0:47 | 1410–1590 | `letterspace-materialize` | The **BurnRoute** wordmark draws itself while the canvas flips dark→light. Subline: "Burn transfer, verified." Hold 30 f. | G | n/a | Whole-frame impact #1 · riser → soft hit |
| S7 | 0:53 | 1590–1920 | `ClipCard` | Real recording: load **Trauma-Dominant Staged** → form fills → **Run triage recommendation** | **R1** | "No EHR login · no patient identifiers · synthetic case" | Flash-cut out · keyboard and click foley |
| S8 | 1:04 | 1920–2160 | `scanline-annotate-focus` | The scanline passes the referral decision panel. Matched ABA rules and the two-leg plan get annotated. | T: intake results, Routing tab | "ABA criteria B01–B17" | Scan sweep |
| S9 | 1:12 | 2160–2490 | `cursor-flyover` | Overview → 4 stops: two-leg route map → receiving center capabilities → ground vs air ETA + METAR gate → capacity freshness | T: Routing tab + score breakdown | "Ground vs air · live NOAA weather gate" | Cursor ticks per stop |
| S10 | 1:23 | 2490–2790 | `ClipCard` + `draw-svg-trace` | Real recording: Copilot filters → type "Why was this patient referred?" → cited answer streams. An ink line circles citation [1]. | **R2** | "Every claim quoted from its source" | Pen scratch on trace |
| S11 | 1:33 | 2790–3000 | `bezier-source-converge-merge` | Four source passages flow into one **admitted** claim (green). A fifth claim with no support greys out as **withheld** (red). | T: Evidence tab / verification receipt | "103 docs · 4,616 passages · fail-closed" | Soft chime on merge |
| S12 | 1:40 | 3000–3150 | `scan-bracket-sweep` | The fluid math receipt pops to center, brackets drop, the scan band passes | T: Stabilization → Fluid | "Inputs · formula · citation" | Scanner hum |
| S13 | 1:45 | 3150–3330 | `document-typewriter-reveal` | The transfer packet writes itself. Grounded fields fill in, and clinician-confirm fields stay outlined. | T: Transfer & Rationale + packet preview | "Ready for clinician sign-off" | Typewriter light |
| S14 | 1:51 | 3330–3600 | `freeze-annotate` | Receiving-center card. The frame freezes on the capacity timestamp and it gets circled: "updated hours ago". | T: receiving-center card | "Burn centers run at or over capacity daily · Lovick et al., Burns 2023" | Tape-stop on freeze |
| S15 | 2:00 | 3600–4260 | `radial-ripple-phone-chips` → `voice-waveform-live` | **Your real phone screen recording** (R5) plays inside a phone frame over the ripple background: it rings, you answer, the in-call timer runs. A waveform pill beside the phone moves with the **real call audio**, and live captions follow. | **R5** video + **R4** audio and transcript | "Live AI call · demo number · simulated hospital" | Ring ×2 → call audio only, **BGM out** |
| S16 | 2:22 | 4260–4560 | `ClipCard` → `crash-zoom-punch` | Real recording of the calls page: the session log shows the bed update. Cut to the receiving-center card, and the camera punches in on the new bed count. The Judge Phone Override field is **blurred**. | **R3** | "Confirmed by phone · just now" | Whole-frame impact #2 · bright hit |
| S17 | 2:32 | 4560–4860 | `exploded-view` | The architecture diagram lifts apart in Z: UI · rules engine · routing/transport · verified RAG · Granite (via Bob inference) · Docling corpus · Retell / ElevenLabs | T: `/methodology` Architecture modal | "Built with IBM Bob · IBM Granite · IBM Docling" | Mechanical whoosh, BGM back up |
| S18 | 2:42 | 4860–5100 | `logo-shrink-wordmark-lockup` | Ring collapses into the BurnRoute mark, then the wordmark and `burn-route.vercel.app`. Hold 45 f. | G | "Demo build · synthetic data · not for clinical use" | Riser → impact → sparkle, then out |

## 6 · What I need from you (only you can record these)

Recording rules: Chrome in **light theme**, window at **1920×1080**, page zoom 100%, bookmarks bar hidden, notifications off. Your account avatar and email must not be visible; crop or blur them if they are. Use synthetic demo cases only. Record with **Snipping Tool → Record** (Win+Shift+R), which is already on this PC and can capture any region with system audio and mic. Game Bar (Win+Alt+R) only captures one window. Move the cursor slowly and pause about 1 s after each click.

| ID | Clip | Length | Steps |
|---|---|---|---|
| **R1** | Intake → run | 15–20 s | `/intake` → Demo cases → **Trauma-Dominant Staged** → pause on the filled form → **Run triage recommendation** → hold on the referral decision |
| **R2** | Copilot chat | 15–20 s | Stabilization tab → click Red Flags / Do-Not-Do → Copilot Chat → type *Why was this patient referred?* → let the answer finish → hover citation [1] |
| **R3** | Call studio + Phone Link, PC screen **with audio** | the whole call | Arrange Chrome (`/calls`) and the **Phone Link call window** side by side. Snipping Tool → Record (Win+Shift+R) → drag a region over both, with **system audio + mic on**. Then `/calls` → enter your number in **Global Judge Phone Override** → **Bed Capacity Checkup** → pick a burn center → **Phone Call** → **Start** → **answer in Phone Link** and talk through a **headset**. Keep recording through the transcript and the session-log bed update. |
| **R4** | Call audio + transcript | the whole call | This is the same call as R3. Afterwards, download the recording and transcript from the Retell dashboard (Call History → the call). It has both voices, clean. |
| **R5** | Phone screen | from the ring to the hang-up | On the S22: Quick panel → **Screen recorder**, sound setting "None". Start it **before** pressing Start on the PC. It shows the real ring, answer and in-call timer; the audio comes from R3/R4. Silence other notifications, but keep calls able to ring. |

**Phone Link rules.** Use a headset, not speakers. Otherwise the mic picks up the AI agent's voice, it hears itself, and it starts interrupting. Keep Phone Link on the **Calls** view. The Messages list shows verification codes and bank texts, and it must never appear in a recording.

**The call itself, R3 + R4 + R5 from one take.** Start R3 on the PC and R5 on the phone, then press Start. Answer and play the burn center's transfer coordinator. Keep your replies short, so the best 20 seconds can be cut cleanly. For example:
- "Burn center transfer line, this is Sam."
- "We've got two burn ICU beds open right now."
- "Yes, we're accepting. Send the packet ahead."
- "ETA works, thanks."

Everything is simulated: no real patient, and you are not a real hospital. No clap is needed for sync. R3 records both voices together with the screen, and the phone's call timer, the start of Retell's recording and the transcript appearing in R3 all mark the same moment. The final mix uses Retell's recording (R4), because Bluetooth call audio through Phone Link is low quality. R3's audio is only the sync guide and a backup. If a take goes wrong, hang up and run it again.
| **VO** | Narration | 5 takes | See [script.md](script.md). Save as `demo-video/audio/vo-1…5` |

Put all of these in `demo-video/raw/` (recordings) and `demo-video/audio/` (narration). I'll take every **T** capture myself from a local dev server running in demo mode, where Clerk is off and no login is needed.

## 7 · Data safety

- Use synthetic Minnesota demo cases only, with no PHI. The app itself takes no identifiers.
- Hospital names are public facility names. **All bed counts and call answers are simulated**, and the on-screen label says so in S9, S14, S15 and S16.
- Phone numbers never appear in the video. The Judge Phone Override field (both its value and its placeholder) gets a blur box in every frame of R3, and the phone's caller ID only shows the Retell number. The call goes only to your own phone.
- No API keys, env panels, Vercel/Supabase dashboards or account emails appear on screen.

## 8 · Build plan after you approve

1. Capture the T textures (full page at 2x, element cutouts, `layout.json`) from local `pnpm --filter @triaggent/web dev`, plus the Minnesota access-map dashboard for S5, with its branding cropped out.
2. Scaffold the Remotion project in `demo-video/film/` and copy in ShotCraft's `assets/lib` components.
3. Build shots S1–S6 and S8–S9, S11–S14, S17–S18. These don't depend on your recordings.
4. Drop in R1–R4 and the VO, then fit the timings to the real narration.
5. SFX from Freesound (CC0), plus a low BGM from ShotCraft's library. Render with-BGM and no-BGM versions.
6. An independent review subagent checks the cut (ShotCraft's `final-review.md`), I fix what it finds, then the final render.
7. You upload the video to YouTube as **Unlisted** and paste the link into the submission.

**Fallback:** if Remotion rendering fails on Windows, R1–R4 plus the VO can be cut in Clipchamp in about an hour.
