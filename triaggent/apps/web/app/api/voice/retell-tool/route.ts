import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { computeSpokenFluidRate, handleClinicalVoiceTurn } from "@triaggent/clinical-rag";
import { ElectricalVoltageSchema, MechanismSchema, type CaseInput } from "@triaggent/shared";
import { auditNonBlocking } from "../../_lib/audit";
import { verifyRetellSignature } from "../../_lib/voice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Retell Custom Function webhook: { call, name, args } → { result, ... }.
// `result` is what the live voice agent speaks; it is always grounded
// (verified spans / AST math) or an explicit abstention.

function num(v: unknown): number | undefined {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
}

export async function POST(req: Request) {
  const raw = await req.text();
  const secret = process.env.RETELL_WEBHOOK_SECRET?.trim() || process.env.RETELL_API_KEY?.trim();
  if (secret && !verifyRetellSignature(raw, req.headers.get("x-retell-signature"), secret)) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }
  let body: { call?: { call_id?: string }; name?: string; args?: unknown };
  try {
    body = JSON.parse(raw) as typeof body;
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  let args: Record<string, unknown> = {};
  if (typeof body.args === "string") {
    try {
      args = JSON.parse(body.args) as Record<string, unknown>;
    } catch {
      args = {};
    }
  } else if (body.args && typeof body.args === "object") {
    args = body.args as Record<string, unknown>;
  }
  const callId = typeof body.call?.call_id === "string" ? body.call.call_id.slice(0, 80) : `rt_${randomUUID().slice(0, 10)}`;

  if (body.name === "query_clinical_rag") {
    const question = typeof args.question === "string" ? args.question.trim().slice(0, 1000) : "";
    if (!question) return NextResponse.json({ result: "Please repeat the clinical question.", citations: [] });
    const mech = MechanismSchema.safeParse(args.mechanism);
    const partial: Partial<CaseInput> = {
      ageYears: num(args.age_years),
      weightKg: num(args.weight_kg),
      tbsaPercent: num(args.tbsa_percent),
      mechanism: mech.success ? mech.data : undefined,
      chemicalAgent: typeof args.chemical_agent === "string" ? args.chemical_agent.slice(0, 120) : undefined,
    };
    const turn = await handleClinicalVoiceTurn({ transcript: question, sessionId: callId, caseInput: partial as CaseInput });
    auditNonBlocking("rag_voice_tool_turn", {
      call_id: callId,
      snapshot_id: turn.snapshot.snapshotId,
      abstained: turn.abstained,
      citation_count: turn.citations.length,
    });
    return NextResponse.json({
      result: turn.spokenText,
      abstained: turn.abstained,
      citations: turn.citations.slice(0, 6).map((c) => ({ doc: c.docTitle, page: c.pageStart, quote: c.quote })),
    });
  }

  if (body.name === "compute_fluid_rate") {
    const voltage = ElectricalVoltageSchema.safeParse(args.electrical_voltage);
    const out = computeSpokenFluidRate({
      ageYears: num(args.age_years),
      weightKg: num(args.weight_kg),
      tbsaPercent: num(args.tbsa_percent),
      electricalVoltage: voltage.success ? voltage.data : undefined,
    });
    return NextResponse.json({ result: out.result, status: out.receipt?.status ?? "insufficient_inputs" });
  }

  return NextResponse.json({ result: "Unknown tool.", error: `unsupported tool ${String(body.name)}` }, { status: 400 });
}
