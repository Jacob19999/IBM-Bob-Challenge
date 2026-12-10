import { TopBar } from "../components/ui";
import { KnowledgeExplorerClient } from "./KnowledgeExplorerClient";

// Knowledge Explorer — integrated workspace inside BurnRoute's TopBar shell
// combining the interactive GV100 protocol graph, grounded Clinical Agent
// Chat, and 103-document Corpus Desk in both light and dark modes.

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
    <main
      className={`flex flex-col overflow-hidden bg-canvas ${
        CLERK_ENABLED ? "h-[calc(100dvh-58px)]" : "h-[100dvh]"
      }`}
    >
      {!CLERK_ENABLED && <TopBar />}
      <div className="min-h-0 flex-1">
        <KnowledgeExplorerClient initialQuery={q} initialMode={mode} />
      </div>
    </main>
  );
}
