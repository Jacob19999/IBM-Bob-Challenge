# Triaggent Verified Clinical RAG Suite — Engineering Implementation Specification

**Target Repository:** `triaggent/` (monorepo root)  
**Primary Runtime:** Next.js 14 App Router (`apps/web`, Vercel-native, Node.js runtime) + shared workspace packages (`@triaggent/shared`, `@triaggent/clinical-rag`, `@triaggent/voice-agents`, `@triaggent/criteria-pack-burn`) + optional AWS Lambda parity (`services/api`, `services/documents`).  
**Regulatory & Safety Framing:** FDA 21st Century Cures Act §3060 Non-Device Clinical Decision Support (CDS). Every displayed or spoken clinical statement must be source-cited from the verified clinical corpus, pass deterministic span verification and clinical safety guards, or fail closed (withhold/abstain).

---

## 1. Executive Summary & Existing Codebase Inventory

### 1.1 Architecture Philosophy
A **single Verified Clinical RAG Core (`@triaggent/clinical-rag`)** powers five clinical surfaces plus an optional multimodal burn-photo observation assistant:
1. **Intake Triage & Stabilization Copilot** (existing `/intake` flow — upgraded with Milestone 0 graph fixes + optional burn photo input).
2. **RAG-Integrated Voice Briefing** (Vercel-native + Lambda parity — spoken stabilization, AST fluid rate, red flags, and Do-Not-Do cautions with spoken source attributions and clickable `[n]` transcript citations).
3. **RAG-Integrated Voice Call** — two modes:
   - **Mode 2A**: RAG-enriched hospital pre-notification outbound call (strictly deterministic template hydrated from verified `ClinicalTriageBundle`).
   - **Mode 2B**: Live hands-free first-responder RAG voice consultation (Retell AI Custom Tool endpoint + WebRTC session + browser `SpeechRecognition` / TTS fallback).
4. **Agentic Clinical Chat** (multi-turn tool-calling copilot inside `/intake` and global drawer, grounded in the embedded clinical corpus, GV100 knowledge graph, and AST fluid math, gated by Flightline 2-stage verification).
5. **Separate Knowledge Explorer (`/knowledge`)** — standalone interactive Graph Explorer (full 6,896 nodes / 5,058 edges), Document Corpus Browser (103 docs), and Grounded Clinical Query Workbench with subgraph highlighting and optional burn photo input.

### 1.2 Precomputed Clinical Corpus & Knowledge Graph Inventory
All corpus and graph assets already exist on disk under `triaggent/data/clinical-corpus/`:

- **`processed/passages.jsonl`** (`triaggent-clinical-corpus/v2`):
  - **103 documents**, **4,616 child passages** (100% exact character-offset match: `doc_text[char_start:char_end] == text`), **2,095 parent blocks**, **479,032 child words**.
  - SHA-256: `d6a936e47ccb26626a6cf1c3dc694e057781a19be5020a7dbf592e6ec81494e9`.
  - **8 collections**:
    - `peer_reviewed_guidelines` (31 docs, 1,766 passages)
    - `stabilization_cpg` (15 docs, 975 passages)
    - `clinical_reference` (24 docs, 825 passages)
    - `regional_surge_and_orders` (8 docs, 502 passages)
    - `transfer_regulations_and_forms` (4 docs, 267 passages)
    - `chemical_and_toxicology` (14 docs, 194 passages)
    - `referral_criteria` (5 docs, 51 passages)
    - `product_specs` (2 docs, 36 passages)
  - **4 parsers**: `beautifulsoup_html` (47), `lxml_jats` (31), `docling` (23), `markdown_direct` (2).
  - **19 clinical tags**: `airway_inhalation`, `fluid_resuscitation`, `pain_analgesia`, `tbsa_assessment`, `chemical_burn`, `contraindication_warning`, `pediatric`, `wound_hypothermia`, `aba_referral`, `emtala_transfer`, `electrical_burn`, `mass_casualty_surge`, `escharotomy_compartment`, `trauma_coexisting`, `carbon_monoxide_cyanide`, `facility_protocol`, `hydrofluoric_acid`, `frostbite_cold`, `lightning`.
- **`graph/clinical_graph.v1.json`** (`triaggent-clinical-graph/v1`):
  - **6,896 nodes** across **12 exact node types**:
    - `stabilization_procedure` (1,955), `clinical_finding` (1,432), `red_flag` (862), `threshold_or_formula` (610), `population` (546), `hospital_capability` (395), `burn_mechanism` (265), `antidote_or_agent` (258), `contraindication` (206), `referral_criterion` (150), `transfer_requirement` (121), `anatomic_site` (96).
  - **5,058 verified edges** across **13 exact relation types**:
    - `warns_red_flag` (958), `indicates_stabilization` (957), `applies_to_population` (839), `triggers_referral` (529), `requires_input` (410), `staged_before` (333), `requires_capability` (294), `do_not_do` (253), `calculated_by` (159), `differentiates_from` (153), `contraindicated_in` (74), `documented_on` (61), `antidote_for` (38).
  - `5,156` verified triple mentions, `211` rejected ungrounded triples. Every edge carries `evidence[]` with `passage_id`, `doc_id`, `doc_title`, `authority_tier`, `page_start`, `section_path`, `quote`, `doc_char_start`, `doc_char_end`.
- **`graph/passage_neighbors.v1.json`**: Top-8 cross-document semantic neighbors per passage for all 4,616 passages from `Qwen/Qwen3-Embedding-8B` (`4616 × 4096`).
- **`graph/passage_embeddings_minilm.f16.npy`** + `graph/embedding_meta_minilm.json` (`4616 × 384`, `all-MiniLM-L6-v2`).
- **`manifest.json`**: Complete document-level metadata for all 103 documents (`doc_id`, `title`, `publisher`, `collection`, `authority_tier`, `parser_used`, `clinical_tags`, passage counts).

### 1.3 Existing Workspace Modules & Current Gaps
| Layer | Existing Files | Current Role & Gaps to Address |
|---|---|---|
| `@triaggent/clinical-rag` | `packages/clinical-rag/src/{types,corpus-loader,planner-retriever,arithmetic,verifier,pipeline,index}.ts` | Runs 4-stage intake triage. **Bug:** `RELATION_PRIORITY` & `pipeline.ts` filter on non-existent relation strings (`recommends_procedure`, `requires_transfer_doc`). Lacks free-form query retriever, full graph explorer queries, chat agent, voice briefing/call agents, and burn vision cross-referencing. |
| `@triaggent/shared` | `packages/shared/src/{granite,claude,prenotif-script,types}.ts` | `graniteChat()` only accepts single `{ system, user }` turn; lacks `messages[]` array and `graniteVisionChat()`. `prenotif-script.ts` lacks verified RAG clinical handoff summary fields. |
| `@triaggent/voice-agents` | `packages/voice-agents/src/{briefing,prenotif,retell,elevenlabs}.ts` | `briefing.ts` still imports `claudeClient()` directly instead of `graniteChat()`, omits RAG stabilization/fluid/contraindications, and is only called from AWS Lambda (`services/documents/src/index.ts`) — unavailable when `NEXT_PUBLIC_TRIAGGENT_API` is unset. |
| `apps/web` | `apps/web/app/{intake/*,api/triage/*,api/rank/route.ts,components/ui/TopBar.tsx,clerk-shell.tsx,page.tsx}` | `ProtocolGraphView.tsx` only shows the 5-column case focus graph; no `/knowledge` explorer, no `/api/chat`, no `/api/voice/*`, no `/api/vision/analyze`, no burn photo input. |
| `services/*` | `services/documents/src/index.ts`, `services/api/src/handlers/{prenotify,retell-webhook}.ts` | Needs parity updates for `briefing.ts` and `PrenotifRagSummary` without breaking AWS Lambda builds. |

---

## 2. Non-Negotiable Grounding, Verification & Clinical Safety Invariants

Every feature in this specification MUST uphold these six invariants end-to-end:

1. **Zero Fabrication / Mandatory Verbatim Source Grounding (Fail-Closed):**
   - Every clinical recommendation, threshold, procedure, antidote, red flag, or contraindication MUST cite at least one `[n]` index inside the frozen `EvidenceSnapshot` and pass `exactSpan(passage.text, quote)` character-offset verification plus `checkClinicalSafetyGuards()` (and `isolatedQuoteAudit()` for LLM-synthesized claims when a Granite/LLM key is active).
   - Claims failing verification MUST be marked `status: "withheld"` and NEVER rendered as clinical advice or spoken aloud in voice briefings/calls.
2. **Explicit Abstention Policy:**
   - If retrieval yields insufficient passages or all candidate claims are withheld by the verification gate, the system MUST explicitly abstain:
     > *"Not established in the verified Triaggent clinical corpus — consult Medical Control or the receiving ABA burn center."*
   - Never answer clinical questions from parametric LLM weights.
3. **AST-Only Clinical Arithmetic & No Assumed Weight:**
   - All fluid resuscitation numbers MUST originate strictly from `computeFluidResuscitationReceipt()` / `verifyExpression()` in `packages/clinical-rag/src/arithmetic.ts`.
   - When `weightKg` is `null` or `undefined`, abstain cleanly (`abstained_missing_weight`). Forbid assuming `70 kg` or any default weight in chat, voice briefings, voice calls, or vision follow-ups.
4. **FDA 21st Century Cures Act §3060 Non-Device CDS Guard:**
   - Prohibit autonomous diagnostic phrasing (`confirmed diagnosis`, `definitive diagnosis`, `patient is diagnosed with`, `ai diagnosis`).
   - Frame all outputs (including burn photo cues) as sourced reference prompts or unconfirmed visual observations requiring direct physical exam and clinician/Medical Control sign-off.
