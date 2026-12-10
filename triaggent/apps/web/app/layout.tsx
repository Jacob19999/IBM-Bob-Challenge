import type { Metadata, Viewport } from "next";
import { Inter, IBM_Plex_Sans } from "next/font/google";
import { AppExperienceProvider } from "./components/AppExperienceProvider";
import "./globals.css";

// Typography — Inter for UI body, IBM Plex Sans for display/numerics.
// Per design spec: large, readable, clinical. Tabular numerics are
// force-enabled globally in globals.css so ETAs / bed counts / % values
// align vertically across stacked cards.
const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
  weight: ["400", "500", "600", "700"],
});
const plex = IBM_Plex_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-plex",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "BurnRoute — Clinical Command Interface",
  description:
    "Burn-care transfer routing and fail-closed clinical stabilization copilot. Ranks regional burn centers by ABA criteria, live capacity, and transport time.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0B1B2D",
};

// Clerk shell lives in a sibling module (./clerk-shell.tsx) that is imported
// dynamically — this keeps @clerk/nextjs out of the bundle entirely when
// NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY is absent (demo mode).
const CLERK_ENABLED = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const bodyClass = `${inter.variable} ${plex.variable} bg-canvas text-ink-900 antialiased`;
  if (!CLERK_ENABLED) {
    return (
      <html lang="en" className={`${inter.variable} ${plex.variable}`}>
        <body className={bodyClass}>
          <AppExperienceProvider>{children}</AppExperienceProvider>
        </body>
      </html>
    );
  }
  const { ClerkShell } = await import("./clerk-shell");
  return (
    <ClerkShell htmlClassName={`${inter.variable} ${plex.variable}`} bodyClassName={bodyClass}>
      <AppExperienceProvider>{children}</AppExperienceProvider>
    </ClerkShell>
  );
}
