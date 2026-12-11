"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  AgenticChatResponse,
  BurnVisualObservation,
  ClinicalTriageBundle,
  EvidenceSnapshot,
  MathReceipt,
  SnapshotPassage,
  VerifiedClaim,
} from "@triaggent/clinical-rag/types";
import type { CaseInput } from "@triaggent/shared";
import {
  AlertIcon,
  ArrowRightIcon,
  Badge,
  Button,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  CopyIcon,
  PhoneIcon,
  QuoteIcon,
  SparklesIcon,
} from "../components/ui";
import { BurnPhotoUploader } from "../components/BurnPhotoUploader";
import { VoiceCallModal } from "../components/VoiceCallModal";
import {
  listenOnce,
  speakChunked,
  spokenFromAnswer,
  stopVoicePlayback,
  unlockAudio,
  type ListenSession,
  type VoicePlayback,
  type VoiceProvider,
} from "../components/voice-mode";
import { CitedResponseCard } from "./CitedResponseCard";
import { ChatAnswerText, SourcePills, citedSourceNums } from "./ChatAnswerText";

// Agentic Clinical Copilot Chat. Every answer is produced by the bounded
// tool-calling agent behind /api/chat and passes the Flightline gate:
// verbatim [n] spans or AST math, otherwise an explicit abstention. Answers
// render as conversational prose with clickable [n] chips; voice mode runs
// the same loop hands-free (ElevenLabs voice when configured).

interface UserTurn {
  id: string;
  role: "user";
  content: string;
  photoPreview?: string;
}
interface AssistantTurn {
  id: string;
  role: "assistant";
  content: string;
  response?: AgenticChatResponse & { visualObservation?: BurnVisualObservation };
  error?: string;
}
type Turn = UserTurn | AssistantTurn;

const MECH_LABEL: Record<string, string> = {
  flame: "Flame",
  scald: "Scald",
  chemical: "Chemical",
  electrical: "Electrical",
  contact: "Contact",
  inhalation: "Inhalation",
  other: "Other",
};

function allCaseMechanisms(caseInput: Partial<CaseInput> | null | undefined): string[] {
  if (!caseInput) return [];
  const raw = [caseInput.mechanism, ...(caseInput.additionalMechanisms ?? [])].filter(
    (m): m is NonNullable<CaseInput["mechanism"]> => Boolean(m),
  );
  return Array.from(new Set(raw));
}

function starterChips(caseInput: Partial<CaseInput> | null | undefined): string[] {
  const mechs = allCaseMechanisms(caseInput);
  const primaryLabel = mechs[0] ? (MECH_LABEL[mechs[0]] ?? mechs[0]).toLowerCase() : "";
  const dndChip = primaryLabel
    ? `What should we NOT apply to this ${primaryLabel} burn?`
    : "What should we NOT apply to this burn?";
  const chips = [
    "Verify LR fluid rate & urine output targets",
    "Airway red flags & intubation thresholds",
    dndChip,
    "Receiving center transfer requirements",
  ];
  const agent = (caseInput?.chemicalAgent ?? "").toLowerCase();
  if (mechs.includes("chemical") && /hf|hydrofluoric/.test(agent)) {
    chips.push("Hydrofluoric acid antidote and calcium gluconate dosing");
  } else if (mechs.includes("chemical")) {
    chips.push("Chemical burn decontamination and irrigation duration");
  }
  if (mechs.includes("electrical")) {
    chips.push("Electrical injury cardiac monitoring and compartment syndrome");
  }
  if (caseInput?.inhalationInjury || mechs.includes("inhalation")) {
    chips.push("Carbon monoxide and cyanide management for inhalation injury");
  }
  if (caseInput?.concomitantTrauma) {
    chips.push("Trauma-first stabilization before burn center transfer");
  }
  return chips.slice(0, 7);
}

