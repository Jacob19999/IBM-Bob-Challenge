"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  BurnVisualObservation,
  ClinicalGraphNode,
  EvidenceSnapshot,
  GraphOverview,
  KnowledgeQueryResult,
  MathReceipt,
  SnapshotPassage,
  VerifiedClaim,
} from "@triaggent/clinical-rag/types";
import { toPlainSpeech } from "@triaggent/clinical-rag/text-utils";
import type { CaseInput, Mechanism } from "@triaggent/shared";
import { speak, stopSpeaking } from "../components/speech";
import { AlertIcon, ChevronDownIcon, CloseIcon, PlayIcon, QuoteIcon, SparklesIcon } from "../components/ui";
import { STARTER_AGENT_QUERIES, getNodeMeta } from "./knowledge-theme";

interface UserTurn {
  id: string;
  role: "user";
  content: string;
  photoPreview?: string;
}

interface AssistantTurn {
  id: string;
  role: "assistant";
  question: string;
  content: string;
  result?: KnowledgeQueryResult;
  error?: string;
}

type Turn = UserTurn | AssistantTurn;

const MECHANISMS: Mechanism[] = ["flame", "scald", "chemical", "electrical", "contact", "inhalation", "other"];

const EPISTEMIC_BORDER: Record<string, string> = {
  "Intake Fact": "border-l-[#838d97]",
  "Published Rule": "border-l-[#3987e5]",
  "Protocol Procedure": "border-l-[#199e70]",
  "Facility Requirement": "border-l-[#e8ab68]",
  "Contraindication": "border-l-[#ef4444]",
  "Unresolved / Verify": "border-l-[#d98b26]",
  "Visual Observation (Unconfirmed — Verify on Exam)": "border-l-[#d98b26]",
};

async function stripAndResizeImage(file: File): Promise<{ base64: string; previewUrl: string }> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.drawImage(bitmap, 0, 0, w, h);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
    return { base64: dataUrl.slice(dataUrl.indexOf(",") + 1), previewUrl: dataUrl };
  } finally {
    bitmap.close();
  }
}

