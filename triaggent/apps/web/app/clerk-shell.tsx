import Link from "next/link";
import { ClerkProvider, SignInButton, UserButton } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { BrandLogo } from "./components/ui/BrandLogo";
import { AppHeaderNav } from "./components/AppHeaderNav";
import { Analytics } from "@vercel/analytics/next";
import { AppExperienceProvider } from "./components/AppExperienceProvider";

// Server component wrapper that only renders when Clerk env vars are configured.
// Imported lazily from app/layout.tsx so the Clerk module never loads in demo mode.
// Cases log under the authenticated physician account when enabled.

const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem("burnroute_theme");var d=s==="dark"||(s!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);if(d){document.documentElement.classList.add("dark");document.documentElement.dataset.theme="dark";}else{document.documentElement.dataset.theme="light";}}catch(e){}})();`;

export async function ClerkShell({
  children,
  htmlClassName,
  bodyClassName,
}: {
  children: React.ReactNode;
  htmlClassName?: string;
  bodyClassName?: string;
}) {
  const { userId } = await auth();
  return (
    <ClerkProvider>
      <html lang="en" suppressHydrationWarning className={htmlClassName}>
        <head>
          <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        </head>
        <body className={bodyClassName}>
          <AppExperienceProvider>
            <header className="sticky top-0 z-30 border-b border-ink-100/80 bg-white/90 backdrop-blur-md dark:border-[#26303d] dark:bg-[#0d1117]/90">
              <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3.5 py-2.5 sm:gap-3 sm:px-6 md:px-8 md:py-3">
                <Link href="/" className="flex shrink-0 items-center transition hover:opacity-85">
                  <BrandLogo />
                </Link>
                <div className="flex items-center gap-1.5 sm:gap-2 md:gap-2.5">
                  <AppHeaderNav />
                  <span className="hidden items-center gap-1.5 rounded-full border border-go-100 bg-go-50 px-2.5 py-1 text-[11px] font-semibold text-go-700 dark:border-go-700/60 dark:bg-go-800/30 dark:text-go-100 xl:inline-flex">
                    <span className="h-1.5 w-1.5 rounded-full bg-go-500" />
                    System ready
                  </span>
                  {userId ? (
                    <>
                      <UserButton />
                    </>
                  ) : (
                    <SignInButton mode="modal">
                      <button className="whitespace-nowrap rounded-full bg-ink-900 px-3 py-1.5 text-[11px] font-semibold text-white shadow-sm transition hover:bg-ink-700 dark:bg-[#eef2f6] dark:text-[#0b0f14] dark:hover:bg-white sm:px-3.5 sm:text-xs">
                        Sign in <span className="hidden xl:inline">(optional)</span>
                      </button>
                    </SignInButton>
                  )}
                </div>
              </div>
            </header>
            {children}
          </AppExperienceProvider>
          <Analytics />
        </body>
      </html>
    </ClerkProvider>
  );
}
