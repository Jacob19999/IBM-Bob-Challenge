// Server-only module (imported exclusively by route handlers).
import { z } from "zod";
import { CaseInputBaseSchema, CaseInputSchema, type CaseInput } from "@triaggent/shared";
import { BurnRegionSchema, type RankedCandidate } from "@triaggent/shared";
import type { BurnVisualObservation, VisualDepthCue } from "@triaggent/clinical-rag/types";

/** Partial case context (chat / knowledge queries). Every field optional. */
export const PartialCaseSchema = CaseInputBaseSchema.partial();

export const FiltersSchema = z
  .object({
    collections: z.array(z.string().max(80)).max(12).optional(),
    authorityTiers: z.array(z.string().max(80)).max(8).optional(),
    clinicalTags: z.array(z.string().max(80)).max(24).optional(),
  })
  .optional();

export const HistorySchema = z
  .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) }))
  .max(12)
  .optional();

/** Structural sniff only — contents are re-grounded server-side (rehydrateTriageBundle). */
export const LooseObject = z.record(z.unknown());

/** Full case if it validates, else the partial fields (as a CaseInput-shaped object for the agent). */
export function parseCaseContext(raw: unknown): { full: CaseInput | null; partial: Partial<CaseInput> | undefined } {
  if (raw === undefined || raw === null) return { full: null, partial: undefined };
  const full = CaseInputSchema.safeParse(raw);
  if (full.success) return { full: full.data, partial: full.data };
  const partial = PartialCaseSchema.safeParse(raw);
  return { full: null, partial: partial.success ? (partial.data as Partial<CaseInput>) : undefined };
}

export function csv(v: string | null): string[] | undefined {
  if (!v) return undefined;
  const out = v.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 24);
  return out.length ? out : undefined;
}


const DEPTHS: VisualDepthCue[] = ["superficial", "partial_superficial", "partial_deep", "full_thickness", "mixed", "indeterminate"];

const strList = (v: unknown, n: number, len: number): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((s) => s.slice(0, len)).slice(0, n) : [];

/**
 * Client-held photo observation → server-trusted subset. Its terms only widen
 * retrieval; follow-up claims are dropped (they are recomputed when needed).
 * Image bytes never travel with an observation.
 */
export function sanitizeVisualObservation(raw: unknown): BurnVisualObservation | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Partial<BurnVisualObservation>;
  if (o.status !== "analyzed") return undefined;
  return {
    observationId: typeof o.observationId === "string" ? o.observationId.slice(0, 40) : "vobs_client",
    status: "analyzed",
    provider: o.provider,
    model: typeof o.model === "string" ? o.model.slice(0, 80) : undefined,
    disclaimer: typeof o.disclaimer === "string" ? o.disclaimer.slice(0, 300) : "",
    visualCues: strList(o.visualCues, 8, 160),
    suggestedDepthCue: DEPTHS.includes(o.suggestedDepthCue as VisualDepthCue) ? (o.suggestedDepthCue as VisualDepthCue) : "indeterminate",
    visibleRegionSignals: strList(o.visibleRegionSignals, 8, 40).filter((r) => BurnRegionSchema.safeParse(r).success) as BurnVisualObservation["visibleRegionSignals"],
    circumferentialRiskFlag: o.circumferentialRiskFlag === true,
    airwayExposureVisualFlag: o.airwayExposureVisualFlag === true,
    imageLimitations: strList(o.imageLimitations, 8, 200),
    ragQueryTerms: strList(o.ragQueryTerms, 8, 60),
    groundedFollowUpClaims: [],
  };
}

/** Routing candidates are non-clinical display data; keep a bounded, typed subset. */
export function sanitizeCandidates(raw: unknown): RankedCandidate[] {
  if (!Array.isArray(raw)) return [];
  const out: RankedCandidate[] = [];
  for (const c of raw.slice(0, 10)) {
    if (!c || typeof c !== "object") continue;
    const r = c as Partial<RankedCandidate>;
    if (typeof r.hospitalId !== "string" || typeof r.name !== "string") continue;
    out.push({
      ...(r as RankedCandidate),
      hospitalId: r.hospitalId.slice(0, 80),
      name: r.name.replace(/[\u0000-\u001f]+/g, " ").slice(0, 120),
      transportMinutes: typeof r.transportMinutes === "number" && Number.isFinite(r.transportMinutes) ? Math.round(r.transportMinutes) : 0,
      transportMode: r.transportMode === "air" ? "air" : "ground",
      reasoning: typeof r.reasoning === "string" ? r.reasoning.slice(0, 400) : "",
    });
  }
  return out;
}

export function tooLarge(req: Request, maxBytes: number): boolean {
  const len = Number(req.headers.get("content-length") ?? "0");
  return Number.isFinite(len) && len > maxBytes;
}
