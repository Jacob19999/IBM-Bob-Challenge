import { NextResponse } from "next/server";
import { supabaseService } from "@triaggent/shared";
import { hasSupabaseServiceConfig } from "@triaggent/capability-registry";
import { auditNonBlocking } from "../../_lib/audit";
import { resolveHospitalUuidByNameOrSlug, UUID_RE } from "../../_lib/capacity-sim";
import { verifyRetellSignature } from "../../_lib/voice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Vercel-native Retell lifecycle webhook (call_started, call_ended, call_analyzed).
// Mirrors services/api/src/handlers/retell-webhook.ts.

interface RetellCallEvent {
  event?: "call_started" | "call_ended" | "call_analyzed";
  call?: {
    call_id: string;
    agent_id?: string;
    from_number?: string;
    to_number?: string;
    start_timestamp?: number;
    end_timestamp?: number;
    duration_ms?: number;
    recording_url?: string;
    public_log_url?: string;
    transcript?: string;
    call_analysis?: {
      custom_analysis_data?: Record<string, unknown>;
      call_summary?: string;
      user_sentiment?: string;
      call_successful?: boolean;
    };
    metadata?: Record<string, unknown>;
  };
}

function analyzePrenotifCall(data: RetellCallEvent["call"]): string {
  const ca = data?.call_analysis;
  if (!ca) return "error";
  const custom = ca.custom_analysis_data ?? {};
  const voicemail = custom.voicemail === true;
  const acknowledged = custom.acknowledged === true;
  const deflected = custom.clinical_question_deflected === true;
  if (voicemail) return "prenotif_voicemail";
  if (acknowledged) return deflected ? "prenotif_deflected" : "prenotif_acknowledged";
  const summary = (ca.call_summary ?? "").toLowerCase();
  if (summary.includes("voicemail")) return "prenotif_voicemail";
  return "prenotif_no_answer";
}

function analyzeCapacityCall(data: RetellCallEvent["call"]): {
  outcome: string;
  bedCount: number | null;
  etaMinutes: number | null;
} {
  const ca = data?.call_analysis;
  if (!ca || ca.call_successful === false) {
    return { outcome: "error", bedCount: null, etaMinutes: null };
  }
  const custom = ca.custom_analysis_data ?? {};
  const bedRaw = custom.bed_count;
  const bedCount =
    typeof bedRaw === "number"
      ? bedRaw
      : typeof bedRaw === "string" && /^\d+$/.test(bedRaw)
        ? parseInt(bedRaw, 10)
        : null;
  const etaRaw = custom.eta_minutes;
  const etaMinutes =
    typeof etaRaw === "number"
      ? etaRaw
      : typeof etaRaw === "string" && /^\d+$/.test(etaRaw)
        ? parseInt(etaRaw, 10)
        : null;

  const available = custom.bed_available ?? custom.has_capacity ?? custom.burn_bed;
  if (typeof available === "boolean") {
    return { outcome: available ? "bed_available" : "no_bed", bedCount, etaMinutes };
  }
  if (typeof bedCount === "number") {
    return { outcome: bedCount > 0 ? "bed_available" : "no_bed", bedCount, etaMinutes };
  }
  if (typeof available === "string") {
    const v = available.toLowerCase();
    if (v.includes("yes") || v.includes("avail")) return { outcome: "bed_available", bedCount, etaMinutes };
    if (v.includes("no") || v.includes("full")) return { outcome: "no_bed", bedCount, etaMinutes };
    if (v.includes("refus")) return { outcome: "refused", bedCount, etaMinutes };
  }
  const summary = (ca.call_summary ?? "").toLowerCase();
  if (summary.includes("voicemail")) return { outcome: "voicemail", bedCount, etaMinutes };
  if (summary.includes("bed") && summary.includes("avail")) return { outcome: "bed_available", bedCount, etaMinutes };
  return { outcome: "error", bedCount, etaMinutes };
}

export async function POST(req: Request) {
  const raw = await req.text();
  const secret = process.env.RETELL_WEBHOOK_SECRET?.trim() || process.env.RETELL_API_KEY?.trim();
  if (secret && !verifyRetellSignature(raw, req.headers.get("x-retell-signature"), secret)) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }

  let payload: RetellCallEvent;
  try {
    payload = JSON.parse(raw || "{}") as RetellCallEvent;
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }

  const call = payload.call;
  if (!call?.call_id) {
    return NextResponse.json({ received: true, note: "no call.call_id" });
  }

  const meta = call.metadata ?? {};
  const maybeUuid = (v: unknown): string | null =>
    typeof v === "string" && UUID_RE.test(v) ? v : null;
  let caseId = maybeUuid(meta.case_id);
  const hospitalId = await resolveHospitalUuidByNameOrSlug(
    typeof meta.hospital_id === "string" ? meta.hospital_id : null,
    typeof meta.hospital_name === "string" ? meta.hospital_name : null,
  );
  const callType = meta.call_type === "prenotification" ? "prenotification" : "capacity";
  const isPrenotif = callType === "prenotification";

  const analysis = payload.event === "call_analyzed" && !isPrenotif ? analyzeCapacityCall(call) : null;
  const outcome =
    isPrenotif && payload.event === "call_analyzed"
      ? analyzePrenotifCall(call)
      : analysis?.outcome ?? null;

  if (hasSupabaseServiceConfig()) {
    const db = supabaseService();
    if (caseId) {
      const { data: exists } = await db.from("cases").select("id").eq("id", caseId).limit(1);
      if (!exists || exists.length === 0) caseId = null;
    }

    const callRow = {
      retell_call_id: call.call_id,
      case_id: caseId,
      hospital_id: hospitalId,
      call_type: callType,
      direction: "outbound",
      script_version: (meta.script_version as string) ?? "v1",
      started_at: call.start_timestamp ? new Date(call.start_timestamp).toISOString() : null,
      ended_at: call.end_timestamp ? new Date(call.end_timestamp).toISOString() : null,
      duration_seconds: call.duration_ms ? Math.round(call.duration_ms / 1000) : null,
      outcome,
      ai_disclosed: true,
      transcript_url: call.public_log_url ?? null,
      audio_url: call.recording_url ?? null,
      raw_webhook: payload as unknown as Record<string, unknown>,
    };

    const { error: upsertErr } = await db
      .from("call_log")
      .upsert(callRow, { onConflict: "retell_call_id" });
    if (upsertErr) {
      return NextResponse.json({ error: "call_log write failed", message: upsertErr.message }, { status: 500 });
    }

    if (!isPrenotif && outcome && hospitalId && (outcome === "bed_available" || outcome === "no_bed")) {
      const bedCount = analysis?.bedCount ?? null;
      await db.from("capacity_signals").insert({
        hospital_id: hospitalId,
        available: outcome === "bed_available" ? "available" : "full",
        confidence: 0.85,
        source: "retell",
        beds_available: bedCount,
        raw_payload: {
          call_id: call.call_id,
          bed_count: bedCount,
          eta_minutes: analysis?.etaMinutes ?? null,
        },
      });
    }
  }

  auditNonBlocking(
    `retell.webhook.${payload.event ?? "unknown"}`,
    { call_id: call.call_id, outcome, hospital_id: hospitalId, call_type: callType },
    caseId,
  );

  return NextResponse.json({ received: true, outcome });
}
