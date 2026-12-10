"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  GeoJSON,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { beiColor, scoreColor } from "../minnesota/bei-colors";
import { getBasemapConfig } from "../../components/map-tiles";
import type { MapLayerKey } from "../minnesota/MinnesotaMap";
import type { LivePatient } from "../minnesota/types";
import { CAP_LABEL, primaryTierFor, TIER_META } from "./tiers";
import type { CompactFacility } from "./types";

L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

interface Props {
  facilities: CompactFacility[];
  allFacilities: CompactFacility[];
  activePatients: LivePatient[];
  showPatients: boolean;
  selectedState: string;
  mnHeatmapLayer: MapLayerKey;
  focusedFacilityId: string | null;
  focusSeq: number;
}

type TractFeature = GeoJSON.Feature<GeoJSON.Geometry, Record<string, unknown>>;

const US_CENTER: [number, number] = [39.5, -98.35];

const patientIcon = L.divIcon({
  className: "triaggent-pt-marker",
  html: `<div style="background:#c2410c;color:white;border-radius:9999px;padding:3px 7px;font-size:10px;font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,0.45);white-space:nowrap;">Patient</div>`,
  iconSize: [56, 20],
  iconAnchor: [28, 10],
});

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildPopupHtml(f: CompactFacility): string {
  const tier = primaryTierFor(f.caps);
  const meta = TIER_META[tier];
  const loc = [f.c, f.s].filter(Boolean).join(", ");
  const badges = f.caps
    .map((cap) => {
      const label = CAP_LABEL[cap] ?? cap;
      const isBurn = cap === "aba_verified_burn" || cap === "pediatric_burn";
      const isTrauma = cap.includes("trauma");
      const bg = isBurn ? "#7c2d12" : isTrauma ? "#7f1d1d" : "#1e293b";
      const fg = isBurn ? "#fed7aa" : isTrauma ? "#fecaca" : "#cbd5e1";
      return `<span style="display:inline-block;background:${bg};color:${fg};padding:1px 6px;border-radius:9999px;font-size:10px;font-weight:600;margin:2px 3px 0 0;">${escapeHtml(label)}</span>`;
    })
    .join("");

  const bedsParts: string[] = [];
  if (f.bt != null) bedsParts.push(`Total: <b>${f.bt}</b>`);
  if (f.bb != null && f.bb > 0) bedsParts.push(`Burn: <b>${f.bb}</b>`);
  if (f.ba != null) bedsParts.push(`Avail: <b>${f.ba}</b>`);

  return `
    <div style="font-family:system-ui,sans-serif;font-size:12px;min-width:210px;max-width:280px;color:#0f172a;">
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:2px;">
        <span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${meta.color};flex-shrink:0;"></span>
        <span style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:#475569;">${escapeHtml(meta.label)}</span>
      </div>
      <div style="font-weight:700;font-size:13px;line-height:1.25;">${escapeHtml(f.n)}</div>
      ${loc ? `<div style="color:#64748b;margin-top:2px;">${escapeHtml(loc)}</div>` : ""}
      ${f.ht ? `<div style="color:#475569;font-size:11px;margin-top:2px;">${escapeHtml(f.ht)}</div>` : ""}
      ${badges ? `<div style="margin-top:6px;">${badges}</div>` : ""}
      ${bedsParts.length > 0 ? `<div style="margin-top:6px;font-size:11px;color:#334155;">${bedsParts.join(" &middot; ")}</div>` : ""}
      ${f.vs ? `<div style="margin-top:4px;font-size:10px;color:#94a3b8;">Source: ${escapeHtml(f.vs)}</div>` : ""}
    </div>
  `;
}

function styleTract(layer: MapLayerKey, props: Record<string, unknown>): L.PathOptions {
  if (layer === "off") {
    return { fillColor: "transparent", fillOpacity: 0, weight: 0.4, color: "#1A2634" };
  }
  let fillColor = "#333";
  if (layer === "bei") {
    fillColor = beiColor(props.bei as number | null);
  } else if (layer === "is_rural") {
    fillColor = props.is_rural ? "#D62828" : "#457B9D";
  } else if (layer === "svi_overall") {
    const v = props.svi_overall as number | null;
    fillColor = v != null ? beiColor(v * 100) : "#333";
  } else {
    fillColor = scoreColor(props[layer] as number | null);
  }
  return { fillColor, weight: 0.5, color: "#1A2634", fillOpacity: 0.65 };
}

