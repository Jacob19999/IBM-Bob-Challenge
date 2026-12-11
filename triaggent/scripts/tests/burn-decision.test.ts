import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { evaluateBurnDecision } from "../../packages/criteria-packs/burn/src/rules.js";
import { makeCase } from "./fixtures.js";

describe("evaluateBurnDecision (B01–B17 decision table)", () => {
  test("B01: sub-threshold adult scald stays local with a consult", () => {
    const d = evaluateBurnDecision(makeCase());
    assert.equal(d.referralLevel, "consult_only");
    assert.equal(d.routePolicy, "local_treat_and_consult");
    assert.equal(d.transportUrgency, "routine");
    assert.equal(d.preferredFacilityType, "adult_burn");
    assert.deepEqual(d.requiredCapabilities, ["aba_verified_burn"]);
    assert.deepEqual(d.reasonCodes, ["B01_MINOR_CONSULT_ONLY"]);
  });

  test("B02: deep partial-thickness burn under 10% triggers a specialist consult", () => {
    const d = evaluateBurnDecision(makeCase({ burnDepth: "partial_deep" }));
    assert.equal(d.referralLevel, "consult_only");
    assert.equal(d.routePolicy, "stabilize_local_then_burn_center");
    assert.ok(d.reasonCodes.includes("B02_POTENTIALLY_DEEP_BURN"));
  });

  test("B03: TBSA >= 10% is a direct burn-center transfer", () => {
    const d = evaluateBurnDecision(makeCase({ tbsaPercent: 15, mechanism: "flame" }));
    assert.equal(d.referralLevel, "transfer_now");
    assert.equal(d.routePolicy, "direct_burn_center");
    assert.equal(d.transportUrgency, "urgent");
    assert.ok(d.reasonCodes.includes("B03_TBSA_GE_10"));
  });

  test("TBSA >= 20% escalates transport urgency to critical", () => {
    const d = evaluateBurnDecision(makeCase({ tbsaPercent: 25, mechanism: "flame" }));
    assert.equal(d.transportUrgency, "critical");
  });

  test("superficial-only burns do not count toward the TBSA threshold", () => {
    const d = evaluateBurnDecision(makeCase({ tbsaPercent: 30, burnDepth: "superficial" }));
    assert.equal(d.referralLevel, "consult_only");
    assert.ok(!d.reasonCodes.includes("B03_TBSA_GE_10"));
  });

  test("B04: any full-thickness burn is a transfer regardless of size", () => {
    const d = evaluateBurnDecision(makeCase({ tbsaPercent: 2, burnDepth: "full_thickness" }));
    assert.equal(d.referralLevel, "transfer_now");
    assert.ok(d.reasonCodes.includes("B04_FULL_THICKNESS"));
  });

  test("B05: high-risk anatomic regions trigger transfer", () => {
    const d = evaluateBurnDecision(makeCase({ tbsaPercent: 2, burnRegions: ["hands"] }));
    assert.equal(d.referralLevel, "transfer_now");
    assert.ok(d.reasonCodes.includes("B05_HIGH_RISK_REGION"));
  });

  test("burns limited to non-high-risk regions do not trigger B05", () => {
    const d = evaluateBurnDecision(makeCase({ tbsaPercent: 2, burnRegions: ["other"] }));
    assert.ok(!d.reasonCodes.includes("B05_HIGH_RISK_REGION"));
    assert.equal(d.referralLevel, "consult_only");
  });

  test("B06: severe airway signs require trauma-capable burn care", () => {
    const d = evaluateBurnDecision(makeCase({ inhalationSigns: ["stridor"] }));
    assert.equal(d.referralLevel, "transfer_now");
    assert.equal(d.transportUrgency, "critical");
    assert.ok(d.requiredCapabilities.includes("level_1_trauma"));
    assert.ok(d.reasonCodes.includes("B06_SUSPECTED_INHALATION"));
  });

  test("B06: an inhalation secondary mechanism counts as suspected inhalation", () => {
    const d = evaluateBurnDecision(makeCase({ mechanism: "flame", additionalMechanisms: ["inhalation"] }));
    assert.ok(d.reasonCodes.includes("B06_SUSPECTED_INHALATION"));
    assert.ok(!d.reasonCodes.includes("B07_POSSIBLE_INHALATION_EXPOSURE"));
  });

  test("B07: minor inhalation signs prompt consult and transfer consideration", () => {
    const d = evaluateBurnDecision(makeCase({ inhalationSigns: ["singed_hairs"] }));
    assert.equal(d.referralLevel, "immediate_consult_transfer_consideration");
    assert.equal(d.transportUrgency, "routine");
    assert.ok(d.reasonCodes.includes("B07_POSSIBLE_INHALATION_EXPOSURE"));
  });

  test("B08: chemical burns transfer irrespective of TBSA", () => {
    const d = evaluateBurnDecision(makeCase({ tbsaPercent: 1, mechanism: "chemical" }));
    assert.equal(d.referralLevel, "transfer_now");
    assert.ok(d.reasonCodes.includes("B08_CHEMICAL_BURN"));
  });

  test("B08: a secondary chemical mechanism is honored", () => {
    const d = evaluateBurnDecision(makeCase({ mechanism: "flame", additionalMechanisms: ["chemical"] }));
    assert.ok(d.reasonCodes.includes("B08_CHEMICAL_BURN"));
  });

  test("B09: electrical injury with unknown voltage is treated as high voltage", () => {
    const d = evaluateBurnDecision(makeCase({ tbsaPercent: 1, mechanism: "electrical", electricalVoltage: "unknown" }));
    assert.equal(d.referralLevel, "transfer_now");
    assert.ok(d.reasonCodes.includes("B09_HIGH_VOLTAGE_ELECTRICAL"));
  });

  test("B09: lightning is treated as high voltage", () => {
    const d = evaluateBurnDecision(makeCase({ tbsaPercent: 1, mechanism: "electrical", electricalVoltage: "lightning" }));
    assert.ok(d.reasonCodes.includes("B09_HIGH_VOLTAGE_ELECTRICAL"));
  });

  test("B10: low-voltage electrical without other triggers is consult-only", () => {
    const d = evaluateBurnDecision(makeCase({ tbsaPercent: 1, mechanism: "electrical", electricalVoltage: "low" }));
    assert.equal(d.referralLevel, "consult_only");
    assert.equal(d.routePolicy, "local_treat_and_consult");
    assert.deepEqual(d.reasonCodes, ["B10_LOW_VOLTAGE_CONSULT"]);
  });

  test("B11: comorbidities alone prompt consult and transfer consideration", () => {
    const d = evaluateBurnDecision(makeCase({ comorbidities: ["diabetes"] }));
    assert.equal(d.referralLevel, "immediate_consult_transfer_consideration");
    assert.ok(d.reasonCodes.includes("B11_COMORBIDITIES"));
  });

  test("B12: poorly controlled pain prompts consult and transfer consideration", () => {
    const d = evaluateBurnDecision(makeCase({ poorlyControlledPain: true }));
    assert.equal(d.referralLevel, "immediate_consult_transfer_consideration");
    assert.ok(d.reasonCodes.includes("B12_POORLY_CONTROLLED_PAIN"));
  });

  test("B13: a minor pediatric burn is urgent and needs a pediatric burn center", () => {
    const d = evaluateBurnDecision(makeCase({ ageYears: 6 }));
    assert.equal(d.referralLevel, "immediate_consult_transfer_consideration");
    assert.equal(d.transportUrgency, "urgent");
    assert.equal(d.preferredFacilityType, "pediatric_burn");
    assert.deepEqual(d.requiredCapabilities, ["aba_verified_burn", "pediatric_burn"]);
    assert.ok(d.reasonCodes.includes("B13_PEDIATRIC_BURN"));
  });

  test("B13: a major pediatric burn transfers to a pediatric burn center", () => {
    const d = evaluateBurnDecision(makeCase({ ageYears: 6, tbsaPercent: 15 }));
    assert.equal(d.referralLevel, "transfer_now");
    assert.equal(d.preferredFacilityType, "pediatric_burn");
    assert.ok(d.requiredCapabilities.includes("pediatric_burn"));
  });

  test("age 18 is treated as an adult", () => {
    const d = evaluateBurnDecision(makeCase({ ageYears: 18 }));
    assert.ok(!d.reasonCodes.includes("B13_PEDIATRIC_BURN"));
    assert.equal(d.preferredFacilityType, "adult_burn");
  });

  test("B14: burn-dominant concomitant trauma goes direct to a burn center with trauma capability", () => {
    const d = evaluateBurnDecision(makeCase({ tbsaPercent: 15, concomitantTrauma: true, traumaDominant: false }));
    assert.equal(d.routePolicy, "direct_burn_center");
    assert.equal(d.transportUrgency, "critical");
    assert.equal(d.preferredFacilityType, "burn_plus_trauma");
    assert.ok(d.requiredCapabilities.includes("level_1_trauma"));
    assert.ok(d.reasonCodes.includes("B14_CONCOMITANT_TRAUMA_BURN_DOMINANT"));
  });

  test("B15: trauma-dominant injury is staged trauma-first, then burn center", () => {
    const d = evaluateBurnDecision(makeCase({ tbsaPercent: 15, concomitantTrauma: true, traumaDominant: true }));
    assert.equal(d.referralLevel, "transfer_now");
    assert.equal(d.routePolicy, "trauma_first_then_burn_center");
    assert.equal(d.transportUrgency, "critical");
    assert.equal(d.preferredFacilityType, "trauma_then_burn");
    assert.deepEqual(d.requiredCapabilities, ["level_1_trauma", "aba_verified_burn"]);
    assert.ok(d.reasonCodes.includes("B15_TRAUMA_DOMINANT_STAGED"));
    assert.ok(!d.reasonCodes.includes("B14_CONCOMITANT_TRAUMA_BURN_DOMINANT"));
  });

  test("B16: rehab or social needs prompt consult and transfer consideration", () => {
    const d = evaluateBurnDecision(makeCase({ specialRehabNeeds: true }));
    assert.equal(d.referralLevel, "immediate_consult_transfer_consideration");
    assert.ok(d.reasonCodes.includes("B16_REHAB_OR_SOCIAL_NEEDS"));
  });

  test("every decision leaves the final call to the physician", () => {
    const cases = [
      makeCase(),
      makeCase({ tbsaPercent: 50, mechanism: "flame" }),
      makeCase({ concomitantTrauma: true, traumaDominant: true }),
      makeCase({ mechanism: "electrical", electricalVoltage: "low" }),
    ];
    for (const c of cases) {
      const d = evaluateBurnDecision(c);
      assert.equal(d.showPhysicianOverride, true);
      assert.ok(d.summary.length > 0);
    }
  });
});
