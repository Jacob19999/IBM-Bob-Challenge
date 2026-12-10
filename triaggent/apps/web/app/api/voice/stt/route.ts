import { transcribeSpeech } from "../../_lib/voice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Speech-to-text for browsers without the Web Speech API (e.g. Firefox).
// The clip is forwarded to ElevenLabs Scribe and dropped: never stored or logged.
const MAX_BYTES = 4 * 1024 * 1024;
const AUDIO_TYPES = /^audio\/(?:webm|ogg|mp4|mpeg|wav|x-wav|aac)(?:;.*)?$/;

export async function POST(req: Request) {
  if (!process.env.ELEVENLABS_API_KEY?.trim()) {
    return Response.json({ error: "speech-to-text not configured" }, { status: 501 });
  }
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: "expected multipart form data" }, { status: 400 });
  }
  const audio = form.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) return Response.json({ error: "missing audio" }, { status: 422 });
  if (audio.size > MAX_BYTES) return Response.json({ error: "clip too long" }, { status: 413 });
  if (audio.type && !AUDIO_TYPES.test(audio.type)) return Response.json({ error: "unsupported audio type" }, { status: 415 });
  const ext = audio.type.includes("mp4") ? "mp4" : audio.type.includes("ogg") ? "ogg" : "webm";
  const text = await transcribeSpeech(audio, `clip.${ext}`);
  if (text === null) return Response.json({ error: "transcription failed" }, { status: 502 });
  return Response.json({ text });
}
