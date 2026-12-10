"use client";

import { useMemo, useRef, useState } from "react";
import type {
  AgenticChatResponse,
  BurnVisualObservation,
  ClinicalTriageBundle,
  EvidenceSnapshot,
  MathReceipt,
  SnapshotPassage,
  VerifiedClaim,
} from "@triaggent/clinical-rag/types";
import { speakUnits, toPlainSpeech } from "@triaggent/clinical-rag/text-utils";
import type { CaseInput } from "@triaggent/shared";
import { AlertIcon, Badge, Button, ChevronDownIcon, PhoneIcon, PlayIcon, SparklesIcon } from "../components/ui";
import { BurnPhotoUploader } from "../components/BurnPhotoUploader";
import { VoiceCallModal } from "../components/VoiceCallModal";
import { speak, stopSpeaking } from "../components/speech";
import { CitedResponseCard } from "./CitedResponseCard";

// Agentic Clinical Copilot Chat. Every answer is produced by the bounded
// tool-calling agent behind /api/chat and passes the Flightline gate:
// verbatim [n] spans or AST math, otherwise an explicit abstention.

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

function starterChips(caseInput: Partial<CaseInput> | null | undefined): string[] {
  const chips = [
    "Verify LR fluid rate & urine output targets",
    "Airway red flags & intubation thresholds",
    "What should we NOT apply to this burn?",
    "Receiving center transfer requirements",
  ];
  const mech = caseInput?.mechanism;
  const agent = (caseInput?.chemicalAgent ?? "").toLowerCase();
  if (mech === "chemical" && /hf|hydrofluoric/.test(agent)) chips.push("Hydrofluoric acid antidote and calcium gluconate dosing");
  else if (mech === "chemical") chips.push("Chemical burn decontamination and irrigation duration");
  if (mech === "electrical") chips.push("Electrical injury cardiac monitoring and compartment syndrome");
  if (caseInput?.inhalationInjury) chips.push("Carbon monoxide and cyanide management for inhalation injury");
  if (caseInput?.concomitantTrauma) chips.push("Trauma-first stabilization before burn center transfer");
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
  const [pendingImage, setPendingImage] = useState<{ base64: string; mimeType: "image/jpeg"; previewUrl: string } | null>(null);
  const [uploaderKey, setUploaderKey] = useState(0);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [speechState, setSpeechState] = useState<{ turnId: string; status: "loading" | "playing" } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const chips = useMemo(() => starterChips(caseInput), [caseInput]);

  const contextLine = caseInput
    ? [
      typeof caseInput.ageYears === "number" ? `${caseInput.ageYears} y` : null,
      typeof caseInput.tbsaPercent === "number" ? `${caseInput.tbsaPercent}% TBSA` : null,
      caseInput.mechanism ? MECH_LABEL[caseInput.mechanism] ?? caseInput.mechanism : null,
      typeof caseInput.weightKg === "number" ? `${caseInput.weightKg} kg` : "Weight Pending",
    ]
      .filter(Boolean)
      .join(" · ")
    : "No active case — general protocol questions";

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    stopSpeaking();
    setSpeechState(null);
    const image = pendingImage;
    const userTurn: UserTurn = { id: `u${Date.now()}`, role: "user", content: message, photoPreview: image?.previewUrl };
    const history = turns
      .filter((t) => t.role === "user" || !(t as AssistantTurn).error)
      .slice(-12)
      .map((t) => ({ role: t.role, content: t.content.slice(0, 4000) }));
    setTurns((t) => [...t, userTurn]);
    setDraft("");
    setPendingImage(null);
    setUploaderKey((k) => k + 1);
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          message,
          history,
          caseInput: caseInput ?? undefined,
          caseId,
          triageBundle: triage ?? undefined,
          candidates: candidates?.slice(0, 5),
          visualObservation: visualObservation ?? undefined,
          responseStyle: "chat",
          imageBase64: image?.base64,
          mimeType: image?.mimeType,
        }),
      });
      const json = (await res.json()) as AssistantTurn["response"] & { error?: string };
      if (!res.ok || !json) throw new Error(json?.error ?? `chat ${res.status}`);
      if (json.visualObservation?.status === "analyzed") onVisualObservation?.(json.visualObservation);
      setTurns((t) => [...t, { id: `a${Date.now()}`, role: "assistant", content: json.answer, response: json }]);
    } catch (err) {
      setTurns((t) => [
        ...t,
        {
          id: `e${Date.now()}`,
          role: "assistant",
          content: "The copilot could not complete this turn.",
          error: err instanceof Error ? err.message : String(err),
        },
      ]);
    } finally {
      setBusy(false);
      window.setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 50);
    }
  }

  async function readAloud(turn: AssistantTurn) {
      if (speechState?.turnId === turn.id) {
        stopSpeaking();
        setSpeechState(null);
        return;
      }
      setSpeechState({ turnId: turn.id, status: "loading" });
      const text = turn.response?.spokenText ?? speakUnits(toPlainSpeech(turn.content));
      const handle = await speak(text, {
        onStateChange: (status) =>
          setSpeechState((cur) => (cur?.turnId === turn.id ? { turnId: turn.id, status } : cur)),
      });
      await handle.done;
      setSpeechState((cur) => (cur?.turnId === turn.id ? null : cur));
    }

    return (
      <div className="space-y-3">
        {/* Context bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-clinical border border-ink-100 bg-white px-3 py-2.5 shadow-card dark:border-[#26303d] dark:bg-[#131820]">
          <div className="min-w-0 space-y-1">
            <div className="text-[13px] font-semibold text-ink-900 dark:text-[#eef2f6]">{contextLine}</div>
            <div className="flex flex-wrap gap-1.5">
              <Badge tone="info" size="sm">Grounded in 103 Docs + 6,896-Node Graph</Badge>
              {visualObservation?.status === "analyzed" && <Badge tone="warn" size="sm">Photo cues attached (unconfirmed)</Badge>}
            </div>
          </div>
          <Button type="button" variant="emergency" size="sm" onClick={() => setVoiceOpen(true)}>
            <PhoneIcon className="h-4 w-4" /> BurnRoute Agent
          </Button>
        </div>

        {/* Transcript */}
        <div className="space-y-3">
          {turns.length === 0 && (
            <div className="rounded-clinical border border-dashed border-ink-200 bg-canvas-50 p-4 dark:border-[#2a3444] dark:bg-[#131820]">
              <div className="text-[13px] font-semibold text-ink-800 dark:text-[#eef2f6]">Ask BurnRoute Agent</div>
              <p className="mt-1 text-[12px] text-ink-600 dark:text-[#94a3b8]">
                Answers cite verbatim protocol text [n] or show AST-verified math. If the corpus does not support an answer, the
                copilot abstains.
              </p>
            </div>
          )}
          {turns.map((t) =>
            t.role === "user" ? (
              <div key={t.id} className="flex justify-end">
                <div className="max-w-[85%] space-y-1.5 rounded-2xl bg-nav-600 px-3.5 py-2.5 text-[13px] text-white">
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
                speechStatus={speechState?.turnId === t.id ? speechState.status : "idle"}
                onReadAloud={() => void readAloud(t)}
                onFollowUp={(q) => void send(q)}
                onOpenPassage={onOpenPassage}
              />
            ),
          )}
          {busy && (
            <div className="flex items-center gap-2 rounded-xl border border-ink-100 bg-white px-3 py-2 text-[12px] text-ink-600 dark:border-[#26303d] dark:bg-[#131820] dark:text-[#cbd5e1]">
              <SparklesIcon className="h-3.5 w-3.5 animate-pulse text-nav-600 dark:text-nav-500" /> Planning tools, retrieving evidence and verifying
              spans…
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Starter chips */}
        <div className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <button
              key={c}
              type="button"
              disabled={busy}
              onClick={() => void send(c)}
              className="rounded-full border border-ink-200 bg-white px-3 py-1 text-[12px] font-medium text-ink-700 hover:border-nav-300 hover:bg-nav-50 disabled:opacity-50 dark:border-[#26303d] dark:bg-[#131820] dark:text-[#cbd5e1] dark:hover:border-nav-500/60 dark:hover:bg-[#1a2230]"
            >
              {c}
            </button>
          ))}
        </div>

        {/* Composer */}
        <form
          className="space-y-2 rounded-clinical border border-ink-100 bg-white p-2.5 shadow-card dark:border-[#26303d] dark:bg-[#131820]"
          onSubmit={(e) => {
            e.preventDefault();
            void send(draft);
          }}
        >
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(draft);
              }
            }}
            rows={2}
            maxLength={2000}
            placeholder="Ask about fluids, airway, contraindications, transfer criteria…"
            className="w-full resize-none rounded-xl border border-ink-100 bg-white px-3 py-2 text-[13px] text-ink-900 placeholder:text-ink-400 focus:border-nav-400 focus:outline-none dark:border-[#26303d] dark:bg-[#0d1117] dark:text-[#eef2f6] dark:placeholder:text-[#64748b]"
          />
          <div className="flex items-center justify-between gap-2">
            <BurnPhotoUploader
              key={uploaderKey}
              variant="compact"
              caseContext={caseInput ?? undefined}
              value={null}
              onChange={() => undefined}
              onImageReady={setPendingImage}
              disabled={busy}
            />
            <Button type="submit" variant="primary" size="sm" disabled={busy || !draft.trim()}>
              Send
            </Button>
          </div>
        </form>

        <VoiceCallModal
          open={voiceOpen}
          onClose={() => setVoiceOpen(false)}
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
    speechStatus,
    onReadAloud,
    onFollowUp,
    onOpenPassage,
  }: {
    turn: AssistantTurn;
    speechStatus: "idle" | "loading" | "playing";
    onReadAloud: () => void;
    onFollowUp: (q: string) => void;
    onOpenPassage: (passage: SnapshotPassage, quote?: string, snapshot?: EvidenceSnapshot) => void;
  }) {
    const r = turn.response;
    if (!r) {
      return (
        <div className="rounded-clinical border border-stop-200 bg-stop-50 p-3 text-[12px] text-stop-800 dark:border-stop-700/60 dark:bg-stop-800/20 dark:text-stop-100">
          {turn.content} {turn.error && <span className="font-mono text-[11px]">({turn.error})</span>}
        </div>
      );
    }
    const openByNum = (sourceNum: number, quote?: string) => {
      const p = r.snapshot.passages.find((x) => x.sourceNum === sourceNum);
      if (p) onOpenPassage(p, quote, r.snapshot);
    };
    return (
      <div className="space-y-2.5 rounded-clinical border border-ink-100 bg-white p-3.5 shadow-card dark:border-[#26303d] dark:bg-[#131820]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {r.abstained ? (
              <Badge tone="warn" size="sm">Abstained — insufficient verified evidence</Badge>
            ) : (
              <Badge tone="go" size="sm">Verified · {r.claims.length} cited claims</Badge>
            )}
            {r.mathReceipt?.status === "verified_computed" && <Badge tone="go" size="sm">AST Math Verified</Badge>}
            {r.mathReceipt?.status === "abstained_missing_weight" && <Badge tone="warn" size="sm">Weight Pending</Badge>}
          </div>
          <button
            type="button"
            onClick={onReadAloud}
            className="inline-flex items-center gap-1 rounded-lg border border-ink-200 bg-white px-2 py-1 text-[11px] font-semibold text-ink-700 hover:bg-ink-50 dark:border-[#26303d] dark:bg-[#18202c] dark:text-[#cbd5e1] dark:hover:bg-[#222c3a]"
          >
            <PlayIcon className={`h-3 w-3 ${speechStatus === "loading" ? "animate-pulse" : ""}`} />{" "}
            {speechStatus === "loading" ? "Loading…" : speechStatus === "playing" ? "Stop" : "Read aloud"}
          </button>
        </div>
        <div className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink-900 dark:text-[#eef2f6]">{r.answer}</div>
        {r.mathReceipt && <MathReceiptCompact receipt={r.mathReceipt} onOpenSource={openByNum} />}
        {r.claims.length > 0 && (
          <div className="space-y-2">
            {r.claims.map((c) => (
              <CitedResponseCard key={c.id} claim={c} onOpenSource={openByNum} />
            ))}
          </div>
        )}
        <ToolTraceAccordion response={r} />
        <WithheldAccordion claims={r.withheldClaims} />
        {r.followUpPrompts.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {r.followUpPrompts.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onFollowUp(q)}
                className="rounded-full border border-nav-200 bg-nav-50 px-2.5 py-0.5 text-[11px] font-medium text-nav-800 hover:bg-nav-100 dark:border-nav-700/60 dark:bg-nav-900/40 dark:text-nav-100 dark:hover:bg-nav-900/60"
              >
                {q}
              </button>
            ))}
          </div>
        )}
        <div className="text-[10px] text-ink-400 dark:text-[#838d97]">{r.disclaimer}</div>
      </div>
    );
  }
