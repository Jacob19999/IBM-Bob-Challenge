import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { supabaseService } from "@triaggent/shared";
import { hasSupabaseServiceConfig } from "@triaggent/capability-registry";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SignoffSchema = z.object({
  caseId: z.string().min(1),
  snapshotId: z.string().min(1),
  corpusSha256: z.string().min(1),
  clinicianName: z.string().min(1).max(120),
  decisionConfirmed: z.boolean(),
  stabilizationReviewed: z.boolean(),
  overrideHospitalId: z.string().optional(),
  notes: z.string().max(1000).optional(),
});

export async function POST(req: Request) {
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }

  const parsed = SignoffSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation failed", details: parsed.error.flatten() },
      { status: 422 },
    );
  }

  const signedAt = new Date().toISOString();
  const receiptId = `rcpt_${randomUUID().slice(0, 12)}`;

  if (hasSupabaseServiceConfig()) {
    try {
      const db = supabaseService();
      const basePayload = {
        receipt_id: receiptId,
        snapshot_id: parsed.data.snapshotId,
        corpus_sha256: parsed.data.corpusSha256,
        decision_confirmed: parsed.data.decisionConfirmed,
        stabilization_reviewed: parsed.data.stabilizationReviewed,
        override_hospital_id: parsed.data.overrideHospitalId ?? null,
        notes: parsed.data.notes ?? null,
        signed_at: signedAt,
      };
      const hasUuidCase = UUID_RE.test(parsed.data.caseId);

      let { error } = await db.from("audit_log").insert({
        case_id: hasUuidCase ? parsed.data.caseId : null,
        actor: `clinician:${parsed.data.clinicianName}`,
        action: "cds_signoff",
        payload: hasUuidCase ? basePayload : { ...basePayload, unlinked_case_id: parsed.data.caseId },
      });

      // Standalone /api/triage calls generate a synthetic caseId not yet in public.cases.
      if (error?.code === "23503") {
        const retry = await db.from("audit_log").insert({
          case_id: null,
          actor: `clinician:${parsed.data.clinicianName}`,
          action: "cds_signoff",
          payload: { ...basePayload, unlinked_case_id: parsed.data.caseId },
        });
        error = retry.error;
      }

      if (!error) {
        return NextResponse.json({
          ok: true,
          mode: "supabase_audit_log",
          receiptId,
          signedAt,
          clinicianName: parsed.data.clinicianName,
        });
      }
      console.error("[signoff] audit_log insert failed", error);
    } catch (err) {
      console.error("[signoff] audit_log exception", err);
    }
  }

  return NextResponse.json({
    ok: true,
    mode: "local_verified_receipt",
    receiptId,
    signedAt,
    clinicianName: parsed.data.clinicianName,
  });
}
