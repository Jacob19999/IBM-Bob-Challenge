import { NextResponse } from "next/server";
import { getPassageDetail } from "@triaggent/clinical-rag";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  let id = params.id;
  try {
    id = decodeURIComponent(params.id);
  } catch {
    /* keep raw id */
  }
  const detail = getPassageDetail(id.slice(0, 200));
  if (!detail) return NextResponse.json({ error: "passage not found" }, { status: 404 });
  return NextResponse.json(detail);
}
