import { NextResponse } from "next/server";
import { findClinicalPaths, getCorpusIndex } from "@triaggent/clinical-rag";
import type { ClinicalGraphNode } from "@triaggent/clinical-rag/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const from = sp.get("from")?.trim();
  const to = sp.get("to")?.trim();
  if (!from || !to) return NextResponse.json({ error: "from and to are required" }, { status: 400 });
  const maxDepth = Number(sp.get("maxDepth") ?? "3");
  const maxPaths = Number(sp.get("maxPaths") ?? "3");
  try {
    const result = findClinicalPaths({
      fromNodeId: from.slice(0, 300),
      toNodeId: to.slice(0, 300),
      maxDepth: Number.isFinite(maxDepth) ? maxDepth : 3,
      maxPaths: Number.isFinite(maxPaths) ? maxPaths : 3,
    });
    // Node records for every id on a path, so the canvas can draw intermediates.
    const index = getCorpusIndex();
    const ids = new Set(result.paths.flatMap((p) => p.nodeIds));
    const nodes = [...ids]
      .map((id) => index.nodesById.get(id))
      .filter((n): n is ClinicalGraphNode => Boolean(n));
    return NextResponse.json({ ...result, nodes });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
