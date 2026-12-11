import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { allMechanisms, CaseInputSchema } from "@triaggent/shared";

const base = {
  patientLocation: { zip: "56001" },
  ageYears: 40,
  tbsaPercent: 12,
  mechanism: "flame",
};

describe("CaseInputSchema", () => {
  test("applies defaults for optional fields", () => {
    const c = CaseInputSchema.parse(base);
    assert.equal(c.patientCount, 1);
    assert.equal(c.inhalationInjury, false);
    assert.deepEqual(c.additionalMechanisms, []);
    assert.deepEqual(c.comorbidities, []);
  });

  test("accepts every supported location format", () => {
    const locations = [
      { lat: 44.16, lng: -94.0 },
      { zip: "56001" },
      { city: "Mankato", state: "MN" },
      { address: "1025 Marsh St, Mankato, MN" },
    ];
    for (const patientLocation of locations) {
      assert.ok(CaseInputSchema.safeParse({ ...base, patientLocation }).success, JSON.stringify(patientLocation));
    }
  });

  test("rejects TBSA outside 0–100", () => {
    assert.equal(CaseInputSchema.safeParse({ ...base, tbsaPercent: 101 }).success, false);
    assert.equal(CaseInputSchema.safeParse({ ...base, tbsaPercent: -1 }).success, false);
  });

  test("rejects negative or fractional ages", () => {
    assert.equal(CaseInputSchema.safeParse({ ...base, ageYears: -1 }).success, false);
    assert.equal(CaseInputSchema.safeParse({ ...base, ageYears: 4.5 }).success, false);
  });

  test("rejects unknown mechanisms", () => {
    assert.equal(CaseInputSchema.safeParse({ ...base, mechanism: "radiation" }).success, false);
  });

  test("rejects a secondary mechanism that repeats the primary", () => {
    const r = CaseInputSchema.safeParse({ ...base, additionalMechanisms: ["flame"] });
    assert.equal(r.success, false);
  });

  test("rejects duplicate secondary mechanisms", () => {
    const r = CaseInputSchema.safeParse({ ...base, additionalMechanisms: ["chemical", "chemical"] });
    assert.equal(r.success, false);
  });

  test("an inhalation mechanism switches on the inhalation injury flag", () => {
    assert.equal(CaseInputSchema.parse({ ...base, additionalMechanisms: ["inhalation"] }).inhalationInjury, true);
    assert.equal(CaseInputSchema.parse({ ...base, mechanism: "inhalation" }).inhalationInjury, true);
  });

  test("caps mass-casualty patient count at 50", () => {
    assert.equal(CaseInputSchema.safeParse({ ...base, patientCount: 50 }).success, true);
    assert.equal(CaseInputSchema.safeParse({ ...base, patientCount: 51 }).success, false);
    assert.equal(CaseInputSchema.safeParse({ ...base, patientCount: 0 }).success, false);
  });
});

describe("allMechanisms", () => {
  test("puts the primary mechanism first", () => {
    assert.deepEqual(allMechanisms({ mechanism: "flame", additionalMechanisms: ["chemical", "inhalation"] }), ["flame", "chemical", "inhalation"]);
  });

  test("drops a repeated primary and handles missing extras", () => {
    assert.deepEqual(allMechanisms({ mechanism: "scald", additionalMechanisms: ["scald", "contact"] }), ["scald", "contact"]);
    assert.deepEqual(allMechanisms({ mechanism: "scald" }), ["scald"]);
    assert.deepEqual(allMechanisms({ mechanism: "scald", additionalMechanisms: null }), ["scald"]);
  });
});
