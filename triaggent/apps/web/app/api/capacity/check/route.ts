import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { supabaseService } from "@triaggent/shared";
import { hasSupabaseServiceConfig } from "@triaggent/capability-registry";
import { isClerkGuest } from "../../_lib/account";
import {
  buildCapacityCheckupDialogue,
  generateRealisticBedUpdate,
  lookupHospitalContext,
  persistCapacityUpdate,
  UUID_RE,
} from "../../_lib/capacity-sim";
import {
  maskPhone,
  normalizePhoneNumber,
  placeRetellCapacityCall,
  retellCapacityConfig,
} from "../../_lib/voice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const CheckSchema = z.object({
  caseId: z.string().max(80).optional(),
  hospitalId: z.string().min(1).max(80),
  hospitalName: z.string().trim().min(1).max(140).optional(),
  deliveryMode: z.enum(["simulate_web", "dial_phone"]).default("simulate_web"),
  judgePhone: z.string().max(32).optional(),
  hospitalRoleplay: z.boolean().optional(),
  callPurpose: z.enum(["capacity", "transfer_center"]).default("capacity"),
  scenario: z.enum(["random", "available", "tight", "full"]).default("random"),
  patientSummary: z.string().max(300).optional(),
  patientCount: z.number().int().min(1).max(50).default(1),
  previousBeds: z.number().int().min(0).max(100).nullable().optional(),
});

