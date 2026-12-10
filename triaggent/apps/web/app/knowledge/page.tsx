import Link from "next/link";
import { TopBar } from "../components/ui";
import { KnowledgeExplorerClient } from "./KnowledgeExplorerClient";

// Knowledge Explorer — the full GV100 protocol graph, a grounded query
// workbench and the 103-document corpus browser. Like /intake, the TopBar
// renders only when Clerk is disabled (the Clerk shell has its own header).

const CLERK_ENABLED = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

export const metadata = {
  title: "Knowledge Explorer · BurnRoute",
};

export default function KnowledgePage({
  searchParams,
}: {
  searchParams?: { q?: string | string[]; mode?: string | string[] };
}) {
  const q = typeof searchParams?.q === "string" ? searchParams.q.slice(0, 200) : undefined;
  const modeParam = typeof searchParams?.mode === "string" ? searchParams.mode : undefined;
  const mode = modeParam === "query" || modeParam === "documents" || modeParam === "graph" ? modeParam : undefined;
  return (
    <main className="min-h-screen bg-canvas">
      {!CLERK_ENABLED && <TopBar />}
      <div className="mx-auto max-w-7xl px-3.5 py-4 sm:px-4 sm:py-6 md:px-8 md:py-8">
        <div className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold text-ink-500 md:hidden">
          <Link href="/" className="rounded-full border border-ink-200 bg-white px-2.5 py-1 hover:text-ink-900">
            ← Home
          </Link>
          <Link href="/intake" className="rounded-full border border-ink-200 bg-white px-2.5 py-1 hover:text-ink-900">
            Triage
          </Link>
        </div>
        <KnowledgeExplorerClient initialQuery={q} initialMode={mode} />
      </div>
    </main>
  );
}
