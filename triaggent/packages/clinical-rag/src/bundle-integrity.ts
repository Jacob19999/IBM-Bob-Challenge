import type { CaseInput, PrenotifRagSummary } from "@triaggent/shared";
import { classifyAbaCriteria, evaluateBurnDecision } from "@triaggent/criteria-pack-burn";
import { computeFluidResuscitationReceipt } from "./arithmetic.js";
import { getCorpusIndex } from "./corpus-loader.js";
import { shortSourceTitle } from "./text-utils.js";
import type { ClinicalTriageBundle, EvidenceSnapshot, SnapshotPassage, VerifiedClaim } from "./types.js";
import { exactSpan } from "./verifier.js";

// ---------------------------------------------------------------------------
// Server-side integrity for client-supplied artifacts. Routes accept a
// previously computed ClinicalTriageBundle from the browser (so briefings and
// chat do not re-run the whole pipeline), but nothing in it is trusted:
// passages are re-read from the corpus by id, every span is re-checked with
// exactSpan(), and the rule engine + AST math are recomputed.
// ---------------------------------------------------------------------------

export function rehydrateSnapshot(snapshot: EvidenceSnapshot | undefined): EvidenceSnapshot | null {
  if (!snapshot || !Array.isArray(snapshot.passages)) return null;
  const index = getCorpusIndex();
  const passages: SnapshotPassage[] = [];
  for (const p of snapshot.passages) {
    const real = p && typeof p.passage_id === "string" ? index.passageById.get(p.passage_id) : undefined;
    if (!real || typeof p.sourceNum !== "number") continue;
    passages.push({
      ...real,
      sourceNum: p.sourceNum,
      retrievalScore: typeof p.retrievalScore === "number" ? p.retrievalScore : 0,
      retrievalChannels: Array.isArray(p.retrievalChannels) ? p.retrievalChannels : ["bm25"],
    });
  }
  const passageIds = new Set(passages.map((p) => p.passage_id));
  const activeGraphEdges = (Array.isArray(snapshot.activeGraphEdges) ? snapshot.activeGraphEdges : [])
    .map((ed) => (index.edgesByNodeId.get(ed?.source) ?? []).find((g) => g.target === ed.target && g.relation === ed.relation))
    .filter((ed): ed is NonNullable<typeof ed> => Boolean(ed) && ed!.evidence.some((ev) => passageIds.has(ev.passage_id)));
  return {
    snapshotId: typeof snapshot.snapshotId === "string" ? snapshot.snapshotId.slice(0, 64) : "rehydrated",
    createdAt: typeof snapshot.createdAt === "string" ? snapshot.createdAt : new Date().toISOString(),
    corpusVersion: index.corpusVersion,
    corpusSha256: index.corpusSha256,
    graphSchema: index.graphSchema,
    graphStats: index.graphStats,
    plannerSubQueries: Array.isArray(snapshot.plannerSubQueries) ? snapshot.plannerSubQueries.slice(0, 20).map(String) : [],
    passages,
    activeGraphEdges,
  };
}

function reverifyClaims(claims: unknown, snapshot: EvidenceSnapshot): VerifiedClaim[] {
  if (!Array.isArray(claims)) return [];
  const byNum = new Map(snapshot.passages.map((p) => [p.sourceNum, p]));
  const out: VerifiedClaim[] = [];
  for (const c of claims as VerifiedClaim[]) {
    if (!c || c.status !== "supported" || !Array.isArray(c.verifiedSpans) || c.verifiedSpans.length === 0) continue;
    const spans = c.verifiedSpans.flatMap((s) => {
      const p = byNum.get(s?.sourceNum);
      if (!p || p.passage_id !== s.passageId) return [];
      const span = exactSpan(p.text, s.quote);
      return span
        ? [{ ...s, docTitle: p.doc_title, authorityTier: p.authority_tier, parserUsed: p.parser_used, pageStart: p.page_start, sectionPath: p.section_path, quote: span.quote, start: span.start, end: span.end }]
        : [];
    });
    if (spans.length !== c.verifiedSpans.length) continue;
    out.push({ ...c, verifiedSpans: spans });
  }
  return out;
}

/**
 * Re-ground a client-supplied triage bundle against the corpus. Returns null
 * if the payload is not a usable bundle (callers then re-run triage).
 */
