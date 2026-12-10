import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BurnRoute Admin",
  description: "Case review + regional burn-care audit dashboard",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
