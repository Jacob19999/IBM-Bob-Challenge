"use client";

import type { SnapshotPassage } from "@triaggent/clinical-rag/types";
import { shortSourceTitle } from "@triaggent/clinical-rag/text-utils";

// Renders a conversational answer: paragraphs of prose whose [n] markers
// become small clickable citation chips that open the cited passage.

export function citedSourceNums(text: string, extra: number[] = []): number[] {
  const seen: number[] = [];
  for (const m of text.matchAll(/\[(\d+)\]/g)) {
    const n = Number(m[1]);
    if (!seen.includes(n)) seen.push(n);
  }
  for (const n of extra) if (!seen.includes(n)) seen.push(n);
  return seen;
}

export function CitationChip({
  num,
  passage,
  onOpen,
}: {
  num: number;
  passage?: SnapshotPassage;
  onOpen?: (num: number) => void;
}) {
  const label = passage ? `${shortSourceTitle(passage.doc_title)}, p.${passage.page_start}` : `Source ${num}`;
  return (
    <button
      type="button"
      onClick={() => onOpen?.(num)}
      title={label}
      aria-label={`Open source ${num}: ${label}`}
      className="mx-[1px] inline-flex h-[18px] min-w-[18px] translate-y-[-1px] items-center justify-center rounded-md bg-nav-50 px-1 align-middle font-mono text-[10px] font-semibold leading-none text-nav-700 ring-1 ring-inset ring-nav-200 transition hover:bg-nav-100 hover:text-nav-900 dark:bg-nav-900/40 dark:text-nav-100 dark:ring-nav-700/60 dark:hover:bg-nav-900/70"
    >
      {num}
    </button>
  );
}

function renderInline(text: string, passages: SnapshotPassage[], onOpen?: (num: number) => void) {
  const parts = text.split(/(\[\d+\])/g);
  return parts.map((part, i) => {
    const m = part.match(/^\[(\d+)\]$/);
    if (m) {
      const n = Number(m[1]);
      return <CitationChip key={i} num={n} passage={passages.find((p) => p.sourceNum === n)} onOpen={onOpen} />;
    }
    return <span key={i}>{part}</span>;
  });
}

export function ChatAnswerText({
  text,
  passages,
  onOpenSource,
}: {
  text: string;
  passages: SnapshotPassage[];
  onOpenSource?: (num: number) => void;
}) {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  return (
    <div className="space-y-2.5">
      {paragraphs.map((p, i) => {
        const lines = p.split("\n");
        if (lines.length > 1 && lines.slice(1).every((l) => /^\s*[•-]\s/.test(l))) {
          return (
            <div key={i} className="space-y-1">
              <p>{renderInline(lines[0]!, passages, onOpenSource)}</p>
              <ul className="list-disc space-y-1 pl-5">
                {lines.slice(1).map((l, j) => (
                  <li key={j}>{renderInline(l.replace(/^\s*[•-]\s/, ""), passages, onOpenSource)}</li>
                ))}
              </ul>
            </div>
          );
        }
        return <p key={i}>{renderInline(p.replace(/\n/g, " "), passages, onOpenSource)}</p>;
      })}
    </div>
  );
}

export function SourcePills({
  nums,
  passages,
  onOpenSource,
}: {
  nums: number[];
  passages: SnapshotPassage[];
  onOpenSource: (num: number) => void;
}) {
  const items = nums
    .map((n) => ({ n, p: passages.find((x) => x.sourceNum === n) }))
    .filter((x): x is { n: number; p: SnapshotPassage } => Boolean(x.p));
  if (items.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map(({ n, p }) => (
        <button
          key={n}
          type="button"
          onClick={() => onOpenSource(n)}
          className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-ink-200 bg-white py-0.5 pl-0.5 pr-2.5 text-[11px] text-ink-700 transition hover:border-nav-300 hover:bg-nav-50 dark:border-[#26303d] dark:bg-[#131820] dark:text-[#cbd5e1] dark:hover:border-nav-500/60 dark:hover:bg-[#1a2230]"
          title={`${p.doc_title} (p.${p.page_start})`}
        >
          <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-nav-50 px-1 font-mono text-[10px] font-semibold text-nav-700 dark:bg-nav-900/50 dark:text-nav-100">
            {n}
          </span>
          <span className="truncate">
            {shortSourceTitle(p.doc_title)} · p.{p.page_start}
          </span>
        </button>
      ))}
    </div>
  );
}
