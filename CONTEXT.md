# Working Context: AI Builders Challenge – North America

*Last updated 2026-12-09. This file records decisions, status and next steps. Research on the competition is in [challenge-intel.md](challenge-intel.md).*

## Status
- **Deadline:** Fri **2026-12-11, 3:00 PM ET** (2 PM CT). Extended because of the Bob outage. The Official Rules PDF still says Dec 2, which is out of date.
- **Published on the platform:** nothing yet. It only counts once you click "Publish Project".
- **Chosen project:** **Triaggent**, the AI referral agent for burn care. The other candidate was a space-debris removal planner (see below).
- **Primary Repo & Live App:** Standalone repository **`Jacob19999/IBM-Bob-Challenge`** (`https://github.com/Jacob19999/IBM-Bob-Challenge`, branch `main`), monorepo root under `triaggent/`. Live Vercel production URL: **`https://burn-route.vercel.app`**.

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
| **Redesign: Agentic Verified Clinical RAG + Stabilization Copilot** | Transplant **Flightline's** 2-stage claim verifier + isolated quote audit, replayable AST math receipts (fluid resuscitation), and epistemic statement kinds (`Intake Fact`, `Published Rule`, `Protocol Procedure`, `Facility Requirement`, `Unresolved / Verify`) plus **ASRS Graph Explorer's** hybrid retrieval + interactive Evidence Trace & Protocol Graph, powered by **IBM Granite** (Bob Inference API) + **IBM Docling**. |
| **Clinical Safety & FDA §3060 Non-Device CDS Framing** | Do **not** build autonomous "diagnosis." Frame as Sourced Red-Flag Assessment Prompts & Pre-Transfer Stabilization Reference with applicability conditions, Do-Not-Do cautions, `Unresolved` exam gaps, fail-closed claim withholding, and mandatory clinician / Medical Control sign-off. |
| **Runtime Topology & Scope** | Precompute IBM Docling corpus + 3× GV100 knowledge graph/embeddings offline; run Hybrid RAG, Protocol Graph, AST math, Granite calls, and 2-stage verification in TypeScript inside `apps/web` (Vercel-native, preserving 4-tier degradation). Focus 100% on deep verified Burn Triage + Stabilization + Transfer Audit rather than splitting effort on a separate Stroke pack before Friday. |
| Fallback idea: **space-debris removal planner** (Wildcard) | Builds on the SSC 2019/2020 Grand Prize work (fuel tanker + small interceptors, 86% cheaper per object) and on the FCC's Nov 25, 2026 approval of SpaceX's 1-million-satellite "Starmind" constellation. Estimated ~17–18/20. Wildcard has only 6 published entries. |
| Standalone repository | All code, clinical corpus, GV100 knowledge graph, and deployment config live self-contained in `Jacob19999/IBM-Bob-Challenge`. |

## Triaggent: technical state (checked 2026-12-09)
- `npx pnpm@10.33.0 install` works. Node 26 doesn't include corepack, so pnpm runs through npx.
- **Typecheck:** 15 of 16 packages pass. Only `scripts/` fails, with one-off null-check errors and one bad import in `test-rank-e2e.ts`. Nothing at runtime is affected.
- **Build:** the web app, admin app and services all build with no environment keys.
- **Live deployment:** Deployed on Vercel project `burn-route` (`https://burn-route.vercel.app`, `READY`) with Vercel-native `/api/rank`, `/api/triage`, and `/api/triage/signoff` routes plus offline fallback.
- **Ranking runs inside the Next.js app** (`apps/web/app/api/rank/route.ts`), so **AWS isn't needed**. With `NEXT_PUBLIC_TRIAGGENT_API` unset, the intake form uses the app's own API routes.
- **The LLM** is called in two places: `packages/shared/src/claude.ts`, and `packages/criteria-packs/burn/src/claude-reasoning.ts` (a single 66-line call). That's where Granite goes.
- **Stroke, STEMI and trauma packs** are stubs (`status: "planned"`).
- Running `pnpm approve-builds` later turns on the skipped esbuild and Clerk install scripts, if the Lambda services get deployed.

