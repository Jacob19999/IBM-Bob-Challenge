// Server-only module (imported exclusively by route handlers).
import { createHmac, timingSafeEqual } from "node:crypto";

// Server-only voice helpers for the Vercel-native routes. Every function
// degrades cleanly when its optional key is missing (never throws for that).

const ELEVENLABS_BASE = "https://api.elevenlabs.io/v1";
const RETELL_BASE = "https://api.retellai.com";

export interface SpeechResult {
  ttsProvider: "elevenlabs" | "browser_speech_synthesis";
  audioBase64: string | null;
  mimeType: "audio/mpeg" | null;
}

export function hasElevenLabs(): boolean {
  return Boolean(process.env.ELEVENLABS_API_KEY?.trim() && process.env.ELEVENLABS_VOICE_ID?.trim());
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
    if (!res.ok) return fallback;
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
  const res = await fetch(`${RETELL_BASE}/v2/create-web-call`, {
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

/** HMAC-SHA256(raw body) hex, constant-time compare — mirrors services/api retell-webhook. */
export function verifyRetellSignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature.trim(), "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