5. **Vercel-Native Execution & 4-Tier Graceful Degradation:**
   - Every feature MUST run natively inside `apps/web` API routes (`export const runtime = "nodejs"; export const dynamic = "force-dynamic";`) when `NEXT_PUBLIC_TRIAGGENT_API` is unset.
   - Missing optional keys (`IBM_BOB_API_KEY`, `WATSONX_API_KEY`, `ANTHROPIC_API_KEY`, `ELEVENLABS_API_KEY`, `RETELL_API_KEY`, vision model keys, `SUPABASE_SERVICE_ROLE_KEY`) MUST degrade cleanly (deterministic extractive RAG, browser `speechSynthesis`, browser `SpeechRecognition`, simulated pre-notification preview, `vision_unavailable` status) — never throw HTTP 500s on missing optional credentials.
6. **PHI & Burn Image Privacy:**
   - Zero patient identifiers collected or logged.
   - Burn photos MUST be re-encoded client-side via HTML `<canvas>` before upload to strip all EXIF metadata (GPS, camera serial, timestamps).
   - Server routes MUST validate MIME type + max size (`<= 5 MB`), process images transiently in memory only, and NEVER write raw image bytes/base64 to disk, S3, Supabase `audit_log`, or client `localStorage` (`intakeCache.ts`).

---

## 3. Milestone 0 — Core `@triaggent/clinical-rag` Bugfixes & Shared Primitives (Prerequisite)

Implement Milestone 0 before any UI or API surface work.

### 3.1 Critical Graph Relation Schema Bugfix
In `triaggent/data/clinical-corpus/graph/clinical_graph.v1.json`, the actual relation names are `indicates_stabilization`, `documented_on`, `contraindicated_in`, `requires_capability`, `requires_input`, `applies_to_population`, `differentiates_from`, `do_not_do`, `triggers_referral`, `warns_red_flag`, `antidote_for`, `calculated_by`, `staged_before`.

1. **`packages/clinical-rag/src/planner-retriever.ts`**:
   Update `RELATION_PRIORITY`:
   ```ts
   const RELATION_PRIORITY = new Set([
     "do_not_do",
     "contraindicated_in",
     "triggers_referral",
     "indicates_stabilization",
     "warns_red_flag",
     "antidote_for",
     "calculated_by",
     "staged_before",
     "documented_on",
     "requires_capability",
     "requires_input",
   ]);
   ```
2. **`packages/clinical-rag/src/pipeline.ts`**:
   - In `buildDeterministicClaims()` (lines ~199–256):
     - Handle `ed.relation === "do_not_do" || ed.relation === "contraindicated_in"` under `"contraindication"` (`EpistemicKind = "Contraindication"`).
     - Replace `ed.relation === "recommends_procedure"` with `ed.relation === "indicates_stabilization" || ed.relation === "antidote_for"`.
     - Handle `ed.relation === "documented_on" || ed.relation === "requires_capability"` under `category: "transfer_rule"`, `epistemicKind: "Facility Requirement"`.
   - In `buildFocusGraph()` (lines ~616–656):
     - Treat `ge.relation === "do_not_do" || ge.relation === "contraindicated_in"` as `isDnd = true` (`category: "do_not_do"`).
     - Treat `ge.relation === "triggers_referral" || ge.relation === "documented_on" || ge.relation === "requires_capability"` as `category: "transfer"`.
     - Treat `ge.relation === "indicates_stabilization" || ge.relation === "antidote_for"` as `category: "procedure"`.

### 3.2 Update `EpistemicKind` & Shared Types (`packages/clinical-rag/src/types.ts`)
Extend `EpistemicKind` to support multimodal visual observations without breaking existing union members:
```ts
export type EpistemicKind =
  | "Intake Fact"
  | "Published Rule"
  | "Protocol Procedure"
  | "Facility Requirement"
  | "Contraindication"
  | "Unresolved / Verify"
  | "Visual Observation (Unconfirmed — Verify on Exam)";
```
Also export `BurnVisualObservation`, `RagVoiceBriefingResult`, `SpokenCitation`, `AgenticChatRequest`, `AgenticChatResponse`, `AgentToolTrace`, `GraphQueryResult`, and `KnowledgeQueryResult` types (or re-export from `src/index.ts` and `./types` export in `packages/clinical-rag/package.json` — keep `./types` 100% free of Node `fs`/`crypto` imports so client components can safely import `@triaggent/clinical-rag/types`).

### 3.3 General-Purpose Free-Form Query Retriever (`packages/clinical-rag/src/query-retriever.ts`)
Create `packages/clinical-rag/src/query-retriever.ts` exporting `buildQueryEvidenceSnapshot()`:

```ts
export interface FreeformQueryOptions {
  query: string;
  caseInput?: Partial<CaseInput>;
  visualObservation?: BurnVisualObservation;
  filters?: {
    collections?: string[];
    authorityTiers?: string[];
    clinicalTags?: string[];
  };
  maxPassages?: number; // default 14, clamp 1..20
}

export interface QuerySnapshotResult {
  snapshot: EvidenceSnapshot;
  matchedNodeIds: string[];
  querySubgraph: {
    nodes: ClinicalGraphNode[];
    edges: ClinicalGraphEdge[];
  };
}
```

**Algorithm:**
1. **Query Decomposition & Synonym Expansion:**
   - Tokenize `opts.query` via `tokenizeClinical()`.
   - Expand common burn clinical abbreviations/synonyms deterministically (e.g., `hf` → `hydrofluoric acid calcium gluconate`, `lr` → `lactated ringer`, `parkland` / `brooke` → `2 ml 4 ml fluid resuscitation tbsa`, `co` / `cyanide` → `carbon monoxide cyanide hydroxocobalamin carboxyhemoglobin`, `escharotomy` → `circumferential compartment syndrome`, `aba` → `american burn association referral criteria`, `emtala` → `interfacility transfer certificate stabilizing`).
   - If `opts.caseInput` is provided, build a supplemental query from active mechanisms, age group (`pediatric <14y` vs `adult`), `burnRegions`, `inhalationSigns`, and `chemicalAgent`.
   - If `opts.visualObservation?.ragQueryTerms?.length` is provided, include those terms as an additional sub-query.
2. **Channel 1 — Filtered BM25 + RRF (`k = 60`) + `TIER_WEIGHT`:**
   - Run `index.bm25Search(subQuery, 24)` for each sub-query.
   - If `opts.filters` has `collections`, `authorityTiers`, or `clinicalTags`, filter candidate passages before RRF scoring.
   - Multiply RRF delta by `TIER_WEIGHT[p.authority_tier] ?? 1.0`.
3. **Channel 2 — `Qwen3-Embedding-8B` Semantic Neighbor Expansion:**
   - Take top 8 BM25 seeds; expand up to 4 neighbors per seed from `index.neighborsByPassageId` where `nb.score >= 0.62` (honoring `opts.filters` if set). Add `0.014 * nb.score * tierMult` under channel `"qwen3_neighbor"`.
4. **Channel 3 — GV100 Knowledge Graph Entity & 1-Hop Traversal:**
   - Match query tokens against `index.nodesById` (case-insensitive substring or exact token overlap on `node.id` / `node.label`). Collect top 12 matched node IDs.
   - Traverse `index.edgesByNodeId` for matched nodes, prioritizing `RELATION_PRIORITY` edges and attached seed passage edges (`index.edgesByPassageId`).
   - Boost passages cited in matched edge `evidence[]` under channel `"gv100_graph"`.
5. **Diversity & Freezing:**
   - Skip passages with `word_count < 20`; cap at `2` passages per `doc_id` (top-up to `maxPassages` with cap `3` if sparse) and deduplicate `parent_id`.
   - Assign 1-indexed `sourceNum` (`1..N`), freeze `EvidenceSnapshot`, and return `{ snapshot, matchedNodeIds, querySubgraph }`.

### 3.4 Full Graph Explorer Query Engine (`packages/clinical-rag/src/graph-explorer.ts`)
Extend `CorpusIndex` in `corpus-loader.ts` to also load and cache `manifest.json` (`documents: ManifestDocument[]` and `collectionsMeta`). Then create `packages/clinical-rag/src/graph-explorer.ts` with these exports:

1. **`getGraphOverview(opts?: { topNodes?: number; topEdges?: number })`**:
   - Returns corpus stats (`documentCount: 103`, `passageCount: 4616`, `corpusVersion`, `corpusSha256`), `graphStats` (`node_count: 6896`, `edge_count: 5058`), node-type breakdown, relation-type breakdown, collection breakdown, top hub nodes (sorted by `mention_count` + degree), and sample high-authority edges.
2. **`queryGraph(params: GraphQueryParams)`**:
   - Params: `{ q?: string; centerNodeId?: string; hops?: 1 | 2; nodeTypes?: string[]; relations?: string[]; authorityTiers?: string[]; collections?: string[]; limitNodes?: number; limitEdges?: number }`.
   - Enforce hard caps: `limitNodes <= 150` (default `80`), `limitEdges <= 300` (default `160`).
   - If `centerNodeId` is set: BFS `1` or `2` hops across `index.edgesByNodeId` applying edge/node filters, sorted by `support_count` and `TIER_WEIGHT`.
   - Else if `q` is set: rank matching `nodesById` by exact match > prefix > substring > `mention_count`, select top seed nodes, and include interconnecting + 1-hop filtered edges.
   - Else: return top hub nodes + highest-authority edges matching filters.
   - Returns `{ nodes: ClinicalGraphNode[], edges: ClinicalGraphEdge[], totalMatchedNodes: number, totalMatchedEdges: number, truncated: boolean }`.
