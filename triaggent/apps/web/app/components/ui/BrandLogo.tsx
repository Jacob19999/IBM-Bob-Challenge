import type { ReactNode } from "react";

// Reusable BurnRoute brand emblem + wordmark. Keeps SVG vector rendering
// crisp at every DPI on mobile ambulance tablets and desktop monitors
// without relying on external image requests or custom SVG font loading.

export function BrandLogo({
  compact = false,
  subtitle = true,
}: {
  compact?: boolean;
  subtitle?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span
        aria-hidden
        className={`relative flex shrink-0 items-center justify-center rounded-xl bg-ink-900 shadow-sm dark:bg-[#1a2230] dark:ring-1 dark:ring-[#2e3b4e] ${
          compact ? "h-8 w-8" : "h-9 w-9"
        }`}
      >
        <svg
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={compact ? "h-6 w-6" : "h-7 w-7"}
        >
          <path
            d="M18 5C18 5 25.5 11.4 25.5 18.2C25.5 22.34 22.14 25.7 18 25.7C13.86 25.7 10.5 22.34 10.5 18.2C10.5 15.1 12.1 12.4 14.2 10.5C14.1 12.5 15.1 13.9 16.6 14.4C16.1 11.2 16.9 7.8 18 5Z"
            fill="#EA580C"
          />
          <path
            d="M5.5 28.5H12.2L15 23.5L18.2 31L21.5 25L23.8 28.5H30.5"
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="flex flex-col leading-none">
        <span
          className={`font-display font-bold tracking-tight text-ink-900 dark:text-[#f1f5f9] ${
            compact ? "text-[16px]" : "text-[17px] sm:text-[18px]"
          }`}
        >
          Burn<span className="text-emergency-600 dark:text-emergency-500">Route</span>
        </span>
        {subtitle && (
          <span className="hidden text-[9px] font-semibold uppercase tracking-[0.14em] text-ink-400 dark:text-[#94a3b8] sm:block">
            Clinical Command
          </span>
        )}
      </span>
    </span>
  );
}

export function BrandWordmarkBadge({ children }: { children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <BrandLogo compact subtitle={false} />
      {children}
    </span>
  );
}
