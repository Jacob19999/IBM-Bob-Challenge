import { NextResponse } from "next/server";
import { getGraphOverview } from "@triaggent/clinical-rag";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(getGraphOverview({ topNodes: 40, topEdges: 40 }));
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
