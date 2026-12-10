"use client";

import type { VerifiedClaim, VerifiedSpan } from "@triaggent/clinical-rag/types";
import { AlertIcon, Badge, BookOpenIcon, QuoteIcon } from "../components/ui";

export const EPISTEMIC_TONE: Record<
  string,
  "go" | "warn" | "stop" | "info" | "neutral" | "emergency"
> = {
  "Intake Fact": "neutral",
  "Published Rule": "info",
  "Protocol Procedure": "go",
  "Facility Requirement": "emergency",
  "Contraindication": "stop",
  "Unresolved / Verify": "warn",
  "Visual Observation (Unconfirmed — Verify on Exam)": "warn",
};

const ACCENT_BORDER: Record<string, string> = {
  "Intake Fact": "border-l-ink-400",
  "Published Rule": "border-l-nav-600",
  "Protocol Procedure": "border-l-go-600",
  "Facility Requirement": "border-l-emergency-600",
  "Contraindication": "border-l-stop-600",
  "Unresolved / Verify": "border-l-warn-600",
  "Visual Observation (Unconfirmed — Verify on Exam)": "border-l-warn-600",
};

export function CitationSourcesFooter({
  spans,
  onOpenSource,
  compact = false,
}: {
  spans: VerifiedSpan[];
  onOpenSource: (sourceNum: number, quote?: string) => void;
  compact?: boolean;
}) {
  if (spans.length === 0) return null;

  return (
    <div className="mt-3 rounded-xl border border-ink-100 bg-canvas-50/90 p-2.5 dark:border-[#26303d] dark:bg-[#0d1117] sm:p-3">
      <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-eyebrow text-ink-500 dark:text-[#838d97]">
        <BookOpenIcon className="h-3.5 w-3.5 text-emergency-600" />
        <span>Cited {spans.length === 1 ? "Source" : `Sources (${spans.length})`} · Verbatim Corpus Span</span>
      </div>
      <div className="space-y-2">
        {spans.map((sp, idx) => (
          <div
            key={`${sp.passageId}_${idx}`}
            className="rounded-lg border border-ink-100 bg-white p-2.5 shadow-sm dark:border-[#26303d] dark:bg-[#151b24]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center rounded-md bg-emergency-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                  [{sp.sourceNum}]
                </span>
                <span className="truncate text-[12px] font-semibold text-ink-900 dark:text-[#eef2f6]">
                  {sp.docTitle}
                </span>
                <span className="rounded bg-ink-50 px-1.5 py-0.5 font-mono text-[10px] text-ink-600 dark:bg-[#1e293b] dark:text-[#cbd5e1]">
                  p.{sp.pageStart}
                </span>
                {sp.authorityTier && (
                  <span className="hidden rounded bg-nav-50 px-1.5 py-0.5 text-[10px] font-medium text-nav-700 dark:bg-nav-900/40 dark:text-nav-100 sm:inline">
                    {sp.authorityTier}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => onOpenSource(sp.sourceNum, sp.quote)}
                className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border border-emergency-200 bg-emergency-50 px-2.5 py-1 text-[11px] font-semibold text-emergency-800 transition hover:bg-emergency-100 dark:border-emergency-700/60 dark:bg-emergency-800/30 dark:text-emergency-100 dark:hover:bg-emergency-800/50"
              >
                <span>Read passage</span>
                <span aria-hidden>→</span>
              </button>
            </div>
            {!compact && sp.quote && (
              <div className="mt-2 flex items-start gap-1.5 border-l-2 border-warn-300 pl-2.5 text-[11px] italic leading-relaxed text-ink-600 dark:border-warn-600 dark:text-[#94a3b8]">
                <QuoteIcon className="mt-0.5 h-3 w-3 shrink-0 text-warn-600" />
                <span className="line-clamp-3">&ldquo;{sp.quote}&rdquo;</span>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CitedResponseCard({
  claim,
  onOpenSource,
}: {
  claim: VerifiedClaim;
  onOpenSource: (sourceNum: number, quote?: string) => void;
}) {
  // Fail-closed invariant: never present a claim as clinical guidance
  // if it was withheld or has zero verified verbatim source spans.
  const missingCitation = claim.status === "withheld" || claim.verifiedSpans.length === 0;
  if (missingCitation) {
    return (
      <div className="rounded-clinical border border-stop-200 bg-stop-50/70 p-4 dark:border-stop-700/60 dark:bg-stop-800/20">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge tone="stop" size="sm" icon={<AlertIcon className="h-3 w-3" />}>
            Withheld by Verification Gate
          </Badge>
          <span className="font-mono text-[10px] text-stop-700 dark:text-stop-100">Fail-Closed · No Verbatim Span</span>
        </div>
        <div className="mt-2 font-display text-[14px] font-semibold text-stop-900 dark:text-stop-100">
          {claim.title}
        </div>
        <p className="mt-1 text-[12px] leading-relaxed text-stop-800 dark:text-[#cbd5e1]">
          {claim.withholdReason ??
            "Statement lacked an exact verbatim character-offset match in the verified clinical corpus and was withheld."}
        </p>
      </div>
    );
  }

  const isDnd = claim.epistemicKind === "Contraindication";

  return (
    <div
      className={`rounded-clinical border border-l-4 p-4 shadow-sm ${ACCENT_BORDER[claim.epistemicKind] ?? "border-l-ink-400"
        } ${isDnd
          ? "border-stop-200 bg-stop-50/60 dark:border-stop-700/60 dark:bg-stop-800/20"
          : "border-ink-100 bg-white dark:border-[#26303d] dark:bg-[#131820]"
        }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={EPISTEMIC_TONE[claim.epistemicKind] ?? "neutral"} size="sm">
            {claim.epistemicKind}
          </Badge>
          {claim.condition && (
            <Badge tone="neutral" size="sm">If: {claim.condition}</Badge>
          )}
        </div>
        <span className="rounded-md bg-go-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-go-800 dark:bg-go-800/30 dark:text-go-100">
          {claim.auditMethod === "granite_isolated_quote_audit"
            ? "Granite Quote Audit ✓"
            : "Exact Span Verified ✓"}
        </span>
      </div>

      <div className="mt-2.5 font-display text-[15px] font-semibold leading-snug text-ink-900 dark:text-[#eef2f6]">
        {claim.title}
      </div>
      <p className="mt-1 text-[13px] leading-relaxed text-ink-700 dark:text-[#cbd5e1]">{claim.text}</p>

      <CitationSourcesFooter spans={claim.verifiedSpans} onOpenSource={onOpenSource} />
    </div>
  );
}
