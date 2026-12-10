"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  CorpusDocumentsResult,
  CorpusPassage,
  GraphOverview,
  ManifestDocument,
  PassageDetail,
} from "@triaggent/clinical-rag/types";
import { edgeKeyOf, formatTierShort, getEdgeMeta } from "./knowledge-theme";

interface DocPassageRow {
  passage_id: string;
  section_path: string;
  page_start: number;
  word_count: number;
  edgeCount?: number;
  neighborCount?: number;
}

export function CorpusDeskOverlay({
  overview,
  onOpenPassage,
  onJumpToGraphConcept,
  onAskAboutPassage,
}: {
  overview: GraphOverview | null;
  onOpenPassage: (passageId: string, quote?: string) => void;
  onJumpToGraphConcept: (conceptIdOrLabel: string) => void;
  onAskAboutPassage: (passage: CorpusPassage) => void;
}) {
  const [docs, setDocs] = useState<ManifestDocument[]>([]);
  const [total, setTotal] = useState(0);
  const [collection, setCollection] = useState("");
  const [parser, setParser] = useState("");
  const [tag, setTag] = useState("");
  const [q, setQ] = useState("");
  const [selectedDoc, setSelectedDoc] = useState<{
    document: ManifestDocument | null;
    passages: DocPassageRow[];
  } | null>(null);
  const [detail, setDetail] = useState<PassageDetail | null>(null);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDocs = useCallback(async () => {
    setLoadingDocs(true);
    setError(null);
    const p = new URLSearchParams();
    if (collection) p.set("collection", collection);
    if (parser) p.set("parser", parser);
    if (tag) p.set("tag", tag);
    if (q.trim()) p.set("q", q.trim());
    try {
      const res = await fetch(`/api/knowledge/documents?${p.toString()}`);
      const json = (await res.json()) as CorpusDocumentsResult & { error?: string };
      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
      setDocs(json.documents);
      setTotal(json.total);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingDocs(false);
    }
  }, [collection, parser, tag, q]);

  useEffect(() => {
    void loadDocs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collection, parser, tag]);

  async function openDoc(docId: string) {
    setDetail(null);
    setError(null);
    try {
      const res = await fetch(`/api/knowledge/documents?docId=${encodeURIComponent(docId)}`);
      const json = (await res.json()) as {
        document: ManifestDocument | null;
        passages: DocPassageRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
      setSelectedDoc(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function openPassageDetail(passageId: string) {
    setError(null);
    try {
      const res = await fetch(`/api/knowledge/passages/${encodeURIComponent(passageId)}`);
      const json = (await res.json()) as PassageDetail & { error?: string };
      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
      setDetail(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="h-full w-full overflow-y-auto bg-canvas text-ink-900 dark:bg-[#0b0f14] dark:text-[#e9ecf0]">
      <div className="mx-auto max-w-[1380px] space-y-5 px-4 py-6 sm:px-8 sm:py-8">
        {/* Heading */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-t-[3px] border-emergency-500 pt-4 dark:border-[#e8ab68]">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.09em] text-ink-400 dark:text-[#838d97]">
              Verified Clinical Corpus Desk
            </div>
            <h2 className="mt-1 font-display text-[26px] font-semibold leading-tight text-ink-900 dark:text-[#e9ecf0] sm:text-[32px]">
              103-Document Corpus &amp; Passage Inspector
            </h2>
            <p className="mt-1 max-w-2xl text-[13px] text-ink-600 dark:text-[#b4bcc5]">
              Filter guidelines, inspect verbatim passages, trace extracted GV100 triples, and jump directly back to
              the interactive graph or Clinical Agent.
            </p>
          </div>
          {overview && (
            <div className="flex gap-4 font-mono text-[12px] text-ink-600 dark:text-[#b4bcc5]">
              <div>
                <div className="text-[18px] font-semibold text-emergency-600 dark:text-[#e8ab68]">{overview.documentCount}</div>
                <div className="text-[10px] text-ink-400 dark:text-[#838d97]">DOCUMENTS</div>
              </div>
              <div>
                <div className="text-[18px] font-semibold text-nav-700 dark:text-[#6ba9ed]">
                  {overview.passageCount.toLocaleString()}
                </div>
                <div className="text-[10px] text-ink-400 dark:text-[#838d97]">PASSAGES</div>
              </div>
            </div>
          )}
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-end gap-2.5 rounded-2xl border border-ink-200 bg-white p-3.5 shadow-card dark:border-[#272d34] dark:bg-[#14181d]">
          <label className="flex flex-col gap-1 font-mono text-[10.5px] text-ink-500 dark:text-[#838d97]">
            COLLECTION
            <select
              value={collection}
              onChange={(e) => setCollection(e.target.value)}
              className="h-9 rounded-lg border border-ink-200 bg-canvas-50 px-2.5 text-[12.5px] text-ink-900 dark:border-[#272d34] dark:bg-[#1a1e24] dark:text-[#e9ecf0]"
            >
              <option value="">All collections</option>
              {overview &&
                Object.keys(overview.collections).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 font-mono text-[10.5px] text-ink-500 dark:text-[#838d97]">
            PARSER
            <select
              value={parser}
              onChange={(e) => setParser(e.target.value)}
              className="h-9 rounded-lg border border-ink-200 bg-canvas-50 px-2.5 text-[12.5px] text-ink-900 dark:border-[#272d34] dark:bg-[#1a1e24] dark:text-[#e9ecf0]"
            >
              <option value="">All parsers</option>
              {overview &&
                Object.keys(overview.parsers).map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 font-mono text-[10.5px] text-ink-500 dark:text-[#838d97]">
            CLINICAL TAG
            <select
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              className="h-9 rounded-lg border border-ink-200 bg-canvas-50 px-2.5 text-[12.5px] text-ink-900 dark:border-[#272d34] dark:bg-[#1a1e24] dark:text-[#e9ecf0]"
            >
              <option value="">All tags</option>
              {overview &&
                Object.entries(overview.clinicalTagCounts)
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 40)
                  .map(([t]) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
            </select>
          </label>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadDocs();
            }}
            className="flex min-w-[220px] flex-1 items-end gap-2"
          >
            <label className="flex flex-1 flex-col gap-1 font-mono text-[10.5px] text-ink-500 dark:text-[#838d97]">
              TITLE OR PUBLISHER
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search corpus documents…"
                className="h-9 w-full rounded-lg border border-ink-200 bg-canvas-50 px-3 text-[12.5px] text-ink-900 placeholder:text-ink-400 dark:border-[#272d34] dark:bg-[#1a1e24] dark:text-[#e9ecf0] dark:placeholder:text-[#838d97]"
              />
            </label>
            <button
              type="submit"
              disabled={loadingDocs}
              className="h-9 rounded-lg bg-ink-900 px-4 text-[12px] font-semibold text-white hover:bg-ink-700 disabled:opacity-50 dark:bg-[#e9ecf0] dark:text-[#0d0f12] dark:hover:bg-white"
            >
              Search
            </button>
          </form>
        </div>

        {error && <div className="text-[12px] text-stop-700 dark:text-[#f87171]">{error}</div>}

        {/* Split Corpus Grid */}
        <div className="grid gap-4 lg:grid-cols-[1.05fr_1fr]">
          {/* Document List */}
          <div className="rounded-2xl border border-ink-200 bg-white p-3 shadow-card dark:border-[#272d34] dark:bg-[#14181d]">
            <div className="mb-2 flex items-center justify-between font-mono text-[11px] text-ink-400 dark:text-[#838d97]">
              <span>{total} MATCHING DOCUMENTS</span>
              {loadingDocs && <span>Refreshing…</span>}
            </div>
            <div className="max-h-[640px] divide-y divide-ink-100 overflow-y-auto rounded-xl border border-ink-200 bg-canvas-50 dark:divide-[#1d2228] dark:border-[#272d34] dark:bg-[#111418]">
              {docs.map((d) => {
                const active = selectedDoc?.document?.doc_id === d.doc_id;
                return (
                  <button
                    key={d.doc_id}
                    type="button"
                    onClick={() => void openDoc(d.doc_id)}
                    className={`block w-full px-3.5 py-2.5 text-left transition ${
                      active
                        ? "border-l-2 border-l-emergency-500 bg-white dark:border-l-[#e8ab68] dark:bg-[#232931]"
                        : "hover:bg-white/80 dark:hover:bg-[#1a1e24]"
                    }`}
                  >
                    <div className="text-[13px] font-semibold text-ink-900 dark:text-[#e9ecf0]">{d.title}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10.5px] text-ink-400 dark:text-[#838d97]">
                      {d.publisher && <span className="text-ink-600 dark:text-[#b4bcc5]">{d.publisher} ·</span>}
                      <span>{d.collection}</span>
                      <span>·</span>
                      <span>{formatTierShort(d.authority_tier)}</span>
                      <span>·</span>
                      <span>{d.parser_used}</span>
                      <span>·</span>
                      <span className="text-emergency-600 dark:text-[#ffe9b8]">{d.passage_count} passages</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Document & Passage Reader */}
          <div className="space-y-3 rounded-2xl border border-ink-200 bg-white p-4 shadow-card dark:border-[#272d34] dark:bg-[#14181d]">
            {!selectedDoc && (
              <div className="flex h-64 items-center justify-center text-[13px] text-ink-400 dark:text-[#838d97]">
                Select any document on the left to inspect its passages and graph links.
              </div>
            )}

            {selectedDoc && (
              <>
                <div className="space-y-1 border-b border-ink-100 pb-3 dark:border-[#272d34]">
                  <div className="font-mono text-[10px] uppercase tracking-[0.09em] text-ink-400 dark:text-[#838d97]">
                    {selectedDoc.document?.collection} · {formatTierShort(selectedDoc.document?.authority_tier ?? "")}
                  </div>
                  <h3 className="font-display text-[16px] font-semibold text-ink-900 dark:text-[#e9ecf0]">
                    {selectedDoc.document?.title}
                  </h3>
                  {selectedDoc.document?.source_url && (
                    <a
                      href={selectedDoc.document.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block text-[11.5px] font-medium text-nav-700 hover:underline dark:text-[#8bbded]"
                    >
                      Publisher source ↗
                    </a>
                  )}
                </div>

                <div className="max-h-[220px] space-y-1 overflow-y-auto pr-1">
                  {selectedDoc.passages.map((p) => {
                    const active = detail?.passage.passage_id === p.passage_id;
                    return (
                      <button
                        key={p.passage_id}
                        type="button"
                        onClick={() => void openPassageDetail(p.passage_id)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] transition ${
                          active
                            ? "border border-emergency-300 bg-emergency-50 font-medium text-emergency-800 dark:border-[#ffe9b8]/40 dark:bg-[#232931] dark:text-[#ffe9b8]"
                            : "text-ink-600 hover:bg-canvas-50 hover:text-ink-900 dark:text-[#b4bcc5] dark:hover:bg-[#1a1e24] dark:hover:text-[#e9ecf0]"
                        }`}
                      >
                        <span className="truncate">
                          <span className="mr-1.5 font-mono text-[10.5px] text-ink-400 dark:text-[#838d97]">p.{p.page_start}</span>
                          {p.section_path}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-ink-400 dark:text-[#838d97]">
                          {p.word_count}w{p.edgeCount ? ` · ${p.edgeCount}e` : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {detail && (
              <div className="space-y-3 border-t border-ink-100 pt-3 dark:border-[#272d34]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-[0.09em] text-ink-400 dark:text-[#838d97]">
                    Passage · {detail.passage.passage_id}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => onAskAboutPassage(detail.passage)}
                      className="rounded-md border border-nav-200 bg-nav-50 px-2.5 py-1 text-[11px] font-semibold text-nav-700 hover:bg-nav-100 dark:border-[#3987e5]/50 dark:bg-[#3987e5]/15 dark:text-[#8bbded] dark:hover:bg-[#3987e5]/25"
                    >
                      Ask Agent →
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenPassage(detail.passage.passage_id)}
                      className="rounded-md border border-emergency-200 bg-emergency-50 px-2.5 py-1 text-[11px] font-semibold text-emergency-700 hover:bg-emergency-100/70 dark:border-[#e8ab68]/40 dark:bg-[#1a1e24] dark:text-[#e8ab68] dark:hover:bg-[#232931]"
                    >
                      Full Reader
                    </button>
                  </div>
                </div>

                <div className="max-h-[210px] overflow-y-auto whitespace-pre-wrap rounded-xl border border-ink-200 bg-canvas-50 p-3 text-[12.5px] leading-relaxed text-ink-900 dark:border-[#272d34] dark:bg-[#111418] dark:text-[#e9ecf0]">
                  {detail.passage.text}
                </div>

                {detail.connectedEdges.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="font-mono text-[10px] uppercase tracking-[0.09em] text-ink-400 dark:text-[#838d97]">
                      GV100 triples in this passage · click concept to open in graph
                    </div>
                    <div className="space-y-1">
                      {detail.connectedEdges.slice(0, 8).map((e) => (
                        <div
                          key={edgeKeyOf(e)}
                          className="flex flex-wrap items-center gap-1.5 rounded-lg border border-ink-200 bg-canvas-50 px-2.5 py-1 text-[11px] dark:border-[#272d34] dark:bg-[#1a1e24]"
                        >
                          <button
                            type="button"
                            onClick={() => onJumpToGraphConcept(e.source)}
                            className="font-medium text-ink-900 hover:text-emergency-600 hover:underline dark:text-[#e9ecf0] dark:hover:text-[#ffe9b8]"
                          >
                            {e.source}
                          </button>
                          <span className="font-mono text-[10px]" style={{ color: getEdgeMeta(e.relation).color }}>
                            —{e.relation}→
                          </span>
                          <button
                            type="button"
                            onClick={() => onJumpToGraphConcept(e.target)}
                            className="font-medium text-ink-900 hover:text-emergency-600 hover:underline dark:text-[#e9ecf0] dark:hover:text-[#ffe9b8]"
                          >
                            {e.target}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {detail.semanticNeighbors.length > 0 && (
                  <div className="space-y-1">
                    <div className="font-mono text-[10px] uppercase tracking-[0.09em] text-ink-400 dark:text-[#838d97]">
                      Qwen3-8B semantic neighbors
                    </div>
                    {detail.semanticNeighbors.slice(0, 5).map((n) => (
                      <button
                        key={n.passage.passage_id}
                        type="button"
                        onClick={() => void openPassageDetail(n.passage.passage_id)}
                        className="block w-full truncate rounded-lg px-2 py-1 text-left text-[11.5px] text-nav-700 hover:bg-canvas-50 hover:underline dark:text-[#8bbded] dark:hover:bg-[#1a1e24]"
                      >
                        <span className="font-mono text-ink-400 dark:text-[#838d97]">{n.score.toFixed(2)}</span> · {n.passage.doc_title} —{" "}
                        {n.passage.section_path}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
