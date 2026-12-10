"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ActivityIcon, BookOpenIcon, FlameIcon, HomeIcon, PhoneIcon } from "./ui";

const NAV_ITEMS = [
  { href: "/" as const, label: "Home", Icon: HomeIcon },
  { href: "/intake" as const, label: "Triage", Icon: FlameIcon },
  { href: "/calls" as const, label: "Calls", Icon: PhoneIcon },
  { href: "/methodology" as const, label: "Docs", Icon: BookOpenIcon },
  { href: "/admin" as const, label: "Ops", Icon: ActivityIcon },
];

export function MobileBottomNav() {
  const pathname = usePathname();

  // Hide on /intake and /knowledge so it never collides with sticky CTAs or
  // the Knowledge Explorer mobile bottom sheet, and hide on Clerk auth routes.
  if (
    pathname === "/intake" ||
    pathname.startsWith("/knowledge") ||
    pathname.startsWith("/sign-in") ||
    pathname.startsWith("/sign-up")
  ) {
    return null;
  }

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-ink-100 bg-white/95 backdrop-blur-md dark:border-[#26303d] dark:bg-[#0d1117]/95 md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="mx-auto grid max-w-md grid-cols-5">
        {NAV_ITEMS.map(({ href, label, Icon }) => {
          const active =
            href === "/"
              ? pathname === "/"
              : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 px-2 py-1.5 text-[11px] font-semibold transition ${
                active
                  ? "text-emergency-600 dark:text-emergency-500"
                  : "text-ink-500 hover:text-ink-900 dark:text-[#94a3b8] dark:hover:text-[#f1f5f9]"
              }`}
            >
              <span
                className={`flex h-7 w-11 items-center justify-center rounded-full transition ${
                  active ? "bg-emergency-50 text-emergency-600 dark:bg-emergency-800/30 dark:text-emergency-500" : ""
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>
              <span>{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
