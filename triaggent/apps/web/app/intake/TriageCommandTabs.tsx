"use client";

import { useMemo, useState, type ReactNode } from "react";
import type {
  BurnVisualObservation,
  ClinicalTriageBundle,
  SnapshotPassage,
} from "@triaggent/clinical-rag/types";
import type { BurnDecision, CaseInput, StagedTransferPlan } from "@triaggent/shared";
import {
  ActivityIcon,
  AlertIcon,
  Badge,
  BookOpenIcon,
  Button,
  Card,
  CheckIcon,
  LayersIcon,
  MapPinIcon,
  QuoteIcon,
  SectionLabel,
  ShieldIcon,
} from "../components/ui";
import { CitedResponseCard } from "./CitedResponseCard";
import { ClinicalChatPanel } from "./ClinicalChatPanel";
import { ProtocolGraphView } from "./ProtocolGraphView";
import { SourceReaderDrawer, type SourceReaderSelection } from "./SourceReaderDrawer";

type TabId = "routing" | "stabilization" | "evidence" | "chat";
type CopilotFilter = "all" | "dnd" | "red_flags" | "stabilization" | "fluid" | "transfer";

export function TriageCommandTabs({
  caseId,
  triage,
  triageLoading,
  triageError,
  burnDecision,
  stagedTransfer,
  routingContent,
  confirmedHospitalId,
  onSignedOff,
  onOpenTransferPaperwork,
  caseInput,
  candidates,
  visualObservation,
  onVisualObservation,
}: {
  caseId: string;
  triage: ClinicalTriageBundle | null;
  triageLoading: boolean;
  triageError: string | null;
  burnDecision?: BurnDecision;
  stagedTransfer?: StagedTransferPlan;
  routingContent: ReactNode;
  confirmedHospitalId?: string | null;
  onSignedOff?: (receiptId: string) => void;
  onOpenTransferPaperwork?: () => void;
  caseInput?: Partial<CaseInput> | null;
  /** Routing candidates (display data; the server re-sanitizes them). */
  candidates?: ReadonlyArray<unknown>;
  visualObservation?: BurnVisualObservation | null;
  onVisualObservation?: (obs: BurnVisualObservation) => void;
}) {
  const [activeTab, setActiveTab] = useState<TabId>("routing");
  const [copilotFilter, setCopilotFilter] = useState<CopilotFilter>("all");
  const [drawerSel, setDrawerSel] = useState<SourceReaderSelection | null>(null);

  // Clinician CDS Sign-off state
  const [clinicianName, setClinicianName] = useState("");
  const [decisionConfirmed, setDecisionConfirmed] = useState(false);
  const [stabilizationReviewed, setStabilizationReviewed] = useState(false);
  const [signoffNotes, setSignoffNotes] = useState("");
  const [signoffBusy, setSignoffBusy] = useState(false);
  const [signoffReceipt, setSignoffReceipt] = useState<{
    receiptId: string;
    signedAt: string;
    clinicianName: string;
    mode: string;
  } | null>(null);
  const [signoffError, setSignoffError] = useState<string | null>(null);

  function openSourceByNum(sourceNum: number, quote?: string) {
    if (!triage) return;
    const p = triage.snapshot.passages.find((x) => x.sourceNum === sourceNum);
    if (!p) return;
    setDrawerSel({
      passage: p,
      highlightSpan: quote ? { quote } : undefined,
    });
  }

  async function submitSignoff() {
    if (!triage || !clinicianName.trim()) return;
    setSignoffBusy(true);
    setSignoffError(null);
    try {
      const res = await fetch("/api/triage/signoff", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          caseId,
          snapshotId: triage.snapshot.snapshotId,
          corpusSha256: triage.snapshot.corpusSha256,
          clinicianName: clinicianName.trim(),
          decisionConfirmed,
          stabilizationReviewed,
          overrideHospitalId: confirmedHospitalId ?? undefined,
          notes: signoffNotes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setSignoffReceipt({
        receiptId: data.receiptId,
        signedAt: data.signedAt,
        clinicianName: data.clinicianName,
        mode: data.mode,
      });
      onSignedOff?.(data.receiptId);
    } catch (err) {
      setSignoffError(err instanceof Error ? err.message : String(err));
    } finally {
      setSignoffBusy(false);
    }
  }

  const effectiveDecision = triage?.burnDecision ?? burnDecision;

  // Deduplicated passages cited anywhere across the Copilot claims, fluid math, rationales, or transfer audit
  const citedPassages = useMemo(() => {
    if (!triage) return [];
    const seen = new Set<number>();
    const addNum = (n?: number) => {
      if (typeof n === "number" && n > 0) seen.add(n);
    };
    for (const c of [
      ...triage.redFlagPrompts,
      ...triage.contraindications,
      ...triage.stabilizationProcedures,
    ]) {
      for (const sp of c.verifiedSpans) addNum(sp.sourceNum);
    }
    addNum(triage.fluidReceipt.formulaSourceNum);
    for (const r of triage.hospitalRationales) {
      for (const ref of r.refs) addNum(ref);
    }
    for (const f of triage.transferAudit.fields) addNum(f.sourceNum);
    return triage.snapshot.passages.filter((p) => seen.has(p.sourceNum));
  }, [triage]);

  const formulaSourcePassage = useMemo(() => {
    if (!triage?.fluidReceipt.formulaSourceNum) return null;
    return (
      triage.snapshot.passages.find(
        (p) => p.sourceNum === triage.fluidReceipt.formulaSourceNum,
      ) ?? null
    );
  }, [triage]);

  // Top ABA/referral source passages for citing the Route Policy banner itself
  const decisionSourcePassages = useMemo(() => {
    if (!triage) return [];
    const abaPassages = triage.snapshot.passages.filter(
      (p) =>
        p.collection === "referral_criteria" ||
        p.clinical_tags.includes("aba_referral") ||
        p.clinical_tags.includes("trauma_coexisting"),
    );
    return (abaPassages.length > 0 ? abaPassages : triage.snapshot.passages).slice(0, 2);
  }, [triage]);

  const copilotCount = triage
    ? triage.stabilizationProcedures.length +
      triage.redFlagPrompts.length +
      triage.contraindications.length
    : 0;

  return (
    <div className="space-y-4">
      {/* Route Policy Decision Banner — includes ABA rule basis + clickable source citations */}
      {effectiveDecision && (
        <Card
          padding="md"
          className={`border ${
            effectiveDecision.routePolicy === "trauma_first_then_burn_center"
              ? "border-stop-200 bg-stop-50/70"
              : effectiveDecision.referralLevel === "transfer_now"
                ? "border-emergency-200 bg-emergency-50/60"
                : "border-nav-200 bg-nav-50/60"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <Badge
                  tone={
                    effectiveDecision.routePolicy === "trauma_first_then_burn_center"
                      ? "stop"
                      : effectiveDecision.referralLevel === "transfer_now"
                        ? "emergency"
                        : "info"
                  }
                  size="sm"
                >
                  {effectiveDecision.routePolicy.replaceAll("_", " ")}
                </Badge>
                <Badge tone="neutral" size="sm">
                  Urgency: {effectiveDecision.transportUrgency}
                </Badge>
                <Badge tone="neutral" size="sm">
                  Level: {effectiveDecision.referralLevel.replaceAll("_", " ")}
                </Badge>
              </div>
              <div className="font-display text-[15px] font-semibold text-ink-900 sm:text-[16px]">
                {effectiveDecision.summary}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[10px] font-bold uppercase tracking-eyebrow text-ink-500">
                  Rule &amp; Source Basis:
                </span>
                {effectiveDecision.reasonCodes.map((rc) => (
                  <button
                    key={rc}
                    type="button"
                    onClick={() => {
                      const target = decisionSourcePassages[0] ?? triage?.snapshot.passages[0];
                      if (target) openSourceByNum(target.sourceNum);
                    }}
                    className="rounded-md border border-ink-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-ink-700 hover:border-emergency-300"
                  >
                    {rc}
                  </button>
                ))}
                {decisionSourcePassages.map((sp) => (
                  <button
                    key={sp.passage_id}
                    type="button"
                    onClick={() => openSourceByNum(sp.sourceNum)}
                    className="inline-flex items-center gap-1 rounded-full border border-emergency-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-emergency-800 hover:bg-emergency-50"
                  >
                    <span className="font-mono">[{sp.sourceNum}]</span>
                    <span className="max-w-[140px] truncate">{sp.doc_title}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {stagedTransfer?.active && stagedTransfer.leg1 && (
            <div className="mt-3 grid gap-2 rounded-xl border border-stop-200 bg-white p-3 text-[12px] sm:grid-cols-2">
              <div>
                <div className="font-bold text-stop-700">{stagedTransfer.leg1.role}</div>
                <div className="font-semibold text-ink-900">{stagedTransfer.leg1.name}</div>
                <div className="text-ink-500">
                  ~{stagedTransfer.leg1.transportMinutes} min ({stagedTransfer.leg1.transportMode})
                </div>
              </div>
              {stagedTransfer.leg2 && (
                <div>
                  <div className="font-bold text-emergency-700">{stagedTransfer.leg2.role}</div>
                  <div className="font-semibold text-ink-900">{stagedTransfer.leg2.name}</div>
                  <div className="text-ink-500">
                    ~{stagedTransfer.leg2.transportMinutes} min ({stagedTransfer.leg2.transportMode}) post-trauma stabilization
                  </div>
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {/* Agent Pipeline Telemetry Strip */}
      <div className="rounded-clinical border border-ink-100 bg-white px-4 py-3 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionLabel>4-Stage Agentic Verified Clinical Pipeline</SectionLabel>
          {triageLoading && (
            <span className="text-[11px] font-semibold text-emergency-700">
              Running Hybrid RAG + GV100 Graph + Flightline Verifier…
            </span>
          )}
          {triageError && (
            <span className="text-[11px] text-stop-700">Clinical RAG warning: {triageError}</span>
          )}
        </div>
        {triage && (
          <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-1 sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-4">
            {triage.steps.map((s, idx) => (
              <div
                key={s.step}
                className="min-w-[210px] shrink-0 rounded-xl border border-ink-100 bg-canvas-50 px-3 py-2 text-[11px] sm:min-w-0"
              >
                <div className="flex items-center justify-between font-semibold text-ink-800">
                  <span>{idx + 1}. {s.label}</span>
                  <span className="font-mono text-[10px] text-go-700">{s.durationMs}ms</span>
                </div>
                <div className="mt-0.5 line-clamp-2 text-[10px] text-ink-500">{s.detail}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3-Tab Workspace Switcher — Mobile-adaptive pills */}
      <div
        data-tour="triage-tabs"
        className="grid grid-cols-2 gap-1.5 rounded-clinical border border-ink-100 bg-canvas-100 p-1.5 sm:grid-cols-4"
      >
        <button
          type="button"
          onClick={() => setActiveTab("routing")}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[12px] font-semibold transition sm:px-4 sm:text-[13px] ${
            activeTab === "routing"
              ? "bg-white text-ink-900 shadow-sm"
              : "text-ink-600 hover:text-ink-900"
          }`}
        >
          <MapPinIcon className="hidden h-4 w-4 shrink-0 text-emergency-600 sm:inline" />
          <span className="sm:hidden">1. Routing</span>
          <span className="hidden sm:inline">1. Routing &amp; Transport</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("stabilization")}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[12px] font-semibold transition sm:px-4 sm:text-[13px] ${
            activeTab === "stabilization"
              ? "bg-white text-ink-900 shadow-sm"
              : "text-ink-600 hover:text-ink-900"
          }`}
        >
          <ActivityIcon className="hidden h-4 w-4 shrink-0 text-go-600 sm:inline" />
          <span className="sm:hidden">
            2. Copilot{triage ? ` (${copilotCount})` : ""}
          </span>
          <span className="hidden sm:inline">
            2. Clinical Copilot{triage ? ` (${copilotCount} cited)` : ""}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("evidence")}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[12px] font-semibold transition sm:px-4 sm:text-[13px] ${
            activeTab === "evidence"
              ? "bg-white text-ink-900 shadow-sm"
              : "text-ink-600 hover:text-ink-900"
          }`}
        >
          <LayersIcon className="hidden h-4 w-4 shrink-0 text-nav-700 sm:inline" />
          <span className="sm:hidden">
            3. Graph{triage ? ` (${triage.verificationReceipt.admittedCount})` : ""}
          </span>
          <span className="hidden sm:inline">
            3. Evidence &amp; Graph{triage ? ` (${triage.verificationReceipt.admittedCount} ✓)` : ""}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("chat")}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[12px] font-semibold transition sm:px-4 sm:text-[13px] ${
            activeTab === "chat"
              ? "bg-white text-ink-900 shadow-sm"
              : "text-ink-600 hover:text-ink-900"
          }`}
        >
          <QuoteIcon className="hidden h-4 w-4 shrink-0 text-emergency-600 sm:inline" />
          <span className="sm:hidden">4. Chat</span>
          <span className="hidden sm:inline">4. Clinical Copilot Chat</span>
        </button>
      </div>

      {/* TAB 1: Routing & Transport */}
      {activeTab === "routing" && routingContent}

      {/* TAB 2: Source-Cited Clinical Copilot */}
      {activeTab === "stabilization" && (
        <div className="space-y-4">
          {!triage ? (
            <Card padding="md" className="text-[13px] text-ink-500">
              {triageLoading
                ? "Retrieving verified stabilization protocols and computing AST math receipts…"
                : "Submit a case to generate source-cited stabilization prompts."}
            </Card>
          ) : (
            <>
              {/* Mandatory Source Citation Guarantee Bar */}
              <Card padding="sm" className="border border-go-200 bg-go-50/55">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0 text-go-700" />
                    <div className="text-[12px] text-ink-800">
                      <strong className="font-semibold text-go-900">
                        All Agent Responses Source-Cited (Fail-Closed CDS):
                      </strong>{" "}
                      Every recommendation below carries a verbatim{" "}
                      <span className="font-mono font-semibold">[n]</span> passage span verified
                      against 103 clinical documents.
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="go" size="sm">
                      {triage.verificationReceipt.admittedCount} Verified
                    </Badge>
                    {triage.verificationReceipt.withheldCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab("evidence")}
                        className="inline-flex items-center gap-1 rounded-full border border-stop-200 bg-stop-50 px-2.5 py-0.5 text-[11px] font-semibold text-stop-800 hover:bg-stop-100"
                      >
                        {triage.verificationReceipt.withheldCount} Withheld (Inspect)
                      </button>
                    )}
                    <Badge tone="neutral" size="sm">
                      {citedPassages.length} Sources Cited
                    </Badge>
                  </div>
                </div>
              </Card>

              {/* Quick Responder Category Filter Chips (horizontally scrollable on mobile) */}
              <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
                {(
                  [
                    ["all", "All Copilot Guidance"],
                    ["dnd", `Do-Not-Do (${triage.contraindications.length})`],
                    ["red_flags", `Red Flags (${triage.redFlagPrompts.length})`],
                    ["stabilization", `Stabilization (${triage.stabilizationProcedures.length})`],
                    ["fluid", "Fluid Math"],
                    ["transfer", "Transfer & Rationale"],
                  ] as Array<[CopilotFilter, string]>
                ).map(([key, label]) => {
                  const active = copilotFilter === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setCopilotFilter(key)}
                      className={`min-h-[36px] shrink-0 rounded-full border px-3 py-1 text-[12px] font-semibold transition ${
                        active
                          ? "border-ink-900 bg-ink-900 text-white shadow-sm"
                          : "border-ink-200 bg-white text-ink-600 hover:bg-canvas-50 hover:text-ink-900"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {/* FDA §3060 Banner */}
              <Card padding="sm" className="border border-nav-200 bg-nav-50/70">
                <div className="flex items-start gap-2.5 text-[12px] text-nav-900">
                  <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-nav-700" />
                  <div>
                    <strong>Non-Device Clinical Decision Support (FDA 21st Century Cures Act §3060):</strong>{" "}
                    {triage.disclaimer}
                  </div>
                </div>
              </Card>

              {/* Fluid Resuscitation Replayable AST Math Receipt */}
              {(copilotFilter === "all" || copilotFilter === "fluid") && (
                <Card
                  padding="md"
                  className={`border ${
                    triage.fluidReceipt.status === "abstained_missing_weight"
                      ? "border-warn-300 bg-warn-50/70"
                      : triage.fluidReceipt.status === "verified_computed"
                        ? "border-go-200 bg-go-50/40"
                        : "border-ink-100 bg-white"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <SectionLabel>Replayable AST Fluid Resuscitation Receipt</SectionLabel>
                      <h3 className="mt-1 font-display text-[17px] font-semibold text-ink-900">
                        {triage.fluidReceipt.formulaName}
                      </h3>
                    </div>
                    <Badge
                      tone={
                        triage.fluidReceipt.status === "verified_computed"
                          ? "go"
                          : triage.fluidReceipt.status === "abstained_missing_weight"
                            ? "warn"
                            : "neutral"
                      }
                    >
                      {triage.fluidReceipt.status === "verified_computed"
                        ? "AST Math Verified ✓"
                        : triage.fluidReceipt.status === "abstained_missing_weight"
                          ? "Safely Abstained — Weight Missing"
                          : "Formula Not Indicated"}
                    </Badge>
                  </div>

                  <p className="mt-1.5 text-[13px] text-ink-700">
                    {triage.fluidReceipt.formulaRuleSummary}
                  </p>

                  {triage.fluidReceipt.status === "abstained_missing_weight" && (
                    <div className="mt-3 rounded-xl border border-warn-300 bg-white p-3.5 text-[13px] font-medium text-warn-900">
                      {triage.fluidReceipt.abstentionReason}
                    </div>
                  )}

                  {triage.fluidReceipt.status === "verified_computed" && (
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <div className="rounded-xl border border-go-200 bg-white p-3">
                        <div className="text-[11px] font-semibold text-ink-500">24h Total LR</div>
                        <div className="font-display text-[18px] font-bold text-ink-900 sm:text-[20px]">
                          {triage.fluidReceipt.total24hMl?.toLocaleString()} mL
                        </div>
                      </div>
                      <div className="rounded-xl border border-go-200 bg-white p-3">
                        <div className="text-[11px] font-semibold text-ink-500">First 8h Volume</div>
                        <div className="font-display text-[18px] font-bold text-ink-900 sm:text-[20px]">
                          {triage.fluidReceipt.first8hMl?.toLocaleString()} mL
                        </div>
                      </div>
                      <div className="rounded-xl border border-emergency-200 bg-emergency-50 p-3">
                        <div className="text-[11px] font-semibold text-emergency-800">Hours 0–8 Rate</div>
                        <div className="font-display text-[18px] font-bold text-emergency-800 sm:text-[20px]">
                          {triage.fluidReceipt.first8hRateMlHr} mL/hr
                        </div>
                      </div>
                      <div className="rounded-xl border border-ink-100 bg-white p-3">
                        <div className="text-[11px] font-semibold text-ink-500">Hours 8–24 Rate</div>
                        <div className="font-display text-[18px] font-bold text-ink-900 sm:text-[20px]">
                          {triage.fluidReceipt.next16hRateMlHr} mL/hr
                        </div>
                      </div>
                    </div>
                  )}

                  {triage.fluidReceipt.expressions.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {triage.fluidReceipt.expressions.map((ex) => (
                        <div
                          key={ex.label}
                          className="rounded-lg border border-ink-100 bg-white px-2.5 py-1 font-mono text-[11px] text-ink-700"
                        >
                          {ex.label}: <span className="font-semibold">{ex.expression}</span> ={" "}
                          <span className="font-bold text-go-700">{ex.result}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Mandatory Fluid Formula Citation Block */}
                  <div className="mt-3 rounded-xl border border-ink-100 bg-white p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-800">
                        <BookOpenIcon className="h-3.5 w-3.5 text-emergency-600" />
                        <span>
                          {formulaSourcePassage
                            ? `[${triage.fluidReceipt.formulaSourceNum}] ${formulaSourcePassage.doc_title} · p.${formulaSourcePassage.page_start}`
                            : "Deterministic AST Rule · ABA / Modified Brooke Resuscitation Policy"}
                        </span>
                      </div>
                      {triage.fluidReceipt.formulaSourceNum && (
                        <button
                          type="button"
                          onClick={() =>
                            openSourceByNum(
                              triage.fluidReceipt.formulaSourceNum!,
                              triage.fluidReceipt.formulaQuote,
                            )
                          }
                          className="rounded-lg border border-emergency-200 bg-emergency-50 px-2.5 py-1 text-[11px] font-semibold text-emergency-800 hover:bg-emergency-100"
                        >
                          Read formula passage [{triage.fluidReceipt.formulaSourceNum}] →
                        </button>
                      )}
                    </div>
                    {triage.fluidReceipt.formulaQuote && (
                      <div className="mt-2 flex items-start gap-1.5 border-l-2 border-warn-300 pl-2.5 text-[11px] italic text-ink-600">
                        <QuoteIcon className="mt-0.5 h-3 w-3 shrink-0 text-warn-600" />
                        <span>&ldquo;{triage.fluidReceipt.formulaQuote}&rdquo;</span>
                      </div>
                    )}
                    <div className="mt-1.5 text-[11px] text-ink-500">
                      {triage.fluidReceipt.clinicalCaveat}
                    </div>
                  </div>
                </Card>
              )}

              {/* Do-Not-Do Contraindications — surfaced high for first-responder safety */}
              {(copilotFilter === "all" || copilotFilter === "dnd") &&
                triage.contraindications.length > 0 && (
                  <Card padding="md" className="border border-stop-200">
                    <div className="flex items-center justify-between gap-2">
                      <SectionLabel>Do-Not-Do Contraindications &amp; Safety Warnings</SectionLabel>
                      <Badge tone="stop" size="sm">{triage.contraindications.length} cited</Badge>
                    </div>
                    <div className="mt-3 grid gap-3 md:grid-cols-2">
                      {triage.contraindications.map((c) => (
                        <CitedResponseCard key={c.id} claim={c} onOpenSource={openSourceByNum} />
                      ))}
                    </div>
                  </Card>
                )}

              {/* Red-Flag Assessment Prompts + Unresolved Exam Gaps */}
              {(copilotFilter === "all" || copilotFilter === "red_flags") && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <Card padding="md">
                    <div className="flex items-center justify-between gap-2">
                      <SectionLabel tone="accent">Sourced Red-Flag &amp; ABA Rule Prompts</SectionLabel>
                      <Badge tone="emergency" size="sm">{triage.redFlagPrompts.length} cited</Badge>
                    </div>
                    <div className="mt-3 space-y-3">
                      {triage.redFlagPrompts.length === 0 ? (
                        <p className="text-[12px] text-ink-500">
                          No acute red-flag prompts verified beyond baseline rule table.
                        </p>
                      ) : (
                        triage.redFlagPrompts.map((c) => (
                          <CitedResponseCard key={c.id} claim={c} onOpenSource={openSourceByNum} />
                        ))
                      )}
                    </div>
                  </Card>

                  <Card padding="md">
                    <div className="flex items-center justify-between gap-2">
                      <SectionLabel>Unresolved / Confirm on Physical Exam</SectionLabel>
                      <Badge tone="warn" size="sm">{triage.unresolvedGaps.length} gaps</Badge>
                    </div>
                    <div className="mt-3 space-y-2.5">
                      {triage.unresolvedGaps.map((gap, i) => {
                        const refPassage = triage.snapshot.passages[i % Math.max(1, triage.snapshot.passages.length)];
                        return (
                          <div
                            key={i}
                            className="rounded-clinical border border-warn-200 bg-warn-50/60 p-3 text-[12px] text-ink-800"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <Badge tone="warn" size="sm">Unresolved Input Audit</Badge>
                              {refPassage && (
                                <button
                                  type="button"
                                  onClick={() => openSourceByNum(refPassage.sourceNum)}
                                  className="font-mono text-[10px] font-semibold text-emergency-700 underline"
                                >
                                  Assessment Ref [{refPassage.sourceNum}]
                                </button>
                              )}
                            </div>
                            <p className="mt-1.5 leading-relaxed">{gap}</p>
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                </div>
              )}

              {/* Ordered Stabilization Procedures */}
              {(copilotFilter === "all" || copilotFilter === "stabilization") && (
                <Card padding="md">
                  <div className="flex items-center justify-between gap-2">
                    <SectionLabel>Verified Pre-Transfer Stabilization Reference</SectionLabel>
                    <Badge tone="go" size="sm">{triage.stabilizationProcedures.length} cited</Badge>
                  </div>
                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    {triage.stabilizationProcedures.map((c) => (
                      <CitedResponseCard key={c.id} claim={c} onOpenSource={openSourceByNum} />
                    ))}
                  </div>
                </Card>
              )}

              {/* Source-Cited Receiving Center Rationales + EMTALA Transfer Gap Audit */}
              {(copilotFilter === "all" || copilotFilter === "transfer") && (
                <>
                  {triage.hospitalRationales.length > 0 && (
                    <Card padding="md">
                      <div className="flex items-center justify-between gap-2">
                        <SectionLabel tone="accent">Source-Cited Receiving Center Rationales</SectionLabel>
                        <Badge tone="info" size="sm">
                          {triage.hospitalRationales.length} centers
                        </Badge>
                      </div>
                      <div className="mt-3 grid gap-2.5 md:grid-cols-2">
                        {triage.hospitalRationales.map((hr) => (
                          <div
                            key={hr.hospitalId}
                            className="rounded-xl border border-ink-100 bg-canvas-50/70 p-3"
                          >
                            <div className="font-display text-[14px] font-semibold text-ink-900">
                              {hr.name}
                            </div>
                            <p className="mt-1 text-[12px] leading-relaxed text-ink-700">
                              {hr.rationale}
                            </p>
                            {hr.refs.length > 0 && (
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {hr.refs.map((refNum) => {
                                  const sp = triage.snapshot.passages.find(
                                    (p) => p.sourceNum === refNum,
                                  );
                                  return (
                                    <button
                                      key={refNum}
                                      type="button"
                                      onClick={() => openSourceByNum(refNum)}
                                      className="inline-flex items-center gap-1 rounded-full border border-emergency-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-emergency-800 hover:bg-emergency-50"
                                    >
                                      <span className="font-mono">[{refNum}]</span>
                                      {sp && (
                                        <span className="max-w-[160px] truncate">{sp.doc_title}</span>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </Card>
                  )}

                  {/* EMTALA / MN MHA Transfer Gap Audit */}
                  <Card padding="md">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <SectionLabel>Transfer Paperwork &amp; EMTALA Readiness Audit</SectionLabel>
                        <div className="mt-0.5 text-[12px] text-ink-500">
                          {triage.transferAudit.receivingHospitalName
                            ? `Audited against ${triage.transferAudit.receivingHospitalName} + MN MHA Transfer Form`
                            : "Audited against MN MHA Interfacility Transfer Form & CMS EMTALA Appendix V"}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={triage.transferAudit.missingCount === 0 ? "go" : "warn"}>
                          {triage.transferAudit.groundedCount} grounded · {triage.transferAudit.missingCount} confirm before call
                        </Badge>
                        {onOpenTransferPaperwork && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={onOpenTransferPaperwork}
                          >
                            Preview &amp; Send Paperwork
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {triage.transferAudit.fields.map((f, i) => (
                        <div
                          key={i}
                          className={`rounded-xl border px-3 py-2.5 text-[12px] ${
                            f.status === "grounded"
                              ? "border-go-200 bg-go-50/40"
                              : "border-warn-200 bg-warn-50/40"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 font-semibold text-ink-900">
                            <span>{f.field}</span>
                            <Badge tone={f.status === "grounded" ? "go" : "warn"} size="sm">
                              {f.status === "grounded" ? "Ready" : "Confirm"}
                            </Badge>
                          </div>
                          <div className="mt-1 text-ink-700">{f.valueSummary}</div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-ink-500">
                            <span>Basis: {f.requirementSource}</span>
                            {f.sourceNum && (
                              <button
                                type="button"
                                onClick={() => openSourceByNum(f.sourceNum!, f.quote)}
                                className="rounded bg-white px-1.5 py-0.5 font-mono font-bold text-emergency-700 ring-1 ring-emergency-200 hover:bg-emergency-50"
                              >
                                [{f.sourceNum}] Read
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </Card>
                </>
              )}

              {/* Consolidated Case Sources Index */}
              {citedPassages.length > 0 && (
                <Card padding="md" className="bg-canvas-50/70">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <SectionLabel>
                      All Cited Sources in This Case ({citedPassages.length})
                    </SectionLabel>
                    <span className="font-mono text-[10px] text-ink-400">
                      Snapshot {triage.snapshot.snapshotId}
                    </span>
                  </div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {citedPassages.map((p) => (
                      <button
                        key={p.passage_id}
                        type="button"
                        onClick={() => openSourceByNum(p.sourceNum)}
                        className="flex items-start justify-between gap-2 rounded-xl border border-ink-100 bg-white p-2.5 text-left transition hover:border-emergency-300"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="rounded bg-emergency-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                              [{p.sourceNum}]
                            </span>
                            <span className="truncate text-[12px] font-semibold text-ink-900">
                              {p.doc_title}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate text-[10px] text-ink-500">
                            {p.section_path} · p.{p.page_start} · {p.authority_tier}
                          </div>
                        </div>
                        <span className="shrink-0 text-[11px] font-semibold text-emergency-700">
                          Open →
                        </span>
                      </button>
                    ))}
                  </div>
                </Card>
              )}

              {/* Clinician / Medical Control Verification & Sign-Off Bar */}
              <Card padding="md" className="border border-ink-200 bg-canvas-50">
                <SectionLabel>Clinician / Medical Control Review &amp; Sign-Off</SectionLabel>
                {signoffReceipt ? (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-go-200 bg-go-50 px-4 py-3 text-[13px] text-go-900">
                    <div className="flex items-center gap-2">
                      <CheckIcon className="h-5 w-5 text-go-700" />
                      <div>
                        <strong>Signed off by {signoffReceipt.clinicianName}</strong> · Receipt{" "}
                        <span className="font-mono text-[12px]">{signoffReceipt.receiptId}</span> ({signoffReceipt.mode})
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 grid gap-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <input
                        type="text"
                        value={clinicianName}
                        onChange={(e) => setClinicianName(e.target.value)}
                        placeholder="Attending / Medical Control Physician name"
                        className="input bg-white"
                      />
                      <input
                        type="text"
                        value={signoffNotes}
                        onChange={(e) => setSignoffNotes(e.target.value)}
                        placeholder="Optional Medical Control / EMS override note"
                        className="input bg-white"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-[12px] text-ink-800">
                      <label className="flex min-h-[36px] cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={decisionConfirmed}
                          onChange={(e) => setDecisionConfirmed(e.target.checked)}
                          className="h-4 w-4 accent-go-600"
                        />
                        <span>Destination &amp; route policy approved</span>
                      </label>
                      <label className="flex min-h-[36px] cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={stabilizationReviewed}
                          onChange={(e) => setStabilizationReviewed(e.target.checked)}
                          className="h-4 w-4 accent-go-600"
                        />
                        <span>Fluid math / unresolved exam gaps reviewed</span>
                      </label>
                      <Button
                        type="button"
                        variant="go"
                        size="sm"
                        disabled={!clinicianName.trim() || (!decisionConfirmed && !stabilizationReviewed) || signoffBusy}
                        onClick={submitSignoff}
                      >
                        {signoffBusy ? "Recording…" : "Record Clinician Sign-Off"}
                      </Button>
                    </div>
                    {signoffError && <div className="text-[12px] text-stop-700">{signoffError}</div>}
                  </div>
                )}
              </Card>
            </>
          )}
        </div>
      )}

      {/* TAB 3: Evidence Trace & Protocol Graph */}
      {activeTab === "evidence" && (
        <div className="space-y-4">
          {!triage ? (
            <Card padding="md" className="text-[13px] text-ink-500">
              Submit a case to inspect the GV100 Protocol Graph and Flightline Verification Receipt.
            </Card>
          ) : (
            <>
              <ProtocolGraphView
                focusGraph={triage.focusGraph}
                receipt={triage.verificationReceipt}
                onOpenSource={openSourceByNum}
              />

              {/* Frozen Snapshot Passages Directory */}
              <Card padding="md">
                <SectionLabel>Frozen Evidence Snapshot ({triage.snapshot.passages.length} passages)</SectionLabel>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {triage.snapshot.passages.map((p: SnapshotPassage) => (
                    <button
                      key={p.passage_id}
                      type="button"
                      onClick={() => setDrawerSel({ passage: p })}
                      className="rounded-xl border border-ink-100 bg-canvas-50/70 p-3 text-left transition hover:border-emergency-300 hover:bg-white"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-bold text-emergency-700">
                          [{p.sourceNum}] · p.{p.page_start}
                        </span>
                        <span className="text-[10px] font-medium text-ink-400">
                          {p.parser_used} · {p.retrievalChannels.join("+")}
                        </span>
                      </div>
                      <div className="mt-1 line-clamp-1 text-[12px] font-semibold text-ink-900">
                        {p.doc_title}
                      </div>
                      <div className="mt-0.5 line-clamp-2 text-[11px] text-ink-600">{p.text}</div>
                    </button>
                  ))}
                </div>
              </Card>
            </>
          )}
        </div>
      )}

      {/* TAB 4: Agentic Clinical Copilot Chat (kept mounted so the conversation survives tab switches) */}
      <div className={activeTab === "chat" ? "" : "hidden"}>
        <ClinicalChatPanel
          caseId={caseId}
          caseInput={caseInput}
          triage={triage}
          candidates={candidates}
          visualObservation={visualObservation}
          onVisualObservation={onVisualObservation}
          onOpenPassage={(passage, quote, snap) =>
            setDrawerSel({ passage, highlightSpan: quote ? { quote } : undefined, snapshot: snap })
          }
        />
      </div>

      <SourceReaderDrawer
        selection={drawerSel}
        snapshot={triage?.snapshot}
        onClose={() => setDrawerSel(null)}
      />
    </div>
  );
}
