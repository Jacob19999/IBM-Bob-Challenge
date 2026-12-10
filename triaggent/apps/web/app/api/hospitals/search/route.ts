import { NextResponse } from "next/server";
import { supabaseService } from "@triaggent/shared";
import { hasSupabaseServiceConfig, OFFLINE_MN_HOSPITALS } from "@triaggent/capability-registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Hospital search & tier-based browsing.
// Used by:
//   - HospitalSearchField.tsx (transferring facility autocomplete when q.length >= 2)
//   - CallSimulatorStudio.tsx (browse/filter across ALL hospital capability levels)

const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 25;

export type HospitalTierFilter =
  | "all"
  | "burn"
  | "peds"
  | "l1"
  | "l2"
  | "l3"
  | "l4_l5"
  | "ed"
  | "cah";

const TIER_TO_TAGS: Record<Exclude<HospitalTierFilter, "all">, string[]> = {
  burn: ["aba_verified_burn"],
  peds: ["pediatric_burn", "pediatric_trauma_l1", "pediatric_trauma_l2", "pediatric_trauma_l3"],
  l1: ["level_1_trauma"],
  l2: ["level_2_trauma"],
  l3: ["level_3_trauma"],
  l4_l5: ["level_4_trauma", "level_5_trauma"],
  ed: ["emergency_department"],
  cah: ["critical_access"],
};

const VALID_TIERS = new Set<string>(["all", ...Object.keys(TIER_TO_TAGS)]);

interface HospitalSearchRow {
  id: string;
  name: string;
  city: string | null;
  state: string | null;
  phone: string | null;
  beds_burn?: number | null;
  beds_total?: number | null;
}

function matchesTier(caps: string[], tier: HospitalTierFilter): boolean {
  if (tier === "all") return true;
  const tags = TIER_TO_TAGS[tier];
  return tags.some((t) => caps.includes(t));
}

function searchOfflineHospitals(q: string, state: string, tier: HospitalTierFilter, limit: number) {
  const ql = q.toLowerCase();
  return OFFLINE_MN_HOSPITALS.filter((h) => {
    if (state && h.state.toUpperCase() !== state) return false;
    if (!matchesTier([...h.capabilities], tier)) return false;
    if (!ql) return true;
    return h.name.toLowerCase().includes(ql) || h.city.toLowerCase().includes(ql);
  })
    .slice(0, limit)
    .map((h) => ({
      id: h.hospitalId,
      name: h.name,
      city: h.city,
      state: h.state,
      phone: null as string | null,
      capabilities: [...h.capabilities] as string[],
      bedsBurn: h.bedsAvailable,
      bedsTotal: h.bedsAvailable + 4,
    }));
}

