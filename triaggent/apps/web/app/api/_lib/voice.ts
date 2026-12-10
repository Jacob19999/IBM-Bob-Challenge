// Server-only module (imported exclusively by route handlers).
import { createHmac, timingSafeEqual } from "node:crypto";
import { hasGraniteKey } from "@triaggent/shared";

// Server-only voice helpers for the Vercel-native routes. Every function
// degrades cleanly when its optional key is missing (never throws for that).

const ELEVENLABS_BASE = "https://api.elevenlabs.io/v1";
const RETELL_BASE = "https://api.retellai.com";
const CAPACITY_SCRIPT_VERSION = "capacity-v2";

export interface SpeechResult {
  ttsProvider: "elevenlabs" | "browser_speech_synthesis";
  audioBase64: string | null;
  mimeType: "audio/mpeg" | null;
}

export interface VoiceCapabilities {
  livePhoneCapacity: boolean;
  livePhonePrenotif: boolean;
  elevenLabsTts: boolean;
  graniteLlm: boolean;
  defaultOverrideConfigured: boolean;
}

/**
 * Normalize US/international phone input into E.164 format (`+1XXXXXXXXXX` or `+<country><number>`).
 * Returns null if the input is empty or invalid.
 */
export function normalizePhoneNumber(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const hasLeadingPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;

  let e164: string;
  if (hasLeadingPlus) {
    e164 = `+${digits}`;
  } else if (digits.length === 10) {
    e164 = `+1${digits}`;
  } else if (digits.length === 11 && digits.startsWith("1")) {
    e164 = `+${digits}`;
  } else if (digits.length >= 10 && digits.length <= 15) {
    e164 = `+${digits}`;
  } else {
    return null;
  }

  return /^\+[1-9]\d{9,14}$/.test(e164) ? e164 : null;
}

/** Mask an E.164 phone number for safe UI/audit display, e.g. `+1 (•••) •••-4821`. */
export function maskPhone(e164: string): string {
  const digits = e164.replace(/\D/g, "");
  const last4 = digits.slice(-4);
  if (e164.startsWith("+1") && digits.length === 11) {
    return `+1 (•••) •••-${last4}`;
  }
  return `+${digits.slice(0, Math.max(1, digits.length - 4)).replace(/\d/g, "•")}${last4}`;
}

export function hasElevenLabs(): boolean {
  return Boolean(process.env.ELEVENLABS_API_KEY?.trim() && process.env.ELEVENLABS_VOICE_ID?.trim());
}

export function retellCapacityConfig(): { apiKey: string; agentId: string; fromNumber: string } | null {
  const apiKey = process.env.RETELL_API_KEY?.trim();
  const agentId = process.env.RETELL_AGENT_ID?.trim();
  const fromNumber = process.env.RETELL_FROM_NUMBER?.trim();
  if (!apiKey || !agentId || !fromNumber) return null;
  return { apiKey, agentId, fromNumber };
}

export function getVoiceCapabilities(): VoiceCapabilities {
  return {
    livePhoneCapacity: Boolean(retellCapacityConfig()),
    livePhonePrenotif: Boolean(retellPrenotifConfig()),
    elevenLabsTts: hasElevenLabs(),
    graniteLlm: hasGraniteKey(),
    defaultOverrideConfigured: Boolean(
      process.env.RETELL_DEMO_OVERRIDE_TO?.trim() || process.env.RETELL_DEMO_OVERRIDE_TO_DEV?.trim(),
    ),
  };
}

