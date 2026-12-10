"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AgenticChatResponse,
  BurnVisualObservation,
  ChatToolName,
  ClinicalTriageBundle,
  SnapshotPassage,
} from "@triaggent/clinical-rag/types";
import type { CaseInput } from "@triaggent/shared";
import { AlertIcon, Badge, Button, ChevronDownIcon, CloseIcon, PhoneIcon, QuoteIcon, SparklesIcon } from "./ui";
import { speak, stopSpeaking } from "./speech";
import { EPISTEMIC_TONE } from "../intake/CitedResponseCard";

// Hands-free responder consultation powered by BurnRoute Agent. Browser mode
// (Web Speech API) always works with zero Retell keys: transcript → /api/chat
// (voice style) → spoken answer via /api/voice/tts or speechSynthesis. Every
// spoken answer is grounded in verified [n] spans, GV100 graph edges, ABA
// rules, or AST math — otherwise an explicit abstention.

type CallStatus = "connecting" | "idle" | "listening" | "thinking" | "speaking" | "abstained" | "ended";

interface Turn {
  id: string;
  speaker: "responder" | "rag";
  text: string;
  abstained?: boolean;
  response?: AgenticChatResponse;
}

interface CitationPill {
  key: string;
  sourceNum: number;
  docTitle: string;
  pageStart: number;
  quote: string;
  passage: SnapshotPassage;
}

// Minimal Web Speech API typings (not in lib.dom).
interface RecognitionResultEvent {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}
interface Recognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => Recognition;

function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const STATUS_LABEL: Record<CallStatus, string> = {
  connecting: "Connecting…",
  idle: "Ready — tap the mic or type",
  listening: "Listening…",
  thinking: "Thinking · Planning tools & querying graph…",
  speaking: "Speaking…",
  abstained: "Abstained — no verified evidence",
  ended: "Call ended",
};

const STATUS_TONE: Record<CallStatus, "go" | "warn" | "stop" | "info" | "neutral" | "emergency"> = {
  connecting: "neutral",
  idle: "neutral",
  listening: "go",
  thinking: "info",
  speaking: "emergency",
  abstained: "warn",
  ended: "neutral",
};

const TOOL_LABEL: Record<ChatToolName, string> = {
  search_clinical_corpus: "Search Clinical Corpus",
  traverse_knowledge_graph: "Traverse GV100 Knowledge Graph",
  compute_fluid_resuscitation: "Compute Fluid Resuscitation (AST)",
  evaluate_aba_routing_rules: "Evaluate ABA Routing Rules",
  inspect_active_case_and_hospitals: "Inspect Active Case & Hospitals",
  inspect_passage_context: "Inspect Passage Context",
};

const THINKING_STAGES = [
  "Parsing clinical parameters & intent",
  "Executing tools (Corpus · GV100 Graph · ABA Rules · AST Fluid Math)",
  "Retrieving GV100 graph edges & verbatim passages",
  "Running Flightline exact-span verification gate",
];

