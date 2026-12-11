import Link from "next/link";
import type { ReactNode } from "react";
import {
  TopBar,
  Card,
  ButtonLink,
  SectionLabel,
  Badge,
  Stat,
  ArrowRightIcon,
  FlameIcon,
  MapPinIcon,
  PulseIcon,
  ClockIcon,
  ShieldIcon,
  PlaneIcon,
  TruckIcon,
  CheckIcon,
  AlertIcon,
} from "../components/ui";
import { ArchTriggerButton, TourTriggerButton } from "../components/ExperienceButtons";

// Public documentation & methodology hub for BurnRoute.
// Distilled from:
//   - data/aba-criteria/aba_referral_criteria.md
//   - docs/burn-transfer-decision-table.md (B01-B17 & 2-leg staging)
//   - docs/security-posture.md
//   - packages/criteria-packs/burn/src/rules.ts
//   - packages/transport/src/air.ts + index.ts
//   - packages/clinical-rag/src/*

const CLERK_ENABLED = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

export const metadata = {
  title: "Documentation & Methodology — BurnRoute",
  description:
    "How BurnRoute applies ABA B01–B17 referral rules, models ground and air transport, runs IBM Granite 4 + Llama 4 Maverick visual cues, integrates ElevenLabs/Retell voice calling, enforces fail-closed RAG citations, and protects clinical safety.",
};

const ANCHOR_LINKS = [
  { id: "#criteria", label: "01 · ABA B01–B17" },
  { id: "#scoring", label: "02 · Scoring" },
  { id: "#transport", label: "03 · Ground & Air" },
  { id: "#pipeline", label: "04 · Pipeline" },
  { id: "#clinical-rag", label: "05 · Cited RAG" },
  { id: "#security", label: "06 · Security & §3060" },
  { id: "#tech-stack", label: "07 · Tech Stack" },
];

