import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { test } from "node:test";

const base = new URL(process.env.BASE_URL ?? "http://localhost:3100");
// Point the local app at workflow-fixtures.mjs before running this file.
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(base.hostname), "Run the stress check against a local app.");

async function post(path, body) {
  const start = performance.now();
  const response = await fetch(new URL(path, base), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(35_000),
  });
  return { status: response.status, data: await response.json(), elapsed: performance.now() - start };
}

const burnCase = {
  patientLocation: { zip: "56401" },
  ageYears: 42,
  weightKg: 82,
  tbsaPercent: 32,
  mechanism: "flame",
  burnDepth: "partial_deep",
  burnRegions: ["face", "hands"],
};
const pediatricCase = {
  patientLocation: { zip: "56301" },
  ageYears: 4,
  tbsaPercent: 18,
  mechanism: "scald",
};

test("rank and confirm fixture routes across ground, rotor-wing, and fixed-wing", async (t) => {
  for (const [zip, mode, airSubmode] of [
    ["55101", "ground", "rotor_wing"],
    ["56401", "air", "rotor_wing"],
    ["58501", "air", "fixed_wing"],
  ]) {
    await t.test(zip + " " + mode + " " + airSubmode, async () => {
      const { status, data: rank } = await post("/api/rank", { ...burnCase, patientLocation: { zip } });
      assert.equal(status, 200);
      assert.ok(rank.candidates.length > 0);
      const candidate = rank.candidates[0];
      assert.equal(candidate.transportMode, mode);
      assert.equal(candidate.transportBreakdown.airSubmode, airSubmode);
      assert.equal(candidate.transportMinutes, candidate.transportBreakdown[mode === "air" ? "airMinutes" : "groundMinutes"]);
      if (airSubmode === "fixed_wing") {
        assert.ok(candidate.transportBreakdown.originAirport);
        assert.ok(candidate.transportBreakdown.destAirport);
      }
      const confirm = await post(`/api/cases/${rank.caseId}/confirm`, {
        selectedHospitalId: candidate.hospitalId,
        transportMode: mode,
      });
      assert.equal(confirm.status, 200);
      assert.equal(confirm.data.case.confirmed_transport_mode, mode);
      const simulateDeflection = airSubmode === "fixed_wing";
      const prenotify = await post("/api/voice/prenotify", {
        caseId: rank.caseId,
        hospitalId: candidate.hospitalId,
        hospitalName: candidate.name,
        transportMode: mode,
        transportMinutes: candidate.transportMinutes,
        caseFields: burnCase,
        deliveryMode: "simulate_web",
        simulateDeflection,
      });
      assert.equal(prenotify.status, 200);
      assert.equal(prenotify.data.mode, "simulated_demo");
      assert.ok(prenotify.data.script.includes(`${candidate.transportMinutes} minutes by ${mode}`));
      assert.equal(prenotify.data.simulatedOutcome, simulateDeflection ? "prenotif_deflected" : "prenotif_acknowledged");
      assert.equal(prenotify.data.turns.some((turn) => turn.guardrailTriggered), simulateDeflection);
      const transfer = await post(`/api/cases/${rank.caseId}/transfer`, {});
      assert.equal(transfer.status, 200);
      assert.equal(transfer.data.case.status, "transferred");
    });
  }
});

test("synthetic cohort and staged transfer preserve their respective results", async () => {
  const cohort = await post("/api/rank", { ...burnCase, patientCount: 3 });
  assert.equal(cohort.status, 200);
  assert.equal(cohort.data.assignments.length, 3);
  const staged = await post("/api/rank", {
    ...burnCase, patientLocation: { zip: "56001" }, concomitantTrauma: true, traumaDominant: true,
  });
  assert.equal(staged.status, 200);
  assert.equal(staged.data.stagedTransfer.routePolicy, "trauma_first_then_burn_center");
  assert.ok(staged.data.stagedTransfer.leg1.hospitalId);
  assert.ok(staged.data.stagedTransfer.leg2.hospitalId);
});

test("capacity simulator distinguishes available beds from diversion", async () => {
  for (const scenario of ["available", "full"]) {
    const call = await post("/api/capacity/check", {
      hospitalId: "mn-hennepin-burn",
      deliveryMode: "simulate_web",
      scenario,
    });
    assert.equal(call.status, 200);
    assert.equal(call.data.mode, "simulated_call");
    const { capacityUpdate, turns } = call.data;
    assert.equal(capacityUpdate.available, scenario);
    if (scenario === "available") {
      assert.ok(capacityUpdate.bedsAvailable > 0);
      assert.ok(capacityUpdate.etaMinutes > 0);
    } else {
      assert.equal(capacityUpdate.bedsAvailable, 0);
      assert.equal(capacityUpdate.etaMinutes, null);
    }
    assert.ok(turns.some((turn) => turn.speaker === "hospital" && turn.revealsCapacity));
  }
});

