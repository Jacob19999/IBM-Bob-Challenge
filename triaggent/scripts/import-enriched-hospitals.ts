import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { supabaseService, type CapabilityTag } from "@triaggent/shared";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
config({ path: resolve(ROOT, ".env.local") });

const ENRICHED_PATH = resolve(ROOT, "data/enriched/us_hospitals_enriched.json");
const ALLOW_REAL_PHONES = process.env.ENRICH_ALLOW_REAL_PHONES === "true";

interface EnrichedCapability {
  tag: CapabilityTag;
  verified_source: string;
}

interface EnrichedHospital {
  key: string;
  nird_id: string | null;
  cms_ccn: string | null;
  hifld_id: string | null;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  phone: string | null;
  lat: number | null;
  lng: number | null;
  beds_total: number | null;
  beds_burn: number | null;
  hospital_type: string | null;
  verified_source: string;
  metadata: Record<string, unknown>;
  capabilities: EnrichedCapability[];
}

interface ExistingHospital {
  id: string;
  nird_id: string | null;
  name: string;
  city: string | null;
  state: string | null;
  phone: string | null;
  beds_total: number | null;
  beds_burn: number | null;
  verified_source: string | null;
  metadata: Record<string, unknown> | null;
}

// Explicit 1-to-1 mapping from the 11 seeded mn-* demo facilities to their NIRD AHA IDs
// so existing UUIDs (and all FK references in cases/physicians/capacity_signals) are
// preserved in-place without creating duplicate rows (especially in Duluth 55805).
const MN_DEMO_TO_NIRD: Record<string, string> = {
  "mn-hennepin-burn": "nird-6610950",
  "mn-regions-burn": "nird-6611570",
  "mn-miller-dwan": "nird-6610390",
  "mn-essentia-stmarys": "nird-6610410",
  "mn-mayo-saintmarys": "nird-6610451",
  "mn-north-memorial": "nird-6611455",
  "mn-childrens-mpls": "nird-6610449",
  "mn-umn-medical": "nird-6610004",
  "mn-centracare-stcloud": "nird-6611540",
  "mn-mercy-coonrapids": "nird-6610085",
  "mn-stlukes-duluth": "nird-6610400",
};

function assertSafePhone(phone: string | null, label: string): string | null {
  if (!phone) return null;
  if (!ALLOW_REAL_PHONES && !phone.startsWith("+1555")) {
    throw new Error(
      `Refusing to import non-555 phone ${phone} (${label}). Set ENRICH_ALLOW_REAL_PHONES=true to override.`,
    );
  }
  return phone;
}

function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function purgeUnreferencedSynthetic(db: ReturnType<typeof supabaseService>): Promise<void> {
  const { data: synRows, error: synErr } = await db
    .from("hospitals")
    .select("id, nird_id, name")
    .eq("verified_source", "synthetic");
  if (synErr) throw synErr;
  if (!synRows || synRows.length === 0) {
    console.log("[import] no synthetic rows to purge");
    return;
  }

  const synIds = synRows.map((r) => r.id as string);
  const [casesRec, casesSel, physRef, callRef, capRef] = await Promise.all([
    db.from("cases").select("id").in("recommended_hospital_id", synIds).limit(1),
    db.from("cases").select("id").in("selected_hospital_id", synIds).limit(1),
    db.from("physicians").select("id").in("home_hospital_id", synIds).limit(1),
    db.from("call_log").select("id").in("hospital_id", synIds).limit(1),
    db.from("capacity_signals").select("id").in("hospital_id", synIds).limit(1),
  ]);

  for (const res of [casesRec, casesSel, physRef, callRef, capRef]) {
    if (res.error) throw res.error;
    if (res.data && res.data.length > 0) {
      throw new Error("Refusing to purge synthetic hospitals: live FK references exist.");
    }
  }

  const { error: delErr } = await db
    .from("hospitals")
    .delete()
    .in("id", synIds);
  if (delErr) throw delErr;
  console.log(`[import] purged ${synIds.length} unreferenced synthetic rows`);
}

