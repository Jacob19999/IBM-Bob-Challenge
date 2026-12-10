# BurnRoute (Triaggent)

Verified Clinical RAG, Pre-Transfer Burn Stabilization Copilot, and Regional Transfer Routing Stack for acute burn care.

Built for the **IBM AI Builders Challenge – North America** and deployed to Vercel at [burn-route.vercel.app](https://burn-route.vercel.app).

## Monorepo Layout

```text
apps/
  web/         Next.js 14 Clinical Command UI + Vercel-native API routes
  admin/       Next.js 14 case review, regional capacity & capability management app
packages/
  shared/              Zod schemas, IBM Granite client (Bob + watsonx.ai), Supabase/GEO helpers
  clinical-rag/        Hybrid BM25 + semantic + GV100 Protocol Graph RAG, AST fluid math, 2-stage verifier
  criteria-packs/burn/ Extended ABA B01–B17 transfer rules & Granite reasoning pass
  capability-registry/ Supabase hospital capabilities + 11-hospital MN resilient offline fallback
  routing-engine/      Specialty-agnostic candidate scorer & ranker
  transport/           Ground (OSRM / Haversine) + Air (HEMS coverage + NOAA METAR gating)
  voice-agents/        ElevenLabs briefing, Retell capacity call & TinyFish scrape helpers
services/
  api/                 Optional AWS API Gateway + Lambda HTTP handlers
  capacity-worker/     Optional async hospital capacity refresh worker
  documents/           Transfer PDF generator (@react-pdf/renderer + Granite/Claude prompt)
infra/
  supabase/            Postgres 17 + PostGIS migrations (0001–0018) & RPC definitions
  aws/                 Optional AWS CDK stacks (API, CapacityWorker, OSRM, Storage)
  cloudflare/          WAF / security helper definitions
data/
  clinical-corpus/     IBM Docling + JATS/HTML corpus (103 docs, 4,616 passages) & GV100 Protocol Graph
  nird-seed/           Hospital & trauma/burn center reference seeds
scripts/               Corpus pipeline (IBM Docling / GV100), seeding & adversarial verifier eval
docs/                  Burn transfer decision table & security posture
```

## Requirements

- Node `>= 20`
- `pnpm >= 10` (`pnpm@10.33.0`)
- Supabase project (`triaggent-dev`) with migrations `0001`–`0018` applied (offline MN fallback operates even when DB keys are absent)
- Optional LLM credentials for live synthesis & quote audit:
  - **IBM watsonx.ai:** `WATSONX_API_KEY` + `WATSONX_PROJECT_ID` (default model `ibm/granite-4-h-small`)
  - **IBM Bob Inference:** `IBM_BOB_API_KEY`
  - **Anthropic:** `ANTHROPIC_API_KEY` (optional fallback)

## Quick Start

```bash
pnpm install
cp .env.example .env.local   # fill in Supabase + optional Granite/IBM keys
pnpm --filter @triaggent/web dev
```

## Verification Commands

```bash
# Typecheck core runtime packages + Next.js web app
pnpm --filter @triaggent/shared --filter @triaggent/criteria-pack-burn --filter @triaggent/capability-registry --filter @triaggent/routing-engine --filter @triaggent/clinical-rag --filter @triaggent/web typecheck

# Run adversarial claim-verification benchmark (expect 16/16 pass, 0/11 hallucinations admitted)
pnpm --filter @triaggent/scripts exec tsx eval-clinical-verifier.ts
```

---

## Architecture

BurnRoute combines deterministic burn-transfer decision rules (**B01–B17**), dual-mode ground/air transport estimation, and an **Agentic Verified Clinical RAG** stabilization copilot built directly into the Next.js App Router (`apps/web`):

```text
  Clinician browser ──HTTPS──▶ apps/web (Vercel — burn-route.vercel.app)
                                   │
          ┌────────────────────────┼─────────────────────────┐
          ▼                        ▼                         ▼
   POST /api/rank           POST /api/triage         POST /api/triage/signoff
   (rules B01-B17,          (Hybrid RAG + Graph,     (Clinician / Medical
    transport + rank,        AST fluid math,          Control sign-off audit)
    2-leg trauma staging)    2-stage Verification Gate)
          │                        │                         │
          ├──────────┬─────────────┴───────────┬─────────────┘
          ▼          ▼                         ▼
   Supabase PG    IBM Granite             Clinical Corpus
   (PostGIS +     (watsonx.ai /           & GV100 Graph
    resilient      Bob Inference +         (4,616 passages,
    MN fallback)   extractive fallback)    6,896 nodes, 5,058 edges)
```

### Apps ([apps/](apps/))

| App | Stack | Role |
| --- | --- | --- |
| [apps/web](apps/web) | Next.js 14, React 18, Tailwind, Leaflet, Clerk (optional) | Clinician intake form, 5 MN demo presets, 3-tab Clinical Command UI (Transfer Routing, Stabilization Copilot, Evidence & Protocol Graph), Source Span Reader, and live API routes deployed on Vercel. |
| [apps/admin](apps/admin) | Next.js 14, React 18, Tailwind | Case audit log review, regional capacity overview, and hospital capability management. |

### Shared Packages ([packages/](packages/))

| Package | Purpose |
| --- | --- |
| [packages/shared](packages/shared) | Zod schemas (`CaseInput`, `BurnDecision`, `StagedTransferPlan`), IBM Granite fetch client (`granite.ts` — IBM Bob Inference & watsonx.ai), Supabase client, geocoding, ZIP centroids, and air-state logic. |
| [packages/clinical-rag](packages/clinical-rag) | Multi-query BM25 + `Qwen3-Embedding-8B` semantic neighbor expansion + GV100 graph traversal (`planner-retriever.ts`), replayable AST fluid resuscitation calculator (`arithmetic.ts`), exact-span + clinical safety + isolated Granite quote verifier (`verifier.ts`), and Focus Graph / transfer audit pipeline (`pipeline.ts`). |
| [packages/criteria-packs/burn](packages/criteria-packs/burn) | ABA burn referral rules (`B01`–`B17`, `evaluateBurnDecision()`, `transfer_now` vs. `consult_only`, staged trauma-first logic) + grounded Granite reasoning pass. |
| [packages/capability-registry](packages/capability-registry) | Queries live Supabase hospital capabilities and falls back gracefully to an offline 11-hospital Minnesota burn/trauma registry when Supabase credentials are unavailable. |
| [packages/routing-engine](packages/routing-engine) | Specialty-agnostic ranking factory scoring ABA capability match, bed capacity signals, and dual-mode transport time. |
| [packages/transport](packages/transport) | Ground routing via OSRM / Haversine and HEMS air routing gated by coverage radius and NOAA METAR weather. |
| [packages/voice-agents](packages/voice-agents) | Optional ElevenLabs voice synthesis, Retell outbound capacity call throttle, and TinyFish capacity scraper helpers. |

### Data & Verification Flow

1. Clinician submits intake metrics (location, age, weight, TBSA, mechanism, depth, regions, inhalation/trauma flags) in [apps/web](apps/web) or picks a pre-loaded Minnesota clinical preset.
2. `POST /api/rank` geocodes the origin, evaluates extended ABA decision rules (`B01`–`B17`), checks live Supabase PostGIS hospitals (or offline MN fallback), scores ground + air ETAs, and returns ranked receiving facilities (including a **2-leg staged plan** `Trauma Center -> ABA Burn Center` when concomitant major trauma dominates).
3. `POST /api/triage` runs `@triaggent/clinical-rag`: retrieves relevant corpus blocks, expands via the GV100 Protocol Graph and `Qwen3-Embedding-8B` semantic neighbors, computes replayable fluid resuscitation rates (or **abstains** if weight is missing), and passes every candidate clinical statement through the 2-stage **Verification Gate** before surfacing **Red-Flag Assessment Prompts**, **Stabilization Steps**, **Do-Not-Do Cautions**, and **Transfer Readiness** cards.
4. Every verified claim links directly to its **Protocol Graph** path and verbatim **Source Span Reader** citation (`character_start..character_end`). Unverified or mis-cited claims fail closed and are withheld.
5. `POST /api/triage/signoff` records mandatory clinician / Medical Control verification decisions to `cases` and `audit_log` in Supabase (with in-memory resilience in offline demo mode).
