"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  EvidenceSnapshot,
  MathReceipt,
  PassageDetail,
  RagVoiceBriefingResult,
} from "@triaggent/clinical-rag/types";
import { Badge, PlayIcon, QuoteIcon } from "../components/ui";
import { browserSpeak, stopSpeaking, type SpeechHandle } from "../components/speech";
import { SourceReaderDrawer, type SourceReaderSelection } from "./SourceReaderDrawer";

export type RagBriefingResponse = RagVoiceBriefingResult & {
  ttsProvider: "elevenlabs" | "browser_speech_synthesis";
  audioBase64: string | null;
  mimeType: string | null;
};

export interface RagBriefingState {
  status: "loading" | "ready" | "error";
  data?: RagBriefingResponse;
  error?: string;
}

export type BriefingMode = "full_rag" | "compact_routing";

export function RagVoicePanel({
  state,
  mode,
  onModeChange,
  triageSnapshot,
  fluidReceipt,
}: {
  state: RagBriefingState | null;
  mode: BriefingMode;
  onModeChange: (m: BriefingMode) => void;
  triageSnapshot?: EvidenceSnapshot | null;
  fluidReceipt?: MathReceipt | null;
}) {
  const [playing, setPlaying] = useState<"idle" | "playing" | "paused">("idle");
  const [activeSentence, setActiveSentence] = useState<number | null>(null);
  const [drawerSel, setDrawerSel] = useState<SourceReaderSelection | null>(null);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const handleRef = useRef<SpeechHandle | null>(null);
  const data = state?.data;

  // A new briefing replaces any in-flight browser narration.
  useEffect(() => {
    handleRef.current?.stop();
    handleRef.current = null;
    setPlaying("idle");
    setActiveSentence(null);
    return () => stopSpeaking();
  }, [data?.script]);

  const audioSrc = useMemo(
    () => (data?.audioBase64 ? `data:${data.mimeType ?? "audio/mpeg"};base64,${data.audioBase64}` : null),
    [data?.audioBase64, data?.mimeType],
  );

  async function openCitation(passageId: string, quote: string) {
    const local = triageSnapshot?.passages.find((p) => p.passage_id === passageId);
    if (local) {
      setDrawerSel({ passage: local, highlightSpan: { quote } });
      return;
    }
    try {
      const res = await fetch(`/api/knowledge/passages/${encodeURIComponent(passageId)}`);
      if (!res.ok) return;
      const detail = (await res.json()) as PassageDetail;
      setDrawerSel({ passage: detail.passage, highlightSpan: { quote }, snapshot: null });
    } catch {
      /* passage lookup failed — leave drawer closed */
    }
  }

  function play() {
    if (!data) return;
    if (playing === "paused") {
      window.speechSynthesis.resume();
      setPlaying("playing");
      return;
    }
    const h = browserSpeak(data.script, { sentences: data.sentences, onSentence: setActiveSentence });
    handleRef.current = h;
    setPlaying("playing");
    void h.done.then(() => {
      if (handleRef.current === h) {
        setPlaying("idle");
        setActiveSentence(null);
      }
    });
  }

  function pause() {
    window.speechSynthesis.pause();
    setPlaying("paused");
  }

  function stop() {
    handleRef.current?.stop();
    handleRef.current = null;
    setPlaying("idle");
    setActiveSentence(null);
  }

  const sourceCount = data ? new Set(data.spokenCitations.map((c) => c.passageId)).size : 0;
  const fluidBadge =
    fluidReceipt?.status === "verified_computed" ? (
      <Badge tone="go" size="sm">AST Math Verified</Badge>
    ) : fluidReceipt?.status === "abstained_missing_weight" ? (
      <Badge tone="warn" size="sm">Weight Pending</Badge>
    ) : null;

  return (
    <div className="space-y-2 rounded-clinical border border-ink-100 bg-white px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emergency-600 text-white">
            <PlayIcon className="h-4 w-4" />
          </div>
          <div>
            <div className="font-display text-[13px] font-semibold text-ink-900">Voice briefing</div>
            <div className="flex flex-wrap gap-1">
              {data && mode === "full_rag" && sourceCount > 0 && (
                <Badge tone="info" size="sm">Verified RAG · {sourceCount} source{sourceCount === 1 ? "" : "s"}</Badge>
              )}
              {data && mode === "compact_routing" && <Badge tone="neutral" size="sm">Routing only</Badge>}
              {fluidBadge}
              {data && !data.numericAuditPassed && <Badge tone="neutral" size="sm">Deterministic script</Badge>}
            </div>
          </div>
        </div>
        <div className="inline-flex rounded-full border border-ink-200 bg-canvas-50 p-0.5 text-[11px] font-semibold">
          {(["full_rag", "compact_routing"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => m !== mode && onModeChange(m)}
              className={`rounded-full px-2.5 py-1 transition ${mode === m ? "bg-white text-ink-900 shadow-sm" : "text-ink-500 hover:text-ink-800"}`}
            >
              {m === "full_rag" ? "Clinical RAG (Full)" : "Routing Only"}
            </button>
          ))}
        </div>
      </div>

      {state?.status === "loading" && (
        <div className="flex items-center gap-1.5 text-[12px] text-ink-500">
          <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-emergency-500" />
          Composing grounded briefing (verified spans + AST math)…
        </div>
      )}
      {state?.status === "error" && (
        <div className="text-[12px] text-stop-700">Briefing failed: {state.error?.slice(0, 160)}</div>
      )}
      {!state && <div className="text-[12px] text-ink-400">Voice briefing will appear after triage completes.</div>}

      {data && (
        <>
          {audioSrc ? (
            <audio controls autoPlay src={audioSrc} className="h-9 w-full" />
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {playing !== "playing" ? (
                <button
                  type="button"
                  onClick={play}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-emergency-600 px-3 text-[12px] font-semibold text-white hover:bg-emergency-700"
                >
                  <PlayIcon className="h-3.5 w-3.5" /> {playing === "paused" ? "Resume" : "Play"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={pause}
                  className="inline-flex min-h-[36px] items-center rounded-xl border border-ink-200 bg-white px-3 text-[12px] font-semibold text-ink-700 hover:bg-ink-50"
                >
                  Pause
                </button>
              )}
              <button
                type="button"
                onClick={stop}
                disabled={playing === "idle"}
                className="inline-flex min-h-[36px] items-center rounded-xl border border-ink-200 bg-white px-3 text-[12px] font-semibold text-ink-700 hover:bg-ink-50 disabled:opacity-40"
              >
                Stop
              </button>
              <span className="text-[11px] text-ink-500">
                Browser speech · ~{data.estimatedSeconds}s · {data.wordCount} words
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setTranscriptOpen((o) => !o)}
            className="text-[11px] font-semibold text-nav-700 hover:underline"
          >
            {transcriptOpen ? "Hide cited transcript" : "Show cited transcript"}
          </button>
          {(transcriptOpen || playing !== "idle") && (
            <ol className="space-y-1.5 rounded-xl bg-canvas-50 p-2.5 text-[12px] leading-relaxed text-ink-800">
              {data.sentences.map((s, i) => {
                const cites = data.spokenCitations.filter((c) => c.sentenceIndex === i);
                return (
                  <li
                    key={`${i}-${s.slice(0, 12)}`}
                    className={`rounded-md px-1.5 py-0.5 transition ${activeSentence === i ? "bg-warn-100 ring-1 ring-warn-300" : ""}`}
                  >
                    {s}
                    {cites.map((c) => (
                      <button
                        key={`${c.passageId}-${c.sourceNum}`}
                        type="button"
                        onClick={() => void openCitation(c.passageId, c.quote)}
                        title={`${c.docTitle}, p.${c.pageStart}`}
                        className="ml-1 inline-flex items-center gap-0.5 rounded-full border border-emergency-200 bg-white px-1.5 py-0 align-middle font-mono text-[10px] font-semibold text-emergency-800 hover:bg-emergency-50"
                      >
                        <QuoteIcon className="h-2.5 w-2.5" />[{c.sourceNum}]
                      </button>
                    ))}
                  </li>
                );
              })}
            </ol>
          )}
        </>
      )}

      <SourceReaderDrawer selection={drawerSel} snapshot={triageSnapshot} onClose={() => setDrawerSel(null)} />
    </div>
  );
}
