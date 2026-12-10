"use client";

import { useRef, useState, type DragEvent } from "react";
import type { BurnVisualObservation, SnapshotPassage } from "@triaggent/clinical-rag/types";
import type { BurnDepth, BurnRegion, CaseInput } from "@triaggent/shared";
import { AlertIcon, Badge, CloseIcon, QuoteIcon, ShieldIcon, SparklesIcon } from "./ui";

// Optional, non-diagnostic burn photo assistant.
// Privacy: the image is decoded and re-encoded through a <canvas> in the
// browser (dropping EXIF/GPS metadata), sent once to /api/vision/analyze, and
// held only in component memory. It is never written to localStorage, the
// intake cache, the audit log or any server store.

const ACCEPT = "image/jpeg,image/png,image/webp";
const MAX_INPUT_BYTES = 15 * 1024 * 1024;
const MAX_EDGE_PX = 1024;
const JPEG_QUALITY = 0.82;

const DEPTH_LABEL: Record<string, string> = {
  superficial: "Superficial",
  partial_superficial: "Superficial partial-thickness",
  partial_deep: "Deep partial-thickness",
  full_thickness: "Full-thickness",
  mixed: "Mixed depth",
  indeterminate: "Indeterminate",
};

export interface BurnPhotoUploaderProps {
  variant: "full" | "compact";
  caseContext?: Partial<CaseInput>;
  value: BurnVisualObservation | null;
  onChange: (obs: BurnVisualObservation | null) => void;
  onApplySuggestedDepth?: (depth: BurnDepth) => void;
  onApplySuggestedRegion?: (region: BurnRegion) => void;
  onOpenSource?: (passage: SnapshotPassage, quote?: string) => void;
  /** Compact variant: hand the stripped image to the parent (chat sends it with the message). */
  onImageReady?: (img: { base64: string; mimeType: "image/jpeg"; previewUrl: string } | null) => void;
  disabled?: boolean;
}

/** Decode → downscale → re-encode as JPEG. Re-encoding drops all EXIF/GPS metadata. */
async function stripAndResize(file: File): Promise<{ base64: string; previewUrl: string; bytes: number }> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, MAX_EDGE_PX / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable in this browser.");
    ctx.drawImage(bitmap, 0, 0, w, h);
    const dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
    const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
    return { base64, previewUrl: dataUrl, bytes: Math.floor((base64.length * 3) / 4) };
  } finally {
    bitmap.close();
  }
}

function visionDepthToBurnDepth(cue: string): BurnDepth | null {
  if (cue === "indeterminate") return null;
  return cue as BurnDepth;
}

