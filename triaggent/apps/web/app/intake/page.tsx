import Link from "next/link";
import { IntakeForm } from "./IntakeForm";
import { TopBar } from "../components/ui";

// Intake shell — single-column clinical command view. The TopBar renders
// only when Clerk is disabled (demo mode); the Clerk shell provides its
// own header, so we skip rendering another top bar to avoid doubling up.

const CLERK_ENABLED = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

export default function IntakePage() {
  // overflow-x-clip: a stray wide popover must never widen the page on phones
  // (clip, unlike hidden, creates no scroll container, so sticky headers still work).
  return (
    <main className="min-h-screen overflow-x-clip bg-canvas">
      {!CLERK_ENABLED && <TopBar />}
      <div className="mx-auto max-w-5xl px-3.5 py-4 sm:px-4 sm:py-6 md:px-8 md:py-10">
        {/* Compact mobile quick-nav strip (since MobileBottomNav hides on /intake to protect sticky Run Triage CTA) */}
        <div className="mb-3 flex items-center justify-between gap-2 md:hidden">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-500">
            <Link href="/" className="rounded-full border border-ink-200 bg-white px-2.5 py-1 hover:text-ink-900">
              ← Home
            </Link>
            <Link href="/methodology" className="rounded-full border border-ink-200 bg-white px-2.5 py-1 hover:text-ink-900">
              Docs
            </Link>
            <Link href="/admin" className="rounded-full border border-ink-200 bg-white px-2.5 py-1 hover:text-ink-900">
              Ops
            </Link>
            <Link href="/knowledge" className="rounded-full border border-ink-200 bg-white px-2.5 py-1 hover:text-ink-900">
              Knowledge
            </Link>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-eyebrow text-go-700">
            Zero-PHI Intake
          </span>
        </div>

        <div data-tour="intake-header" className="mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-6">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-eyebrow text-emergency-700">
              BurnRoute Case Intake
            </div>
            <h1 className="mt-1.5 font-display text-[24px] font-semibold leading-tight tracking-tight text-ink-900 sm:mt-2 sm:text-[30px] md:text-[34px]">
              New burn transfer case
            </h1>
            <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-500 sm:mt-2 sm:text-[14px]">
              No patient identifiers required. Use age, location, TBSA, and
              mechanism only. BurnRoute ranks regional centers and cites
              stabilization guidance the moment you submit.
            </p>
          </div>
        </div>
        <IntakeForm />
      </div>
    </main>
  );
}