export function AgentChatDock({
  overview,
  scopeCollections,
  scopeTiers,
  selectedNode,
  activeTurnId,
  pendingPrompt,
  onConsumePendingPrompt,
  onQuerySubgraph,
  onSelectGraphNodeById,
  onOpenSnapshotPassage,
}: {
  overview: GraphOverview | null;
  scopeCollections: Set<string>;
  scopeTiers: Set<string>;
  selectedNode: ClinicalGraphNode | null;
  activeTurnId: string | null;
  pendingPrompt: { id: number; text: string } | null;
  onConsumePendingPrompt: () => void;
  onQuerySubgraph: (turnId: string, question: string, result: KnowledgeQueryResult) => void;
  onSelectGraphNodeById: (nodeId: string) => void;
  onOpenSnapshotPassage: (passage: SnapshotPassage, quote: string | undefined, snapshot: EvidenceSnapshot) => void;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [ctxOpen, setCtxOpen] = useState(false);
  const [age, setAge] = useState("");
  const [weight, setWeight] = useState("");
  const [tbsa, setTbsa] = useState("");
  const [mechanism, setMechanism] = useState<Mechanism | "">("");
  const [visual, setVisual] = useState<BurnVisualObservation | null>(null);
  const [pendingPhoto, setPendingPhoto] = useState<{ base64: string; mimeType: "image/jpeg"; previewUrl: string } | null>(null);
  const [photoErr, setPhotoErr] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const turnsRef = useRef<Turn[]>(turns);
  turnsRef.current = turns;

  const caseInput = useMemo<Partial<CaseInput> | undefined>(() => {
    const c: Partial<CaseInput> = {};
    if (age.trim() && Number.isFinite(Number(age))) c.ageYears = Number(age);
    if (weight.trim() && Number.isFinite(Number(weight))) c.weightKg = Number(weight);
    if (tbsa.trim() && Number.isFinite(Number(tbsa))) c.tbsaPercent = Number(tbsa);
    if (mechanism) c.mechanism = mechanism;
    return Object.keys(c).length ? c : undefined;
  }, [age, weight, tbsa, mechanism]);

  const send = useCallback(
    async (text: string) => {
      const q = text.trim();
      if (!q || busy) return;
      stopSpeaking();
      setSpeakingId(null);
      setPhotoErr(null);

      const photo = pendingPhoto;
      const userTurn: UserTurn = {
        id: `u-${Date.now()}`,
        role: "user",
        content: q,
        photoPreview: photo?.previewUrl,
      };
      const history = turnsRef.current
        .filter((t) => t.role === "user" || !(t as AssistantTurn).error)
        .slice(-12)
        .map((t) => ({ role: t.role, content: t.content.slice(0, 4000) }));

      setTurns((prev) => [...prev, userTurn]);
      setDraft("");
      setPendingPhoto(null);
      if (fileRef.current) fileRef.current.value = "";
      setBusy(true);

      try {
        const res = await fetch("/api/knowledge/query", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            question: q,
            history,
            caseInput,
            visualObservation: visual ?? undefined,
            imageBase64: photo?.base64,
            mimeType: photo?.mimeType,
            filters: {
              collections: scopeCollections.size ? [...scopeCollections] : undefined,
              authorityTiers: scopeTiers.size ? [...scopeTiers] : undefined,
            },
          }),
        });
        const json = (await res.json()) as KnowledgeQueryResult & { error?: string };
        if (!res.ok || !json) throw new Error(json?.error ?? `HTTP ${res.status}`);
        if (json.visualObservation?.status === "analyzed") {
          setVisual(json.visualObservation);
        }
        const assistantId = `a-${Date.now()}`;
        setTurns((prev) => [
          ...prev,
          { id: assistantId, role: "assistant", question: q, content: json.answer, result: json },
        ]);
        onQuerySubgraph(assistantId, q, json);
      } catch (err) {
        setTurns((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: "assistant",
            question: q,
            content: "The clinical agent could not complete this turn.",
            error: err instanceof Error ? err.message : String(err),
          },
        ]);
      } finally {
        setBusy(false);
        window.setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 60);
      }
    },
    [busy, caseInput, onQuerySubgraph, pendingPhoto, scopeCollections, scopeTiers, visual],
  );

  // Consume external prompt triggers (from Omnibar, Inspector, or Corpus Desk)
  useEffect(() => {
    if (!pendingPrompt || busy) return;
    onConsumePendingPrompt();
    void send(pendingPrompt.text);
  }, [pendingPrompt, busy, onConsumePendingPrompt, send]);

  async function handleFileChange(file: File | undefined) {
    if (!file) return;
    setPhotoErr(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setPhotoErr("Use JPEG, PNG, or WebP.");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setPhotoErr("Image exceeds 15 MB limit.");
      return;
    }
    try {
      const stripped = await stripAndResizeImage(file);
      setPendingPhoto({ base64: stripped.base64, mimeType: "image/jpeg", previewUrl: stripped.previewUrl });
    } catch (e) {
      setPhotoErr(e instanceof Error ? e.message : "Could not process image.");
    }
  }

  async function readAloud(turn: AssistantTurn) {
    if (speakingId === turn.id) {
      stopSpeaking();
      setSpeakingId(null);
      return;
    }
    setSpeakingId(turn.id);
    const text = turn.result?.spokenText ?? toPlainSpeech(turn.content);
    const handle = await speak(text);
    await handle.done;
    setSpeakingId((id) => (id === turn.id ? null : id));
  }

  const activeScopeCount = scopeCollections.size + scopeTiers.size;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Scope & Patient Context Strip */}
      <div className="shrink-0 border-b border-[#1d2228] px-3.5 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#838d97]">
            <span className="inline-flex items-center gap-1 rounded border border-[#272d34] bg-[#1a1e24] px-1.5 py-0.5 font-mono text-[10px] text-[#b4bcc5]">
              {overview ? `${overview.documentCount} docs · ${overview.graphStats.edge_count.toLocaleString()} edges` : "GV100 Grounded"}
            </span>
            {activeScopeCount > 0 && (
              <span className="rounded border border-[#3987e5]/40 bg-[#3987e5]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#8bbded]">
                {activeScopeCount} scope filter{activeScopeCount === 1 ? "" : "s"}
              </span>
            )}
            {visual?.status === "analyzed" && (
              <span className="rounded border border-[#d98b26]/40 bg-[#d98b26]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#e8ab68]">
                Photo cues attached
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {turns.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  stopSpeaking();
                  setTurns([]);
                }}
                className="text-[11px] text-[#838d97] underline-offset-2 hover:text-[#e9ecf0] hover:underline"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={() => setCtxOpen((o) => !o)}
              className="text-[11px] font-medium text-[#b4bcc5] underline-offset-2 hover:text-[#e9ecf0] hover:underline"
            >
              {ctxOpen ? "Hide context" : "Patient context"}
            </button>
          </div>
        </div>

        {ctxOpen && (
          <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-lg border border-[#272d34] bg-[#14181d] p-2">
            <input
              value={age}
              onChange={(e) => setAge(e.target.value)}
              inputMode="numeric"
              placeholder="Age (yrs)"
              className="h-8 rounded border border-[#272d34] bg-[#1a1e24] px-2 text-[12px] text-[#e9ecf0] placeholder:text-[#838d97] focus:border-[#46515c] focus:outline-none"
            />
            <input
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              inputMode="decimal"
              placeholder="Weight (kg)"
              className="h-8 rounded border border-[#272d34] bg-[#1a1e24] px-2 text-[12px] text-[#e9ecf0] placeholder:text-[#838d97] focus:border-[#46515c] focus:outline-none"
            />
            <input
              value={tbsa}
              onChange={(e) => setTbsa(e.target.value)}
              inputMode="decimal"
              placeholder="TBSA %"
              className="h-8 rounded border border-[#272d34] bg-[#1a1e24] px-2 text-[12px] text-[#e9ecf0] placeholder:text-[#838d97] focus:border-[#46515c] focus:outline-none"
            />
            <select
              value={mechanism}
              onChange={(e) => setMechanism(e.target.value as Mechanism | "")}
              className="h-8 rounded border border-[#272d34] bg-[#1a1e24] px-2 text-[12px] text-[#e9ecf0] focus:border-[#46515c] focus:outline-none"
            >
              <option value="">Mechanism</option>
              {MECHANISMS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Scrollable Transcript */}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3.5 py-3">
        {turns.length === 0 && (
          <div className="space-y-3">
            <div className="rounded-lg border border-[#272d34] bg-[#1a1e24] p-3">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.09em] text-[#838d97]">
                Clinical RAG + Graph Agent
              </div>
              <h3 className="mt-1 text-[15px] font-semibold text-[#e9ecf0]">
                Ask a question. Watch the evidence graph respond.
              </h3>
              <p className="mt-1 text-[12px] leading-relaxed text-[#b4bcc5]">
                Every answer cites verbatim passages [n] or AST-verified math, and highlights its matched GV100 subgraph
                directly on the canvas. Click any node on the graph to explore neighboring protocols or follow up here.
              </p>
            </div>

            <div>
              <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.09em] text-[#838d97]">
                Try a clinical question
              </div>
              <div className="flex flex-col gap-1.5">
                {STARTER_AGENT_QUERIES.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={busy}
                    onClick={() => void send(q)}
                    className="rounded-lg border border-[#272d34] bg-[#1a1e24] px-2.5 py-2 text-left text-[12px] text-[#e9ecf0] transition hover:border-[#46515c] hover:bg-[#232931] disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {turns.map((turn) =>
          turn.role === "user" ? (
            <div key={turn.id} className="flex justify-end">
              <div className="max-w-[88%] space-y-1.5 rounded-xl border border-[#3987e5]/40 bg-[#1a2636] px-3 py-2 text-[12.5px] text-[#e9ecf0]">
                {turn.photoPreview && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={turn.photoPreview} alt="Burn photo context" className="h-16 w-16 rounded-md object-cover" />
                )}
                <div className="whitespace-pre-wrap leading-relaxed">{turn.content}</div>
              </div>
            </div>
          ) : (
            <AssistantCard
              key={turn.id}
              turn={turn}
              isSyncedToGraph={activeTurnId === turn.id}
              speaking={speakingId === turn.id}
              onSyncToGraph={() => {
                if (turn.result) onQuerySubgraph(turn.id, turn.question, turn.result);
              }}
              onReadAloud={() => void readAloud(turn)}
              onSelectConcept={onSelectGraphNodeById}
              onFollowUp={(q) => void send(q)}
              onOpenSnapshotPassage={onOpenSnapshotPassage}
            />
          ),
        )}

        {busy && (
          <div className="flex items-center gap-2 rounded-lg border border-[#272d34] bg-[#1a1e24] px-3 py-2.5 text-[12px] text-[#b4bcc5]">
            <SparklesIcon className="h-3.5 w-3.5 animate-pulse text-[#ffe9b8]" />
            <span>Planning tools, traversing GV100 graph &amp; verifying verbatim spans…</span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
        className="shrink-0 space-y-2 border-t border-[#272d34] bg-[#111418]/90 px-3.5 py-2.5"
      >
        {selectedNode && (
          <div className="flex items-center justify-between gap-2 rounded-md border border-[#272d34] bg-[#1a1e24] px-2 py-1 text-[11px]">
            <span className="truncate text-[#b4bcc5]">
              Selected:{" "}
              <strong className="text-[#e9ecf0]" style={{ color: getNodeMeta(selectedNode.type).color }}>
                {selectedNode.label}
              </strong>
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => void send(`What are the verified clinical guidelines, contraindications, and actions for "${selectedNode.label}"?`)}
              className="shrink-0 rounded bg-[#232931] px-2 py-0.5 font-mono text-[10px] font-medium text-[#ffe9b8] hover:bg-[#2d3540] disabled:opacity-50"
            >
              Ask about node →
            </button>
          </div>
        )}

        {pendingPhoto && (
          <div className="flex items-center justify-between gap-2 rounded-md border border-[#272d34] bg-[#1a1e24] p-1.5 text-[11px] text-[#b4bcc5]">
            <div className="flex items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={pendingPhoto.previewUrl} alt="Pending attachment" className="h-9 w-9 rounded object-cover" />
              <span>Photo attached (EXIF stripped)</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setPendingPhoto(null);
                if (fileRef.current) fileRef.current.value = "";
              }}
              aria-label="Remove attached photo"
              className="rounded p-1 text-[#838d97] hover:bg-[#232931] hover:text-[#e9ecf0]"
            >
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {photoErr && <div className="text-[11px] text-[#f87171]">{photoErr}</div>}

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
          placeholder="Ask clinical copilot (Enter to send, Shift+Enter newline)…"
          className="w-full resize-none rounded-lg border border-[#272d34] bg-[#1a1e24] px-2.5 py-2 text-[12.5px] text-[#e9ecf0] placeholder:text-[#838d97] focus:border-[#46515c] focus:outline-none"
        />
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void handleFileChange(e.target.files?.[0])}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              className="rounded-md border border-[#272d34] bg-[#1a1e24] px-2.5 py-1 text-[11px] font-medium text-[#b4bcc5] hover:border-[#46515c] hover:text-[#e9ecf0] disabled:opacity-50"
            >
              + Burn photo
            </button>
          </div>
          <button
            type="submit"
            disabled={busy || !draft.trim()}
            className="rounded-lg bg-[#e9ecf0] px-3.5 py-1.5 text-[12px] font-semibold text-[#0d0f12] transition hover:bg-white disabled:opacity-40"
          >
            {busy ? "Verifying…" : "Ask Agent"}
          </button>
        </div>
      </form>
    </div>
  );
}

function AssistantCard({
  turn,
  isSyncedToGraph,
  speaking,
  onSyncToGraph,
  onReadAloud,
  onSelectConcept,
  onFollowUp,
  onOpenSnapshotPassage,
}: {
  turn: AssistantTurn;
  isSyncedToGraph: boolean;
  speaking: boolean;
  onSyncToGraph: () => void;
  onReadAloud: () => void;
  onSelectConcept: (nodeId: string) => void;
  onFollowUp: (q: string) => void;
  onOpenSnapshotPassage: (passage: SnapshotPassage, quote: string | undefined, snapshot: EvidenceSnapshot) => void;
}) {
  const [traceOpen, setTraceOpen] = useState(false);
  const [withheldOpen, setWithheldOpen] = useState(false);

  const r = turn.result;
  if (!r) {
    return (
      <div className="rounded-lg border border-[#ef4444]/40 bg-[#ef4444]/10 p-3 text-[12px] text-[#fca5a5]">
        {turn.content} {turn.error && <span className="font-mono text-[11px]">({turn.error})</span>}
      </div>
    );
  }

  const openByNum = (sourceNum: number, quote?: string) => {
    const p = r.snapshot.passages.find((x) => x.sourceNum === sourceNum);
    if (p) onOpenSnapshotPassage(p, quote, r.snapshot);
  };

  const matchedNodes = r.querySubgraph.matchedNodeIds
    .map((id) => r.querySubgraph.nodes.find((n) => n.id === id))
    .filter((n): n is ClinicalGraphNode => Boolean(n));

  return (
    <div className="space-y-2.5 rounded-xl border border-[#272d34] bg-[#1a1e24] p-3">
      {/* Header status & graph sync */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {r.abstained ? (
            <span className="rounded border border-[#e8ab68]/40 bg-[#e8ab68]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#ffe9b8]">
              Abstained
            </span>
          ) : (
            <span className="rounded border border-[#199e70]/40 bg-[#199e70]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#6ee7b7]">
              Verified · {r.claims.length} claim{r.claims.length === 1 ? "" : "s"}
            </span>
          )}
          <span className="font-mono text-[10px] text-[#838d97]">{r.verificationReceipt.snapshotId}</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onSyncToGraph}
            title="Show this turn's evidence subgraph on the canvas"
            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] transition ${
              isSyncedToGraph
                ? "border-[#ffe9b8]/50 bg-[#ffe9b8]/15 text-[#ffe9b8]"
                : "border-[#272d34] bg-[#14181d] text-[#b4bcc5] hover:border-[#46515c] hover:text-[#e9ecf0]"
            }`}
          >
            {isSyncedToGraph ? "● On Graph" : "Show on Graph"}
          </button>
          <button
            type="button"
            onClick={onReadAloud}
            className="inline-flex items-center gap-1 rounded border border-[#272d34] bg-[#14181d] px-1.5 py-0.5 text-[10px] text-[#b4bcc5] hover:border-[#46515c] hover:text-[#e9ecf0]"
          >
            <PlayIcon className="h-2.5 w-2.5" />
            {speaking ? "Stop" : "Listen"}
          </button>
        </div>
      </div>

      {/* Answer prose */}
      <div className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-[#e9ecf0]">{r.answer}</div>

      {/* Matched Graph Concepts (click to locate/inspect on canvas) */}
      {matchedNodes.length > 0 && (
        <div className="space-y-1">
          <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#838d97]">
            Graph concepts ({matchedNodes.length}) · click to inspect
          </div>
          <div className="flex flex-wrap gap-1">
            {matchedNodes.slice(0, 8).map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  onSyncToGraph();
                  onSelectConcept(n.id);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#272d34] bg-[#14181d] px-2 py-0.5 text-[11px] text-[#e9ecf0] transition hover:border-[#ffe9b8]/60 hover:bg-[#232931]"
              >
                <span className="h-2 w-2 rounded-sm" style={{ background: getNodeMeta(n.type).color }} />
                <span className="max-w-[180px] truncate">{n.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* AST Math Receipt */}
      {r.mathReceipt && <DarkMathReceipt receipt={r.mathReceipt} onOpenSource={openByNum} />}

      {/* Cited Claims */}
      {r.claims.length > 0 && (
        <div className="space-y-2">
          {r.claims.map((c) => (
            <DarkClaimCard key={c.id} claim={c} onOpenSource={openByNum} />
          ))}
        </div>
      )}

      {/* Tool Trace Accordion */}
      <div className="rounded-lg border border-[#272d34] bg-[#14181d]">
        <button
          type="button"
          onClick={() => setTraceOpen((o) => !o)}
          className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left font-mono text-[10.5px] text-[#838d97] hover:text-[#b4bcc5]"
        >
          <span>
            Trace · {r.toolTraces.length} tools · {r.snapshot.passages.length} passages · {r.querySubgraph.edges.length} edges · {r.elapsedMs}ms
          </span>
          <ChevronDownIcon className={`h-3 w-3 transition ${traceOpen ? "rotate-180" : ""}`} />
        </button>
        {traceOpen && (
          <ol className="space-y-1 border-t border-[#272d34] px-2.5 py-2 text-[11px] text-[#b4bcc5]">
            {r.toolTraces.map((t) => (
              <li key={`${t.step}-${t.tool}`} className="space-y-0.5">
                <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                  <span className="text-[#8bbded]">{t.tool}</span>
                  <span className="text-[#838d97]">{t.durationMs} ms</span>
                </div>
                <div className="text-[#b4bcc5]">{t.summary}</div>
              </li>
            ))}
            <li className="pt-1 font-mono text-[10px] text-[#838d97]">
              Gate: {r.verificationReceipt.admittedCount} admitted · {r.verificationReceipt.withheldCount} withheld ·{" "}
              {r.verificationReceipt.spanVerifiedCount} exact spans · {r.verificationReceipt.llmProvider}
            </li>
          </ol>
        )}
      </div>

      {/* Withheld Claims Accordion */}
      {r.withheldClaims.length > 0 && (
        <div className="rounded-lg border border-[#ef4444]/30 bg-[#ef4444]/5">
          <button
            type="button"
            onClick={() => setWithheldOpen((o) => !o)}
            className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11px] font-medium text-[#fca5a5]"
          >
            <span>Withheld by Safety Gate ({r.withheldClaims.length})</span>
            <ChevronDownIcon className={`h-3 w-3 transition ${withheldOpen ? "rotate-180" : ""}`} />
          </button>
          {withheldOpen && (
            <ul className="space-y-1 border-t border-[#ef4444]/20 px-2.5 py-2 text-[11px]">
              {r.withheldClaims.map((c) => (
                <li key={c.id}>
                  <div className="font-semibold text-[#fecaca]">{c.title}</div>
                  <div className="text-[#fca5a5]/80">{c.withholdReason ?? "No exact verbatim span."}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Follow-ups */}
      {r.followUpPrompts.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {r.followUpPrompts.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => onFollowUp(f)}
              className="rounded-full border border-[#3987e5]/35 bg-[#3987e5]/10 px-2.5 py-0.5 text-[11px] text-[#8bbded] transition hover:bg-[#3987e5]/20"
            >
              {f}
            </button>
          ))}
        </div>
      )}

      <div className="text-[10px] text-[#838d97]">{r.disclaimer}</div>
    </div>
  );
}

function DarkMathReceipt({
  receipt,
  onOpenSource,
}: {
  receipt: MathReceipt;
  onOpenSource: (sourceNum: number, quote?: string) => void;
}) {
  if (receipt.status === "not_indicated") return null;
  if (receipt.status === "abstained_missing_weight") {
    return (
      <div className="rounded-lg border border-[#e8ab68]/40 bg-[#e8ab68]/10 p-2.5 text-[11.5px] text-[#ffe9b8]">
        <div className="flex items-center gap-1.5 font-semibold">
          <AlertIcon className="h-3.5 w-3.5" /> Weight Pending — fluid rate withheld
        </div>
        <div className="mt-1 text-[#b4bcc5]">{receipt.abstentionReason ?? "Patient weight required."}</div>
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-[#199e70]/40 bg-[#199e70]/10 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6ee7b7]">
          AST Math Verified · {receipt.formulaName}
        </span>
        {typeof receipt.formulaSourceNum === "number" && (
          <button
            type="button"
            onClick={() => onOpenSource(receipt.formulaSourceNum!, receipt.formulaQuote)}
            className="rounded border border-[#199e70]/50 bg-[#14181d] px-1.5 py-0.5 font-mono text-[10px] text-[#6ee7b7] hover:bg-[#232931]"
          >
            [{receipt.formulaSourceNum}]
          </button>
        )}
      </div>
      <div className="mt-1.5 space-y-0.5 font-mono text-[11px] text-[#e9ecf0]">
        {receipt.expressions.map((e) => (
          <div key={e.label} className="flex flex-wrap justify-between gap-2">
            <span className="text-[#838d97]">{e.label}</span>
            <span>
              {e.expression} = <strong className="text-[#6ee7b7]">{e.result}</strong>
            </span>
          </div>
        ))}
      </div>
      <div className="mt-1 text-[10.5px] text-[#b4bcc5]">{receipt.clinicalCaveat}</div>
    </div>
  );
}

function DarkClaimCard({
  claim,
  onOpenSource,
}: {
  claim: VerifiedClaim;
  onOpenSource: (sourceNum: number, quote?: string) => void;
}) {
  if (claim.status === "withheld" || claim.verifiedSpans.length === 0) return null;
  const borderClass = EPISTEMIC_BORDER[claim.epistemicKind] ?? "border-l-[#838d97]";
  return (
    <div className={`rounded-lg border border-[#272d34] border-l-2 ${borderClass} bg-[#14181d] p-2.5`}>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="font-mono text-[10px] uppercase tracking-wider text-[#b4bcc5]">{claim.epistemicKind}</span>
        <span className="font-mono text-[10px] text-[#6ee7b7]">
          {claim.auditMethod === "granite_isolated_quote_audit" ? "Quote Audited ✓" : "Exact Span ✓"}
        </span>
      </div>
      <div className="mt-1 text-[12.5px] font-semibold text-[#e9ecf0]">{claim.title}</div>
      <p className="mt-0.5 text-[12px] leading-snug text-[#b4bcc5]">{claim.text}</p>
      {claim.condition && <div className="mt-1 font-mono text-[10px] text-[#e8ab68]">If: {claim.condition}</div>}
      <div className="mt-2 space-y-1.5">
        {claim.verifiedSpans.map((sp, i) => (
          <div key={`${sp.passageId}-${i}`} className="rounded border border-[#272d34] bg-[#1a1e24] p-2">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-mono text-[10px] text-[#b4bcc5]">
                <span className="font-semibold text-[#ffe9b8]">[{sp.sourceNum}]</span> {sp.docTitle} · p.{sp.pageStart}
              </span>
              <button
                type="button"
                onClick={() => onOpenSource(sp.sourceNum, sp.quote)}
                className="shrink-0 rounded border border-[#e8ab68]/40 bg-[#14181d] px-1.5 py-0.5 text-[10px] font-medium text-[#e8ab68] hover:bg-[#232931]"
              >
                Read →
              </button>
            </div>
            {sp.quote && (
              <div className="mt-1 flex items-start gap-1 text-[11px] italic text-[#b4bcc5]">
                <QuoteIcon className="mt-0.5 h-3 w-3 shrink-0 text-[#838d97]" />
                <span className="line-clamp-2">&ldquo;{sp.quote}&rdquo;</span>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
