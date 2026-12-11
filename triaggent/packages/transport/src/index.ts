import type {
  AirBreakdown,
  TransportCalculator,
  TransportEstimate,
} from "@triaggent/routing-engine";
import type { LatLng } from "@triaggent/shared";
import { osrmRouteOutcome } from "./osrm.js";
import { awsLocationRouteDetailed } from "./aws-location.js";
import {
  airTime,
  rotorAirTime,
  fixedWingAirTime,
  haversineNm,
  HEMS_ACTIVATION_MIN,
  HEMS_GROUND_TO_LAUNCH_MIN,
  HEMS_LANDING_MIN,
  HEMS_HANDOFF_MIN,
  HEMS_CRUISE_KNOTS,
  FIXED_WING_CRUISE_KNOTS,
  FIXED_WING_MIN_LEG_NM,
  FIXED_WING_MIN_AIRPORT_LEG_NM,
} from "./air.js";
import {
  nearestMetar,
  meetsHemsMinimums,
  meetsFixedWingMinimums,
  type MetarSnapshot,
} from "./noaa.js";
import {
  coveringBaseWithDistance,
  HEMS_MAX_LEG_NM,
  HEMS_MAX_MISSION_NM,
} from "./hems.js";
import { nearestAirport, formatAirportLabel } from "./airports.js";

const METERS_PER_MILE = 1609.344;
const STATUTE_MILES_PER_NM = 1.15077945;
export const HAVERSINE_ROAD_FACTOR = 1.28;

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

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
      const ground = await osrmRouteOutcome(osrmBaseUrl, from, to);
      if (ground.status === "ok") {
        return {
          groundMinutes: Math.max(1, Math.round(ground.route.durationSec / 60)),
          groundMiles: Math.round((ground.route.distanceMeters / METERS_PER_MILE) * 10) / 10,
          routingSource: "OSRM",
        };
      }
      if (ground.status === "unreachable") groundUnreachable = true;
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

interface AirEvaluation {
  airMinutes: number | null;
  weatherGated: boolean;
  coverageGated: boolean;
  airBreakdown: AirBreakdown;
  metar: MetarSnapshot | null;
}