async function fetchCapabilitiesMap(
  db: ReturnType<typeof supabaseService>,
  hospitalIds: string[],
): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (hospitalIds.length === 0) return map;
  const { data } = await db
    .from("hospital_capabilities")
    .select("hospital_id, capability_tag")
    .in("hospital_id", hospitalIds);
  for (const row of (data ?? []) as Array<{ hospital_id: string; capability_tag: string }>) {
    const list = map.get(row.hospital_id) ?? [];
    list.push(row.capability_tag);
    map.set(row.hospital_id, list);
  }
  return map;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const state = (url.searchParams.get("state") ?? "").trim().toUpperCase();
  const rawTier = (url.searchParams.get("tier") ?? "").trim().toLowerCase();
  const tier: HospitalTierFilter = VALID_TIERS.has(rawTier) ? (rawTier as HospitalTierFilter) : "all";
  const browse = url.searchParams.get("browse") === "1" || url.searchParams.get("browse") === "true" || Boolean(rawTier);
  const limitParam = Number(url.searchParams.get("limit") ?? DEFAULT_LIMIT);
  const limit = Math.min(Math.max(1, Number.isFinite(limitParam) ? limitParam : DEFAULT_LIMIT), MAX_LIMIT);

  if (q.length < 2 && !browse) {
    return NextResponse.json({ results: [] });
  }

  if (!hasSupabaseServiceConfig()) {
    return NextResponse.json({ results: searchOfflineHospitals(q, state, tier, limit) });
  }

  try {
    const db = supabaseService();

    // Case A: Text search (with optional tier & state filters)
    if (q.length >= 2) {
      let query = db
        .from("hospitals")
        .select("id, name, city, state, phone, beds_burn, beds_total")
        .limit(tier === "all" ? limit : Math.max(limit * 4, 40));

      const safe = q.replace(/[%_]/g, (c) => `\\${c}`);
      query = query.or(`name.ilike.%${safe}%,city.ilike.%${safe}%`);
      if (state) query = query.eq("state", state);

      const { data, error } = await query;
      if (error) {
        return NextResponse.json({ results: searchOfflineHospitals(q, state, tier, limit) });
      }
      const rows = (data ?? []) as HospitalSearchRow[];
      const capsMap = await fetchCapabilitiesMap(
        db,
        rows.map((r) => r.id),
      );
      const filtered = rows
        .map((h) => ({
          id: h.id,
          name: h.name,
          city: h.city ?? null,
          state: h.state ?? null,
          phone: h.phone ?? null,
          capabilities: capsMap.get(h.id) ?? [],
          bedsBurn: typeof h.beds_burn === "number" ? h.beds_burn : null,
          bedsTotal: typeof h.beds_total === "number" ? h.beds_total : null,
        }))
        .filter((h) => matchesTier(h.capabilities, tier))
        .slice(0, limit);

      return NextResponse.json({ results: filtered });
    }

    // Case B: Browse by specific hospital level / tier
    if (tier !== "all") {
      const tags = TIER_TO_TAGS[tier];
      const { data: capRows, error: capErr } = await db
        .from("hospital_capabilities")
        .select("hospital_id")
        .in("capability_tag", tags)
        .limit(160);
      if (capErr) {
        return NextResponse.json({ results: searchOfflineHospitals("", state, tier, limit) });
      }
      const candidateIds = Array.from(
        new Set((capRows ?? []).map((r: { hospital_id: string }) => r.hospital_id)),
      );
      if (candidateIds.length === 0) {
        return NextResponse.json({ results: [] });
      }
      let hospQuery = db
        .from("hospitals")
        .select("id, name, city, state, phone, beds_burn, beds_total")
        .in("id", candidateIds.slice(0, 80))
        .order("beds_burn", { ascending: false, nullsFirst: false })
        .order("name", { ascending: true })
        .limit(limit);
      if (state) hospQuery = hospQuery.eq("state", state);

      const { data: hospRows, error: hospErr } = await hospQuery;
      if (hospErr) {
        return NextResponse.json({ results: searchOfflineHospitals("", state, tier, limit) });
      }
      const rows = (hospRows ?? []) as HospitalSearchRow[];
      const capsMap = await fetchCapabilitiesMap(
        db,
        rows.map((r) => r.id),
      );
      return NextResponse.json({
        results: rows.map((h) => ({
          id: h.id,
          name: h.name,
          city: h.city ?? null,
          state: h.state ?? null,
          phone: h.phone ?? null,
          capabilities: capsMap.get(h.id) ?? [],
          bedsBurn: typeof h.beds_burn === "number" ? h.beds_burn : null,
          bedsTotal: typeof h.beds_total === "number" ? h.beds_total : null,
        })),
      });
    }

    // Case C: Browse "all" — pull a balanced cross-section across all tiers
    const sampleTags = [
      "aba_verified_burn",
      "pediatric_burn",
      "level_1_trauma",
      "level_2_trauma",
      "level_3_trauma",
      "level_4_trauma",
      "critical_access",
      "emergency_department",
    ];
    const perTagRows = await Promise.all(
      sampleTags.map((tag) =>
        db
          .from("hospital_capabilities")
          .select("hospital_id")
          .eq("capability_tag", tag)
          .limit(3),
      ),
    );
    const orderedIds: string[] = [];
    const seenIds = new Set<string>();
    for (const res of perTagRows) {
      for (const r of (res.data ?? []) as Array<{ hospital_id: string }>) {
        if (!seenIds.has(r.hospital_id)) {
          seenIds.add(r.hospital_id);
          orderedIds.push(r.hospital_id);
        }
      }
    }
    if (orderedIds.length === 0) {
      return NextResponse.json({ results: searchOfflineHospitals("", state, "all", limit) });
    }
    let hospQuery = db
      .from("hospitals")
      .select("id, name, city, state, phone, beds_burn, beds_total")
      .in("id", orderedIds)
      .limit(limit);
    if (state) hospQuery = hospQuery.eq("state", state);

    const { data: hospRows, error: hospErr } = await hospQuery;
    if (hospErr) {
      return NextResponse.json({ results: searchOfflineHospitals("", state, "all", limit) });
    }
    const rows = (hospRows ?? []) as HospitalSearchRow[];
    const byId = new Map(rows.map((r) => [r.id, r]));
    const capsMap = await fetchCapabilitiesMap(
      db,
      rows.map((r) => r.id),
    );
    const orderedRows = orderedIds
      .map((id) => byId.get(id))
      .filter((r): r is HospitalSearchRow => Boolean(r))
      .slice(0, limit);

    return NextResponse.json({
      results: orderedRows.map((h) => ({
        id: h.id,
        name: h.name,
        city: h.city ?? null,
        state: h.state ?? null,
        phone: h.phone ?? null,
        capabilities: capsMap.get(h.id) ?? [],
        bedsBurn: typeof h.beds_burn === "number" ? h.beds_burn : null,
        bedsTotal: typeof h.beds_total === "number" ? h.beds_total : null,
      })),
    });
  } catch {
    return NextResponse.json({ results: searchOfflineHospitals(q, state, tier, limit) });
  }
}
