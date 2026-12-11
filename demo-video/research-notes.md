# Research notes from your earlier projects

These are notes from two earlier repos, gathered to support the video, slides and project page:

- **Heatmap Hackathon** (`Jacob19999/Heatmap_Hackathon_public`): the Burn Equity Index (BEI), run with the ABA, BData, HealthcareMN, MinneAnalytics and UMN. The repo includes the ABA reference PDFs.
- **O1 Summit 2026 Triaggent** (`eatingcereal/BurnRoute.ai`, private): the pitch deck, demo rehearsal and product spec.

> **Don't mention the Heatmap Hackathon, its team, or the O1 Summit anywhere in the video** (narration, captions, or the S5 map's branding). The repo names below are only here to record where each number came from.

## 1 · Verified statistics (safe to put on screen)

| Statistic | Exact source wording | Citation | How it was checked |
|---|---|---|---|
| Only 135 of ~6,200 U.S. hospitals have a burn center, and 50–60% of those are ABA-verified | "Of the approximately 6200 hospitals in the United States, only 135 have a burn center, and of these, only 50%-60% are verified by the American Burn Association" | Ivanko et al., *The Burden of Burns: An Analysis of Public Health Measures*, J Burn Care Res 2024, doi:10.1093/jbcr/irae053 | Read in the PDF |
| Most burn care happens outside burn centers | "currently the majority of burn care occurs at rural, non-trauma, non-burn centers" | Same paper | Read in the PDF |
| ~600,000 people a year need emergent burn care in the U.S. | "We estimate that 600,000 individuals annually suffer a burn injury which merits emergent care in the United States" | Same paper | Read in the PDF |
| $4.1 B in medical costs (2020) | CDC WISQARS figure cited in the paper | Same paper | From your research summary |
| Only ~250 dedicated burn surgeons; centers run at or over capacity every day | "With only 250 dedicated burn surgeons in the US and burn centers operating at or over capacity on a daily basis" | Lovick et al., *Development of the National Injury Resource Database*, Burns 2023, doi:10.1016/j.burns.2023.10.020 | Read in the PDF |
| 2% of U.S. hospitals have designated burn centers; 76 ABA-verified; 8 states have no burn center at all | NIRD findings | Same paper | Read in the PDF, plus your summary |
| 66% of patients treated outside burn centers met ABA referral criteria (under-referral); distance predicted non-referral | Abstract: "66% of those treated in facilities without specialized burn teams met the ABA referral criteria" | Huang, Forst & Friedman, J Burn Care Res 2021;42(3):439–447, doi:10.1093/jbcr/iraa167 | Abstract confirmed online. The distance finding comes from the ABA use-case summary. |
| Delayed referral: transfer at 7.6 days vs 0.45 days; hospital stay 17.7 vs 10.8 days | ABA use-case summary | Murray et al., 2019 (JBCR abstract supplement) | Summary only. Check before use. |
| A regional burn-bed census across 27 centers was collected **by phone calls** to burn units (2009–2016) | ABA use-case summary | Conlon et al., *Determining Immediate Burn Bed Availability…*, 2019 | Summary only. A good fit for the call section ("even the census is done by phone"). |

## 2 · Road-network analysis (on screen, label it by method only)

These come from the Heatmap Hackathon BEI outputs (`outputs/dashboard/summary_stats.json` and `outputs/metrics/*`):

- Median ground drive to a burn center in Minnesota: **19 min urban vs 124 min rural**, a 6.5× gap. Used in S5.
- About **half of Minnesotans** live within 30 min of a burn center. The repo says 50.1% in one file and 52% in another, so say "about half".
- **151 tracts** in the top BEI decile cover **456,274 residents**, and all of the top 20 hotspots are rural.
- Nationally: 136 burn centers, **2,080 burn beds** (0.63 per 100k people), 635 NIRD facilities.

## 3 · Claims NOT to reuse

| Claim | Where it appears | Problem |
|---|---|---|
| "8+ hours" to a burn center from Kittson / Beltrami County | BEI deck, slides 2, 11, 18 | It looks like a routing cap, not a real drive. The pipeline reports a transfer median of exactly 480 min, and Bemidji is roughly 2.5–3 h by road from the Duluth burn center (Miller-Dwan). Don't put "8 hours" on screen. |
| "128 ABA-verified burn centers" | O1 pitch deck | Conflicts with NIRD: 135 burn centers, of which 76 are verified. |
| "Transfer decision takes 45+ minutes of phoning" | O1 pitch and rehearsal | No source. |
| "Rural ER physicians make fewer than 1 burn transfer a year" | O1 pitch | No source. S1 already says "rarely" instead. |
| "~40,000 burn hospitalizations / year" | O1 pitch | Out of date. Sources range from 30,135 (ABA BISR, 2022) to 118,720 (NIS, 2020). |
| Overtriage "1 in 3 home within 24 h" and TBSA "87% overestimated" | Earlier draft of this script | Came from web-search summaries and was never checked against the papers. Replaced by the verified statistics above. |

## 4 · Context for the slides and project page

- **Go-to-market** (O1 pitch). The first customer is a **state trauma office**, not a hospital: they set transfer protocols and have budget. The pilot was pitched as one state, 6 months. This helps the "Feasibility & Implementation" score on the project page or slides, though the video has no time for it.
- **Graceful degradation** (O1 pitch, "degradation is the moat"). The app falls back from a full match to partial, to location-only, to a cached list, so a physician never faces a blank screen. The current app still advertises an offline/cached fallback. It could be an S9 caption if there's room.
- **Regulatory posture.** BurnRoute is "non-device CDS" under the 21st Century Cures Act §3060: it surfaces published ABA criteria rather than doing novel clinical reasoning, which is the same posture as MDCalc and UpToDate. It's worth one line on the project page. The app footer already says this.
- **Hospital mapping work.** NIRD-linked facility data and Valhalla road routing from the Heatmap work fed BurnRoute's hospital registry and transport estimates (the O1 spec says the Heatmap repo was the "reference source for validated hospital data").