export function MathReceiptCompact({
  receipt,
  onOpenSource,
}: {
  receipt: MathReceipt;
  onOpenSource?: (sourceNum: number, quote?: string) => void;
}) {
  if (receipt.status === "not_indicated") return null;
  if (receipt.status === "abstained_missing_weight") {
    return (
      <div className="rounded-xl border border-warn-200 bg-warn-50 p-3 text-[12px] text-warn-900 dark:border-warn-700/60 dark:bg-warn-800/20 dark:text-warn-100">
        <div className="flex items-center gap-1.5 font-semibold">
          <AlertIcon className="h-3.5 w-3.5" /> Weight Pending — fluid rate withheld
        </div>
        <div className="mt-1">{receipt.abstentionReason ?? "Patient weight is required; no default weight is assumed."}</div>
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-go-200 bg-go-50/60 p-3 dark:border-go-700/60 dark:bg-go-800/20">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone="go" size="sm">AST Math Verified</Badge>
        <span className="text-[12px] font-semibold text-ink-900 dark:text-[#eef2f6]">{receipt.formulaName}</span>
        {typeof receipt.formulaSourceNum === "number" && onOpenSource && (
          <button
            type="button"
            onClick={() => onOpenSource(receipt.formulaSourceNum!, receipt.formulaQuote)}
            className="rounded-full border border-emergency-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-emergency-800 hover:bg-emergency-50 dark:border-emergency-700/60 dark:bg-emergency-800/30 dark:text-emergency-100 dark:hover:bg-emergency-800/50"
          >
            [{receipt.formulaSourceNum}]
          </button>
        )}
      </div>
      <div className="mt-2 grid gap-1 font-mono text-[11px] text-ink-800 dark:text-[#cbd5e1]">
        {receipt.expressions.map((e) => (
          <div key={e.label} className="flex flex-wrap justify-between gap-2">
            <span className="text-ink-500 dark:text-[#838d97]">{e.label}</span>
            <span>
              {e.expression} = <strong>{e.result}</strong>
            </span>
          </div>
        ))}
      </div>
      <div className="mt-1.5 text-[11px] text-ink-600 dark:text-[#94a3b8]">{receipt.clinicalCaveat}</div>
    </div>
  );
}

export function ToolTraceAccordion({ response }: { response: AgenticChatResponse }) {
  const [open, setOpen] = useState(false);
  const graphEdges =
    response.snapshot.activeGraphEdges.length > 0 ? response.snapshot.activeGraphEdges : response.querySubgraph.edges;
  const edges = response.querySubgraph.edges.length;
  return (
    <div className="rounded-xl border border-ink-100 bg-canvas-50 dark:border-[#26303d] dark:bg-[#0d1117]">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[11px] font-semibold text-ink-600 dark:text-[#cbd5e1]"
      >
        <span>
          BurnRoute Agent trace · {response.toolTraces.length} tools · {response.snapshot.passages.length} passages ·{" "}
          {edges} graph edges · {response.elapsedMs} ms
        </span>
        <ChevronDownIcon className={`h-3.5 w-3.5 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="space-y-2 border-t border-ink-100 px-3 py-2 text-[11px] text-ink-700 dark:border-[#26303d] dark:text-[#cbd5e1]">
          <ol className="space-y-1">
            {response.toolTraces.map((t) => (
              <li key={`${t.step}-${t.tool}`} className="flex flex-wrap gap-x-2">
                <span className="font-mono font-semibold text-nav-700 dark:text-nav-500">
                  {t.step}. {t.tool}
                </span>
                <span className="text-ink-400 dark:text-[#838d97]">
                  {t.durationMs} ms · {t.plannedBy === "granite_planner" ? "Granite planner" : "intent rule"}
                </span>
                <span className="w-full text-ink-600 dark:text-[#94a3b8]">{t.summary}</span>
              </li>
            ))}
          </ol>
          {(response.matchedNodeIds.length > 0 || graphEdges.length > 0) && (
            <div className="space-y-1 border-t border-ink-100 pt-1.5 dark:border-[#26303d]">
              <div className="text-[10px] font-bold uppercase tracking-eyebrow text-ink-500 dark:text-[#838d97]">
                GV100 Graph Retrieval ({response.matchedNodeIds.length} concepts · {graphEdges.length} edges)
              </div>
              {response.matchedNodeIds.length > 0 && (
                <div className="flex flex-wrap gap-1">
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
                <ul className="space-y-0.5">
                  {graphEdges.slice(0, 4).map((ed, idx) => (
                    <li key={`${ed.source}-${ed.relation}-${ed.target}-${idx}`} className="text-[10px] text-ink-600 dark:text-[#94a3b8]">
                      <span className="font-medium text-ink-800 dark:text-[#eef2f6]">{ed.source}</span>{" "}
                      <span className="rounded bg-ink-100 px-1 font-mono text-[9px] text-ink-700 dark:bg-[#232c3b] dark:text-[#cbd5e1]">{ed.relation}</span>{" "}
                      <span className="font-medium text-ink-800 dark:text-[#eef2f6]">{ed.target}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="border-t border-ink-100 pt-1 text-ink-500 dark:border-[#26303d] dark:text-[#838d97]">
            Gate: {response.verificationReceipt.admittedCount} admitted · {response.verificationReceipt.withheldCount} withheld ·{" "}
            {response.verificationReceipt.spanVerifiedCount} exact spans · LLM {response.verificationReceipt.llmProvider}
          </div>
        </div>
      )}
    </div>
  );
}

export function WithheldAccordion({ claims }: { claims: VerifiedClaim[] }) {
  const [open, setOpen] = useState(false);
  if (claims.length === 0) return null;
  return (
    <div className="rounded-xl border border-stop-100 bg-stop-50/40 dark:border-stop-700/60 dark:bg-stop-800/20">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[11px] font-semibold text-stop-800 dark:text-stop-100"
      >
        <span>Withheld by Safety Gate ({claims.length})</span>
        <ChevronDownIcon className={`h-3.5 w-3.5 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul className="space-y-1.5 border-t border-stop-100 px-3 py-2 text-[11px] dark:border-stop-700/60">
          {claims.map((c) => (
            <li key={c.id}>
              <div className="font-semibold text-stop-900 dark:text-stop-100">{c.title}</div>
              <div className="text-stop-700 dark:text-[#cbd5e1]">{c.withholdReason ?? "No exact verbatim span."}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const THINKING_STAGES = [
  "Planning which tools to use",
  "Searching 103 clinical documents and the graph",
  "Checking every quote against its source",
  "Writing the answer",
];

type VoiceState = "idle" | "listening" | "thinking" | "speaking";

function MicIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  );
}

function SpeakerIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M11 5 6 9H3v6h3l5 4V5z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
    </svg>
  );
}

function StopIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  );
}

function AgentAvatar() {
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emergency-500 to-nav-600 text-white shadow-sm">
      <SparklesIcon className="h-4 w-4" />
    </div>
  );
}

export function ClinicalChatPanel({
  caseId,
  caseInput,
  triage,
  candidates,
  visualObservation,
  onVisualObservation,
  onOpenPassage,
}: {
  caseId?: string;
  caseInput?: Partial<CaseInput> | null;
  triage?: ClinicalTriageBundle | null;
  /** Routing candidates (display data; the server re-sanitizes them). */
  candidates?: ReadonlyArray<unknown>;
  visualObservation?: BurnVisualObservation | null;
  onVisualObservation?: (obs: BurnVisualObservation) => void;
  onOpenPassage: (passage: SnapshotPassage, quote?: string, snapshot?: EvidenceSnapshot) => void;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState(0);
  const [pendingImage, setPendingImage] = useState<{ base64: string; mimeType: "image/jpeg"; previewUrl: string } | null>(null);
  const [uploaderKey, setUploaderKey] = useState(0);
  const [callOpen, setCallOpen] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  // Voice mode
  const [voiceOn, setVoiceOn] = useState(false);
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const [interim, setInterim] = useState("");
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [voiceProvider, setVoiceProvider] = useState<VoiceProvider>("none");

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const turnsRef = useRef<Turn[]>([]);
  const prevCaseIdRef = useRef<string | undefined>(caseId);
  const busyRef = useRef(false);
  const voiceOnRef = useRef(false);
  const listenRef = useRef<ListenSession | null>(null);
  const playbackRef = useRef<VoicePlayback | null>(null);
  const missesRef = useRef(0);
  const micBlockedRef = useRef(false);
  // Voice callbacks outlive the render that created them: read props/state via refs.
  const latest = useRef({ caseId, caseInput, triage, candidates, visualObservation, onVisualObservation, pendingImage });
  latest.current = { caseId, caseInput, triage, candidates, visualObservation, onVisualObservation, pendingImage };
  turnsRef.current = turns;

  const chips = useMemo(() => starterChips(caseInput), [caseInput]);

  useEffect(() => {
    if (caseId && prevCaseIdRef.current && caseId !== prevCaseIdRef.current) {
      setTurns([]);
    }
    if (caseId) prevCaseIdRef.current = caseId;
  }, [caseId]);

  useEffect(() => {
    if (!busy) return;
    setStage(0);
    const t = window.setInterval(() => setStage((s) => Math.min(s + 1, THINKING_STAGES.length - 1)), 1800);
    return () => window.clearInterval(t);
  }, [busy]);

  useEffect(
    () => () => {
      voiceOnRef.current = false;
      listenRef.current?.cancel();
      stopVoicePlayback();
    },
    [],
  );

  const patientSummary = useMemo(() => {
    if (!caseInput) {
      return {
        line: "No active case: general protocol questions",
        badges: [] as Array<{ label: string; tone: "neutral" | "warn" | "stop" | "info" | "go" }>,
      };
    }
    const mechs = allCaseMechanisms(caseInput).map((m) => MECH_LABEL[m] ?? m);
    const popLabel =
      typeof caseInput.ageYears === "number"
        ? caseInput.ageYears < 14
          ? "Pediatric"
          : caseInput.ageYears >= 18
            ? "Adult"
            : "Adolescent"
        : null;
    const line = [
      typeof caseInput.ageYears === "number"
        ? `${popLabel ? `${popLabel} · ` : ""}${caseInput.ageYears} y`
        : null,
      typeof caseInput.tbsaPercent === "number" ? `${caseInput.tbsaPercent}% TBSA` : null,
      mechs.length ? mechs.join(" + ") : null,
      typeof caseInput.weightKg === "number" ? `${caseInput.weightKg} kg` : "Weight pending",
    ]
      .filter(Boolean)
      .join(" · ");

    const badges: Array<{ label: string; tone: "neutral" | "warn" | "stop" | "info" | "go" }> = [];
    if (caseInput.inhalationInjury) badges.push({ label: "Suspected inhalation injury", tone: "stop" });
    if (caseInput.chemicalAgent) badges.push({ label: `Chemical: ${caseInput.chemicalAgent}`, tone: "warn" });
    if (caseInput.electricalVoltage && caseInput.electricalVoltage !== "none") {
      badges.push({ label: `${caseInput.electricalVoltage.replaceAll("_", " ")} voltage`, tone: "warn" });
    }
    if (caseInput.burnDepth && caseInput.burnDepth !== "unknown") {
      badges.push({ label: `Depth: ${caseInput.burnDepth.replaceAll("_", " ")}`, tone: "neutral" });
    }
    if (caseInput.burnRegions?.length) {
      badges.push({
        label: `Regions: ${caseInput.burnRegions.slice(0, 3).map((r) => r.replaceAll("_", " ")).join(", ")}${caseInput.burnRegions.length > 3 ? ` +${caseInput.burnRegions.length - 3}` : ""}`,
        tone: "neutral",
      });
    }
    if (caseInput.concomitantTrauma) {
      badges.push({ label: caseInput.traumaDominant ? "Trauma-dominant" : "Concomitant trauma", tone: "stop" });
    }
    if (caseInput.poorlyControlledPain) {
      badges.push({ label: "Poorly controlled pain", tone: "warn" });
    }
    return { line, badges };
  }, [caseInput]);

  function scrollToEnd() {
    window.setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 60);
  }

  async function speakTurn(turn: AssistantTurn, thenListen: boolean) {
    listenRef.current?.cancel();
    listenRef.current = null;
    const text = spokenFromAnswer(turn.response?.answer ?? turn.content);
    setSpeakingId(turn.id);
    if (voiceOnRef.current) setVoiceState("speaking");
    const pb = speakChunked(text, { onProvider: setVoiceProvider });
    playbackRef.current = pb;
    await pb.done;
    if (playbackRef.current !== pb) return; // interrupted or superseded
    playbackRef.current = null;
    setSpeakingId(null);
    if (voiceOnRef.current) {
      if (thenListen) startListening();
      else setVoiceState("idle");
    }
  }

  function startListening() {
    if (!voiceOnRef.current) return;
    playbackRef.current?.stop();
    playbackRef.current = null;
    setSpeakingId(null);
    setInterim("");
    setVoiceState("listening");
    micBlockedRef.current = false;
    listenRef.current = listenOnce({
      onInterim: setInterim,
      onError: (msg) => {
        setVoiceNote(msg);
        if (/blocked|isn't supported|needs the ElevenLabs/i.test(msg)) micBlockedRef.current = true;
      },
      onFinal: (text) => {
        listenRef.current = null;
        if (!voiceOnRef.current) return;
        if (!text) {
          missesRef.current += 1;
          if (!micBlockedRef.current && missesRef.current < 2) startListening();
          else setVoiceState("idle");
          return;
        }
        missesRef.current = 0;
        setInterim("");
        setVoiceNote(null);
        void send(text);
      },
    });
  }

  function startVoice() {
    unlockAudio();
    voiceOnRef.current = true;
    missesRef.current = 0;
    setVoiceNote(null);
    setVoiceOn(true);
    startListening();
  }

  function endVoice() {
    voiceOnRef.current = false;
    listenRef.current?.cancel();
    listenRef.current = null;
    stopVoicePlayback();
    playbackRef.current = null;
    setVoiceOn(false);
    setVoiceState("idle");
    setInterim("");
    setSpeakingId(null);
  }

  function onOrbTap() {
    if (voiceState === "listening") listenRef.current?.finish();
    else if (voiceState === "speaking" || voiceState === "idle") {
      missesRef.current = 0;
      startListening();
    }
  }

  async function send(text: string) {
    const message = text.trim();
    if (!message || busyRef.current) return;
    listenRef.current?.cancel();
    listenRef.current = null;
    stopVoicePlayback();
    playbackRef.current = null;
    setSpeakingId(null);
    const ctx = latest.current;
    const image = ctx.pendingImage;
    const userTurn: UserTurn = { id: `u${Date.now()}`, role: "user", content: message, photoPreview: image?.previewUrl };
    const history = turnsRef.current
      .filter((t) => t.role === "user" || !(t as AssistantTurn).error)
      .slice(-12)
      .map((t) => ({ role: t.role, content: t.content.slice(0, 4000) }));
    setTurns((t) => [...t, userTurn]);
    setDraft("");
    if (textareaRef.current) textareaRef.current.style.height = "";
    setPendingImage(null);
    setUploaderKey((k) => k + 1);
    busyRef.current = true;
    setBusy(true);
    if (voiceOnRef.current) setVoiceState("thinking");
    scrollToEnd();
    let reply: AssistantTurn;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          message,
          history,
          caseInput: ctx.caseInput ?? undefined,
          caseId: ctx.caseId,
          triageBundle: ctx.triage ?? undefined,
          candidates: ctx.candidates?.slice(0, 5),
          visualObservation: ctx.visualObservation ?? undefined,
          responseStyle: "chat",
          imageBase64: image?.base64,
          mimeType: image?.mimeType,
        }),
      });
      const json = (await res.json()) as AssistantTurn["response"] & { error?: string };
      if (!res.ok || !json) throw new Error(json?.error ?? `chat ${res.status}`);
      if (json.visualObservation?.status === "analyzed") ctx.onVisualObservation?.(json.visualObservation);
      reply = { id: `a${Date.now()}`, role: "assistant", content: json.answer, response: json };
    } catch (err) {
      reply = {
        id: `e${Date.now()}`,
        role: "assistant",
        content: "Sorry, I couldn't complete that turn. Please try again.",
        error: err instanceof Error ? err.message : String(err),
      };
    }
    setTurns((t) => [...t, reply]);
    busyRef.current = false;
    setBusy(false);
    scrollToEnd();
    if (voiceOnRef.current) void speakTurn(reply, true);
  }

  function toggleReadAloud(turn: AssistantTurn) {
    if (speakingId === turn.id) {
      stopVoicePlayback();
      playbackRef.current = null;
      setSpeakingId(null);
      if (voiceOnRef.current) setVoiceState("idle");
      return;
    }
    unlockAudio();
    void speakTurn(turn, false);
  }

  const voiceLabel =
    voiceState === "listening"
      ? "Listening…"
      : voiceState === "thinking"
        ? "Thinking…"
        : voiceState === "speaking"
          ? "Speaking (tap to interrupt)"
          : "Tap the mic to talk";

  return (
    <div className="space-y-3">
      {/* Context bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-clinical border border-ink-100 bg-white px-3 py-2.5 shadow-card dark:border-[#26303d] dark:bg-[#131820]">
        <div className="min-w-0 space-y-1.5">
          <div className="text-[13px] font-semibold text-ink-900 dark:text-[#eef2f6]">{patientSummary.line}</div>
          <div className="flex flex-wrap gap-1.5">
            {caseInput && <Badge tone="go" size="sm">Auto-context attached</Badge>}
            <Badge tone="info" size="sm">Grounded in 103 docs + 6,896-node graph</Badge>
            {patientSummary.badges.map((b) => (
              <Badge key={b.label} tone={b.tone} size="sm">{b.label}</Badge>
            ))}
            {visualObservation?.status === "analyzed" && <Badge tone="warn" size="sm">Photo cues attached (unconfirmed)</Badge>}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Button type="button" variant="emergency" size="sm" onClick={() => (voiceOn ? endVoice() : startVoice())} aria-pressed={voiceOn}>
            <MicIcon className="h-4 w-4" /> {voiceOn ? "End voice" : "Voice mode"}
          </Button>
          <button
            type="button"
            onClick={() => setCallOpen(true)}
            title="Hands-free call view"
            aria-label="Open hands-free call view"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-ink-200 bg-white text-ink-600 hover:bg-ink-50 dark:border-[#26303d] dark:bg-[#18202c] dark:text-[#cbd5e1] dark:hover:bg-[#222c3a]"
          >
            <PhoneIcon className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Thread */}
      <div className="space-y-4">
        {turns.length === 0 && (
          <div className="flex gap-2.5">
            <AgentAvatar />
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="rounded-2xl rounded-tl-md border border-ink-100 bg-white px-3.5 py-3 text-[14px] leading-relaxed text-ink-800 shadow-sm dark:border-[#26303d] dark:bg-[#131820] dark:text-[#e2e8f0]">
                <p>
                  Hi, I&apos;m the BurnRoute agent. Ask me about this patient&apos;s burn care: fluids, airway, what to avoid, or
                  transfer.
                </p>
                {caseInput && (
                  <p className="mt-1.5 rounded-lg border border-nav-100 bg-nav-50/70 px-2.5 py-1.5 text-[12px] font-medium text-nav-900 dark:border-nav-700/50 dark:bg-nav-900/30 dark:text-nav-100">
                    Active patient context loaded automatically: <span className="font-semibold">{patientSummary.line}</span>
                  </p>
                )}
                <p className="mt-1.5 text-[12px] text-ink-500 dark:text-[#94a3b8]">
                  I answer only from the verified protocol library and cite every point. If the evidence isn&apos;t there, I&apos;ll
                  say so. Tap <span className="font-semibold">Voice mode</span> to talk hands-free.
                </p>
              </div>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {chips.map((c) => (
                  <button
                    key={c}
                    type="button"
                    disabled={busy}
                    onClick={() => void send(c)}
                    className="rounded-xl border border-ink-200 bg-white px-3 py-2 text-left text-[12px] font-medium text-ink-700 transition hover:border-nav-300 hover:bg-nav-50 disabled:opacity-50 dark:border-[#26303d] dark:bg-[#131820] dark:text-[#cbd5e1] dark:hover:border-nav-500/60 dark:hover:bg-[#1a2230]"
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        {turns.map((t) =>
          t.role === "user" ? (
            <div key={t.id} className="flex justify-end">
              <div className="max-w-[85%] space-y-1.5 rounded-2xl rounded-tr-md bg-nav-600 px-3.5 py-2.5 text-[14px] text-white shadow-sm">
                {t.photoPreview && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={t.photoPreview} alt="Attached burn photo" className="h-20 w-20 rounded-lg object-cover" />
                )}
                <div className="whitespace-pre-wrap">{t.content}</div>
              </div>
            </div>
          ) : (
            <AssistantMessage
              key={t.id}
              turn={t}
              speaking={speakingId === t.id}
              onReadAloud={() => toggleReadAloud(t)}
              onFollowUp={(q) => void send(q)}
              onOpenPassage={onOpenPassage}
              followUpsDisabled={busy}
            />
          ),
        )}
        {busy && (
          <div className="flex gap-2.5" aria-live="polite">
            <AgentAvatar />
            <div className="flex items-center gap-2.5 rounded-2xl rounded-tl-md border border-ink-100 bg-white px-3.5 py-2.5 text-[12px] text-ink-600 shadow-sm dark:border-[#26303d] dark:bg-[#131820] dark:text-[#cbd5e1]">
              <span className="flex gap-1">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-nav-500" style={{ animationDelay: `${i * 150}ms` }} />
                ))}
              </span>
              {THINKING_STAGES[stage]}…
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Voice mode bar */}
      {voiceOn && (
        <div className="flex items-center gap-3 rounded-2xl border border-emergency-200 bg-gradient-to-r from-emergency-50 to-white px-3 py-2.5 dark:border-emergency-700/50 dark:from-emergency-800/20 dark:to-[#131820]">
          <button
            type="button"
            onClick={onOrbTap}
            disabled={voiceState === "thinking"}
            aria-label={voiceLabel}
            className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emergency-600 text-white shadow-md transition hover:bg-emergency-700 disabled:cursor-wait"
          >
            {voiceState === "listening" && <span className="absolute inset-0 animate-ping rounded-full bg-emergency-400 opacity-40" aria-hidden />}
            {voiceState === "thinking" && (
              <span className="absolute inset-[-3px] animate-spin rounded-full border-2 border-transparent border-t-nav-500" aria-hidden />
            )}
            {voiceState === "speaking" ? (
              <span className="flex h-5 items-end gap-[3px]" aria-hidden>
                {[10, 18, 13, 16].map((h, i) => (
                  <span key={i} className="w-[3px] animate-pulse rounded-full bg-white" style={{ height: `${h}px`, animationDelay: `${i * 120}ms` }} />
                ))}
              </span>
            ) : (
              <MicIcon className="relative h-5 w-5" />
            )}
          </button>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold text-ink-900 dark:text-[#eef2f6]">{voiceLabel}</div>
            <div className="truncate text-[12px] text-ink-600 dark:text-[#94a3b8]">
              {voiceNote ?? (interim || (voiceState === "listening" ? "Ask your question out loud." : "Answers are read aloud; sources stay on screen."))}
            </div>
          </div>
          <span className="hidden shrink-0 rounded-full border border-ink-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-ink-600 sm:inline dark:border-[#26303d] dark:bg-[#18202c] dark:text-[#cbd5e1]">
            {voiceProvider === "elevenlabs" ? "ElevenLabs voice" : voiceProvider === "browser_speech_synthesis" ? "Browser voice" : "Voice"}
          </span>
          <button
            type="button"
            onClick={endVoice}
            aria-label="End voice mode"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-500 hover:bg-ink-100 dark:text-[#94a3b8] dark:hover:bg-[#222c3a]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Composer */}
      <form
        className="rounded-2xl border border-ink-200 bg-white p-2 shadow-card transition focus-within:border-nav-300 dark:border-[#26303d] dark:bg-[#131820] dark:focus-within:border-nav-500/60"
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
      >
        <textarea
          ref={textareaRef}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            e.target.style.height = "auto";
            e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(draft);
            }
          }}
          rows={1}
          maxLength={2000}
          placeholder="Ask about fluids, airway, what to avoid, transfer…"
          className="block max-h-40 w-full resize-none bg-transparent px-2 py-1.5 text-[14px] text-ink-900 placeholder:text-ink-400 focus:outline-none dark:text-[#eef2f6] dark:placeholder:text-[#64748b]"
        />
        <div className="mt-1 flex items-center justify-between gap-2">
          <BurnPhotoUploader
            key={uploaderKey}
            variant="compact"
            caseContext={caseInput ?? undefined}
            value={null}
            onChange={() => undefined}
            onImageReady={setPendingImage}
            disabled={busy}
          />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => (voiceOn ? endVoice() : startVoice())}
              aria-pressed={voiceOn}
              aria-label={voiceOn ? "End voice mode" : "Start voice mode"}
              title={voiceOn ? "End voice mode" : "Talk instead of typing"}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-full transition ${
                voiceOn
                  ? "bg-emergency-600 text-white hover:bg-emergency-700"
                  : "text-ink-600 hover:bg-ink-100 dark:text-[#cbd5e1] dark:hover:bg-[#222c3a]"
              }`}
            >
              <MicIcon className="h-[18px] w-[18px]" />
            </button>
            <button
              type="submit"
              disabled={busy || !draft.trim()}
              aria-label="Send"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-nav-600 text-white transition hover:bg-nav-700 disabled:bg-ink-200 disabled:text-ink-400 dark:disabled:bg-[#232c3b] dark:disabled:text-[#64748b]"
            >
              <ArrowRightIcon className="h-4 w-4 -rotate-90" />
            </button>
          </div>
        </div>
      </form>
      <p className="px-1 text-[10px] leading-snug text-ink-400 dark:text-[#838d97]">
        Clinical decision support, not a diagnosis. Answers come only from cited protocol text; verify with Medical Control.
      </p>

      <VoiceCallModal
        open={callOpen}
        onClose={() => setCallOpen(false)}
        caseId={caseId}
        caseInput={caseInput ?? undefined}
        triageBundle={triage}
        visualObservation={visualObservation}
        onOpenSource={(p, q) => onOpenPassage(p, q)}
      />
    </div>
  );
}

function AssistantMessage({
  turn,
  speaking,
  onReadAloud,
  onFollowUp,
  onOpenPassage,
  followUpsDisabled,
}: {
  turn: AssistantTurn;
  speaking: boolean;
  onReadAloud: () => void;
  onFollowUp: (q: string) => void;
  onOpenPassage: (passage: SnapshotPassage, quote?: string, snapshot?: EvidenceSnapshot) => void;
  followUpsDisabled: boolean;
}) {
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const r = turn.response;
  if (!r) {
    return (
      <div className="flex gap-2.5">
        <AgentAvatar />
        <div className="rounded-2xl rounded-tl-md border border-stop-200 bg-stop-50 px-3.5 py-2.5 text-[13px] text-stop-800 dark:border-stop-700/60 dark:bg-stop-800/20 dark:text-stop-100">
          {turn.content}
          {turn.error && <div className="mt-1 font-mono text-[11px] opacity-70">{turn.error}</div>}
        </div>
      </div>
    );
  }
  const passages = r.snapshot.passages;
  const claimNums = r.claims.flatMap((c) => c.verifiedSpans.map((s) => s.sourceNum));
  const sourceNums = citedSourceNums(r.answer, claimNums);
  const quoteFor = (n: number) => r.claims.flatMap((c) => c.verifiedSpans).find((s) => s.sourceNum === n)?.quote;
  const openByNum = (sourceNum: number, quote?: string) => {
    const p = passages.find((x) => x.sourceNum === sourceNum);
    if (p) onOpenPassage(p, quote ?? quoteFor(sourceNum), r.snapshot);
  };
  const copy = async () => {
    const lines = sourceNums
      .map((n) => passages.find((p) => p.sourceNum === n))
      .filter((p): p is SnapshotPassage => Boolean(p))
      .map((p) => `[${p.sourceNum}] ${p.doc_title}, p.${p.page_start}`);
    try {
      await navigator.clipboard.writeText([r.answer, lines.length ? `\nSources:\n${lines.join("\n")}` : ""].join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  };
  const evidenceCount = r.claims.length + r.withheldClaims.length;
  const actionBtn =
    "inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-ink-500 transition hover:bg-ink-100 hover:text-ink-800 dark:text-[#94a3b8] dark:hover:bg-[#222c3a] dark:hover:text-[#eef2f6]";

  return (
    <div className="flex gap-2.5">
      <AgentAvatar />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-500 dark:text-[#94a3b8]">
          <span className="font-semibold text-ink-700 dark:text-[#cbd5e1]">BurnRoute Agent</span>
          {r.abstained ? (
            <Badge tone="warn" size="sm">Not in verified sources</Badge>
          ) : (
            <Badge tone="go" size="sm">
              <CheckIcon className="h-3 w-3" /> Verified · {sourceNums.length} source{sourceNums.length === 1 ? "" : "s"}
            </Badge>
          )}
          {r.mathReceipt?.status === "verified_computed" && <Badge tone="go" size="sm">Math checked</Badge>}
          {r.mathReceipt?.status === "abstained_missing_weight" && <Badge tone="warn" size="sm">Weight pending</Badge>}
        </div>
        <div
          className={`rounded-2xl rounded-tl-md border px-3.5 py-2.5 text-[14px] leading-relaxed shadow-sm ${
            r.abstained
              ? "border-warn-200 bg-warn-50/60 text-ink-900 dark:border-warn-700/50 dark:bg-warn-800/15 dark:text-[#eef2f6]"
              : "border-ink-100 bg-white text-ink-900 dark:border-[#26303d] dark:bg-[#131820] dark:text-[#eef2f6]"
          } ${speaking ? "ring-2 ring-emergency-300 dark:ring-emergency-700/70" : ""}`}
        >
          <ChatAnswerText text={r.answer} passages={passages} onOpenSource={(n) => openByNum(n)} />
        </div>
        {r.mathReceipt?.status === "verified_computed" && <MathReceiptCompact receipt={r.mathReceipt} onOpenSource={openByNum} />}
        <SourcePills nums={sourceNums} passages={passages} onOpenSource={(n) => openByNum(n)} />
        <div className="flex flex-wrap items-center gap-0.5">
          <button type="button" onClick={onReadAloud} className={actionBtn} aria-pressed={speaking}>
            {speaking ? <StopIcon /> : <SpeakerIcon />} {speaking ? "Stop" : "Listen"}
          </button>
          <button type="button" onClick={() => void copy()} className={actionBtn}>
            <CopyIcon className="h-3.5 w-3.5" /> {copied ? "Copied" : "Copy"}
          </button>
          {evidenceCount > 0 && (
            <button type="button" onClick={() => setEvidenceOpen((o) => !o)} className={actionBtn} aria-expanded={evidenceOpen}>
              <QuoteIcon className="h-3.5 w-3.5" /> Evidence ({r.claims.length} quote{r.claims.length === 1 ? "" : "s"})
              <ChevronDownIcon className={`h-3 w-3 transition ${evidenceOpen ? "rotate-180" : ""}`} />
            </button>
          )}
        </div>
        {evidenceOpen && (
          <div className="space-y-2">
            {r.claims.map((c) => (
              <CitedResponseCard key={c.id} claim={c} onOpenSource={openByNum} />
            ))}
            <ToolTraceAccordion response={r} />
            <WithheldAccordion claims={r.withheldClaims} />
            <div className="text-[10px] text-ink-400 dark:text-[#838d97]">{r.disclaimer}</div>
          </div>
        )}
        {r.followUpPrompts.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {r.followUpPrompts.map((q) => (
              <button
                key={q}
                type="button"
                disabled={followUpsDisabled}
                onClick={() => onFollowUp(q)}
                className="rounded-full border border-nav-200 bg-nav-50 px-2.5 py-1 text-[12px] font-medium text-nav-800 transition hover:bg-nav-100 disabled:opacity-50 dark:border-nav-700/60 dark:bg-nav-900/40 dark:text-nav-100 dark:hover:bg-nav-900/60"
              >
                {q}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