### Setup (the user handles this)
| Priority | Service | Notes |
|---|---|---|
| Ready (secrets pending) | Supabase (`triaggent-dev`) | `https://qpedpzlvnggikbjvgatp.supabase.co` — **18/18 migrations applied** (`0001`–`0018`), seeded (`31` hospitals, `21` cases, `10` physicians). Paste `SUPABASE_SERVICE_ROLE_KEY` into `.env.local` and Vercel. |
| Optional / Pending | LLM key | Supports IBM Cloud **watsonx.ai** (`WATSONX_API_KEY`, `WATSONX_PROJECT_ID`, default `ibm/granite-4-h-small`) and **IBM Bob Inference** (`IBM_BOB_API_KEY`); deterministic extractive mode works offline without keys. |
| Deployed (secrets pending) | Vercel (`burn-route`) | Project **`burn-route`** (`prj_pbcZmmXPZW70JDkbjW4Y467QAloE`, `jacob19999s-projects`, root `triaggent/apps/web`, live at **`https://burn-route.vercel.app`**) deploying from `Jacob19999/IBM-Bob-Challenge`. Add `SUPABASE_SERVICE_ROLE_KEY` (+ optional `WATSONX_API_KEY` / `WATSONX_PROJECT_ID` / `IBM_BOB_API_KEY` / `AWS_LOCATION_API_KEY`) in Vercel Project Settings. |
| Recommended | OSRM | Real drive times. Without it, ground routing drops to the simplest fallback. |
| Optional | Clerk | Login is skipped when the key is missing. |
| Optional | ElevenLabs, Retell, TinyFish, NOAA | Voice briefing, phone calls to hospitals, capacity scraping, weather. |
| Skip | AWS, Cloudflare | Not needed for the demo. |

### Planned challenge work (on `dev`)
1. **Granite in the app** through the Bob inference API, replacing Claude (`packages/shared/src/granite.ts`).
   - Endpoint: `https://api.us-east.bob.ibm.com/`
   - Models: `premium`, `fast`, `wxO-model`, `granite-8b-code-instruct`
2. **Extended Burn Criteria & Decision Table:** upgrade `packages/shared/src/types.ts` and `packages/criteria-packs/burn/src/rules.ts` per `docs/burn-transfer-decision-table.md` (`consult_only` vs `transfer_now`, burn depth, anatomic sites, high/low voltage, trauma-first staged transfer).
3. **Agentic Verified Clinical RAG (`packages/clinical-rag`):** hybrid BM25 + dense RRF + GV100 Protocol Graph expansion, AST replayable fluid-resuscitation math receipts, and Flightline-style 2-stage claim verification + isolated quote audit (fail-closed withholding).
4. **3-Tab Clinical Command UI + Rule/Evidence Trace:** Routing & two-leg trauma-first map, Stabilization & Red-Flag Copilot (epistemic badges + clinician sign-off), and interactive Evidence Trace & Protocol Graph + verbatim Source Span Reader + Verification Receipt.
5. **Adversarial Verification Eval + Offline Demo Mode:** benchmark unverified Granite drafts vs. Triaggent Verification Gate (`eval-clinical-verifier.ts`) plus pre-loaded Minnesota offline demo presets.

## Clinical Corpus & 3× GV100 Graph Pipeline (built 2026-12-09)
- **Corpus location:** `triaggent/data/clinical-corpus/` (scripts in `triaggent/scripts/corpus/`, isolated `uv` Python 3.12 env).
- **Verified totals (`triaggent-clinical-corpus/v2`):** **103 documents**, **4,616 child passages** (**2,095 parent section blocks**, `1,935` eligible `>=25w`), **479,032 child words**; `passages.jsonl` SHA-256 `d6a936e47ccb26626a6cf1c3dc694e057781a19be5020a7dbf592e6ec81494e9`, `parents.jsonl` SHA-256 `dd60dc8a343a89e68e6e1acea16b54470600039a141999ca2c2debd59c8fda72`.
- **Parsers:** `beautifulsoup_html` (47), `lxml_jats` (31 PMC OA full-text articles), `docling` (23 — IBM Docling over JTS PDFs, ABA referral PDF, MDH surge/order PDFs, ASPR TRACIE, CMS EMTALA Appendix V, MN MHA Transfer DOCX), `markdown_direct` (2).
- **Collections:**
  - `peer_reviewed_guidelines`: 31 docs · 1,766 child passages · 679 parent blocks · 192,789 words (PMC Open Access)
  - `stabilization_cpg`: 15 docs · 975 child passages · 481 parent blocks · 96,367 words (U.S. DoD JTS Burn/PFC/Inhalation/Airway/Pain/Frostbite/DCR CPGs & Lund-Browder/resuscitation forms)
  - `clinical_reference`: 24 docs · 825 child passages · 329 parent blocks · 90,779 words (NCBI Bookshelf StatPearls)
  - `regional_surge_and_orders`: 8 docs · 502 child passages · 278 parent blocks · 48,083 words (MDH Burn Surge Plan, Adult/Peds Orders, Crisis Standards, ASPR TRACIE Burn MCI, Regions Burn Center)
  - `transfer_regulations_and_forms`: 4 docs · 267 child passages · 125 parent blocks · 27,503 words (CMS EMTALA Appendix V, MN Statutes 144.604 & 144.606, MN MHA Transfer DOCX)
  - `chemical_and_toxicology`: 14 docs · 194 child passages · 134 parent blocks · 16,709 words (HHS CHEMM decon/PRISM/ASPIRE/SALT/START/JumpSTART/CHEMPACK + ATSDR MMGs)
  - `referral_criteria`: 5 docs · 51 child passages · 45 parent blocks · 3,644 words (ABA Referral Guidelines PDF/web, ABA First Aid/Incidence, WHO Burns)
  - `product_specs`: 2 docs · 36 child passages · 24 parent blocks · 3,158 words (repo ABA summary & Burn Transfer Decision Table)
