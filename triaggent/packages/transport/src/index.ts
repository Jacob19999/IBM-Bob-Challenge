import type { TransportCalculator, TransportEstimate } from "@triaggent/routing-engine";
import type { LatLng } from "@triaggent/shared";
import { osrmRoute } from "./osrm.js";
import { awsLocationRouteDetailed } from "./aws-location.js";
import {
  airTime,
  haversineNm,
  HEMS_ACTIVATION_MIN,
  HEMS_GROUND_TO_LAUNCH_MIN,
  HEMS_LANDING_MIN,
  HEMS_HANDOFF_MIN,
  HEMS_CRUISE_KNOTS,
} from "./air.js";
import { nearestMetar, meetsHemsMinimums, type MetarSnapshot } from "./noaa.js";
import { coveringBase } from "./hems.js";

const METERS_PER_MILE = 1609.344;
const STATUTE_MILES_PER_NM = 1.15077945;
export const HAVERSINE_ROAD_FACTOR = 1.28;

export interface HaversineGroundEstimate {
  groundMinutes: number;
  groundMiles: number;
  roadFactor: number;
}

/**
 * Estimates road driving miles and minutes from great-circle distance using
 * a 1.28x road-circuity factor and distance-tiered average EMS speeds.
 */
export function haversineGroundFallback(from: LatLng, to: LatLng): HaversineGroundEstimate {
  const straightMiles = haversineNm(from, to) * STATUTE_MILES_PER_NM;
  const roadMiles = straightMiles * HAVERSINE_ROAD_FACTOR;
  const avgMph = roadMiles <= 15 ? 35 : roadMiles <= 60 ? 50 : 58;
  const groundMinutes =
    roadMiles <= 0.1 ? 1 : Math.max(1, Math.round((roadMiles / avgMph) * 60));
  const groundMiles = Math.round(roadMiles * 10) / 10;
  return { groundMinutes, groundMiles, roadFactor: HAVERSINE_ROAD_FACTOR };
}

async function resolveGroundLeg(
  from: LatLng,
  to: LatLng,
  awsLocationApiKey: string | undefined,
  awsLocationRegion: string,
  osrmBaseUrl: string | undefined,
): Promise<{
  groundMinutes: number | null;
  groundMiles: number | null;
  routingSource: "AWS Location" | "OSRM" | "Haversine" | undefined;
}> {
  let groundUnreachable = false;

  if (awsLocationApiKey) {
    const outcome = await awsLocationRouteDetailed(
      awsLocationApiKey,
      awsLocationRegion,
      from,
      to,
    ).catch(() => ({ status: "unavailable" as const }));
    if (outcome.status === "ok") {
      return {
        groundMinutes: Math.round(outcome.route.durationSec / 60),
        groundMiles: Math.round((outcome.route.distanceMeters / METERS_PER_MILE) * 10) / 10,
        routingSource: "AWS Location",
      };
    }
    if (outcome.status === "unreachable") {
      groundUnreachable = true;
    }
  }

  if (!groundUnreachable && osrmBaseUrl) {
    try {
      const ground = await osrmRoute(osrmBaseUrl, from, to);
      if (ground) {
        return {
          groundMinutes: Math.round(ground.durationSec / 60),
          groundMiles: Math.round((ground.distanceMeters / METERS_PER_MILE) * 10) / 10,
          routingSource: "OSRM",
        };
      }
    } catch {
      // Network error on OSRM — fall through to Haversine fallback.
    }
  }

  if (!groundUnreachable) {
    const fb = haversineGroundFallback(from, to);
    return {
      groundMinutes: fb.groundMinutes,
      groundMiles: fb.groundMiles,
      routingSource: "Haversine",
    };
  }

  return {
    groundMinutes: null,
    groundMiles: null,
    routingSource: undefined,
  };
}

export interface DualModeConfig {
  awsLocationApiKey?: string;
  awsLocationRegion?: string;
  osrmBaseUrl?: string;
  // Minimum minutes saved before preferring air over ground.
  airPreferenceThresholdMinutes?: number;
  // If true, skip weather gating (e.g. for preview or deterministic tests).
  skipWeather?: boolean;
}

export interface ExtendedTransportEstimate extends TransportEstimate {
  weatherGated: boolean;
  coverageGated: boolean;
  metar: MetarSnapshot | null;
  rationale: string;
}

