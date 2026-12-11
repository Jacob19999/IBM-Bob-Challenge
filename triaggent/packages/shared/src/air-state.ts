import type { TransportBreakdown } from "./types.js";

/**
 * Spec §4 — "Air Recommendation Logic". Maps a `TransportBreakdown` +
 * recommended mode onto one of seven states plus a plain-language reason
 * string that the hospital card can show directly.
 *
 * Precedence (highest → lowest, matches spec §4 "Recommended Operational Gate"):
 *   1. weatherGated            → air_not_feasible_weather
 *   2. coverageGated           → air_not_feasible_coverage
 *   3. airMinutes === null     → air_not_feasible_coverage (computed fall-back)
 *   4. ground adequate (<=30m) → ground_recommended
 *   5. airMinutes present but timeSavedMinutes < 20 → air_not_worth_overhead
 *   6. transportMode === "air" → air_recommended
 *   7. default                 → ground_recommended
 *
 * Landing-infrastructure gating (spec §4.1) is deferred in the quick-wins
 * pass; `air_not_feasible_landing_infrastructure` is exported here so the
 * UI enum is stable, but is not yet emitted by this helper.
 */
export type AirRecommendationState =
  | "air_recommended"
  | "ground_recommended"
  | "air_not_feasible_weather"
  | "air_not_feasible_coverage"
  | "air_not_feasible_landing_infrastructure"
  | "air_not_worth_overhead"
  | "capacity_unknown_call_to_confirm";

export interface AirRecommendationVerdict {
  state: AirRecommendationState;
  reason: string;
}

const AIR_TIME_SAVED_THRESHOLD_MIN = 20;
const GROUND_ADEQUATE_CUTOFF_MIN = 30;

function shortAirportCode(label?: string): string | null {
  if (!label) return null;
  const match = label.match(/^([A-Z0-9]{3,4})\b/);
  return match?.[1] ?? null;
}

export function deriveAirState(
  breakdown: TransportBreakdown | undefined,
  transportMode: "ground" | "air",
): AirRecommendationVerdict {
  if (!breakdown) {
    return {
      state: transportMode === "air" ? "air_recommended" : "ground_recommended",
      reason: transportMode === "air" ? "Air is faster by model" : "Ground is the selected mode",
    };
  }

  if (breakdown.weatherGated) {
    const isIfrGate =
      breakdown.airSubmode === "fixed_wing" || Boolean(breakdown.rotorRangeExceeded);
    return {
      state: "air_not_feasible_weather",
      reason: isIfrGate
        ? "Weather below IFR air-ambulance minimums at the nearest METAR station."
        : "Weather below HEMS VFR minimums at the nearest METAR station.",
    };
  }

  if (breakdown.coverageGated || breakdown.airMinutes === null) {
    return {
      state: "air_not_feasible_coverage",
      reason: breakdown.rotorRangeExceeded
        ? "Route exceeds rotor-wing HEMS range (>175 nm) and no fixed-wing air-ambulance airport pair was within 75 nm."
        : "No modeled HEMS base or fixed-wing air-ambulance airport within range of the incident location.",
    };
  }

  if (
    typeof breakdown.groundMinutes === "number" &&
    breakdown.groundMinutes <= GROUND_ADEQUATE_CUTOFF_MIN
  ) {
    return {
      state: "ground_recommended",
      reason: `Ground is adequate — ${breakdown.groundMinutes} min route is under the ${GROUND_ADEQUATE_CUTOFF_MIN}-min air-activation threshold.`,
    };
  }

  const timeSaved = breakdown.timeSavedMinutes ?? null;
  const airSavings = breakdown.groundMinutes === null
    ? timeSaved
    : breakdown.groundMinutes - breakdown.airMinutes;
  if (
    transportMode === "ground" &&
    typeof airSavings === "number" &&
    airSavings < AIR_TIME_SAVED_THRESHOLD_MIN
  ) {
    return {
      state: "air_not_worth_overhead",
      reason:
        airSavings <= 0
          ? "Ground is at least as fast after dispatch and handoff."
          : `Air saves ${airSavings} min after dispatch and handoff, below the ${AIR_TIME_SAVED_THRESHOLD_MIN}-min threshold.`,
    };
  }

  if (transportMode === "air") {
    const saved =
      typeof timeSaved === "number" && timeSaved > 0 ? ` (saves ~${timeSaved} min vs ground)` : "";
    if (breakdown.airSubmode === "fixed_wing") {
      const orig = shortAirportCode(breakdown.originAirport);
      const dest = shortAirportCode(breakdown.destAirport);
      const pair = orig && dest ? ` (${orig} → ${dest})` : "";
      return {
        state: "air_recommended",
        reason: `Fixed-wing air ambulance${pair} is modeled feasible and meaningfully faster${saved}.`,
      };
    }
    return {
      state: "air_recommended",
      reason: `Rotor-wing HEMS is modeled feasible and meaningfully faster${saved}.`,
    };
  }

  return {
    state: "ground_recommended",
    reason: "Ground selected — air not meaningfully faster given dispatch + handoff overhead.",
  };
}
