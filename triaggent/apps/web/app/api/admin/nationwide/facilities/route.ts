import { NextResponse } from "next/server";
import { supabaseService } from "@triaggent/shared";
import type { CompactFacility } from "../../../../admin/nationwide/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const db = supabaseService();
  try {
    const { data, error } = await db.rpc("us_facilities_compact");
    if (error) throw error;
    const rawList = Array.isArray(data) ? data : [];
    const facilities: CompactFacility[] = rawList.map((r: any) => ({
      id: String(r.id),
      n: String(r.n ?? "Unknown Hospital"),
      c: r.c ?? undefined,
      s: r.s ?? undefined,
      lat: Number(r.lat),
      lng: Number(r.lng),
      bt: r.bt == null ? undefined : Number(r.bt),
      bb: r.bb == null ? undefined : Number(r.bb),
      ht: r.ht ?? undefined,
      vs: r.vs ?? undefined,
      ba: r.ba == null ? undefined : Number(r.ba),
      cs: r.cs ?? undefined,
      caps: Array.isArray(r.caps) ? (r.caps as string[]) : [],
    }));

    return NextResponse.json(
      { facilities, generatedAt: new Date().toISOString() },
      {
        headers: {
          "Cache-Control": "private, max-age=60, stale-while-revalidate=300",
        },
      },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { error: "nationwide facilities fetch failed", message },
      { status: 500 },
    );
  }
}
