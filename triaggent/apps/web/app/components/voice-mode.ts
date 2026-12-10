"use client";

// Chat voice mode audio plumbing.
//
// Speaking: the reply is split into sentence-sized chunks; each chunk is
// synthesized by ElevenLabs through /api/voice/tts/stream while the previous
// one plays, so the first words start quickly. If the server has no ElevenLabs
// key (HTTP 204) or a request fails, the rest is read by the browser's own
// speechSynthesis. One shared <audio> element is unlocked on the user's tap so
// mobile Safari allows later playback.
//
// Listening: the Web Speech API where the browser has it; otherwise a short
// MediaRecorder clip (stopped by silence detection) is transcribed by
// ElevenLabs Scribe via /api/voice/stt. Audio is never stored.

import { speakUnits, toPlainSpeech, truncateWords } from "@triaggent/clinical-rag/text-utils";
import { browserSpeak, stopSpeaking, type SpeechHandle } from "./speech";

export type VoiceProvider = "elevenlabs" | "browser_speech_synthesis" | "none";

/** 50 ms of silence as a WAV data URI (valid in every browser). */
function silentWav(): string {
  const rate = 8000;
  const samples = rate / 20;
  const buf = new ArrayBuffer(44 + samples);
  const v = new DataView(buf);
  const str = (o: number, t: string) => [...t].forEach((c, k) => v.setUint8(o + k, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + samples, true);
  str(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  str(36, "data");
  v.setUint32(40, samples, true);
  for (let k = 0; k < samples; k += 1) v.setUint8(44 + k, 128);
  let bin = "";
  new Uint8Array(buf).forEach((b) => (bin += String.fromCharCode(b)));
  return `data:audio/wav;base64,${btoa(bin)}`;
}

let sharedAudio: HTMLAudioElement | null = null;

function audioEl(): HTMLAudioElement {
  if (!sharedAudio) {
    sharedAudio = new Audio();
    sharedAudio.preload = "auto";
  }
  return sharedAudio;
}

/** Call inside a tap/click handler before voice mode starts (mobile autoplay rules). */
export function unlockAudio(): void {
  if (typeof window === "undefined") return;
  const a = audioEl();
  a.src = silentWav();
  void a.play().catch(() => undefined);
}

/** Turn a cited chat answer into a short, natural spoken reply. */
export function spokenFromAnswer(answer: string, maxWords = 120): string {
  const plain = toPlainSpeech(answer.replace(/Tap the source to read it in context\.?/g, ""));
  const spoken = speakUnits(plain);
  const short = truncateWords(spoken, maxWords);
  return short.length < spoken.length - 5 ? `${short} The full answer and its sources are on screen.` : short;
}

/** Sentence chunks of at most ~240 characters (first chunk kept short for a fast start). */
export function chunkForSpeech(text: string): string[] {
  const sentences = text.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  const chunks: string[] = [];
  let cur = "";
  for (const s of sentences) {
    const limit = chunks.length === 0 ? 140 : 240;
    if (cur && `${cur} ${s}`.length > limit) {
      chunks.push(cur);
      cur = s;
    } else {
      cur = cur ? `${cur} ${s}` : s;
    }
  }
  if (cur) chunks.push(cur);
  return chunks.map((c) => c.slice(0, 600));
}

export interface VoicePlayback {
  stop: () => void;
  done: Promise<void>;
  provider: () => VoiceProvider;
}

let activePlayback: VoicePlayback | null = null;

export function stopVoicePlayback(): void {
  activePlayback?.stop();
  activePlayback = null;
  stopSpeaking();
}

type ChunkAudio = { kind: "url"; url: string } | { kind: "browser" };

/** Speak text with ElevenLabs (chunked, prefetching) or the browser voice. */
export function speakChunked(text: string, opts: { onProvider?: (p: VoiceProvider) => void } = {}): VoicePlayback {
  stopVoicePlayback();
  const chunks = chunkForSpeech(text);
  const ac = new AbortController();
  const urls: string[] = [];
  let provider: VoiceProvider = "none";
  let browserHandle: SpeechHandle | null = null;
  let stopped = false;
  let wake: (() => void) | null = null;

  const setProvider = (p: VoiceProvider) => {
    if (provider !== p) {
      provider = p;
      opts.onProvider?.(p);
    }
  };

  const fetchChunk = async (i: number): Promise<ChunkAudio> => {
    try {
      const res = await fetch("/api/voice/tts/stream", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: chunks[i] }),
        signal: ac.signal,
      });
      if (res.status !== 200) return { kind: "browser" };
      const blob = await res.blob();
      if (blob.size === 0) return { kind: "browser" };
      const url = URL.createObjectURL(blob);
      urls.push(url);
      return { kind: "url", url };
    } catch {
      return { kind: "browser" };
    }
  };

  const playUrl = (url: string) =>
    new Promise<void>((resolve) => {
      const a = audioEl();
      const finish = () => {
        a.onended = null;
        a.onerror = null;
        wake = null;
        resolve();
      };
      a.onended = finish;
      a.onerror = finish;
      wake = finish;
      a.src = url;
      void a.play().catch(finish);
    });

  const done = (async () => {
    if (chunks.length === 0) return;
    let next = fetchChunk(0);
    for (let i = 0; i < chunks.length; i += 1) {
      const cur = await next;
      if (stopped) return;
      if (cur.kind === "browser") {
        setProvider("browser_speech_synthesis");
        const rest = chunks.slice(i);
        browserHandle = browserSpeak(rest.join(" "), { sentences: rest });
        await browserHandle.done;
        return;
      }
      setProvider("elevenlabs");
      if (i + 1 < chunks.length) next = fetchChunk(i + 1);
      await playUrl(cur.url);
      if (stopped) return;
    }
  })().finally(() => {
    for (const u of urls) URL.revokeObjectURL(u);
  });

  const playback: VoicePlayback = {
    stop: () => {
      stopped = true;
      ac.abort();
      const a = audioEl();
      a.pause();
      wake?.();
      browserHandle?.stop();
    },
    done,
    provider: () => provider,
  };
  activePlayback = playback;
  return playback;
}

