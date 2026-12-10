import type { LatLng } from "@triaggent/shared";

// HEMS air-transport accessibility model:
//   total = flight segment (distance / 135 KTAS) + 37 min fixed penalty
// The penalty covers everything that isn't wheels-up time: dispatch,
// crew transit to launch, landing approach, and receiving-facility handoff.
export const HEMS_CRUISE_KNOTS = 135;              // average KTAS
export const HEMS_ACTIVATION_MIN = 15;             // dispatch / spin-up
export const HEMS_GROUND_TO_LAUNCH_MIN = 8;        // crew transit to launch site
export const HEMS_LANDING_MIN = 6;                 // landing to receiving facility
export const HEMS_HANDOFF_MIN = 8;                 // handoff at facility
export const HEMS_PENALTY_MIN =
  HEMS_ACTIVATION_MIN +
  HEMS_GROUND_TO_LAUNCH_MIN +
  HEMS_LANDING_MIN +
  HEMS_HANDOFF_MIN; // 37

const EARTH_RADIUS_NM = 3440.065;

export function haversineNm(from: LatLng, to: LatLng): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(to.lat - from.lat);
  const dLng = toRad(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.lat)) * Math.cos(toRad(to.lat)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_NM * c;
}

export interface AirLegEstimate {
  distanceNm: number;
  cruiseMinutes: number;
  totalMinutes: number;
}

export function airTime(from: LatLng, to: LatLng): AirLegEstimate {
  const distanceNm = haversineNm(from, to);
  const cruiseMinutes = (distanceNm / HEMS_CRUISE_KNOTS) * 60;
  const totalMinutes = cruiseMinutes + HEMS_PENALTY_MIN;
  return { distanceNm, cruiseMinutes, totalMinutes };
}

// Fixed-wing air-ambulance accessibility model (King Air 200 / Pilatus PC-12):
//   total = activation/IFR prep + origin ground EMS + flight (airport->airport @ 250 KTAS)
//         + (FBO transfer overhead + dest ground EMS) + receiving unit handoff.
export const FIXED_WING_CRUISE_KNOTS = 250;
export const FIXED_WING_MIN_LEG_NM = 120;
export const FIXED_WING_MIN_AIRPORT_LEG_NM = 60;
export const FIXED_WING_ACTIVATION_MIN = 25;
export const FIXED_WING_AIRPORT_TRANSFER_OVERHEAD_MIN = 10;
export const FIXED_WING_HANDOFF_MIN = 10;

export interface RotorAirLegEstimate {
  distanceNm: number;
  cruiseMinutes: number;
  repositionMin: number;
  groundToLaunchMin: number;
  totalMinutes: number;
}

export function rotorAirTime(
  from: LatLng,
  to: LatLng,
  baseToSceneNm: number,
): RotorAirLegEstimate {
  const distanceNm = haversineNm(from, to);
  const cruiseMinutes = (distanceNm / HEMS_CRUISE_KNOTS) * 60;
  const repositionMin = Math.round((baseToSceneNm / HEMS_CRUISE_KNOTS) * 60);
  const groundToLaunchMin = Math.max(HEMS_GROUND_TO_LAUNCH_MIN, repositionMin);
  const totalMinutes =
    HEMS_ACTIVATION_MIN +
    groundToLaunchMin +
    Math.round(cruiseMinutes) +
    HEMS_LANDING_MIN +
    HEMS_HANDOFF_MIN;
  return {
    distanceNm,
    cruiseMinutes,
    repositionMin,
    groundToLaunchMin,
    totalMinutes,
  };
}

export interface FixedWingAirLegEstimate {
  distanceNm: number;
  cruiseMinutes: number;
  activationMin: number;
  groundToLaunchMin: number;
  landingMin: number;
  handoffMin: number;
  totalMinutes: number;
}

export function fixedWingAirTime(
  originAirportLoc: LatLng,
  destAirportLoc: LatLng,
  originGroundMin: number,
  destGroundMin: number,
): FixedWingAirLegEstimate {
  const distanceNm = haversineNm(originAirportLoc, destAirportLoc);
  const cruiseMinutes = Math.round((distanceNm / FIXED_WING_CRUISE_KNOTS) * 60);
  const activationMin = FIXED_WING_ACTIVATION_MIN;
  const groundToLaunchMin = originGroundMin;
  const landingMin = FIXED_WING_AIRPORT_TRANSFER_OVERHEAD_MIN + destGroundMin;
  const handoffMin = FIXED_WING_HANDOFF_MIN;
  const totalMinutes =
    activationMin + groundToLaunchMin + cruiseMinutes + landingMin + handoffMin;
  return {
    distanceNm,
    cruiseMinutes,
    activationMin,
    groundToLaunchMin,
    landingMin,
    handoffMin,
    totalMinutes,
  };
}