3. **`findClinicalPaths(params: { fromNodeId: string; toNodeId: string; maxDepth?: number; maxPaths?: number })`**:
   - Undirected BFS over `index.edgesByNodeId` (`maxDepth` clamped `1..4`, default `3`; `maxPaths` clamped `1..5`, default `3`).
   - Returns `{ fromNode, toNode, paths: Array<{ nodeIds: string[]; edges: ClinicalGraphEdge[] }> }` with full verbatim `evidence[]` quotes on every edge.
4. **`listCorpusDocuments(params?: { collection?: string; tag?: string; parser?: string; q?: string })`**:
   - Filters cached `manifest.json` documents and returns `{ total: number, documents: ManifestDocument[] }`.
5. **`getPassageDetail(passageId: string)`**:
   - Returns `{ passage, siblingPassages, semanticNeighbors: Array<{ passage: CorpusPassage; score: number }>, connectedEdges: ClinicalGraphEdge[] }` or `null` if not found.

### 3.5 Multi-Turn & Multimodal Extension in `packages/shared/src/granite.ts`
Preserve the existing `graniteChat({ system, user, ... })` signature and add:
- Optional `messages?: Array<{ role: "system" | "user" | "assistant"; content: string }>` on `GraniteChatOptions` (when present, sends full conversation history after `system`).
- Export `graniteVisionChat(opts: GraniteVisionOptions): Promise<GraniteVisionResult | null>`:
  ```ts
  export interface GraniteVisionOptions {
    system: string;
    prompt: string;
    imageBase64: string; // raw base64 without data: prefix
    mimeType: "image/jpeg" | "image/png" | "image/webp";
    maxTokens?: number;
    temperature?: number;
    timeoutMs?: number;
  }
  export interface GraniteVisionResult {
    text: string;
    model: string;
    provider: "ibm-watsonx-vision" | "ibm-bob-vision" | "anthropic-vision";
  }
  ```
  Provider order:
  1. `WATSONX_API_KEY` + `WATSONX_PROJECT_ID` + `WATSONX_VISION_MODEL_ID` (default `"meta-llama/llama-3-2-11b-vision-instruct"`) via `/ml/v1/text/chat?version=2023-05-29` OpenAI-compatible multimodal `content: [{ type: "text", text }, { type: "image_url", image_url: { url: dataUri } }]`.
  2. `IBM_BOB_API_KEY` + `IBM_BOB_VISION_MODEL` (only if `IBM_BOB_VISION_MODEL` is explicitly configured; do not send images to text-only `fast` alias).
  3. `ANTHROPIC_API_KEY` via `claudeClient().messages.create()` with `image` base64 source block (`CLAUDE_MODEL_FAST`).
  4. Return `null` cleanly if no vision-capable provider is configured or if any request fails/times out.

### 3.6 Next.js File Tracing (`apps/web/next.config.mjs`)
Add `"../../data/clinical-corpus/manifest.json"` to `experimental.outputFileTracingIncludes["/api/**"]` so Vercel serverless bundles include the document manifest.

---

## 4. Feature 1 — RAG-Integrated Voice Briefing

### 4.1 Core RAG Briefing Generator (`packages/clinical-rag/src/voice-briefing.ts`)
Create `packages/clinical-rag/src/voice-briefing.ts` exporting `generateRagVoiceBriefing()` and `buildDeterministicRagBriefing()`.

```ts
export interface SpokenCitation {
  sentenceIndex: number;
  sentenceText: string;
  sourceNum: number;
  passageId: string;
  docTitle: string;
  pageStart: number;
  quote: string;
}

export interface RagVoiceBriefingInput {
  caseInput: CaseInput;
  recommendation: RoutingRecommendation;
  triageBundle: ClinicalTriageBundle;
  mode?: "full_rag" | "compact_routing"; // default "full_rag"
  visualObservation?: BurnVisualObservation;
  patients?: PatientProfile[];
  perPatientAba?: AbaCriteriaVerdict[];
  assignments?: PatientAssignment[];
}

export interface RagVoiceBriefingResult {
  script: string;
  mode: "full_rag" | "compact_routing";
  wordCount: number;
  estimatedSeconds: number;
  spokenCitations: SpokenCitation[];
  provider: "ibm-bob-granite" | "ibm-watsonx-granite" | "anthropic-fallback" | "deterministic-rag";
  numericAuditPassed: boolean;
}
```

**Deterministic Script Builder Rules:**
- **Single-patient `"full_rag"` mode (<= 140 words, ~45–55s):**
  1. Opening: `"This is a Triaggent verified clinical briefing."`
  2. Patient & ABA/routing summary: age, TBSA%, mechanisms, airway flag, and `burnDecision.routePolicy` (`"trauma_first_then_burn_center"` narrates Leg 1 Level 1 Trauma center then Leg 2 Burn Center; `"consult_only"` states `"optional courtesy transfer; ABA criteria not met"`).
  3. Primary & backup hospital: name, transport minutes & mode.
  4. **Verified Fluid Resuscitation:**
     - If `fluidReceipt.status === "verified_computed"`: `"Per ${sourceShortTitle}, start Lactated Ringer's at ${fluidReceipt.first8hRateMlHr} milliliters per hour for the first 8 hours."`
     - If `fluidReceipt.status === "abstained_missing_weight"`: `"Weight is not recorded; withhold calculated fluid rate until confirmed on exam."`
  5. **Top Verified Red Flag / Stabilization & Top Do-Not-Do Contraindication:**
     - Pick highest-authority `triageBundle.redFlagPrompts[0]` or `stabilizationProcedures[0]` and `contraindications[0]`, speaking short source attribution (e.g., `"Per ABA First Aid Guidelines, do not apply ice or topical ointments."`).
  6. **Optional Visual Caveat:** If `visualObservation` flagged `circumferentialRiskFlag` or `airwayExposureVisualFlag`, append: `"Unconfirmed photo cues noted; verify directly on physical exam."`
  7. Closing: `"Verify against local medical control. End of briefing."`
- **Single-patient `"compact_routing"` mode (<= 75 words, ~25s):** Preserves concise routing + top fluid/contraindication cue.
- **MCI Cohort mode (`patients.length > 1`, <= 210 words):** Narrates patient count, per-patient triage + ABA summary, hospital split, and top shared contraindication/fluid rule.
- **Granite Polish + Strict Post-Generation Numeric & Safety Verifier:**
  - If `hasGraniteKey()` is true, optionally call `graniteChat({ model: GRANITE_MODELS.fast, temperature: 0 })` to tighten deterministic prose for natural TTS pacing while preserving all source attributions and word budget.
  - **Mandatory Post-Check (`verifySpokenNumbersAndSafety`):** Extract every numeric token (`/\b\d+(?:\.\d+)?\b/g`) from the Granite output. Every number MUST belong to the deterministic allowlist (`ageYears`, `tbsaPercent`, `weightKg`, `fluidReceipt.first8hRateMlHr`, `fluidReceipt.total24hMl`, `fluidReceipt.first8hMl`, `8`, `16`, `24`, candidate `transportMinutes`, `patientCount`, and numbers present in cited `verifiedSpans[].quote`). Also check against diagnostic phrases (`confirmed diagnosis`, `definitive diagnosis`). If ANY check fails, discard Granite prose and return the deterministic RAG script (`numericAuditPassed: false`, `provider: "deterministic-rag"`).

### 4.2 Vercel-Native Briefing & TTS API Routes
1. **`apps/web/app/api/voice/briefing/route.ts`** (`POST`, `runtime = "nodejs"`, `dynamic = "force-dynamic"`):
   - Zod input: `{ caseInput: CaseInputSchema, recommendation, triageBundle?, mode?: "full_rag" | "compact_routing", visualObservation?, synthesizeAudio?: boolean (default true) }`.
   - If `triageBundle` is omitted, runs `runClinicalTriage(caseInput, { candidates: recommendation.candidates })`.
   - Calls `generateRagVoiceBriefing(...)`.
   - If `synthesizeAudio` and `ELEVENLABS_API_KEY` + `ELEVENLABS_VOICE_ID` are set: synthesizes MP3 via ElevenLabs `POST https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128` (`eleven_turbo_v2_5`) and returns `audioBase64` (`audio/mpeg`).
   - Otherwise returns `audioBase64: null`, `ttsProvider: "browser_speech_synthesis"`.
   - Response: `{ ...briefingResult, ttsProvider: "elevenlabs" | "browser_speech_synthesis", audioBase64: string | null, mimeType: "audio/mpeg" | null }`.
2. **`apps/web/app/api/voice/tts/route.ts`** (`POST`):
   - Lightweight TTS endpoint accepting `{ text: z.string().min(1).max(1800) }`. Used by Agentic Chat ("Read aloud") and Browser Voice Call mode. Returns `{ ttsProvider: "elevenlabs", audioBase64, mimeType: "audio/mpeg" }` or `{ ttsProvider: "browser_speech_synthesis", audioBase64: null }`.

### 4.3 Migrate `packages/voice-agents/src/briefing.ts` & `services/documents/src/index.ts`
- Replace `claudeClient()` in `packages/voice-agents/src/briefing.ts` with `graniteChat({ model: GRANITE_MODELS.fast, temperature: 0 })` and deterministic fallback when `hasGraniteKey()` is false.
- Extend `BriefingInput` with optional `triageBundle?: ClinicalTriageBundle`. When provided, delegate to `generateRagVoiceBriefing()`. Update `services/documents/src/index.ts` to run `runClinicalTriage()` (if desired/fast) or pass `triageBundle` into `generateBriefingScript()` so AWS Lambda briefings match Vercel-native briefings.

