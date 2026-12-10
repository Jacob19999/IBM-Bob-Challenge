import type { LatLng } from "@triaggent/shared";

export interface AwsLocationRoute {
  durationSec: number;
  distanceMeters: number;
}

export type AwsLocationRouteOutcome =
  | { status: "ok"; route: AwsLocationRoute }
  | { status: "unreachable" } // valid router reply indicating no drivable road (e.g. island / water crossing)
  | { status: "unavailable" }; // network/timeout/auth/rate-limit/5xx — eligible for fallback

interface AwsLocationResponse {
  Routes?: Array<{
    Summary?: {
      Distance?: number;
      Duration?: number;
    };
    Legs?: Array<{
      VehicleLegDetails?: {
        Summary?: {
          Overview?: {
            Distance?: number;
            Duration?: number;
          };
        };
      };
    }>;
  }>;
}

/**
 * Queries Amazon Location Service Routes v2 (`geo-routes:CalculateRoutes`)
 * for driving duration and distance across all 50 US states, distinguishing
 * between unroutable pairs (`unreachable`) and service/network failures (`unavailable`).
 */
  export async function awsLocationRouteDetailed(
    apiKey: string,
    region: string,
    from: LatLng,
    to: LatLng,
    { signal }: { signal?: AbortSignal } = {},
): Promise < AwsLocationRouteOutcome > {
    const url = `https://routes.geo.${region}.amazonaws.com/v2/routes?key=${encodeURIComponent(apiKey)}`;
    const effectiveSignal = signal ?? AbortSignal.timeout(4500);

    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          Origin: [from.lng, from.lat],
          Destination: [to.lng, to.lat],
          TravelMode: "Car",
        }),
        signal: effectiveSignal,
      });
    } catch {
      return { status: "unavailable" };
    }

    if(res.status === 400 || res.status === 422) {
    return { status: "unreachable" };
  }
  if (!res.ok) {
    return { status: "unavailable" };
  }

  let data: AwsLocationResponse;
  try {
    data = (await res.json()) as AwsLocationResponse;
  } catch {
    return { status: "unavailable" };
  }

  const route = data.Routes?.[0];
  if (!route) return { status: "unreachable" };

  const summary = route.Summary;
  const legOverview = route.Legs?.[0]?.VehicleLegDetails?.Summary?.Overview;
  const durationSec = summary?.Duration ?? legOverview?.Duration;
  const distanceMeters = summary?.Distance ?? legOverview?.Distance;

  if (typeof durationSec !== "number" || typeof distanceMeters !== "number") {
    return { status: "unreachable" };
  }

  return { status: "ok", route: { durationSec, distanceMeters } };
}

/**
 * Queries Amazon Location Service Routes v2 (`geo-routes:CalculateRoutes`)
 * for driving duration and distance across all 50 US states.
 */
export async function awsLocationRoute(
  apiKey: string,
  region: string,
  from: LatLng,
  to: LatLng,
  { signal }: { signal?: AbortSignal } = {},
): Promise<AwsLocationRoute | null> {
  const outcome = await awsLocationRouteDetailed(apiKey, region, from, to, { signal });
  return outcome.status === "ok" ? outcome.route : null;
}
