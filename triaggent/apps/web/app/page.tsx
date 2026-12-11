import type { Route } from "next";
import Link from "next/link";
import {
  TopBar,
  Card,
  ButtonLink,
  SectionLabel,
  Badge,
  ArrowRightIcon,
  FlameIcon,
  MapPinIcon,
  PulseIcon,
  ClockIcon,
  ShieldIcon,
  CheckIcon,
  BookOpenIcon,
} from "./components/ui";
import { ArchTriggerButton, TourTriggerButton } from "./components/ExperienceButtons";

// Landing / command gateway for BurnRoute.
// Tailored for two critical audiences:
//   1. First responders & rural EDs — instant 1-tap emergency triage, mobile-first layout
//   2. Judges & clinical reviewers — live demo scenarios, Technical Architecture drawer, Documentation

const CLERK_ENABLED = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

export default function Home() {
  return (
    <main className="min-h-screen bg-canvas pb-20 md:pb-0">
      {!CLERK_ENABLED && <TopBar />}

      {/* Hero */}
      <section className="mx-auto max-w-7xl px-4 pt-6 sm:pt-10 md:px-8 md:pt-14">
        <div className="grid gap-8 lg:grid-cols-[1.15fr_0.95fr] lg:gap-12">
          <div className="flex flex-col justify-center">
            <div className="flex flex-wrap items-center gap-2">
              <SectionLabel tone="accent">BurnRoute · Clinical Command Interface</SectionLabel>
              <Badge tone="go" size="sm">FDA §3060 Non-Device CDS</Badge>
            </div>

            <h1 className="mt-3 font-display text-[34px] font-semibold leading-[1.06] tracking-tight text-ink-900 sm:text-[46px] md:text-[56px]">
              Burn transfer
              <br />
              recommendation
              <br />
              <span className="text-emergency-600">
                in under 90 seconds.
                <sup className="ml-0.5 text-[0.48em] font-medium text-ink-400">*</sup>
              </span>
            </h1>
            <p className="mt-2 max-w-xl text-[12px] leading-relaxed text-ink-400 md:text-[13px]">
              *Typical turnaround; complex multi-trauma or mass-casualty cohorts may take longer.
            </p>
            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-ink-600 sm:text-[16px] md:text-[17px]">
              Enter origin ZIP, TBSA%, mechanism, and age — zero patient identifiers required.
              BurnRoute ranks regional burn &amp; trauma centers by ABA B01–B17 criteria, live bed
              capacity, and Amazon Location/OSRM &amp; HEMS/fixed-wing transport time, backed by a{" "}
              <strong className="font-semibold text-ink-900">100% source-cited clinical copilot</strong>.
            </p>

            {/* Primary CTA block — mobile stacked full-width, desktop inline */}
            <div
              data-tour="hero-cta"
              className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3"
            >
              <ButtonLink
                href="/intake"
                variant="emergency"
                size="lg"
                trailingIcon={<ArrowRightIcon className="h-5 w-5" />}
                className="w-full sm:w-auto"
              >
                Start emergency triage
              </ButtonLink>
              <ButtonLink href="/knowledge" variant="secondary" size="lg" className="w-full sm:w-auto">
                Knowledge Explorer
              </ButtonLink>
              <Link
                href={"/intake?preset=rural-flame-inhalation" as Route}
                className="inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-ink-900 px-6 text-[15px] font-semibold tracking-tight text-white shadow-sm transition hover:bg-ink-700 active:bg-ink-800 sm:w-auto sm:text-[16px]"
              >
                <span>Try live demo case</span>
                <ArrowRightIcon className="h-4 w-4" />
              </Link>
              <ArchTriggerButton
                label="Technical architecture"
                variant="secondary"
                size="lg"
                className="w-full sm:w-auto"
              />
            </div>

            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              <TourTriggerButton label="Guided tour" variant="ghost" size="sm" />
              <span className="text-ink-200">·</span>
              <Link
                href="/methodology"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold text-ink-600 transition hover:bg-white hover:text-ink-900"
              >
                <BookOpenIcon className="h-4 w-4 text-nav-700" />
                <span>Read documentation</span>
              </Link>
            </div>
          </div>

          {/* Right: numbered workflow card */}
          <Card variant="elevated" padding="lg" className="self-start">
            <div className="flex items-center justify-between gap-2">
              <SectionLabel>How BurnRoute works</SectionLabel>
              <Badge tone="info" size="sm">3-step pipeline</Badge>
            </div>
            <ol className="mt-4 space-y-5">
              <WorkflowStep
                n={1}
                icon={<FlameIcon className="h-5 w-5" />}
                title="Evaluate ABA B01–B17 & trauma staging"
                body="Scores age, TBSA%, mechanism, inhalation, and concomitant trauma. Routes trauma-dominant cases to Level 1 Trauma first, then ABA Burn Center."
              />
              <WorkflowStep
                n={2}
                icon={<PulseIcon className="h-5 w-5" />}
                title="Verify bed capacity & dual-mode ETAs"
                body="Computes Amazon Location / OSRM road duration and NOAA METAR weather-gated HEMS & fixed-wing air ETAs in parallel, cross-checked against live capacity signals."
              />
              <WorkflowStep
                n={3}
                icon={<MapPinIcon className="h-5 w-5" />}
                title="Cite verbatim stabilization guidance"
                body="Every copilot recommendation, Do-Not-Do caution, and AST fluid rate carries clickable [n] spans from 103 authoritative guidelines — or fails closed."
              />
            </ol>
          </Card>
        </div>
      </section>

      {/* Verified System Proof Strip */}
      <section className="mx-auto mt-10 max-w-7xl px-4 sm:mt-14 md:px-8">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <ProofTile
            value="< 90s"
            label="Transfer decision"
            detail="Intake to ranked center + citations"
            tone="emergency"
          />
          <ProofTile
            value="103 Docs"
            label="4,616 exact passages"
            detail="ABA, DoD JTS, CHEMM, EMTALA, MDH"
            tone="info"
          />
          <ProofTile
            value="6,896 / 5,058"
            label="GV100 graph nodes/edges"
            detail="Verbatim span-audited protocol graph"
            tone="neutral"
          />
          <ProofTile
            value="100%"
            label="Source-cited copilot"
            detail="Unverified claims fail closed & withhold"
            tone="go"
          />
        </div>
      </section>

      {/* Dual-Audience Value Cards: First Responders + Judges */}
      <section className="mx-auto mt-12 max-w-7xl px-4 sm:mt-16 md:px-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <SectionLabel tone="accent">Designed for the field &amp; transparent by audit</SectionLabel>
            <h2 className="mt-1.5 font-display text-[24px] font-semibold tracking-tight text-ink-900 sm:text-[28px]">
              Fast enough for an ambulance bay. Rigorous enough for clinical review.
            </h2>
          </div>
          <ArchTriggerButton label="Inspect system architecture" variant="secondary" size="sm" />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Card padding="lg">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldIcon className="h-4 w-4 text-go-600" />
                <SectionLabel>For First Responders &amp; Rural EDs</SectionLabel>
              </div>
              <Badge tone="go" size="sm">Mobile-first</Badge>
            </div>
            <h3 className="mt-3 font-display text-[20px] font-semibold text-ink-900">
              One-screen intake built for phones &amp; tablets
            </h3>
            <ul className="mt-3 space-y-2 text-[14px] text-ink-600">
              <BulletLine>Large 44px+ touch targets with sticky mobile Run Triage action bar</BulletLine>
              <BulletLine>Zero EHR login or PHI required — ZIP/GPS, age, TBSA, mechanism only</BulletLine>
              <BulletLine>Instant Do-Not-Do warnings, AST Parkland/Brooke rates, and voice briefing</BulletLine>
              <BulletLine>Graceful offline &amp; cached fallback when cell or upstream APIs degrade</BulletLine>
            </ul>
          </Card>

          <Card padding="lg">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ClockIcon className="h-4 w-4 text-nav-700" />
                <SectionLabel>For Judges &amp; Clinical Auditors</SectionLabel>
              </div>
              <Badge tone="info" size="sm">Fail-closed RAG</Badge>
            </div>
            <h3 className="mt-3 font-display text-[20px] font-semibold text-ink-900">
              Inspectable rules, verbatim quotes &amp; math receipts
            </h3>
            <ul className="mt-3 space-y-2 text-[14px] text-ink-600">
              <BulletLine>5 one-tap Minnesota demo scenarios including HF decon &amp; missing-weight abstention</BulletLine>
              <BulletLine>Every copilot claim displays inline verbatim quotes + exact char-offset reader</BulletLine>
              <BulletLine>Interactive 5-column Protocol Graph &amp; Flightline 2-stage Verification Receipt</BulletLine>
              <BulletLine>Live Technical Architecture modal + Nationwide &amp; Minnesota BEI operations map</BulletLine>
            </ul>
          </Card>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="mx-auto mt-12 max-w-7xl px-4 pb-16 sm:mt-16 md:px-8">
        <Card variant="callout" padding="lg" className="md:flex md:items-center md:justify-between md:gap-8">
          <div>
            <SectionLabel tone="accent">Ready when seconds matter</SectionLabel>
            <h2 className="mt-2 font-display text-[24px] font-semibold tracking-tight text-ink-900 md:text-[30px]">
              Run a triage case or inspect the architecture.
            </h2>
            <p className="mt-2 max-w-xl text-[14px] leading-relaxed text-ink-500 sm:text-[15px]">
              No patient identifiers required. Test a pre-filled Minnesota burn transfer scenario or
              review the full methodology and verification documentation.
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
            <Link
              href="/methodology"
              className="inline-flex min-h-[56px] items-center justify-center rounded-2xl border border-ink-200 bg-white px-5 text-[15px] font-semibold text-ink-800 transition hover:bg-ink-50"
            >
              Documentation
            </Link>
          </div>
        </Card>
      </section>

      <footer className="border-t border-ink-100 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-[12px] text-ink-400 md:px-8">
          <span>&copy; {new Date().getFullYear()} BurnRoute · Clinical Command Interface</span>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/methodology" className="font-semibold text-ink-600 hover:text-ink-900">
              Documentation
            </Link>
            <Link href="/knowledge" className="font-semibold text-ink-600 hover:text-ink-900">
              Knowledge Explorer
            </Link>
            <Link href="/calls" className="font-semibold text-ink-600 hover:text-ink-900">
              Call Simulator
            </Link>
            <Link href="/admin" className="font-semibold text-ink-600 hover:text-ink-900">
              Regional Ops
            </Link>
            <span>Demo build · FDA §3060 CDS · not for clinical use</span>
          </div>
        </div>
      </footer>
    </main>
  );
}