async function loadAllHospitalIdsByNirdId(
  db: ReturnType<typeof supabaseService>,
): Promise<Map<string, string>> {
  const idByNird = new Map<string, string>();
  const PAGE = 1000;
  let from = 0;
  while (true) {
    const { data, error } = await db
      .from("hospitals")
      .select("id, nird_id")
      .not("nird_id", "is", null)
      .range(from, from + PAGE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    for (const r of data) {
      if (r.nird_id) idByNird.set(r.nird_id as string, r.id as string);
    }
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return idByNird;
}

async function main() {
  const raw = readFileSync(ENRICHED_PATH, "utf8");
  const enriched = JSON.parse(raw) as EnrichedHospital[];
  console.log(`[import] loaded ${enriched.length} enriched hospitals from ${ENRICHED_PATH}`);

  for (const h of enriched) {
    assertSafePhone(h.phone, h.name);
  }

  const db = supabaseService();

  // 1. Load existing mn-* demo rows so we update them in-place without breaking FKs.
  const { data: mnExistingData, error: mnErr } = await db
    .from("hospitals")
    .select("id, nird_id, name, city, state, phone, beds_total, beds_burn, verified_source, metadata")
    .like("nird_id", "mn-%");
  if (mnErr) throw mnErr;
  const mnExisting = (mnExistingData ?? []) as ExistingHospital[];
  console.log(`[import] found ${mnExisting.length} existing mn-* demo facilities`);

  const byNirdId = new Map<string, EnrichedHospital>();
  for (const h of enriched) {
    if (h.nird_id) byNirdId.set(h.nird_id, h);
  }

  const claimedKeys = new Set<string>();
  const claimedCcns = new Set<string>();
  const claimedHifldIds = new Set<string>();
  const mnCapRows: Array<{
    hospital_id: string;
    capability_tag: CapabilityTag;
    verified_source: string;
    verified_at: string;
  }> = [];
  const nowIso = new Date().toISOString();

  for (const existing of mnExisting) {
    const targetNird = existing.nird_id ? MN_DEMO_TO_NIRD[existing.nird_id] : undefined;
    let match = targetNird ? byNirdId.get(targetNird) : undefined;
    if (!match) {
      const exNorm = normalizeName(existing.name);
      match = enriched.find(
        (h) =>
          h.state === "MN" &&
          !claimedKeys.has(h.key) &&
          (normalizeName(h.name).includes(exNorm) || exNorm.includes(normalizeName(h.name))),
      );
    }
    if (!match) {
      console.warn(`[import] WARNING: no enriched match found for ${existing.nird_id} (${existing.name})`);
      continue;
    }

    claimedKeys.add(match.key);
    const ccn = match.cms_ccn && !claimedCcns.has(match.cms_ccn) ? match.cms_ccn : null;
    const hifldId = match.hifld_id && !claimedHifldIds.has(match.hifld_id) ? match.hifld_id : null;
    if (ccn) claimedCcns.add(ccn);
    if (hifldId) claimedHifldIds.add(hifldId);

    const existingMeta = (existing.metadata ?? {}) as Record<string, unknown>;
    const mergedMeta: Record<string, unknown> = {
      ...match.metadata,
      ...existingMeta,
      enriched_nird_id: match.nird_id,
    };

    const updatePayload: Record<string, unknown> = {
      cms_ccn: ccn,
      hifld_id: hifldId,
      address: match.address,
      zip: match.zip,
      hospital_type: match.hospital_type,
      phone: existing.phone ?? assertSafePhone(match.phone, existing.name),
      beds_total: existing.beds_total && existing.beds_total > 0 ? existing.beds_total : match.beds_total,
      beds_burn: existing.beds_burn && existing.beds_burn > 0 ? existing.beds_burn : match.beds_burn,
      metadata: mergedMeta,
    };

    const { error: upErr } = await db
      .from("hospitals")
      .update(updatePayload)
      .eq("id", existing.id);
    if (upErr) {
      throw new Error(`Failed updating ${existing.nird_id}: ${upErr.message}`);
    }

    for (const cap of match.capabilities) {
      mnCapRows.push({
        hospital_id: existing.id,
        capability_tag: cap.tag,
        verified_source: cap.verified_source,
        verified_at: nowIso,
      });
    }
    console.log(
      `[import] updated in-place ${existing.nird_id} <- ${match.name} (ccn=${ccn}, hifld=${hifldId}, caps=${match.capabilities.length})`,
    );
  }

  if (mnCapRows.length > 0) {
    const { error: mnCapErr } = await db
      .from("hospital_capabilities")
      .upsert(mnCapRows, { onConflict: "hospital_id,capability_tag", ignoreDuplicates: false });
    if (mnCapErr) throw mnCapErr;
    console.log(`[import] upserted ${mnCapRows.length} capability tags onto mn-* demo rows`);
  }

  // 2. Purge unreferenced synthetic rows so nationwide rows replace them cleanly.
  await purgeUnreferencedSynthetic(db);

  // 3. Prepare remaining nationwide hospitals, deduplicating nird_id, cms_ccn, hifld_id.
  const seenNird = new Set<string>();
  const toUpsert: Array<{
    record: EnrichedHospital;
    row: Record<string, unknown>;
    upsertId: string;
  }> = [];

  for (const h of enriched) {
    if (claimedKeys.has(h.key)) continue;

    let upsertId = h.nird_id ?? h.key;
    if (seenNird.has(upsertId)) {
      upsertId = h.key;
    }
    if (seenNird.has(upsertId)) {
      upsertId = `${upsertId}-${toUpsert.length}`;
    }
    seenNird.add(upsertId);

    const ccn = h.cms_ccn && !claimedCcns.has(h.cms_ccn) ? h.cms_ccn : null;
    const hifldId = h.hifld_id && !claimedHifldIds.has(h.hifld_id) ? h.hifld_id : null;
    if (ccn) claimedCcns.add(ccn);
    if (hifldId) claimedHifldIds.add(hifldId);

    const location =
      h.lat !== null && h.lng !== null ? `SRID=4326;POINT(${h.lng} ${h.lat})` : null;

    toUpsert.push({
      record: h,
      upsertId,
      row: {
        nird_id: upsertId,
        cms_ccn: ccn,
        hifld_id: hifldId,
        name: h.name,
        address: h.address,
        city: h.city,
        state: h.state,
        zip: h.zip,
        phone: assertSafePhone(h.phone, h.name),
        location,
        beds_total: h.beds_total,
        beds_burn: h.beds_burn,
        hospital_type: h.hospital_type,
        verified_source: h.verified_source,
        metadata: h.metadata,
      },
    });
  }

  const HOSP_BATCH = 250;
  let hospUpserted = 0;
  for (let i = 0; i < toUpsert.length; i += HOSP_BATCH) {
    const chunk = toUpsert.slice(i, i + HOSP_BATCH).map((x) => x.row);
    const { error } = await db
      .from("hospitals")
      .upsert(chunk, { onConflict: "nird_id", ignoreDuplicates: false });
    if (error) {
      throw new Error(`Hospital batch ${i}-${i + chunk.length} failed: ${error.message}`);
    }
    hospUpserted += chunk.length;
    if (hospUpserted % 1000 === 0 || hospUpserted === toUpsert.length) {
      console.log(`[import] upserted ${hospUpserted}/${toUpsert.length} hospitals`);
    }
  }

  // 4. Reload UUIDs via paginated select (avoids Supabase 1,000-row limit).
  const idByNird = await loadAllHospitalIdsByNirdId(db);
  console.log(`[import] reloaded ${idByNird.size} hospital UUIDs`);

  // 5. Batch upsert capability tags.
  const capRows: Array<{
    hospital_id: string;
    capability_tag: CapabilityTag;
    verified_source: string;
    verified_at: string;
  }> = [];

  for (const item of toUpsert) {
    const hospitalId = idByNird.get(item.upsertId);
    if (!hospitalId) continue;
    for (const cap of item.record.capabilities) {
      capRows.push({
        hospital_id: hospitalId,
        capability_tag: cap.tag,
        verified_source: cap.verified_source,
        verified_at: nowIso,
      });
    }
  }

  const CAP_BATCH = 500;
  let capsUpserted = 0;
  for (let i = 0; i < capRows.length; i += CAP_BATCH) {
    const chunk = capRows.slice(i, i + CAP_BATCH);
    const { error } = await db
      .from("hospital_capabilities")
      .upsert(chunk, { onConflict: "hospital_id,capability_tag", ignoreDuplicates: false });
    if (error) {
      throw new Error(`Capability batch ${i}-${i + chunk.length} failed: ${error.message}`);
    }
    capsUpserted += chunk.length;
    if (capsUpserted % 3000 === 0 || capsUpserted === capRows.length) {
      console.log(`[import] upserted ${capsUpserted}/${capRows.length} capability tags`);
    }
  }

  console.log(
    `[import] DONE — ${mnExisting.length} mn-* updated in-place + ${hospUpserted} nationwide hospitals, ${mnCapRows.length + capsUpserted} capability tags`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
