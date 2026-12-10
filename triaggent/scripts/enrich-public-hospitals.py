#!/usr/bin/env python3
"""Nationwide public hospital enrichment pipeline (Option B).

Fetches, caches, normalizes, deduplicates, and spatially joins:
  1. FEMA / HIFLD Hospitals ArcGIS FeatureServer (open acute/CAH/peds/trauma + beds + lat/lng + helipad)
  2. NIRD Seed Database.xlsx (2023 burn & Level 1/2 trauma + burn beds + ABA/ACS flags)
  3. CMS Care Compare Hospital General Information xubh-q36u (CCN, Emergency Services, Hospital Type)
  4. MN MDH Statewide Trauma System GeoJSON (authoritative MN Levels 1-4 + Peds L1/L2)
  5. FAA ADDS US Heliports ArcGIS FeatureServer (TYPE_CODE='HP', spatial join <= 400m)

Outputs:
  data/enriched/us_hospitals_enriched.json

All phone numbers are deterministically scrubbed to +1555XXXXXXX (matching
scripts/scrub-phones.ts) unless --allow-real-phones is passed.
"""

from __future__ import annotations

import argparse
import csv
import difflib
import io
import json
import math
import os
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
NIRD_XLSX = ROOT / "data" / "nird-seed" / "NIRD Seed Database.xlsx"
ZIP_CENTROIDS_PATH = ROOT / "packages" / "shared" / "src" / "zip-centroids.json"
OUT_DIR = ROOT / "data" / "enriched"
RAW_DIR = OUT_DIR / "raw"
OUT_JSON = OUT_DIR / "us_hospitals_enriched.json"

HIFLD_URL = "https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/Hospitals/FeatureServer/0/query"
CMS_METASTORE_URL = "https://data.cms.gov/provider-data/api/1/metastore/schemas/dataset/items/xubh-q36u?show-reference-ids=false"
FAA_HELIPORT_URL = "https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/US_Airport/FeatureServer/0/query"
MN_MDH_URL = "https://www.health.state.mn.us/facilities/traumasystem/maps/json/geoJsonTraumaFacilties.json"

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"

ALLOWED_HIFLD_TYPES = {
    "GENERAL ACUTE CARE",
    "CRITICAL ACCESS",
    "CHILDREN",
    "MILITARY",
    "WOMEN",
    "SPECIAL",
}

ALLOWED_CMS_TYPES = {
    "Acute Care Hospitals",
    "Critical Access Hospitals",
    "Childrens",
    "Rural Emergency Hospital",
}

GENERIC_NAME_WORDS = {
    "hospital", "hospitals", "medical", "center", "ctr", "med", "health",
    "healthcare", "system", "systems", "regional", "community", "memorial",
    "saint", "st", "the", "of", "and", "at", "in", "inc", "llc", "corp",
    "campus", "clinic", "clinics", "foundation", "university", "univ",
    "county", "district", "care", "services", "general", "acute",
}

STREET_STOP_WORDS = {
    "n", "s", "e", "w", "ne", "nw", "se", "sw", "north", "south", "east", "west",
    "st", "street", "ave", "avenue", "rd", "road", "blvd", "boulevard", "dr",
    "drive", "ln", "lane", "way", "pkwy", "parkway", "cir", "circle", "hwy",
    "highway", "ct", "court", "pl", "place",
}


def zip5(v: Any) -> str | None:
    if v is None:
        return None
    digits = re.sub(r"\D", "", str(v).strip())
    if not digits:
        return None
    return digits.zfill(5)[:5]


def clean_str(v: Any) -> str | None:
    if v is None:
        return None
    s = str(v).strip()
    if not s or s.upper() in {"NOT AVAILABLE", "NONE", "N/A", "NA", "NULL"}:
        return None
    return s


def scrub_phone_e164(v: Any, allow_real: bool = False) -> str | None:
    s = clean_str(v)
    if not s:
        return None
    digits = re.sub(r"\D", "", s)
    if not digits:
        return None
    if allow_real:
        if len(digits) == 10:
            return "+1" + digits
        if len(digits) == 11 and digits.startswith("1"):
            return "+" + digits
        return None
    last7 = digits[-7:].rjust(7, "0")
    return f"+1555{last7}"


def haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371000.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(a)))


