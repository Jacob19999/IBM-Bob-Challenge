import { z } from "zod";
import { streamSpeech } from "../../../_lib/voice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Chat voice mode: one sentence-sized chunk in, streamed ElevenLabs MP3 out.
// 204 tells the client to use the browser's own speech synthesis instead.
const Schema = z.object({ text: z.string().trim().min(1).max(600) });

export async function POST(req: Request) {
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: "invalid JSON" }, { status: 400 });
  }
  const parsed = Schema.safeParse(payload);
  if (!parsed.success) return Response.json({ error: "validation failed" }, { status: 422 });
  const body = await streamSpeech(parsed.data.text, req.signal);
  if (!body) return new Response(null, { status: 204, headers: { "x-tts-provider": "browser_speech_synthesis" } });
  return new Response(body, {
    status: 200,
    headers: { "content-type": "audio/mpeg", "cache-control": "no-store", "x-tts-provider": "elevenlabs" },
  });
}