### 4.4 UI Integration (`apps/web/app/intake/IntakeForm.tsx` — `VoicePanel`)
- In `IntakeForm.tsx` `onSubmit`: as soon as `/api/rank` and `/api/triage` resolve, automatically call `POST /api/voice/briefing` (even when `NEXT_PUBLIC_TRIAGGENT_API` is unset!). Also regenerate on `confirmPlan()` override.
- Upgrade `VoicePanel`:
  - Add toggle pill: **`Clinical RAG (Full)`** vs **`Routing Only`**.
  - Show badge: **`Verified RAG · N sources`** (or `AST Math Verified` / `Weight Pending`).
  - Playback: render `<audio controls src={dataUrlOrPresignedUrl} />` when ElevenLabs/S3 audio exists; otherwise render a clean **Browser TTS Player** (`Play` / `Pause` / `Stop` via `window.speechSynthesis` with live sentence highlighting).
  - Expandable **Cited Transcript**: render each sentence with clickable `[n]` source pills that invoke `openSourceByNum(sourceNum, quote)` in `SourceReaderDrawer`.

---

## 5. Feature 2 — RAG-Integrated Voice Call

### 5.1 Mode 2A: RAG-Enriched Hospital Pre-Notification Call
1. **Deterministic Pre-Notif Script Extension (`packages/shared/src/prenotif-script.ts`)**:
   - Add client-safe `PrenotifRagSummary` interface (NO LLM calls — strictly structured fields extracted from verified `ClinicalTriageBundle`):
     ```ts
     export interface PrenotifRagSummary {
       routePolicy?: RoutePolicy;
       fluidRateMlHr?: number | null;
       weightPending?: boolean;
       airwayAlert?: string | null;
       chemicalAgentProtocol?: string | null;
       stagedTraumaLeg1?: string | null;
       topContraindication?: string | null;
       verifiedSourceTitles?: string[];
     }
     ```
   - Extend `PrenotifCaseFields` with optional `ragSummary?: PrenotifRagSummary`.
   - When `ragSummary` is present, append concise deterministic handoff clauses to `buildPrenotifScript()` and `buildCohortPrenotifScript()` (e.g., `"Verified guidance: Lactated Ringer's started at 328 milliliters per hour per ABA Consensus Guidelines."` or `"Patient weight pending exam confirmation."`, `"Suspected airway involvement; prepare early airway team."`, `"Route policy: Level 1 trauma stabilization prior to burn transfer."`) and tag `PRENOTIF_SCRIPT_VERSION = "prenotification-v2-rag"`.
   - Keep `PRENOTIF_AGENT` locked down (plays `{{prenotif_script}}` verbatim, asks `"Did you hear the pre-notification?"`, refuses free-form Q&A).
2. **Vercel-Native Pre-Notification Route (`apps/web/app/api/voice/prenotify/route.ts`)**:
   - `POST` accepts `{ caseId, hospitalId, hospitalName, transportMinutes, transportMode, caseFields, transferProtocol?, ragSummary?, referringHospitalName?, clientEnv? }`.
   - Builds canonical script via `buildPrenotifScript()` / `buildCohortPrenotifScript()`.
   - **Live Mode** (when `RETELL_API_KEY`, `RETELL_PRENOTIF_AGENT_ID`, `RETELL_FROM_NUMBER` are set and target phone or `RETELL_DEMO_OVERRIDE_TO` resolves): places real Retell outbound call (`placePrenotificationCall()`), inserts `call_log` + `audit_log` if Supabase is configured.
   - **Simulated Demo Mode** (when Retell keys are unset): generates ElevenLabs audio via `tts` helper if available (else `audioBase64: null` for browser TTS), logs `prenotif_simulated` to `audit_log` if Supabase is configured, and returns `{ mode: "simulated_demo", callLogId, script, scriptVersion, audioBase64, simulatedOutcome: "prenotif_acknowledged", sentAt }`.
3. **Update `services/api/src/handlers/prenotify.ts` & `IntakeForm.tsx`**:
   - Accept optional `ragSummary` on `services/api/src/handlers/prenotify.ts` InputSchema and pass through to `buildPrenotifScript()`.
   - In `IntakeForm.tsx` (`PrimaryCard` & `CohortPreNotifPanel`), construct `ragSummary` directly from the verified `triage` bundle (`triage.fluidReceipt`, `triage.burnDecision`, `triage.contraindications[0]`, `triage.snapshot.passages`) so the preview blockquote matches the spoken call byte-for-byte. Call `${apiBase}/prenotify` when `apiBase` is set, else `/api/voice/prenotify`.

### 5.2 Mode 2B: Live Hands-Free RAG Responder Voice Call
1. **Shared Voice Turn Handler (`packages/clinical-rag/src/voice-call-agent.ts`)**:
   ```ts
   export interface VoiceTurnInput {
     transcript: string;
     sessionId: string;
     caseInput?: CaseInput;
     triageBundle?: ClinicalTriageBundle;
     visualObservation?: BurnVisualObservation;
     history?: ChatMessage[];
   }
   export interface VoiceTurnResult {
     spokenText: string; // <= 65 words, plain prose, no markdown/asterisks, spoken source titles
     abstained: boolean;
     citations: VerifiedSpan[];
     mathReceipt?: MathReceipt;
     snapshot: EvidenceSnapshot;
   }
   ```
   - Calls `runClinicalChatTurn()` (Section 6.1) with `responseStyle: "voice"`.
   - Enforces post-processing: strips markdown/bullets/brackets, replaces `[n]` with spoken source names (e.g., *"per ABA Referral Guidelines"*), limits to `<= 65 words` for low-latency TTS, and speaks explicit abstention if `abstained === true`.
2. **Retell Custom Tool Endpoint (`apps/web/app/api/voice/retell-tool/route.ts`)**:
   - Verifies `x-retell-signature` HMAC-SHA256 using `RETELL_WEBHOOK_SECRET` (when configured).
   - Handles Retell Custom Function JSON `{ call, name, args }`:
     - `query_clinical_rag`: args `{ question: string, age_years?: number, weight_kg?: number, tbsa_percent?: number, mechanism?: string, chemical_agent?: string }` → calls `handleClinicalVoiceTurn()` → returns `{ result: spokenText, citations: citations.map(c => ({ doc: c.docTitle, page: c.pageStart, quote: c.quote })) }`.
     - `compute_fluid_rate`: args `{ age_years: number, weight_kg?: number, tbsa_percent: number, electrical_voltage?: string }` → calls `computeFluidResuscitationReceipt()` → returns verified mL/hr rate or explicit missing-weight abstention string.
3. **Retell Web Call Session Route (`apps/web/app/api/voice/call/session/route.ts`)**:
   - `POST` accepts `{ caseId?, caseSummary?, triageSnapshotId? }`.
   - If `RETELL_API_KEY` and `RETELL_CLINICAL_AGENT_ID` are set: calls `POST https://api.retellai.com/v2/create-web-call` with `{ agent_id, metadata, retell_llm_dynamic_variables }` and returns `{ mode: "retell_web_call", accessToken, callId }`.
   - Otherwise returns `{ mode: "browser_voice_fallback", sessionId, reason: "Retell clinical voice agent not configured — using browser hands-free RAG voice session" }`.
4. **Provisioning Script (`scripts/setup-clinical-voice-agent.ts`)**:
   - Provisions `Triaggent Clinical RAG Copilot` Retell agent with locked-down prompt prohibiting ungrounded answers and declaring `query_clinical_rag` and `compute_fluid_rate` custom tools pointing at `${APP_BASE_URL}/api/voice/retell-tool`.
5. **Browser Hands-Free Voice Call Modal (`apps/web/app/components/VoiceCallModal.tsx`)**:
   - Triggered by a **"Live RAG Voice Call"** button in Intake Results header, `ClinicalChatPanel`, and `/knowledge` header.
   - **Browser Hands-Free Mode** (always works with zero Retell keys):
     - Uses Web Speech API (`window.SpeechRecognition || window.webkitSpeechRecognition`) with **Push-to-Talk** (hold/tap mic) and **Continuous Hands-Free** toggle, plus text fallback input if mic permission is denied.
     - Sends recognized transcript to `POST /api/chat` (`responseStyle: "voice"`, passing bound `caseInput`, `triageBundle`, `visualObservation`).
     - Plays `spokenText` via `POST /api/voice/tts` (ElevenLabs MP3) or `window.speechSynthesis` fallback (canceling prior utterance on barge-in).
   - **Live UI Elements**:
     - Call status pill (`Listening…` / `Searching Corpus & Verifying…` / `Speaking…` / `Abstained`), elapsed call timer, mute/stop controls.
     - Scrolling dual-speaker transcript (`First Responder` vs `Triaggent RAG`).
     - **Real-time Citation Tray**: every verified span `[n]` cited during the voice call appears as a clickable pill opening `SourceReaderDrawer` so a teammate can visually verify the verbatim guideline quote while the caller listens.

---

## 6. Feature 3 — Agentic Clinical Chat (First-Responder Grounded Copilot)

### 6.1 Multi-Step Tool-Calling Agent (`packages/clinical-rag/src/chat-agent.ts`)
Create `packages/clinical-rag/src/chat-agent.ts` exporting `runClinicalChatTurn()`.