export async function POST(req: Request) {
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const parsed = CheckSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: "validation failed", details: parsed.error.flatten() }, { status: 422 });
  }

  const input = parsed.data;
  const guest = await isClerkGuest();
  if (guest && input.deliveryMode === "dial_phone") {
    return NextResponse.json({ error: "Sign in before placing a phone call. The website simulator is available to guests." }, { status: 401 });
  }
  const ctx = await lookupHospitalContext(input.hospitalId, input.hospitalName);
  const sentAt = new Date().toISOString();
  const callId = `cap_${randomUUID().slice(0, 12)}`;

  if (input.deliveryMode === "dial_phone") {
    const rawTarget = input.judgePhone?.trim() || process.env.RETELL_DEMO_OVERRIDE_TO?.trim() || "";
    const targetNumber = normalizePhoneNumber(rawTarget);
    if (!targetNumber) {
      return NextResponse.json(
        { error: "Please enter a valid 10-digit US or E.164 phone number (e.g. 612-555-0199 or +16125550199)." },
        { status: 422 },
      );
    }
    const maskedPhone = maskPhone(targetNumber);
    const cfg = retellCapacityConfig();

    if (cfg) {
      let callLogId: string | null = null;
      if (hasSupabaseServiceConfig() && ctx.resolvedUuid) {
        try {
          const safeCaseId = input.caseId && UUID_RE.test(input.caseId) ? input.caseId : null;
          const { data } = await supabaseService()
            .from("call_log")
            .insert({
              case_id: safeCaseId,
              hospital_id: ctx.resolvedUuid,
              call_type: "capacity",
              direction: "outbound",
              script_version: "capacity-v2",
              ai_disclosed: true,
            })
            .select("id")
            .single();
          callLogId = (data?.id as string | undefined) ?? null;
        } catch {
          callLogId = null;
        }
      }

      try {
        const call = await placeRetellCapacityCall({
          ...cfg,
          toNumber: targetNumber,
          caseSummary: input.patientSummary,
          hospitalTierLabel: ctx.tierProfile.tierLabel,
          bedTypeLabel: ctx.tierProfile.bedTypeLabel,
          callPurpose: input.callPurpose,
          metadata: {
            case_id: input.caseId ?? callId,
            hospital_id: ctx.resolvedUuid ?? ctx.hospitalId,
            hospital_name: ctx.name,
            script_version: "capacity-v2",
          },
        });
        if (callLogId) {
          void supabaseService()
            .from("call_log")
            .update({ retell_call_id: call.call_id, started_at: sentAt })
            .eq("id", callLogId);
        }
        return NextResponse.json({
          mode: "live_retell",
          callId: callLogId ?? callId,
          retellCallId: call.call_id,
          maskedPhone,
          hospitalId: ctx.hospitalId,
          hospitalName: ctx.name,
          tierLabel: ctx.tierProfile.tierLabel,
          sentAt,
        });
      } catch (err) {
        if (callLogId) {
          void supabaseService()
            .from("call_log")
            .update({ outcome: "error", ended_at: new Date().toISOString() })
            .eq("id", callLogId);
        }
        // Degrade cleanly to web simulator so a Retell hiccup never blocks a judge demo
        const capacityUpdate = generateRealisticBedUpdate({
          context: ctx,
          scenario: input.scenario,
          previousBeds: input.previousBeds,
        });
        const dialogue = await buildCapacityCheckupDialogue({
          context: ctx,
          update: capacityUpdate,
          patientSummary: input.patientSummary,
          patientCount: input.patientCount,
        });
        await persistCapacityUpdate(capacityUpdate, {
          caseId: input.caseId,
          callId,
          source: "retell",
          simulated: true,
          deliveryMode: "dial_phone",
          maskedPhone,
          resolvedUuid: ctx.resolvedUuid,
          turns: dialogue.turns,
        });
        return NextResponse.json({
          mode: "phone_unavailable_fallback",
          reason: `Live Retell dial failed (${err instanceof Error ? err.message : String(err)}); ran website simulator for ${maskedPhone} instead.`,
          maskedPhone,
          callId,
          hospitalId: ctx.hospitalId,
          hospitalName: ctx.name,
          tierLabel: ctx.tierProfile.tierLabel,
          capacityUpdate,
          turns: dialogue.turns,
          llmProvider: dialogue.llmProvider,
          sentAt,
        });
      }
    }

    // Retell PSTN keys not configured — run simulated call with masked phone caller ID
    const capacityUpdate = generateRealisticBedUpdate({
      context: ctx,
      scenario: input.scenario,
      previousBeds: input.previousBeds,
    });
    const dialogue = await buildCapacityCheckupDialogue({
      context: ctx,
      update: capacityUpdate,
      patientSummary: input.patientSummary,
      patientCount: input.patientCount,
    });
    await persistCapacityUpdate(capacityUpdate, {
      caseId: input.caseId,
      callId,
      source: "retell",
      simulated: true,
      deliveryMode: "dial_phone",
      maskedPhone,
      resolvedUuid: ctx.resolvedUuid,
      turns: dialogue.turns,
    });
    return NextResponse.json({
      mode: "phone_unavailable_fallback",
      reason: `Outbound PSTN voice (Retell) is not configured in this environment — simulated call to ${maskedPhone} directly in the browser instead.`,
      maskedPhone,
      callId,
      hospitalId: ctx.hospitalId,
      hospitalName: ctx.name,
      tierLabel: ctx.tierProfile.tierLabel,
      capacityUpdate,
      turns: dialogue.turns,
      llmProvider: dialogue.llmProvider,
      sentAt,
    });
  }

  // Website Call Simulator path
  const capacityUpdate = generateRealisticBedUpdate({
    context: ctx,
    scenario: input.scenario,
    previousBeds: input.previousBeds,
  });

  if (input.hospitalRoleplay) {
    const normalizedSummary = input.patientSummary?.trim().replace(/\b(\d+)\s*yo\b/gi, "$1 year old");
    const caseClause = normalizedSummary
      ? ` We are checking bed availability for ${input.patientCount > 1 ? `${input.patientCount} patients (${normalizedSummary})` : `a patient (${normalizedSummary})`}.`
      : "";
    const openingAgentLine = `Hi, this is an automated AI agent calling via Triaggent for ${ctx.name} on behalf of a referring physician. This call may be recorded.${caseClause} Do you currently have open ${ctx.tierProfile.bedUnitPlural} in your ${ctx.tierProfile.unitName}, how many are available, and what is your realistic ETA for a transfer decision?`;

    return NextResponse.json({
      mode: "roleplay_ready",
      callId,
      hospitalId: ctx.hospitalId,
      hospitalName: ctx.name,
      tierLabel: ctx.tierProfile.tierLabel,
      openingAgentLine,
      suggestedUpdate: capacityUpdate,
      sentAt,
    });
  }

  const dialogue = await buildCapacityCheckupDialogue({
    context: ctx,
    update: capacityUpdate,
    patientSummary: input.patientSummary,
    patientCount: input.patientCount,
  });

  if (!guest) await persistCapacityUpdate(capacityUpdate, {
    caseId: input.caseId,
    callId,
    source: "retell",
    simulated: true,
    deliveryMode: "simulate_web",
    resolvedUuid: ctx.resolvedUuid,
    turns: dialogue.turns,
  });

  return NextResponse.json({
    mode: "simulated_call",
    callId,
    hospitalId: ctx.hospitalId,
    hospitalName: ctx.name,
    tierLabel: ctx.tierProfile.tierLabel,
    capacityUpdate,
    turns: dialogue.turns,
    llmProvider: dialogue.llmProvider,
    sentAt,
  });
}
