import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  classifyAbaCriteria,
  evaluateCase,
  uniqueRequiredTags,
} from "../../packages/criteria-packs/burn/src/rules.js";
import { makeCase } from "./fixtures.js";

function rules(hits: { rule: string }[]): string[] {
  return hits.map((h) => h.rule);
}

describe("evaluateCase rule hits", () => {
  test("TBSA bands map to the right rule and weight", () => {
    const bands: [number, string, number][] = [
      [5, "tbsa_<10", 3],
      [10, "tbsa_10_20", 6],
      [20, "tbsa_20_40", 8],
      [40, "tbsa_20_40", 8],
      [45, "tbsa_>40", 10],
    ];
    for (const [tbsa, rule, weight] of bands) {
      const hit = evaluateCase(makeCase({ tbsaPercent: tbsa })).find((h) => h.rule.startsWith("tbsa"));
      assert.equal(hit?.rule, rule, `TBSA ${tbsa}%`);
      assert.equal(hit?.weight, weight, `TBSA ${tbsa}%`);
    }
  });

  test("zero TBSA produces no TBSA rule", () => {
    assert.deepEqual(rules(evaluateCase(makeCase({ tbsaPercent: 0 }))), []);
  });

  test("superficial burns skip TBSA rules entirely", () => {
    const hits = evaluateCase(makeCase({ tbsaPercent: 50, burnDepth: "superficial" }));
    assert.ok(!rules(hits).some((r) => r.startsWith("tbsa")));
  });

  test("high-risk regions are listed in the rationale", () => {
    const hit = evaluateCase(makeCase({ burnRegions: ["face", "other", "hands"] })).find((h) => h.rule === "high_risk_region");
    assert.ok(hit);
    assert.match(hit.rationale, /face, hands/);
  });

  test("inhalation mechanism and injury tag Level 1 trauma", () => {
    const hits = evaluateCase(makeCase({ mechanism: "inhalation" }));
    assert.ok(rules(hits).includes("inhalation_mechanism"));
    assert.ok(rules(hits).includes("inhalation_injury"));
    assert.ok(hits.filter((h) => h.rule.startsWith("inhalation")).every((h) => h.tag === "level_1_trauma"));
  });

  test("low- and high-voltage electrical are distinguished", () => {
    assert.ok(rules(evaluateCase(makeCase({ mechanism: "electrical", electricalVoltage: "low" }))).includes("low_voltage_electrical"));
    assert.ok(rules(evaluateCase(makeCase({ mechanism: "electrical", electricalVoltage: "high" }))).includes("electrical_burn"));
  });

  test("concomitant trauma only scores when trauma is dominant", () => {
    assert.ok(!rules(evaluateCase(makeCase({ concomitantTrauma: true }))).includes("trauma_dominant"));
    const hit = evaluateCase(makeCase({ concomitantTrauma: true, traumaDominant: true })).find((h) => h.rule === "trauma_dominant");
    assert.equal(hit?.weight, 10);
  });

  test("pediatric patients tag a pediatric burn center", () => {
    const hit = evaluateCase(makeCase({ ageYears: 3 })).find((h) => h.rule === "pediatric");
    assert.equal(hit?.tag, "pediatric_burn");
  });
});

describe("uniqueRequiredTags", () => {
  test("deduplicates tags across hits", () => {
    const hits = evaluateCase(makeCase({ tbsaPercent: 25, burnDepth: "full_thickness", burnRegions: ["face"], ageYears: 8 }));
    assert.deepEqual(uniqueRequiredTags(hits).sort(), ["aba_verified_burn", "pediatric_burn"]);
  });

  test("returns nothing for no hits", () => {
    assert.deepEqual(uniqueRequiredTags([]), []);
  });
});

describe("classifyAbaCriteria", () => {
  test("lists each qualifying trigger", () => {
    const v = classifyAbaCriteria(makeCase({ tbsaPercent: 15 }));
    assert.equal(v.met, true);
    assert.deepEqual(v.triggers, ["TBSA 15% (>=10%)"]);
    assert.equal(v.reason, "Meets ABA criteria: TBSA 15% (>=10%).");
  });

  test("combines several triggers", () => {
    const v = classifyAbaCriteria(makeCase({ tbsaPercent: 45, burnDepth: "full_thickness", ageYears: 4 }));
    assert.equal(v.met, true);
    assert.deepEqual(v.triggers, ["TBSA 45% (>40%)", "Full-thickness burn", "Pediatric (age 4)"]);
  });

  test("explains why a small adult burn does not meet criteria", () => {
    const v = classifyAbaCriteria(makeCase());
    assert.equal(v.met, false);
    assert.deepEqual(v.triggers, []);
    assert.match(v.reason, /TBSA 5% is below the 10% ABA threshold/);
    assert.match(v.reason, /adult patient/);
    assert.match(v.reason, /no high-risk anatomic sites/);
  });

  test("comorbidities and pain alone are not qualifying triggers", () => {
    const v = classifyAbaCriteria(makeCase({ comorbidities: ["copd"], poorlyControlledPain: true }));
    assert.equal(v.met, false);
  });

  test("low-voltage electrical is called out in the unmet reason", () => {
    const v = classifyAbaCriteria(makeCase({ mechanism: "electrical", electricalVoltage: "low" }));
    assert.equal(v.met, false);
    assert.match(v.reason, /low-voltage \(<1000V\) injury/);
  });
});