function AgentReasoningTrace({
  response,
  defaultOpen,
  onOpenSource,
}: {
  response: AgenticChatResponse;
  defaultOpen: boolean;
  onOpenSource?: (passage: SnapshotPassage, quote?: string) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const graphEdges =
    response.snapshot.activeGraphEdges.length > 0 ? response.snapshot.activeGraphEdges : response.querySubgraph.edges;

  return (
    <div className="mt-2 rounded-xl border border-ink-100 bg-canvas-50 text-[11px] dark:border-[#26303d] dark:bg-[#0d1117]">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left font-semibold text-ink-700 hover:text-ink-900 dark:text-[#cbd5e1] dark:hover:text-[#eef2f6]"
      >
        <span>
          Thinking &amp; Graph Retrieval · {response.toolTraces.length} tools · {graphEdges.length} graph edges ·{" "}
          {response.snapshot.passages.length} passages · {response.elapsedMs} ms
        </span>
        <ChevronDownIcon className={`h-3.5 w-3.5 shrink-0 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="space-y-2 border-t border-ink-100 px-2.5 py-2 text-ink-700 dark:border-[#26303d] dark:text-[#cbd5e1]">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-eyebrow text-ink-500 dark:text-[#838d97]">Thinking &amp; Tool Steps</div>
            <ol className="mt-1 space-y-1">
              {response.toolTraces.map((tr) => (
                <li key={`${tr.step}-${tr.tool}`} className="rounded-lg border border-ink-100 bg-white px-2 py-1 dark:border-[#26303d] dark:bg-[#18202c]">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-semibold text-nav-700 dark:text-nav-500">
                      {tr.step}. {TOOL_LABEL[tr.tool] ?? tr.tool}
                    </span>
                    <span className="font-mono text-[10px] text-ink-400 dark:text-[#838d97]">
                      {tr.plannedBy === "granite_planner" ? "Granite planner" : "Intent rule"} · {tr.durationMs} ms
                    </span>
                  </div>
                  <div className="text-ink-600 dark:text-[#94a3b8]">{tr.summary}</div>
                </li>
              ))}
            </ol>
          </div>

          {(response.matchedNodeIds.length > 0 || graphEdges.length > 0) && (
            <div>
              <div className="text-[10px] font-bold uppercase tracking-eyebrow text-ink-500 dark:text-[#838d97]">
                GV100 Knowledge Graph Retrieval
              </div>
              {response.matchedNodeIds.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {response.matchedNodeIds.slice(0, 8).map((id) => (
                    <span
                      key={id}
                      className="rounded-md border border-nav-200 bg-nav-50 px-1.5 py-0.5 font-mono text-[10px] text-nav-800 dark:border-nav-700/60 dark:bg-nav-900/40 dark:text-nav-100"
                    >
                      {id}
                    </span>
                  ))}
                </div>
              )}
              {graphEdges.length > 0 && (
                <ul className="mt-1.5 space-y-1">
                  {graphEdges.slice(0, 4).map((ed, idx) => {
                    const ev = ed.evidence[0];
                    const passage = ev
                      ? response.snapshot.passages.find((p) => p.passage_id === ev.passage_id)
                      : undefined;
                    return (
                      <li
                        key={`${ed.source}-${ed.relation}-${ed.target}-${idx}`}
                        className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-ink-100 bg-white px-2 py-1 dark:border-[#26303d] dark:bg-[#18202c]"
                      >
                        <span className="min-w-0 text-[11px] text-ink-700 dark:text-[#cbd5e1]">
                          <span className="font-semibold text-ink-900 dark:text-[#eef2f6]">{ed.source}</span>{" "}
                          <span className="rounded bg-ink-100 px-1 font-mono text-[10px] text-ink-700 dark:bg-[#232c3b] dark:text-[#cbd5e1]">
                            —[{ed.relation}]→
                          </span>{" "}
                          <span className="font-semibold text-ink-900 dark:text-[#eef2f6]">{ed.target}</span>
                        </span>
                        {passage && onOpenSource && (
                          <button
                            type="button"
                            onClick={() => onOpenSource(passage, ev?.quote)}
                            className="shrink-0 rounded-full border border-emergency-200 bg-emergency-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emergency-800 hover:bg-emergency-100 dark:border-emergency-700/60 dark:bg-emergency-800/30 dark:text-emergency-100 dark:hover:bg-emergency-800/50"
                          >
                            [{passage.sourceNum}]
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          <div className="border-t border-ink-100 pt-1 text-[10px] text-ink-500 dark:border-[#26303d] dark:text-[#838d97]">
            Flightline Gate: {response.verificationReceipt.admittedCount} admitted ·{" "}
            {response.verificationReceipt.withheldCount} withheld · {response.verificationReceipt.spanVerifiedCount}{" "}
            exact spans · {response.verificationReceipt.llmProvider}
          </div>
        </div>
      )}
    </div>
  );
}

export function VoiceCallModal({
  open,
  onClose,
  caseId,
  caseInput,
  triageBundle,
  visualObservation,
  onOpenSource,
}: {
  open: boolean;
  onClose: () => void;
  caseId?: string;
  caseInput?: Partial<CaseInput>;
  triageBundle?: ClinicalTriageBundle | null;
  visualObservation?: BurnVisualObservation | null;
  onOpenSource?: (passage: SnapshotPassage, quote?: string) => void;
}) {
  const [status, setStatus] = useState<CallStatus>("connecting");
  const [modeNote, setModeNote] = useState<string>("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [citations, setCitations] = useState<CitationPill[]>([]);
  const [interim, setInterim] = useState("");
  const [textInput, setTextInput] = useState("");
  const [handsFree, setHandsFree] = useState(false);
  const [muted, setMuted] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [thinkingStage, setThinkingStage] = useState(0);

  const recRef = useRef<Recognition | null>(null);
  const historyRef = useRef<Array<{ role: "user" | "assistant"; content: string }>>([]);
  const busyRef = useRef(false);
  const handsFreeRef = useRef(false);
  const mutedRef = useRef(false);
  const startedAt = useRef<number>(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  handsFreeRef.current = handsFree;
  mutedRef.current = muted;

  useEffect(() => {
    if (status !== "thinking") {
      setThinkingStage(0);
      return;
    }
    const id = window.setInterval(() => {
      setThinkingStage((s) => (s < THINKING_STAGES.length - 1 ? s + 1 : s));
    }, 850);
    return () => window.clearInterval(id);
  }, [status]);

  const stopListening = useCallback(() => {
    recRef.current?.abort();
    recRef.current = null;
    setInterim("");
  }, []);

  const startListening = useCallback(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      setMicError("Speech recognition is not supported in this browser — type your question below.");
      return;
    }
    if (busyRef.current || mutedRef.current) return;
    stopSpeaking();
    stopListening();
    const rec = new Ctor();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = "en-US";
    let finalText = "";
    rec.onresult = (e) => {
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]!;
        if (r.isFinal) finalText += r[0].transcript;
        else live += r[0].transcript;
      }
      setInterim(live || finalText);
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        setMicError("Microphone permission denied — type your question below.");
      }
    };
    rec.onend = () => {
      recRef.current = null;
      setInterim("");
      const q = finalText.trim();
      if (q) void ask(q);
      else setStatus((s) => (s === "listening" ? "idle" : s));
    };
    recRef.current = rec;
    setMicError(null);
    setStatus("listening");
    try {
      rec.start();
    } catch {
      setStatus("idle");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopListening]);

  const ask = useCallback(
    async (question: string) => {
      if (busyRef.current) return;
      busyRef.current = true;
      stopSpeaking();
      setTurns((t) => [...t, { id: `u${Date.now()}`, speaker: "responder", text: question }]);
      setStatus("thinking");
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            message: question,
            history: historyRef.current.slice(-8),
            caseInput,
            caseId,
            triageBundle: triageBundle ?? undefined,
            visualObservation: visualObservation ?? undefined,
            responseStyle: "voice",
          }),
        });
        const json = (await res.json()) as AgenticChatResponse & { error?: string };
        if (!res.ok) throw new Error(json.error ?? `chat ${res.status}`);
        const spoken = json.spokenText ?? json.answer;
        historyRef.current.push({ role: "user", content: question }, { role: "assistant", content: spoken });
        setTurns((t) => [
          ...t,
          { id: `a${Date.now()}`, speaker: "rag", text: spoken, abstained: json.abstained, response: json },
        ]);
        const pills: CitationPill[] = [];
        for (const c of json.claims) {
          for (const s of c.verifiedSpans) {
            const passage = json.snapshot.passages.find((p) => p.sourceNum === s.sourceNum);
            if (passage) {
              pills.push({
                key: `${json.snapshot.snapshotId}-${s.passageId}-${s.start}`,
                sourceNum: s.sourceNum,
                docTitle: s.docTitle,
                pageStart: s.pageStart,
                quote: s.quote,
                passage,
              });
            }
          }
        }
        if (pills.length) {
          setCitations((prev) => {
            const seen = new Set(prev.map((p) => p.key));
            return [...prev, ...pills.filter((p) => !seen.has(p.key))].slice(-24);
          });
        }
        setStatus(json.abstained ? "abstained" : "speaking");
        const handle = await speak(spoken);
        await handle.done;
        setStatus(json.abstained ? "abstained" : "idle");
      } catch (err) {
        const msg = `Connection problem — ${err instanceof Error ? err.message : "request failed"}. Please repeat.`;
        setTurns((t) => [...t, { id: `e${Date.now()}`, speaker: "rag", text: msg, abstained: true }]);
        setStatus("idle");
      } finally {
        busyRef.current = false;
        if (handsFreeRef.current && !mutedRef.current) startListening();
      }
    },
    [caseId, caseInput, triageBundle, visualObservation, startListening],
  );

  // Session setup / teardown
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setStatus("connecting");
    setTurns([]);
    setCitations([]);
    historyRef.current = [];
    startedAt.current = Date.now();
    void (async () => {
      try {
        const res = await fetch("/api/voice/call/session", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ caseId, triageSnapshotId: triageBundle?.snapshot.snapshotId }),
        });
        const json = (await res.json()) as { mode: string; reason?: string; callId?: string };
        if (cancelled) return;
        setModeNote(
          json.mode === "retell_web_call"
            ? `Retell clinical agent session ${json.callId ?? ""} provisioned; this panel runs the browser hands-free channel.`
            : json.reason ?? "BurnRoute Agent — browser hands-free voice & graph-RAG session",
        );
      } catch {
        if (!cancelled) setModeNote("BurnRoute Agent — browser hands-free voice & graph-RAG session");
      }
      if (!cancelled) setStatus("idle");
    })();
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - startedAt.current) / 1000)), 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      stopListening();
      stopSpeaking();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [turns, interim, status]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const mm = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const ss = String(elapsed % 60).padStart(2, "0");
  const lastAssistantId = [...turns].reverse().find((x) => x.speaker === "rag" && x.response)?.id;

  function endCall() {
    stopListening();
    stopSpeaking();
    setStatus("ended");
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="BurnRoute Agent"
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-900/50 backdrop-blur-[2px] dark:bg-black/70 sm:items-center"
      onClick={endCall}
    >
      <div
        className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl dark:border dark:border-[#26303d] dark:bg-[#11161d] sm:max-w-3xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-ink-100 bg-canvas-50 px-4 py-3 dark:border-[#26303d] dark:bg-[#0d1117]">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={STATUS_TONE[status]} size="sm">{STATUS_LABEL[status]}</Badge>
              <span className="font-mono text-[12px] text-ink-500 dark:text-[#838d97]">{mm}:{ss}</span>
            </div>
            <div className="font-display text-[15px] font-semibold text-ink-900 dark:text-[#eef2f6]">BurnRoute Agent</div>
            <div className="text-[11px] text-ink-500 dark:text-[#94a3b8]">{modeNote}</div>
          </div>
          <button
            type="button"
            onClick={endCall}
            aria-label="End call"
            className="rounded-lg p-1.5 text-ink-500 hover:bg-ink-100 dark:text-[#94a3b8] dark:hover:bg-[#1f2937] dark:hover:text-[#eef2f6]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-4">
          {turns.length === 0 && status !== "thinking" && (
            <div className="rounded-xl border border-ink-100 bg-canvas-50 p-3 text-[12px] text-ink-600 dark:border-[#26303d] dark:bg-[#151b24] dark:text-[#94a3b8]">
              Ask BurnRoute Agent out loud or type below, e.g. &ldquo;75% TBSA burn in a 17-year-old — what are the next
              steps?&rdquo; or &ldquo;Airway red flags?&rdquo;. Every answer runs multi-tool planning, GV100 graph
              retrieval, ABA routing rules, AST fluid math, and exact-span verification.
            </div>
          )}
          {turns.map((t) => {
            if (t.speaker === "responder") {
              return (
                <div key={t.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl bg-nav-600 px-3 py-2 text-[13px] leading-relaxed text-white">
                    <div className="mb-0.5 text-[10px] font-bold uppercase tracking-eyebrow opacity-70">
                      First Responder
                    </div>
                    {t.text}
                  </div>
                </div>
              );
            }
            const r = t.response;
            const isLatest = t.id === lastAssistantId;
            return (
              <div key={t.id} className="flex justify-start">
                <div
                  className={`w-full max-w-[94%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${t.abstained
                      ? "border border-warn-200 bg-warn-50 text-warn-900 dark:border-warn-700/60 dark:bg-warn-800/20 dark:text-warn-100"
                      : "border border-ink-100 bg-white text-ink-900 shadow-sm dark:border-[#26303d] dark:bg-[#151b24] dark:text-[#eef2f6]"
                    }`}
                >
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-eyebrow text-ink-500 dark:text-[#838d97]">
                        BurnRoute Agent
                      </span>
                      {r && (
                        <>
                          {r.abstained ? (
                            <Badge tone="warn" size="sm">Abstained</Badge>
                          ) : (
                            <Badge tone="go" size="sm">Verified · {r.claims.length} claims</Badge>
                          )}
                          {r.burnDecision?.referralLevel === "transfer_now" && (
                            <Badge tone="emergency" size="sm">ABA Transfer</Badge>
                          )}
                          {r.mathReceipt?.status === "verified_computed" && (
                            <Badge tone="go" size="sm">AST Math Verified</Badge>
                          )}
                          {r.mathReceipt?.status === "abstained_missing_weight" && (
                            <Badge tone="warn" size="sm">Weight Pending</Badge>
                          )}
                        </>
                      )}
                    </div>
                    {r && <span className="font-mono text-[10px] text-ink-400 dark:text-[#838d97]">{r.elapsedMs} ms</span>}
                  </div>

                  {r && (
                    <AgentReasoningTrace
                      response={r}
                      defaultOpen={isLatest}
                      onOpenSource={onOpenSource}
                    />
                  )}

                  {r?.burnDecision && (
                    <div className="mt-2 rounded-xl border border-emergency-200 bg-emergency-50/70 px-2.5 py-2 text-[12px] text-ink-900 dark:border-emergency-700/50 dark:bg-emergency-800/20 dark:text-[#eef2f6]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          tone={r.burnDecision.transportUrgency === "critical" ? "emergency" : "info"}
                          size="sm"
                        >
                          {r.burnDecision.referralLevel.replaceAll("_", " ")} · {r.burnDecision.transportUrgency}
                        </Badge>
                        <span className="text-[11px] font-semibold text-ink-700 dark:text-[#cbd5e1]">
                          {r.burnDecision.preferredFacilityType.replaceAll("_", " ")}
                        </span>
                      </div>
                      <div className="mt-1 text-ink-800 dark:text-[#cbd5e1]">{r.burnDecision.summary}</div>
                    </div>
                  )}

                  {r?.mathReceipt && r.mathReceipt.status !== "not_indicated" && (
                    <div
                      className={`mt-2 rounded-xl border px-2.5 py-2 text-[12px] ${r.mathReceipt.status === "verified_computed"
                          ? "border-go-200 bg-go-50/70 text-ink-900 dark:border-go-700/50 dark:bg-go-800/20 dark:text-go-100"
                          : "border-warn-200 bg-warn-50/80 text-warn-900 dark:border-warn-700/50 dark:bg-warn-800/20 dark:text-warn-100"
                        }`}
                    >
                      {r.mathReceipt.status === "verified_computed" ? (
                        <div>
                          <div className="font-semibold">
                            Fluid Resuscitation: {r.mathReceipt.first8hRateMlHr} mL/hr LR (hours 0–8) ·{" "}
                            {r.mathReceipt.next16hRateMlHr} mL/hr (hours 8–24)
                          </div>
                          <div className="mt-0.5 text-[11px] text-ink-600 dark:text-[#cbd5e1]">{r.mathReceipt.clinicalCaveat}</div>
                        </div>
                      ) : (
                        <div>
                          <div className="flex items-center gap-1 font-semibold">
                            <AlertIcon className="h-3.5 w-3.5" /> Weight Pending — fluid rate withheld
                          </div>
                          <div className="mt-0.5 text-[11px]">{r.mathReceipt.abstentionReason}</div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="mt-2 text-[13px] text-ink-900 dark:text-[#eef2f6]">{t.text}</div>

                  {r && r.claims.length > 0 && (
                    <div className="mt-2.5 space-y-1.5 border-t border-ink-100 pt-2 dark:border-[#26303d]">
                      <div className="text-[10px] font-bold uppercase tracking-eyebrow text-ink-500 dark:text-[#838d97]">
                        Next Steps &amp; Grounded Guidance
                      </div>
                      {r.claims.slice(0, 4).map((c) => (
                        <div key={c.id} className="rounded-lg border border-ink-100 bg-canvas-50/60 px-2.5 py-1.5 text-[12px] dark:border-[#26303d] dark:bg-[#0d1117]">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge tone={EPISTEMIC_TONE[c.epistemicKind] ?? "neutral"} size="sm">
                                {c.epistemicKind}
                              </Badge>
                              <span className="font-semibold text-ink-900 dark:text-[#eef2f6]">{c.title}</span>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {c.verifiedSpans.map((sp, idx) => {
                                const passage = r.snapshot.passages.find((p) => p.sourceNum === sp.sourceNum);
                                return passage && onOpenSource ? (
                                  <button
                                    key={`${sp.passageId}-${idx}`}
                                    type="button"
                                    onClick={() => onOpenSource(passage, sp.quote)}
                                    title={`${sp.docTitle} p.${sp.pageStart}`}
                                    className="rounded-full border border-emergency-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emergency-800 hover:bg-emergency-50 dark:border-emergency-700/60 dark:bg-emergency-800/30 dark:text-emergency-100 dark:hover:bg-emergency-800/50"
                                  >
                                    [{sp.sourceNum}]
                                  </button>
                                ) : null;
                              })}
                            </div>
                          </div>
                          <p className="mt-0.5 text-ink-700 dark:text-[#cbd5e1]">{c.text}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {r && r.followUpPrompts.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {r.followUpPrompts.map((q) => (
                        <button
                          key={q}
                          type="button"
                          disabled={status === "thinking"}
                          onClick={() => void ask(q)}
                          className="rounded-full border border-nav-200 bg-nav-50 px-2.5 py-0.5 text-[11px] font-medium text-nav-800 hover:bg-nav-100 disabled:opacity-50 dark:border-nav-700/60 dark:bg-nav-900/40 dark:text-nav-100 dark:hover:bg-nav-900/60"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          {status === "thinking" && (
            <div className="rounded-2xl border border-nav-200 bg-nav-50/60 px-3.5 py-2.5 text-[12px] text-ink-800 dark:border-nav-700/60 dark:bg-nav-900/25 dark:text-[#eef2f6]">
              <div className="flex items-center gap-1.5 font-semibold text-nav-800 dark:text-nav-100">
                <SparklesIcon className="h-3.5 w-3.5 animate-pulse text-nav-600 dark:text-nav-500" />
                BurnRoute Agent is thinking…
              </div>
              <ul className="mt-1.5 space-y-1">
                {THINKING_STAGES.map((label, idx) => {
                  const done = idx < thinkingStage;
                  const active = idx === thinkingStage;
                  return (
                    <li
                      key={label}
                      className={`flex items-center gap-2 text-[11px] ${done
                          ? "text-go-800 dark:text-go-100"
                          : active
                            ? "font-semibold text-nav-900 dark:text-nav-100"
                            : "text-ink-400 dark:text-[#64748b]"
                        }`}
                    >
                      <span
                        className={`inline-block h-2 w-2 rounded-full ${done ? "bg-go-600 dark:bg-go-500" : active ? "animate-pulse bg-nav-600 dark:bg-nav-500" : "bg-ink-200 dark:bg-[#334155]"
                          }`}
                      />
                      <span>{label}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {interim && (
            <div className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl bg-nav-100 px-3 py-2 text-[13px] italic text-nav-900 dark:bg-nav-900/50 dark:text-nav-100">
                {interim}
              </div>
            </div>
          )}
        </div>

        {citations.length > 0 && (
          <div className="border-t border-ink-100 bg-canvas-50 px-4 py-2 dark:border-[#26303d] dark:bg-[#0d1117]">
            <div className="text-[10px] font-bold uppercase tracking-eyebrow text-ink-500 dark:text-[#838d97]">
              Verified citations spoken this call
            </div>
            <div className="mt-1.5 flex max-h-20 flex-wrap gap-1.5 overflow-y-auto">
              {citations.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => onOpenSource?.(c.passage, c.quote)}
                  className="inline-flex items-center gap-1 rounded-full border border-emergency-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-emergency-800 hover:bg-emergency-50 dark:border-emergency-700/60 dark:bg-[#18202c] dark:text-emergency-100 dark:hover:bg-emergency-800/30"
                >
                  <QuoteIcon className="h-3 w-3" />
                  <span className="font-mono">[{c.sourceNum}]</span>
                  <span className="max-w-[160px] truncate">{c.docTitle}</span>
                  <span className="text-ink-400 dark:text-[#838d97]">p.{c.pageStart}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div
          className="space-y-2 border-t border-ink-100 px-4 py-3 dark:border-[#26303d]"
          style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
        >
          {micError && <div className="text-[11px] text-stop-700 dark:text-stop-500">{micError}</div>}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => (status === "listening" ? recRef.current?.stop() : startListening())}
              disabled={status === "thinking" || muted}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 text-[13px] font-semibold text-white transition disabled:opacity-50 ${status === "listening" ? "bg-go-600 hover:bg-go-700" : "bg-emergency-600 hover:bg-emergency-700"
                }`}
            >
              <PhoneIcon className="h-4 w-4" />
              {status === "listening" ? "Done speaking" : "Tap to talk"}
            </button>
            <label className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-700 dark:text-[#cbd5e1]">
              <input type="checkbox" checked={handsFree} onChange={(e) => setHandsFree(e.target.checked)} />
              Continuous hands-free
            </label>
            <button
              type="button"
              onClick={() => {
                setMuted((m) => !m);
                stopListening();
              }}
              className="inline-flex min-h-[36px] items-center rounded-xl border border-ink-200 bg-white px-3 text-[12px] font-semibold text-ink-700 hover:bg-ink-50 dark:border-[#26303d] dark:bg-[#18202c] dark:text-[#cbd5e1] dark:hover:bg-[#222c3a]"
            >
              {muted ? "Unmute" : "Mute mic"}
            </button>
            <button
              type="button"
              onClick={() => stopSpeaking()}
              className="inline-flex min-h-[36px] items-center rounded-xl border border-ink-200 bg-white px-3 text-[12px] font-semibold text-ink-700 hover:bg-ink-50 dark:border-[#26303d] dark:bg-[#18202c] dark:text-[#cbd5e1] dark:hover:bg-[#222c3a]"
            >
              Stop audio
            </button>
            <Button type="button" variant="secondary" size="md" onClick={endCall} className="ml-auto">
              End call
            </Button>
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const q = textInput.trim();
              if (!q) return;
              setTextInput("");
              void ask(q);
            }}
          >
            <input
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="Or type the question…"
              maxLength={1000}
              className="min-h-[40px] flex-1 rounded-xl border border-ink-200 bg-white px-3 text-[13px] text-ink-900 placeholder:text-ink-400 focus:border-nav-400 focus:outline-none dark:border-[#26303d] dark:bg-[#0d1117] dark:text-[#eef2f6] dark:placeholder:text-[#64748b]"
            />
            <Button type="submit" variant="primary" size="md" disabled={status === "thinking"}>
              Ask
            </Button>
          </form>
          <div className="text-[10px] text-ink-400 dark:text-[#838d97]">
            Clinical decision support only — not a diagnosis. Verify with your medical director and local protocol.
          </div>
        </div>
      </div>
    </div>
  );
}
