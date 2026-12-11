"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertIcon,
  ArrowRightIcon,
  Badge,
  BrandLogo,
  CheckIcon,
  CloseIcon,
  LayersIcon,
  ShieldIcon,
} from "./ui";

export type ArchTab = "system" | "verification" | "resilience" | "security";

const ARCH_TABS: Array<{ id: ArchTab; label: string; shortLabel: string }> = [
  { id: "system", label: "System Architecture", shortLabel: "System" },
  { id: "verification", label: "Fail-Closed RAG Gate", shortLabel: "RAG Gate" },
  { id: "resilience", label: "Resilience Tiers", shortLabel: "Fallback" },
  { id: "security", label: "Security & FDA §3060", shortLabel: "Security" },
];

export function ArchitectureModal({
  open,
  initialTab = "system",
  onClose,
}: {
  open: boolean;
  initialTab?: ArchTab;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<ArchTab>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="BurnRoute Technical Architecture"
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-900/55 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex h-[94dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-ink-100 bg-white shadow-2xl dark:border-[#26303d] dark:bg-[#131820] sm:h-auto sm:max-h-[90vh] sm:max-w-5xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-ink-100 bg-canvas-50 px-4 py-3.5 dark:border-[#26303d] dark:bg-[#0d1117] sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emergency-600 text-white shadow-sm">
              <LayersIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate font-display text-[16px] font-bold text-ink-900 sm:text-[18px]">
                  Technical Architecture
                </h2>
                <Badge tone="info" size="sm">IBM AI Builders</Badge>
              </div>
              <p className="truncate text-[11px] text-ink-500 sm:text-[12px]">
                Deterministic ABA B01–B17 routing · Verified Clinical RAG · Fail-closed CDS
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close architecture modal"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-ink-200 bg-white text-ink-600 transition hover:bg-ink-50 hover:text-ink-900 dark:border-[#26303d] dark:bg-[#171e28] dark:text-[#cbd5e1] dark:hover:bg-[#1f2937] dark:hover:text-[#eef2f6]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        {/* Interactive tab switcher */}
        <div className="border-b border-ink-100 bg-white px-4 py-2.5 dark:border-[#26303d] dark:bg-[#131820] sm:px-6">
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
            {ARCH_TABS.map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`min-h-[36px] shrink-0 rounded-full border px-3.5 py-1.5 text-[12px] font-semibold transition ${active
                    ? "border-ink-900 bg-ink-900 text-white shadow-sm dark:border-[#eef2f6] dark:bg-[#eef2f6] dark:text-[#0b0f14]"
                    : "border-ink-100 bg-canvas-50 text-ink-600 hover:border-ink-200 hover:text-ink-900 dark:border-[#26303d] dark:bg-[#171e28] dark:text-[#cbd5e1] dark:hover:border-[#3b4758] dark:hover:text-[#eef2f6]"
                    }`}
                >
                  <span className="sm:hidden">{t.shortLabel}</span>
                  <span className="hidden sm:inline">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {tab === "system" && <SystemArchTab />}
          {tab === "verification" && <VerificationTab />}
          {tab === "resilience" && <ResilienceTab />}
          {tab === "security" && <SecurityTab />}
        </div>

        {/* Footer */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 bg-canvas-50 px-4 py-3 dark:border-[#26303d] dark:bg-[#0d1117] sm:px-6"
          style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
        >
          <div className="hidden items-center gap-2 sm:flex">
            <BrandLogo compact subtitle={false} />
            <span className="text-[11px] text-ink-400">
              · Next.js 14 · IBM Granite 4 + Llama 4 Vision · PostGIS · Retell + ElevenLabs
            </span>
          </div>
          <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
            <Link
              href="/methodology"
              onClick={onClose}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-xl border border-ink-200 bg-white px-3.5 text-[13px] font-semibold text-ink-700 transition hover:bg-ink-50 dark:border-[#26303d] dark:bg-[#171e28] dark:text-[#cbd5e1] dark:hover:bg-[#1f2937] sm:flex-initial"
            >
              Full Docs
            </Link>
            <Link
              href="/intake"
              onClick={onClose}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emergency-600 px-4 text-[13px] font-semibold text-white shadow-sm transition hover:bg-emergency-700 sm:flex-initial"
            >
              <span>Open Triage</span>
              <ArrowRightIcon className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function SystemArchTab() {
  return (
    <div className="space-y-4">
      {/* Top summary strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <MetricPill value="103 Docs" label="Docling · JATS · HTML (99/100 Eval)" tone="info" />
        <MetricPill value="4,616" label="Exact-Offset Passages" tone="neutral" />
        <MetricPill value="6,896 / 5,058" label="GV100 Graph Nodes/Edges" tone="emergency" />
        <MetricPill value="B01–B17" label="ABA Rules · 16/16 Verifier" tone="go" />
      </div>

      {/* Layer 1: Client Edge */}
      <ArchLayer
        step="LAYER 1"
        title="Clinical Command Edge — apps/web (Next.js 14 · React 18 · Vercel)"
        badge="Light/Dark · Mobile + Desktop"
        tone="nav"
        items={[
          {
            name: "Zero-PHI Intake & Photo Cues",
            detail: "ZIP/GPS centroid resolution, age, TBSA%, mechanism, trauma/chemical flags, cohorts & optional burn photo upload.",
          },
          {
            name: "Command Tabs, Chat & .docx",
            detail: "Routing & Leaflet + CARTO Basemaps, Source-Cited Copilot + multi-turn chat, Protocol Graph & 8-template OOXML .docx transfer packets.",
          },
          {
            name: "Explorer, Calls & Regional Ops",
            detail: "Interactive /knowledge graph & corpus desk, /calls Hospital Simulator, and /admin Nationwide + MN BEI Ops map.",
          },
        ]}
      />

      <FlowConnector label="HTTPS JSON · Zero patient names / MRNs / SSNs" />

      {/* Layer 2: API Runtime */}
      <ArchLayer
        step="LAYER 2"
        title="Vercel Node.js API Routes (with AWS Lambda Parity)"
        badge="Server-Only Secrets"
        tone="ink"
        items={[
          {
            name: "POST /api/rank & /api/transfer-paperwork",
            detail: "Evaluates ABA B01–B17 + 2-leg staging + cohorts, computes dual-mode ETAs, and generates zero-dependency OOXML .docx packets.",
          },
          {
            name: "POST /api/triage, /api/chat & /api/vision/analyze",
            detail: "Runs Hybrid RAG + GV100 Graph + AST fluid math, multi-turn cited chat, Llama 4 Maverick surface cues, and Flightline Gate.",
          },
          {
            name: "/api/voice/*, /api/capacity, /api/knowledge & Sign-Off",
            detail: "Retell v2/v3 telephony + HMAC webhooks, ElevenLabs TTS/STT, graph queries, and mandatory clinician sign-off to audit_log.",
          },
        ]}
      />

      <FlowConnector label="Parallel Deterministic + Neural Retrieval" />

      {/* Layer 3: Intelligence & Verification */}
      <div className="grid gap-3 md:grid-cols-2">
        <ArchLayer
          step="LAYER 3A"
          title="Routing & Criteria Engines"
          badge="@triaggent/routing-engine"
          tone="emergency"
          items={[
            {
              name: "ABA Criteria Pack (B01–B17)",
              detail: "Separates transfer_now vs consult_only, flags 2-leg Level 1 Trauma → Burn Center staging, and allocates multi-patient cohorts.",
            },
            {
              name: "Dual-Mode Transport",
              detail: "Amazon Location Routes v2 (all 50 states) -> OSRM -> Haversine 1.28x fallback vs nationwide Rotor-wing HEMS (135 KTAS, ≤175 nm) + Fixed-wing air ambulance (250 KTAS, ≥120 nm), gated by NOAA METAR weather.",
            },
          ]}
        />
        <ArchLayer
          step="LAYER 3B"
          title="Verified Clinical RAG, Granite & Vision"
          badge="@triaggent/clinical-rag"
          tone="go"
          items={[
            {
              name: "Hybrid RRF + GV100 Graph",
              detail: "BM25 + FP16 Qwen3-Embedding-8B neighbors + 3× NVIDIA GV100 clinical graph traversal (99/100 live retrieval eval).",
            },
            {
              name: "IBM Granite 4 + Llama 4 Vision",
              detail: "ibm/granite-4-h-small (watsonx.ai / Bob) + Llama 4 Maverick visual cues + AST math + exact-span & quote verifier (16/16).",
            },
          ]}
        />
      </div>

      <FlowConnector label="Audited Data & Live Telephony / Capacity Signals" />

      {/* Layer 4: Data & Ops */}
      <ArchLayer
        step="LAYER 4"
        title="Persistence, Corpus Bundle & Voice/Telephony"
        badge="Resilient Fallback Built-In"
        tone="neutral"
        items={[
          {
            name: "SHA-256 Clinical Corpus",
            detail: "Read-only passages.jsonl (4,616), parents.jsonl (2,095) & clinical_graph.v1.json (211 ungrounded triples rejected).",
          },
          {
            name: "Supabase PostgreSQL 17 + PostGIS",
            detail: "Nationwide facilities RPC, cases, capacity_signals, audit_log (RLS enabled) + 11-hospital MN offline fallback.",
          },
          {
            name: "Retell v2/v3, ElevenLabs & TinyFish",
            detail: "ElevenLabs (eleven_flash_v2_5 / turbo / scribe_v1), Retell PSTN + Web Call + Granite Call Simulator, and TinyFish bed refresh.",
          },
        ]}
      />
    </div>
  );
}

function VerificationTab() {
  const stages = [
    {
      n: "01",
      title: "Deterministic ABA Rule Engine (B01–B17)",
      tone: "border-nav-200 bg-nav-50/60",
      pill: "Pure TypeScript · No LLM",
      body: "Evaluates age, TBSA%, burn depth, special anatomic regions (B05), inhalation signs (B06–B07), electrical voltage (B09–B10), chemical agent, and concomitant trauma dominance (B15) to determine transfer_now vs consult_only and 2-leg trauma staging.",
    },
    {
      n: "02",
      title: "Frozen Evidence Snapshot (Hybrid BM25 + Qwen3-8B + GV100 Graph)",
      tone: "border-emergency-200 bg-emergency-50/60",
      pill: "SHA-256 Audited",
      body: "Multi-query planner runs BM25 RRF weighted by authority tier, expands FP16 Qwen3-Embedding-8B semantic neighbors, and traverses the 6,896-node GV100 graph. The retrieved passages are frozen as numbered citations [1]..[N] for this turn.",
    },
    {
      n: "03",
      title: "AST-Only Fluid Math & Grounded Synthesis",
      tone: "border-go-200 bg-go-50/60",
      pill: "Never Assumes 70 kg",
      body: "Fluid resuscitation rates (Parkland / Modified Brooke) are computed exclusively via replayable AST arithmetic (arithmetic.ts). If weight is missing or <= 0, the calculator safely abstains (abstained_missing_weight). Granite or deterministic extractive synthesis proposes candidate claims citing [n].",
    },
    {
      n: "04",
      title: "Flightline 2-Stage Verification Gate (Fail-Closed)",
      tone: "border-stop-200 bg-stop-50/60",
      pill: "Admit or Withhold",
      body: "Stage A verifies every quote via exactSpan(passage.text, quote) character offsets and clinical safety guards (banning ice/butter advice, ungrounded 70 kg defaults, and autonomous diagnostic phrasing). Stage B runs isolated Granite quote entailment auditing. Any failing claim is marked withheld and blocked from display.",
    },
  ];

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-ink-100 bg-canvas-50 p-3.5 text-[13px] text-ink-700">
        Every clinical statement rendered in the BurnRoute Copilot must trace back to a{" "}
        <strong className="text-ink-900">verbatim substring</strong> in the 103-document corpus or it is withheld.
      </div>
      <div className="grid gap-3">
        {stages.map((s) => (
          <div key={s.n} className={`rounded-2xl border p-4 ${s.tone}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-ink-900 font-mono text-[11px] font-bold text-white">
                  {s.n}
                </span>
                <h3 className="font-display text-[14px] font-bold text-ink-900 sm:text-[15px]">
                  {s.title}
                </h3>
              </div>
              <Badge tone="neutral" size="sm">{s.pill}</Badge>
            </div>
            <p className="mt-2 text-[13px] leading-relaxed text-ink-700">{s.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function ResilienceTab() {
  const rows = [
    {
      dep: "IBM Granite 4 (watsonx.ai / Bob)",
      normal: "ibm/granite-4-h-small grounded clinical synthesis, multi-turn chat, hospital call roleplay & isolated quote entailment audit.",
      fallback: "Deterministic exact-span extractive synthesis from GV100 graph edges + top corpus passages.",
      tier: "Tier A/B · Zero Blank Screens",
    },
    {
      dep: "Burn Photo Vision (Llama 4 Maverick / Mistral 3.1)",
      normal: "watsonx.ai meta-llama/llama-4-maverick-17b-128e-instruct-fp8 extracts non-diagnostic surface cues → verified RAG follow-ups.",
      fallback: "Falls back to mistral-small-3-1 / Bob Vision / Anthropic Vision, or degrades cleanly to vision_unavailable without blocking triage.",
      tier: "Non-Blocking Vision",
    },
    {
      dep: "Supabase PostgreSQL 17 + PostGIS",
      normal: "Nationwide & MN live hospital capability queries, cached bed capacity, case & audit_log persistence.",
      fallback: "Offline 11-hospital Minnesota burn & trauma registry + browser localStorage intake cache.",
      tier: "Resilient MN Fallback",
    },
    {
      dep: "Amazon Location / OSRM Road Routing",
      normal: "Turn-by-turn nationwide road duration & distance via Amazon Location Routes v2 (us-east-2) with OSRM fallback.",
      fallback: "1.28× Haversine road-factor estimation surfaced explicitly in UI as 'Fallback · Haversine'.",
      tier: "Labeled Fallback",
    },
    {
      dep: "NOAA METAR + Dual-Tier Air Gate",
      normal: "Evaluates rotor-wing HEMS (135 KTAS, ≤175 nm, VFR METAR) and fixed-wing (250 KTAS, ≥120 nm, IFR METAR) vs 20 min threshold.",
      fallback: "Blocks air recommendation when weather, fuel range, or coverage degrades and recommends ground transport.",
      tier: "Fail-Safe Mode Gate",
    },
    {
      dep: "Retell AI v2/v3 & ElevenLabs Voice",
      normal: "ElevenLabs (eleven_flash_v2_5 streaming TTS, eleven_turbo_v2_5 briefings, scribe_v1 STT) + Retell v2 PSTN & v3 web-call.",
      fallback: "Granite/deterministic Hospital Call Simulator (/calls), script preview & browser Web Speech API.",
      tier: "Demo & Offline Ready",
    },
    {
      dep: "CARTO Basemaps (Leaflet)",
      normal: "CARTO Voyager (light) & Dark Matter (dark_all) raster tiles synced to app theme.",
      fallback: "Zero-key OpenStreetMap standard raster tile layer.",
      tier: "Zero-Key Fallback",
    },
  ];

  return (
    <div className="space-y-3">
      <p className="text-[13px] text-ink-600">
        Emergency transfer software cannot crash when an external provider times out. Every upstream dependency degrades cleanly with explicit telemetry badges.
      </p>
      <div className="space-y-2.5">
        {rows.map((r) => (
          <div key={r.dep} className="rounded-2xl border border-ink-100 bg-white p-3.5 shadow-sm dark:border-[#26303d] dark:bg-[#171e28]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-display text-[14px] font-bold text-ink-900">{r.dep}</div>
              <Badge tone="go" size="sm">{r.tier}</Badge>
            </div>
            <div className="mt-2 grid gap-2 text-[12px] sm:grid-cols-2">
              <div className="rounded-xl bg-canvas-50 p-2.5 dark:bg-[#131820]">
                <div className="font-semibold text-ink-700">Primary Path</div>
                <div className="mt-0.5 text-ink-600">{r.normal}</div>
              </div>
              <div className="rounded-xl border border-warn-100 bg-warn-50/50 p-2.5 dark:border-warn-700/50 dark:bg-warn-800/15">
                <div className="font-semibold text-warn-800 dark:text-warn-100">Graceful Fallback</div>
                <div className="mt-0.5 text-ink-700">{r.fallback}</div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SecurityTab() {
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-nav-200 bg-nav-50/70 p-4">
        <div className="flex items-start gap-3">
          <ShieldIcon className="mt-0.5 h-5 w-5 shrink-0 text-nav-700" />
          <div>
            <h3 className="font-display text-[14px] font-bold text-ink-900">
              FDA 21st Century Cures Act §3060 Non-Device CDS Framing
            </h3>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-700">
              BurnRoute surfaces transparent, source-cited reference prompts and modeled transport ETAs so the coordinating physician or Medical Control retains full clinical judgment. Autonomous diagnostic phrasing is banned by the verification gate.
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-ink-100 bg-white p-4 dark:border-[#26303d] dark:bg-[#171e28]">
          <div className="flex items-center gap-2 font-display text-[14px] font-bold text-ink-900">
            <CheckIcon className="h-4 w-4 text-go-600" />
            Zero-PHI &amp; In-Memory Media
          </div>
          <p className="mt-1.5 text-[12px] leading-relaxed text-ink-600">
            No patient names, dates of birth, phone numbers, MRNs, or SSNs are collected during triage intake. Optional burn photos and voice audio are processed strictly in memory and never logged or persisted.
          </p>
        </div>

        <div className="rounded-2xl border border-ink-100 bg-white p-4 dark:border-[#26303d] dark:bg-[#171e28]">
          <div className="flex items-center gap-2 font-display text-[14px] font-bold text-ink-900">
            <CheckIcon className="h-4 w-4 text-go-600" />
            Server-Only Keys, Webhook HMAC &amp; RLS
          </div>
          <p className="mt-1.5 text-[12px] leading-relaxed text-ink-600">
            IBM watsonx.ai/Bob, Supabase service role, AWS Location, Retell, and ElevenLabs keys stay strictly on the server. Retell webhooks enforce HMAC-SHA256 (<code className="font-mono text-[11px]">x-retell-signature</code>), alongside Postgres RLS, optional Clerk auth, Cloudflare WAF, and <code className="font-mono text-[11px]">audit_log</code> sign-off.
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-warn-200 bg-warn-50/60 p-3.5 text-[12px] text-ink-700">
        <div className="flex items-start gap-2">
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-warn-700" />
          <span>
            <strong>Prototype Scope:</strong> Demo build; not a cleared medical device. Hospital capacity signals and modeled HEMS flight times must be verbally confirmed prior to dispatch.
          </span>
        </div>
      </div>
    </div>
  );
}

function MetricPill({
  value,
  label,
  tone,
}: {
  value: string;
  label: string;
  tone: "go" | "info" | "emergency" | "neutral";
}) {
  const styles = {
    go: "border-go-100 bg-go-50/60 text-go-800",
    info: "border-nav-100 bg-nav-50/60 text-nav-800",
    emergency: "border-emergency-100 bg-emergency-50/60 text-emergency-800",
    neutral: "border-ink-100 bg-canvas-50 text-ink-800",
  }[tone];

  return (
    <div className={`rounded-2xl border px-3 py-2.5 ${styles}`}>
      <div className="font-display text-[15px] font-bold tracking-tight sm:text-[17px]">{value}</div>
      <div className="mt-0.5 text-[11px] font-medium opacity-80">{label}</div>
    </div>
  );
}

function ArchLayer({
  step,
  title,
  badge,
  tone,
  items,
}: {
  step: string;
  title: string;
  badge: string;
  tone: "nav" | "ink" | "emergency" | "go" | "neutral";
  items: Array<{ name: string; detail: string }>;
}) {
  const borderTone = {
    nav: "border-nav-200 bg-nav-50/35",
    ink: "border-ink-200 bg-canvas-50",
    emergency: "border-emergency-200 bg-emergency-50/35",
    go: "border-go-200 bg-go-50/35",
    neutral: "border-ink-100 bg-white",
  }[tone];

  return (
    <div className={`rounded-2xl border p-3.5 sm:p-4 ${borderTone}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-ink-900 px-2 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-[#eef2f6] dark:text-[#0b0f14]">
            {step}
          </span>
          <h3 className="font-display text-[14px] font-bold text-ink-900 sm:text-[15px]">{title}</h3>
        </div>
        <span className="rounded-full border border-ink-200 bg-white px-2.5 py-0.5 font-mono text-[10px] font-semibold text-ink-600 dark:border-[#26303d] dark:bg-[#171e28] dark:text-[#cbd5e1]">
          {badge}
        </span>
      </div>
      <div className={`mt-3 grid gap-2.5 ${items.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
        {items.map((item) => (
          <div key={item.name} className="rounded-xl border border-ink-100 bg-white p-2.5 shadow-sm dark:border-[#26303d] dark:bg-[#171e28]">
            <div className="text-[12px] font-bold text-ink-900">{item.name}</div>
            <div className="mt-0.5 text-[11px] leading-relaxed text-ink-600">{item.detail}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function FlowConnector({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-0.5 text-[11px] font-semibold text-ink-400">
      <span className="h-px flex-1 bg-ink-100" />
      <span className="rounded-full border border-ink-100 bg-white px-2.5 py-0.5 text-[10px] text-ink-500">
        ↓ {label}
      </span>
      <span className="h-px flex-1 bg-ink-100" />
    </div>
  );
}