function FacilitiesCanvasLayer({
  facilities,
  focusedFacilityId,
  focusSeq,
}: {
  facilities: CompactFacility[];
  focusedFacilityId: string | null;
  focusSeq: number;
}) {
  const map = useMap();
  const markersByIdRef = useRef<Map<string, L.CircleMarker>>(new Map());
  const facilityByIdRef = useRef<Map<string, CompactFacility>>(new Map());
  const rendererRef = useRef<L.Canvas | null>(null);
  const groupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    const renderer = L.canvas({ padding: 0.5 });
    const group = L.layerGroup().addTo(map);
    rendererRef.current = renderer;
    groupRef.current = group;
    return () => {
      group.clearLayers();
      map.removeLayer(group);
      rendererRef.current = null;
      groupRef.current = null;
    };
  }, [map]);

  useEffect(() => {
    const group = groupRef.current;
    const renderer = rendererRef.current;
    if (!group || !renderer) return;

    group.clearLayers();
    const mMap = new Map<string, L.CircleMarker>();
    const fMap = new Map<string, CompactFacility>();

    // Sort ascending by tier rank so Burn & Level 1 draw on top of lower tiers.
    const sorted = [...facilities].sort(
      (a, b) => TIER_META[primaryTierFor(a.caps)].rank - TIER_META[primaryTierFor(b.caps)].rank,
    );

    for (const f of sorted) {
      if (!Number.isFinite(f.lat) || !Number.isFinite(f.lng)) continue;
      const tier = primaryTierFor(f.caps);
      const meta = TIER_META[tier];
      const marker = L.circleMarker([f.lat, f.lng], {
        renderer,
        radius: meta.radius,
        fillColor: meta.color,
        color: "#0f172a",
        weight: meta.rank >= 3 ? 1.2 : 0.7,
        fillOpacity: meta.rank === 0 ? 0.65 : 0.92,
      });
      marker.bindPopup(() => buildPopupHtml(f), { maxWidth: 300 });
      marker.addTo(group);
      mMap.set(f.id, marker);
      fMap.set(f.id, f);
    }

    markersByIdRef.current = mMap;
    facilityByIdRef.current = fMap;
  }, [facilities]);

  useEffect(() => {
    if (!focusedFacilityId) return;
    const f = facilityByIdRef.current.get(focusedFacilityId);
    const marker = markersByIdRef.current.get(focusedFacilityId);
    if (!f || !marker) return;
    map.flyTo([f.lat, f.lng], Math.max(map.getZoom(), 10), { duration: 0.65 });
    marker.openPopup();
  }, [map, focusedFacilityId, focusSeq]);

  return null;
}

function FitStateBounds({
  selectedState,
  allFacilities,
}: {
  selectedState: string;
  allFacilities: CompactFacility[];
}) {
  const map = useMap();
  const prevStateRef = useRef<string>("ALL");

  useEffect(() => {
    if (prevStateRef.current === selectedState) return;
    prevStateRef.current = selectedState;

    if (selectedState === "ALL") {
      map.flyTo(US_CENTER, 4, { duration: 0.6 });
      return;
    }

    const pts = allFacilities
      .filter((f) => f.s === selectedState && Number.isFinite(f.lat) && Number.isFinite(f.lng))
      .map((f) => [f.lat, f.lng] as L.LatLngTuple);

    if (pts.length === 0) return;
    const bounds = L.latLngBounds(pts);
    map.flyToBounds(bounds, { padding: [36, 36], maxZoom: 8, duration: 0.6 });
  }, [map, selectedState, allFacilities]);

  return null;
}

