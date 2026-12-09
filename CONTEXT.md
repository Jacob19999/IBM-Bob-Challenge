# Working Context: AI Builders Challenge – North America

*Last updated 2026-12-09. This file records decisions, status and next steps. Research on the competition is in [challenge-intel.md](challenge-intel.md).*

## Status
- **Deadline:** Fri **2026-12-11, 3:00 PM ET** (2 PM CT). Extended because of the Bob outage. The Official Rules PDF still says Dec 2, which is out of date.
- **Published on the platform:** nothing yet. It only counts once you click "Publish Project".
- **Chosen project:** **Triaggent**, the AI referral agent for burn care. The other candidate was a space-debris removal planner (see below).
- **Code:** cloned to `triaggent/` (git-ignored here; it lives in its own repo, `eatingcereal/BurnRoute.ai`). Checked out on the **`dev`** branch, the last deployed version, 7 commits ahead of `main`.

## Rules (from the Official Rules PDF and Discord)
- **One submission per individual.** You cannot be on more than one team. Later entries are disqualified.
- **Judging:** Technical Execution, Innovation ("unique application of AI"), Challenge Fit, and Implementation & Feasibility. Each is scored 1–5, for a maximum of **20**. Scores are never published.
- **What to submit:**
  - a working prototype,
  - a project page covering the problem, the AI/technical approach and **how IBM Bob was used**,
  - a video of 3 minutes or less (over 4 minutes is disqualified),
  - slides,
  - all team member details,
  - a SkillsBuild certificate for every member.
- **Tools:** organizers allow any coding agent for development. Bob can be used for the idea and planning; the project page must summarize that usage, so **keep screenshots of the Bob sessions**.
- **Winners** grant the sponsor publicity rights to the project.

## Decisions made
| Decision | Why |
|---|---|
| Submit **Triaggent** | Highest estimated score (~19/20). The code builds today, it has the strongest impact story, and the remaining work is mostly setup and polish. |
| Track: **AI for Good** | It fits best. The track is crowded (17 published entries, plus Sookra's "Heard"). |
| Fallback idea: **space-debris removal planner** (Wildcard) | Builds on the SSC 2019/2020 Grand Prize work (fuel tanker + small interceptors, 86% cheaper per object) and on the FCC's Nov 25, 2026 approval of SpaceX's 1-million-satellite "Starmind" constellation. Estimated ~17–18/20. Wildcard has only 6 published entries. |
| IP and pre-existing code | Not a concern per the user (Triaggent grew out of their Heatmap Hackathon work). |

## Triaggent: technical state (checked 2026-12-09)
- `npx pnpm@10.33.0 install` works. Node 26 doesn't include corepack, so pnpm runs through npx.
- **Typecheck:** 15 of 16 packages pass. Only `scripts/` fails, with one-off null-check errors and one bad import in `test-rank-e2e.ts`. Nothing at runtime is affected.
- **Build:** the web app, admin app and services all build with no environment keys.
- **Live deployments:** `dev.triaggent.com` doesn't resolve. The old Supabase project is gone. The old Vercel preview's front end loads but has no backend.
- **Ranking runs inside the Next.js app** (`apps/web/app/api/rank/route.ts`), so **AWS isn't needed**. With `NEXT_PUBLIC_TRIAGGENT_API` unset, the intake form uses the app's own API routes.
- **The LLM** is called in two places: `packages/shared/src/claude.ts`, and `packages/criteria-packs/burn/src/claude-reasoning.ts` (a single 66-line call). That's where Granite goes.
- **Stroke, STEMI and trauma packs** are stubs (`status: "planned"`).
- Running `pnpm approve-builds` later turns on the skipped esbuild and Clerk install scripts, if the Lambda services get deployed.

### Setup (the user handles this)
| Priority | Service | Notes |
|---|---|---|
| Required | Supabase (new project) | Run the 18 migrations in `infra/supabase/migrations`, then seed with `scripts/import-nird.ts` / `seed-mn-demo.ts`. |
| Required | LLM key | Currently `ANTHROPIC_API_KEY`. Moving to Granite through the Bob inference API. |
| Required | Vercel | Hosts `apps/web` and provides the live demo link. |
| Recommended | OSRM | Real drive times. Without it, ground routing drops to the simplest fallback. |
| Optional | Clerk | Login is skipped when the key is missing. |
| Optional | ElevenLabs, Retell, TinyFish, NOAA | Voice briefing, phone calls to hospitals, capacity scraping, weather. |
| Skip | AWS, Cloudflare | Not needed for the demo. |

### Planned challenge work (on `dev`)
1. **Granite in the app** through the Bob inference API, replacing Claude.
   - Endpoint: `https://api.us-east.bob.ibm.com/`
   - Models: `premium`, `fast`, `wxO-model`, `granite-8b-code-instruct`
2. **A stroke criteria pack** (AHA guidelines: comprehensive vs. primary stroke center), shown live in the demo switching between burn and stroke.
3. **A rule-trace page:** each criterion the case triggered, the published rule text, and Granite's explanation.
4. **A demo that works offline:** a pre-loaded Minnesota case and fallback to stored routes.
5. Tag the starting point as `pre-challenge-baseline` so the judges can see what was added.

## Debris planner: AI design (fallback, if switching)
- **Agent:** Granite with tool calling turns an operator's request ("clear the riskiest debris near the 550 km shell for under $200M") into tool calls, then explains the plan with every number cited.
- **Physics tools:**
  - CelesTrak orbit data (TLEs) and SGP4 position calculation
  - Ranking debris by collision risk × mass
  - The iterative rocket-equation solver, for delta-V, mass and cost per object
  - The tanker and interceptor schedule
- **Stretch goal:** forecast object counts per altitude shell with IBM Granite TimeSeries (TTM).
- **Rule grounding:** check each plan against FCC's 5-year deorbit rule and the debris conditions in Starmind's approval, citing the source.
- **Human sign-off,** with each decision logged.
- **Credibility:** cite the SSC 2019/2020 Grand Prize, credit teammates Shanmugam Surya and Kim Hyun Ji, and recompute the 2019 numbers live in the app.

## Next steps
- [ ] Set up Supabase, the LLM key and Vercel for Triaggent (user)
- [ ] Granite swap, stroke pack, rule-trace page, offline demo mode
- [ ] Take screenshots of Bob sessions for the usage summary
- [ ] Combine every member's SkillsBuild certificate into one PDF
- [ ] Slides and a video of 3:00 or less (show the working product in the first 30 seconds)
- [ ] DM Noel Aldiano or Yugm Patel for feedback on the draft
- [ ] **Publish before Fri Dec 11, 3 PM ET**
