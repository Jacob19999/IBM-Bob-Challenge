import { createServer } from "node:http";

// Used by test-web-workflows.mjs. Start the web app with
// OSRM_BASE_URL=http://127.0.0.1:3102 and
// NOAA_METAR_BASE=http://127.0.0.1:3102/metar in its environment.
// Leave real routing, database, voice, and model credentials unset.
const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  response.setHeader("content-type", "application/json");
  if (url.pathname.startsWith("/route/v1/driving/")) {
    const coordinates = url.pathname.split("/").at(-1)?.split(";").map((point) => point.split(",").map(Number));
    if (!coordinates || coordinates.length !== 2 || coordinates.some((point) => point.length !== 2 || !point.every(Number.isFinite))) {
      response.writeHead(400).end(JSON.stringify({ code: "InvalidQuery" }));
      return;
    }
    const [[originLng, originLat], [destLng, destLat]] = coordinates;
    const miles = Math.hypot((destLng - originLng) * 48, (destLat - originLat) * 69) * 1.3;
    response.end(JSON.stringify({
      code: "Ok",
      routes: [{ duration: Math.max(60, miles * 3600 / 45), distance: miles * 1609.344 }],
    }));
  } else if (url.pathname === "/metar") {
    response.end(JSON.stringify([{
      icaoId: "KTEST",
      reportTime: "2026-12-10T12:00:00Z",
      visib: 10,
      wspd: 5,
      clouds: [{ cover: "BKN", base: 6000 }],
    }]));
  } else {
    response.writeHead(404).end("{}");
  }
});

server.listen(3102, "127.0.0.1", () => console.log("Transport test fixtures listening on 127.0.0.1:3102"));
