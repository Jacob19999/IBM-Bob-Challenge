import Link from "next/link";
import type { ReactNode } from "react";
import { BrandLogo } from "./BrandLogo";
import { AppHeaderNav } from "../AppHeaderNav";

// Consistent top bar used on every page when Clerk is disabled (demo
// mode). When Clerk is enabled the equivalent is rendered inside
// app/clerk-shell.tsx. Either way the visual language is identical:
//   [BrandLogo] [nav links] … [Architecture] [Tour] [status pill] [rightSlot]

export function TopBar({
  rightSlot,
  status = "ready",
}: {
  rightSlot?: ReactNode;
  status?: "ready" | "degraded" | "offline";
}) {
  const toneMap = {
    ready: {
      label: "System ready",
      bg: "bg-go-50 dark:bg-go-800/30",
      dot: "bg-go-500",
      text: "text-go-700 dark:text-go-100",
      border: "border-go-100 dark:border-go-700/60",
    },
    degraded: {
      label: "Degraded",
      bg: "bg-warn-50 dark:bg-warn-800/30",
      dot: "bg-warn-500",
      text: "text-warn-700 dark:text-warn-100",
      border: "border-warn-100 dark:border-warn-700/60",
    },
    offline: {
      label: "Offline",
      bg: "bg-stop-50 dark:bg-stop-800/30",
      dot: "bg-stop-500",
      text: "text-stop-700 dark:text-stop-100",
      border: "border-stop-100 dark:border-stop-700/60",
    },
  } as const;
  const tone = toneMap[status];
  return (
    <header className="sticky top-0 z-30 border-b border-ink-100/80 bg-white/90 backdrop-blur-md dark:border-[#26303d] dark:bg-[#0d1117]/90">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3.5 py-2.5 sm:gap-3 sm:px-6 md:px-8 md:py-3">
        <Link href="/" className="flex shrink-0 items-center transition hover:opacity-85">
          <BrandLogo />
        </Link>
        <div className="flex items-center gap-1.5 sm:gap-2 md:gap-2.5">
          <AppHeaderNav />
          <span
            className={`hidden items-center gap-1.5 rounded-full border ${tone.bg} ${tone.border} px-2.5 py-1 text-[11px] font-semibold ${tone.text} xl:inline-flex`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
            {tone.label}
          </span>
          {rightSlot}
        </div>
      </div>
    </header>
  );
}