export function rehydrateTriageBundle(raw: unknown, caseInput: CaseInput): ClinicalTriageBundle | null {
  if (!raw || typeof raw !== "object") return null;
  const b = raw as ClinicalTriageBundle;
  const snapshot = rehydrateSnapshot(b.snapshot);
  if (!snapshot || snapshot.passages.length === 0) return null;
  const abaCriteria = classifyAbaCriteria(caseInput);
  const burnDecision = evaluateBurnDecision(caseInput);
  return {
    ...b,
    abaCriteria,
    burnDecision,
    snapshot,
    fluidReceipt: computeFluidResuscitationReceipt(caseInput, snapshot),
    redFlagPrompts: reverifyClaims(b.redFlagPrompts, snapshot),
    stabilizationProcedures: reverifyClaims(b.stabilizationProcedures, snapshot),
    contraindications: reverifyClaims(b.contraindications, snapshot),
    unresolvedGaps: Array.isArray(b.unresolvedGaps) ? b.unresolvedGaps.filter((g) => typeof g === "string").slice(0, 12) : [],
    hospitalRationales: [],
  };
}

/** True when `text` appears verbatim (whitespace-normalized) in some corpus passage. */
export function isVerbatimInCorpus(text: string): boolean {
  const t = text.trim();
  if (t.length < 8) return false;
  const index = getCorpusIndex();
  for (const hit of index.bm25Search(t, 25)) {
    if (exactSpan(hit.passage.text, t)) return true;
  }
  return false;
}

const AIRWAY_ALERT = "Suspected airway involvement; prepare early airway team";

/**
 * Sanitize a client-supplied PrenotifRagSummary before it is spoken on a real
 * phone call: free-text clauses must be verbatim corpus text, titles must be
 * real document titles, numbers must be finite.
 */
export function sanitizePrenotifRagSummary(raw: unknown): PrenotifRagSummary | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as PrenotifRagSummary;
  const index = getCorpusIndex();
  const realTitles = new Set(index.documents.map((d) => shortSourceTitle(d.title)));
  const verbatim = (s: unknown): string | null => {
    if (typeof s !== "string") return null;
    const clean = s.replace(/\s+/g, " ").trim().slice(0, 240);
    return clean && isVerbatimInCorpus(clean) ? clean : null;
  };
  let chemicalAgentProtocol: string | null = null;
  if (typeof r.chemicalAgentProtocol === "string") {
    const [agent, ...rest] = r.chemicalAgentProtocol.split("; ");
    const tail = rest.join("; ");
    const agentClean = (agent ?? "").replace(/[^A-Za-z0-9 ()%.,-]/g, "").trim().slice(0, 60);
    if (tail === "decontamination status to be confirmed on arrival" && agentClean) {
      chemicalAgentProtocol = `${agentClean}; ${tail}`;
    } else if (tail && verbatim(tail)) {
      chemicalAgentProtocol = agentClean ? `${agentClean}; ${verbatim(tail)}` : verbatim(tail);
    } else if (!tail && verbatim(agent)) {
      chemicalAgentProtocol = verbatim(agent);
    }
  }
  const rate = typeof r.fluidRateMlHr === "number" && Number.isFinite(r.fluidRateMlHr) && r.fluidRateMlHr > 0 && r.fluidRateMlHr < 5000
    ? Math.round(r.fluidRateMlHr)
    : null;
  return {
    routePolicy: r.routePolicy,
    fluidRateMlHr: rate,
    weightPending: rate === null && r.weightPending === true,
    airwayAlert: r.airwayAlert === AIRWAY_ALERT ? AIRWAY_ALERT : null,
    chemicalAgentProtocol,
    stagedTraumaLeg1:
      typeof r.stagedTraumaLeg1 === "string" ? r.stagedTraumaLeg1.replace(/[^A-Za-z0-9 '&().,-]/g, "").slice(0, 80) : null,
    topContraindication: verbatim(r.topContraindication),
    verifiedSourceTitles: Array.isArray(r.verifiedSourceTitles)
      ? r.verifiedSourceTitles.filter((t): t is string => typeof t === "string" && realTitles.has(t)).slice(0, 3)
      : [],
  };
}
