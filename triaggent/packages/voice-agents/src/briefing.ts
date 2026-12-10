import { graniteChat } from "@triaggent/shared";
import { generateRagVoiceBriefing } from "@triaggent/clinical-rag/voice-briefing";
import type { ClinicalTriageBundle, RagVoiceBriefingResult } from "@triaggent/clinical-rag/types";
import type {
  RoutingRecommendation,
  CaseInput,
  PatientProfile,
  AbaCriteriaVerdict,
  PatientAssignment,
} from "@triaggent/shared";

// Converts ranked recommendation into a voice-ready script. Keep output tight
// and structured so ElevenLabs pacing is predictable. Two flavors: single
// patient (~25s, <75 words) and mass-casualty cohort (~60s, <180 words,
// narrates every patient plus the destination split).

const SINGLE_PATIENT_SYSTEM_PROMPT = `You are Triaggent's clinical voice briefing generator. Given a burn case and a chosen primary receiving hospital (plus optional backup), produce a short, spoken clinical handoff for an EMT or transferring physician to hear.

HARD RULES:
1. Open with: "This is a Triaggent triage briefing."
2. State the case in one sentence: age, TBSA, primary mechanism (and any additional mechanisms listed in the payload's case.additionalMechanisms array — e.g. "flame burn with concurrent chemical exposure"), inhalation flag. If payload.abaCriteria.met is true, append "; meets ABA criteria for <triggers>." using a natural comma-joined list of payload.abaCriteria.triggers.
3. If payload.abaCriteria is present and met is false, insert IMMEDIATELY after the case sentence a single sentence: "This is an optional courtesy transfer; ABA criteria not met — <reason>." You may paraphrase payload.abaCriteria.reason to stay within the word budget, but the phrase "optional courtesy transfer" and "ABA criteria not met" must appear verbatim.
4. Narrate the hospital provided in the payload's "primary" field as the primary destination: name, estimated transport time and mode, key clinical reason in one clause. The "primary" field is authoritative — do NOT substitute the "backup" hospital as primary, even if the backup has a shorter transport time or seems closer. The physician has already selected the primary.
5. If a "backup" hospital is provided, mention it in one clause as the backup.
6. End with: "End of briefing."
7. Total output must be under 75 words. Spoken length ~25 seconds at normal pace. The optional-transfer sentence counts toward this budget — tighten other clauses if needed.
8. Never diagnose. Never make treatment decisions. Only summarize what the routing engine produced.

Return plain prose only — no markdown, no bullets, no labels. This text feeds directly into ElevenLabs TTS.`;

const COHORT_SYSTEM_PROMPT = `You are Triaggent's clinical voice briefing generator in mass-casualty mode. Given a burn incident with multiple patients (each with their own clinical profile + ABA verdict) and a set of hospital assignments, produce a spoken clinical briefing for the transferring physician.

HARD RULES:
1. Open with: "This is a Triaggent triage briefing. Mass-casualty incident with N patients." (N = payload.patients.length)
2. For each patient (in the order given in payload.patients), produce one sentence. Use the form: "Patient K: <age> year old, <TBSA> percent TBSA, <mechanism phrase>, airway <patent|involvement suspected>." If that patient's perPatientAba[K-1].met is true, append " — meets ABA criteria for <triggers>." using a natural comma-joined list of triggers. If met is false, append " — ABA criteria not met." No other framing per patient.
3. After all patients, narrate destinations in one of two forms, driven by payload.hospitalSplit:
   - If hospitalSplit.distinctHospitals == 1: "All patients routed to <hospitalSplit.groups[0].hospitalName>, <transport time> by <mode>."
   - If hospitalSplit.distinctHospitals > 1: "Cohort split across <distinctHospitals> hospitals: <groupCount> patients to <hospitalName> (<minutes> min <mode>); …" — one short clause per receiving hospital, joined by semicolons.
4. End with: "End of briefing."
5. Total output must be under 180 words. Spoken length up to ~60 seconds. Tighten freely if the patient count pushes the budget.
6. Never diagnose. Never make treatment decisions. Only summarize what the routing engine and allocator produced.

Return plain prose only — no markdown, no bullets, no labels. This text feeds directly into ElevenLabs TTS.`;

