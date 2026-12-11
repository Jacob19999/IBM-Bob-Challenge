import type { LatLng } from "@triaggent/shared";

export interface OsrmRoute {
  durationSec: number;
  distanceMeters: number;
}

interface OsrmResponse {
  code: string;
  routes: Array<{ duration: number; distance: number }>;
}

export type OsrmRouteOutcome =
  | { status: "ok"; route: OsrmRoute }
  | { status: "unreachable" | "unavailable" };

// OSRM /route/v1/driving — default is car profile, duration in seconds, distance in meters.
// Docs: https://project-osrm.org/docs/v5.24.0/api/#route-service
export async function osrmRouteOutcome(
  baseUrl: string,
  from: LatLng,
  to: LatLng,
  { signal }: { signal?: AbortSignal } = {},
): Promise<OsrmRouteOutcome> {
  const coords = `${from.lng},${from.lat};${to.lng},${to.lat}`;
  const url = `${baseUrl.replace(/\/$/, "")}/route/v1/driving/${coords}?overview=false&alternatives=false&steps=false`;
  const effectiveSignal = signal ?? AbortSignal.timeout(4500);
  const res = await fetch(url, { signal: effectiveSignal });
  if (!res.ok && res.status !== 400) return { status: "unavailable" };
  const data = (await res.json().catch(() => null)) as OsrmResponse | null;
  if (data?.code === "NoRoute" || data?.code === "NoSegment") return { status: "unreachable" };
  const route = data?.routes?.[0];
  if (!res.ok || data?.code !== "Ok" || !route || !Number.isFinite(route.duration) || !Number.isFinite(route.distance)) {
    return { status: "unavailable" };
  }
  return { status: "ok", route: { durationSec: route.duration, distanceMeters: route.distance } };
}

export async function osrmRoute(
  baseUrl: string,
  from: LatLng,
  to: LatLng,
  options?: { signal?: AbortSignal },
): Promise<OsrmRoute | null> {
  const outcome = await osrmRouteOutcome(baseUrl, from, to, options);
  return outcome.status === "ok" ? outcome.route : null;
}
