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
let playbackSeq = 0;
let activeAbort: AbortController | null = null;

const MAX_TTS_CACHE = 24;
const TTS_CACHE = new Map<string, { audioBase64: string; mimeType: string }>();

export function stopSpeaking(): void {
  playbackSeq += 1;
  activeAbort?.abort();
  activeAbort = null;
  active?.stop();
  active = null;
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}

function waitForVoices(timeoutMs = 350): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return Promise.resolve([]);
  }
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) return Promise.resolve(existing);
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener?.("voiceschanged", onVoices);
      resolve(window.speechSynthesis.getVoices());
    };
    const onVoices = () => finish();
    window.speechSynthesis.addEventListener?.("voiceschanged", onVoices);
    window.setTimeout(finish, timeoutMs);
  });
}

function pickByTiers(
  pool: SpeechSynthesisVoice[],
  tiers: ReadonlyArray<(v: SpeechSynthesisVoice) => boolean>,
): SpeechSynthesisVoice | null {
  for (const match of tiers) {
    const found = pool.find(match);
    if (found) return found;
  }
  return null;
}

function pickVoiceForRole(role?: SpeechRole): { voice: SpeechSynthesisVoice | null; pitch: number; rate: number } {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return { voice: null, pitch: 1, rate: 1.0 };
  }
  const voices = window.speechSynthesis.getVoices();
  const english = voices.filter((v) => /^en/i.test(v.lang));
  const pool = english.length > 0 ? english : voices;
  if (role === "hospital") {
    const preferred =
      pickByTiers(pool, [
        (v) => /microsoft.*(aria|jenny|emma|ava|sonia).*online.*natural/i.test(v.name),
        (v) => /online.*natural|\bnatural\b/i.test(v.name),
        (v) => /google us english|samantha|victoria|karen|serena/i.test(v.name),
        (v) => !/david|mark|desktop|espeak/i.test(v.name),
      ]) ??
      pool[1] ??
      pool[0] ??
      null;
    return { voice: preferred, pitch: 1.04, rate: 1.0 };
  }
  if (role === "clinician") {
    const preferred =
      pickByTiers(pool, [
        (v) => /microsoft.*(andrew|brian|guy|ryan).*online.*natural/i.test(v.name),
        (v) => /online.*natural|\bnatural\b/i.test(v.name),
        (v) => /google uk english male|daniel|alex|aaron/i.test(v.name),
        (v) => !/zira|desktop|espeak/i.test(v.name),
      ]) ??
      pool[2] ??
      pool[0] ??
      null;
    return { voice: preferred, pitch: 0.96, rate: 1.0 };
  }
  const preferred =
    pickByTiers(pool, [
      (v) => /microsoft.*(ava|aria|andrew|emma|brian|jenny|guy).*online.*natural/i.test(v.name),
      (v) => /online.*natural|\bnatural\b/i.test(v.name),
      (v) => /google us english|google uk english/i.test(v.name),
      (v) => /samantha|ava|allison|serena|daniel|alex|aaron|nicky/i.test(v.name),
      (v) => !/david|mark|zira|desktop|espeak/i.test(v.name),
    ]) ??
    pool[0] ??
    null;
  return { voice: preferred, pitch: 1.0, rate: 1.0 };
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
  let settled = false;
  let finish = () => undefined;
  const done = new Promise<void>((resolve) => {
    finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    audio.onended = finish;
    audio.onerror = finish;
    audio.onpause = finish;
  });
  void audio.play().catch(finish);
  return {
    stop: () => {
      audio.pause();
      audio.src = "";
      finish();
    },
    done,
    provider: "elevenlabs",
  };
}

/** Speak text with the best available engine. */
export async function speak(
  text: string,
  opts: {
    onSentence?: (index: number) => void;
    sentences?: string[];
    role?: SpeechRole;
    onStateChange?: (state: "loading" | "playing") => void;
  } = {},
): Promise<SpeechHandle> {
  stopSpeaking();
  const seq = playbackSeq;
  // Use browser voice differentiation for simulated hospital turns so the
  // receiving hospital coordinator sounds distinct from the Triaggent agent.
  if (opts.role !== "hospital") {
    const cacheKey = text.slice(0, 1800);
    const cached = TTS_CACHE.get(cacheKey);
    if (cached) {
      TTS_CACHE.delete(cacheKey);
      TTS_CACHE.set(cacheKey, cached);
      opts.onStateChange?.("playing");
      active = playAudioBase64(cached.audioBase64, cached.mimeType);
      return active;
    }

    opts.onStateChange?.("loading");
    const controller = new AbortController();
    activeAbort = controller;
    try {
      const res = await fetch("/api/voice/tts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: cacheKey }),
        signal: controller.signal,
      });
      if (seq !== playbackSeq) {
        return { stop: () => undefined, done: Promise.resolve(), provider: "none" };
      }
      if (res.ok) {
        const json = (await res.json()) as { audioBase64: string | null; mimeType: string | null };
        if (seq !== playbackSeq) {
          return { stop: () => undefined, done: Promise.resolve(), provider: "none" };
        }
        if (json.audioBase64) {
          const mimeType = json.mimeType ?? "audio/mpeg";
          if (TTS_CACHE.size >= MAX_TTS_CACHE) {
            const oldestKey = TTS_CACHE.keys().next().value;
            if (oldestKey !== undefined) TTS_CACHE.delete(oldestKey);
          }
          TTS_CACHE.set(cacheKey, { audioBase64: json.audioBase64, mimeType });
          opts.onStateChange?.("playing");
          active = playAudioBase64(json.audioBase64, mimeType);
          return active;
        }
      }
    } catch {
      if (seq !== playbackSeq) {
        return { stop: () => undefined, done: Promise.resolve(), provider: "none" };
      }
      /* fall through to browser speech */
    } finally {
      if (activeAbort === controller) activeAbort = null;
    }
  }
  await waitForVoices();
  if (seq !== playbackSeq) {
    return { stop: () => undefined, done: Promise.resolve(), provider: "none" };
  }
  opts.onStateChange?.("playing");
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
const CALL_SETTINGS_EVENT = "burnroute:call-settings";

export type CallDeliveryMode = "simulate_web" | "dial_phone";

function emitCallSettingsChange(): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new Event(CALL_SETTINGS_EVENT));
  } catch {
    /* ignore */
  }
}

export function subscribeCallSettings(cb: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onLocal = () => cb();
  const onStorage = (e: StorageEvent) => {
    if (e.key === JUDGE_PHONE_KEY || e.key === CALL_MODE_KEY) cb();
  };
  window.addEventListener(CALL_SETTINGS_EVENT, onLocal);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CALL_SETTINGS_EVENT, onLocal);
    window.removeEventListener("storage", onStorage);
  };
}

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
  const trimmed = phone.trim();
  try {
    window.localStorage.setItem(JUDGE_PHONE_KEY, trimmed);
    window.localStorage.setItem(CALL_MODE_KEY, trimmed ? "dial_phone" : "simulate_web");
  } catch {
    /* ignore storage errors */
  }
  emitCallSettingsChange();
}

export function clearJudgePhoneOverride(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(JUDGE_PHONE_KEY);
    window.localStorage.setItem(CALL_MODE_KEY, "simulate_web");
  } catch {
    /* ignore storage errors */
  }
  emitCallSettingsChange();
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
  emitCallSettingsChange();
}