// ---------------------------------------------------------------------------
// Listening
// ---------------------------------------------------------------------------

interface RecognitionResultEvent {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}
interface Recognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export type ListenEngine = "browser" | "elevenlabs_scribe" | "none";

export function availableListenEngine(): ListenEngine {
  if (recognitionCtor()) return "browser";
  if (typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function") {
    return "elevenlabs_scribe";
  }
  return "none";
}

export interface ListenCallbacks {
  onInterim?: (text: string) => void;
  /** Final utterance; empty string when nothing was heard. */
  onFinal: (text: string) => void;
  onError?: (message: string) => void;
}

export interface ListenSession {
  /** Stop listening and deliver what was heard so far. */
  finish: () => void;
  /** Stop listening and discard. */
  cancel: () => void;
}

/** Listen for one utterance. */
export function listenOnce(cb: ListenCallbacks): ListenSession {
  const Ctor = recognitionCtor();
  if (Ctor) return listenWithBrowser(Ctor, cb);
  if (availableListenEngine() === "elevenlabs_scribe") return listenWithScribe(cb);
  cb.onError?.("Voice input isn't supported in this browser. Type your question instead.");
  cb.onFinal("");
  return { finish: () => undefined, cancel: () => undefined };
}

function listenWithBrowser(Ctor: RecognitionCtor, cb: ListenCallbacks): ListenSession {
  const rec = new Ctor();
  rec.lang = "en-US";
  rec.continuous = false;
  rec.interimResults = true;
  let finalText = "";
  let delivered = false;
  let cancelled = false;
  const deliver = () => {
    if (delivered || cancelled) return;
    delivered = true;
    cb.onFinal(finalText.trim());
  };
  rec.onresult = (e) => {
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i += 1) {
      const r = e.results[i]!;
      if (r.isFinal) finalText += `${r[0].transcript} `;
      else interim += r[0].transcript;
    }
    cb.onInterim?.((finalText + interim).trim());
  };
  rec.onerror = (e) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") {
      cb.onError?.("Microphone access was blocked. Allow the microphone for this site, then try again.");
    } else if (e.error !== "no-speech" && e.error !== "aborted") {
      cb.onError?.(`Voice input error: ${e.error}`);
    }
  };
  rec.onend = deliver;
  try {
    rec.start();
  } catch {
    deliver();
  }
  return {
    finish: () => {
      try {
        rec.stop();
      } catch {
        deliver();
      }
    },
    cancel: () => {
      cancelled = true;
      try {
        rec.abort();
      } catch {
        /* already stopped */
      }
    },
  };
}

function listenWithScribe(cb: ListenCallbacks): ListenSession {
  let recorder: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  let raf = 0;
  let cancelled = false;
  let finished = false;
  const parts: Blob[] = [];

  const cleanup = () => {
    cancelAnimationFrame(raf);
    stream?.getTracks().forEach((t) => t.stop());
    void ctx?.close().catch(() => undefined);
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    else {
      cleanup();
      if (!cancelled) cb.onFinal("");
    }
  };

  void (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      cb.onError?.("Microphone access was blocked. Allow the microphone for this site, then try again.");
      finished = true;
      cb.onFinal("");
      return;
    }
    if (cancelled || finished) {
      cleanup();
      if (!cancelled) cb.onFinal("");
      return;
    }
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => e.data.size && parts.push(e.data);
    recorder.onstop = async () => {
      cleanup();
      if (cancelled) return;
      const blob = new Blob(parts, { type: recorder?.mimeType || "audio/webm" });
      if (blob.size < 2000) {
        cb.onFinal("");
        return;
      }
      cb.onInterim?.("Transcribing…");
      try {
        const form = new FormData();
        form.append("audio", blob, "clip");
        const res = await fetch("/api/voice/stt", { method: "POST", body: form });
        if (res.status === 501) {
          cb.onError?.("Voice input needs the ElevenLabs key on the server in this browser. Type your question instead.");
          cb.onFinal("");
          return;
        }
        const json = (await res.json().catch(() => ({}))) as { text?: string };
        cb.onFinal(res.ok ? (json.text ?? "").trim() : "");
      } catch {
        cb.onError?.("Transcription failed. Try again or type your question.");
        cb.onFinal("");
      }
    };
    recorder.start(250);

    // Silence detection: stop ~1.3 s after speech ends, or after 15 s.
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    const startedAt = performance.now();
    let heard = false;
    let quietSince = 0;
    if (Ctor) {
      ctx = new Ctor();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      const tick = () => {
        if (finished) return;
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += ((v - 128) / 128) ** 2;
        const rms = Math.sqrt(sum / buf.length);
        const now = performance.now();
        if (rms > 0.04) {
          heard = true;
          quietSince = 0;
        } else if (heard) {
          quietSince ||= now;
          if (now - quietSince > 1300) return finish();
        }
        if (now - startedAt > (heard ? 15_000 : 8_000)) return finish();
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }
  })();

  return {
    finish,
    cancel: () => {
      cancelled = true;
      finish();
    },
  };
}
