import type { FacilityFilterKey, PrimaryTier, TierPreset } from "./types";

export const TIER_META: Record<
  PrimaryTier,
  { label: string; short: string; color: string; radius: number; rank: number }
> = {
  burn: { label: "Burn Center", short: "Burn", color: "#E85D04", radius: 6.5, rank: 5 },
  l1: { label: "Level 1 Trauma", short: "L1", color: "#EF4444", radius: 5.5, rank: 4 },
  l2: { label: "Level 2 Trauma", short: "L2", color: "#F59E0B", radius: 4.8, rank: 3 },
  l3: { label: "Level 3 Trauma", short: "L3", color: "#EAB308", radius: 4.2, rank: 2 },
  l4_l5: { label: "Level 4 / 5 Trauma", short: "L4/5", color: "#38BDF8", radius: 3.5, rank: 1 },
  ed_other: { label: "Community ED / CAH", short: "ED", color: "#64748B", radius: 2.6, rank: 0 },
};

export const FILTER_OPTIONS: Array<{
  key: FacilityFilterKey;
  label: string;
  color: string;
}> = [
  { key: "burn", label: "Burn Center", color: "#E85D04" },
  { key: "peds_burn", label: "Pediatric Burn", color: "#FB923C" },
  { key: "l1", label: "Level 1 Trauma", color: "#EF4444" },
  { key: "l2", label: "Level 2 Trauma", color: "#F59E0B" },
  { key: "l3", label: "Level 3 Trauma", color: "#EAB308" },
  { key: "l4", label: "Level 4 Trauma", color: "#38BDF8" },
  { key: "l5", label: "Level 5 Trauma", color: "#818CF8" },
  { key: "peds_trauma", label: "Peds Trauma", color: "#F472B6" },
  { key: "ed", label: "Community ED", color: "#64748B" },
  { key: "cah", label: "Critical Access", color: "#94A3B8" },
];

export const PRESET_FILTERS: Record<TierPreset, FacilityFilterKey[]> = {
  trauma_burn: ["burn", "peds_burn", "l1", "l2", "l3", "l4", "l5", "peds_trauma"],
  all: ["burn", "peds_burn", "l1", "l2", "l3", "l4", "l5", "peds_trauma", "ed", "cah"],
  burn_only: ["burn", "peds_burn"],
  l1_l2: ["l1", "l2", "peds_trauma"],
};

const TRAUMA_OR_BURN_TAGS = new Set([
  "aba_verified_burn",
  "pediatric_burn",
  "level_1_trauma",
  "level_2_trauma",
  "level_3_trauma",
  "level_4_trauma",
  "level_5_trauma",
  "pediatric_trauma_l1",
  "pediatric_trauma_l2",
  "pediatric_trauma_l3",
]);

export function hasTraumaOrBurn(caps: string[]): boolean {
  for (const c of caps) {
    if (TRAUMA_OR_BURN_TAGS.has(c)) return true;
  }
  return false;
}

export function primaryTierFor(caps: string[]): PrimaryTier {
  const s = new Set(caps);
  if (s.has("aba_verified_burn") || s.has("pediatric_burn")) return "burn";
  if (s.has("level_1_trauma") || s.has("pediatric_trauma_l1")) return "l1";
  if (s.has("level_2_trauma") || s.has("pediatric_trauma_l2")) return "l2";
  if (s.has("level_3_trauma") || s.has("pediatric_trauma_l3")) return "l3";
  if (s.has("level_4_trauma") || s.has("level_5_trauma")) return "l4_l5";
  return "ed_other";
}

export function matchesSingleFilter(caps: string[], key: FacilityFilterKey): boolean {
  const s = new Set(caps);
  switch (key) {
    case "burn":
      return s.has("aba_verified_burn");
    case "peds_burn":
      return s.has("pediatric_burn");
    case "l1":
      return s.has("level_1_trauma");
    case "l2":
      return s.has("level_2_trauma");
    case "l3":
      return s.has("level_3_trauma");
    case "l4":
      return s.has("level_4_trauma");
    case "l5":
      return s.has("level_5_trauma");
    case "peds_trauma":
      return (
        s.has("pediatric_trauma_l1") ||
        s.has("pediatric_trauma_l2") ||
        s.has("pediatric_trauma_l3")
      );
    case "cah":
      return s.has("critical_access");
    case "ed":
      return !hasTraumaOrBurn(caps) && (s.has("emergency_department") || !s.has("critical_access"));
  }
}

export function matchesFacilityFilters(
  caps: string[],
  activeFilters: Set<FacilityFilterKey>,
  hemsOnly: boolean,
): boolean {
  if (hemsOnly && !caps.includes("hems_landing_zone")) return false;
  if (activeFilters.size === 0) return false;
  for (const key of activeFilters) {
    if (matchesSingleFilter(caps, key)) return true;
  }
  return false;
}

export const CAP_LABEL: Record<string, string> = {
  aba_verified_burn: "ABA Burn",
  pediatric_burn: "Peds Burn",
  level_1_trauma: "Level 1 Trauma",
  level_2_trauma: "Level 2 Trauma",
  level_3_trauma: "Level 3 Trauma",
  level_4_trauma: "Level 4 Trauma",
  level_5_trauma: "Level 5 Trauma",
  pediatric_trauma_l1: "Peds L1 Trauma",
  pediatric_trauma_l2: "Peds L2 Trauma",
  pediatric_trauma_l3: "Peds L3 Trauma",
  comprehensive_stroke: "Comprehensive Stroke",
  primary_stroke: "Primary Stroke",
  stemi_receiving: "STEMI Receiving",
  hems_landing_zone: "HEMS Helipad",
  emergency_department: "Emergency Dept",
  critical_access: "Critical Access",
};

export const US_STATE_NAMES: Record<string, string> = {
  AL: "Alabama",
  AK: "Alaska",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DE: "Delaware",
  DC: "District of Columbia",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  IA: "Iowa",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  ME: "Maine",
  MD: "Maryland",
  MA: "Massachusetts",
  MI: "Michigan",
  MN: "Minnesota",
  MS: "Mississippi",
  MO: "Missouri",
  MT: "Montana",
  NE: "Nebraska",
  NV: "Nevada",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NY: "New York",
  NC: "North Carolina",
  ND: "North Dakota",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VT: "Vermont",
  VA: "Virginia",
  WA: "Washington",
  WV: "West Virginia",
  WI: "Wisconsin",
  WY: "Wyoming",
  PR: "Puerto Rico",
  VI: "U.S. Virgin Islands",
  GU: "Guam",
  AS: "American Samoa",
  MP: "Northern Mariana Islands",
};