async function evaluateAirOptions(
  from: LatLng,
  to: LatLng,
  skipWeather: boolean,
): Promise<AirEvaluation> {
  const straightNm = haversineNm(from, to);

  // Tier 1: Rotor-wing HEMS (base -> scene -> hospital within fuel envelope)
  const baseHit = coveringBaseWithDistance(from);
  const rotorRangeExceeded =
    straightNm > HEMS_MAX_LEG_NM ||
    (baseHit !== null && baseHit.distanceNm + straightNm > HEMS_MAX_MISSION_NM);
  const rotorCovered = baseHit !== null && !rotorRangeExceeded;
  const rotorEst = rotorAirTime(from, to, baseHit?.distanceNm ?? 0);

  const buildRotorBreakdown = (rangeExceeded: boolean): AirBreakdown => ({
    airSubmode: "rotor_wing",
    distanceNm: round1(rotorEst.distanceNm),
    cruiseMinutes: Math.round(rotorEst.cruiseMinutes),
    activationMin: HEMS_ACTIVATION_MIN,
    groundToLaunchMin: rotorEst.groundToLaunchMin,
    landingMin: HEMS_LANDING_MIN,
    handoffMin: HEMS_HANDOFF_MIN,
    cruiseKnots: HEMS_CRUISE_KNOTS,
    ...(baseHit
      ? {
        hemsBaseName: `${baseHit.base.name} — ${baseHit.base.operator}`,
        repositionMin: rotorEst.repositionMin,
      }
      : {}),
    rotorRangeExceeded: rangeExceeded,
  });

  // Tier 2: Fixed-wing air ambulance (origin EMS -> airport -> 250 KTAS -> dest EMS)
  const eligibleForFixedWing = straightNm >= FIXED_WING_MIN_LEG_NM;
  const originHit = eligibleForFixedWing ? nearestAirport(from) : null;
  const destHit = eligibleForFixedWing ? nearestAirport(to) : null;
  const airportLegNm =
    originHit && destHit && originHit.airport.iata !== destHit.airport.iata
      ? haversineNm(originHit.airport.location, destHit.airport.location)
      : null;
  const fixedWingCovered =
    eligibleForFixedWing &&
    airportLegNm !== null &&
    airportLegNm >= FIXED_WING_MIN_AIRPORT_LEG_NM;

  async function observationsAt(departure: LatLng, arrival: LatLng) {
    if (skipWeather) return [];
    return Promise.all([departure, arrival].map(({ lat, lng }) => nearestMetar(lat, lng).catch(() => null)));
  }
  const [rotorWeather, fixedWingWeather] = await Promise.all([
    rotorCovered ? observationsAt(from, to) : [],
    fixedWingCovered ? observationsAt(originHit!.airport.location, destHit!.airport.location) : [],
  ]);
  const rotorBlocked = rotorWeather.find((observation) => !meetsHemsMinimums(observation));
  const fixedWingBlocked = fixedWingWeather.find((observation) => !meetsFixedWingMinimums(observation));
  const rotorAvailable = rotorCovered && !rotorBlocked;
  const fixedWingAvailable = fixedWingCovered && !fixedWingBlocked;
  const rotorMetar = rotorWeather.find((observation) => observation !== null) ?? null;
  const fixedWingMetar = fixedWingWeather.find((observation) => observation !== null) ?? null;

  const fwEst = fixedWingCovered
    ? fixedWingAirTime(
      originHit!.airport.location,
      destHit!.airport.location,
      haversineGroundFallback(from, originHit!.airport.location).groundMinutes,
      haversineGroundFallback(destHit!.airport.location, to).groundMinutes,
    )
    : null;

  const buildFixedWingBreakdown = (): AirBreakdown => ({
    airSubmode: "fixed_wing",
    distanceNm: round1(fwEst!.distanceNm),
    cruiseMinutes: fwEst!.cruiseMinutes,
    activationMin: fwEst!.activationMin,
    groundToLaunchMin: fwEst!.groundToLaunchMin,
    landingMin: fwEst!.landingMin,
    handoffMin: fwEst!.handoffMin,
    cruiseKnots: FIXED_WING_CRUISE_KNOTS,
    originAirport: formatAirportLabel(originHit!.airport),
    destAirport: formatAirportLabel(destHit!.airport),
    rotorRangeExceeded,
  });

  if (rotorAvailable && fixedWingAvailable && fwEst) {
    if (rotorEst.totalMinutes <= fwEst.totalMinutes) {
      return {
        airMinutes: rotorEst.totalMinutes,
        weatherGated: false,
        coverageGated: false,
        airBreakdown: buildRotorBreakdown(false),
        metar: rotorMetar,
      };
    }
    return {
      airMinutes: fwEst.totalMinutes,
      weatherGated: false,
      coverageGated: false,
      airBreakdown: buildFixedWingBreakdown(),
      metar: fixedWingMetar,
    };
  }

  if (rotorAvailable) {
    return {
      airMinutes: rotorEst.totalMinutes,
      weatherGated: false,
      coverageGated: false,
      airBreakdown: buildRotorBreakdown(false),
      metar: rotorMetar,
    };
  }

  if (fixedWingAvailable && fwEst) {
    return {
      airMinutes: fwEst.totalMinutes,
      weatherGated: false,
      coverageGated: false,
      airBreakdown: buildFixedWingBreakdown(),
      metar: fixedWingMetar,
    };
  }

  const anyCovered = rotorCovered || fixedWingCovered;
  const weatherGated = anyCovered; // Neither covered option passed its weather check.
  const coverageGated = !anyCovered;

  const airBreakdown: AirBreakdown =
    fixedWingCovered && fwEst
      ? buildFixedWingBreakdown()
      : rotorCovered
        ? buildRotorBreakdown(false)
        : {
          distanceNm: round1(straightNm),
          cruiseMinutes: Math.round((straightNm / HEMS_CRUISE_KNOTS) * 60),
          activationMin: HEMS_ACTIVATION_MIN,
          groundToLaunchMin: HEMS_GROUND_TO_LAUNCH_MIN,
          landingMin: HEMS_LANDING_MIN,
          handoffMin: HEMS_HANDOFF_MIN,
          cruiseKnots: HEMS_CRUISE_KNOTS,
          rotorRangeExceeded,
        };

  return {
    airMinutes: null,
    weatherGated,
    coverageGated,
    airBreakdown,
    metar: fixedWingBlocked ?? rotorBlocked ?? null,
  };
}

