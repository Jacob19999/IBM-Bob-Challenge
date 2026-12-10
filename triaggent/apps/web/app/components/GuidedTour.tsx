"use client";

import { useEffect, useState } from "react";
import type { Route } from "next";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowRightIcon,
  Badge,
  BrandLogo,
  CloseIcon,
  CompassIcon,
  LayersIcon,
} from "./ui";

const TOUR_STORAGE_KEY = "burnroute:tour:v1:completed";

interface TourStep {
  id: string;
  eyebrow: string;
  title: string;
  audienceTag: string;
  description: string;
  highlights: string[];
  targetSelector?: string;
  routeHint?: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    eyebrow: "Step 1 of 5 · Welcome",
    title: "Burn transfer routing + verified clinical copilot",
    audienceTag: "First Responders & Judges",
    description:
      "BurnRoute ranks regional burn & Level 1 trauma centers in seconds using ABA B01–B17 rules, live bed signals, and OSRM/HEMS transport times — paired with a fail-closed, source-cited stabilization copilot.",
    highlights: [
      "Zero patient names, MRNs, or SSNs required at intake",
      "Works on ambulance-bay phones, iPads, and desktop consoles",
      "Urgent call? Tap 'Skip to Triage' anytime to jump straight in",
    ],
    targetSelector: '[data-tour="hero-cta"]',
  },
  {
    id: "intake",
    eyebrow: "Step 2 of 5 · Rapid Intake",
    title: "30-second field intake & 1-tap judge scenarios",
    audienceTag: "EMS / Rural ED",
    description:
      "Enter a 5-digit ZIP (or tap Use My Location), age, TBSA%, and burn mechanism. Judges can also load 5 pre-built Minnesota scenarios — including HF chemical decon, 2-leg trauma staging, and missing-weight safety tests.",
    highlights: [
      "Optional clinical depth, airway, and trauma fields collapse neatly on mobile",
      "Saves locally so accidental refreshes never lose an active patient",
    ],
    targetSelector: '[data-tour="demo-presets"]',
  },
  {
    id: "routing",
    eyebrow: "Step 3 of 5 · Routing & Pre-Notif",
    title: "Ground vs. HEMS air & 2-leg trauma staging",
    audienceTag: "Transfer Dispatch",
    description:
      "Every candidate hospital shows road-routed OSRM time alongside weather-gated HEMS air time (135 kts + 37 min overhead). When concomitant trauma dominates, BurnRoute stages Leg 1 (Level 1 Trauma) before Leg 2 (Burn Center).",
    highlights: [
      "Auditable capability score + live bed confidence badges",
      "1-tap voice briefing & automated hospital pre-notification preview",
    ],
    targetSelector: '[data-tour="triage-tabs"]',
  },
  {
    id: "copilot",
    eyebrow: "Step 4 of 5 · Source-Cited Copilot",
    title: "Every agent response cites verbatim corpus spans",
    audienceTag: "FDA §3060 CDS Safety",
    description:
      "Powered by 103 authoritative guidelines (4,616 passages) and a 6,896-node GV100 knowledge graph, every copilot answer carries clickable [n] citations, inline verbatim quotes, and replayable AST fluid math.",
    highlights: [
      "Weight missing? Fluid calculator safely abstains — never guesses 70 kg",
      "Claims without exact character-offset spans fail closed & are withheld",
    ],
  },
  {
    id: "arch",
    eyebrow: "Step 5 of 5 · Architecture & Ops",
    title: "Explore the technical stack & live MN network",
    audienceTag: "Judges & Reviewers",
    description:
      "Open the interactive Technical Architecture drawer anytime from the header, read the full Methodology & Security documentation, or inspect active regional cases in the Minnesota Operations view.",
    highlights: [
      "Header 'Architecture' button opens the 4-tab system diagram anywhere",
      "Launch a pre-filled emergency case right now to test the full pipeline",
    ],
    targetSelector: '[data-tour="arch-button"]',
  },
];

export function markTourCompleted() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TOUR_STORAGE_KEY, "1");
  } catch {
    /* noop */
  }
}

