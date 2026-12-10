import type { ReactNode } from "react";

// Large tabular-numeric display used for transport times, confidence %,
// bed counts. Pairs a big number with a short label + optional unit.
// Per design spec primary numbers are 24–32px.

export function Stat({
  value,
  unit,
  label,
  tone = "neutral",
  className = "",
}: {
  value: ReactNode;
  unit?: ReactNode;
  label?: ReactNode;
  tone?: "neutral" | "go" | "warn" | "stop" | "info" | "emergency";
  className?: string;
}) {
  const toneClass =
    tone === "go"
      ? "text-go-700 dark:text-go-500"
      : tone === "warn"
        ? "text-warn-700 dark:text-warn-500"
        : tone === "stop"
          ? "text-stop-700 dark:text-stop-500"
          : tone === "info"
            ? "text-nav-700 dark:text-nav-500"
            : tone === "emergency"
              ? "text-emergency-700 dark:text-emergency-500"
              : "text-ink-900 dark:text-[#f1f5f9]";
  return (
    <div className={`flex flex-col ${className}`}>
      {label && (
        <span className="text-[11px] font-semibold uppercase tracking-eyebrow text-ink-400 dark:text-[#94a3b8]">{label}</span>
      )}
      <span className={`font-display text-[26px] font-semibold leading-tight tracking-tight tabular-nums ${toneClass}`}>
        {value}
        {unit && <span className="ml-1 text-[14px] font-medium text-ink-400 dark:text-[#94a3b8]">{unit}</span>}
      </span>
    </div>
  );
}
