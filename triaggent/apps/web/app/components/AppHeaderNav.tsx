"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAppExperience } from "./AppExperienceProvider";
import { CompassIcon, LayersIcon, MoonIcon, SunIcon } from "./ui";

const DESKTOP_LINKS = [
  { href: "/" as const, label: "Home" },
  { href: "/intake" as const, label: "Emergency Triage" },
  { href: "/calls" as const, label: "Call Simulator" },
  { href: "/knowledge" as const, label: "Knowledge Explorer" },
  { href: "/methodology" as const, label: "Documentation" },
  { href: "/admin" as const, label: "Regional Ops" },
];

export function AppHeaderNav({
  showDesktopLinks = true,
}: {
  showDesktopLinks?: boolean;
}) {
  const pathname = usePathname();
  const { openArchitecture, openTour, theme, toggleTheme } = useAppExperience();

  return (
    <div className="flex items-center gap-1.5 sm:gap-2">
      {showDesktopLinks && (
        <nav
          aria-label="Primary navigation"
          className="mr-1 hidden items-center gap-1 rounded-full border border-ink-100 bg-canvas-50 p-1 dark:border-[#26303d] dark:bg-[#131820] lg:flex"
        >
          {DESKTOP_LINKS.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-full px-3 py-1 text-[12px] font-semibold transition ${active
                    ? "bg-white text-ink-900 shadow-sm dark:bg-[#1f2937] dark:text-[#eef2f6]"
                    : "text-ink-500 hover:text-ink-900 dark:text-[#94a3b8] dark:hover:text-[#eef2f6]"
                  }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      )}

      <button
        type="button"
        onClick={toggleTheme}
        aria-label="Toggle light or dark theme"
        title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        className="inline-flex min-h-[36px] items-center justify-center rounded-full border border-ink-100 bg-canvas-50 px-2.5 py-1 text-[11px] font-semibold text-ink-600 transition hover:border-ink-200 hover:bg-white hover:text-ink-900 dark:border-[#26303d] dark:bg-[#131820] dark:text-[#cbd5e1] dark:hover:border-[#3b4758] dark:hover:bg-[#1c232e] dark:hover:text-[#eef2f6]"
      >
        {theme === "dark" ? (
          <SunIcon className="h-3.5 w-3.5 text-warn-500" />
        ) : (
          <MoonIcon className="h-3.5 w-3.5 text-ink-600" />
        )}
      </button>

      <button
        type="button"
        data-tour="arch-button"
        onClick={() => openArchitecture("system")}
        title="Inspect BurnRoute Technical Architecture"
        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-ink-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-ink-700 shadow-sm transition hover:border-emergency-300 hover:bg-emergency-50/40 hover:text-ink-900 dark:border-[#26303d] dark:bg-[#131820] dark:text-[#cbd5e1] dark:hover:border-emergency-500/60 dark:hover:bg-[#1c232e] dark:hover:text-[#eef2f6] sm:px-3 sm:text-[12px]"
      >
        <LayersIcon className="h-3.5 w-3.5 text-emergency-600" />
        <span className="sm:hidden">Arch</span>
        <span className="hidden sm:inline">Architecture</span>
      </button>

      <button
        type="button"
        onClick={openTour}
        title="Start Guided App Tour"
        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-ink-100 bg-canvas-50 px-2.5 py-1 text-[11px] font-semibold text-ink-600 transition hover:border-ink-200 hover:bg-white hover:text-ink-900 dark:border-[#26303d] dark:bg-[#131820] dark:text-[#cbd5e1] dark:hover:border-[#3b4758] dark:hover:bg-[#1c232e] dark:hover:text-[#eef2f6] sm:px-3 sm:text-[12px]"
      >
        <CompassIcon className="h-3.5 w-3.5 text-nav-700 dark:text-nav-500" />
        <span>Tour</span>
      </button>
    </div>
  );
}