- **Integrity, chunking & coverage (`validate_corpus.py`, `audit_chunking.py`):**
  - 100% SHA-256 verified across raw/processed docs and **100% exact character-offset match** (`doc_text[char_start:char_end] == text` on all 4,616 child passages), covering all 12 core clinical domains (`airway_inhalation`: 674, `fluid_resuscitation`: 597, `tbsa_assessment`: 518, `chemical_burn`: 517, `contraindication_warning`: 499, `pediatric`: 458, `wound_hypothermia`: 366, `aba_referral`: 357, `emtala_transfer`: 334, `electrical_burn`: 220, `escharotomy_compartment`: 179, `hydrofluoric_acid`: 68).
  - **v2 chunking optimization:** MiniLM 256-token overflow dropped from `57.4%` (`1,681/2,927`) to `3.2%` (`147/4,616`); max child passage size dropped from `1,713` to `801` words (`median=104w`, `p95=159w`); `917` Docling PDF/DOCX headings recovered across `23` docs; `0` HTML `<!-- PAGE -->` markers and `0` image placeholders remaining; `810` table chunks (`560` with repeated `table_header`).
- **3× NVIDIA GV100 32GB (Volta SM 70, 96 GB HBM2) Graph & Embedding Pipeline (`cis-neuron.mnsu.edu`):**
  - Packed GPU kit: `triaggent/data/clinical-corpus/triaggent_gpu_kit.tar.gz` (**2.35 MB**, SHA-256 `55b3cc30fccd28ae53baaed53c7d87b39e6585caf718d64443b3672de6750a55`); offline unit test (`test_gpu_builder.py`) passed.
  - **Extraction LLM:** `Qwen4-35B-A3B-Q4_K_M` on 3× `llama.cpp-b13000` (`llama-server`, `-ngl 99 -c 32768 -np 8 -fa on --jinja --reasoning off --reasoning-budget 0` on ports `8095–8097`, `~21.7 GB / 32 GB` VRAM/GPU) using a lean triples-only schema sorted by clinical authority tier.
  - **15-block speedup pilot:** `15/15 ok`, `0 fail`, `29/29` verbatim quote verified (`0` rejected), **0.89 pas/s** (**5.2× faster** than the `0.17 pas/s` baseline).
  - **Completed GV100 run (`2026-12-09T23:14:30Z`):** `run_full_detached.sh` finished **1,935/1,935** eligible parent blocks with **0 failures** (`5,156` verified triples, `211` rejected, `96.1%` acceptance) and built `triaggent/data/clinical-corpus/graph/`:
    - `clinical_graph.v1.json`: **6,896 nodes**, **5,058 verified edges** (`clinical_graph.graphml` exported cleanly).
    - `passage_embeddings_qwen3_8b.f16.npy` (`4616 × 4096` on GV100) + `passage_embeddings_minilm.f16.npy` (`4616 × 384`).
    - `passage_neighbors.v1.json`: top-8 cross-document semantic neighbors per passage for **4,616** passages from `Qwen/Qwen3-Embedding-8B`.