/** ElevenLabs MP3 (eleven_turbo_v2_5) or a browser speechSynthesis fallback signal. */
export async function synthesizeSpeech(text: string, timeoutMs = 20_000): Promise<SpeechResult> {
  const fallback: SpeechResult = { ttsProvider: "browser_speech_synthesis", audioBase64: null, mimeType: null };
  if (!hasElevenLabs() || !text.trim()) return fallback;
  try {
    const res = await fetch(
      `${ELEVENLABS_BASE}/text-to-speech/${encodeURIComponent(process.env.ELEVENLABS_VOICE_ID!.trim())}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: {
          "xi-api-key": process.env.ELEVENLABS_API_KEY!.trim(),
          "content-type": "application/json",
          accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text,
          model_id: "eleven_turbo_v2_5",
          voice_settings: { stability: 0.55, similarity_boost: 0.75, style: 0.15, use_speaker_boost: true },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      },
    );
    if (!res.ok) {
      console.warn(`[voice] ElevenLabs TTS returned HTTP ${res.status}; falling back to browser speech`);
      return fallback;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    return { ttsProvider: "elevenlabs", audioBase64: buf.toString("base64"), mimeType: "audio/mpeg" };
  } catch {
    return fallback;
  }
}

export function retellPrenotifConfig(): { apiKey: string; agentId: string; fromNumber: string } | null {
  const apiKey = process.env.RETELL_API_KEY?.trim();
  const agentId = process.env.RETELL_PRENOTIF_AGENT_ID?.trim();
  const fromNumber = process.env.RETELL_FROM_NUMBER?.trim();
  if (!apiKey || !agentId || !fromNumber) return null;
  // Never reuse the capacity-cascade agent for pre-notification.
  if (agentId === process.env.RETELL_AGENT_ID?.trim()) return null;
  return { apiKey, agentId, fromNumber };
}

export interface RetellCallRecord {
  call_id: string;
  call_status?: string;
  start_timestamp?: number;
  end_timestamp?: number;
  duration_ms?: number;
  transcript?: string;
  recording_url?: string;
  public_log_url?: string;
  call_analysis?: {
    custom_analysis_data?: Record<string, unknown>;
    call_summary?: string;
    user_sentiment?: string;
    call_successful?: boolean;
  };
  metadata?: Record<string, unknown>;
}

export async function getRetellCall(callId: string): Promise<RetellCallRecord | null> {
  const apiKey = process.env.RETELL_API_KEY?.trim();
  if (!apiKey || !callId.trim()) return null;
  try {
    const res = await fetch(`${RETELL_BASE}/v2/get-call/${encodeURIComponent(callId.trim())}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    return (await res.json()) as RetellCallRecord;
  } catch {
    return null;
  }
}

export async function placeRetellCapacityCall(input: {
  apiKey: string;
  agentId: string;
  fromNumber: string;
  toNumber: string;
  caseSummary?: string;
  hospitalTierLabel?: string;
  bedTypeLabel?: string;
  callPurpose?: "capacity" | "transfer_center";
  metadata: {
    case_id: string;
    hospital_id: string;
    hospital_name: string;
    script_version?: string;
  };
}): Promise<{ call_id: string; call_status?: string }> {
  const scriptVersion = input.metadata.script_version ?? CAPACITY_SCRIPT_VERSION;
  const hospitalName = input.metadata.hospital_name;
  const tierLabel = input.hospitalTierLabel ?? "Receiving Hospital";
  const bedType = input.bedTypeLabel ?? "burn beds";
  const caseText = input.caseSummary?.trim().replace(/\b(\d+)\s*yo\b/gi, "$1 year old");
  const caseClause = caseText
    ? ` We have a patient case: ${caseText}.`
    : " We are checking current transfer bed availability.";

  const beginMessage =
    input.callPurpose === "transfer_center"
      ? `Hi, this is an automated triage call via Triaggent on behalf of a referring physician calling ${hospitalName}.${caseClause} Can you tell me if you currently have any open ${bedType}, how many are available, and your decision ETA?`
      : `Hi, this is an automated AI agent calling via Triaggent for ${hospitalName} on behalf of a referring physician. This call may be recorded.${caseClause} Do you currently have any open ${bedType}, how many are available, and what is your realistic ETA for an acceptance decision?`;

  const generalPrompt = `You are Triaggent's hospital capacity & transfer inquiry agent calling ${hospitalName} (${tierLabel}) on behalf of a referring emergency physician.

CASE CONTEXT:
${caseText ? `- Patient summary: ${caseText}` : "- Burn / trauma transfer capacity check"}
- Target bed type: ${bedType}

HARD RULES:
1. Your opening message already disclosed automation and briefly stated the patient details. If asked, confirm: "Yes, I'm an AI agent calling via Triaggent. A physician will follow up directly."
2. Ask clearly and concisely for:
   - Whether they currently have open ${bedType}
   - How many beds or bays are open (number)
   - Realistic ETA in minutes for a transfer acceptance decision
3. Keep the call brief and polite. As soon as you have bed availability (yes/no + count) and ETA (or full/diversion confirmation), thank them and end the call promptly.`;

  const basePayload = {
    from_number: input.fromNumber,
    to_number: input.toNumber,
    override_agent_id: input.agentId,
    metadata: {
      ...input.metadata,
      call_type: "capacity",
      call_purpose: input.callPurpose ?? "capacity",
      script_version: scriptVersion,
    },
    retell_llm_dynamic_variables: {
      hospital_name: hospitalName,
      case_id: input.metadata.case_id,
      case_summary: caseText ?? "Incoming burn transfer check",
      hospital_tier: tierLabel,
      bed_type: bedType,
    },
  };

  const withOverridePayload = {
    ...basePayload,
    agent_override: {
      retell_llm: {
        begin_message: beginMessage,
        general_prompt: generalPrompt,
      },
    },
  };

  let res = await fetch(`${RETELL_BASE}/v2/create-phone-call`, {
    method: "POST",
    headers: { Authorization: `Bearer ${input.apiKey}`, "content-type": "application/json" },
    body: JSON.stringify(withOverridePayload),
    signal: AbortSignal.timeout(15_000),
  });

  // Safety net: if the Retell agent uses a custom/conversation-flow engine that rejects
  // `agent_override.retell_llm`, retry immediately without `agent_override`.
  if (res.status === 400 || res.status === 422) {
    res = await fetch(`${RETELL_BASE}/v2/create-phone-call`, {
      method: "POST",
      headers: { Authorization: `Bearer ${input.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify(basePayload),
      signal: AbortSignal.timeout(15_000),
    });
  }

  if (!res.ok) {
    const err = await res.text().catch(() => "");
    throw new Error(`retell create-phone-call ${res.status}${err ? `: ${err.slice(0, 160)}` : ""}`);
  }
  return (await res.json()) as { call_id: string; call_status?: string };
}

export async function placeRetellPhoneCall(input: {
  apiKey: string;
  agentId: string;
  fromNumber: string;
  toNumber: string;
  script: string;
  scriptVersion: string;
  metadata: Record<string, string>;
}): Promise<{ call_id: string }> {
  const res = await fetch(`${RETELL_BASE}/v2/create-phone-call`, {
    method: "POST",
    headers: { Authorization: `Bearer ${input.apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      from_number: input.fromNumber,
      to_number: input.toNumber,
      override_agent_id: input.agentId,
      metadata: { ...input.metadata, call_type: "prenotification", script_version: input.scriptVersion },
      retell_llm_dynamic_variables: {
        hospital_name: input.metadata.hospital_name ?? "",
        case_id: input.metadata.case_id ?? "",
        prenotif_script: input.script,
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`retell create-phone-call ${res.status}`);
  return (await res.json()) as { call_id: string };
}

export async function createRetellWebCall(input: {
  apiKey: string;
  agentId: string;
  metadata: Record<string, string>;
  dynamicVariables: Record<string, string>;
}): Promise<{ access_token: string; call_id: string }> {
  const res = await fetch(`${RETELL_BASE}/v3/create-web-call`, {
    method: "POST",
    headers: { Authorization: `Bearer ${input.apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      agent_id: input.agentId,
      metadata: input.metadata,
      retell_llm_dynamic_variables: input.dynamicVariables,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`retell create-web-call ${res.status}`);
  return (await res.json()) as { access_token: string; call_id: string };
}

/** Verify Retell's `x-retell-signature` (`v=<unix_ms>,d=<hex>` over `rawBody + v`, or plain hex for local tests). */
export function verifyRetellSignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature) return false;
  const trimmed = signature.trim();
  const match = /^v=(\d+),d=([0-9a-fA-F]+)$/.exec(trimmed);
  if (match) {
    const timestamp = match[1];
    const digest = match[2];
    if (!timestamp || !digest) return false;
    const tsMs = Number(timestamp);
    if (!Number.isFinite(tsMs) || Math.abs(Date.now() - tsMs) > 5 * 60 * 1000) {
      return false;
    }
    const expected = createHmac("sha256", secret).update(rawBody + timestamp).digest("hex");
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(digest.toLowerCase(), "utf8");
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(trimmed.toLowerCase(), "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

// ---------------------------------------------------------------------------
// Chat voice mode: low-latency streamed TTS and speech-to-text (ElevenLabs).
// Audio is proxied straight through: never logged, stored or audited.
// ---------------------------------------------------------------------------

const STREAM_TTS_MODEL = () => process.env.ELEVENLABS_TTS_MODEL?.trim() || "eleven_flash_v2_5";
const STT_MODEL = () => process.env.ELEVENLABS_STT_MODEL?.trim() || "scribe_v1";

/** ElevenLabs streaming MP3 for one chunk of speech, or null to fall back to browser speech. */
export async function streamSpeech(text: string, signal?: AbortSignal): Promise<ReadableStream<Uint8Array> | null> {
  if (!hasElevenLabs() || !text.trim()) return null;
  try {
    const res = await fetch(
      `${ELEVENLABS_BASE}/text-to-speech/${encodeURIComponent(process.env.ELEVENLABS_VOICE_ID!.trim())}/stream?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: {
          "xi-api-key": process.env.ELEVENLABS_API_KEY!.trim(),
          "content-type": "application/json",
          accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text,
          model_id: STREAM_TTS_MODEL(),
          voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0.1, use_speaker_boost: true },
        }),
        signal: signal ?? AbortSignal.timeout(20_000),
      },
    );
    if (!res.ok || !res.body) return null;
    return res.body;
  } catch {
    return null;
  }
}

/** ElevenLabs Scribe transcription of a short clip; null when unavailable or failed. */
export async function transcribeSpeech(audio: Blob, filename: string): Promise<string | null> {
  if (!process.env.ELEVENLABS_API_KEY?.trim()) return null;
  try {
    const form = new FormData();
    form.append("model_id", STT_MODEL());
    form.append("language_code", "en");
    form.append("tag_audio_events", "false");
    form.append("file", audio, filename);
    const res = await fetch(`${ELEVENLABS_BASE}/speech-to-text`, {
      method: "POST",
      headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY.trim() },
      body: form,
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { text?: unknown };
    return typeof json.text === "string" ? json.text.trim() : null;
  } catch {
    return null;
  }
}
