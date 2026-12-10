import { KnowledgeExplorerClient } from "./KnowledgeExplorerClient";

// Knowledge Explorer — full-bleed dark workspace combining the interactive
// GV100 protocol graph, grounded Clinical Agent Chat, and 103-document Corpus Desk.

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
    <main className="min-h-screen bg-[#0d0f12]">
      <KnowledgeExplorerClient initialQuery={q} initialMode={mode} hasExternalHeader={CLERK_ENABLED} />
    </main>
  );
}