export function NationwideMap({
  facilities,
  allFacilities,
  activePatients,
  showPatients,
  selectedState,
  mnHeatmapLayer,
  focusedFacilityId,
  focusSeq,
}: Props) {
  const [mnTracts, setMnTracts] = useState<GeoJSON.FeatureCollection | null>(null);
  const geoJsonRef = useRef<L.GeoJSON | null>(null);
  const layerRef = useRef<MapLayerKey>(mnHeatmapLayer);

  useEffect(() => {
    layerRef.current = mnHeatmapLayer;
  }, [mnHeatmapLayer]);

  useEffect(() => {
    let cancelled = false;
    fetch("/minnesota/mn_tracts_bei.geojson", { cache: "force-cache" })
      .then((r) => r.json())
      .then((json) => {
        if (!cancelled) setMnTracts(json as GeoJSON.FeatureCollection);
      })
      .catch(() => {
        /* non-critical: nationwide map still renders without MN tract overlay */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const lyr = geoJsonRef.current;
    if (!lyr) return;
    lyr.setStyle((feature) => {
      if (!feature) return { fillOpacity: 0 };
      return styleTract(mnHeatmapLayer, (feature as TractFeature).properties ?? {});
    });
  }, [mnHeatmapLayer, mnTracts]);

  const facById = useMemo(() => {
    const m = new Map<string, CompactFacility>();
    for (const f of allFacilities) m.set(f.id, f);
    return m;
  }, [allFacilities]);

  const basemap = getBasemapConfig("dark");

  return (
    <div className="relative h-full w-full">
      <MapContainer
        center={US_CENTER}
        zoom={4}
        preferCanvas
        scrollWheelZoom
        style={{ height: "100%", width: "100%", background: "#0F1923" }}
      >
        <TileLayer
          attribution={basemap.attribution}
          url={basemap.url}
          subdomains={basemap.subdomains}
          maxZoom={basemap.maxZoom}
        />

        <FitStateBounds selectedState={selectedState} allFacilities={allFacilities} />

        {mnTracts && mnHeatmapLayer !== "off" && (
          <GeoJSON
            data={mnTracts}
            style={(feature) => styleTract(mnHeatmapLayer, (feature as TractFeature).properties ?? {})}
            onEachFeature={(feature, l) => {
              l.on({
                mouseover: (e) => {
                  const t = e.target as L.Path;
                  if (layerRef.current === "off") return;
                  t.setStyle({ weight: 2, fillOpacity: 0.85 });
                },
                mouseout: (e) => {
                  const t = e.target as L.Path;
                  const props = (feature as TractFeature).properties ?? {};
                  t.setStyle(styleTract(layerRef.current, props));
                },
              });
              const props = (feature as TractFeature).properties ?? {};
              const name = escapeHtml(String(props.NAMELSAD ?? "MN Tract"));
              const bei = props.bei as number | null;
              const tSys = props.t_sys as number | null;
              const isRural = Boolean(props.is_rural);
              l.bindPopup(
                `<div style="font-family:system-ui;font-size:12px;color:#E8ECF1;background:#1A2634;padding:8px;margin:-8px -12px;min-width:160px">
                  <div style="font-weight:700">${name}</div>
                  <div style="margin-top:4px">BEI: <b>${bei != null ? bei.toFixed(1) : "—"}</b></div>
                  <div>T<sub>sys</sub>: ${tSys != null ? `${tSys.toFixed(0)} min` : "—"}</div>
                  <div>${isRural ? "Rural" : "Urban"} (MN Detailed Layer)</div>
                </div>`,
              );
            }}
            ref={(ref) => {
              geoJsonRef.current = ref;
            }}
          />
        )}

        <FacilitiesCanvasLayer
          facilities={facilities}
          focusedFacilityId={focusedFacilityId}
          focusSeq={focusSeq}
        />

        {showPatients &&
          activePatients.map((pt) => {
            const dest = pt.selectedHospitalId ? facById.get(pt.selectedHospitalId) : null;
            const line: L.LatLngTuple[] | null = dest
              ? [
                  [pt.lat, pt.lng],
                  [dest.lat, dest.lng],
                ]
              : null;
            return (
              <div key={pt.caseId}>
                <Marker position={[pt.lat, pt.lng]} icon={patientIcon}>
                  <Popup>
                    <div style={{ fontSize: 12, minWidth: 170 }}>
                      <div style={{ fontWeight: 700 }}>
                        Patient &middot; {pt.status === "routed" ? "Plan confirmed" : "Awaiting plan"}
                      </div>
                      <div style={{ color: "#64748b", marginTop: 2 }}>
                        TBSA {pt.tbsaPercent ?? "—"}% &middot; {pt.mechanism ?? "—"} &middot;{" "}
                        {pt.ageYears ?? "—"}yo
                      </div>
                      {dest && (
                        <div style={{ marginTop: 4 }}>
                          &rarr; <b>{dest.n}</b>
                          {pt.confirmedTransportMode ? ` (${pt.confirmedTransportMode})` : ""}
                        </div>
                      )}
                    </div>
                  </Popup>
                </Marker>
                {line && (
                  <Polyline
                    positions={line}
                    pathOptions={{
                      color: "#c2410c",
                      weight: 2.5,
                      dashArray: pt.confirmedTransportMode === "air" ? "8,6" : "2,6",
                      opacity: 0.85,
                    }}
                  />
                )}
              </div>
            );
          })}
      </MapContainer>

      {/* Bottom-left floating tier legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-slate-700/80 bg-slate-950/90 px-3 py-1.5 text-[11px] text-slate-200 shadow-lg backdrop-blur-sm">
        {(["burn", "l1", "l2", "l3", "l4_l5", "ed_other"] as const).map((tierKey) => {
          const m = TIER_META[tierKey];
          return (
            <span key={tierKey} className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full border border-slate-900"
                style={{ backgroundColor: m.color }}
              />
              <span>{m.short}</span>
            </span>
          );
        })}
        {mnHeatmapLayer !== "off" && (
          <span className="border-l border-slate-700 pl-2.5 text-[10px] font-medium text-amber-300">
            MN BEI Heatmap Active
          </span>
        )}
      </div>
    </div>
  );
}
