import type { ClinicalGraphEdge } from "@triaggent/clinical-rag/types";

export const DARK = {
  bg: "#0b0f14",
  bar: "#11161d",
  panel: "rgba(19, 24, 32, 0.95)",
  raised: "#181f2a",
  hover: "#202936",
  line: "#26303d",
  lineSoft: "#1d2430",
  ink: "#eef2f6",
  ink2: "#b4bcc5",
  muted: "#838d97",
  lit: "#ffe9b8",
  onInk: "#0b0f14",
} as const;

export interface GraphPalette {
  bg: string;
  dot: string;
  panel: string;
  line: string;
  ink: string;
  ink2: string;
  muted: string;
  lit: string;
  glowFocus: string;
  glowHighlight: string;
  pillBg: string;
}

export const DARK_GRAPH: GraphPalette = {
  bg: "#0b0f14",
  dot: "rgba(255, 255, 255, 0.04)",
  panel: "rgba(19, 24, 32, 0.95)",
  line: "#26303d",
  ink: "#eef2f6",
  ink2: "#b4bcc5",
  muted: "#838d97",
  lit: "#ffe9b8",
  glowFocus: "rgba(233, 236, 240, 0.26)",
  glowHighlight: "rgba(255, 233, 184, 0.28)",
  pillBg: "rgba(15, 20, 27, 0.92)",
};

export const LIGHT_GRAPH: GraphPalette = {
  bg: "#F4F6FA",
  dot: "rgba(15, 32, 49, 0.085)",
  panel: "rgba(255, 255, 255, 0.96)",
  line: "#CBD5E1",
  ink: "#0B1B2D",
  ink2: "#334155",
  muted: "#64748B",
  lit: "#EA580C",
  glowFocus: "rgba(37, 99, 235, 0.20)",
  glowHighlight: "rgba(234, 88, 12, 0.22)",
  pillBg: "rgba(255, 255, 255, 0.94)",
};

export function getGraphPalette(theme: "light" | "dark"): GraphPalette {
  return theme === "dark" ? DARK_GRAPH : LIGHT_GRAPH;
}

const COLLECTION_ACRONYMS = new Set([
  "ABA",
  "MDH",
  "CHEMM",
  "EMTALA",
  "JTS",
  "DOD",
  "HHS",
  "CMS",
  "EMS",
  "MN",
  "PFC",
  "CPG",
  "GV100",
]);

