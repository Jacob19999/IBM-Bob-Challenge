import { NextResponse } from "next/server";
import { supabaseService } from "@triaggent/shared";
import { hasSupabaseServiceConfig } from "@triaggent/capability-registry";
import { extractCapacityCallDetails, UUID_RE } from "../_lib/capacity-sim";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

// Polled by IntakeForm & HospitalCallModal while a live Retell capacity call
// is in flight. Returns the freshest non-expired capacity_signals row per hospital.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const rawIds = url.searchParams.get("hospitalIds") ?? "";
  const ids = rawIds
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20);

  if (ids.length === 0) {
    return NextResponse.json({ signals: [] }, { headers: NO_STORE_HEADERS });
  }

  const uuidIds = ids.filter((id) => UUID_RE.test(id));
  if (!hasSupabaseServiceConfig() || uuidIds.length === 0) {
    return NextResponse.json(
      {
        signals: ids.map((hid) => ({ hospital_id: hid, available: null, source: null })),
      },
      { headers: NO_STORE_HEADERS },
    );
  }

  try {
    const { data, error } = await supabaseService()
      .from("capacity_signals")
      .select("hospital_id, available, confidence, beds_available, source, observed_at, expires_at, raw_payload")
      .in("hospital_id", uuidIds)
      .gt("expires_at", new Date().toISOString())
      .order("observed_at", { ascending: false });

    if (error) throw error;

    const byHid = new Map<string, Record<string, unknown>>();
    for (const row of data ?? []) {
      const hid = row.hospital_id as string;
      if (!byHid.has(hid)) byHid.set(hid, row as Record<string, unknown>);
    }

    const details = await extractCapacityCallDetails(
      Array.from(byHid.entries()).map(([hospitalId, row]) => ({
        hospitalId,
        rawPayload: (row.raw_payload as Record<string, unknown> | null) ?? null,
      })),
    );

    return NextResponse.json(
      {
        signals: ids.map((hid) => {
          const row = byHid.get(hid);
          if (!row) return { hospital_id: hid, available: null, source: null };
          const d = details.get(hid);
          return {
            ...row,
            eta_minutes: d?.etaMinutes ?? null,
            unit_note: d?.unitNote ?? null,
            coordinator: d?.coordinator ?? null,
            transcript_turns: d?.transcriptTurns ?? [],
          };
        }),
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    return NextResponse.json(
      { error: "capacity fetch failed", detail: err instanceof Error ? err.message : String(err) },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