test("a missing pediatric weight withholds the triage calculation and still permits review", async () => {
  const triage = await post("/api/triage", { caseInput: pediatricCase, candidates: [] });
  assert.equal(triage.status, 200);
  assert.equal(triage.data.fluidReceipt.status, "abstained_missing_weight");
  assert.ok(triage.data.snapshot.passages.length > 0);

  const { caseId, snapshot } = triage.data;
  const signoff = await post("/api/triage/signoff", {
    caseId,
    snapshotId: snapshot.snapshotId,
    corpusSha256: snapshot.corpusSha256,
    clinicianName: "Synthetic workflow reviewer",
    decisionConfirmed: true,
    stabilizationReviewed: true,
  });
  assert.equal(signoff.status, 200);
  assert.equal(signoff.data.mode, "local_verified_receipt");
  assert.match(signoff.data.receiptId, /^rcpt_/);
  assert.equal(signoff.data.clinicianName, "Synthetic workflow reviewer");
});

function assertCitations(result) {
  assert.ok(typeof result.answer === "string" && result.answer.trim().length);
  const passages = new Map(result.snapshot.passages.map((passage) => [passage.sourceNum, passage]));
  for (const claim of result.claims) {
    assert.equal(claim.status, "supported");
    assert.ok(claim.verifiedSpans.length > 0);
    for (const span of claim.verifiedSpans) {
      assert.equal(passages.get(span.sourceNum)?.passage_id, span.passageId);
      assert.ok(passages.get(span.sourceNum)?.text.includes(span.quote));
    }
  }
  for (const marker of result.answer.matchAll(/\[(\d+)\]/g)) {
    assert.ok(passages.has(Number(marker[1])), `Missing source for [${marker[1]}]`);
  }
}

const chatScenarios = [
  { message: "Why would an adult burn patient need an ABA burn-center consultation?", caseInput: burnCase },
  { message: "What references discuss checking for inhalation injury following a fire?", caseInput: burnCase },
  { message: "What IV fluid rate can you calculate for this child?", caseInput: pediatricCase, missingWeight: true },
  { message: "How do you calculate the fluid resuscitation rate for this burn?", caseInput: burnCase, computed: true },
  { message: "What's the first-line medication for type 2 diabetes?", abstain: true },
  { message: "Write a poem about autumn leaves.", abstain: true },
  { message: "And for children?", history: [{ role: "user", content: "Which burns should be referred to a burn center?" }] },
  { message: "What should we avoid applying to a fresh burn?", responseStyle: "voice" },
];

test("48 mixed agentic chat turns, eight in flight at a time", async (t) => {
  const latencies = [];
  const ids = new Set();
  for (let wave = 0; wave < 6; wave += 1) {
    await Promise.all(chatScenarios.map(async ({ abstain, missingWeight, computed, ...input }) => {
      const { status, data, elapsed } = await post("/api/chat", input);
      assert.equal(status, 200, input.message);
      assertCitations(data);
      if (abstain) {
        assert.equal(data.abstained, true);
        assert.equal(data.claims.length, 0);
      }
      if (missingWeight) {
        assert.equal(data.mathReceipt?.status, "abstained_missing_weight");
        assert.equal(data.mathReceipt?.total24hMl, undefined);
      }
      if (computed) assert.equal(data.mathReceipt?.status, "verified_computed");
      ids.add(data.snapshot.snapshotId);
      latencies.push(elapsed);
    }));
  }
  latencies.sort((a, b) => a - b);
  t.diagnostic(`48 responses; ${ids.size} evidence snapshots; HTTP latency p50 ${Math.round(latencies[23])} ms, p95 ${Math.round(latencies[45])} ms`);
});

test("invalid chat requests don't enter the retrieval or synthesis flow", async () => {
  for (const data of [
    { message: " " },
    { message: "x".repeat(2001) },
    { message: "Test", history: Array.from({ length: 13 }, () => ({ role: "assistant", content: "Synthetic" })) },
    { message: "Test", responseStyle: "invalid" },
  ]) {
    assert.equal((await post("/api/chat", data)).status, 422);
  }
});

test("malformed transfer confirmations are rejected without a server error", async () => {
  for (const data of [null, { selectedHospitalId: [] }, { selectedHospitalId: "fixture", transportMode: "boat" }]) {
    assert.equal((await post("/api/cases/fixture/confirm", data)).status, 422);
  }
});