export function formatCollectionLabel(collection: string): string {
  return collection
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => {
      const upper = part.toUpperCase();
      if (COLLECTION_ACRONYMS.has(upper)) return upper === "DOD" ? "DoD" : upper;
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join(" ");
}

export type NodeShape = "diamond" | "square" | "circle";
export type NodeGroup = "alert" | "action" | "rule" | "concept";

export interface NodeTypeMeta {
  label: string;
  short: string;
  color: string;
  shape: NodeShape;
  group: NodeGroup;
}

export const NODE_META: Record<string, NodeTypeMeta> = {
  contraindication: {
    label: "Contraindication",
    short: "Do Not Do",
    color: "#ef4444",
    shape: "diamond",
    group: "alert",
  },
  red_flag: {
    label: "Red Flag",
    short: "Red Flag",
    color: "#f97316",
    shape: "diamond",
    group: "alert",
  },
  stabilization_procedure: {
    label: "Stabilization Procedure",
    short: "Procedure",
    color: "#199e70",
    shape: "square",
    group: "action",
  },
  antidote_or_agent: {
    label: "Antidote / Agent",
    short: "Antidote",
    color: "#10b981",
    shape: "square",
    group: "action",
  },
  referral_criterion: {
    label: "Referral Criterion",
    short: "Referral",
    color: "#3987e5",
    shape: "square",
    group: "rule",
  },
  threshold_or_formula: {
    label: "Threshold / Formula",
    short: "Formula",
    color: "#60a5fa",
    shape: "square",
    group: "rule",
  },
  transfer_requirement: {
    label: "Transfer Requirement",
    short: "Transfer Req",
    color: "#6ba9ed",
    shape: "square",
    group: "rule",
  },
  burn_mechanism: {
    label: "Burn Mechanism",
    short: "Mechanism",
    color: "#e8ab68",
    shape: "circle",
    group: "concept",
  },
  population: {
    label: "Population",
    short: "Population",
    color: "#d98b26",
    shape: "circle",
    group: "concept",
  },
  clinical_finding: {
    label: "Clinical Finding",
    short: "Finding",
    color: "#9aa5b7",
    shape: "circle",
    group: "concept",
  },
  anatomic_site: {
    label: "Anatomic Site",
    short: "Anatomy",
    color: "#7c8b9e",
    shape: "circle",
    group: "concept",
  },
  hospital_capability: {
    label: "Hospital Capability",
    short: "Capability",
    color: "#9085e9",
    shape: "circle",
    group: "concept",
  },
};

export const DEFAULT_NODE_META: NodeTypeMeta = {
  label: "Clinical Concept",
  short: "Concept",
  color: "#9aa5b7",
  shape: "circle",
  group: "concept",
};

export function getNodeMeta(type: string): NodeTypeMeta {
  return NODE_META[type] ?? DEFAULT_NODE_META;
}

export const NODE_COLOR: Record<string, string> = Object.fromEntries(
  Object.entries(NODE_META).map(([k, v]) => [k, v.color]),
);

export type EdgeGroup = "contraindication" | "red_flag" | "action" | "referral" | "other";

export interface EdgeRelationMeta {
  color: string;
  dash?: number[];
  label: string;
  group: EdgeGroup;
  priority: number;
}

export const EDGE_META: Record<string, EdgeRelationMeta> = {
  do_not_do: {
    color: "#ef4444",
    dash: [5, 4],
    label: "Contraindicated / Do Not Do",
    group: "contraindication",
    priority: 1,
  },
  contraindicated_in: {
    color: "#ef4444",
    dash: [5, 4],
    label: "Contraindicated In",
    group: "contraindication",
    priority: 1,
  },
  warns_red_flag: {
    color: "#f97316",
    label: "Warns Red Flag",
    group: "red_flag",
    priority: 2,
  },
  antidote_for: {
    color: "#199e70",
    label: "Antidote For",
    group: "action",
    priority: 3,
  },
  indicates_stabilization: {
    color: "#199e70",
    label: "Indicates Stabilization",
    group: "action",
    priority: 3,
  },
  triggers_referral: {
    color: "#3987e5",
    label: "Triggers Referral",
    group: "referral",
    priority: 4,
  },
  staged_before: {
    color: "#3987e5",
    label: "Staged Before",
    group: "referral",
    priority: 4,
  },
};

export const DEFAULT_EDGE_META: EdgeRelationMeta = {
  color: "#7f8c9a",
  label: "Clinical Relation",
  group: "other",
  priority: 5,
};

export function getEdgeMeta(relation: string): EdgeRelationMeta {
  return EDGE_META[relation] ?? DEFAULT_EDGE_META;
}

export const edgeKeyOf = (e: Pick<ClinicalGraphEdge, "source" | "relation" | "target">): string =>
  `${e.source}|${e.relation}|${e.target}`;

export function formatTierShort(tier: string): string {
  switch (tier) {
    case "1_mandatory_standard":
      return "T1 Mandatory";
    case "2_clinical_practice_guideline":
      return "T2 CPG";
    case "3_regional_protocol_order_set":
      return "T3 Regional";
    case "4_peer_reviewed_reference":
      return "T4 Peer-Rev";
    case "5_product_rule":
      return "T5 Rule";
    default:
      return tier.replaceAll("_", " ");
  }
}

export const EDGE_GROUP_LABEL: Record<EdgeGroup, string> = {
  contraindication: "Contraindications & Cautions",
  red_flag: "Airway & Systemic Red Flags",
  action: "Stabilization & Antidotes",
  referral: "Referral & Transfer Rules",
  other: "Related Clinical Links",
};

export const STARTER_AGENT_QUERIES = [
  "What is the antidote for hydrofluoric acid burns?",
  "When should an adult burn patient be transferred to a burn center?",
  "What should never be applied to a fresh burn?",
  "Signs of inhalation injury that require early intubation",
  "How do you calculate Parkland fluid resuscitation?",
  "Electrical injury monitoring after high-voltage exposure",
];

export const QUICK_PATH_PRESETS = [
  { from: "hydrofluoric acid", to: "calcium gluconate", label: "HF acid → Calcium gluconate" },
  { from: "inhalation injury", to: "intubation", label: "Inhalation → Intubation" },
  { from: "circumferential burn", to: "escharotomy", label: "Circumferential → Escharotomy" },
];

export const CURATED_HUB_QUERIES = [
  "hydrofluoric acid",
  "inhalation injury",
  "Parkland formula",
  "escharotomy",
  "burn center referral",
  "carbon monoxide",
];