export default function MethodologyPage() {
  return (
    <main className="min-h-screen bg-canvas pb-20 md:pb-0">
      {!CLERK_ENABLED && <TopBar />}

      {/* Hero */}
      <section className="mx-auto max-w-5xl px-4 pt-8 sm:pt-12 md:px-8 md:pt-16">
        <div className="flex flex-wrap items-center gap-2">
          <SectionLabel tone="accent">BurnRoute Documentation</SectionLabel>
          <Badge tone="go" size="sm" icon={<CheckIcon className="h-3 w-3" />}>ABA B01–B17</Badge>
          <Badge tone="info" size="sm">100% Source-Cited RAG</Badge>
          <Badge tone="neutral" size="sm">FDA §3060 CDS</Badge>
        </div>
        <h1 className="mt-4 font-display text-[32px] font-semibold leading-[1.06] tracking-tight text-ink-900 sm:text-[42px] md:text-[52px]">
          Grounded in{" "}
          <span className="text-emergency-600">ABA referral criteria.</span>
          <br />
          Fail-closed by architecture.
        </h1>
        <p className="mt-4 max-w-3xl text-[15px] leading-relaxed text-ink-600 sm:text-[17px]">
          BurnRoute pairs deterministic American Burn Association transfer rules (B01–B17) with
          nationwide road routing (Amazon Location Routes v2, OSRM, and a labeled Haversine 1.28× fallback),
          dual-tier HEMS &amp; fixed-wing air modeling, IBM Granite (<code className="rounded bg-ink-50 px-1 py-0.5 font-mono text-[13px] dark:bg-[#171e28] dark:text-[#cbd5e1]">ibm/granite-4-h-small</code>)
          and Llama 4 Maverick non-diagnostic visual cues, a Verified Clinical RAG copilot + Knowledge Explorer,
          and ElevenLabs/Retell AI hospital calling &amp; voice mode.
        </p>

        {/* Action row — includes interactive Technical Architecture modal button */}
        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          <ArchTriggerButton
            label="View Technical Architecture"
            variant="primary"
            size="md"
            className="w-full sm:w-auto"
          />
          <ButtonLink
            href="/intake"
            variant="emergency"
            size="md"
            trailingIcon={<ArrowRightIcon className="h-4 w-4" />}
            className="w-full sm:w-auto"
          >
            Open Emergency Triage
          </ButtonLink>
          <ButtonLink
            href="/knowledge"
            variant="secondary"
            size="md"
            className="w-full sm:w-auto"
          >
            Knowledge Explorer
          </ButtonLink>
          <ButtonLink
            href="/calls"
            variant="secondary"
            size="md"
            className="w-full sm:w-auto"
          >
            Call Simulator
          </ButtonLink>
          <TourTriggerButton
            label="Replay Guided Tour"
            variant="secondary"
            size="md"
            className="w-full sm:w-auto"
          />
        </div>

        {/* Sticky/scrollable section jump strip */}
        <nav
          aria-label="Documentation sections"
          className="no-scrollbar mt-7 flex gap-2 overflow-x-auto pb-2"
        >
          {ANCHOR_LINKS.map((item) => (
            <a
              key={item.id}
              href={item.id}
              className="shrink-0 rounded-full border border-ink-200 bg-white px-3.5 py-1.5 text-[12px] font-semibold text-ink-700 shadow-sm transition hover:border-emergency-300 hover:text-ink-900 dark:border-[#26303d] dark:bg-[#131820] dark:text-[#cbd5e1] dark:hover:border-emergency-500/60 dark:hover:text-[#eef2f6]"
            >
              {item.label}
            </a>
          ))}
        </nav>
      </section>

      {/* 1. ABA criteria B01-B17 */}
      <section id="criteria" className="mx-auto mt-12 max-w-5xl scroll-mt-20 px-4 md:px-8">
        <div className="flex items-end justify-between gap-4">
          <div>
            <SectionLabel>01 — Criteria &amp; Routing Policy</SectionLabel>
            <h2 className="mt-2 font-display text-[24px] font-semibold tracking-tight text-ink-900 sm:text-[32px]">
              ABA referral criteria (B01–B17) &amp; 2-leg trauma staging
            </h2>
          </div>
          <FlameIcon className="hidden h-10 w-10 shrink-0 text-emergency-600 md:block" />
        </div>
        <p className="mt-3 max-w-3xl text-[14px] leading-relaxed text-ink-600 sm:text-[15px]">
          BurnRoute evaluates deterministic rules <code className="rounded bg-ink-50 px-1 py-0.5 font-mono text-[12px] dark:bg-[#171e28] dark:text-[#cbd5e1]">B01–B17</code>{" "}
          to separate immediate burn-center transfers (<code className="font-mono text-[12px]">transfer_now</code>) from
          sub-threshold courtesy consultations (<code className="font-mono text-[12px]">consult_only</code>). When concomitant
          major trauma poses the greater immediate life threat (<code className="font-mono text-[12px]">B15</code>),
          BurnRoute outputs a <strong>2-leg staged transfer</strong>: Leg 1 stabilization at a Level 1 Trauma Center,
          followed by Leg 2 transfer to a verified Burn Center.
        </p>

        <Card variant="elevated" padding="lg" className="mt-6">
          <ul className="grid gap-4 md:grid-cols-2">
            <CriteriaItem
              title="Partial-thickness > 10% TBSA (B01–B03)"
              body="Any patient with partial-thickness burns greater than 10% total body surface area meets ABA referral criteria."
            />
            <CriteriaItem
              title="Face, hands, feet, genitalia, perineum, major joints (B05)"
              body="Burns involving critical functional or cosmetic anatomic sites are referred regardless of TBSA."
            />
            <CriteriaItem
              title="Full-thickness (3rd degree) (B04)"
              body="Any full-thickness burn in any age group triggers burn-center transfer."
            />
            <CriteriaItem
              title="Electrical / high-voltage / lightning (B09–B10)"
              body="High-voltage (>=1000V) and lightning injuries mandate immediate transfer; asymptomatic low-voltage (<1000V) routes to consult-only review."
            />
            <CriteriaItem
              title="Chemical burns & decontamination (B11)"
              body="Chemical burns (such as hydrofluoric acid or dry alkali) trigger transfer and CHEMM decontamination RAG guidance."
            />
            <CriteriaItem
              title="Airway & inhalation injury (B06–B07)"
              body="Severe airway compromise (stridor, hoarseness, carbonaceous sputum) triggers immediate transfer paired with Level 1 critical-care capability."
            />
            <CriteriaItem
              title="Burn + concomitant trauma (B15)"
              body="If burn dominates, route direct to burn center; if trauma dominates (e.g. hemorrhagic shock, unstable fracture), stage Level 1 Trauma first."
            />
            <CriteriaItem
              title="Pediatric, pain & social/rehab needs (B08, B12–B14)"
              body="Pediatric patients lacking pediatric burn capability, poorly controlled pain, or special rehab/comorbidity risks escalate priority."
            />
          </ul>
        </Card>
      </section>

      {/* 2. Scoring weights */}
      <section id="scoring" className="mx-auto mt-16 max-w-5xl scroll-mt-20 px-4 md:px-8">
        <SectionLabel>02 — Scoring</SectionLabel>
        <h2 className="mt-2 font-display text-[24px] font-semibold tracking-tight text-ink-900 sm:text-[32px]">
          How each input is weighted
        </h2>
        <p className="mt-3 max-w-3xl text-[14px] leading-relaxed text-ink-600 sm:text-[15px]">
          Scored intake fields map to explicit rule weights. Weights sum to produce the capability
          score that drives initial ranking; transport time breaks ties. No black-box ML model
          decides hospital rank — every weight is inspectable in{" "}
          <code className="rounded bg-ink-50 px-1 py-0.5 font-mono text-[12px] text-ink-700 dark:bg-[#171e28] dark:text-[#cbd5e1]">
            packages/criteria-packs/burn/src/rules.ts
          </code>.
        </p>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <Card padding="md">
            <SectionLabel tone="accent">TBSA, depth &amp; anatomic flags</SectionLabel>
            <ul className="mt-3 space-y-3">
              <WeightRow label="TBSA > 40%" weight={10} tone="emergency" detail="Critical burn ICU resuscitation weight" />
              <WeightRow label="TBSA 20–40%" weight={8} tone="emergency" detail="High-priority weight for burn-center ranking" />
              <WeightRow label="TBSA 10–20%" weight={6} tone="warn" detail="Meets ABA ≥10% partial-thickness threshold" />
              <WeightRow label="TBSA < 10%" weight={3} tone="neutral" detail="Sub-threshold alone; other criteria may still apply" />
              <WeightRow label="Full-thickness (3rd degree) burn" weight={9} tone="emergency" detail="ABA referral trigger at any TBSA (B04)" />
              <WeightRow label="High-risk anatomic region" weight={8} tone="warn" detail="Face, hands, feet, genitalia, perineum, major joints, or circumferential (B05)" />
            </ul>
          </Card>

          <Card padding="md">
            <SectionLabel tone="accent">Mechanism, clinical &amp; trauma flags</SectionLabel>
            <ul className="mt-3 space-y-3">
              <WeightRow label="Trauma-dominant concomitant trauma" weight={10} tone="emergency" detail="Prioritizes Level 1 Trauma first, then Burn Center (2-leg B15 staging)" />
              <WeightRow label="Chemical burn" weight={8} tone="warn" detail="ABA referral criterion regardless of TBSA; decontamination required" />
              <WeightRow label="High-voltage electrical (≥1000V) / lightning" weight={8} tone="warn" detail="ABA referral criterion; cardiac and deep-tissue monitoring" />
              <WeightRow label="Inhalation mechanism" weight={7} tone="info" detail="Pairs burn center with Level 1 trauma airway capability" />
              <WeightRow label="Pediatric (< 18y)" weight={7} tone="info" detail="Pediatric-verified burn center preferred when available (B13)" />
              <WeightRow label="Suspected inhalation injury" weight={6} tone="info" detail="Bronchoscopy and critical-care capability preferred (B06)" />
              <WeightRow label="Low-voltage electrical (<1000V)" weight={4} tone="neutral" detail="Burn consultation / follow-up unless high-risk features exist" />
              <WeightRow label="Comorbidities / poorly controlled pain" weight={4} tone="neutral" detail="Each active flag adds +4 toward burn-center consultation" />
            </ul>
          </Card>
        </div>

        <Card padding="md" className="mt-4">
          <div className="flex items-start gap-3">
            <AlertIcon className="mt-0.5 h-5 w-5 shrink-0 text-warn-600" />
            <p className="text-[14px] leading-relaxed text-ink-600">
              The composite rank is{" "}
              <span className="font-semibold text-ink-900">capability_score × 100 − transport_minutes</span>.
              Capability match dominates, while faster ground or air routes win whenever clinical capability is equal.
              Per-hospital score breakdowns are inspectable inline via the ranked card popover, and multi-patient cohorts are allocated across facilities by acuity.
            </p>
          </div>
        </Card>
      </section>

      {/* 3. Distance / travel time */}
      <section id="transport" className="mx-auto mt-16 max-w-5xl scroll-mt-20 px-4 md:px-8">
        <SectionLabel>03 — Transport time</SectionLabel>
        <h2 className="mt-2 font-display text-[24px] font-semibold tracking-tight text-ink-900 sm:text-[32px]">
          How ground and air travel times are modeled
        </h2>
        <p className="mt-3 max-w-3xl text-[14px] leading-relaxed text-ink-600 sm:text-[15px]">
          Every candidate center receives two transport estimates — ground and modeled air — computed
          in parallel, then gated by coverage and live weather.
        </p>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <Card variant="elevated" padding="lg">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-nav-50 text-nav-700">
                <TruckIcon className="h-5 w-5" />
              </div>
              <div>
                <SectionLabel>Ground</SectionLabel>
                <h3 className="font-display text-[18px] font-semibold text-ink-900">
                  Amazon Location + OSRM + Haversine 1.28×
                </h3>
              </div>
            </div>
            <p className="mt-4 text-[14px] leading-relaxed text-ink-500">
              Driving time and mileage come from Amazon Location Service Routes v2 across all 50 US
              states (with OSRM fallback). If live road routers are unreachable, BurnRoute falls back
              cleanly to a 1.28× Haversine road-factor estimate and labels the fallback tier directly
              on the recommendation card.
            </p>
            <ul className="mt-4 space-y-2 text-[13px] text-ink-600">
              <BulletRow>All 50 US states via Amazon Location Routes v2</BulletRow>
              <BulletRow>OSRM secondary road-network fallback</BulletRow>
              <BulletRow>Explicitly flags <code className="font-mono text-[11px]">routingSource</code> (including <code className="font-mono text-[11px]">Fallback · Haversine</code>)</BulletRow>
            </ul>
          </Card>

          <Card variant="elevated" padding="lg">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emergency-50 text-emergency-700">
                <PlaneIcon className="h-5 w-5" />
              </div>
              <div>
                <SectionLabel>Air</SectionLabel>
                <h3 className="font-display text-[18px] font-semibold text-ink-900">
                  Dual-tier HEMS + Fixed-wing model
                </h3>
              </div>
            </div>
            <p className="mt-4 text-[14px] leading-relaxed text-ink-500">
              Air time is modeled across all 50 states, never dispatched. Short-to-medium legs use
              rotor-wing HEMS (135 KTAS, max 175 nm leg / 280 nm mission); long-range transfers
              (&ge; 120 nm) evaluate fixed-wing turboprop air ambulance (250 KTAS) between ~190 US
              airports plus ground EMS links:
            </p>
            <div className="mt-3 overflow-x-auto rounded-lg border border-ink-100 bg-ink-50/60 p-3 font-mono text-[12px] leading-relaxed text-ink-700 dark:border-[#26303d] dark:bg-[#171e28] dark:text-[#cbd5e1]">
              HEMS: (nm / 135) × 60 + 15 act + max(8, fly_in) + 6 land + 8 handoff
              <br />
              Fixed-wing: 25 IFR/FBO + ground_orig + (nm / 250) × 60 + 10 FBO + ground_dest + 10 handoff
            </div>
            <ul className="mt-4 space-y-2 text-[13px] text-ink-600">
              <BulletRow>90+ HEMS bases (VFR METAR gate) &amp; ~190 airports (IFR METAR gate)</BulletRow>
              <BulletRow>Enforces realistic rotor-wing fuel range (&le; 175 nm leg / 280 nm mission)</BulletRow>
              <BulletRow>Never implies aircraft, FBO, or crew availability</BulletRow>
            </ul>
          </Card>
        </div>

        <Card padding="lg" className="mt-4">
          <SectionLabel tone="accent">Mode selection thresholds</SectionLabel>
          <div className="mt-3 grid gap-6 sm:grid-cols-3">
            <Stat value="20" unit="min" label="Air preference threshold" tone="emergency" />
            <Stat value="135 / 250" unit="kts" label="HEMS / Fixed-wing cruise" tone="info" />
            <Stat value="175" unit="nm" label="Max rotor-wing leg" tone="neutral" />
          </div>
          <p className="mt-4 text-[14px] leading-relaxed text-ink-600">
            Air is recommended only when it saves at least <span className="font-semibold text-ink-900">20 minutes</span>{" "}
            over ground and passes both coverage (HEMS base or fixed-wing airport pair) and live
            NOAA METAR weather gates.
          </p>
        </Card>
      </section>

      {/* 4. End-to-End Decision Pipeline */}
      <section id="pipeline" data-tour="pipeline" className="mx-auto mt-16 max-w-5xl scroll-mt-20 px-4 md:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <SectionLabel>04 — Workflow &amp; Architecture</SectionLabel>
            <h2 className="mt-2 font-display text-[24px] font-semibold tracking-tight text-ink-900 sm:text-[32px]">
              End-to-end decision pipeline
            </h2>
          </div>
          <ArchTriggerButton label="Open interactive diagram" variant="secondary" size="sm" />
        </div>
        <p className="mt-3 max-w-3xl text-[14px] leading-relaxed text-ink-600 sm:text-[15px]">
          Every case runs through the same deterministic + verified RAG pipeline, persisting inputs,
          rule triggers, and clinician sign-offs for post-incident audit.
        </p>

        <Card variant="elevated" padding="lg" className="mt-6">
          <ol className="space-y-6">
            <WorkflowRow
              n={1}
              icon={<FlameIcon className="h-5 w-5" />}
              title="Zero-PHI intake & optional burn photo cues → ABA B01–B17"
              body="Age, TBSA%, weight (optional), mechanism, depth, anatomic sites, airway signs, trauma dominance, and multi-patient cohorts are validated. Optional wound photos pass through non-diagnostic Llama 4 Maverick visual cue extraction (/api/vision/analyze) without storing images."
            />
            <WorkflowRow
              n={2}
              icon={<ShieldIcon className="h-5 w-5" />}
              title="Expanding-radius nationwide hospital search"
              body="Supabase PostgreSQL 17 + PostGIS sweeps 100 → 200 → 400 → 800 mi across nationwide facilities until capability-matched candidates are found, backed by an 11-hospital Minnesota offline fallback registry."
            />
            <WorkflowRow
              n={3}
              icon={<MapPinIcon className="h-5 w-5" />}
              title="Parallel ground (AWS Location / OSRM / Haversine) + dual-tier air routing"
              body="Up to 5 candidates receive road ETAs (Amazon Location Routes v2 in us-east-2 → OSRM → labeled 1.28× Haversine) and NOAA METAR-gated HEMS & fixed-wing air ETAs simultaneously, rendered on Leaflet + CARTO Basemaps."
            />
            <WorkflowRow
              n={4}
              icon={<PulseIcon className="h-5 w-5" />}
              title="Live bed capacity, Retell calling & ElevenLabs briefings"
              body="Cached bed signals flag 'call to confirm' when stale or insufficient for cohorts. Trigger Retell AI v2/v3 outbound capacity checkups & pre-notification calls, Granite-backed multi-tier Hospital Call Simulation (/calls), or ElevenLabs voice briefings."
            />
            <WorkflowRow
              n={5}
              icon={<ClockIcon className="h-5 w-5" />}
              title="Verified Copilot, Cited Chat, .docx Paperwork & Sign-Off"
              body="Hybrid RAG + GV100 Graph + AST fluid math synthesize source-cited guidance and multi-turn conversational chat (/api/chat) through the Flightline 2-Stage Gate, paired with a zero-dependency OOXML .docx transfer packet builder (8 templates) and mandatory clinician sign-off to audit_log."
            />
          </ol>
        </Card>
      </section>

      {/* 5. Verified Clinical RAG & Mandatory Source Citations */}
      <section id="clinical-rag" className="mx-auto mt-16 max-w-5xl scroll-mt-20 px-4 md:px-8">
        <SectionLabel tone="accent">05 — Verified Clinical RAG &amp; Copilot Citations</SectionLabel>
        <h2 className="mt-2 font-display text-[24px] font-semibold tracking-tight text-ink-900 sm:text-[32px]">
          IBM Docling, Qwen3-8B, 3× GV100 Graph &amp; Flightline Gate
        </h2>
        <p className="mt-3 max-w-3xl text-[14px] leading-relaxed text-ink-600 sm:text-[15px]">
          Every single recommendation, red-flag prompt, Do-Not-Do caution, and fluid formula in the
          BurnRoute Copilot must include a verbatim <code className="font-mono text-[12px]">[n]</code>{" "}
          source citation passing exact character-offset verification — or it fails closed and is withheld.
        </p>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <Card padding="md">
            <SectionLabel>Corpus &amp; Dual Retrieval</SectionLabel>
            <h3 className="mt-2 font-display text-[17px] font-semibold text-ink-900">
              103 Authoritative Documents (Docling + JATS + HTML)
            </h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-600">
              4,616 child passages and 2,095 parent section blocks (479,032 words, SHA-256 audited;
              23 IBM Docling PDFs, 31 lxml JATS XML, 47 BeautifulSoup HTML, 2 Markdown) spanning ABA
              Referral Guidelines, U.S. DoD JTS Burn/Inhalation/Airway/PFC CPGs, MDH Burn Surge
              Orders, HHS CHEMM chemical decon protocols, CMS EMTALA Appendix V, and Minnesota
              Statutes §144.604/144.606 — indexed with BM25 RRF + FP16{" "}
              <span className="font-mono">Qwen3-Embedding-8B</span> semantic neighbors.
            </p>
          </Card>

          <Card padding="md">
            <SectionLabel>GV100 Graph &amp; AST Math Safety</SectionLabel>
            <h3 className="mt-2 font-display text-[17px] font-semibold text-ink-900">
              6,896 Nodes · 5,058 Verbatim-Verified Edges
            </h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-600">
              Extracted across 3× NVIDIA Quadro GV100 32GB GPUs with exact-span auditing (211
              ungrounded triples rejected). Fluid resuscitation rates are calculated strictly by
              replayable AST arithmetic (<code className="font-mono text-[11px]">arithmetic.ts</code>)
              and abstain cleanly whenever patient weight is missing (never assuming 70 kg).
            </p>
          </Card>

          <Card padding="md">
            <SectionLabel>IBM Granite 4 &amp; Retrieval Benchmarks</SectionLabel>
            <h3 className="mt-2 font-display text-[17px] font-semibold text-ink-900">
              Granite Synthesis, Case-Aware Chat &amp; Knowledge Explorer
            </h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-600">
              Powered by <code className="font-mono text-[11px]">ibm/granite-4-h-small</code> (IBM
              watsonx.ai) and IBM Bob Inference with deterministic exact-span extractive fallback.
              Drives structured triage, multi-turn conversational cited chat (<code className="font-mono text-[11px]">/api/chat</code>),
              and the <Link href="/knowledge" className="font-semibold text-nav-700 underline-offset-2 hover:underline dark:text-nav-500">Knowledge Explorer</Link>.
              Verified at <strong>99/100</strong> on the live agentic retrieval suite (10/10
              out-of-corpus abstentions, 0 unsafe admissions) and <strong>16/16</strong> on the
              adversarial verifier suite (11/11 hallucinations blocked).
            </p>
          </Card>

          <Card padding="md">
            <SectionLabel>Multimodal Vision (Non-Diagnostic)</SectionLabel>
            <h3 className="mt-2 font-display text-[17px] font-semibold text-ink-900">
              Llama 4 Maverick Surface Cue Assistant
            </h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-600">
              Optional burn photo analysis (<code className="font-mono text-[11px]">/api/vision/analyze</code>)
              uses <code className="font-mono text-[11px]">meta-llama/llama-4-maverick-17b-128e-instruct-fp8</code>{" "}
              on watsonx.ai (falling back cleanly to <code className="font-mono text-[11px]">mistral-small-3-1</code>,
              IBM Bob Vision, or <code className="font-mono text-[11px]">vision_unavailable</code>).
              Extracts strictly non-diagnostic surface visual cues in memory (never estimating %TBSA
              or storing images) and feeds exact-span verified RAG follow-ups (23-image eval: 17/17
              sensitivity, 6/6 region recall, 0 safety violations).
            </p>
          </Card>
        </div>
      </section>

      {/* 6. Security & FDA §3060 Posture */}
      <section id="security" className="mx-auto mt-16 max-w-5xl scroll-mt-20 px-4 md:px-8">
        <SectionLabel>06 — Security, Privacy &amp; Governance</SectionLabel>
        <h2 className="mt-2 font-display text-[24px] font-semibold tracking-tight text-ink-900 sm:text-[32px]">
          Zero-PHI intake &amp; FDA §3060 non-device CDS posture
        </h2>

        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <Card padding="md">
            <SectionLabel tone="accent">Confidentiality</SectionLabel>
            <h3 className="mt-2 font-display text-[16px] font-semibold text-ink-900">
              Minimal Data Footprint
            </h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-600">
              Zero names, DOBs, phone numbers, MRNs, or SSNs are collected at intake. Burn photos and
              voice audio are processed strictly in memory and never logged or stored; provider keys
              (IBM watsonx.ai/Bob, Supabase service role, AWS, Retell, ElevenLabs) stay strictly on the server.
            </p>
          </Card>
          <Card padding="md">
            <SectionLabel tone="accent">Integrity</SectionLabel>
            <h3 className="mt-2 font-display text-[16px] font-semibold text-ink-900">
              Fail-Closed &amp; Webhook Auth
            </h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-600">
              Deterministic safety guards and isolated Granite quote entailment reject unverified
              dosing, autonomous diagnoses, or unsupported advice before rendering. Retell webhooks enforce
              HMAC-SHA256 (<code className="font-mono text-[11px]">x-retell-signature</code>) alongside optional Cloudflare WAF rules.
            </p>
          </Card>
          <Card padding="md">
            <SectionLabel tone="accent">Accountability</SectionLabel>
            <h3 className="mt-2 font-display text-[16px] font-semibold text-ink-900">
              Clinician Sign-Off Audit
            </h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-600">
              Every recommendation preserves its Evidence Snapshot ID, Corpus SHA-256, Retell call
              transcript/outcome, and clinician verification sign-off in{" "}
              <code className="font-mono text-[11px]">audit_log</code> with Postgres RLS and optional Clerk auth.
            </p>
          </Card>
        </div>

        <Card padding="lg" className="mt-6 border-warn-100 bg-warn-50/40 dark:border-warn-700/50 dark:bg-warn-800/15">
          <div className="flex items-start gap-3">
            <AlertIcon className="mt-0.5 h-5 w-5 shrink-0 text-warn-700" />
            <div>
              <h3 className="font-display text-[16px] font-semibold text-ink-900">
                Decision support, not a clinical substitute
              </h3>
              <p className="mt-2 text-[14px] leading-relaxed text-ink-600">
                BurnRoute ranks and cites; the coordinating clinician decides. Transport times are
                modeled estimates, and cached bed signals must be verbally confirmed prior to
                transfer. This is a prototype build and is not a cleared medical device.
              </p>
            </div>
          </div>
        </Card>
      </section>

      {/* 7. Latest Tech Stack */}
      <section id="tech-stack" className="mx-auto mt-16 max-w-5xl scroll-mt-20 px-4 md:px-8">
        <SectionLabel tone="accent">07 — Platform &amp; Infrastructure</SectionLabel>
        <h2 className="mt-2 font-display text-[24px] font-semibold tracking-tight text-ink-900 sm:text-[32px]">
          Latest production tech stack
        </h2>
        <p className="mt-3 max-w-3xl text-[14px] leading-relaxed text-ink-600 sm:text-[15px]">
          End-to-end TypeScript monorepo combining Vercel edge/serverless delivery, IBM AI models,
          nationwide geospatial routing, real-time voice telephony, and Postgres + PostGIS persistence.
        </p>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <Card variant="elevated" padding="md">
            <SectionLabel>Frontend, UI &amp; Mapping</SectionLabel>
            <h3 className="mt-2 font-display text-[17px] font-semibold text-ink-900">
              Next.js 14 · React 18 · Leaflet + CARTO
            </h3>
            <ul className="mt-3 space-y-2 text-[13px] text-ink-600">
              <BulletRow>
                <strong>App &amp; Monorepo:</strong> Next.js 14 App Router, React 18, TypeScript 5.6, Tailwind CSS 3.4, Zod, Turborepo + pnpm 10 deployed on Vercel.
              </BulletRow>
              <BulletRow>
                <strong>Interactive Mapping:</strong> Leaflet 1.9 &amp; React-Leaflet 4 with CARTO Basemaps (<code className="font-mono text-[11px]">voyager</code> light / <code className="font-mono text-[11px]">dark_all</code> dark) and OpenStreetMap fallback.
              </BulletRow>
              <BulletRow>
                <strong>Workspaces &amp; Auth:</strong> Light/dark theme support, Emergency Triage (<code className="font-mono text-[11px]">/intake</code>), Knowledge Explorer (<code className="font-mono text-[11px]">/knowledge</code>), Call Simulator (<code className="font-mono text-[11px]">/calls</code>), Nationwide + MN BEI Ops (<code className="font-mono text-[11px]">/admin</code>), and optional Clerk auth.
              </BulletRow>
            </ul>
          </Card>

          <Card variant="elevated" padding="md">
            <SectionLabel>AI Models, Corpus &amp; Verified RAG</SectionLabel>
            <h3 className="mt-2 font-display text-[17px] font-semibold text-ink-900">
              IBM Granite 4 · Llama 4 Maverick · GV100 Graph
            </h3>
            <ul className="mt-3 space-y-2 text-[13px] text-ink-600">
              <BulletRow>
                <strong>Clinical LLMs:</strong> IBM Granite (<code className="font-mono text-[11px]">ibm/granite-4-h-small</code> on IBM watsonx.ai &amp; IBM Bob Inference) with deterministic exact-span extractive fallback.
              </BulletRow>
              <BulletRow>
                <strong>Multimodal Vision:</strong> <code className="font-mono text-[11px]">meta-llama/llama-4-maverick-17b-128e-instruct-fp8</code> (fallback to <code className="font-mono text-[11px]">mistral-small-3-1</code>) for non-diagnostic burn surface cues.
              </BulletRow>
              <BulletRow>
                <strong>Corpus &amp; Safety Gate:</strong> IBM Docling + lxml JATS + BeautifulSoup HTML ingestion, FP16 <code className="font-mono text-[11px]">Qwen3-Embedding-8B</code>, 3× NVIDIA Quadro GV100 (32GB) graph, AST math (<code className="font-mono text-[11px]">arithmetic.ts</code>), and Flightline 2-Stage Verification Gate.
              </BulletRow>
            </ul>
          </Card>

          <Card variant="elevated" padding="md">
            <SectionLabel>Voice, Telephony &amp; Simulation</SectionLabel>
            <h3 className="mt-2 font-display text-[17px] font-semibold text-ink-900">
              ElevenLabs · Retell AI v2/v3 · Call Simulator
            </h3>
            <ul className="mt-3 space-y-2 text-[13px] text-ink-600">
              <BulletRow>
                <strong>Speech I/O:</strong> ElevenLabs streaming chat TTS (<code className="font-mono text-[11px]">eleven_flash_v2_5</code>), briefing narration (<code className="font-mono text-[11px]">eleven_turbo_v2_5</code>), and Scribe STT (<code className="font-mono text-[11px]">scribe_v1</code>) with browser Web Speech API fallback.
              </BulletRow>
              <BulletRow>
                <strong>Live Telephony:</strong> Retell AI <code className="font-mono text-[11px]">v2</code> outbound PSTN capacity &amp; pre-notification calls, <code className="font-mono text-[11px]">v3</code> live clinical RAG web-calls, HMAC-SHA256 webhooks, and real-time call status polling.
              </BulletRow>
              <BulletRow>
                <strong>Hospital Simulation &amp; Capacity:</strong> Granite-backed multi-tier hospital roleplay simulator (<code className="font-mono text-[11px]">/calls</code>) + optional TinyFish capacity worker.
              </BulletRow>
            </ul>
          </Card>

          <Card variant="elevated" padding="md">
            <SectionLabel>Routing, Data &amp; Transfer Paperwork</SectionLabel>
            <h3 className="mt-2 font-display text-[17px] font-semibold text-ink-900">
              AWS Location v2 · PostGIS · OOXML .docx
            </h3>
            <ul className="mt-3 space-y-2 text-[13px] text-ink-600">
              <BulletRow>
                <strong>Dual-Mode Transport:</strong> Amazon Location Service Routes v2 (all 50 US states, <code className="font-mono text-[11px]">us-east-2</code>) → OSRM → labeled 1.28× Haversine fallback; NOAA METAR (VFR/IFR) + dual-tier HEMS &amp; fixed-wing air model.
              </BulletRow>
              <BulletRow>
                <strong>Persistence &amp; Registry:</strong> Supabase PostgreSQL 17 + PostGIS (RLS, nationwide facility RPC, MN BEI Ops map, 11-hospital MN offline fallback) + optional AWS CDK/Lambda parity.
              </BulletRow>
              <BulletRow>
                <strong>Transfer Paperwork:</strong> Zero-dependency Node <code className="font-mono text-[11px]">zlib</code> OOXML <code className="font-mono text-[11px]">.docx</code> generator supporting 8 hospital &amp; regulatory templates (MHA, Regions, Hennepin, Mayo, Essentia, EMTALA, ABA/JTS, CDC) + Outlook handoff.
              </BulletRow>
            </ul>
          </Card>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto mt-14 max-w-5xl px-4 pb-16 md:px-8">
        <Card variant="callout" padding="lg" className="md:flex md:items-center md:justify-between md:gap-8">
          <div>
            <SectionLabel tone="accent">See it applied to a case</SectionLabel>
            <h2 className="mt-2 font-display text-[24px] font-semibold tracking-tight text-ink-900 md:text-[28px]">
              Try BurnRoute on a sample intake.
            </h2>
            <p className="mt-2 max-w-xl text-[14px] leading-relaxed text-ink-500">
              Launch a pre-loaded Minnesota clinical scenario to inspect live ranking, cited
              stabilization cards, AST math receipts, and the Protocol Graph.
            </p>
          </div>
          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center md:mt-0">
            <ButtonLink
              href="/intake"
              variant="emergency"
              size="lg"
              trailingIcon={<ArrowRightIcon className="h-5 w-5" />}
            >
              Start triage
            </ButtonLink>
            <ArchTriggerButton label="Technical Architecture" variant="secondary" size="lg" />
          </div>
        </Card>
      </section>

      <footer className="border-t border-ink-100 bg-white dark:border-[#26303d] dark:bg-[#0d1117]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-[12px] text-ink-400 md:px-8">
          <span>&copy; {new Date().getFullYear()} BurnRoute · Coordination Decision Support</span>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/" className="font-semibold text-ink-600 hover:text-ink-900 dark:text-[#cbd5e1] dark:hover:text-[#eef2f6]">Home</Link>
            <Link href="/intake" className="font-semibold text-ink-600 hover:text-ink-900 dark:text-[#cbd5e1] dark:hover:text-[#eef2f6]">Emergency Triage</Link>
            <Link href="/knowledge" className="font-semibold text-ink-600 hover:text-ink-900 dark:text-[#cbd5e1] dark:hover:text-[#eef2f6]">Knowledge Explorer</Link>
            <Link href="/calls" className="font-semibold text-ink-600 hover:text-ink-900 dark:text-[#cbd5e1] dark:hover:text-[#eef2f6]">Call Simulator</Link>
            <Link href="/admin" className="font-semibold text-ink-600 hover:text-ink-900 dark:text-[#cbd5e1] dark:hover:text-[#eef2f6]">Regional Ops</Link>
            <span>Demo build · not for clinical use</span>
          </div>
        </div>
      </footer>
    </main>
  );
}

function CriteriaItem({ title, body }: { title: string; body: string }) {
  return (
    <li className="flex gap-3">
      <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emergency-50 text-emergency-700">
        <CheckIcon className="h-3 w-3" />
      </span>
      <div>
        <h4 className="font-display text-[14px] font-semibold text-ink-900">{title}</h4>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-500">{body}</p>
      </div>
    </li>
  );
}

function WeightRow({
  label,
  weight,
  tone,
  detail,
}: {
  label: string;
  weight: number;
  tone: "emergency" | "warn" | "info" | "neutral";
  detail: string;
}) {
  return (
    <li className="flex items-start justify-between gap-3 border-b border-ink-100 pb-3 last:border-0 last:pb-0">
      <div className="flex-1">
        <div className="font-display text-[14px] font-semibold text-ink-900">{label}</div>
        <div className="mt-0.5 text-[12px] leading-relaxed text-ink-500">{detail}</div>
      </div>
      <Badge tone={tone} size="sm" className="shrink-0">
        +{weight}
      </Badge>
    </li>
  );
}

function BulletRow({ children }: { children: ReactNode }) {
  return (
    <li className="flex gap-2">
      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ink-400" />
      <span className="leading-relaxed">{children}</span>
    </li>
  );
}

function WorkflowRow({
  n,
  icon,
  title,
  body,
}: {
  n: number;
  icon: ReactNode;
  title: string;
  body: string;
}) {
  return (
    <li className="flex gap-4">
      <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink-900 text-white">
        <span className="font-display text-[15px] font-semibold tabular-nums">{n}</span>
        <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-emergency-600 text-white ring-2 ring-white">
          <span className="scale-75">{icon}</span>
        </span>
      </div>
      <div className="flex-1 pt-1">
        <h3 className="font-display text-[16px] font-semibold text-ink-900">{title}</h3>
        <p className="mt-1 text-[14px] leading-relaxed text-ink-500">{body}</p>
      </div>
    </li>
  );
}
