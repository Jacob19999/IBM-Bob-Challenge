import assert from "node:assert/strict";
import { test } from "node:test";
import { detailedEstimate } from "../packages/transport/src/index.js";
import { nearestMetar } from "../packages/transport/src/noaa.js";

const minneapolis = { lat: 44.978, lng: -93.265 };
const saintPaul = { lat: 44.946, lng: -93.103 };
const brainerd = { lat: 46.352, lng: -94.202 };
const denver = { lat: 39.739, lng: -104.990 };
const roadSuccess = (minutes: number) => Response.json({
  code: "Ok",
  routes: [{ duration: minutes * 60, distance: 48180 }],
});
const noRoad = () => Response.json({ code: "NoRoute" }, { status: 400 });
const clear = {
  icaoId: "KTEST",
  reportTime: "2026-12-10T12:00:00Z",
  visib: 10,
  wspd: 5,
  clouds: [{ cover: "BKN", base: 6000 }],
};
const config = { awsLocationApiKey: "", osrmBaseUrl: "http://osrm.test" };

test("transport estimates from road and aviation weather fixtures", async (t) => {
  let road: () => Response = () => roadSuccess(22);
  let weather = (_url: URL): Response => Response.json([clear]);
  t.mock.method(globalThis, "fetch", async (input: URL | string) => {
    const url = new URL(input);
    return url.hostname === "osrm.test" ? road() : weather(url);
  });

  await t.test("short trip recommends road routing and retains the rotor option", async () => {
    const estimate = await detailedEstimate(minneapolis, saintPaul, config);
    assert.equal(estimate.recommendedMode, "ground");
    assert.equal(estimate.routingSource, "OSRM");
    assert.equal(estimate.groundMinutes, 22);
    assert.equal(estimate.groundMiles, 29.9);
    assert.equal(estimate.airBreakdown?.airSubmode, "rotor_wing");
  });

  await t.test("longer regional trip recommends rotor-wing when it saves time", async () => {
    road = () => roadSuccess(170);
    const estimate = await detailedEstimate(brainerd, minneapolis, config);
    assert.equal(estimate.recommendedMode, "air");
    assert.equal(estimate.airBreakdown?.airSubmode, "rotor_wing");
    assert.ok(estimate.airBreakdown.hemsBaseName);
    assert.ok(estimate.timeSavedMinutes > 20);
  });

  await t.test("interstate trip recommends fixed-wing with airport transfers", async () => {
    road = () => roadSuccess(900);
    const estimate = await detailedEstimate(minneapolis, denver, config);
    assert.equal(estimate.recommendedMode, "air");
    assert.equal(estimate.airBreakdown?.airSubmode, "fixed_wing");
    assert.ok(estimate.airBreakdown.originAirport?.startsWith("MSP"));
    assert.ok(estimate.airBreakdown.destAirport?.startsWith("DEN"));
    assert.ok(estimate.airBreakdown.rotorRangeExceeded);
  });

  await t.test("router outage retains the estimated-road fallback", async () => {
    road = () => new Response(null, { status: 503 });
    const estimate = await detailedEstimate(minneapolis, saintPaul, config);
    assert.equal(estimate.routingSource, "Haversine");
    assert.ok(estimate.groundMinutes && estimate.groundMinutes > 0);
  });

  await t.test("a definitive no-road response does not invent a ground route", async () => {
    road = noRoad;
    const estimate = await detailedEstimate(minneapolis, saintPaul, config);
    assert.equal(estimate.groundMinutes, null);
    assert.equal(estimate.recommendedMode, "air");
  });

  await t.test("an out-of-coverage trip does not advertise either flight option", async () => {
    road = () => roadSuccess(55);
    const estimate = await detailedEstimate({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }, config);
    assert.equal(estimate.coverageGated, true);
    assert.equal(estimate.airMinutes, null);
    assert.equal(estimate.recommendedMode, "ground");
  });

  await t.test("fractional visibility and obscured ceilings survive METAR parsing", async () => {
    weather = () => Response.json([{ ...clear, visib: "M1/4", clouds: [{ cover: "OVX", base: 0 }] }]);
    const observation = await nearestMetar(minneapolis.lat, minneapolis.lng);
    assert.ok(observation);
    assert.equal(observation.visibilityMi, 0.25);
    assert.equal(observation.visibilityBelowReported, true);
    assert.equal(observation.ceilingFt, 0);
  });

  await t.test("below-limits weather at the receiving airport blocks fixed-wing", async () => {
    road = () => roadSuccess(900);
    weather = (url) => {
      const minLatitude = Number(url.searchParams.get("bbox")?.split(",")[0]);
      return Response.json(minLatitude < 42 ? [{ ...clear, icaoId: "KDST", visib: 0.1 }] : [clear]);
    };
    const estimate = await detailedEstimate(minneapolis, denver, config);
    assert.equal(estimate.weatherGated, true);
    assert.equal(estimate.airMinutes, null);
    assert.equal(estimate.recommendedMode, "ground");
    assert.equal(estimate.metar?.station, "KDST");
  });

  await t.test("rotor-only weather veto keeps the eligible fixed-wing option", async () => {
    road = () => roadSuccess(400);
    weather = () => Response.json([{ ...clear, visib: "3/4" }]);
    const estimate = await detailedEstimate(
      { lat: 44.012, lng: -92.480 },
      { lat: 46.786, lng: -92.099 },
      config,
    );
    assert.equal(estimate.recommendedMode, "air");
    assert.equal(estimate.airBreakdown?.airSubmode, "fixed_wing");
    assert.equal(estimate.weatherGated, false);
  });
});
