import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  assignDegradationTier,
  fallbackReasonFromString,
} from "../../packages/routing-engine/src/degradation-tier.js";

describe("assignDegradationTier", () => {
  test("maps each reason to its tier", () => {
    assert.equal(assignDegradationTier("full_strict_match"), "A");
    assert.equal(assignDegradationTier("partial_match_fallback"), "B");
    assert.equal(assignDegradationTier("no_clinical_params"), "C");
    assert.equal(assignDegradationTier("validation_failed"), "C");
    assert.equal(assignDegradationTier("edge_cached_fallback"), "D");
    assert.equal(assignDegradationTier("registry_error"), "D");
    assert.equal(assignDegradationTier("no_candidates"), "D");
  });
});

describe("fallbackReasonFromString", () => {
  test("recognizes validation failures", () => {
    assert.equal(fallbackReasonFromString("zod validation error"), "validation_failed");
    assert.equal(fallbackReasonFromString("missing_clinical_params"), "validation_failed");
  });

  test("recognizes partial matches", () => {
    assert.equal(fallbackReasonFromString("partial capability match"), "partial_match_fallback");
  });

  test("recognizes registry and network outages", () => {
    assert.equal(fallbackReasonFromString("edge cache served"), "edge_cached_fallback");
    assert.equal(fallbackReasonFromString("network timeout"), "edge_cached_fallback");
    assert.equal(fallbackReasonFromString("registry unavailable"), "edge_cached_fallback");
  });

  test("treats unrecognized reasons as a full match", () => {
    assert.equal(fallbackReasonFromString(""), "full_strict_match");
    assert.equal(fallbackReasonFromString("ok"), "full_strict_match");
  });

  test("round-trips into the expected tier", () => {
    assert.equal(assignDegradationTier(fallbackReasonFromString("network down")), "D");
    assert.equal(assignDegradationTier(fallbackReasonFromString("validation")), "C");
  });
});
