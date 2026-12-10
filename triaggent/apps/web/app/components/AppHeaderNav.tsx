"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { useAppExperience } from "./AppExperienceProvider";
import { ActivityIcon, BookOpenIcon, CloseIcon, CompassIcon, FlameIcon, HomeIcon, LayersIcon, MoonIcon, PhoneIcon, SunIcon } from "./ui/Icon";

const NAV_LINKS = [
  { href: "/", label: "Home", Icon: HomeIcon },
  { href: "/intake", label: "Emergency Triage", Icon: FlameIcon },
  { href: "/calls", label: "Call Simulator", Icon: PhoneIcon },
  { href: "/knowledge", label: "Knowledge Explorer", Icon: CompassIcon },
  { href: "/methodology", label: "Documentation", Icon: BookOpenIcon },
  { href: "/admin", label: "Regional Ops", Icon: ActivityIcon },
] as const;

export function AppHeaderNav({
  showDesktopLinks = true,
}: {
  showDesktopLinks?: boolean;
}) {
  const pathname = usePathname();
  const { openArchitecture, openTour, theme, toggleTheme } = useAppExperience();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const activeHref = NAV_LINKS.find(({ href }) => pathname === href || (href !== "/" && pathname.startsWith(`${href}/`)))?.href;

  useEffect(() => {
    if (!menuOpen) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) setMenuOpen(false);
    }
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
      triggerRef.current?.focus();
    }
    window.addEventListener("pointerdown", closeOutside);
    window.addEventListener("keydown", dismiss);
    return () => {
      window.removeEventListener("pointerdown", closeOutside);
      window.removeEventListener("keydown", dismiss);
    };
  }, [menuOpen]);

  return (
    <div className="flex items-center gap-1.5 sm:gap-2">
      {showDesktopLinks && (
        <nav
          aria-label="Primary navigation"
          className="mr-1 hidden items-center gap-1 rounded-full border border-ink-100 bg-canvas-50 p-1 dark:border-[#26303d] dark:bg-[#131820] lg:flex"
        >
          {NAV_LINKS.map((item) => {
            const active = item.href === activeHref;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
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
        className="hidden min-h-[36px] items-center justify-center rounded-full border border-ink-100 bg-canvas-50 px-2.5 py-1 text-[11px] font-semibold text-ink-600 transition hover:border-ink-200 hover:bg-white hover:text-ink-900 dark:border-[#26303d] dark:bg-[#131820] dark:text-[#cbd5e1] dark:hover:border-[#3b4758] dark:hover:bg-[#1c232e] dark:hover:text-[#eef2f6] lg:inline-flex"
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
        className="hidden min-h-[36px] items-center gap-1.5 rounded-full border border-ink-200 bg-white px-3 py-1 text-xs font-semibold text-ink-700 shadow-sm transition hover:border-emergency-300 hover:bg-emergency-50/40 hover:text-ink-900 dark:border-[#26303d] dark:bg-[#131820] dark:text-[#cbd5e1] dark:hover:border-emergency-500/60 dark:hover:bg-[#1c232e] dark:hover:text-[#eef2f6] lg:inline-flex"
      >
        <LayersIcon className="h-3.5 w-3.5 text-emergency-600" />
        <span>Architecture</span>
      </button>

      <button
        type="button"
        onClick={openTour}
        title="Start Guided App Tour"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-ink-100 bg-canvas-50 px-2.5 py-1 text-xs font-semibold text-ink-600 transition hover:border-ink-200 hover:bg-white hover:text-ink-900 dark:border-[#26303d] dark:bg-[#131820] dark:text-[#cbd5e1] dark:hover:border-[#3b4758] dark:hover:bg-[#1c232e] dark:hover:text-[#eef2f6] sm:px-3 lg:min-h-[36px]"
      >
        <CompassIcon className="h-3.5 w-3.5 text-nav-700 dark:text-nav-500" />
        <span>Tour</span>
      </button>
      <div ref={menuRef} className="lg:hidden">
        <button
          ref={triggerRef}
          type="button"
          aria-expanded={menuOpen}
          aria-controls={menuId}
          onClick={() => setMenuOpen((open) => !open)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-nav-200 bg-nav-50 px-3 text-xs font-bold text-nav-900 dark:border-[#3b5a7a] dark:bg-[#1b2d42] dark:text-[#dfedff]"
        >
          {menuOpen ? <CloseIcon aria-hidden className="h-4 w-4" /> : (
            <svg aria-hidden className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          )}
          Menu
        </button>
        <nav
          id={menuId}
          aria-label="Mobile app navigation"
          hidden={!menuOpen}
          className="absolute inset-x-3 top-full z-40 ml-auto mt-2 max-h-[calc(100dvh-5.5rem)] max-w-xs overflow-y-auto rounded-2xl border border-ink-200 bg-white p-2 shadow-2xl dark:border-[#354253] dark:bg-[#131820]"
        >
          {NAV_LINKS.map(({ href, label, Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={href === activeHref ? "page" : undefined}
              onClick={() => setMenuOpen(false)}
              className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold ${
                href === activeHref
                  ? "bg-nav-50 text-nav-900 dark:bg-[#22364e] dark:text-[#ecf5ff]"
                  : "text-ink-700 hover:bg-canvas-100 dark:text-[#cbd5e1] dark:hover:bg-[#202936]"
              }`}
            >
              <Icon aria-hidden className="h-4 w-4 shrink-0" />
              <span>{label}</span>
              {href === activeHref && <span aria-hidden className="ml-auto h-2 w-2 rounded-full bg-nav-600 dark:bg-[#8bbded]" />}
            </Link>
          ))}
          <div className="mt-1 grid grid-cols-2 border-t border-ink-100 pt-1 dark:border-[#26303d]">
            <button
              type="button"
              onClick={() => { setMenuOpen(false); openArchitecture("system"); }}
              className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-xs font-semibold text-ink-700 hover:bg-canvas-100 dark:text-[#cbd5e1] dark:hover:bg-[#202936]"
            >
              <LayersIcon aria-hidden className="h-4 w-4 shrink-0 text-emergency-600" /> Architecture
            </button>
            <button
              type="button"
              onClick={() => { toggleTheme(); setMenuOpen(false); triggerRef.current?.focus(); }}
              className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-xs font-semibold text-ink-700 hover:bg-canvas-100 dark:text-[#cbd5e1] dark:hover:bg-[#202936]"
            >
              {theme === "dark" ? <SunIcon aria-hidden className="h-4 w-4 shrink-0 text-warn-500" /> : <MoonIcon aria-hidden className="h-4 w-4 shrink-0" />}
              {theme === "dark" ? "Light mode" : "Dark mode"}
            </button>
          </div>
        </nav>
      </div>
    </div>
  );
}
