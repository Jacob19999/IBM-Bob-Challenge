import Link from "next/link";
import { IntakeForm } from "./IntakeForm";
import { TopBar } from "../components/ui";

// Intake shell — single-column clinical command view. The TopBar renders
// only when Clerk is disabled (demo mode); the Clerk shell provides its
// own header, so we skip rendering another top bar to avoid doubling up.

const CLERK_ENABLED = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

export default async function IntakePage() {
  const session = CLERK_ENABLED ? await (await import("@clerk/nextjs/server")).auth() : null;
  const cacheScope = session ? (session.userId ? `account:${session.userId}` : "guest") : undefined;
  // overflow-x-clip: a stray wide popover must never widen the page on phones
  // (clip, unlike hidden, creates no scroll container, so sticky headers still work).
  return (
    <main className="min-h-screen overflow-x-clip bg-canvas">
      {!CLERK_ENABLED && <TopBar />}
      <div className="mx-auto max-w-6xl px-3 py-4 sm:px-5 sm:py-6 lg:px-8 lg:py-8">
        {/* Compact mobile quick-nav strip (since MobileBottomNav hides on /intake to protect sticky Run Triage CTA) */}
        <div className="mb-2 md:hidden">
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
        </div>

        <div data-tour="intake-header" className="mb-4 rounded-card border border-ink-200 bg-white px-4 py-4 shadow-card sm:mb-5 sm:px-6 sm:py-5">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-eyebrow text-nav-800">
              BurnRoute Case Intake
            </div>
            <h1 className="mt-1.5 font-display text-[24px] font-semibold leading-tight tracking-tight text-ink-900 sm:mt-2 sm:text-[30px] md:text-[34px]">
              New burn transfer case
            </h1>
            <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-500 sm:mt-2 sm:text-[14px]">
              Enter location, age, burn size, and mechanism for routing and cited
              stabilization guidance. No patient identifiers required.
            </p>
            {cacheScope === "guest" && (
              <p className="mt-1.5 text-xs text-ink-600 dark:text-[#cbd5e1]">
                Explore as a guest, or sign in to keep your own draft on this browser.
              </p>
            )}
          </div>
        </div>
        <IntakeForm key={cacheScope} cacheScope={cacheScope} />
      </div>
    </main>
  );
}
