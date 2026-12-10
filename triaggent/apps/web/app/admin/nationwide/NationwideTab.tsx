"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MapLayerKey } from "../minnesota/MinnesotaMap";
import type { LivePatient } from "../minnesota/types";
import { NationwideMap } from "./NationwideMap";
import { NationwideSidebar } from "./NationwideSidebar";
import { matchesFacilityFilters, PRESET_FILTERS } from "./tiers";
import type { CompactFacility, FacilityFilterKey, TierPreset } from "./types";

const PATIENTS_POLL_MS = 15_000;

export function NationwideTab({ onOpenMinnesota }: { onOpenMinnesota: () => void }) {
  const [allFacilities, setAllFacilities] = useState<CompactFacility[]>([]);
  const [activePatients, setActivePatients] = useState<LivePatient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedState, setSelectedState] = useState<string>("ALL");
  const [activeFilters, setActiveFilters] = useState<Set<FacilityFilterKey>>(
    () => new Set(PRESET_FILTERS.trauma_burn),
  );
  const [hemsOnly, setHemsOnly] = useState(false);
  const [showPatients, setShowPatients] = useState(true);
  const [mnHeatmapLayer, setMnHeatmapLayer] = useState<MapLayerKey>("bei");
  const [searchQuery, setSearchQuery] = useState("");
  const [focusedFacilityId, setFocusedFacilityId] = useState<string | null>(null);
  const [focusSeq, setFocusSeq] = useState(0);

  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchFacilities = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/nationwide/facilities");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { facilities: CompactFacility[] };
      setAllFacilities(json.facilities ?? []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchPatients = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/nationwide/patients", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { activePatients: LivePatient[] };
      setActivePatients(json.activePatients ?? []);
    } catch {
      /* non-critical */
    }
  }, []);

  useEffect(() => {
    fetchFacilities();
    fetchPatients();
  }, [fetchFacilities, fetchPatients]);

  useEffect(() => {
    function tick() {
      fetchPatients();
      pollRef.current = setTimeout(tick, PATIENTS_POLL_MS);
    }
    pollRef.current = setTimeout(tick, PATIENTS_POLL_MS);
    return () => {
      if (pollRef.current) clearTimeout(pollRef.current);
    };
  }, [fetchPatients]);

  const toggleFilter = useCallback((key: FacilityFilterKey) => {
    setActiveFilters((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const applyPreset = useCallback((preset: TierPreset) => {
    setActiveFilters(new Set(PRESET_FILTERS[preset]));
  }, []);

  const handleFocusFacility = useCallback((id: string) => {
    setFocusedFacilityId(id);
    setFocusSeq((n) => n + 1);
  }, []);

  const visibleFacilities = useMemo(() => {
    return allFacilities.filter((f) => {
      if (selectedState !== "ALL" && f.s !== selectedState) return false;
      return matchesFacilityFilters(f.caps, activeFilters, hemsOnly);
    });
  }, [allFacilities, selectedState, activeFilters, hemsOnly]);

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-900 shadow-sm">
      <div className="flex h-[75vh] min-h-[560px] flex-col md:flex-row">
        <div className="relative flex-1">
          <NationwideMap
            facilities={visibleFacilities}
            allFacilities={allFacilities}
            activePatients={activePatients}
            showPatients={showPatients}
            selectedState={selectedState}
            mnHeatmapLayer={mnHeatmapLayer}
            focusedFacilityId={focusedFacilityId}
            focusSeq={focusSeq}
          />
          {loading && (
            <div className="pointer-events-none absolute left-4 top-4 z-[400] rounded-md bg-slate-950/85 px-3 py-1.5 text-xs text-slate-200 shadow">
              Loading nationwide hospital network…
            </div>
          )}
          {error && (
            <div className="pointer-events-none absolute left-4 top-4 z-[400] rounded-md bg-red-900/85 px-3 py-1.5 text-xs text-red-100 shadow">
              nationwide fetch failed: {error.slice(0, 80)}
            </div>
          )}
        </div>
        <NationwideSidebar
          allFacilities={allFacilities}
          visibleFacilities={visibleFacilities}
          selectedState={selectedState}
          onSelectState={(st) => {
            setSelectedState(st);
            setFocusedFacilityId(null);
          }}
          activeFilters={activeFilters}
          onToggleFilter={toggleFilter}
          onApplyPreset={applyPreset}
          hemsOnly={hemsOnly}
          onToggleHemsOnly={setHemsOnly}
          showPatients={showPatients}
          onToggleShowPatients={setShowPatients}
          activePatientsCount={activePatients.length}
          mnHeatmapLayer={mnHeatmapLayer}
          onMnHeatmapLayerChange={setMnHeatmapLayer}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          onFocusFacility={handleFocusFacility}
          onOpenMinnesota={onOpenMinnesota}
        />
      </div>
    </div>
  );
}