export function BurnPhotoUploader({
  variant,
  caseContext,
  value,
  onChange,
  onApplySuggestedDepth,
  onApplySuggestedRegion,
  onOpenSource,
  onImageReady,
  disabled,
}: BurnPhotoUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [applied, setApplied] = useState<Set<string>>(new Set());

  function clear() {
    setPreview(null);
    setError(null);
    setApplied(new Set());
    onChange(null);
    onImageReady?.(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!ACCEPT.split(",").includes(file.type)) {
      setError("Use a JPEG, PNG or WebP photo.");
      return;
    }
    if (file.size > MAX_INPUT_BYTES) {
      setError("Photo is too large (15 MB max before compression).");
      return;
    }
    setBusy(true);
    try {
      const img = await stripAndResize(file);
      setPreview(img.previewUrl);
      setApplied(new Set());
      if (variant === "compact" && onImageReady) {
        // Chat attaches the image to the next message; analysis runs server-side with it.
        onImageReady({ base64: img.base64, mimeType: "image/jpeg", previewUrl: img.previewUrl });
        return;
      }
      const res = await fetch("/api/vision/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ imageBase64: img.base64, mimeType: "image/jpeg", caseContext }),
      });
      const json = (await res.json()) as BurnVisualObservation & { error?: string };
      if (!res.ok) {
        setError(json.error ?? `Photo analysis failed (${res.status}).`);
        onChange(null);
        return;
      }
      onChange(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read this photo.");
    } finally {
      setBusy(false);
    }
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    if (!disabled) void handleFile(e.dataTransfer.files?.[0]);
  }

  const fileInput = (
    <input
      ref={inputRef}
      type="file"
      accept={ACCEPT}
      capture="environment"
      className="hidden"
      disabled={disabled || busy}
      onChange={(e) => void handleFile(e.target.files?.[0])}
    />
  );

  const privacyBadge = (
    <Badge tone="go" size="sm" icon={<ShieldIcon className="h-3 w-3" />}>
      EXIF Stripped Locally · Transient Memory Only
    </Badge>
  );

  if (variant === "compact") {
    return (
      <div className="flex items-center gap-1.5">
        {fileInput}
        {preview ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-warn-200 bg-warn-50 py-0.5 pl-0.5 pr-2 text-[11px] font-semibold text-warn-800">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Attached burn photo (EXIF stripped)" className="h-6 w-6 rounded-full object-cover" />
            Photo · EXIF stripped
            <button type="button" onClick={clear} aria-label="Remove photo" className="text-warn-700 hover:text-warn-900">
              <CloseIcon className="h-3 w-3" />
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={disabled || busy}
            title="Attach an optional burn photo (EXIF stripped in your browser; never stored)"
            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-ink-200 bg-white px-2.5 text-[12px] font-semibold text-ink-600 hover:bg-ink-50 disabled:opacity-50"
          >
            <SparklesIcon className="h-3.5 w-3.5" />
            {busy ? "Preparing…" : "Photo"}
          </button>
        )}
        {error && <span className="text-[11px] text-stop-700">{error}</span>}
      </div>
    );
  }

  const obs = value;
  return (
    <div className="space-y-3">
      {fileInput}
      {!preview ? (
        <div
          role="button"
          tabIndex={0}
          onClick={() => !disabled && inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          className={`flex min-h-[112px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-clinical border-2 border-dashed p-4 text-center transition ${
            dragOver ? "border-emergency-400 bg-emergency-50/60" : "border-ink-200 bg-canvas-50 hover:border-ink-300"
          }`}
        >
          <SparklesIcon className="h-5 w-5 text-ink-400" />
          <div className="text-[13px] font-semibold text-ink-800">
            {busy ? "Stripping metadata & analyzing…" : "Drop or capture a burn photo (optional)"}
          </div>
          <div className="text-[11px] text-ink-500">
            JPEG / PNG / WebP · resized to 1024 px and re-encoded in your browser before upload
          </div>
          {privacyBadge}
        </div>
      ) : (
        <div className="flex flex-wrap items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={preview}
            alt="Burn photo preview (EXIF stripped)"
            className="h-28 w-28 rounded-xl border border-ink-100 object-cover"
          />
          <div className="min-w-0 flex-1 space-y-1.5">
            {privacyBadge}
            <div className="text-[12px] text-ink-600">
              {busy ? "Analyzing visual cues…" : obs?.status === "analyzed" ? "Visual cues extracted (unconfirmed)." : null}
            </div>
            <button
              type="button"
              onClick={clear}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-ink-200 bg-white px-2.5 text-[12px] font-semibold text-ink-700 hover:bg-ink-50"
            >
              <CloseIcon className="h-3 w-3" /> Remove
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-stop-200 bg-stop-50 p-2.5 text-[12px] text-stop-800">
          <AlertIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {error}
        </div>
      )}

      {obs && obs.status !== "analyzed" && (
        <div className="rounded-xl border border-warn-200 bg-warn-50 p-2.5 text-[12px] text-warn-900">
          {obs.message ?? "Photo analysis unavailable — continue with standard intake."}
        </div>
      )}

      {obs?.status === "analyzed" && (
        <div className="space-y-3 rounded-clinical border border-warn-200 bg-warn-50/40 p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="warn" size="sm">Visual Observation (Unconfirmed — Verify on Exam)</Badge>
            {obs.provider && <Badge tone="neutral" size="sm">{obs.provider}</Badge>}
          </div>
          <p className="text-[11px] leading-relaxed text-warn-900">{obs.disclaimer}</p>

          {obs.visualCues.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {obs.visualCues.map((c) => (
                <span key={c} className="rounded-full border border-warn-200 bg-white px-2 py-0.5 text-[11px] text-ink-800">
                  {c}
                </span>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
            <span className="font-semibold text-ink-700">Depth cue:</span>
            <span className="text-ink-800">{DEPTH_LABEL[obs.suggestedDepthCue] ?? obs.suggestedDepthCue}</span>
            {onApplySuggestedDepth && visionDepthToBurnDepth(obs.suggestedDepthCue) && (
              <button
                type="button"
                disabled={applied.has(`d:${obs.suggestedDepthCue}`)}
                onClick={() => {
                  const d = visionDepthToBurnDepth(obs.suggestedDepthCue);
                  if (d) onApplySuggestedDepth(d);
                  setApplied((s) => new Set(s).add(`d:${obs.suggestedDepthCue}`));
                }}
                className="rounded-md border border-nav-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-nav-700 hover:bg-nav-50 disabled:opacity-50"
              >
                {applied.has(`d:${obs.suggestedDepthCue}`) ? "Applied" : "Apply cue to intake"}
              </button>
            )}
          </div>

          {obs.visibleRegionSignals.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
              <span className="font-semibold text-ink-700">Region signals:</span>
              {obs.visibleRegionSignals.map((r) => (
                <span key={r} className="inline-flex items-center gap-1">
                  <span className="rounded-full border border-ink-200 bg-white px-2 py-0.5 text-[11px]">{r.replace("_", " ")}</span>
                  {onApplySuggestedRegion && (
                    <button
                      type="button"
                      disabled={applied.has(`r:${r}`)}
                      onClick={() => {
                        onApplySuggestedRegion(r);
                        setApplied((s) => new Set(s).add(`r:${r}`));
                      }}
                      className="rounded-md border border-nav-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-nav-700 hover:bg-nav-50 disabled:opacity-50"
                    >
                      {applied.has(`r:${r}`) ? "Applied" : "Apply"}
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}

          {(obs.circumferentialRiskFlag || obs.airwayExposureVisualFlag) && (
            <div className="flex flex-wrap gap-1.5">
              {obs.circumferentialRiskFlag && <Badge tone="emergency" size="sm">Possible circumferential pattern — verify on exam</Badge>}
              {obs.airwayExposureVisualFlag && <Badge tone="emergency" size="sm">Face/neck involvement visible — assess airway</Badge>}
            </div>
          )}

          {obs.imageLimitations.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-ink-600">
              {obs.imageLimitations.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          )}

          {obs.groundedFollowUpClaims.length > 0 && (
            <div className="space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-eyebrow text-ink-500">
                Grounded follow-up checks (verbatim protocol text)
              </div>
              {obs.groundedFollowUpClaims.map((c) => (
                <div key={c.id} className="rounded-xl border border-ink-100 bg-white p-2.5">
                  <div className="text-[12px] font-semibold text-ink-900">{c.title}</div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {c.verifiedSpans.map((s) => {
                      const passage = obs.snapshot?.passages.find((p) => p.sourceNum === s.sourceNum);
                      return (
                        <button
                          key={`${c.id}-${s.sourceNum}-${s.start}`}
                          type="button"
                          disabled={!passage || !onOpenSource}
                          onClick={() => passage && onOpenSource?.(passage, s.quote)}
                          className="inline-flex max-w-full items-center gap-1 rounded-full border border-emergency-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-emergency-800 hover:bg-emergency-50 disabled:cursor-default"
                        >
                          <QuoteIcon className="h-3 w-3" />
                          <span className="font-mono">[{s.sourceNum}]</span>
                          <span className="max-w-[180px] truncate">{s.docTitle}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