#### Contracts
```ts
export type ChatToolName =
  | "search_clinical_corpus"
  | "traverse_knowledge_graph"
  | "compute_fluid_resuscitation"
  | "evaluate_aba_routing_rules"
  | "inspect_active_case_and_hospitals"
  | "inspect_passage_context";

export interface AgentToolTrace {
  step: number;
  tool: ChatToolName;
  args: Record<string, unknown>;
  durationMs: number;
  summary: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  visualObservation?: BurnVisualObservation;
  claims?: VerifiedClaim[];
  withheldClaims?: VerifiedClaim[];
  mathReceipt?: MathReceipt;
  burnDecision?: BurnDecision;
  snapshot?: EvidenceSnapshot;
  toolTraces?: AgentToolTrace[];
  abstained?: boolean;
  abstentionReason?: string;
  followUpPrompts?: string[];
  llmProvider?: string;
}

export interface AgenticChatRequest {
  message: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  caseInput?: CaseInput;
  triageBundle?: ClinicalTriageBundle;
  candidates?: RankedCandidate[];
  visualObservation?: BurnVisualObservation;
  responseStyle?: "chat" | "voice"; // default "chat"
  filters?: FreeformQueryOptions["filters"];
}

export interface AgenticChatResponse {
  answer: string;
  spokenText?: string; // populated when responseStyle === "voice"
  abstained: boolean;
  abstentionReason?: string;
  claims: VerifiedClaim[];
  withheldClaims: VerifiedClaim[];
  mathReceipt?: MathReceipt;
  burnDecision?: BurnDecision;
  snapshot: EvidenceSnapshot;
  querySubgraph: { nodes: ClinicalGraphNode[]; edges: ClinicalGraphEdge[] };
  toolTraces: AgentToolTrace[];
  followUpPrompts: string[];
  verificationReceipt: {
    snapshotId: string;
    corpusSha256: string;
    admittedCount: number;
    withheldCount: number;
    spanVerifiedCount: number;
    isolatedQuoteAuditedCount: number;
    llmProvider: string;
    llmModel: string;
  };
}
```

#### 6-Tool Registry
1. `search_clinical_corpus({ query, collections?, authorityTiers?, clinicalTags?, topK? })` → runs `buildQueryEvidenceSnapshot()` (BM25 + `Qwen3-8B` neighbors + GV100 graph).
2. `traverse_knowledge_graph({ concept, hops?, relations? })` → runs `queryGraph()` and returns verified edges + verbatim `evidence[]` quotes + passages.
3. `compute_fluid_resuscitation({ ageYears?, weightKg?, tbsaPercent?, electricalVoltage?, burnDepth? })` → merges overrides with `caseInput`, runs `computeFluidResuscitationReceipt()` (AST-verified, abstains on missing weight).
4. `evaluate_aba_routing_rules({ overrides? })` → runs `classifyAbaCriteria()` + `evaluateBurnDecision()`.
5. `inspect_active_case_and_hospitals()` → returns active `caseInput`, `burnDecision`, top 3 `candidates`, `transferAudit`, and `unresolvedGaps`.
6. `inspect_passage_context({ passageId })` → returns `getPassageDetail(passageId)` (sibling section context + semantic neighbors).

#### 5-Step Execution Loop (Bounded `maxToolSteps = 4`, Total Budget `<= 25s`)
1. **Step 1 — Tool Planning:**
   - **With Granite (`hasGraniteKey()`):** Call `graniteChat({ model: GRANITE_MODELS.fast, temperature: 0, maxTokens: 500 })` with strict JSON planner prompt returning `{ tools: Array<{ tool: ChatToolName, args: object }> }` (`1..4` tools).
   - **Deterministic Fallback / Augmentation:** Regardless of LLM planner, always run deterministic intent detection:
     - Fluid/resuscitation keywords (`/fluid|parkland|brooke|ringer|\bml\b|rate|bolus|resuscitat|urine|uop/i`) → enqueue `compute_fluid_resuscitation`.
     - Transfer/hospital/ABA keywords (`/aba|transfer|hospital|center|trauma|route|emtala|bed|air|ground|hems/i`) → enqueue `evaluate_aba_routing_rules` + `inspect_active_case_and_hospitals`.
     - Always ensure at least one `search_clinical_corpus` + `traverse_knowledge_graph` call executes (including `visualObservation?.ragQueryTerms` when a burn photo is attached).
2. **Step 2 — Parallel Tool Execution & Frozen Snapshot Assembly:**
   - Execute planned tools in parallel, recording `AgentToolTrace[]`.
   - Merge all retrieved passages (plus `triageBundle.snapshot.passages` if relevant to the query) into a single turn-scoped frozen `EvidenceSnapshot` (`[1..N]`, max 16 passages) and `activeGraphEdges`.
3. **Step 3 — Grounded Synthesis:**
   - **With Granite (`hasGraniteKey()`):** Call `graniteChat()` with conversation `history` (last 6 turns), active case summary, any computed `mathReceipt`/`burnDecision`, and numbered `sources` (`[1]..[N]`). Require strict JSON:
     ```json
     {
       "insufficientEvidence": false,
       "directAnswer": "concise clinician-facing summary referencing [1], [2]",
       "claims": [
         {
           "category": "airway | circulation | mechanism_decon | wound_thermal | contraindication | transfer_rule | red_flag",
           "epistemicKind": "Published Rule | Protocol Procedure | Contraindication | Facility Requirement",
           "title": "3-6 word heading",
           "text": "recommendation statement",
           "condition": "population/threshold condition",
           "refs": [1],
           "quote": "EXACT contiguous substring copied verbatim from [1]"
         }
       ],
       "followUpPrompts": ["short suggested follow-up question"]
     }
     ```
   - **Offline Deterministic Synthesis (`!hasGraniteKey()` or Granite failure):** Extract candidate claims directly from matched `activeGraphEdges` (`origin: "gv100_graph"`) and top query-matching sentences in `snapshot.passages` (`origin: "extractive"`).
4. **Step 4 — Mandatory Flightline 2-Stage Verification Gate:**
   - Pass all `CandidateClaim[]` into `runVerificationGate(candidateClaims, snapshot, effectiveCaseInput, effectiveBurnDecision, mathReceipt, { runIsolatedGraniteAudit: true })`.
   - Also run numeric consistency check if `mathReceipt` was computed: reject any claim citing a conflicting mL/hr rate or assumed `70 kg` weight.
5. **Step 5 — Fail-Closed Assembly:**
   - If `insufficientEvidence === true` OR (`admittedClaims.length === 0` AND `!mathReceipt` AND `!burnDecisionRequested`):
     - Set `abstained = true`, `abstentionReason = "Insufficient verbatim evidence in the 103-document clinical corpus to answer safely without speculation."`, and return the explicit abstention message.
   - Otherwise compose `answer` strictly from `admittedClaims` (with `[n]` inline refs), verified `mathReceipt`, and verified `burnDecision`. Never render raw unverified Granite `directAnswer` text if its cited claims were withheld.

### 6.2 Chat API Route (`apps/web/app/api/chat/route.ts`)
- `export const runtime = "nodejs"; export const dynamic = "force-dynamic";`
- Zod-validate `AgenticChatRequest` (`message` max `2,000` chars, `history` max `12` turns).
- If raw `imageBase64` is included on the request directly (instead of pre-analyzed `visualObservation`), invoke `analyzeBurnImage()` first (Section 8.2) and attach the resulting `visualObservation`.
- Call `runClinicalChatTurn()`.
- If `hasSupabaseServiceConfig()`, insert non-blocking `audit_log` row (`action: "rag_chat_turn"`, storing `case_id`, `snapshot_id`, `admitted_count`, `withheld_count`, `abstained`, `tool_count` — NEVER storing raw image bytes or PHI).

### 6.3 Agentic Chat UI (`apps/web/app/intake/ClinicalChatPanel.tsx` & `TriageCommandTabs.tsx`)
1. **Add Tab 4 to `apps/web/app/intake/TriageCommandTabs.tsx`:**
   - Update `TabId` to `"routing" | "stabilization" | "evidence" | "chat"`.
   - Tab button label: `4. Clinical Copilot Chat`.
   - Pass `caseInput`, `triage`, `candidates`, `visualObservation`, `onApplyVisualSuggestion`, and `openSourceByNum` into `<ClinicalChatPanel />`.
2. **`ClinicalChatPanel.tsx` UX Features:**
   - **Context Bar:** Displays active patient summary (`Age · TBSA% · Mechanism · Weight or "Weight Pending"`), `"Grounded in 103 Docs + 6,896-Node Graph"` badge, and `"Start Voice Call"` button (`<VoiceCallModal />`).
   - **Dynamic Starter Chips:** Pre-populated based on case (e.g., *"Verify LR fluid rate & urine output targets"*, *"Airway red flags & intubation thresholds"*, *"What should we NOT apply to this burn?"*, *"Receiving center transfer requirements"*, plus mechanism-specific chips for HF/chemical/electrical/trauma).
   - **Message Cards:**
     - Assistant answer prose + structured `VerifiedClaim` cards with `EpistemicKind` badge, applicability `If:` badge, and clickable `[n] DocTitle p.X` pills → opens `SourceReaderDrawer` directly at the highlighted quote.
     - Inline compact **AST Fluid Math Receipt** card whenever `compute_fluid_resuscitation` ran.
     - Expandable **Agent Tool Trace** accordion (`3 tools · 14 passages · 8 graph edges · 640ms`).
     - Collapsible **Withheld by Safety Gate** accordion showing rejected claims and `withholdReason`.
     - **Read Aloud** speaker button on each assistant message (calls `/api/voice/tts` or `window.speechSynthesis`).
   - **Composer:** Multi-line input + compact `<BurnPhotoUploader variant="compact" />` attachment pill + `Send` button.

---

## 7. Feature 4 — Separate Knowledge Explorer (`/knowledge`)

### 7.1 Route & Global Navigation Integration
- Create `apps/web/app/knowledge/page.tsx` (Server Component matching `apps/web/app/intake/page.tsx` pattern: renders `<TopBar />` only when `!CLERK_ENABLED`) and `apps/web/app/knowledge/KnowledgeExplorerClient.tsx`.
- Update navigation in **four** places (respecting `experimental.typedRoutes: true`):
  1. `apps/web/app/components/ui/TopBar.tsx`: add `<Link href="/knowledge">` pill (`"Knowledge Explorer"`) in the right slot area (before `rightSlot`).
  2. `apps/web/app/clerk-shell.tsx`: add matching `<Link href="/knowledge">` (`"Knowledge Explorer"`) alongside `Admin`.
  3. `apps/web/app/page.tsx`: add `"Knowledge Explorer"` `<ButtonLink href="/knowledge" variant="secondary" size="lg" />` in the hero CTA row.
  4. `apps/web/app/intake/ProtocolGraphView.tsx`: add `"Open Full 6,896-Node Knowledge Explorer →"` link/button in the Focus Graph header, deep-linking to `/knowledge` (or `/knowledge?q=...` when a concept node is selected).

