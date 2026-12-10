import Link from "next/link";
import { TopBar } from "../components/ui";
import { CallSimulatorStudio } from "./CallSimulatorStudio";

const CLERK_ENABLED = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

export default function CallsPage() {
  return (
    <main className="min-h-screen bg-canvas pb-20 md:pb-10">
      {!CLERK_ENABLED && <TopBar />}
      <div className="mx-auto max-w-6xl px-3.5 py-5 sm:px-4 sm:py-6 md:px-8 md:py-10">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-eyebrow text-emergency-700">
              Judge Interactive Voice &amp; Capacity Studio
            </div>
            <h1 className="mt-1.5 font-display text-[24px] font-semibold leading-tight tracking-tight text-ink-900 sm:text-[30px] md:text-[34px]">
              Hospital Calling &amp; Bed Capacity Simulator
            </h1>
            <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-500 sm:text-[14px]">
              Enter your phone number to receive a live call or use the built-in website simulator
              to hear the receiving burn center answer with realistic, randomized bed capacity
              updates and pre-notification guardrails.
            </p>
          </div>
          <Link
            href="/intake"
            className="rounded-full border border-ink-200 bg-white px-3.5 py-1.5 text-[12px] font-semibold text-ink-700 hover:border-ink-300 hover:text-ink-900"
          >
            ← Emergency Triage
          </Link>
        </div>

        <CallSimulatorStudio />
      </div>
    </main>
  );
}
