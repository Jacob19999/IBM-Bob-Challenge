export interface CompactFacility {
  id: string;
  n: string;
  c?: string;
  s?: string;
  lat: number;
  lng: number;
  bt?: number;
  bb?: number;
  ht?: string;
  vs?: string;
  ba?: number;
  cs?: string;
  caps: string[];
}

export type FacilityFilterKey =
  | "burn"
  | "peds_burn"
  | "l1"
  | "l2"
  | "l3"
  | "l4"
  | "l5"
  | "peds_trauma"
  | "ed"
  | "cah";

export type TierPreset = "trauma_burn" | "all" | "burn_only" | "l1_l2";

export type PrimaryTier = "burn" | "l1" | "l2" | "l3" | "l4_l5" | "ed_other";