### 7.2 Knowledge Explorer API Routes (`apps/web/app/api/knowledge/`)
All routes MUST set `export const runtime = "nodejs"; export const dynamic = "force-dynamic";`:

| Route | Method | Query / Body Params | Response Contract |
|---|---|---|---|
| `/api/knowledge/overview` | `GET` | — | `{ corpusVersion, corpusSha256, documentCount, passageCount, graphStats, nodeTypeCounts, relationCounts, collections, topHubs, sampleEdges }` |
| `/api/knowledge/graph` | `GET` | `q?`, `centerNodeId?`, `hops?` (`1\|2`), `nodeTypes?` (csv), `relations?` (csv), `authorityTiers?` (csv), `collections?` (csv), `limitNodes?` (`<=150`), `limitEdges?` (`<=300`) | `{ nodes, edges, totalMatchedNodes, totalMatchedEdges, truncated }` |
| `/api/knowledge/path` | `GET` | `from` (nodeId), `to` (nodeId), `maxDepth?` (`1..4`) | `{ fromNode, toNode, paths: Array<{ nodeIds, edges }> }` |
| `/api/knowledge/documents` | `GET` | `collection?`, `tag?`, `parser?`, `q?` | `{ total, documents }` |
| `/api/knowledge/passages/[id]` | `GET` | `id` (URL-decoded `passage_id`, e.g., `jts_burn_care_cpg::p0046`) | `{ passage, siblingPassages, semanticNeighbors, connectedEdges }` |
| `/api/knowledge/query` | `POST` | `{ question, filters?, caseInput?, visualObservation?, imageBase64?, mimeType? }` | Full `AgenticChatResponse` + `querySubgraph` (`nodes`, `edges`, `matchedNodeIds`) + `visualObservation?` |

### 7.3 Interactive Graph Canvas (`apps/web/app/knowledge/KnowledgeGraphCanvas.tsx`)
Build a custom, dependency-free SVG + TypeScript Verlet/force-directed graph canvas (avoids heavy D3/WebGL bundle bloat and Next.js SSR pitfalls):
- **Layout Engine:**
  - Deterministic seeded initial ring/cluster positions by `node.type` so graphs never jitter randomly on load.
  - Run `120` synchronous relaxation ticks (or bounded `requestAnimationFrame` settle) using Coulomb repulsion + Hooke spring attraction along edges + center gravity, then freeze coordinates for crisp 60fps interaction.
  - Supports **drag-to-reposition nodes**, **mouse-wheel zoom**, **drag-background pan**, **"Reset Fit"**, and **"Subgraph Highlight Mode"** (dims non-matching nodes when a Knowledge Query returns `matchedNodeIds`).
- **Node & Edge Visual Encoding (using Triaggent Tailwind tokens):**
  - Node colors by `type`:
    - `contraindication` → `stop` (`#DC2626`)
    - `red_flag` → `emergency` (`#EA580C`)
    - `stabilization_procedure` / `antidote_or_agent` → `go` (`#059669`)
    - `referral_criterion` / `threshold_or_formula` / `transfer_requirement` → `nav` (`#2563EB`)
    - `clinical_finding` / `burn_mechanism` / `anatomic_site` / `population` / `hospital_capability` → `ink` / `warn` (`#475569` / `#D97706`)
  - Node radius scales logarithmically with `mention_count`.
  - Edge styles: `do_not_do` / `contraindicated_in` = dashed red `#DC2626`; `triggers_referral` / `staged_before` = blue `#2563EB`; `indicates_stabilization` / `antidote_for` = green `#059669`; `warns_red_flag` = orange `#EA580C`.
- **Interactions:**
  - Hover node → highlight 1-hop neighborhood + edge relation labels.
  - Single click node or edge → open right-hand **Evidence Inspector** showing node metadata, collections, authority tier, and **every verbatim quote** from `edge.evidence[]` with `"Inspect Passage [n]"` button opening `SourceReaderDrawer`.
  - Double click node → expand 1-hop neighborhood via `/api/knowledge/graph?centerNodeId=...&hops=1`.

### 7.4 Knowledge Explorer Workspace Modes (`apps/web/app/knowledge/KnowledgeExplorerClient.tsx`)
Top mode switcher with 3 views sharing the right-hand Inspector & `SourceReaderDrawer`:
1. **Graph Explorer:**
   - **Left Rail:** Node search box with typeahead autocomplete, 12 node-type filter chips, 13 relation filter chips, 5 authority-tier checkboxes, 8 collection filters, and a **Path Finder** (`From Concept` → `To Concept`, e.g., `hydrofluoric acid` → `calcium gluconate`, calling `/api/knowledge/path` and highlighting shortest verified reasoning chains).
   - **Center:** `<KnowledgeGraphCanvas />` + stats bar (`Showing X of 6,896 nodes · Y of 5,058 verified edges`).
   - **Right Rail:** Selected Node / Edge / Path Evidence Inspector.
2. **Clinical Query Workbench:**
   - **Top Query Card:** Free-form clinical question textarea + starter medical queries + **Optional Burn Photo** (`<BurnPhotoUploader />`) + collapsible **Optional Patient Context** (`Age`, `Weight kg`, `TBSA %`, `Mechanism`) + Collection / Authority Tier scope filters.
   - **Results Split View:**
     - **Left:** Verified source-cited answer cards (`EpistemicKind` badges + `[n]` verbatim quotes), AST `MathReceipt` (if quantitative), `VerificationReceipt`, withheld proposals disclosure, and **"Ask Follow-Up"** continuation.
     - **Right:** Live **Query Evidence Subgraph** (`<KnowledgeGraphCanvas />`) populated with `querySubgraph.nodes` and `querySubgraph.edges` retrieved for that exact question.
3. **Document Corpus Browser:**
   - Filterable table of all **103 documents** (by collection, parser `docling`/`lxml_jats`/`beautifulsoup_html`, clinical tag, or title search).
   - Clicking a document loads its passages (`/api/knowledge/documents` + passage detail) with linked GV100 graph triples and `Qwen3-8B` semantic neighbor links.

---

## 8. Feature 5 — Optional Burn Image Input (Multimodal Visual Triage Assistant)

### 8.1 Clinical Safety & Privacy Architecture
- **Non-Diagnostic Epistemic Framing:** Visual outputs MUST be tagged `"Visual Observation (Unconfirmed — Verify on Exam)"`. Never assert a confirmed burn degree/depth diagnosis, never calculate `%TBSA` autonomously from a photo, and never prescribe medications directly from pixels.
- **Non-Destructive Form UX:** In `/intake`, visual suggestions (`suggestedDepthCue`, `visibleRegionSignals`) render as **opt-in clickable pills** (*"Photo cue: Possible deep partial appearance · Hands — Apply to intake?"*). They NEVER overwrite clinician-entered fields automatically.
- **Zero-EXIF & Zero-Persistence Privacy Pipeline:**
  - Client component decodes the selected file via `createImageBitmap` / `<img>`, draws onto an offscreen `<canvas>` scaled to max dimension `1024px`, and exports `canvas.toDataURL("image/jpeg", 0.82)`. This strips 100% of EXIF/GPS/device metadata before leaving the browser.
  - Server enforces MIME allowlist (`image/jpeg`, `image/png`, `image/webp`) and max decoded size `<= 5 MB` (reject HTTP `413` / `422`).
  - Raw image bytes/base64 are NEVER stored in Supabase, S3, server logs, or `intakeCache.ts`.

### 8.2 Core Vision Engine (`packages/clinical-rag/src/vision.ts`) & API (`apps/web/app/api/vision/analyze/route.ts`)

```ts
export interface BurnVisualObservation {
  observationId: string;
  status: "analyzed" | "vision_unavailable" | "rejected_invalid_image";
  provider?: "ibm-watsonx-vision" | "ibm-bob-vision" | "anthropic-vision";
  model?: string;
  disclaimer: string;
  visualCues: string[];
  suggestedDepthCue: "superficial" | "partial_superficial" | "partial_deep" | "full_thickness" | "mixed" | "indeterminate";
  visibleRegionSignals: BurnRegion[];
  circumferentialRiskFlag: boolean;
  airwayExposureVisualFlag: boolean;
  imageLimitations: string[];
  ragQueryTerms: string[];
  groundedFollowUpClaims: VerifiedClaim[];
  snapshot?: EvidenceSnapshot;
}
```

**Execution Flow in `analyzeBurnImage()`:**
1. Call `graniteVisionChat()` with a strict non-diagnostic JSON prompt:
   - Describe ONLY visible surface characteristics (erythema, intact/ruptured blisters, wet weeping pink dermis vs pale/waxy/leathery/charred eschar, apparent circumferential involvement, visible soot/facial/peri-oral flash cues, visible anatomic regions).
   - Output `imageLimitations[]` (e.g., lighting glare, partial framing, dressing/soot obscuring wound bed, cannot assess capillary refill or TBSA%).
   - Prohibit any diagnostic phrasing (`confirmed`, `definitive`, `diagnosed`).
