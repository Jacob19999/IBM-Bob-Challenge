"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { TOUR_STEPS, type TourResultView } from "./guided-tour-steps";
import { ArrowRightIcon, CloseIcon, CompassIcon } from "./ui/Icon";

const TOUR_STORAGE_KEY = "burnroute:tour:v2:completed";
const resultViewContext = createContext<TourResultView | undefined>(undefined);
const focusable = 'button:not([disabled]), a[href], input:not([disabled]), select, textarea, [tabindex="0"]';

type RunState = "idle" | "running" | "failed" | "ready";
interface PageState {
  targetVisible: boolean;
  presetSelected: boolean;
  run: RunState;
}

const emptyPageState: PageState = { targetVisible: false, presetSelected: false, run: "idle" };

export function useTourResultView() {
  return useContext(resultViewContext);
}

export function isTourCompleted() {
  try {
    return window.localStorage.getItem(TOUR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function findTarget(name: string) {
  return Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`))
    .find((element) => element.getClientRects().length > 0);
}

function showTarget(target: HTMLElement, focus: boolean) {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ block: "start", behavior: reducedMotion ? "instant" : "smooth" });
  if (focus) {
    const control = target.matches(focusable) ? target : target.querySelector<HTMLElement>(focusable);
    control?.focus({ preventScroll: true });
  }
}

export function GuidedTour({
  open,
  children,
  onClose,
  onOpenArchitecture,
}: {
  open: boolean;
  children: ReactNode;
  onClose: () => void;
  onOpenArchitecture: () => void;
}) {
  const [stepIndex, setStepIndex] = useState(0);
  const [minimized, setMinimized] = useState(false);
  const [page, setPage] = useState<PageState>(emptyPageState);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const pathname = usePathname();
  const router = useRouter();
  const step = TOUR_STEPS[stepIndex]!;
  const onStepPage = !step.route || pathname === step.route;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement;
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected && opener !== document.body) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [open]);

  useEffect(() => {
    if (open && !minimized) titleRef.current?.focus({ preventScroll: true });
  }, [open, stepIndex, minimized]);

  useEffect(() => {
    if (!open || !onStepPage) return;
    let frame = 0;
    let currentTarget: HTMLElement | undefined;
    let lastScrolledTarget: HTMLElement | undefined;

    function syncPage() {
      const target = findTarget(step.target);
      const presetSelected = Boolean(document.querySelector('[data-tour="demo-presets"] [aria-pressed="true"]'));
      const run = document.querySelector<HTMLElement>("[data-tour-run-state]")?.dataset.tourRunState as RunState | undefined;
      setPage((previous) => {
        const next = { targetVisible: Boolean(target), presetSelected, run: run ?? "idle" };
        return previous.targetVisible === next.targetVisible && previous.presetSelected === next.presetSelected && previous.run === next.run
          ? previous
          : next;
      });
      if (target !== currentTarget) {
        currentTarget?.removeAttribute("data-tour-current");
        currentTarget = target;
      }
      if (minimized) return;
      target?.setAttribute("data-tour-current", "");
      if (target && target !== lastScrolledTarget) {
        lastScrolledTarget = target;
        showTarget(target, false);
      }
    }

    function scheduleSync() {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(syncPage);
    }

    const observer = new MutationObserver(scheduleSync);
    observer.observe(document.querySelector("main") ?? document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["aria-pressed", "data-tour-run-state"],
    });
    window.addEventListener("resize", scheduleSync);
    scheduleSync();
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", scheduleSync);
      currentTarget?.removeAttribute("data-tour-current");
    };
  }, [open, onStepPage, pathname, step.target, minimized]);

  function goTo(nextIndex: number) {
    const next = TOUR_STEPS[nextIndex];
    if (!next) return;
    setStepIndex(nextIndex);
    if (next.route && pathname !== next.route) router.push(next.route, { scroll: false });
  }

  function finish() {
    try {
      window.localStorage.setItem(TOUR_STORAGE_KEY, "1");
    } catch {
      // The tour can still close if storage is unavailable.
    }
    onClose();
    setStepIndex(0);
    setMinimized(false);
    setPage(emptyPageState);
  }

  const missingCase = Boolean(step.view) && page.run !== "ready";
  const waitingForPreset = step.waitFor === "preset" && !page.presetSelected;
  const waitingForRank = step.waitFor === "rank" && page.run !== "ready";
  const status = !onStepPage
    ? "Open this step’s page to continue."
    : missingCase
      ? "Run a demo case to view these results."
      : waitingForPreset
        ? "Choose a demo case on the page."
        : waitingForRank
          ? page.run === "running"
            ? "Ranking receiving hospitals…"
            : page.run === "failed"
              ? "Ranking failed. Check the message on the intake form and try again."
              : "Run the recommendation on the page to continue."
          : null;
  const mobileOffset = pathname === "/intake"
    ? "bottom-[calc(6rem+env(safe-area-inset-bottom))]"
    : "bottom-[calc(4rem+env(safe-area-inset-bottom))]";
  const desktopSide = step.waitFor === "rank"
    ? "md:left-5 md:right-auto md:ml-0"
    : "md:left-auto md:right-5";

  return (
    <resultViewContext.Provider value={open && onStepPage ? step.view : undefined}>
      {children}
      {open && <aside
        aria-label="BurnRoute guided tour"
        onKeyDown={(event) => {
          if (event.key === "Escape") finish();
        }}
        className={`fixed inset-x-3 ${mobileOffset} ${desktopSide} z-40 ml-auto w-auto max-w-sm overflow-hidden rounded-card border border-ink-200 bg-white shadow-2xl dark:border-[#354253] dark:bg-[#131820] md:bottom-5 md:w-[368px]`}
      >
        <div
          role="progressbar"
          aria-label="Guided tour progress"
          aria-valuemin={0}
          aria-valuemax={TOUR_STEPS.length}
          aria-valuenow={stepIndex + 1}
          className="h-1 bg-ink-100 dark:bg-[#26303d]"
        >
          <div className="h-full bg-emergency-600 motion-safe:transition-[width]" style={{ width: `${((stepIndex + 1) / TOUR_STEPS.length) * 100}%` }} />
        </div>
        <div className="flex items-center gap-2 px-3 py-2.5">
          <CompassIcon aria-hidden className="h-4 w-4 shrink-0 text-emergency-600" />
          <p className="min-w-0 flex-1 truncate text-xs font-semibold text-ink-700 dark:text-[#cbd5e1]">
            Tour · {stepIndex + 1}/{TOUR_STEPS.length} · {step.section}
          </p>
          <button
            type="button"
            aria-expanded={!minimized}
            aria-controls="burnroute-tour-step"
            onClick={() => setMinimized((current) => !current)}
            className="min-h-9 px-2 text-xs font-semibold text-nav-800 hover:underline dark:text-[#b7d2f0]"
          >
            {minimized ? "Show guide" : "Minimize"}
          </button>
          <button
            type="button"
            aria-label="Close guided tour"
            onClick={finish}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-600 hover:bg-canvas-100 dark:text-[#cbd5e1] dark:hover:bg-[#26303d]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>
        <div id="burnroute-tour-step" hidden={minimized}>
          <div key={stepIndex} className="max-h-[32dvh] overflow-y-auto px-4 pb-3 md:max-h-[45dvh]">
            <h2 ref={titleRef} tabIndex={-1} className="font-display text-lg font-bold leading-tight text-ink-900 outline-none dark:text-[#eef2f6]">{step.title}</h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-700 dark:text-[#cbd5e1]">{step.description}</p>
            {step.details?.map((detail) => (
              <p key={detail} className="mt-2 text-xs leading-relaxed text-ink-600 dark:text-[#9eadbf]">{detail}</p>
            ))}
            {status && (
              <p role="status" className="mt-2 rounded-lg bg-nav-50 px-2.5 py-1.5 text-xs font-semibold text-nav-800 dark:bg-[#1c2939] dark:text-[#c2d9f5]">{status}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-ink-100 px-3 py-2 dark:border-[#26303d]">
            {stepIndex === 0 ? (
              <button type="button" onClick={() => { finish(); router.push("/intake"); }} className="min-h-10 px-1 text-xs font-semibold text-ink-600 hover:underline dark:text-[#cbd5e1]">Skip to triage</button>
            ) : (
              <button type="button" onClick={() => goTo(stepIndex - 1)} className="min-h-10 px-1 text-xs font-semibold text-ink-600 hover:underline dark:text-[#cbd5e1]">Back</button>
            )}
            {onStepPage && page.targetVisible && stepIndex > 0 && (
              <button
                type="button"
                onClick={() => {
                  const target = findTarget(step.target);
                  if (target) showTarget(target, true);
                }}
                className="min-h-10 px-1 text-xs font-semibold text-nav-800 hover:underline dark:text-[#b7d2f0]"
              >
                Show on page
              </button>
            )}
            {isLast && onStepPage && (
              <button type="button" onClick={onOpenArchitecture} className="min-h-10 px-1 text-xs font-semibold text-nav-800 hover:underline dark:text-[#b7d2f0]">Architecture</button>
            )}
            <button
              type="button"
              onClick={() => {
                if (!onStepPage && step.route) router.push(step.route, { scroll: false });
                else if (missingCase) goTo(1);
                else if (isLast) finish();
                else goTo(stepIndex + 1);
              }}
              disabled={onStepPage && (waitingForPreset || waitingForRank)}
              className="ml-auto inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-emergency-700 px-3 text-xs font-semibold text-white hover:bg-emergency-800 disabled:cursor-not-allowed disabled:bg-ink-200 disabled:text-ink-600 dark:disabled:bg-[#26303d] dark:disabled:text-[#a9b8cb]"
            >
              {!onStepPage ? "Open page" : missingCase ? "Choose a demo case" : isLast ? "Finish" : stepIndex === 0 ? "Start tour" : "Next"}
              <ArrowRightIcon aria-hidden className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>}
    </resultViewContext.Provider>
  );
}
