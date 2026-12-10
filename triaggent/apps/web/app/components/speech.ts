"use client";

// Client-side speech playback: ElevenLabs MP3 via /api/voice/tts when the
// server has a key, otherwise window.speechSynthesis. One active playback at a
// time (a new call cancels the previous one — barge-in).

export type SpeechRole = "agent" | "hospital" | "clinician";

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

function pickVoiceForRole(role?: SpeechRole): { voice: SpeechSynthesisVoice | null; pitch: number; rate: number } {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return { voice: null, pitch: 1, rate: 1.02 };
  }
  const voices = window.speechSynthesis.getVoices();
  const english = voices.filter((v) => /^en/i.test(v.lang));
  const pool = english.length > 0 ? english : voices;
  if (role === "hospital") {
    const preferred =
      pool.find((v) => /aria|jenny|samantha|victoria|zira|karen|google us english/i.test(v.name)) ??
      pool[1] ??
      pool[0] ??
      null;
    return { voice: preferred, pitch: 1.06, rate: 1.0 };
  }
  if (role === "clinician") {
    const preferred =
      pool.find((v) => /guy|david|mark|alex|daniel/i.test(v.name)) ??
      pool[2] ??
      pool[0] ??
      null;
    return { voice: preferred, pitch: 0.94, rate: 1.02 };
  }
  const preferred =
    pool.find((v) => /google us english|natural|david|mark|samantha/i.test(v.name)) ??
    pool[0] ??
    null;
  return { voice: preferred, pitch: 1.0, rate: 1.04 };
}

export function browserSpeak(
  text: string,
  opts: { onSentence?: (index: number) => void; sentences?: string[]; role?: SpeechRole } = {},
): SpeechHandle {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return { stop: () => undefined, done: Promise.resolve(), provider: "none" };
  }
  window.speechSynthesis.cancel();
  const parts = opts.sentences?.length ? opts.sentences : [text];
  const { voice, pitch, rate } = pickVoiceForRole(opts.role);
  let cancelled = false;
  const done = new Promise<void>((resolve) => {
    let i = 0;
    const next = () => {
      if (cancelled || i >= parts.length) {
        resolve();
        return;
      }
      const u = new SpeechSynthesisUtterance(parts[i]!);
      if (voice) u.voice = voice;
      u.pitch = pitch;
      u.rate = rate;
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
  opts: { onSentence?: (index: number) => void; sentences?: string[]; role?: SpeechRole } = {},
): Promise<SpeechHandle> {
  stopSpeaking();
  // Use browser voice differentiation for simulated hospital turns so the
  // receiving hospital coordinator sounds distinct from the Triaggent agent.
  if (opts.role !== "hospital") {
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
  }
  active = browserSpeak(text, opts);
  return active;
}

/** Play a soft US dual-tone ringback (440Hz + 480Hz) for simulated phone calls. */
export function playRingbackTone(durationMs = 1500): { stop: () => void; done: Promise<void> } {
  if (typeof window === "undefined") {
    return { stop: () => undefined, done: Promise.resolve() };
  }
  let stopped = false;
  let timer: number | null = null;
  let ctx: AudioContext | null = null;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (timer !== null) window.clearTimeout(timer);
    if (ctx) {
      void ctx.close().catch(() => undefined);
      ctx = null;
    }
  };

  const done = new Promise<void>((resolve) => {
    try {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) {
        timer = window.setTimeout(() => {
          stop();
          resolve();
        }, Math.min(durationMs, 800));
        return;
      }
      ctx = new Ctor();
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc1.frequency.value = 440;
      osc2.frequency.value = 480;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.04, ctx.currentTime + 0.04);
      gain.gain.setValueAtTime(0.04, ctx.currentTime + Math.max(0.2, durationMs / 1000 - 0.12));
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationMs / 1000);
      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);
      osc1.start();
      osc2.start();
      osc1.stop(ctx.currentTime + durationMs / 1000);
      osc2.stop(ctx.currentTime + durationMs / 1000);
    } catch {
      // Autoplay or AudioContext blocked — still wait briefly for realistic pacing
    }
    timer = window.setTimeout(() => {
      stop();
      resolve();
    }, durationMs);
  });

  return { stop, done };
}

const JUDGE_PHONE_KEY = "burnroute_judge_phone_v1";
const CALL_MODE_KEY = "burnroute_call_mode_v1";

export type CallDeliveryMode = "simulate_web" | "dial_phone";

export function loadJudgePhone(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(JUDGE_PHONE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveJudgePhone(phone: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(JUDGE_PHONE_KEY, phone);
  } catch {
    /* ignore storage errors */
  }
}

export function loadCallDeliveryMode(): CallDeliveryMode {
  if (typeof window === "undefined") return "simulate_web";
  try {
    const raw = window.localStorage.getItem(CALL_MODE_KEY);
    return raw === "dial_phone" ? "dial_phone" : "simulate_web";
  } catch {
    return "simulate_web";
  }
}

export function saveCallDeliveryMode(mode: CallDeliveryMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CALL_MODE_KEY, mode);
  } catch {
    /* ignore storage errors */
  }
}
