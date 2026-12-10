import { NextResponse } from "next/server";
import { getDocumentPassages, listCorpusDocuments } from "@triaggent/clinical-rag";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  try {
    const docId = sp.get("docId")?.trim();
    if (docId) {
      const doc = getDocumentPassages(docId.slice(0, 200));
      if (!doc) return NextResponse.json({ error: "document not found" }, { status: 404 });
      return NextResponse.json(doc);
    }
    return NextResponse.json(
      listCorpusDocuments({
        collection: sp.get("collection") || undefined,
        tag: sp.get("tag") || undefined,
        parser: sp.get("parser") || undefined,
        q: sp.get("q")?.slice(0, 200) || undefined,
      }),
    );
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