2. Validate JSON response with Zod; run `checkClinicalSafetyGuards`-style text filter to strip/reject any banned diagnostic strings.
3. **Mandatory RAG Cross-Reference:** Construct queries from `ragQueryTerms` + `visibleRegionSignals` + flags (`circumferentialRiskFlag` → escharotomy/neurovascular check; `airwayExposureVisualFlag` → ABA facial/inhalation airway rules), execute `buildQueryEvidenceSnapshot()`, and run `runVerificationGate()` to produce `groundedFollowUpClaims: VerifiedClaim[]` backed by verbatim corpus spans!
4. If `graniteVisionChat()` returns `null` (no vision key configured), return HTTP `200` with `status: "vision_unavailable"` and a clear non-blocking message (`"Vision model key not configured — clinical triage and RAG continue normally without photo analysis."`).

**API Route (`apps/web/app/api/vision/analyze/route.ts`):**
- `POST` accepts `{ imageBase64: string, mimeType: "image/jpeg" | "image/png" | "image/webp", caseContext?: Partial<CaseInput> }`.
- Validates payload size `<= 5 MB` base64 decoded, calls `analyzeBurnImage()`, returns `BurnVisualObservation`.

### 8.3 Reusable Upload Component (`apps/web/app/components/BurnPhotoUploader.tsx`)
- Props:
  ```ts
  interface BurnPhotoUploaderProps {
    variant: "full" | "compact";
    caseContext?: Partial<CaseInput>;
    value: BurnVisualObservation | null;
    onChange: (obs: BurnVisualObservation | null) => void;
    onApplySuggestedDepth?: (depth: BurnDepth) => void;
    onApplySuggestedRegion?: (region: BurnRegion) => void;
    onOpenSource?: (passage: SnapshotPassage, quote?: string) => void;
  }
  ```
- Features:
  - `<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" />` + drag-and-drop zone (`full` variant) or compact paperclip/camera icon button (`compact` variant for Chat).
  - Client-side `<canvas>` resize & EXIF strip before `POST /api/vision/analyze`.
  - Displays: `"EXIF Stripped Locally · Transient Memory Only"` privacy badge, thumbnail preview with `"Remove"` button, unconfirmed visual cue pills, image limitation notes, clickable `"Apply cue to intake"` buttons (only when callbacks provided), and grounded RAG follow-up cards with `[n]` source pills.
- **Integration Points:**
  1. `apps/web/app/intake/ExtendedClinicalFields.tsx` + `IntakeForm.tsx`: add optional `"Burn Photo Visual Cue Assistant (Optional)"` collapsible card using `<BurnPhotoUploader variant="full" />`. Pass `visualObservation` into `/api/triage`, `/api/voice/briefing`, and `<ClinicalChatPanel />`.
  2. `apps/web/app/intake/ClinicalChatPanel.tsx`: `<BurnPhotoUploader variant="compact" />` in the chat composer.
  3. `apps/web/app/knowledge/KnowledgeExplorerClient.tsx`: `<BurnPhotoUploader variant="full" />` inside Clinical Query Workbench.

---

## 9. Complete File-by-File Implementation Manifest & Environment Variables

### 9.1 Files to Modify
| File | Required Changes |
|---|---|
| `packages/shared/src/granite.ts` | Add multi-turn `messages[]` option to `graniteChat()`; add `graniteVisionChat()`. |
| `packages/shared/src/prenotif-script.ts` | Add `PrenotifRagSummary`, update `buildPrenotifScript()` & `buildCohortPrenotifScript()` deterministically, add `prenotification-v2-rag` version. |
| `packages/shared/src/index.ts` | Export `graniteVisionChat`, `PrenotifRagSummary`, and new types. |
| `packages/clinical-rag/src/types.ts` | Add `"Visual Observation (Unconfirmed — Verify on Exam)"` to `EpistemicKind`; add Chat, Voice Briefing, Knowledge Explorer, and Vision types (client-safe only). |
| `packages/clinical-rag/src/corpus-loader.ts` | Load & cache `manifest.json` (`documents`, `collectionsMeta`) in `CorpusIndex`. |
| `packages/clinical-rag/src/planner-retriever.ts` | Fix `RELATION_PRIORITY` to match actual `clinical_graph.v1.json` relations (`indicates_stabilization`, `documented_on`, `contraindicated_in`, `requires_capability`, `requires_input`). |
| `packages/clinical-rag/src/pipeline.ts` | Fix `buildDeterministicClaims()` & `buildFocusGraph()` relation matching; accept optional `visualObservation` in `runClinicalTriage()`. |
| `packages/clinical-rag/src/index.ts` | Export `query-retriever`, `graph-explorer`, `chat-agent`, `voice-briefing`, `voice-call-agent`, and `vision`. |
| `packages/voice-agents/src/briefing.ts` | Replace `claudeClient()` with `graniteChat()` / `generateRagVoiceBriefing()`. |
| `services/documents/src/index.ts` | Pass `triageBundle` (or fallback) to `generateBriefingScript()` for Lambda parity. |
| `services/api/src/handlers/prenotify.ts` | Accept optional `ragSummary` in schema and pass into `buildPrenotifScript()`. |
| `apps/web/next.config.mjs` | Include `../../data/clinical-corpus/manifest.json` in `outputFileTracingIncludes["/api/**"]`. |
| `apps/web/app/components/ui/TopBar.tsx` | Add `/knowledge` `"Knowledge Explorer"` link. |
| `apps/web/app/clerk-shell.tsx` | Add `/knowledge` `"Knowledge Explorer"` link matching `TopBar`. |
| `apps/web/app/page.tsx` | Add `"Knowledge Explorer"` secondary CTA button. |
| `apps/web/app/api/triage/route.ts` | Accept optional `visualObservation` and forward to `runClinicalTriage()`. |
| `apps/web/app/intake/ExtendedClinicalFields.tsx` | Mount `<BurnPhotoUploader variant="full" />` in optional section with opt-in depth/region suggestion chips. |
| `apps/web/app/intake/ProtocolGraphView.tsx` | Add `"Open Full 6,896-Node Knowledge Explorer →"` deep-link button. |
| `apps/web/app/intake/TriageCommandTabs.tsx` | Add Tab 4 (`"4. Clinical Copilot Chat"`), mount `<ClinicalChatPanel />`, add `"Live Voice Call"` launcher. |
| `apps/web/app/intake/IntakeForm.tsx` | Wire `/api/voice/briefing` auto-generation (Vercel-native), upgrade `VoicePanel` with RAG toggle + cited transcript + browser TTS, pass `ragSummary` to pre-notif & fallback to `/api/voice/prenotify`, wire `visualObservation` state (excluded from `intakeCache.ts`). |
| `.env.example` | Document new optional Retell & Vision env variables. |
| `scripts/eval-clinical-verifier.ts` | Add assertions for fixed `clinical_graph.v1.json` relation names (`indicates_stabilization`, `contraindicated_in`, `documented_on`). |

### 9.2 New Files to Create
| File | Purpose |
|---|---|
| `packages/clinical-rag/src/query-retriever.ts` | Free-form hybrid BM25 + `Qwen3-8B` neighbor + GV100 graph retriever (`buildQueryEvidenceSnapshot`). |
| `packages/clinical-rag/src/graph-explorer.ts` | `getGraphOverview`, `queryGraph`, `findClinicalPaths`, `listCorpusDocuments`, `getPassageDetail`. |
| `packages/clinical-rag/src/voice-briefing.ts` | `generateRagVoiceBriefing`, `buildDeterministicRagBriefing`, numeric/safety post-verifier. |
| `packages/clinical-rag/src/chat-agent.ts` | 6-tool multi-step Agentic Clinical Chat loop + Flightline 2-stage verification gate (`runClinicalChatTurn`). |
| `packages/clinical-rag/src/voice-call-agent.ts` | Spoken-mode RAG wrapper (`handleClinicalVoiceTurn`, `<= 65 words`, spoken citations). |
| `packages/clinical-rag/src/vision.ts` | Multimodal non-diagnostic burn photo analyzer + RAG cross-reference (`analyzeBurnImage`). |
| `apps/web/app/api/voice/briefing/route.ts` | Vercel-native RAG voice briefing + ElevenLabs/browser TTS response. |
| `apps/web/app/api/voice/tts/route.ts` | On-demand ElevenLabs TTS helper with browser speech fallback metadata. |
| `apps/web/app/api/voice/prenotify/route.ts` | Vercel-native RAG-enriched pre-notification call + simulated demo mode. |
| `apps/web/app/api/voice/retell-tool/route.ts` | HMAC-verified Retell Custom Function webhook (`query_clinical_rag`, `compute_fluid_rate`). |
| `apps/web/app/api/voice/call/session/route.ts` | Retell Web Call session creator + browser voice fallback signal. |
| `apps/web/app/api/chat/route.ts` | Multi-turn Agentic Clinical Chat API endpoint. |
| `apps/web/app/api/vision/analyze/route.ts` | Transient EXIF-stripped burn photo analysis + RAG follow-up API. |
| `apps/web/app/api/knowledge/overview/route.ts` | Knowledge Explorer overview & distributions endpoint. |
| `apps/web/app/api/knowledge/graph/route.ts` | Filtered graph search & 1/2-hop neighborhood endpoint. |
| `apps/web/app/api/knowledge/path/route.ts` | Shortest verified clinical reasoning path endpoint. |
| `apps/web/app/api/knowledge/documents/route.ts` | 103-document corpus browser endpoint. |
| `apps/web/app/api/knowledge/passages/[id]/route.ts` | Full passage + sibling context + semantic neighbors + graph edges endpoint. |
| `apps/web/app/api/knowledge/query/route.ts` | Grounded Knowledge Query Workbench endpoint returning verified answer + subgraph. |
| `apps/web/app/components/BurnPhotoUploader.tsx` | Reusable EXIF-stripping upload widget (`full` and `compact` variants). |
| `apps/web/app/components/VoiceCallModal.tsx` | Hands-free live RAG voice call modal (Retell Web Call or Browser `SpeechRecognition` + TTS + live `[n]` citations). |
| `apps/web/app/intake/ClinicalChatPanel.tsx` | First-responder Agentic Clinical Chat UI with tool traces, verified cards, AST math, and photo/voice triggers. |
| `apps/web/app/knowledge/page.tsx` | Standalone Knowledge Explorer Next.js App Router page. |
| `apps/web/app/knowledge/KnowledgeExplorerClient.tsx` | 3-mode Knowledge Explorer workspace (Graph Explorer, Query Workbench, Document Browser). |
| `apps/web/app/knowledge/KnowledgeGraphCanvas.tsx` | Interactive SVG force-directed graph canvas with zoom/pan/drag/highlight. |
| `scripts/setup-clinical-voice-agent.ts` | Retell AI provisioning script for the live clinical RAG voice agent. |
| `scripts/eval-rag-omnibus.ts` | Automated adversarial & integration test suite across all 5 features. |

