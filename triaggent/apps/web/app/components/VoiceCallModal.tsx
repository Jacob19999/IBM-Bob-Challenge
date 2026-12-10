"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AgenticChatResponse,
  BurnVisualObservation,
  ClinicalTriageBundle,
  SnapshotPassage,
} from "@triaggent/clinical-rag/types";
import type { CaseInput } from "@triaggent/shared";
import { Badge, Button, CloseIcon, PhoneIcon, QuoteIcon } from "./ui";
import { speak, stopSpeaking } from "./speech";

// Hands-free responder consultation. Browser mode (Web Speech API) always
// works with zero Retell keys: transcript → /api/chat (voice style) → spoken
// answer via /api/voice/tts or speechSynthesis. Every spoken answer is either
// grounded in verified [n] spans / AST math or an explicit abstention.

type CallStatus = "connecting" | "idle" | "listening" | "thinking" | "speaking" | "abstained" | "ended";

interface Turn {
  id: string;
  speaker: "responder" | "rag";
  text: string;
  abstained?: boolean;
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
  thinking: "Searching Corpus & Verifying…",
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

  const recRef = useRef<Recognition | null>(null);
  const historyRef = useRef<Array<{ role: "user" | "assistant"; content: string }>>([]);
  const busyRef = useRef(false);
  const handsFreeRef = useRef(false);
  const mutedRef = useRef(false);
  const startedAt = useRef<number>(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  handsFreeRef.current = handsFree;
  mutedRef.current = muted;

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
        setTurns((t) => [...t, { id: `a${Date.now()}`, speaker: "rag", text: spoken, abstained: json.abstained }]);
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
            : json.reason ?? "Browser hands-free RAG voice session",
        );
      } catch {
        if (!cancelled) setModeNote("Browser hands-free RAG voice session");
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
  }, [turns, interim]);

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
      aria-label="Live RAG voice call"
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-900/50 backdrop-blur-[2px] sm:items-center"
      onClick={endCall}
    >
      <div
        className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:max-w-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-ink-100 bg-canvas-50 px-4 py-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={STATUS_TONE[status]} size="sm">{STATUS_LABEL[status]}</Badge>
              <span className="font-mono text-[12px] text-ink-500">{mm}:{ss}</span>
            </div>
            <div className="font-display text-[15px] font-semibold text-ink-900">Live RAG Voice Call</div>
            <div className="text-[11px] text-ink-500">{modeNote}</div>
          </div>
          <button type="button" onClick={endCall} aria-label="End call" className="rounded-lg p-1.5 text-ink-500 hover:bg-ink-100">
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <div ref={scrollRef} className="flex-1 space-y-2 overflow-y-auto p-4">
          {turns.length === 0 && (
            <div className="rounded-xl border border-ink-100 bg-canvas-50 p-3 text-[12px] text-ink-600">
              Ask a clinical question out loud, e.g. &ldquo;What fluid rate for this patient?&rdquo; or
              &ldquo;Airway red flags?&rdquo;. Answers are spoken only from verified protocol text or AST math; otherwise
              the agent abstains.
            </div>
          )}
          {turns.map((t) => (
            <div key={t.id} className={`flex ${t.speaker === "responder" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-3 py-2 text-[13px] leading-relaxed ${
                  t.speaker === "responder"
                    ? "bg-nav-600 text-white"
                    : t.abstained
                      ? "border border-warn-200 bg-warn-50 text-warn-900"
                      : "border border-ink-100 bg-white text-ink-900"
                }`}
              >
                <div className="mb-0.5 text-[10px] font-bold uppercase tracking-eyebrow opacity-70">
                  {t.speaker === "responder" ? "First Responder" : "Triaggent RAG"}
                </div>
                {t.text}
              </div>
            </div>
          ))}
          {interim && (
            <div className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl bg-nav-100 px-3 py-2 text-[13px] italic text-nav-900">{interim}</div>
            </div>
          )}
        </div>

        {citations.length > 0 && (
          <div className="border-t border-ink-100 bg-canvas-50 px-4 py-2">
            <div className="text-[10px] font-bold uppercase tracking-eyebrow text-ink-500">Verified citations spoken this call</div>
            <div className="mt-1.5 flex max-h-20 flex-wrap gap-1.5 overflow-y-auto">
              {citations.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => onOpenSource?.(c.passage, c.quote)}
                  className="inline-flex items-center gap-1 rounded-full border border-emergency-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-emergency-800 hover:bg-emergency-50"
                >
                  <QuoteIcon className="h-3 w-3" />
                  <span className="font-mono">[{c.sourceNum}]</span>
                  <span className="max-w-[160px] truncate">{c.docTitle}</span>
                  <span className="text-ink-400">p.{c.pageStart}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-2 border-t border-ink-100 px-4 py-3" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
          {micError && <div className="text-[11px] text-stop-700">{micError}</div>}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => (status === "listening" ? recRef.current?.stop() : startListening())}
              disabled={status === "thinking" || muted}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 text-[13px] font-semibold text-white transition disabled:opacity-50 ${
                status === "listening" ? "bg-go-600 hover:bg-go-700" : "bg-emergency-600 hover:bg-emergency-700"
              }`}
            >
              <PhoneIcon className="h-4 w-4" />
              {status === "listening" ? "Done speaking" : "Tap to talk"}
            </button>
            <label className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-700">
              <input type="checkbox" checked={handsFree} onChange={(e) => setHandsFree(e.target.checked)} />
              Continuous hands-free
            </label>
            <button
              type="button"
              onClick={() => {
                setMuted((m) => !m);
                stopListening();
              }}
              className="inline-flex min-h-[36px] items-center rounded-xl border border-ink-200 bg-white px-3 text-[12px] font-semibold text-ink-700 hover:bg-ink-50"
            >
              {muted ? "Unmute" : "Mute mic"}
            </button>
            <button
              type="button"
              onClick={() => stopSpeaking()}
              className="inline-flex min-h-[36px] items-center rounded-xl border border-ink-200 bg-white px-3 text-[12px] font-semibold text-ink-700 hover:bg-ink-50"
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
              className="min-h-[40px] flex-1 rounded-xl border border-ink-200 px-3 text-[13px] focus:border-nav-400 focus:outline-none"
            />
            <Button type="submit" variant="primary" size="md" disabled={status === "thinking"}>
              Ask
            </Button>
          </form>
          <div className="text-[10px] text-ink-400">
            Clinical decision support only — not a diagnosis. Verify with your medical director and local protocol.
          </div>
        </div>
      </div>
    </div>
  );
}
