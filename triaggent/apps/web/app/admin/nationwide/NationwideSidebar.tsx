"use client";

import { useMemo } from "react";
import { BEI_GRADIENT } from "../minnesota/bei-colors";
import type { MapLayerKey } from "../minnesota/MinnesotaMap";
import {
  FILTER_OPTIONS,
  matchesSingleFilter,
  PRESET_FILTERS,
  primaryTierFor,
  TIER_META,
  US_STATE_NAMES,
} from "./tiers";
import type { CompactFacility, FacilityFilterKey, TierPreset } from "./types";

interface Props {
  allFacilities: CompactFacility[];
  visibleFacilities: CompactFacility[];
  selectedState: string;
  onSelectState: (st: string) => void;
  activeFilters: Set<FacilityFilterKey>;
  onToggleFilter: (key: FacilityFilterKey) => void;
  onApplyPreset: (preset: TierPreset) => void;
  hemsOnly: boolean;
  onToggleHemsOnly: (v: boolean) => void;
  showPatients: boolean;
  onToggleShowPatients: (v: boolean) => void;
  activePatientsCount: number;
  mnHeatmapLayer: MapLayerKey;
  onMnHeatmapLayerChange: (layer: MapLayerKey) => void;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  onFocusFacility: (id: string) => void;
  onOpenMinnesota: () => void;
}

const MN_LAYER_OPTIONS: Array<{ value: MapLayerKey; label: string }> = [
  { value: "bei", label: "MN: BEI Composite (Default)" },
  { value: "t_score", label: "MN: Travel Burden" },
  { value: "s_score", label: "MN: Supply Scarcity" },
  { value: "p_score", label: "MN: Pediatric Gap" },
  { value: "c_score", label: "MN: Capacity Scarcity" },
  { value: "svi_overall", label: "MN: Social Vulnerability (SVI)" },
  { value: "is_rural", label: "MN: Rural / Urban" },
  { value: "off", label: "MN Heatmap: Off" },
];

