import { NextResponse } from "next/server";
import { z } from "zod";
import { analyzeBurnImage, runClinicalChatTurn, type ClinicalTriageBundle } from "@triaggent/clinical-rag";
import type { BurnVisualObservation } from "@triaggent/clinical-rag/types";
import type { CaseInput } from "@triaggent/shared";
import { auditNonBlocking } from "../_lib/audit";
import {
  FiltersSchema,
  HistorySchema,
  LooseObject,
  parseCaseContext,
  sanitizeCandidates,
  sanitizeVisualObservation,
  tooLarge,
} from "../_lib/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ChatSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  history: HistorySchema,
  caseInput: z.unknown().optional(),
  caseId: z.string().max(80).optional(),
  triageBundle: LooseObject.optional(),
  candidates: z.array(z.unknown()).max(10).optional(),
  visualObservation: z.unknown().optional(),
  responseStyle: z.enum(["chat", "voice"]).optional(),
  filters: FiltersSchema,
  imageBase64: z.string().optional(),
  mimeType: z.string().optional(),
});

export async function POST(req: Request) {
  if (tooLarge(req, 9_000_000)) return NextResponse.json({ error: "payload too large" }, { status: 413 });
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const parsed = ChatSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: "validation failed", details: parsed.error.flatten() }, { status: 422 });
  }
  const body = parsed.data;
  const ctx = parseCaseContext(body.caseInput);

  try {
    let visual: BurnVisualObservation | undefined = sanitizeVisualObservation(body.visualObservation);
    let analyzedNow: BurnVisualObservation | undefined;
    if (body.imageBase64) {
      analyzedNow = await analyzeBurnImage({
        imageBase64: body.imageBase64,
        mimeType: body.mimeType ?? "image/jpeg",
        caseContext: ctx.partial,
      });
      if (analyzedNow.status === "analyzed") visual = analyzedNow;
    }
    const res = await runClinicalChatTurn({
      message: body.message,
      history: body.history,
      caseInput: (ctx.full ?? ctx.partial) as CaseInput | undefined,
      // Snapshot passages are re-read from the corpus inside the agent.
      triageBundle: body.triageBundle as unknown as ClinicalTriageBundle | undefined,
      candidates: sanitizeCandidates(body.candidates),
      visualObservation: visual,
      responseStyle: body.responseStyle ?? "chat",
      filters: body.filters,
    });
    auditNonBlocking(
      "rag_chat_turn",
      {
        snapshot_id: res.snapshot.snapshotId,
        admitted_count: res.claims.length,
        withheld_count: res.withheldClaims.length,
        abstained: res.abstained,
        tool_count: res.toolTraces.length,
        has_photo_observation: Boolean(visual),
        llm_provider: res.verificationReceipt.llmProvider,
      },
      body.caseId,
    );
    return NextResponse.json({ ...res, visualObservation: analyzedNow });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
