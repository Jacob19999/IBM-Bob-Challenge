import { NextResponse } from "next/server";
import { queryGraph } from "@triaggent/clinical-rag";
import { csv } from "../../_lib/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function int(v: string | null): number | undefined {
  if (v === null || v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : undefined;
}

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  try {
    const result = queryGraph({
      q: sp.get("q")?.slice(0, 200) || undefined,
      centerNodeId: sp.get("centerNodeId")?.slice(0, 300) || undefined,
      hops: sp.get("hops") === "2" ? 2 : 1,
      nodeTypes: csv(sp.get("nodeTypes")),
      relations: csv(sp.get("relations")),
      authorityTiers: csv(sp.get("authorityTiers")),
      collections: csv(sp.get("collections")),
      limitNodes: int(sp.get("limitNodes")),
      limitEdges: int(sp.get("limitEdges")),
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
