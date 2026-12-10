import { NextResponse } from "next/server";
import { supabaseService } from "@triaggent/shared";
import { hasSupabaseServiceConfig } from "@triaggent/capability-registry";
import {
  lookupHospitalContext,
  parseHospitalCapacityReply,
  parseRetellTranscript,
  persistCapacityUpdate,
  persistPrenotifCallOutcome,
  type SimulatedCapacityUpdate,
} from "../../_lib/capacity-sim";
import { getRetellCall, type RetellCallRecord } from "../../_lib/voice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 30;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

function jsonNoStore(body: unknown, init?: { status?: number }) {
  return NextResponse.json(body, {
    status: init?.status ?? 200,
    headers: NO_STORE_HEADERS,
  });
}

interface CallLogDbRow {
  id: string;
  retell_call_id: string | null;
  case_id: string | null;
  hospital_id: string | null;
  call_type: string | null;
  outcome: string | null;
  started_at: string | null;
  ended_at: string | null;
  duration_seconds: number | null;
  raw_webhook: Record<string, unknown> | null;
}

function extractAnalysis(call: RetellCallRecord["call_analysis"] | undefined): {
  bedAvailable: boolean | null;
  bedCount: number | null;
  etaMinutes: number | null;
  summary: string | null;
  acknowledged: boolean | null;
  deflected: boolean | null;
  voicemail: boolean | null;
} {
  if (!call) {
    return {
      bedAvailable: null,
      bedCount: null,
      etaMinutes: null,
      summary: null,
      acknowledged: null,
      deflected: null,
      voicemail: null,
    };
  }
  const custom = call.custom_analysis_data ?? {};
  const rawCount = custom.bed_count;
  const bedCount =
    typeof rawCount === "number" && Number.isFinite(rawCount)
      ? Math.max(0, Math.round(rawCount))
      : typeof rawCount === "string" && /^\d+$/.test(rawCount)
        ? parseInt(rawCount, 10)
        : null;
  const rawEta = custom.eta_minutes;
  const etaMinutes =
    typeof rawEta === "number" && Number.isFinite(rawEta)
      ? Math.max(0, Math.round(rawEta))
      : typeof rawEta === "string" && /^\d+$/.test(rawEta)
        ? parseInt(rawEta, 10)
        : null;

  const rawAvail = custom.bed_available ?? custom.has_capacity ?? custom.burn_bed;
  let bedAvailable: boolean | null = null;
  if (typeof rawAvail === "boolean") bedAvailable = rawAvail;
  else if (typeof bedCount === "number") bedAvailable = bedCount > 0;
  else if (typeof rawAvail === "string") {
    const v = rawAvail.toLowerCase();
    if (v.includes("yes") || v.includes("avail")) bedAvailable = true;
    else if (v.includes("no") || v.includes("full")) bedAvailable = false;
  }

  return {
    bedAvailable,
    bedCount,
    etaMinutes,
    summary: typeof call.call_summary === "string" ? call.call_summary : null,
    acknowledged: typeof custom.acknowledged === "boolean" ? custom.acknowledged : null,
    deflected: typeof custom.clinical_question_deflected === "boolean" ? custom.clinical_question_deflected : null,
    voicemail: typeof custom.voicemail === "boolean" ? custom.voicemail : null,
  };
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const callId = (url.searchParams.get("callId") ?? "").trim();
  const hospitalIdParam = (url.searchParams.get("hospitalId") ?? "").trim();
  const hospitalNameParam = (url.searchParams.get("hospitalName") ?? "").trim();
  const callTypeParam = (url.searchParams.get("callType") ?? "capacity").trim();

  if (!callId) {
    return jsonNoStore({ error: "callId is required" }, { status: 400 });
  }

  // 1. Check Supabase call_log first (populated by webhook)
  let logRow: CallLogDbRow | null = null;
  if (hasSupabaseServiceConfig()) {
    try {
      const { data } = await supabaseService()
        .from("call_log")
        .select("id, retell_call_id, case_id, hospital_id, call_type, outcome, started_at, ended_at, duration_seconds, raw_webhook")
        .eq("retell_call_id", callId)
        .order("ended_at", { ascending: false, nullsFirst: false })
        .limit(1);
      logRow = ((data as CallLogDbRow[] | null)?.[0]) ?? null;
    } catch {
      logRow = null;
    }
  }

  const webhookCall = (logRow?.raw_webhook as { call?: RetellCallRecord } | null)?.call;
  const hasAnalyzedWebhook = Boolean(logRow?.outcome && webhookCall?.call_analysis);

  // 2. If webhook hasn't delivered call_analyzed yet, query Retell directly
  let retellCall: RetellCallRecord | null = webhookCall ?? null;
  if (!hasAnalyzedWebhook) {
    const live = await getRetellCall(callId);
    if (live) retellCall = live;
  }

  const meta = (retellCall?.metadata ?? {}) as Record<string, unknown>;
  const resolvedHospitalId =
    (typeof meta.hospital_id === "string" && meta.hospital_id) ||
    logRow?.hospital_id ||
    hospitalIdParam ||
    "unknown";
  const resolvedHospitalName =
    (typeof meta.hospital_name === "string" && meta.hospital_name) ||
    hospitalNameParam ||
    "Receiving Hospital";

  const ctx = await lookupHospitalContext(resolvedHospitalId, resolvedHospitalName);
  const transcriptTurns = parseRetellTranscript(retellCall?.transcript, ctx.name);
  const effectiveCallType =
    meta.call_type === "prenotification" || logRow?.call_type === "prenotification" || callTypeParam === "prenotify"
      ? "prenotification"
      : "capacity";

  const callStatus = retellCall?.call_status?.toLowerCase();
  const isEnded = Boolean(
    logRow?.ended_at ||
      logRow?.outcome ||
      retellCall?.end_timestamp ||
      callStatus === "ended" ||
      callStatus === "error",
  );

  if (!isEnded) {
    // Secondary fallback: if capacity_signals already received the webhook payload for this callId,
    // return completed immediately even before Retell's get-call reflects the update.
    if (effectiveCallType === "capacity" && hasSupabaseServiceConfig() && ctx.resolvedUuid) {
      try {
        const { data: sigRows } = await supabaseService()
          .from("capacity_signals")
          .select("available, beds_available, confidence, observed_at, expires_at, raw_payload")
          .eq("hospital_id", ctx.resolvedUuid)
          .contains("raw_payload", { call_id: callId })
          .order("observed_at", { ascending: false })
          .limit(1);
        const sig = sigRows?.[0] as
          | {
              available?: string;
              beds_available?: number | null;
              confidence?: number;
              observed_at?: string;
              expires_at?: string;
              raw_payload?: { eta_minutes?: number | null };
            }
          | undefined;
        if (sig && (sig.available === "available" || sig.available === "full")) {
          const fallbackBeds =
            typeof sig.beds_available === "number"
              ? sig.beds_available
              : sig.available === "full"
                ? 0
                : 1;
          const etaFromPayload =
            typeof sig.raw_payload?.eta_minutes === "number" ? sig.raw_payload.eta_minutes : null;
          return jsonNoStore({
            status: "completed",
            callId,
            callType: "capacity",
            hospitalId: ctx.hospitalId,
            hospitalName: ctx.name,
            outcome: sig.available === "available" ? "bed_available" : "no_bed",
            durationSeconds: null,
            callSummary: `Live Retell call confirmed ${fallbackBeds} open bed(s).`,
            transcriptTurns,
            capacityUpdate: {
              hospitalId: ctx.hospitalId,
              hospitalName: ctx.name,
              tierLabel: ctx.tierProfile.tierLabel,
              bedTypeLabel: ctx.tierProfile.bedTypeLabel,
              available: sig.available,
              bedsAvailable: fallbackBeds,
              pediatricBedsAvailable: null,
              etaMinutes: etaFromPayload,
              confidence: Number(sig.confidence ?? 0.9),
              coordinatorName: "Phone Respondent",
              coordinatorRole: `${ctx.tierProfile.tierLabel} (Live Call)`,
              unitNote: "Confirmed via live Retell AI phone call.",
              observedAt: sig.observed_at ?? new Date().toISOString(),
              expiresAt: sig.expires_at ?? new Date(Date.now() + 30 * 60 * 1000).toISOString(),
            },
          });
        }
      } catch {
        /* ignore fallback error */
      }
    }

    return jsonNoStore({
      status: "in_progress",
      callId,
      callType: effectiveCallType,
      hospitalId: ctx.hospitalId,
      hospitalName: ctx.name,
      transcriptTurns,
    });
  }

  const durationSeconds =
    logRow?.duration_seconds ??
    (retellCall?.duration_ms ? Math.round(retellCall.duration_ms / 1000) : null);

  const analysis = extractAnalysis(retellCall?.call_analysis);
  const hasAnalysis = Boolean(
    retellCall?.call_analysis &&
      (analysis.bedAvailable !== null ||
        analysis.bedCount !== null ||
        analysis.acknowledged !== null ||
        analysis.summary !== null),
  );

  const endedAtMs =
    retellCall?.end_timestamp ??
    (logRow?.ended_at ? Date.parse(logRow.ended_at) : Date.now());
  const msSinceEnd = Math.max(0, Date.now() - endedAtMs);

  // Wait up to ~10s after hangup for Retell post-call analysis before falling back to transcript parsing
  if (!hasAnalysis && !logRow?.outcome && msSinceEnd < 10_000) {
    return jsonNoStore({
      status: "analyzing",
      callId,
      callType: effectiveCallType,
      hospitalId: ctx.hospitalId,
      hospitalName: ctx.name,
      durationSeconds,
      transcriptTurns,
    });
  }

  // Build final structured outcome
  if (effectiveCallType === "prenotification") {
    let prenotifOutcome: "prenotif_acknowledged" | "prenotif_deflected" | "prenotif_voicemail" | "prenotif_no_answer" =
      "prenotif_acknowledged";
    if (
      logRow?.outcome === "prenotif_deflected" ||
      logRow?.outcome === "prenotif_voicemail" ||
      logRow?.outcome === "prenotif_no_answer" ||
      logRow?.outcome === "prenotif_acknowledged"
    ) {
      prenotifOutcome = logRow.outcome;
    } else if (analysis.voicemail) {
      prenotifOutcome = "prenotif_voicemail";
    } else if (analysis.acknowledged) {
      prenotifOutcome = analysis.deflected ? "prenotif_deflected" : "prenotif_acknowledged";
    } else if (analysis.summary?.toLowerCase().includes("voicemail")) {
      prenotifOutcome = "prenotif_voicemail";
    }

    if (!logRow?.outcome && ctx.resolvedUuid) {
      await persistPrenotifCallOutcome({
        callId,
        caseId: typeof meta.case_id === "string" ? meta.case_id : logRow?.case_id,
        hospitalId: ctx.resolvedUuid,
        hospitalName: ctx.name,
        scriptVersion: typeof meta.script_version === "string" ? meta.script_version : "prenotification-v2-rag",
        outcome: prenotifOutcome,
        simulated: false,
        deliveryMode: "dial_phone",
        durationSeconds: durationSeconds ?? undefined,
      });
    }

    return jsonNoStore({
      status: "completed",
      callId,
      callType: "prenotification",
      hospitalId: ctx.hospitalId,
      hospitalName: ctx.name,
      outcome: prenotifOutcome,
      prenotifOutcome,
      durationSeconds,
      callSummary: analysis.summary,
      transcriptTurns,
    });
  }

  // Capacity / Transfer Center call outcome
  let bedsAvailable: number | null = analysis.bedCount;
  let available: "available" | "full" | null =
    analysis.bedAvailable === true
      ? "available"
      : analysis.bedAvailable === false
        ? "full"
        : typeof bedsAvailable === "number"
          ? bedsAvailable > 0
            ? "available"
            : "full"
          : null;
  let etaMinutes = analysis.etaMinutes;
  let unitNote = analysis.summary || "Confirmed via live Retell AI phone call.";

  // Fallback: parse user turns from transcript if Retell analysis wasn't populated
  if (available === null && transcriptTurns.length > 0) {
    const userText = transcriptTurns
      .filter((t) => t.speaker === "hospital")
      .map((t) => t.text)
      .join(" ");
    if (userText.trim()) {
      const parsed = await parseHospitalCapacityReply(userText);
      available = parsed.available;
      bedsAvailable = parsed.bedsAvailable;
      etaMinutes = etaMinutes ?? parsed.etaMinutes;
      unitNote = analysis.summary || parsed.notes;
    }
  }

  if (available === null && logRow?.outcome) {
    if (logRow.outcome === "bed_available") {
      available = "available";
      bedsAvailable = bedsAvailable ?? 1;
    } else if (logRow.outcome === "no_bed") {
      available = "full";
      bedsAvailable = 0;
    }
  }

  const nowIso = new Date().toISOString();
  const expiresIso = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  const finalAvailable: "available" | "full" = available ?? "available";
  const finalBeds = typeof bedsAvailable === "number" ? bedsAvailable : finalAvailable === "full" ? 0 : 1;

  const capacityUpdate: SimulatedCapacityUpdate = {
    hospitalId: ctx.hospitalId,
    hospitalName: ctx.name,
    tierLabel: ctx.tierProfile.tierLabel,
    bedTypeLabel: ctx.tierProfile.bedTypeLabel,
    available: finalAvailable,
    bedsAvailable: finalBeds,
    pediatricBedsAvailable: null,
    etaMinutes,
    confidence: 0.9,
    coordinatorName: "Phone Respondent",
    coordinatorRole: `${ctx.tierProfile.tierLabel} (Live Call)`,
    unitNote,
    observedAt: nowIso,
    expiresAt: expiresIso,
  };

  // Idempotently write capacity_signals + call_log if webhook missed or lacked hospital UUID
  if (hasSupabaseServiceConfig() && ctx.resolvedUuid) {
    try {
      const { data: existingSig } = await supabaseService()
        .from("capacity_signals")
        .select("id")
        .eq("hospital_id", ctx.resolvedUuid)
        .contains("raw_payload", { call_id: callId })
        .limit(1);
      if (!existingSig || existingSig.length === 0) {
        await persistCapacityUpdate(capacityUpdate, {
          caseId: typeof meta.case_id === "string" ? meta.case_id : logRow?.case_id,
          callId,
          source: "retell",
          simulated: false,
          deliveryMode: "dial_phone",
          durationSeconds: durationSeconds ?? undefined,
          resolvedUuid: ctx.resolvedUuid,
        });
      }
    } catch {
      // Non-blocking fallback — UI still receives the live capacityUpdate
    }
  }

  return jsonNoStore({
    status: "completed",
    callId,
    callType: "capacity",
    hospitalId: ctx.hospitalId,
    hospitalName: ctx.name,
    outcome: finalAvailable === "available" ? "bed_available" : "no_bed",
    durationSeconds,
    callSummary: analysis.summary,
    transcriptTurns,
    capacityUpdate,
  });
}
