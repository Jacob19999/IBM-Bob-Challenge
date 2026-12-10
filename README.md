# BurnRoute (Triaggent) — IBM AI Builders Challenge

**Verified Clinical RAG & Burn Stabilization Copilot** for emergency clinicians, rural hospitals, and trauma/burn transfer coordinators. Built for the **IBM AI Builders Challenge – North America** (AI for Good track).

- **Live Web App:** [https://burn-route.vercel.app](https://burn-route.vercel.app) (Next.js App Router on Vercel)
- **Primary Clinical Triage Surface:** [https://burn-route.vercel.app/intake](https://burn-route.vercel.app/intake)
- **Methodology & Safety Architecture:** [https://burn-route.vercel.app/methodology](https://burn-route.vercel.app/methodology)

---

## Clinical Problem & FDA §3060 Non-Device CDS Framing

Acute burn patients who first present at rural or non-burn emergency departments frequently face two hazards: delayed transfer to an ABA-verified burn center (or mis-sequenced transfer when concomitant major trauma is present) and unverified fluid/airway recommendations.

BurnRoute is architected as a **Clinical Decision Support (CDS)** copilot under **21st Century Cures Act §3060 Non-Device CDS** principles:
- **No autonomous "diagnosis"**: surfaces **Red-Flag Assessment Prompts** and **Sourced Pre-Transfer Stabilization Steps** with explicit applicability conditions, **Do-Not-Do** cautions, `Unresolved / Verify` exam gaps, and fail-closed claim withholding.
- **Mandatory clinician accountability**: clinical stabilization actions and transfer handoffs require explicit **Clinician / Medical Control sign-off** persisted to an audit trail (`POST /api/triage/signoff`).

---

## Core Architecture

1. **IBM Docling + JATS/HTML Clinical Corpus (`triaggent/data/clinical-corpus/`)**
   - **103 clinical source documents**, **4,616 child passages** (`2,095` parent section blocks, `479,032` child words) covering ABA burn referral guidelines, DoD JTS burn/inhalation/PFC/airway/pain CPGs, HHS CHEMM chemical/toxicology protocols, CMS EMTALA Appendix V, Minnesota Burn Surge & Crisis Standards, and StatPearls references.
   - Parsed with **IBM Docling** (`docling`, 23 PDF/DOCX documents), `lxml_jats` (31 PMC Open Access full-text articles), `beautifulsoup_html` (47), and Markdown (`2`).
   - **100% SHA-256 integrity** and **100% exact character-offset match** (`doc_text[char_start:char_end] == text`) across all 4,616 passages.

2. **3× GV100 Protocol Knowledge Graph & Semantic Index**
   - Built offline on 3× NVIDIA GV100 32GB GPUs (`triaggent/data/clinical-corpus/graph/`): **6,896 nodes** and **5,058 verified edges** (`clinical_graph.v1.json`) extracted via `Qwen4-35B-A3B-Q4_K_M` (`1,935/1,935` blocks, `96.1%` verbatim acceptance), paired with top-8 cross-document `Qwen/Qwen3-Embedding-8B` semantic neighbors (`passage_neighbors.v1.json`) across all `4,616` passages.

3. **Agentic Verified Clinical RAG (`@triaggent/clinical-rag`)**
   - **Hybrid Retrieval + Graph Expansion:** Multi-query BM25 + dense semantic neighbor expansion + protocol graph traversal (`planner-retriever.ts`).
   - **Replayable AST Fluid-Resuscitation Math:** Deterministic Parkland / ABA consensus & modified Brooke calculations with inspectable AST derivation and **fail-closed abstention** when patient weight is absent (`arithmetic.ts`).
   - **2-Stage Verification Gate (`verifier.ts`):** Exact-span substring matching, unit/formula bounds, Do-Not-Do clinical safety guards, and isolated **IBM Granite** quote audit. Claims without valid verbatim spans fail closed and are withheld rather than surfaced.

4. **IBM Granite Runtime (`triaggent/packages/shared/src/granite.ts`)**
   - Supports **IBM Bob Inference** (`IBM_BOB_API_KEY`) and **IBM Cloud watsonx.ai** (`WATSONX_API_KEY`, `WATSONX_PROJECT_ID`, default `ibm/granite-4-h-small`), with deterministic extractive/rule fallback when keys are absent.

5. **Extended ABA Burn Decision Table & Two-Leg Staged Routing (`@triaggent/criteria-pack-burn`)**
   - Implements rules **B01–B17** ([burn-transfer-decision-table.md](triaggent/docs/burn-transfer-decision-table.md)) covering `transfer_now` vs. `consult_only`, burn depth, critical anatomic regions, high/low voltage electrical exposure, inhalation flags, and **trauma-first two-leg staged transfer** (`Level I Trauma Center -> ABA Burn Center`) when trauma dominates immediate resuscitation.
   - Backed by a resilient offline 11-hospital Minnesota fallback registry (`@triaggent/capability-registry`) alongside live **Supabase PostGIS** (`triaggent-dev`) capacity & hospital queries.

6. **Verification Benchmark (`eval-clinical-verifier.ts`)**
   - **16/16 evaluation cases pass**: **0/11 (0%)** adversarial hallucinations admitted through the Verification Gate (vs. **11/11** in unverified baseline drafts) and **5/5** valid grounded clinical statements admitted ([eval_verification_report.json](triaggent/data/clinical-corpus/eval_verification_report.json)).

---

## Repository Structure

All application packages, services, data, and scripts live inside [`triaggent/`](triaggent/):

```text
.
├── CONTEXT.md                 # Architecture decisions, build logs & challenge tracker
├── challenge-intel.md         # Rules, judging criteria & competition notes
└── triaggent/
    ├── apps/
    │   ├── web/               # Next.js 14 Clinical Command UI & API routes (Vercel root)
    │   └── admin/             # Next.js 14 regional capacity & case audit dashboard
    ├── packages/
    │   ├── shared/            # Schemas, IBM Granite client (Bob + watsonx.ai), Supabase/GEO helpers
    │   ├── clinical-rag/      # Hybrid BM25 + graph RAG, AST fluid math, 2-stage verifier
    │   ├── criteria-packs/    # Burn rules B01–B17 & Granite clinical reasoning pass
    │   ├── capability-registry/ # Hospital capabilities + resilient MN offline fallback
    │   ├── routing-engine/    # Multi-factor burn center ranking engine
    │   ├── transport/         # Ground (OSRM/Haversine) + Air (HEMS + NOAA METAR) estimator
    │   └── voice-agents/      # Physician voice briefing & hospital capacity cascade helpers
    ├── services/              # Optional async AWS Lambda workers & PDF handoff renderer
    ├── infra/                 # Supabase SQL migrations (0001–0018), AWS CDK & Cloudflare scripts
    ├── data/                  # NIRD hospital dataset & clinical-corpus + GV100 knowledge graph
    ├── docs/                  # Burn transfer decision table & security posture
    └── scripts/               # Corpus assembly (IBM Docling), GV100 builders & verifier eval
```

Further documentation:
- [triaggent/README.md](triaggent/README.md) — Detailed monorepo package, API route, and data-flow guide
- [triaggent/docs/burn-transfer-decision-table.md](triaggent/docs/burn-transfer-decision-table.md) — B01–B17 clinical decision matrix
- [triaggent/docs/security-posture.md](triaggent/docs/security-posture.md) — Data handling, RLS, clinical guardrails & audit logging
- [CONTEXT.md](CONTEXT.md) — Working context, corpus metrics & roadmap

---

## Local Quick Start & Verification

From the `triaggent/` workspace (Node `>=20`, `pnpm@10.33.0`):

```bash
cd triaggent
pnpm install
cp .env.example .env.local   # Configure Supabase + optional WATSONX_API_KEY / IBM_BOB_API_KEY
pnpm --filter @triaggent/web dev
```

On Windows PowerShell where script execution policy is restricted, invoke `pnpm` via `npx.cmd pnpm@10.33.0`:

```powershell
Set-Location triaggent
npx.cmd pnpm@10.33.0 install
npx.cmd pnpm@10.33.0 --filter @triaggent/shared --filter @triaggent/criteria-pack-burn --filter @triaggent/capability-registry --filter @triaggent/routing-engine --filter @triaggent/clinical-rag --filter @triaggent/web typecheck
npx.cmd pnpm@10.33.0 --filter @triaggent/scripts exec tsx eval-clinical-verifier.ts
```
