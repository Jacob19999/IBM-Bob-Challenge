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
    "How BurnRoute applies ABA B01–B17 referral rules, models ground and air transport, enforces fail-closed RAG citations, and protects clinical safety.",
};

const ANCHOR_LINKS = [
  { id: "#criteria", label: "01 · ABA B01–B17" },
  { id: "#scoring", label: "02 · Scoring" },
  { id: "#transport", label: "03 · Ground & Air" },
  { id: "#pipeline", label: "04 · Pipeline" },
  { id: "#clinical-rag", label: "05 · Cited RAG" },
  { id: "#security", label: "06 · Security & §3060" },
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
          weather-gated HEMS air modeling, and an offline-indexed Verified Clinical RAG copilot backed by
          exact character-offset citations.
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
              className="shrink-0 rounded-full border border-ink-200 bg-white px-3.5 py-1.5 text-[12px] font-semibold text-ink-700 shadow-sm transition hover:border-emergency-300 hover:text-ink-900"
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
          BurnRoute evaluates deterministic rules <code className="rounded bg-ink-50 px-1 py-0.5 font-mono text-[12px]">B01–B17</code>{" "}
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
          <code className="rounded bg-ink-50 px-1 py-0.5 font-mono text-[12px] text-ink-700">
            packages/criteria-packs/burn/src/rules.ts
          </code>.
        </p>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <Card padding="md">
            <SectionLabel tone="accent">TBSA thresholds</SectionLabel>
            <ul className="mt-3 space-y-3">
              <WeightRow label="TBSA > 40%" weight={10} tone="emergency" detail="Top-tier weight; weights transport time heavily" />
              <WeightRow label="TBSA 20–40%" weight={8} tone="emergency" detail="High-priority weight for ranking" />
              <WeightRow label="TBSA 10–20%" weight={6} tone="warn" detail="Meets ABA >10% partial-thickness threshold" />
              <WeightRow label="TBSA < 10%" weight={3} tone="neutral" detail="Sub-threshold alone; other criteria may still apply" />
            </ul>
          </Card>

          <Card padding="md">
            <SectionLabel tone="accent">Mechanism + clinical flags</SectionLabel>
            <ul className="mt-3 space-y-3">
              <WeightRow label="Chemical burn" weight={8} tone="warn" detail="ABA referral criterion regardless of TBSA" />
              <WeightRow label="Electrical burn" weight={8} tone="warn" detail="ABA referral criterion; deep-tissue capability preferred" />
              <WeightRow label="Inhalation mechanism" weight={7} tone="info" detail="Level 1 trauma capability preferred alongside burn center" />
              <WeightRow label="Pediatric (< 18y)" weight={7} tone="info" detail="Pediatric-verified center preferred when available" />
              <WeightRow label="Suspected inhalation injury" weight={6} tone="info" detail="Bronchoscopy and critical-care capability preferred" />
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
                <h3 className="font-display text-[18px] font-semibold text-ink-900">HEMS model</h3>
              </div>
            </div>
            <p className="mt-4 text-[14px] leading-relaxed text-ink-500">
              Air time is modeled, not dispatched. Great-circle distance is divided by a 135 KTAS
              cruise speed, plus 37 minutes of operational overhead:
            </p>
            <div className="mt-3 overflow-x-auto rounded-lg border border-ink-100 bg-ink-50/60 p-3 font-mono text-[12px] leading-relaxed text-ink-700">
              air_min = (nm / 135 kts) × 60
              <br />
              &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;+ 15 activation + 8 launch + 6 landing + 8 handoff
            </div>
            <ul className="mt-4 space-y-2 text-[13px] text-ink-600">
              <BulletRow>Gated by HEMS base coverage of the incident</BulletRow>
              <BulletRow>Gated by live NOAA METAR weather minimums</BulletRow>
              <BulletRow>Never implies aircraft or crew availability</BulletRow>
            </ul>
          </Card>
        </div>

        <Card padding="lg" className="mt-4">
          <SectionLabel tone="accent">Mode selection thresholds</SectionLabel>
          <div className="mt-3 grid gap-6 sm:grid-cols-3">
            <Stat value="20" unit="min" label="Air preference threshold" tone="emergency" />
            <Stat value="135" unit="kts" label="HEMS cruise speed" tone="info" />
            <Stat value="37" unit="min" label="Fixed air overhead" tone="neutral" />
          </div>
          <p className="mt-4 text-[14px] leading-relaxed text-ink-600">
            Air is recommended only when it saves at least <span className="font-semibold text-ink-900">20 minutes</span>{" "}
            over ground and passes both HEMS coverage and NOAA METAR weather gates.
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
              title="Zero-PHI intake → ABA B01–B17 evaluation"
              body="Age, TBSA, weight (optional), mechanism, depth, anatomic sites, airway signs, and trauma dominance are validated. Rules collect required capability tags (aba_verified_burn, pediatric_burn, level_1_trauma)."
            />
            <WorkflowRow
              n={2}
              icon={<ShieldIcon className="h-5 w-5" />}
              title="Expanding-radius hospital search"
              body="Supabase PostGIS (with 11-hospital Minnesota resilient fallback) sweeps 100 → 200 → 400 → 800 mi until capability-matched candidates are found."
            />
            <WorkflowRow
              n={3}
              icon={<MapPinIcon className="h-5 w-5" />}
              title="Parallel ground (AWS Location / OSRM / Haversine) + air (HEMS) routing"
              body="Up to 5 candidates receive road ETAs and weather/coverage-gated air ETAs simultaneously."
            />
            <WorkflowRow
              n={4}
              icon={<PulseIcon className="h-5 w-5" />}
              title="Capacity signal & pre-notification readiness"
              body="Cached bed signals flag 'call to confirm' when stale or insufficient for multi-patient cohorts, and hydrate deterministic hospital pre-notification scripts."
            />
            <WorkflowRow
              n={5}
              icon={<ClockIcon className="h-5 w-5" />}
              title="Verified Copilot + mandatory clinician sign-off"
              body="Hybrid RAG + GV100 Graph + AST fluid math synthesize source-cited stabilization guidance, verified by the Flightline 2-stage gate before clinician sign-off."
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
              103 Authoritative Documents (IBM Docling + JATS/HTML)
            </h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-600">
              4,616 exact-offset passages (479,032 words, SHA-256 audited) spanning ABA Referral
              Guidelines, U.S. DoD JTS Burn/Inhalation/Airway/PFC CPGs, MDH Burn Surge Orders, HHS
              CHEMM chemical decon protocols, CMS EMTALA Appendix V, and Minnesota Statutes
              §144.604/144.606 — indexed with BM25 RRF + FP16{" "}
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
              Zero names, DOBs, phone numbers, MRNs, or SSNs are collected at intake. Provider keys
              (IBM Granite, Supabase service role, AWS) stay strictly on the server.
            </p>
          </Card>
          <Card padding="md">
            <SectionLabel tone="accent">Integrity</SectionLabel>
            <h3 className="mt-2 font-display text-[16px] font-semibold text-ink-900">
              Fail-Closed Verification
            </h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-600">
              Both deterministic safety guards and isolated Granite quote entailment checks reject
              unverified dosing, autonomous diagnoses, or unsupported advice before rendering.
            </p>
          </Card>
          <Card padding="md">
            <SectionLabel tone="accent">Accountability</SectionLabel>
            <h3 className="mt-2 font-display text-[16px] font-semibold text-ink-900">
              Clinician Sign-Off Audit
            </h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-600">
              Every recommendation preserves its Evidence Snapshot ID, Corpus SHA-256, and
              clinician verification sign-off in <code className="font-mono text-[11px]">audit_log</code>.
            </p>
          </Card>
        </div>

        <Card padding="lg" className="mt-6 border-warn-100 bg-warn-50/40">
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

      <footer className="border-t border-ink-100 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-[12px] text-ink-400 md:px-8">
          <span>&copy; {new Date().getFullYear()} BurnRoute · Coordination Decision Support</span>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/" className="font-semibold text-ink-600 hover:text-ink-900">Home</Link>
            <Link href="/intake" className="font-semibold text-ink-600 hover:text-ink-900">Emergency Triage</Link>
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
