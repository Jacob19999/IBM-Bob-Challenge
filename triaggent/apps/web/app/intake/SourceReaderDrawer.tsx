"use client";

import { useEffect, useState } from "react";
import type { CorpusPassage, EvidenceSnapshot, SnapshotPassage, VerifiedSpan } from "@triaggent/clinical-rag/types";
import { useAppExperience } from "../components/AppExperienceProvider";
import { Badge, Button, CheckIcon, CopyIcon, ExternalLinkIcon, SectionLabel } from "../components/ui";

/**
 * A frozen-snapshot passage ([n] citation) or a plain corpus passage (Knowledge
 * Explorer, graph evidence) — the drawer renders both.
 */
export type SourceReaderPassage = CorpusPassage &
  Partial<Pick<SnapshotPassage, "sourceNum" | "retrievalScore" | "retrievalChannels">>;

export interface SourceReaderSelection {
  passage: SourceReaderPassage;
  highlightSpan?: {
    quote: string;
    start?: number;
    end?: number;
  };
  verifiedSpan?: VerifiedSpan;
  /** Snapshot the passage was cited from, when it differs from the drawer's default (chat turns). */
  snapshot?: EvidenceSnapshot | null;
}

export function SourceReaderDrawer({
  selection,
  snapshot,
  theme,
  onClose,
}: {
  selection: SourceReaderSelection | null;
  snapshot?: EvidenceSnapshot | null;
  theme?: "light" | "dark";
  onClose: () => void;
}) {
  const { theme: appTheme } = useAppExperience();
  const dark = (theme ?? appTheme) === "dark";
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [selection?.passage.passage_id, selection?.highlightSpan?.quote]);

  useEffect(() => {
    if (!selection) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [selection, onClose]);

  if (!selection) return null;
  const { passage, highlightSpan } = selection;
  const activeSnapshot = selection.snapshot !== undefined ? selection.snapshot : snapshot ?? null;

  // Highlight exact char offsets when valid, else perform case-insensitive substring fallback
  let renderedText: React.ReactNode = passage.text;
  if (
    highlightSpan &&
    typeof highlightSpan.start === "number" &&
    typeof highlightSpan.end === "number" &&
    highlightSpan.start >= 0 &&
    highlightSpan.end > highlightSpan.start &&
    highlightSpan.end <= passage.text.length
  ) {
    const before = passage.text.slice(0, highlightSpan.start);
    const hit = passage.text.slice(highlightSpan.start, highlightSpan.end);
    const after = passage.text.slice(highlightSpan.end);
    renderedText = (
      <>
        {before}
        <mark
          className={
            dark
              ? "rounded bg-[#ffe9b8]/20 px-1 py-0.5 font-medium text-[#ffe9b8] ring-1 ring-[#ffe9b8]/40"
              : "rounded bg-warn-100 px-1 py-0.5 font-medium text-ink-900 ring-1 ring-warn-300"
          }
        >
          {hit}
        </mark>
        {after}
      </>
    );
  } else if (highlightSpan?.quote) {
    const idx = passage.text.toLowerCase().indexOf(highlightSpan.quote.toLowerCase());
    if (idx >= 0) {
      const before = passage.text.slice(0, idx);
      const hit = passage.text.slice(idx, idx + highlightSpan.quote.length);
      const after = passage.text.slice(idx + highlightSpan.quote.length);
      renderedText = (
        <>
          {before}
          <mark
            className={
              dark
                ? "rounded bg-[#ffe9b8]/20 px-1 py-0.5 font-medium text-[#ffe9b8] ring-1 ring-[#ffe9b8]/40"
                : "rounded bg-warn-100 px-1 py-0.5 font-medium text-ink-900 ring-1 ring-warn-300"
            }
          >
            {hit}
          </mark>
          {after}
        </>
      );
    }
  }

  async function copyCitation() {
    const snippet = highlightSpan?.quote ?? passage.text.slice(0, 200);
    const formatted = `${passage.sourceNum ? `[${passage.sourceNum}] ` : ""}${passage.doc_title} (${passage.section_path}, p.${passage.page_start}): "${snippet}"`;
    try {
      await navigator.clipboard.writeText(formatted);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard permission denied */
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${passage.sourceNum ? `Source ${passage.sourceNum}` : "Corpus passage"}: ${passage.doc_title}`}
      className={`fixed inset-0 z-50 flex justify-end backdrop-blur-[2px] ${dark ? "bg-black/65" : "bg-ink-900/45"}`}
      onClick={onClose}
    >
      <div
        className={`flex h-full w-full flex-col overflow-hidden border-l shadow-2xl sm:max-w-xl ${
          dark ? "border-[#272d34] bg-[#111418] text-[#e9ecf0]" : "border-ink-100 bg-white"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`flex items-start justify-between gap-3 border-b px-4 py-3.5 sm:px-5 sm:py-4 ${
            dark ? "border-[#272d34] bg-[#14181d]" : "border-ink-100 bg-canvas-50"
          }`}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="emergency" size="sm">
                {passage.sourceNum ? <>Source [{passage.sourceNum}]</> : "Corpus passage"}
              </Badge>
              <Badge tone="info" size="sm">Parser: {passage.parser_used}</Badge>
              <Badge tone="neutral" size="sm">{passage.authority_tier}</Badge>
            </div>
            <h3
              className={`mt-2 font-display text-[16px] font-semibold leading-snug sm:text-[17px] ${
                dark ? "text-[#e9ecf0]" : "text-ink-900"
              }`}
            >
              {passage.doc_title}
            </h3>
            <div className={`mt-1 text-[12px] ${dark ? "text-[#838d97]" : "text-ink-500"}`}>
              {passage.section_path} · Page {passage.page_start} · {passage.word_count} words
            </div>
          </div>
          {dark ? (
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 rounded-xl border border-[#272d34] bg-[#1a1e24] px-3.5 py-2 text-[13px] font-semibold text-[#e9ecf0] transition hover:border-[#46515c] hover:bg-[#232931]"
            >
              Close
            </button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={onClose}
              className="shrink-0"
            >
              Close
            </Button>
          )}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {/* Quick citation actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copyCitation}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 text-[12px] font-semibold ${
                dark
                  ? "border-[#272d34] bg-[#1a1e24] text-[#e9ecf0] hover:bg-[#232931]"
                  : "border-ink-200 bg-white text-ink-700 hover:bg-ink-50"
              }`}
            >
              {copied ? (
                <>
                  <CheckIcon className={`h-3.5 w-3.5 ${dark ? "text-[#6ee7b7]" : "text-go-600"}`} />
                  <span className={dark ? "text-[#6ee7b7]" : "text-go-700"}>Citation copied</span>
                </>
              ) : (
                <>
                  <CopyIcon className={`h-3.5 w-3.5 ${dark ? "text-[#838d97]" : "text-ink-500"}`} />
                  <span>Copy citation</span>
                </>
              )}
            </button>
            {passage.source_url && (
              <a
                href={passage.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 text-[12px] font-semibold ${
                  dark
                    ? "border-[#272d34] bg-[#1a1e24] text-[#8bbded] hover:bg-[#232931]"
                    : "border-ink-200 bg-white text-nav-700 hover:bg-nav-50"
                }`}
              >
                <span>Publisher source</span>
                <ExternalLinkIcon className="h-3.5 w-3.5" />
              </a>
            )}
          </div>

          {highlightSpan && (
            <div
              className={`rounded-clinical border p-3.5 ${
                dark ? "border-[#ffe9b8]/35 bg-[#ffe9b8]/10" : "border-warn-200 bg-warn-50"
              }`}
            >
              <SectionLabel className={dark ? "text-[#ffe9b8]" : undefined}>
                Flightline Verified Verbatim Span
              </SectionLabel>
              <blockquote
                className={`mt-1.5 text-[13px] font-medium leading-relaxed ${
                  dark ? "text-[#e9ecf0]" : "text-ink-900"
                }`}
              >
                &ldquo;{highlightSpan.quote}&rdquo;
              </blockquote>
              {typeof highlightSpan.start === "number" && typeof highlightSpan.end === "number" && (
                <div className={`mt-1.5 font-mono text-[11px] ${dark ? "text-[#e8ab68]" : "text-warn-800"}`}>
                  Offsets: passage[{highlightSpan.start}..{highlightSpan.end}] · document[{passage.char_start + highlightSpan.start}..{passage.char_start + highlightSpan.end}]
                </div>
              )}
            </div>
          )}

          <div>
            <SectionLabel className={dark ? "text-[#838d97]" : undefined}>
              {activeSnapshot ? "Frozen Snapshot Passage Text" : "Verbatim Corpus Passage Text"}
            </SectionLabel>
            <div
              className={`mt-2 whitespace-pre-wrap rounded-clinical border p-4 text-[13px] leading-relaxed ${
                dark
                  ? "border-[#272d34] bg-[#14181d] text-[#e9ecf0]"
                  : "border-ink-100 bg-white text-ink-800"
              }`}
            >
              {renderedText}
            </div>
          </div>

          <div
            className={`rounded-clinical border p-3.5 text-[11px] ${
              dark
                ? "border-[#272d34] bg-[#14181d] text-[#838d97]"
                : "border-ink-100 bg-canvas-50 text-ink-500"
            }`}
            style={{ marginBottom: "env(safe-area-inset-bottom)" }}
          >
            <div>
              <strong className={dark ? "text-[#b4bcc5]" : "text-ink-700"}>Passage ID:</strong>{" "}
              <span className="font-mono">{passage.passage_id}</span>
            </div>
            {passage.retrievalChannels?.length ? (
              <div className="mt-1">
                <strong className={dark ? "text-[#b4bcc5]" : "text-ink-700"}>Retrieval channels:</strong>{" "}
                {passage.retrievalChannels.join(", ")} (score {passage.retrievalScore ?? 0})
              </div>
            ) : null}
            {activeSnapshot ? (
              <div className="mt-1 break-all">
                <strong className={dark ? "text-[#b4bcc5]" : "text-ink-700"}>Snapshot / Corpus SHA-256:</strong>{" "}
                <span className="font-mono">{activeSnapshot.snapshotId} / {activeSnapshot.corpusSha256.slice(0, 16)}…</span>
              </div>
            ) : (
              <div className="mt-1">
                <strong className={dark ? "text-[#b4bcc5]" : "text-ink-700"}>Collection:</strong> {passage.collection}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