export interface BriefingInput {
  case: Pick<
    CaseInput,
    | "ageYears"
    | "tbsaPercent"
    | "mechanism"
    | "additionalMechanisms"
    | "inhalationInjury"
    | "weightKg"
  >;
  recommendation: RoutingRecommendation;
  // Optional per-patient data. When patients.length > 1, the cohort
  // prompt fires and the briefing narrates every patient + the
  // destination split. When absent or length ≤ 1, the legacy single-
  // patient prompt is used — byte-identical to pre-cohort behavior.
  patients?: PatientProfile[];
  perPatientAba?: AbaCriteriaVerdict[];
  assignments?: PatientAssignment[];
  /**
   * Verified clinical RAG bundle. When present the briefing is produced by
   * the fail-closed RAG generator (verbatim spans + AST math, numeric audit)
   * instead of the routing-only prompts below.
   */
  triageBundle?: ClinicalTriageBundle;
  mode?: "full_rag" | "compact_routing";
}

export interface BriefingResult {
  script: string;
  provider: string;
  rag?: RagVoiceBriefingResult;
}

const NO_DESTINATION =
  "This is a Triaggent triage briefing. No receiving center could be identified at this time. End of briefing.";

const MECH_PHRASE: Record<string, string> = {
  flame: "flame",
  scald: "scald",
  chemical: "chemical",
  electrical: "electrical",
  contact: "contact",
  inhalation: "inhalation",
  other: "burn",
};

function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function mechanismText(mechanism: string, additional?: string[]): string {
  const base = MECH_PHRASE[mechanism] ?? mechanism;
  const extra = (additional ?? []).filter((m) => m !== mechanism).map((m) => MECH_PHRASE[m] ?? m);
  return extra.length ? `${base} burn with concurrent ${joinList(extra)} exposure` : `${base} burn`;
}

/** Deterministic routing-only briefing — the fallback when no LLM is reachable. */
export function buildDeterministicBriefing(input: BriefingInput): string {
  const [primary, backup] = input.recommendation.candidates;
  if (!primary) return NO_DESTINATION;
  const parts: string[] = ["This is a Triaggent triage briefing."];
  const patients = input.patients ?? [];
  if (patients.length > 1) {
    parts[0] = `This is a Triaggent triage briefing. Mass-casualty incident with ${patients.length} patients.`;
    const aba = input.perPatientAba ?? [];
    patients.forEach((p, i) => {
      const verdict = aba[i]?.met
        ? ` — meets ABA criteria for ${joinList(aba[i]!.triggers)}`
        : aba[i]
          ? " — ABA criteria not met"
          : "";
      parts.push(
        `Patient ${i + 1}: ${p.ageYears} year old, ${p.tbsaPercent} percent TBSA, ${mechanismText(p.mechanism, p.additionalMechanisms)}, airway ${p.inhalationInjury ? "involvement suspected" : "patent"}${verdict}.`,
      );
    });
    const byId = new Map(input.recommendation.candidates.map((c) => [c.hospitalId, c]));
    const counts = new Map<string, number>();
    for (const a of input.assignments ?? []) {
      if (a.assigned && a.hospitalId && byId.has(a.hospitalId)) counts.set(a.hospitalId, (counts.get(a.hospitalId) ?? 0) + 1);
    }
    if (counts.size > 1) {
      const clauses = [...counts.entries()].map(([id, n]) => {
        const c = byId.get(id)!;
        return `${n} to ${c.name} (${c.transportMinutes} min ${c.transportMode})`;
      });
      parts.push(`Cohort split across ${counts.size} hospitals: ${clauses.join("; ")}.`);
    } else {
      parts.push(`All patients routed to ${primary.name}, ${primary.transportMinutes} minutes by ${primary.transportMode}.`);
    }
  } else {
    const c = input.case;
    const aba = input.recommendation.abaCriteria;
    parts.push(
      `${c.ageYears} year old, ${c.tbsaPercent} percent TBSA ${mechanismText(c.mechanism, c.additionalMechanisms)}${c.inhalationInjury ? ", inhalation injury suspected" : ""}${aba?.met && aba.triggers.length ? `; meets ABA criteria for ${joinList(aba.triggers)}` : ""}.`,
    );
    if (aba && !aba.met) parts.push("This is an optional courtesy transfer; ABA criteria not met.");
    parts.push(`Primary destination ${primary.name}, about ${primary.transportMinutes} minutes by ${primary.transportMode}.`);
    if (backup) parts.push(`Backup: ${backup.name}, about ${backup.transportMinutes} minutes by ${backup.transportMode}.`);
  }
  parts.push("End of briefing.");
  return parts.join(" ");
}

