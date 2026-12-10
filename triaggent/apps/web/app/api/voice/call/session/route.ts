import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createRetellWebCall } from "../../../_lib/voice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SessionSchema = z.object({
  caseId: z.string().max(80).optional(),
  caseSummary: z.string().max(400).optional(),
  triageSnapshotId: z.string().max(80).optional(),
});

export async function POST(req: Request) {
  let payload: unknown = {};
  try {
    payload = await req.json();
  } catch {
    payload = {};
  }
  const parsed = SessionSchema.safeParse(payload ?? {});
  if (!parsed.success) {
    return NextResponse.json({ error: "validation failed", details: parsed.error.flatten() }, { status: 422 });
  }
  const sessionId = `vs_${randomUUID().slice(0, 12)}`;
  const apiKey = process.env.RETELL_API_KEY?.trim();
  const agentId = process.env.RETELL_CLINICAL_AGENT_ID?.trim();
  if (apiKey && agentId) {
    try {
      const call = await createRetellWebCall({
        apiKey,
        agentId,
        metadata: {
          session_id: sessionId,
          case_id: parsed.data.caseId ?? "",
          triage_snapshot_id: parsed.data.triageSnapshotId ?? "",
        },
        dynamicVariables: { case_summary: parsed.data.caseSummary ?? "No active case summary." },
      });
      return NextResponse.json({ mode: "retell_web_call", accessToken: call.access_token, callId: call.call_id, sessionId });
    } catch (err) {
      return NextResponse.json({
        mode: "browser_voice_fallback",
        sessionId,
        reason: `Retell web call unavailable (${err instanceof Error ? err.message : "error"}) — using browser hands-free RAG voice session`,
      });
    }
  }
  return NextResponse.json({
    mode: "browser_voice_fallback",
    sessionId,
    reason: "Retell clinical voice agent not configured — using browser hands-free RAG voice session",
  });
}
