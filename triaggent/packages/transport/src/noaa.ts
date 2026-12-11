// NOAA METAR weather gating.
// Source: aviationweather.gov public API. Keyless.
//
// HEMS VFR minimums (FAR Part 135.609 / Air Ambulance NVG OpSpec): the two
// broadly-used cut-offs we apply here are ceiling ≥ 500 ft AGL and visibility
// ≥ 1 statute mile (daytime rotor-craft VFR). Real ops use more nuanced
// day/night + pilot IFR-certified tables; this is the safe conservative
// filter for the routing engine's "is air even possible?" gate.

const DEFAULT_BASE = "https://aviationweather.gov/api/data/metar";

export interface MetarSnapshot {
  station: string | null;
  observedAt: string | null;
  ceilingFt: number | null;     // ft AGL
  visibilityMi: number | null;  // statute miles
  visibilityBelowReported?: boolean;
  windKnots: number | null;
  rawText: string | null;
}

interface AwcMetar {
  icaoId?: string;
  reportTime?: string;
  visib?: number | string;      // statute miles
  wspd?: number;                // knots
  clouds?: Array<{ cover?: string; base?: number }>;
  rawOb?: string;
}

function parseCeiling(clouds: AwcMetar["clouds"] | undefined): number | null {
  const bases = (clouds ?? [])
    .filter((cloud) => /^(BKN|OVC|VV|OVX)$/.test(cloud.cover ?? ""))
    .map((cloud) => cloud.base)
    .filter((base): base is number => typeof base === "number" && Number.isFinite(base) && base >= 0);
  return bases.length ? Math.min(...bases) : null;
}

function parseVis(v: number | string | undefined): Pick<MetarSnapshot, "visibilityMi" | "visibilityBelowReported"> {
  if (typeof v === "number") return { visibilityMi: Number.isFinite(v) && v >= 0 ? v : null };
  const input = v?.trim().toUpperCase().replace(/SM$/, "").trim() ?? "";
  const range = /^[MP]/.test(input) ? input.charAt(0) : "";
  const value = input.slice(range.length);
  const fraction = value.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/);
  const miles = fraction && Number(fraction[3]) > 0
    ? Number(fraction[1] ?? 0) + Number(fraction[2]) / Number(fraction[3])
    : /^(?:\d+(?:\.\d*)?|\.\d+)\+?$/.test(value)
      ? Number(value.replace(/\+$/, ""))
      : null;
  return { visibilityMi: miles, ...(miles !== null && range === "M" ? { visibilityBelowReported: true } : {}) };
}

export async function nearestMetar(
  lat: number,
  lng: number,
  { radiusNm = 30, baseUrl = process.env.NOAA_METAR_BASE ?? DEFAULT_BASE }: { radiusNm?: number; baseUrl?: string } = {},
): Promise<MetarSnapshot | null> {
  // Bounding box ±(radiusNm / 60) degrees is close enough for a coarse filter.
  const delta = radiusNm / 60;
  const bbox = `${(lat - delta).toFixed(3)},${(lng - delta).toFixed(3)},${(lat + delta).toFixed(3)},${(lng + delta).toFixed(3)}`;
  const url = `${baseUrl}?bbox=${bbox}&format=json&taf=false&hours=2`;
  const res = await fetch(url, { signal: AbortSignal.timeout(3500) });
  if (!res.ok || res.status === 204) return null;
  const list = (await res.json()) as AwcMetar[];
  if (!Array.isArray(list) || !list.length) return null;
  // Pick the most recent.
  const latest = list.sort((a, b) => (b.reportTime ?? "").localeCompare(a.reportTime ?? ""))[0]!;
  return {
    station: latest.icaoId ?? null,
    observedAt: latest.reportTime ?? null,
    ceilingFt: parseCeiling(latest.clouds),
    ...parseVis(latest.visib),
    windKnots: latest.wspd ?? null,
    rawText: latest.rawOb ?? null,
  };
}

function belowVisibilityMinimum(m: MetarSnapshot, minimum: number): boolean {
  return m.visibilityMi !== null &&
    (m.visibilityMi < minimum || (m.visibilityMi === minimum && m.visibilityBelowReported === true));
}

export function meetsHemsMinimums(m: MetarSnapshot | null): boolean {
  if (!m) return true;  // absence of data is not proof of weather — don't gate on unknown
  if (m.ceilingFt !== null && m.ceilingFt < 500) return false;
  if (belowVisibilityMinimum(m, 1)) return false;
  return true;
}

// Fixed-wing IFR air-ambulance minimums (Part 135 instrument approach / extreme
// surface wind cutoffs). More resilient than rotor-wing VFR, only gated on
// severe low-IFR conditions or extreme surface winds.
export function meetsFixedWingMinimums(m: MetarSnapshot | null): boolean {
  if (!m) return true;  // absence of data is not proof of weather — don't gate on unknown
  if (m.ceilingFt !== null && m.ceilingFt < 200) return false;
  if (belowVisibilityMinimum(m, 0.5)) return false;
  if (m.windKnots !== null && m.windKnots >= 45) return false;
  return true;
}