async function evaluateDualMode(
  from: LatLng,
  to: LatLng,
  config: DualModeConfig,
): Promise<{ estimate: TransportEstimate; metar: MetarSnapshot | null }> {
  const awsLocationApiKey = config.awsLocationApiKey ?? process.env.AWS_LOCATION_API_KEY;
  const awsLocationRegion =
    config.awsLocationRegion ??
    process.env.AWS_LOCATION_REGION ??
    process.env.AWS_REGION ??
    "us-east-2";
  const osrmBaseUrl = config.osrmBaseUrl ?? process.env.OSRM_BASE_URL;
  const airPreferenceThresholdMinutes = config.airPreferenceThresholdMinutes ?? 20;

  const [{ groundMinutes, groundMiles, routingSource }, airEval] = await Promise.all([
    resolveGroundLeg(from, to, awsLocationApiKey, awsLocationRegion, osrmBaseUrl),
    evaluateAirOptions(from, to, Boolean(config.skipWeather)),
  ]);

  const { airMinutes, weatherGated, coverageGated, airBreakdown, metar } = airEval;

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
    estimate: {
      groundMinutes,
      airMinutes,
      recommendedMode,
      timeSavedMinutes,
      groundMiles,
      routingSource,
      weatherGated,
      coverageGated,
      airBreakdown,
    },
    metar,
  };
}

export function dualModeTransport(config: DualModeConfig = {}): TransportCalculator {
  return {
    async estimate(from: LatLng, to: LatLng): Promise<TransportEstimate> {
      const { estimate } = await evaluateDualMode(from, to, config);
      return estimate;
    },
  };
}

export async function detailedEstimate(
  from: LatLng,
  to: LatLng,
  config: DualModeConfig = {},
): Promise<ExtendedTransportEstimate> {
  const { estimate, metar } = await evaluateDualMode(from, to, config);
  const {
    groundMinutes,
    airMinutes,
    recommendedMode,
    timeSavedMinutes,
    groundMiles,
    routingSource,
    weatherGated = false,
    coverageGated = false,
    airBreakdown,
  } = estimate;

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
  if (coverageGated) {
    if (airBreakdown?.rotorRangeExceeded) {
      rationaleParts.push(
        `route exceeds rotor-wing HEMS range (>175 nm) and no fixed-wing airport pair within 75 nm of ${from.lat.toFixed(2)},${from.lng.toFixed(2)}`,
      );
    } else {
      rationaleParts.push(
        `no HEMS base or fixed-wing airport within range of ${from.lat.toFixed(2)},${from.lng.toFixed(2)}`,
      );
    }
  }
  if (weatherGated && metar) {
    const minsLabel =
      airBreakdown?.airSubmode === "fixed_wing" || airBreakdown?.rotorRangeExceeded
        ? "IFR air-ambulance mins"
        : "HEMS VFR mins";
    rationaleParts.push(`weather below ${minsLabel} at ${metar.station ?? "nearest station"}`);
  }

  return {
    groundMinutes,
    airMinutes,
    recommendedMode,
    timeSavedMinutes,
    groundMiles,
    routingSource,
    weatherGated,
    coverageGated,
    airBreakdown,
    metar,
    rationale: rationaleParts.join("; "),
  };
}

export type { TransportCalculator, TransportEstimate, AirBreakdown };
export { osrmRoute } from "./osrm.js";
export {
  awsLocationRoute,
  awsLocationRouteDetailed,
  type AwsLocationRoute,
  type AwsLocationRouteOutcome,
} from "./aws-location.js";
export {
  airTime,
  rotorAirTime,
  fixedWingAirTime,
  haversineNm,
  HEMS_CRUISE_KNOTS,
  HEMS_ACTIVATION_MIN,
  HEMS_GROUND_TO_LAUNCH_MIN,
  HEMS_LANDING_MIN,
  HEMS_HANDOFF_MIN,
  HEMS_PENALTY_MIN,
  FIXED_WING_CRUISE_KNOTS,
  FIXED_WING_MIN_LEG_NM,
  FIXED_WING_MIN_AIRPORT_LEG_NM,
  FIXED_WING_ACTIVATION_MIN,
  FIXED_WING_AIRPORT_TRANSFER_OVERHEAD_MIN,
  FIXED_WING_HANDOFF_MIN,
  type AirLegEstimate,
  type RotorAirLegEstimate,
  type FixedWingAirLegEstimate,
} from "./air.js";
export {
  nearestMetar,
  meetsHemsMinimums,
  meetsFixedWingMinimums,
  type MetarSnapshot,
} from "./noaa.js";
export {
  coveringBase,
  coveringBaseWithDistance,
  HEMS_BASES,
  HEMS_RADIUS_NM,
  HEMS_MAX_LEG_NM,
  HEMS_MAX_MISSION_NM,
  type HemsBase,
} from "./hems.js";
export {
  MEDICAL_AIRPORTS,
  FIXED_WING_MAX_AIRPORT_NM,
  nearestAirport,
  formatAirportLabel,
  type MedicalAirport,
} from "./airports.js";