export function dualModeTransport(config: DualModeConfig = {}): TransportCalculator {
  const awsLocationApiKey = config.awsLocationApiKey ?? process.env.AWS_LOCATION_API_KEY;
  const awsLocationRegion =
    config.awsLocationRegion ?? process.env.AWS_LOCATION_REGION ?? process.env.AWS_REGION ?? "us-east-2";
  const osrmBaseUrl = config.osrmBaseUrl ?? process.env.OSRM_BASE_URL;
  const airPreferenceThresholdMinutes = config.airPreferenceThresholdMinutes ?? 20;

  return {
    async estimate(from: LatLng, to: LatLng): Promise<TransportEstimate> {
      // Ground via Amazon Location Routes v2 -> OSRM -> Haversine 1.28x fallback
      const { groundMinutes, groundMiles, routingSource } = await resolveGroundLeg(
        from,
        to,
        awsLocationApiKey,
        awsLocationRegion,
        osrmBaseUrl,
      );

      // Air via HEMS model (haversine × cruise speed + activation/landing overhead)
      const air = airTime(from, to);
      const rawAirMinutes = Math.round(air.totalMinutes);

      // Coverage gate: HEMS base must reach the scene.
      const base = coveringBase(from);
      const coverageGated = base === null;

      // Weather gate (skip in dev).
      let weatherGated = false;
      let metar: MetarSnapshot | null = null;
      if (!config.skipWeather) {
        metar = await nearestMetar(from.lat, from.lng).catch(() => null);
        weatherGated = !meetsHemsMinimums(metar);
      }

      const airAvailable = !coverageGated && !weatherGated;
      const airMinutes: number | null = airAvailable ? rawAirMinutes : null;

      // Mode selection:
      //   air when ground is unreachable but air is available (island/water-crossing case);
      //   air when it saves at least airPreferenceThresholdMinutes vs ground;
      //   ground otherwise.
      const recommendedMode: "ground" | "air" =
        airMinutes !== null &&
          (groundMinutes === null || groundMinutes - airMinutes >= airPreferenceThresholdMinutes)
          ? "air"
          : "ground";

      const selected = recommendedMode === "air" ? airMinutes : groundMinutes;
      const alternate = recommendedMode === "air" ? groundMinutes : airMinutes;
      const timeSavedMinutes =
        selected !== null && alternate !== null ? Math.max(0, alternate - selected) : 0;

      return {
        groundMinutes,
        airMinutes,
        recommendedMode,
        timeSavedMinutes,
        groundMiles,
        routingSource,
        weatherGated,
        coverageGated,
        airBreakdown: {
          distanceNm: Math.round(air.distanceNm * 10) / 10,
          cruiseMinutes: Math.round(air.cruiseMinutes),
          activationMin: HEMS_ACTIVATION_MIN,
          groundToLaunchMin: HEMS_GROUND_TO_LAUNCH_MIN,
          landingMin: HEMS_LANDING_MIN,
          handoffMin: HEMS_HANDOFF_MIN,
          cruiseKnots: HEMS_CRUISE_KNOTS,
        },
      };
    },
  };
}

export async function detailedEstimate(
  from: LatLng,
  to: LatLng,
  config: DualModeConfig = {},
): Promise<ExtendedTransportEstimate> {
  const awsLocationApiKey = config.awsLocationApiKey ?? process.env.AWS_LOCATION_API_KEY;
  const awsLocationRegion =
    config.awsLocationRegion ?? process.env.AWS_LOCATION_REGION ?? process.env.AWS_REGION ?? "us-east-2";
  const osrmBaseUrl = config.osrmBaseUrl ?? process.env.OSRM_BASE_URL;
  const { groundMinutes, groundMiles, routingSource } = await resolveGroundLeg(
    from,
    to,
    awsLocationApiKey,
    awsLocationRegion,
    osrmBaseUrl,
  );

  const air = airTime(from, to);
  const rawAirMinutes = Math.round(air.totalMinutes);
  const base = coveringBase(from);
  const coverageGated = base === null;

  let metar: MetarSnapshot | null = null;
  let weatherGated = false;
  if (!config.skipWeather) {
    metar = await nearestMetar(from.lat, from.lng).catch(() => null);
    weatherGated = !meetsHemsMinimums(metar);
  }

  const airAvailable = !coverageGated && !weatherGated;
  const airMinutes = airAvailable ? rawAirMinutes : null;

  const recommendedMode: "ground" | "air" =
    airMinutes !== null &&
      (groundMinutes === null ||
        groundMinutes - airMinutes >= (config.airPreferenceThresholdMinutes ?? 20))
      ? "air"
      : "ground";

  const selected = recommendedMode === "air" ? airMinutes : groundMinutes;
  const alternate = recommendedMode === "air" ? groundMinutes : airMinutes;
  const timeSavedMinutes =
    selected !== null && alternate !== null ? Math.max(0, alternate - selected) : 0;

  const rationaleParts: string[] = [];
  if (groundMinutes === null && recommendedMode === "air") {
    rationaleParts.push("ground route unreachable (likely water crossing) — air selected");
  } else if (groundMinutes === null) {
    rationaleParts.push("ground routing unreachable (AWS Location / OSRM)");
  } else if (routingSource === "Haversine") {
    rationaleParts.push(
      `ground estimated via ${HAVERSINE_ROAD_FACTOR}× Haversine road-factor fallback (live road router unavailable)`,
    );
  }
  if (coverageGated) rationaleParts.push(`no HEMS base within range of ${from.lat.toFixed(2)},${from.lng.toFixed(2)}`);
  if (weatherGated && metar) rationaleParts.push(`weather below HEMS VFR mins at ${metar.station ?? "nearest station"}`);

  return {
    groundMinutes,
    airMinutes,
    recommendedMode,
    timeSavedMinutes,
    groundMiles,
    routingSource,
    weatherGated,
    coverageGated,
    metar,
    rationale: rationaleParts.join("; "),
  };
}

export type { TransportCalculator, TransportEstimate };
export { osrmRoute } from "./osrm.js";
export {
  awsLocationRoute,
  awsLocationRouteDetailed,
  type AwsLocationRoute,
  type AwsLocationRouteOutcome,
} from "./aws-location.js";
export {
  airTime,
  haversineNm,
  HEMS_CRUISE_KNOTS,
  HEMS_ACTIVATION_MIN,
  HEMS_GROUND_TO_LAUNCH_MIN,
  HEMS_LANDING_MIN,
  HEMS_HANDOFF_MIN,
  HEMS_PENALTY_MIN,
} from "./air.js";
export { nearestMetar, meetsHemsMinimums, type MetarSnapshot } from "./noaa.js";
export { coveringBase, HEMS_BASES, type HemsBase } from "./hems.js";
