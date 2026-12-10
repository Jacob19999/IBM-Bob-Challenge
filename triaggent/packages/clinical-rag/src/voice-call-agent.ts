import type { CaseInput } from "@triaggent/shared";
import { computeFluidResuscitationReceipt } from "./arithmetic.js";
import { runClinicalChatTurn } from "./chat-agent.js";
import { buildQueryEvidenceSnapshot } from "./query-retriever.js";
import { resolveEffectiveCase } from "./rag-utils.js";
import { composeSpokenAnswer, spokenFluidSentence, VOICE_MAX_WORDS } from "./spoken.js";
import { countWords, toPlainSpeech, truncateWords } from "./text-utils.js";
import type {
  AgentToolTrace,
  BurnVisualObservation,
  ChatMessage,
  ClinicalTriageBundle,
  MathReceipt,
  VoiceTurnResult,
} from "./types.js";

// ---------------------------------------------------------------------------
// Mode 2B — live hands-free responder voice consultation. Thin spoken-mode
// wrapper around the grounded chat agent: same tools, same Flightline gate,
// but the reply is <= 65 plain-prose words with spoken source names.
// ---------------------------------------------------------------------------

export interface VoiceTurnInput {
  transcript: string;
  sessionId: string;
  caseInput?: CaseInput;
  triageBundle?: ClinicalTriageBundle;
  visualObservation?: BurnVisualObservation;
  history?: Array<Pick<ChatMessage, "role" | "content">>;
}

export interface VoiceTurnOutput extends VoiceTurnResult {
  sessionId: string;
  toolTraces: AgentToolTrace[];
  elapsedMs: number;
}

/** Final spoken-text sanitizer: plain prose, no markdown/brackets, <= 65 words. */
export function finalizeSpokenText(text: string, maxWords = VOICE_MAX_WORDS): string {
  const plain = toPlainSpeech(text).replace(/[[\]{}<>]/g, " ").replace(/\s+/g, " ").trim();
  return countWords(plain) > maxWords ? truncateWords(plain, maxWords) : plain;
}

export async function handleClinicalVoiceTurn(input: VoiceTurnInput): Promise<VoiceTurnOutput> {
  const res = await runClinicalChatTurn({
    message: input.transcript,
    history: (input.history ?? []).slice(-6).map((h) => ({ role: h.role, content: h.content })),
    caseInput: input.caseInput,
    triageBundle: input.triageBundle,
    visualObservation: input.visualObservation,
    responseStyle: "voice",
  });
  const spoken =
    res.spokenText ??
    composeSpokenAnswer({ abstained: res.abstained, mathReceipt: res.mathReceipt, claims: res.claims, snapshot: res.snapshot });
  return {
    sessionId: input.sessionId,
    spokenText: finalizeSpokenText(spoken),
    abstained: res.abstained,
    citations: res.claims.flatMap((c) => c.verifiedSpans),
    mathReceipt: res.mathReceipt,
    snapshot: res.snapshot,
    toolTraces: res.toolTraces,
    elapsedMs: res.elapsedMs,
  };
}

export interface SpokenFluidArgs {
  ageYears?: number;
  weightKg?: number;
  tbsaPercent?: number;
  electricalVoltage?: CaseInput["electricalVoltage"];
  mechanism?: CaseInput["mechanism"];
}

/**
 * Retell `compute_fluid_rate` tool: AST-verified rate or an explicit
 * missing-weight abstention. Never assumes a default weight.
 */
export function computeSpokenFluidRate(args: SpokenFluidArgs): { result: string; receipt: MathReceipt | null } {
  if (typeof args.ageYears !== "number" || typeof args.tbsaPercent !== "number") {
    return {
      result: "I need the patient's age and percent total body surface area burned before I can run the verified fluid formula.",
      receipt: null,
    };
  }
  const mechanism = args.mechanism ?? (args.electricalVoltage && args.electricalVoltage !== "none" ? "electrical" : "flame");
  const { caseInput } = resolveEffectiveCase({
    ageYears: args.ageYears,
    tbsaPercent: args.tbsaPercent,
    weightKg: args.weightKg,
    mechanism,
    electricalVoltage: args.electricalVoltage,
  });
  const { snapshot } = buildQueryEvidenceSnapshot({
    query: "burn fluid resuscitation formula lactated ringer 2 ml kg tbsa half first 8 hours",
    caseInput,
    maxPassages: 6,
  });
  const receipt = computeFluidResuscitationReceipt(caseInput, snapshot);
  return { result: finalizeSpokenText(spokenFluidSentence(receipt, snapshot) ?? ""), receipt };
}