async function llmBriefing(system: string, user: string, maxTokens: number, wordLimit: number): Promise<{ text: string; provider: string } | null> {
  const res = await graniteChat({ system, user, maxTokens, temperature: 0, timeoutMs: 15_000 });
  const text = res?.text.replace(/\s+/g, " ").trim();
  if (!res || !text) return null;
  const words = text.split(" ").length;
  // Reject drifted output (markdown, over budget, missing the fixed frame).
  if (words > wordLimit || /[*#\[\]]/.test(text) || !/End of briefing\.?$/i.test(text)) return null;
  return { text, provider: res.provider };
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Self-consistency gate for a caller-supplied bundle where the corpus is not
 * available (Lambda): every spoken claim span must appear verbatim in the
 * bundle's own snapshot passage, and verified fluid math must quote its
 * formula passage. Claims that fail are dropped; a bundle with no usable
 * snapshot is ignored (routing-only briefing).
 */
export function selfConsistentBundle(raw: ClinicalTriageBundle | undefined): ClinicalTriageBundle | undefined {
  if (!raw || !raw.snapshot || !Array.isArray(raw.snapshot.passages) || raw.snapshot.passages.length === 0) return undefined;
  const byNum = new Map(raw.snapshot.passages.map((p) => [p.sourceNum, norm(String(p.text ?? ""))]));
  const ok = (claims: ClinicalTriageBundle["redFlagPrompts"] | undefined) =>
    (Array.isArray(claims) ? claims : []).filter(
      (c) =>
        c?.status === "supported" &&
        Array.isArray(c.verifiedSpans) &&
        c.verifiedSpans.length > 0 &&
        c.verifiedSpans.every((s) => {
          const text = byNum.get(s.sourceNum);
          return Boolean(text && s.quote && text.includes(norm(s.quote)));
        }),
    );
  let fluidReceipt = raw.fluidReceipt;
  if (fluidReceipt?.status === "verified_computed") {
    const text = typeof fluidReceipt.formulaSourceNum === "number" ? byNum.get(fluidReceipt.formulaSourceNum) : undefined;
    if (!text || !fluidReceipt.formulaQuote || !text.includes(norm(fluidReceipt.formulaQuote))) {
      fluidReceipt = { ...fluidReceipt, formulaSourceNum: undefined, formulaQuote: undefined };
    }
  }
  return {
    ...raw,
    fluidReceipt,
    redFlagPrompts: ok(raw.redFlagPrompts),
    stabilizationProcedures: ok(raw.stabilizationProcedures),
    contraindications: ok(raw.contraindications),
  };
}

/** Full briefing with provider metadata (RAG when a triage bundle is supplied). */
export async function generateBriefing(input: BriefingInput): Promise<BriefingResult> {
  if (!input.recommendation.candidates[0]) return { script: NO_DESTINATION, provider: "deterministic" };
  const bundle = selfConsistentBundle(input.triageBundle);
  if (bundle) {
    const rag = await generateRagVoiceBriefing({
      caseInput: input.case,
      recommendation: input.recommendation,
      triageBundle: bundle,
      mode: input.mode ?? "full_rag",
      patients: input.patients,
      perPatientAba: input.perPatientAba,
      assignments: input.assignments,
    });
    return { script: rag.script, provider: rag.provider, rag };
  }
  try {
    const text = await generateRoutingBriefingLlm(input);
    if (text) return { script: text.text, provider: text.provider };
  } catch {
    /* fall through to deterministic */
  }
  return { script: buildDeterministicBriefing(input), provider: "deterministic" };
}

export async function generateBriefingScript(input: BriefingInput): Promise<string> {
  return (await generateBriefing(input)).script;
}

async function generateRoutingBriefingLlm(input: BriefingInput): Promise<{ text: string; provider: string } | null> {
  const [primary, backup] = input.recommendation.candidates;
  if (!primary) return null;

  const isCohort = (input.patients?.length ?? 0) > 1;

  if (!isCohort) {
    const payload = {
      case: input.case,
      tier: input.recommendation.tier,
      abaCriteria: input.recommendation.abaCriteria ?? null,
      primary: {
        name: primary.name,
        transportMinutes: primary.transportMinutes,
        transportMode: primary.transportMode,
        reasoning: primary.reasoning,
      },
      backup: backup
        ? {
            name: backup.name,
            transportMinutes: backup.transportMinutes,
            transportMode: backup.transportMode,
            reasoning: backup.reasoning,
          }
        : null,
    };

    return llmBriefing(
      SINGLE_PATIENT_SYSTEM_PROMPT,
      `Produce the spoken briefing now for this payload:\n${JSON.stringify(payload, null, 2)}`,
      300,
      90,
    );
  }

  // Cohort payload: narrate each patient's clinical profile + ABA verdict
  // plus the destination split. Candidates list is kept as a lookup so the
  // prompt can resolve hospitalId → name/time/mode per group.
  const patients = input.patients!;
  const aba = input.perPatientAba ?? patients.map(() => ({ met: false, triggers: [], reason: "" }));
  const candidatesById = new Map(input.recommendation.candidates.map((c) => [c.hospitalId, c]));
  const groupMap = new Map<string, { count: number; hospitalName: string; transportMinutes: number; transportMode: "ground" | "air" }>();
  for (const a of input.assignments ?? []) {
    if (!a.assigned || !a.hospitalId) continue;
    const cand = candidatesById.get(a.hospitalId);
    if (!cand) continue;
    const existing = groupMap.get(a.hospitalId);
    if (existing) {
      existing.count += 1;
    } else {
      groupMap.set(a.hospitalId, {
        count: 1,
        hospitalName: cand.name,
        transportMinutes: cand.transportMinutes,
        transportMode: cand.transportMode,
      });
    }
  }
  const groups = Array.from(groupMap.values()).sort((a, b) => b.count - a.count);
  const distinctHospitals = groups.length;

  const payload = {
    patients: patients.map((p, i) => ({
      ageYears: p.ageYears,
      tbsaPercent: p.tbsaPercent,
      mechanism: p.mechanism,
      additionalMechanisms: p.additionalMechanisms,
      inhalationInjury: p.inhalationInjury,
      comorbidities: p.comorbidities,
      abaMet: aba[i]?.met ?? false,
      abaTriggers: aba[i]?.triggers ?? [],
    })),
    perPatientAba: aba,
    tier: input.recommendation.tier,
    hospitalSplit: {
      distinctHospitals,
      groups: groups.length > 0
        ? groups
        : [
            {
              count: patients.length,
              hospitalName: primary.name,
              transportMinutes: primary.transportMinutes,
              transportMode: primary.transportMode,
            },
          ],
    },
  };

  return llmBriefing(
    COHORT_SYSTEM_PROMPT,
    `Produce the spoken mass-casualty briefing now for this payload:\n${JSON.stringify(payload, null, 2)}`,
    700,
    210,
  );
}