export function NationwideSidebar({
  allFacilities,
  visibleFacilities,
  selectedState,
  onSelectState,
  activeFilters,
  onToggleFilter,
  onApplyPreset,
  hemsOnly,
  onToggleHemsOnly,
  showPatients,
  onToggleShowPatients,
  activePatientsCount,
  mnHeatmapLayer,
  onMnHeatmapLayerChange,
  searchQuery,
  onSearchQueryChange,
  onFocusFacility,
  onOpenMinnesota,
}: Props) {
  const stateOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of allFacilities) {
      if (!f.s) continue;
      counts.set(f.s, (counts.get(f.s) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([code, count]) => ({
        code,
        name: US_STATE_NAMES[code] ?? code,
        count,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [allFacilities]);

  const scopedFacilities = useMemo(
    () => (selectedState === "ALL" ? allFacilities : allFacilities.filter((f) => f.s === selectedState)),
    [allFacilities, selectedState],
  );

  const filterCounts = useMemo(() => {
    const counts: Record<FacilityFilterKey, number> = {
      burn: 0,
      peds_burn: 0,
      l1: 0,
      l2: 0,
      l3: 0,
      l4: 0,
      l5: 0,
      peds_trauma: 0,
      ed: 0,
      cah: 0,
    };
    let hems = 0;
    for (const f of scopedFacilities) {
      if (f.caps.includes("hems_landing_zone")) hems++;
      for (const opt of FILTER_OPTIONS) {
        if (matchesSingleFilter(f.caps, opt.key)) {
          counts[opt.key]++;
        }
      }
    }
    return { counts, hems };
  }, [scopedFacilities]);

  const directoryList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const pool = q
      ? visibleFacilities.filter(
          (f) =>
            f.n.toLowerCase().includes(q) ||
            (f.c ?? "").toLowerCase().includes(q) ||
            (f.s ?? "").toLowerCase().includes(q),
        )
      : visibleFacilities;

    return [...pool]
      .sort((a, b) => {
        const ra = TIER_META[primaryTierFor(a.caps)].rank;
        const rb = TIER_META[primaryTierFor(b.caps)].rank;
        if (rb !== ra) return rb - ra;
        return a.n.localeCompare(b.n);
      })
      .slice(0, 30);
  }, [visibleFacilities, searchQuery]);

  const isPresetActive = (preset: TierPreset) => {
    const target = PRESET_FILTERS[preset];
    return target.length === activeFilters.size && target.every((k) => activeFilters.has(k));
  };

  return (
    <aside className="h-full w-full shrink-0 overflow-y-auto border-l border-slate-800 bg-slate-950 text-slate-200 md:w-[360px]">
      <div className="border-b border-slate-800 px-5 py-4">
        <h3 className="text-sm font-semibold text-white">Nationwide Trauma &amp; Burn Ops</h3>
        <p className="mt-0.5 text-xs text-slate-400">
          Showing <b className="text-slate-200">{visibleFacilities.length.toLocaleString()}</b> of{" "}
          {scopedFacilities.length.toLocaleString()} facilities &middot; {stateOptions.length} regions
        </p>
      </div>

      {/* State / Region Focus */}
      <section className="border-b border-slate-800 px-5 py-3.5">
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Region / State
          </h4>
          <button
            type="button"
            onClick={onOpenMinnesota}
            className="text-[11px] font-medium text-amber-400 hover:text-amber-300"
          >
            Open MN Detailed Ops &rarr;
          </button>
        </div>
        <select
          value={selectedState}
          onChange={(e) => onSelectState(e.target.value)}
          className="w-full rounded border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-burn-400 focus:outline-none focus:ring-1 focus:ring-burn-400"
        >
          <option value="ALL">All US States &amp; Territories ({allFacilities.length.toLocaleString()})</option>
          {stateOptions.map((st) => (
            <option key={st.code} value={st.code}>
              {st.name} ({st.code}) &mdash; {st.count}
            </option>
          ))}
        </select>
      </section>

      {/* Minnesota Detailed Heatmap Overlay */}
      <section className="border-b border-slate-800 px-5 py-3.5">
        <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Detailed Regional Heatmap
        </h4>
        <select
          value={mnHeatmapLayer}
          onChange={(e) => onMnHeatmapLayerChange(e.target.value as MapLayerKey)}
          className="w-full rounded border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-burn-400 focus:outline-none focus:ring-1 focus:ring-burn-400"
        >
          {MN_LAYER_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        {mnHeatmapLayer !== "off" && (
          <div className="mt-2">
            <div
              className="h-2 w-full rounded"
              style={{
                background:
                  mnHeatmapLayer === "is_rural"
                    ? "linear-gradient(to right,#457B9D,#D62828)"
                    : BEI_GRADIENT,
              }}
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-500">
              <span>{mnHeatmapLayer === "is_rural" ? "Urban" : "0 — Low burden"}</span>
              <span>{mnHeatmapLayer === "is_rural" ? "Rural" : "100 — Critical"}</span>
            </div>
          </div>
        )}
        <p className="mt-2 text-[11px] leading-snug text-slate-500">
          Census-tract BEI heatmap is currently available for Minnesota; all other states display
          verified trauma, burn, ED, and helipad coverage.
        </p>
      </section>

      {/* Trauma & Capability Filters */}
      <section className="border-b border-slate-800 px-5 py-3.5">
        <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Trauma &amp; Burn Levels
        </h4>

        <div className="mb-2.5 flex flex-wrap gap-1">
          {(
            [
              ["trauma_burn", "Trauma & Burn"],
              ["all", "All Hospitals"],
              ["burn_only", "Burn Only"],
              ["l1_l2", "L1 & L2"],
            ] as Array<[TierPreset, string]>
          ).map(([preset, label]) => (
            <button
              key={preset}
              type="button"
              onClick={() => onApplyPreset(preset)}
              className={`rounded px-2 py-1 text-[10px] font-semibold transition ${
                isPresetActive(preset)
                  ? "bg-burn-700 text-white"
                  : "bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {FILTER_OPTIONS.map((opt) => {
            const active = activeFilters.has(opt.key);
            const cnt = filterCounts.counts[opt.key];
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => onToggleFilter(opt.key)}
                className={`flex items-center justify-between rounded border px-2 py-1.5 text-left text-[11px] transition ${
                  active
                    ? "border-slate-600 bg-slate-800/90 text-white"
                    : "border-slate-800/80 bg-slate-900/60 text-slate-500 hover:border-slate-700 hover:text-slate-300"
                }`}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: opt.color, opacity: active ? 1 : 0.35 }}
                  />
                  <span className="truncate">{opt.label}</span>
                </span>
                <span className="ml-1 shrink-0 text-[10px] tabular-nums text-slate-400">
                  {cnt}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-3 space-y-1.5">
          <label className="flex cursor-pointer items-center justify-between text-xs text-slate-300">
            <span className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={hemsOnly}
                onChange={(e) => onToggleHemsOnly(e.target.checked)}
                className="h-3.5 w-3.5 accent-orange-500"
              />
              HEMS Helipad only
            </span>
            <span className="text-[11px] tabular-nums text-slate-500">{filterCounts.hems}</span>
          </label>
          <label className="flex cursor-pointer items-center justify-between text-xs text-slate-300">
            <span className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={showPatients}
                onChange={(e) => onToggleShowPatients(e.target.checked)}
                className="h-3.5 w-3.5 accent-orange-500"
              />
              Show active patients
            </span>
            <span className="text-[11px] tabular-nums text-slate-500">{activePatientsCount}</span>
          </label>
        </div>
      </section>

      {/* Facility Search & Directory */}
      <section className="px-5 py-3.5">
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Facility Directory
          </h4>
          <span className="text-[10px] text-slate-500">Top {directoryList.length}</span>
        </div>
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchQueryChange(e.target.value)}
          placeholder="Search hospital, city, or state…"
          className="mb-2.5 w-full rounded border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-600 focus:border-burn-400 focus:outline-none focus:ring-1 focus:ring-burn-400"
        />
        {directoryList.length === 0 ? (
          <p className="text-xs text-slate-500">No hospitals match the current filters.</p>
        ) : (
          <ul className="space-y-1">
            {directoryList.map((f) => {
              const tier = primaryTierFor(f.caps);
              const meta = TIER_META[tier];
              const hasHeli = f.caps.includes("hems_landing_zone");
              return (
                <li key={f.id}>
                  <button
                    type="button"
                    onClick={() => onFocusFacility(f.id)}
                    className="w-full rounded border border-slate-800/80 bg-slate-900/70 px-2.5 py-1.5 text-left text-xs transition hover:border-slate-600 hover:bg-slate-800"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium leading-snug text-slate-200">{f.n}</span>
                      <span
                        className="shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold text-slate-950"
                        style={{ backgroundColor: meta.color }}
                      >
                        {meta.short}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-500">
                      <span>
                        {[f.c, f.s].filter(Boolean).join(", ")}
                        {f.bt != null ? ` · ${f.bt} beds` : ""}
                      </span>
                      {hasHeli && <span className="text-sky-400">HEMS</span>}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </aside>
  );
}