- **Implemented Redesign (built 2026-12-09):**
  - **IBM Granite Client (`packages/shared/src/granite.ts`):** Native `fetch` OpenAI-compatible client targeting IBM Bob Inference (`https://api.us-east.bob.ibm.com/inference/v1`, `premium`/`fast`/`wxO-model`/`granite-8b-code-instruct`), replacing Claude in `packages/criteria-packs/burn/src/claude-reasoning.ts` and `services/documents/src/prompt.ts` with clean extractive fallback when keys are absent.
  - **Extended Burn Decision Table & Offline MN Registry:** `evaluateBurnDecision()` (B01–B17, depth, regions, high/low voltage electrical, `trauma_first_then_burn_center` two-leg routing) in `packages/criteria-packs/burn/src/rules.ts` + resilient offline 11-hospital Minnesota registry in `packages/capability-registry/src/mn-fallback.ts`.
  - **Agentic Verified Clinical RAG (`packages/clinical-rag`):** Multi-query BM25 + `Qwen3-Embedding-8B` neighbor expansion + GV100 graph traversal (`planner-retriever.ts`), replayable AST fluid resuscitation math & fail-closed missing-weight abstention (`arithmetic.ts`), exact-span + clinical safety guards + isolated Granite quote audit (`verifier.ts`), and interactive 5-column Focus Graph + transfer audit (`pipeline.ts`).
  - **Web App API & 3-Tab Clinical Command UI (`apps/web`):** `/api/rank` (resilient + `burnDecision` + `stagedTransfer`), `/api/triage`, `/api/triage/signoff`, offline-resilient `confirm`/`transfer`, `DemoPresetStrip` (5 MN cases), `ExtendedClinicalFields`, `TriageCommandTabs`, `ProtocolGraphView`, `SourceReaderDrawer`, two-leg `RouteMap`, and updated `/methodology`.
  - **Verification (`eval-clinical-verifier.ts`, `next build`, HTTP smoke test):**
    - `tsc --noEmit` across all 6 packages: **0 errors**.
    - `eval-clinical-verifier.ts`: **16/16 passed** — **0/11 (0%)** adversarial hallucinations admitted vs **11/11** unverified baseline; **5/5** valid grounded claims admitted (`data/clinical-corpus/eval_verification_report.json`).
    - `next build`: clean production build (all 18 routes).
    - Live HTTP smoke test (`next start`): `/api/rank`, `/api/triage`, and `/api/triage/signoff` verified across Rural Flame+Inhalation (`24h=5248 mL`, `328 mL/hr`, `11/11` verified spans, `25` graph nodes / `24` edges), Trauma-Dominant Staged (`Hennepin -> Regions`), and Pediatric Missing-Weight (`abstained_missing_weight`).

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
- [x] Investigate Triaggent redesign architecture (Flightline verification + ASRS Graph Explorer + FDA §3060 CDS framing)
- [x] Assemble, parse (IBM Docling + JATS/HTML), exact-offset validate, and pack clinical corpus (`triaggent_gpu_kit.tar.gz`)
- [x] Download completed graph + cross-doc semantic neighbors (`PIPELINE_COMPLETE.json`, `clinical_graph.v1.json`, `clinical_graph.graphml`, `passage_neighbors.v1.json`, `graph_rejected.jsonl`, `embedding_meta_*.json`, `passage_embeddings_minilm.f16.npy`) into `triaggent/data/clinical-corpus/graph/`
- [ ] Add `SUPABASE_SERVICE_ROLE_KEY` (+ optional `WATSONX_API_KEY`, `WATSONX_PROJECT_ID`, `IBM_BOB_API_KEY`, `AWS_LOCATION_API_KEY`) in Vercel `burn-route` Project Settings and confirm whether `Jacob19999/IBM-Bob-Challenge` should be Public before submission
- [x] Implement Granite swap, extended Burn Decision Table, `packages/clinical-rag` (Hybrid RAG + Protocol Graph + AST fluid math + 2-stage verifier), 3-tab Clinical Command UI, offline demo presets, and `eval-clinical-verifier.ts`
- [ ] Take screenshots of Bob sessions for the usage summary
- [ ] Combine every member's SkillsBuild certificate into one PDF
- [ ] Slides and a video of 3:00 or less (show the working product in the first 30 seconds)
- [ ] DM Noel Aldiano or Yugm Patel for feedback on the draft
- [ ] **Publish before Fri Dec 11, 3 PM ET**