def norm_full_name(s: str | None) -> str:
    if not s:
        return ""
    s = s.lower().replace("&", " and ")
    s = re.sub(r"\([^)]*\)", " ", s)
    s = re.sub(r"[^a-z0-9\s]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def core_tokens(s: str | None) -> set[str]:
    full = norm_full_name(s)
    if not full:
        return set()
    toks = [t for t in full.split() if t not in GENERIC_NAME_WORDS and len(t) > 1]
    if not toks:
        toks = [t for t in full.split() if len(t) > 1]
    return set(toks)


def street_signature(addr: str | None) -> tuple[str, str] | None:
    if not addr:
        return None
    s = re.sub(r"[^a-z0-9\s]", " ", addr.lower())
    parts = s.split()
    if len(parts) < 2 or not parts[0].isdigit():
        return None
    num = parts[0]
    for p in parts[1:]:
        if p not in STREET_STOP_WORDS:
            return (num, p)
    return None


def http_get_json(url: str, timeout: int = 45) -> Any:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8", errors="replace"))


def http_get_text(url: str, timeout: int = 45) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw = r.read()
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("cp1252", errors="replace")


def curl_fetch(url: str, dest: Path) -> bytes:
    curl_bin = "curl.exe" if os.name == "nt" else "curl"
    res = subprocess.run(
        [curl_bin, "-sS", "-L", "--fail", "--max-time", "120", "-o", str(dest), url],
        capture_output=True,
        text=True,
        check=False,
    )
    if res.returncode != 0:
        raise RuntimeError(f"{curl_bin} failed for {url}: {res.stderr.strip()}")
    return dest.read_bytes()


def fetch_arcgis_all(base_url: str, where: str, out_fields: str, cache_path: Path, refresh: bool) -> list[dict]:
    if cache_path.exists() and not refresh:
        return json.loads(cache_path.read_text(encoding="utf-8"))

    all_features: list[dict] = []
    offset = 0
    page_size = 2000
    while True:
        params = urllib.parse.urlencode({
            "where": where,
            "outFields": out_fields,
            "outSR": "4326",
            "resultOffset": offset,
            "resultRecordCount": page_size,
            "f": "json",
        })
        data = http_get_json(f"{base_url}?{params}")
        if "error" in data:
            raise RuntimeError(f"ArcGIS error from {base_url}: {data['error']}")
        feats = data.get("features") or []
        all_features.extend(feats)
        if not feats or not data.get("exceededTransferLimit"):
            break
        offset += len(feats)
        time.sleep(0.15)

    cache_path.write_text(json.dumps(all_features), encoding="utf-8")
    return all_features


def fetch_cms_rows(refresh: bool) -> list[dict[str, str]]:
    meta_path = RAW_DIR / "cms_metastore.json"
    csv_path = RAW_DIR / "cms_hospitals.csv"
    if not csv_path.exists() or refresh:
        curl_fetch(CMS_METASTORE_URL, meta_path)
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        dists = meta.get("distribution") or []
        dl_url = None
        for d in dists:
            u = (d.get("data") or {}).get("downloadURL")
            if u:
                dl_url = u
                break
        if not dl_url:
            raise RuntimeError("Could not locate CMS downloadURL in metastore JSON")
        print(f"[fetch] CMS downloadURL: {dl_url}")
        curl_fetch(dl_url, csv_path)

    with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def fetch_mn_mdh_features(refresh: bool) -> list[dict]:
    cache_path = RAW_DIR / "mn_mdh_trauma.json"
    if cache_path.exists() and not refresh:
        return json.loads(cache_path.read_text(encoding="utf-8"))
    raw = http_get_text(MN_MDH_URL)
    jtxt = raw[raw.find("{"):raw.rfind("}") + 1]
    gj = json.loads(jtxt)
    feats = gj.get("features") or []
    cache_path.write_text(json.dumps(feats), encoding="utf-8")
    return feats


def load_nird_rows() -> list[dict[str, str]]:
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    with zipfile.ZipFile(NIRD_XLSX) as z:
        ss: list[str] = []
        if "xl/sharedStrings.xml" in z.namelist():
            sst = ET.fromstring(z.read("xl/sharedStrings.xml"))
            ss = ["".join(t.text or "" for t in si.findall(".//m:t", ns)) for si in sst.findall("m:si", ns)]

        def col_idx(ref: str) -> int:
            n = 0
            for ch in ref:
                if ch.isalpha():
                    n = n * 26 + (ord(ch.upper()) - 64)
            return n - 1

        ws = ET.fromstring(z.read("xl/worksheets/sheet2.xml"))
        rows: list[list[str]] = []
        for row in ws.findall(".//m:sheetData/m:row", ns):
            vals: dict[int, str] = {}
            for c in row.findall("m:c", ns):
                idx = col_idx(c.attrib["r"])
                t = c.attrib.get("t")
                v = c.find("m:v", ns)
                is_el = c.find("m:is", ns)
                if t == "s" and v is not None and v.text is not None:
                    val = ss[int(v.text)]
                elif t == "inlineStr" and is_el is not None:
                    val = "".join(x.text or "" for x in is_el.findall(".//m:t", ns))
                elif v is not None and v.text is not None:
                    val = v.text
                else:
                    val = ""
                vals[idx] = val.strip()
            if vals:
                m = max(vals) + 1
                rows.append([vals.get(j, "") for j in range(m)])
    hdr = rows[0]
    return [dict(zip(hdr, r + [""] * (len(hdr) - len(r)))) for r in rows[1:]]


def parse_hifld_trauma(raw: str | None) -> list[str]:
    s = clean_str(raw)
    if not s:
        return []
    u = re.sub(r"\s+", " ", s.upper()).strip()
    if u in {"NOT AVAILABLE", "NONE", "N/A", "TRAUMA SYSTEM HOSPITAL"}:
        return []

    tags: set[str] = set()

    def lvl_from_token(seg: str) -> str | None:
        # Match explicit level words/numerals
        if re.search(r"\b(LEVEL\s+I|I|1)\b", seg) and not re.search(r"\b(II|III|IV|V)\b", seg):
            return "1"
        if re.search(r"\b(LEVEL\s+II|II|2)\b", seg) and not re.search(r"\b(III|IV|V)\b", seg):
            return "2"
        if re.search(r"\b(LEVEL\s+III|III|3)\b", seg):
            return "3"
        if re.search(r"\b(LEVEL\s+IV|IV|4)\b", seg):
            return "4"
        if re.search(r"\b(LEVEL\s+V|V|5)\b", seg):
            return "5"
        return None

    # Special dual strings like "LEVEL III/PEDIATRIC" or "LEVEL II ADULT/PEDIATRIC"
    if "ADULT/PEDIATRIC" in u:
        lvl = lvl_from_token(u)
        if lvl in {"1", "2"}:
            tags.add(f"level_{lvl}_trauma")
            tags.add(f"pediatric_trauma_l{lvl}")
        elif lvl == "3":
            tags.add("level_3_trauma")
            tags.add("pediatric_trauma_l3")
        return sorted(tags)

    if "/" in u and "PEDIATRIC" in u and "," not in u:
        lvl = lvl_from_token(u)
        if lvl in {"1", "2"}:
            tags.add(f"level_{lvl}_trauma")
            tags.add(f"pediatric_trauma_l{lvl}")
        elif lvl == "3":
            tags.add("level_3_trauma")
            tags.add("pediatric_trauma_l3")
        return sorted(tags)

    # Split comma/semicolon-separated segments: e.g. "I, II PEDIATRIC", "II, II PEDIATRIC"
    segments = [seg.strip() for seg in re.split(r"[,;]", u) if seg.strip()]
    for seg in segments:
        is_peds = "PEDIATRIC" in seg or "PEDS" in seg
        lvl = lvl_from_token(seg)
        if not lvl:
            continue
        if is_peds:
            if lvl in {"1", "2", "3"}:
                tags.add(f"pediatric_trauma_l{lvl}")
        else:
            tags.add(f"level_{lvl}_trauma")

    return sorted(tags)


class HospitalRecord:
    __slots__ = (
        "key", "nird_id", "cms_ccn", "hifld_id", "name", "address", "city",
        "state", "zip", "phone", "lat", "lng", "beds_total", "beds_burn",
        "hospital_type", "verified_source", "metadata", "capabilities",
    )

    def __init__(self, key: str, name: str, state: str | None) -> None:
        self.key = key
        self.nird_id: str | None = None
        self.cms_ccn: str | None = None
        self.hifld_id: str | None = None
        self.name = name
        self.address: str | None = None
        self.city: str | None = None
        self.state = state
        self.zip: str | None = None
        self.phone: str | None = None
        self.lat: float | None = None
        self.lng: float | None = None
        self.beds_total: int | None = None
        self.beds_burn: int | None = None
        self.hospital_type: str | None = None
        self.verified_source = "hifld"
        self.metadata: dict[str, Any] = {}
        self.capabilities: dict[str, str] = {}  # tag -> verified_source

    def add_cap(self, tag: str, source: str, overwrite: bool = False) -> None:
        if overwrite or tag not in self.capabilities:
            self.capabilities[tag] = source


def norm_city(s: str | None) -> str:
    if not s:
        return ""
    s = s.lower().strip()
    s = re.sub(r"^st\.?\s+", "saint ", s)
    s = re.sub(r"[^a-z0-9\s]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def score_match(
    name: str,
    addr: str | None,
    city: str | None,
    z: str | None,
    lat: float | None,
    lng: float | None,
    cand: HospitalRecord,
) -> float:
    same_zip = bool(z and cand.zip and z == cand.zip)
    c1 = norm_city(city)
    c2 = norm_city(cand.city)
    same_city = bool(c1 and c2 and c1 == c2)

    dist_m: float | None = None
    if lat is not None and lng is not None and cand.lat is not None and cand.lng is not None:
        dist_m = haversine_meters(lat, lng, cand.lat, cand.lng)
        if not same_zip and not same_city and dist_m > 800:
            return 0.0

    t1 = core_tokens(name)
    t2 = core_tokens(cand.name)
    jaccard = len(t1 & t2) / len(t1 | t2) if (t1 and t2) else 0.0

    n1 = norm_full_name(name)
    n2 = norm_full_name(cand.name)
    seq = difflib.SequenceMatcher(None, n1, n2).ratio() if (n1 and n2) else 0.0
    sub_match = bool(n1 and n2 and (n1 in n2 or n2 in n1) and min(len(n1), len(n2)) >= 8)

    s1 = street_signature(addr)
    s2 = street_signature(cand.address)
    same_street = bool(s1 and s2 and s1 == s2)

    if same_zip:
        if jaccard >= 0.55 or seq >= 0.78 or (same_street and (jaccard >= 0.25 or seq >= 0.50)):
            return max(jaccard, seq) + (0.25 if same_street else 0.0)
        if sub_match and jaccard >= 0.35:
            return seq + 0.15

    if same_city:
        if same_street and (jaccard >= 0.20 or seq >= 0.45):
            return max(jaccard, seq, 0.75) + 0.25
        if jaccard >= 0.72 or seq >= 0.85 or (sub_match and jaccard >= 0.50):
            return max(jaccard, seq)

    if dist_m is not None and dist_m <= 600:
        if jaccard >= 0.40 or seq >= 0.65 or sub_match or same_street:
            return max(jaccard, seq, 0.70 if sub_match else 0.0) + (0.2 if dist_m <= 250 else 0.0)

    return 0.0


def find_best_match(
    name: str,
    addr: str | None,
    city: str | None,
    state: str | None,
    z: str | None,
    lat: float | None,
    lng: float | None,
    by_zip: dict[str, list[HospitalRecord]],
    by_state: dict[str, list[HospitalRecord]],
) -> HospitalRecord | None:
    pool: list[HospitalRecord] = []
    seen: set[int] = set()
    if z and z in by_zip:
        for r in by_zip[z]:
            pool.append(r)
            seen.add(id(r))
    if state and state in by_state and (city or (lat is not None and lng is not None)):
        for r in by_state[state]:
            if id(r) not in seen:
                pool.append(r)
                seen.add(id(r))

    best: HospitalRecord | None = None
    best_score = 0.0
    for cand in pool:
        sc = score_match(name, addr, city, z, lat, lng, cand)
        if sc > best_score:
            best_score = sc
            best = cand
    return best


def main() -> None:
    parser = argparse.ArgumentParser(description="Enrich NIRD with nationwide public hospital datasets")
    parser.add_argument("--refresh", action="store_true", help="Re-download raw source files")
    parser.add_argument("--allow-real-phones", action="store_true", help="Do not scrub phone numbers to +1555")
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    RAW_DIR.mkdir(parents=True, exist_ok=True)

    zip_centroids: dict[str, list[float]] = json.loads(ZIP_CENTROIDS_PATH.read_text(encoding="utf-8"))
    print(f"[init] loaded {len(zip_centroids)} ZIP centroids")

    print("[fetch] loading HIFLD Hospitals (STATUS='OPEN')...")
    hifld_feats = fetch_arcgis_all(
        HIFLD_URL,
        "STATUS='OPEN'",
        "OBJECTID,ID,NAME,ADDRESS,CITY,STATE,ZIP,TELEPHONE,TYPE,STATUS,COUNTY,LATITUDE,LONGITUDE,BEDS,TRAUMA,HELIPAD,WEBSITE,OWNER",
        RAW_DIR / "hifld_hospitals.json",
        args.refresh,
    )
    print(f"[fetch] HIFLD open rows: {len(hifld_feats)}")

    print("[fetch] loading CMS Hospital General Information (xubh-q36u)...")
    cms_rows = fetch_cms_rows(args.refresh)
    print(f"[fetch] CMS rows: {len(cms_rows)}")

    print("[fetch] loading FAA ADDS US Heliports (TYPE_CODE='HP')...")
    faa_feats = fetch_arcgis_all(
        FAA_HELIPORT_URL,
        "TYPE_CODE='HP'",
        "OBJECTID,IDENT,NAME,SERVCITY,STATE,PRIVATEUSE,LATITUDE,LONGITUDE",
        RAW_DIR / "faa_heliports.json",
        args.refresh,
    )
    print(f"[fetch] FAA heliport rows: {len(faa_feats)}")

    print("[fetch] loading MN MDH Trauma GeoJSON...")
    mn_feats = fetch_mn_mdh_features(args.refresh)
    print(f"[fetch] MN MDH trauma rows: {len(mn_feats)}")

    nird_rows = load_nird_rows()
    print(f"[fetch] NIRD Excel rows: {len(nird_rows)}")

    # ------------------------------------------------------------------
    # 1. Seed canonical registry with filtered HIFLD open hospitals
    # ------------------------------------------------------------------
    records: list[HospitalRecord] = []
    by_zip: dict[str, list[HospitalRecord]] = defaultdict(list)
    by_state: dict[str, list[HospitalRecord]] = defaultdict(list)
    seen_hifld_ids: set[str] = set()

    def register(rec: HospitalRecord) -> None:
        records.append(rec)
        if rec.zip:
            by_zip[rec.zip].append(rec)
        if rec.state:
            by_state[rec.state].append(rec)

    hifld_skipped_type = 0
    for f in hifld_feats:
        a = f.get("attributes") or {}
        geom = f.get("geometry") or {}
        htype = (clean_str(a.get("TYPE")) or "").upper()
        trauma_tags = parse_hifld_trauma(a.get("TRAUMA"))
        if htype not in ALLOWED_HIFLD_TYPES and not trauma_tags:
            hifld_skipped_type += 1
            continue

        hid = clean_str(a.get("ID")) or str(a.get("OBJECTID"))
        if hid in seen_hifld_ids:
            hid = f"{hid}-{a.get('OBJECTID')}"
        seen_hifld_ids.add(hid)

        name = clean_str(a.get("NAME")) or "Unknown Hospital"
        state = (clean_str(a.get("STATE")) or "").upper() or None
        rec = HospitalRecord(key=f"hifld-{hid}", name=name, state=state)
        rec.hifld_id = hid
        rec.address = clean_str(a.get("ADDRESS"))
        rec.city = clean_str(a.get("CITY"))
        rec.zip = zip5(a.get("ZIP"))
        rec.phone = scrub_phone_e164(a.get("TELEPHONE"), args.allow_real_phones)

        lat = a.get("LATITUDE") if isinstance(a.get("LATITUDE"), (int, float)) else geom.get("y")
        lng = a.get("LONGITUDE") if isinstance(a.get("LONGITUDE"), (int, float)) else geom.get("x")
        if isinstance(lat, (int, float)) and isinstance(lng, (int, float)) and -90 <= lat <= 90 and -180 <= lng <= 180:
            rec.lat = float(lat)
            rec.lng = float(lng)
        elif rec.zip and rec.zip in zip_centroids:
            rec.lat, rec.lng = zip_centroids[rec.zip]

        beds = a.get("BEDS")
        if isinstance(beds, (int, float)) and beds > 0:
            rec.beds_total = int(beds)

        rec.hospital_type = htype.title() if htype else None
        rec.verified_source = "hifld"
        rec.metadata = {
            "county": clean_str(a.get("COUNTY")),
            "owner": clean_str(a.get("OWNER")),
            "website": clean_str(a.get("WEBSITE")),
            "hifld_trauma_raw": clean_str(a.get("TRAUMA")),
            "hifld_helipad_raw": clean_str(a.get("HELIPAD")),
            "geocode_source": "hifld" if isinstance(a.get("LATITUDE"), (int, float)) else "zip_centroid",
        }
        for tag in trauma_tags:
            rec.add_cap(tag, "hifld")
        if htype == "CRITICAL ACCESS":
            rec.add_cap("critical_access", "hifld")
        if htype in {"GENERAL ACUTE CARE", "CRITICAL ACCESS", "CHILDREN"}:
            # Conservative: refined by CMS Emergency Services flag below
            pass
        register(rec)

    print(f"[merge] HIFLD kept {len(records)} hospitals (skipped {hifld_skipped_type} psych/rehab/LTC without trauma)")

    # ------------------------------------------------------------------
    # 2. Merge NIRD 2023 (burn centers + L1/L2 trauma)
    # ------------------------------------------------------------------
    nird_matched = 0
    nird_inserted = 0
    seen_nird_ids: set[str] = set()
    for idx, r in enumerate(nird_rows):
        aha = clean_str(r.get("AHA_ID"))
        if aha:
            nid = f"nird-{aha}"
        else:
            slug = re.sub(r"[^a-z0-9]+", "-", (r.get("HOSPITAL_NAME") or f"row-{idx}").lower()).strip("-")[:32]
            nid = f"nird-{(r.get('STATE') or 'us').lower()}-{slug}"
        if nid in seen_nird_ids:
            nid = f"{nid}-{idx}"
        seen_nird_ids.add(nid)

        name = clean_str(r.get("HOSPITAL_NAME")) or "Unknown"
        state = (clean_str(r.get("STATE")) or "").upper() or None
        addr = clean_str(r.get("ADDRESS"))
        city = clean_str(r.get("CITY"))
        z = zip5(r.get("ZIP_CODE"))
        zloc = zip_centroids.get(z) if z else None
        lat = zloc[0] if zloc else None
        lng = zloc[1] if zloc else None

        match = find_best_match(name, addr, city, state, z, lat, lng, by_zip, by_state)
        if match and match.nird_id is None:
            rec = match
            nird_matched += 1
        else:
            rec = HospitalRecord(key=nid, name=name, state=state)
            rec.address = addr
            rec.city = city
            rec.zip = z
            rec.lat = lat
            rec.lng = lng
            rec.verified_source = "nird_2023"
            rec.metadata["geocode_source"] = "zip_centroid" if zloc else "none"
            register(rec)
            nird_inserted += 1

        rec.nird_id = nid
        if not rec.phone:
            rec.phone = scrub_phone_e164(r.get("PHONE"), args.allow_real_phones)
        if not rec.beds_total and clean_str(r.get("TOTAL_BEDS")):
            try:
                bt = int(float(r["TOTAL_BEDS"]))
                if bt > 0:
                    rec.beds_total = bt
            except ValueError:
                pass
        if clean_str(r.get("BURN_BEDS")):
            try:
                bb = int(float(r["BURN_BEDS"]))
                if bb > 0:
                    rec.beds_burn = bb
            except ValueError:
                pass

        rec.metadata.update({
            "aha_id": aha,
            "county": rec.metadata.get("county") or clean_str(r.get("COUNTY")),
            "acs_verified": clean_str(r.get("ACS_VERIFIED")),
            "aba_verified": clean_str(r.get("ABA_VERIFIED")),
            "tc_state_designated": clean_str(r.get("TC_STATE_DESIGNATED")),
            "bc_state_designated": clean_str(r.get("BC_STATE_DESIGNATED")),
        })

        # NIRD authoritative burn + L1/L2 trauma tags (no fake L1->helipad heuristic!)
        if r.get("BURN_ADULT") == "1" or (r.get("ABA_VERIFIED") or "").lower() == "yes" or (r.get("BC_STATE_DESIGNATED") or "").lower() == "yes":
            rec.add_cap("aba_verified_burn", "nird_2023", overwrite=True)
        if r.get("BURN_PEDS") == "1":
            rec.add_cap("aba_verified_burn", "nird_2023", overwrite=True)
            rec.add_cap("pediatric_burn", "nird_2023", overwrite=True)
        if r.get("ADULT_TRAUMA_L1") == "1":
            rec.add_cap("level_1_trauma", "nird_2023", overwrite=True)
        if r.get("ADULT_TRAUMA_L2") == "1":
            rec.add_cap("level_2_trauma", "nird_2023", overwrite=True)
        if r.get("PEDS_TRAUMA_L1") == "1":
            rec.add_cap("pediatric_trauma_l1", "nird_2023", overwrite=True)
        if r.get("PEDS_TRAUMA_L2") == "1":
            rec.add_cap("pediatric_trauma_l2", "nird_2023", overwrite=True)

        if rec.verified_source == "hifld":
            rec.verified_source = "hifld+nird_2023"

    print(f"[merge] NIRD: matched={nird_matched}, inserted_new={nird_inserted} (total={len(records)})")

    # ------------------------------------------------------------------
    # 3. Merge CMS Hospital General Information (xubh-q36u)
    # ------------------------------------------------------------------
    cms_matched = 0
    cms_inserted = 0
    cms_skipped = 0
    seen_ccns: set[str] = set()
    for r in cms_rows:
        ccn = clean_str(r.get("Facility ID"))
        if not ccn or ccn in seen_ccns:
            continue
        name = clean_str(r.get("Facility Name")) or "Unknown"
        addr = clean_str(r.get("Address"))
        city = clean_str(r.get("City/Town"))
        state = (clean_str(r.get("State")) or "").upper() or None
        z = zip5(r.get("ZIP Code"))
        htype = clean_str(r.get("Hospital Type")) or ""
        emerg = (clean_str(r.get("Emergency Services")) or "").lower() == "yes"
        zloc = zip_centroids.get(z) if z else None
        lat = zloc[0] if zloc else None
        lng = zloc[1] if zloc else None

        match = find_best_match(name, addr, city, state, z, lat, lng, by_zip, by_state)
        if match and match.cms_ccn is None:
            rec = match
            cms_matched += 1
        elif emerg or htype in ALLOWED_CMS_TYPES:
            rec = HospitalRecord(key=f"cms-{ccn}", name=name, state=state)
            rec.address = addr
            rec.city = city
            rec.zip = z
            rec.phone = scrub_phone_e164(r.get("Telephone Number"), args.allow_real_phones)
            rec.lat = lat
            rec.lng = lng
            rec.verified_source = "cms_care_compare"
            rec.metadata["geocode_source"] = "zip_centroid" if zloc else "none"
            register(rec)
            cms_inserted += 1
        else:
            cms_skipped += 1
            continue

        seen_ccns.add(ccn)
        rec.cms_ccn = ccn
        if htype:
            rec.hospital_type = htype
        if not rec.phone:
            rec.phone = scrub_phone_e164(r.get("Telephone Number"), args.allow_real_phones)
        rating = clean_str(r.get("Hospital overall rating"))
        if rating:
            rec.metadata["cms_rating"] = rating
        rec.metadata["cms_ownership"] = clean_str(r.get("Hospital Ownership"))
        rec.metadata["cms_emergency_services"] = emerg

        if emerg:
            rec.add_cap("emergency_department", "cms_care_compare")
        if htype == "Critical Access Hospitals":
            rec.add_cap("critical_access", "cms_care_compare")

    print(f"[merge] CMS: matched={cms_matched}, inserted_new={cms_inserted}, skipped={cms_skipped} (total={len(records)})")

    # ------------------------------------------------------------------
    # 4. Overlay MN MDH Trauma (authoritative Level 1-4 + Peds L1/L2)
    # ------------------------------------------------------------------
    mn_matched = 0
    mn_inserted = 0
    for f in mn_feats:
        p = f.get("properties") or {}
        geom = f.get("geometry") or {}
        coords = geom.get("coordinates") or []
        lng = float(coords[0]) if len(coords) >= 2 else None
        lat = float(coords[1]) if len(coords) >= 2 else None
        name = clean_str(p.get("FacilityName")) or "Unknown"
        addr = clean_str(p.get("Address"))
        city = clean_str(p.get("City"))
        state = (clean_str(p.get("State")) or "MN").upper()
        z = zip5(p.get("Zip"))
        desig = clean_str(p.get("Designation")) or ""

        match = find_best_match(name, addr, city, state, z, lat, lng, by_zip, by_state)
        if match:
            rec = match
            mn_matched += 1
        else:
            rec = HospitalRecord(key=f"mdh-mn-{p.get('id')}", name=name, state=state)
            rec.address = addr
            rec.city = city
            rec.zip = z
            rec.lat = lat
            rec.lng = lng
            rec.phone = scrub_phone_e164(p.get("Phone"), args.allow_real_phones)
            rec.verified_source = "mn_mdh_trauma"
            rec.metadata["geocode_source"] = "mn_mdh"
            register(rec)
            mn_inserted += 1

        rec.metadata["mn_mdh_designation"] = desig
        if lat is not None and lng is not None and rec.metadata.get("geocode_source") == "zip_centroid":
            rec.lat = lat
            rec.lng = lng
            rec.metadata["geocode_source"] = "mn_mdh"

        desig_map = {
            "Level 1": "level_1_trauma",
            "Level 1 Pediatric": "pediatric_trauma_l1",
            "Level 2": "level_2_trauma",
            "Level 2 Pediatric": "pediatric_trauma_l2",
            "Level 3": "level_3_trauma",
            "Level 4": "level_4_trauma",
        }
        tag = desig_map.get(desig)
        if tag:
            rec.add_cap(tag, "mn_mdh_trauma", overwrite=True)
            rec.add_cap("emergency_department", "mn_mdh_trauma")

    print(f"[merge] MN MDH: matched={mn_matched}, inserted_new={mn_inserted} (total={len(records)})")

    # ------------------------------------------------------------------
    # 4b. City-centroid + ZIP3 fallback for any remaining unlocated rows
    # ------------------------------------------------------------------
    city_pts: dict[tuple[str, str], list[tuple[float, float]]] = defaultdict(list)
    zip3_pts: dict[str, list[tuple[float, float]]] = defaultdict(list)
    for zc, (zlat, zlng) in zip_centroids.items():
        zip3_pts[zc[:3]].append((zlat, zlng))
    for rec in records:
        if rec.lat is not None and rec.lng is not None and rec.state and rec.city:
            city_pts[(rec.state, norm_city(rec.city))].append((rec.lat, rec.lng))

    city_filled = 0
    zip3_filled = 0
    for rec in records:
        if rec.lat is not None and rec.lng is not None:
            continue
        pts = city_pts.get((rec.state or "", norm_city(rec.city)))
        if pts:
            rec.lat = sum(p[0] for p in pts) / len(pts)
            rec.lng = sum(p[1] for p in pts) / len(pts)
            rec.metadata["geocode_source"] = "city_centroid"
            city_filled += 1
            continue
        if rec.zip and rec.zip[:3] in zip3_pts:
            zpts = zip3_pts[rec.zip[:3]]
            rec.lat = sum(p[0] for p in zpts) / len(zpts)
            rec.lng = sum(p[1] for p in zpts) / len(zpts)
            rec.metadata["geocode_source"] = "zip3_centroid"
            zip3_filled += 1
    print(f"[geocode] fallback filled: city_centroid={city_filled}, zip3_centroid={zip3_filled}")

    # ------------------------------------------------------------------
    # 5. Spatial join FAA ADDS Heliports (<= 400 m) + HIFLD HELIPAD='Y'
    # ------------------------------------------------------------------
    hp_grid: dict[tuple[int, int], list[tuple[float, float, str, str]]] = defaultdict(list)
    CELL = 0.05
    for f in faa_feats:
        a = f.get("attributes") or {}
        geom = f.get("geometry") or {}
        lng = geom.get("x")
        lat = geom.get("y")
        if not isinstance(lat, (int, float)) or not isinstance(lng, (int, float)):
            continue
        ident = clean_str(a.get("IDENT")) or ""
        hname = clean_str(a.get("NAME")) or ""
        cell = (int(math.floor(lat / CELL)), int(math.floor(lng / CELL)))
        hp_grid[cell].append((float(lat), float(lng), ident, hname))

    faa_hits = 0
    hifld_hp_hits = 0
    for rec in records:
        if rec.lat is not None and rec.lng is not None:
            cy = int(math.floor(rec.lat / CELL))
            cx = int(math.floor(rec.lng / CELL))
            best_hp: tuple[float, str, str] | None = None
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    for hlat, hlng, ident, hname in hp_grid.get((cy + dy, cx + dx), ()):
                        d = haversine_meters(rec.lat, rec.lng, hlat, hlng)
                        if d <= 400.0 and (best_hp is None or d < best_hp[0]):
                            best_hp = (d, ident, hname)
            if best_hp:
                rec.add_cap("hems_landing_zone", "faa_adds_nasr", overwrite=True)
                rec.metadata["faa_heliport"] = {
                    "ident": best_hp[1],
                    "name": best_hp[2],
                    "distance_m": round(best_hp[0], 1),
                }
                faa_hits += 1
                continue
        if rec.metadata.get("hifld_helipad_raw") == "Y":
            rec.add_cap("hems_landing_zone", "hifld")
            hifld_hp_hits += 1

    print(f"[merge] Helipads: FAA<=400m={faa_hits}, HIFLD_fallback={hifld_hp_hits}")

    # ------------------------------------------------------------------
    # 6. Serialize & report
    # ------------------------------------------------------------------
    out_rows = []
    unlocated = 0
    cap_counts: Counter[str] = Counter()
    state_counts: Counter[str] = Counter()
    for rec in records:
        if rec.lat is None or rec.lng is None:
            unlocated += 1
        if rec.state:
            state_counts[rec.state] += 1
        for tag in rec.capabilities:
            cap_counts[tag] += 1
        out_rows.append({
            "key": rec.key,
            "nird_id": rec.nird_id,
            "cms_ccn": rec.cms_ccn,
            "hifld_id": rec.hifld_id,
            "name": rec.name,
            "address": rec.address,
            "city": rec.city,
            "state": rec.state,
            "zip": rec.zip,
            "phone": rec.phone,
            "lat": rec.lat,
            "lng": rec.lng,
            "beds_total": rec.beds_total,
            "beds_burn": rec.beds_burn,
            "hospital_type": rec.hospital_type,
            "verified_source": rec.verified_source,
            "metadata": rec.metadata,
            "capabilities": [
                {"tag": tag, "verified_source": src}
                for tag, src in sorted(rec.capabilities.items())
            ],
        })

    OUT_JSON.write_text(json.dumps(out_rows), encoding="utf-8")
    print(f"\n[done] wrote {len(out_rows)} hospitals to {OUT_JSON}")
    print(f"[stats] geocoded: {len(out_rows) - unlocated}/{len(out_rows)} (unlocated={unlocated})")
    print(f"[stats] key states -> WY={state_counts['WY']}, MN={state_counts['MN']}, NM={state_counts['NM']}, MT={state_counts['MT']}, SD={state_counts['SD']}, AK={state_counts['AK']}")
    print("[stats] capabilities:")
    for tag, cnt in sorted(cap_counts.items(), key=lambda x: -x[1]):
        print(f"  {tag:24s} {cnt}")


if __name__ == "__main__":
    main()