function ProofTile({
  value,
  label,
  detail,
  tone,
}: {
  value: string;
  label: string;
  detail: string;
  tone: "emergency" | "info" | "neutral" | "go";
}) {
  const accent = {
    emergency: "border-t-emergency-500",
    info: "border-t-nav-600",
    neutral: "border-t-ink-700",
    go: "border-t-go-600",
  }[tone];
  return (
    <Card padding="sm" className={`border-t-4 ${accent}`}>
      <div className="font-display text-[22px] font-bold tracking-tight text-ink-900 sm:text-[26px]">
        {value}
      </div>
      <div className="mt-0.5 text-[12px] font-semibold text-ink-800 sm:text-[13px]">{label}</div>
      <div className="mt-1 text-[11px] leading-snug text-ink-500">{detail}</div>
    </Card>
  );
}

function BulletLine({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <span className="mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-go-50 text-go-700">
        <CheckIcon className="h-2.5 w-2.5" />
      </span>
      <span className="leading-relaxed">{children}</span>
    </li>
  );
}

function WorkflowStep({
  n,
  icon,
  title,
  body,
}: {
  n: number;
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <li className="flex gap-4">
      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ink-900 text-white">
        <span className="font-display text-[15px] font-semibold tabular-nums">{n}</span>
        <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-emergency-600 text-white ring-2 ring-white">
          <span className="scale-75">{icon}</span>
        </span>
      </div>
      <div className="flex-1 pt-0.5">
        <h3 className="font-display text-[16px] font-semibold text-ink-900">{title}</h3>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-500 sm:text-[14px]">{body}</p>
      </div>
    </li>
  );
}