export function isTourCompleted(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(TOUR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function GuidedTour({
  open,
  onClose,
  onOpenArchitecture,
}: {
  open: boolean;
  onClose: () => void;
  onOpenArchitecture: () => void;
}) {
  const [stepIdx, setStepIdx] = useState(0);
  const [spotlightRect, setSpotlightRect] = useState<DOMRect | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  const step = TOUR_STEPS[stepIdx] ?? TOUR_STEPS[0]!;
  const isLast = stepIdx === TOUR_STEPS.length - 1;

  // Reset to step 0 each time the tour is opened
  useEffect(() => {
    if (open) setStepIdx(0);
  }, [open]);

  // Spotlight target element if visible on current page
  useEffect(() => {
    if (!open) {
      setSpotlightRect(null);
      return;
    }

    const selector = step.targetSelector;
    function updateRect() {
      if (!selector) {
        setSpotlightRect(null);
        return;
      }
      const el = document.querySelector(selector);
      if (!el) {
        setSpotlightRect(null);
        return;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setSpotlightRect(null);
        return;
      }
      setSpotlightRect(rect);
    }

    if (selector) {
      const el = document.querySelector(selector);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }

    const timer = window.setTimeout(updateRect, 180);
    window.addEventListener("resize", updateRect);
    window.addEventListener("scroll", updateRect, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect);
    };
  }, [open, stepIdx, step.targetSelector, pathname]);

  // Keyboard navigation
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        markTourCompleted();
        onClose();
      } else if (e.key === "ArrowRight") {
        setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1));
      } else if (e.key === "ArrowLeft") {
        setStepIdx((i) => Math.max(0, i - 1));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  function finishAndClose() {
    markTourCompleted();
    onClose();
  }

  function jumpToDemoCase() {
    markTourCompleted();
    onClose();
    router.push("/intake?preset=rural-flame-inhalation" as Route);
  }

  function jumpToTriage() {
    markTourCompleted();
    onClose();
    router.push("/intake");
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="BurnRoute Guided Tour"
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
    >
      {/* Dimmed backdrop */}
      <div
        className="fixed inset-0 bg-ink-900/60 backdrop-blur-[2px]"
        onClick={finishAndClose}
      />

      {/* Desktop spotlight highlight ring */}
      {spotlightRect && (
        <div
          aria-hidden
          className="pointer-events-none fixed z-50 hidden rounded-2xl ring-4 ring-emergency-500/80 ring-offset-4 ring-offset-white/30 transition-all duration-200 md:block"
          style={{
            top: Math.max(4, spotlightRect.top - 6),
            left: Math.max(4, spotlightRect.left - 6),
            width: spotlightRect.width + 12,
            height: spotlightRect.height + 12,
          }}
        />
      )}

      {/* Tour Card — mobile bottom sheet, desktop centered dialog */}
      <div
        className="relative z-50 w-full max-w-lg overflow-hidden rounded-t-3xl border border-ink-100 bg-white shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Progress bar */}
        <div className="h-1.5 w-full bg-ink-100">
          <div
            className="h-full bg-emergency-600 transition-all duration-300"
            style={{ width: `${((stepIdx + 1) / TOUR_STEPS.length) * 100}%` }}
          />
        </div>

        <div className="p-5 sm:p-6">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emergency-50 text-emergency-600">
                <CompassIcon className="h-5 w-5" />
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-eyebrow text-emergency-700">
                  {step.eyebrow}
                </div>
                <div className="mt-0.5 flex items-center gap-2">
                  <BrandLogo compact subtitle={false} />
                  <Badge tone="info" size="sm">{step.audienceTag}</Badge>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={finishAndClose}
              aria-label="Skip guided tour"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-ink-100 text-ink-400 transition hover:bg-ink-50 hover:text-ink-900"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>

          {/* Content */}
          <h3 className="mt-4 font-display text-[20px] font-bold leading-snug text-ink-900 sm:text-[22px]">
            {step.title}
          </h3>
          <p className="mt-2 text-[14px] leading-relaxed text-ink-600">
            {step.description}
          </p>

          <ul className="mt-4 space-y-2 rounded-2xl border border-ink-100 bg-canvas-50 p-3.5">
            {step.highlights.map((h) => (
              <li key={h} className="flex items-start gap-2 text-[13px] text-ink-700">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emergency-600" />
                <span>{h}</span>
              </li>
            ))}
          </ul>

          {/* Step dots */}
          <div className="mt-4 flex items-center justify-center gap-1.5">
            {TOUR_STEPS.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Go to step ${idx + 1}`}
                onClick={() => setStepIdx(idx)}
                className={`h-2 rounded-full transition-all ${
                  idx === stepIdx ? "w-6 bg-emergency-600" : "w-2 bg-ink-200 hover:bg-ink-300"
                }`}
              />
            ))}
          </div>

          {/* Actions */}
          <div
            className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 pt-4"
            style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
          >
            <div className="flex items-center gap-2">
              {stepIdx > 0 ? (
                <button
                  type="button"
                  onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                  className="min-h-[40px] rounded-xl border border-ink-200 bg-white px-3.5 text-[13px] font-semibold text-ink-700 hover:bg-ink-50"
                >
                  Back
                </button>
              ) : (
                <button
                  type="button"
                  onClick={jumpToTriage}
                  className="min-h-[40px] rounded-xl border border-ink-200 bg-white px-3 text-[12px] font-semibold text-ink-600 hover:bg-ink-50 hover:text-ink-900"
                >
                  Skip to Triage
                </button>
              )}
              <button
                type="button"
                onClick={finishAndClose}
                className="min-h-[40px] px-2 text-[12px] font-semibold text-ink-400 hover:text-ink-700"
              >
                Dismiss
              </button>
            </div>

            <div className="flex items-center gap-2">
              {isLast ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      finishAndClose();
                      onOpenArchitecture();
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-ink-200 bg-white px-3 text-[12px] font-semibold text-ink-800 hover:bg-ink-50"
                  >
                    <LayersIcon className="h-4 w-4 text-emergency-600" />
                    <span>Architecture</span>
                  </button>
                  <button
                    type="button"
                    onClick={jumpToDemoCase}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emergency-600 px-4 text-[13px] font-semibold text-white shadow-sm hover:bg-emergency-700"
                  >
                    <span>Try Demo Case</span>
                    <ArrowRightIcon className="h-4 w-4" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-ink-900 px-4 text-[13px] font-semibold text-white shadow-sm hover:bg-ink-700"
                >
                  <span>Next</span>
                  <ArrowRightIcon className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
