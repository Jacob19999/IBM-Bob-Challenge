# BurnRoute demo video: narration script

Target length **2:50** (hard limit 3:00). There are about 335 words of narration at about 150 wpm, plus a 22-second clip of the real phone call.
Shot numbers match [storyboard.md](storyboard.md). Read it calmly, at a clinician's pace rather than an ad's.
Where the statistics come from is in [research-notes.md](research-notes.md).

---

## 1 · Problem (0:00–0:22)

**S1 · 0:00**
Two a.m. in a rural ER. A badly burned patient arrives, the kind of case this team rarely sees.

**S2 · 0:08**
Four questions decide what happens next. Does this patient need a burn center? Which one? Ground or air? And does it actually have a bed?
Today, those answers come from memory and phone trees.

## 2 · Impact (0:22–0:47)

**S3 · 0:22**
Only 135 of America's 6,200 hospitals have a burn center. Most burn care happens in hospitals without one.

**S4 · 0:30**
In one statewide study, two in three patients treated outside a burn center met the criteria for transfer.

**S5 · 0:39**
And distance is real: in rural Minnesota, the median drive to a burn center is over two hours.

## 3 · The app in motion (0:47–1:51)

**S6 · 0:47**
This is BurnRoute: a burn specialist's playbook for the hospital that doesn't have one.

**S7 · 0:53**
No EHR login, no patient identifiers. Enter location, age, burn size and mechanism, or load a demo case, and run it.

**S8 · 1:04**
BurnRoute applies the American Burn Association's referral criteria. This trauma case needs two legs: trauma center first, then burn center.

**S9 · 1:12**
It ranks receiving hospitals by capability, capacity and drive time, compares ground with air, and grounds the helicopter when live weather says no.

**S10 · 1:23**
While the patient waits, the clinical copilot answers questions about the case: red flags, stabilization, what not to do. Every claim is quoted from its source.

**S11 · 1:33**
A two-stage verifier checks each claim against a 103-document corpus and withholds anything it can't prove.

**S12 · 1:40**
Fluid math comes with a receipt: inputs, formula, citation.

**S13 · 1:45**
And the transfer packet drafts itself, ready for clinician sign-off.

## 4 · The phone call (1:51–2:32)

**S14 · 1:51**
Burn centers run at or over capacity daily, and dashboard bed counts go stale. So BurnRoute picks up the phone.

**S15 · 2:00**: *no narration. The real call audio plays for about 22 seconds, with on-screen captions from the call transcript.*

**S16 · 2:22**
A voice agent asks the transfer center for open burn beds, then updates the bed count BurnRoute ranks with, while the doctor keeps treating.

## 5 · Built with, and close (2:32–2:50)

**S17 · 2:32**
BurnRoute was built with IBM Bob. It reasons with IBM Granite, and parses clinical papers with IBM Docling.
*(Docling parsed the papers in the corpus, 23 of the 103 documents, so the line says "clinical papers" rather than "the corpus".)*

**S18 · 2:42**
The right center. The right fluids. A confirmed bed. BurnRoute: ready when seconds matter.

---

## Recording the narration

The narration in the current cut was generated with Retell (2026-12-10): one web call per shot, voice `11labs-Kate`, speed 0.95. The method and scripts are in `film/scripts/vo/`. The cleaned takes are in `film/public/audio/vo/` (git-ignored), and their word timings are in `film/src/voTakes.json`. S2's question pills, S14's click and S18's phrases and lockup are timed to those words.

To replace a take with your own voice, save it as `film/public/audio/vo/S##.wav` (48 kHz mono, about −17 LUFS, trimmed to the speech), update its `sec`/`frames` in `voTakes.json`, and re-check the shots whose beats follow word timings (S2, S14, S18).

## Sources for on-screen citations

| Shot | Claim | Source | Status |
|---|---|---|---|
| S3 | "Of the approximately 6200 hospitals in the United States, only 135 have a burn center"; "the majority of burn care occurs at rural, non-trauma, non-burn centers" | Ivanko et al., *The Burden of Burns*, J Burn Care Res 2024, doi:10.1093/jbcr/irae053 | ✓ quoted from the paper's PDF |
| S4 | 66% of patients treated in facilities without specialized burn teams met ABA referral criteria (Illinois, 2010–2015) | Huang, Forst & Friedman, J Burn Care Res 2021;42(3):439–447, doi:10.1093/jbcr/iraa167 ([CDC copy](https://stacks.cdc.gov/view/cdc/230673)) | ✓ abstract confirmed |
| S5 | MN median drive to a burn center: rural 124 min, urban 19 min | Road-network analysis of 1,505 Minnesota census tracts (NIRD facilities, Valhalla routing) | ✓ from the analysis outputs. The on-screen label names the method, not who ran it or where. |
| S14 | "burn centers operating at or over capacity on a daily basis" | Lovick et al., *NIRD*, Burns 2023, doi:10.1016/j.burns.2023.10.020 | ✓ quoted from the paper's PDF |
| S11 | 103 documents, 4,616 passages | BurnRoute README / corpus | ✓ from the repo |