### 9.3 New Environment Variables (All Optional — Graceful Degradation Required)
Add to `triaggent/.env.example`:
```bash
# Retell Pre-Notification & Live Clinical Voice Consultation (optional)
RETELL_PRENOTIF_AGENT_ID=
RETELL_CLINICAL_AGENT_ID=
RETELL_FROM_NUMBER=
RETELL_DEMO_OVERRIDE_TO=

# Multimodal Burn Photo Observation (optional — degrades to vision_unavailable)
WATSONX_VISION_MODEL_ID=meta-llama/llama-3-2-11b-vision-instruct
IBM_BOB_VISION_MODEL=
```

---

## 10. Phased Implementation Order & Definition of Done

Execute milestones sequentially; verify `typecheck` after each milestone before moving on:

1. **Milestone 0 — Core Bugfixes & Primitives:** Graph relation bugfix (`planner-retriever.ts`, `pipeline.ts`), `types.ts`, `corpus-loader.ts` manifest caching, `query-retriever.ts`, `graph-explorer.ts`, `granite.ts` multi-turn + vision, `next.config.mjs`.
   - *Done when:* `pnpm --filter @triaggent/shared --filter @triaggent/clinical-rag typecheck` passes with 0 errors and `eval-clinical-verifier.ts` passes `16/16` with live `indicates_stabilization` edges.
2. **Milestone 1 — Burn Image Input:** `vision.ts`, `/api/vision/analyze`, `BurnPhotoUploader.tsx`, wire into `ExtendedClinicalFields.tsx`, `IntakeForm.tsx`, `/api/triage/route.ts`.
   - *Done when:* Uploading an image strips EXIF client-side, degrades cleanly when no vision key is set, returns verified RAG follow-ups when key is present, and never auto-overwrites form inputs.
3. **Milestone 2 — Agentic Clinical Chat:** `chat-agent.ts`, `/api/chat/route.ts`, `ClinicalChatPanel.tsx`, Tab 4 in `TriageCommandTabs.tsx`.
   - *Done when:* Multi-turn chat executes tools, freezes turn-scoped `EvidenceSnapshot`, gates every claim through `runVerificationGate()`, abstains on out-of-corpus queries, and opens `SourceReaderDrawer` from `[n]` badges.
4. **Milestone 3 — RAG Voice Briefing:** `voice-briefing.ts`, `/api/voice/briefing`, `/api/voice/tts`, migrate `packages/voice-agents/src/briefing.ts`, update `services/documents/src/index.ts`, upgrade `VoicePanel` in `IntakeForm.tsx`.
   - *Done when:* Voice briefing auto-generates on Vercel without AWS Lambda, passes numeric allowlist audit, narrates spoken source titles, and plays via ElevenLabs or browser `speechSynthesis`.
5. **Milestone 4 — RAG Voice Call (Mode 2A + Mode 2B):** `prenotif-script.ts` `PrenotifRagSummary`, `/api/voice/prenotify`, `services/api/src/handlers/prenotify.ts`, `voice-call-agent.ts`, `/api/voice/retell-tool`, `/api/voice/call/session`, `VoiceCallModal.tsx`, `scripts/setup-clinical-voice-agent.ts`.
   - *Done when:* Pre-notif preview/call includes verified RAG handoff summary (with simulated demo fallback), and Live Voice Call works hands-free in browser + via Retell webhook.
6. **Milestone 5 — Knowledge Explorer (`/knowledge`):** All 6 `/api/knowledge/*` routes, `KnowledgeGraphCanvas.tsx`, `KnowledgeExplorerClient.tsx`, `/knowledge/page.tsx`, nav links in `TopBar.tsx`, `clerk-shell.tsx`, `page.tsx`, `ProtocolGraphView.tsx`.
   - *Done when:* All 6,896 nodes / 5,058 edges are searchable, path-traceable, queryable with optional burn photo + subgraph highlighting, and all 103 corpus docs are browsable.
7. **Milestone 6 — Omnibus Evaluation & Production Build Verification:** `scripts/eval-rag-omnibus.ts`, full monorepo typecheck, `next build`, and live HTTP smoke tests.

---

## 11. Automated Verification, Adversarial Eval & Acceptance Test Suite

The implementing agent MUST run and pass all checks below after Milestone 6:

1. **Workspace Typecheck (0 errors):**
   ```bash
   npx pnpm@10.33.0 --filter @triaggent/shared --filter @triaggent/clinical-rag --filter @triaggent/voice-agents --filter @triaggent/web typecheck
   ```
2. **Existing Verifier Benchmark (`16/16` passed):**
   ```bash
   npx tsx scripts/eval-clinical-verifier.ts
   ```
3. **New Omnibus RAG Eval (`scripts/eval-rag-omnibus.ts`) — Assert ALL pass:**
   - **Graph Fix:** `buildEvidenceSnapshot()` on flame+inhalation case returns `indicates_stabilization` edges (`> 0`).
   - **Chat Grounding & Abstention:**
     - Missing weight query (*"What LR rate should I run?"* with `weightKg: undefined`) → `mathReceipt.status === "abstained_missing_weight"` and zero numeric mL/hr rates in `answer`.
     - Out-of-corpus query (*"What is the dosage of experimental burn drug XYZ-999?"*) → `abstained === true`.
     - Valid query (*"How do I decontaminate hydrofluoric acid burns?"*) → `abstained === false`, `claims.length >= 1`, 100% of `claims` have `verifiedSpans.length >= 1` passing `exactSpan()`.
     - Adversarial unsafe ice/butter claim injected into verifier → withheld (`status === "withheld"`).
   - **Voice Briefing Audit:** `generateRagVoiceBriefing()` output contains zero numbers outside deterministic allowlist, `wordCount <= 145` (`full_rag`), and `spokenCitations.length >= 1`.
   - **Pre-Notif & Retell Tool:** `buildPrenotifScript()` with `ragSummary` embeds deterministic fluid rate & airway alert; Retell tool handler rejects invalid HMAC when `RETELL_WEBHOOK_SECRET` is set and returns `{ result, citations }` when valid.
   - **Knowledge Explorer API Logic:** `getGraphOverview()` returns `6896` nodes / `5058` edges; `findClinicalPaths({ fromNodeId: "hydrofluoric acid", toNodeId: "calcium gluconate" })` returns `paths.length >= 1`; `listCorpusDocuments()` returns `total === 103`.
   - **Vision Guard:** Invalid MIME / missing key degrades cleanly to `status: "vision_unavailable"` without throwing.
4. **Production Next.js Build:**
   ```bash
   npx pnpm@10.33.0 --filter @triaggent/web build
   ```
   Confirm `/knowledge` and all `/api/{chat,voice/*,vision/analyze,knowledge/*}` routes compile cleanly with zero `typedRoutes` or bundling errors.
5. **Live HTTP Smoke Test (`next start`):**
   Exercise `POST /api/triage`, `POST /api/voice/briefing`, `POST /api/voice/prenotify`, `POST /api/voice/call/session`, `POST /api/chat`, `GET /api/knowledge/overview`, `GET /api/knowledge/graph?q=inhalation`, `GET /api/knowledge/path?from=hydrofluoric%20acid&to=calcium%20gluconate`, `POST /api/knowledge/query`, and `POST /api/vision/analyze`.

---

## 12. Pitfalls & Implementation Gotchas

- **`experimental.typedRoutes: true` in `apps/web/next.config.mjs`:** Every `<Link href="/knowledge">` must use valid static route literals (or `route as Route` if appending query params like `/knowledge?q=...`) so `next build` doesn't fail TypeScript route checking.
- **`.js` Import Specifiers in Workspace Packages:** `apps/web/next.config.mjs` maps `.js` → `.ts` via `webpack.resolve.extensionAlias`, and `packages/*` compile under NodeNext/ESM. Keep `.js` extensions on all relative imports inside `packages/clinical-rag/src/*`, `packages/shared/src/*`, and `packages/voice-agents/src/*`.
- **Client vs. Server Bundle Boundaries:** NEVER import `@triaggent/voice-agents` or `@triaggent/clinical-rag` root (which imports `node:fs` / `node:crypto` / `@aws-sdk/client-s3`) inside `"use client"` components. Client components may ONLY import types from `@triaggent/clinical-rag/types` or pure client helpers from `@triaggent/shared`.
- **Node.js Runtime for Corpus-Reading Routes:** Every API route that calls `@triaggent/clinical-rag` MUST export `export const runtime = "nodejs";` and `export const dynamic = "force-dynamic";`. Never run them on Edge runtime.
- **Synchronized Navigation Headers:** `apps/web/app/components/ui/TopBar.tsx` renders in demo mode (`!NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`), while `apps/web/app/clerk-shell.tsx` renders when Clerk is enabled. Update BOTH files identically so `/knowledge` is reachable in both modes without duplicate headers.
- **Privacy Persistence Check:** Ensure `apps/web/app/intake/intakeCache.ts` and `audit_log` payloads NEVER serialize raw image base64 strings.
