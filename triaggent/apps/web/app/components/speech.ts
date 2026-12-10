"use client";

// Client-side speech playback: ElevenLabs MP3 via /api/voice/tts when the
// server has a key, otherwise window.speechSynthesis. One active playback at a
// time (a new call cancels the previous one — barge-in).

export interface SpeechHandle {
  stop: () => void;
  done: Promise<void>;
  provider: "elevenlabs" | "browser_speech_synthesis" | "none";
}

let active: SpeechHandle | null = null;

export function stopSpeaking(): void {
  active?.stop();
  active = null;
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}

export function browserSpeak(
  text: string,
  opts: { onSentence?: (index: number) => void; sentences?: string[] } = {},
): SpeechHandle {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return { stop: () => undefined, done: Promise.resolve(), provider: "none" };
  }
  window.speechSynthesis.cancel();
  const parts = opts.sentences?.length ? opts.sentences : [text];
  let cancelled = false;
  const done = new Promise<void>((resolve) => {
    let i = 0;
    const next = () => {
      if (cancelled || i >= parts.length) {
        resolve();
        return;
      }
      const u = new SpeechSynthesisUtterance(parts[i]!);
      u.rate = 1.02;
      const idx = i;
      u.onstart = () => opts.onSentence?.(idx);
      u.onend = () => {
        i += 1;
        next();
      };
      u.onerror = () => resolve();
      window.speechSynthesis.speak(u);
    };
    next();
  });
  const handle: SpeechHandle = {
    stop: () => {
      cancelled = true;
      window.speechSynthesis.cancel();
    },
    done,
    provider: "browser_speech_synthesis",
  };
  return handle;
}

export function playAudioBase64(base64: string, mimeType = "audio/mpeg"): SpeechHandle {
  const audio = new Audio(`data:${mimeType};base64,${base64}`);
  const done = new Promise<void>((resolve) => {
    audio.onended = () => resolve();
    audio.onerror = () => resolve();
    audio.onpause = () => resolve();
  });
  void audio.play().catch(() => undefined);
  return {
    stop: () => {
      audio.pause();
      audio.src = "";
    },
    done,
    provider: "elevenlabs",
  };
}

/** Speak text with the best available engine. */
export async function speak(
  text: string,
  opts: { onSentence?: (index: number) => void; sentences?: string[] } = {},
): Promise<SpeechHandle> {
  stopSpeaking();
  try {
    const res = await fetch("/api/voice/tts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: text.slice(0, 1800) }),
    });
    if (res.ok) {
      const json = (await res.json()) as { audioBase64: string | null; mimeType: string | null };
      if (json.audioBase64) {
        active = playAudioBase64(json.audioBase64, json.mimeType ?? "audio/mpeg");
        return active;
      }
    }
  } catch {
    /* fall through to browser speech */
  }
  active = browserSpeak(text, opts);
  return active;
}
