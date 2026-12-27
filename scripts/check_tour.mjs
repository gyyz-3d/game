// Exercise the actual compiled navigation data, including point 0 and the nearby
// library / centenary markers. Run from verify.py without browser dependencies.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { inflateSync } from "node:zlib";
import {
  CampusTour,
  matchMarkers,
  nearbyTour,
  tourPath,
} from "../frontend/src/runtime/tour.ts";
import { Action, player } from "../frontend/src/runtime/model.ts";
const load = (name) =>
  readFileSync(resolve(import.meta.dirname, "../src/game", name));
const catalog = JSON.parse(load("tour-v1.json")).landmarks;
const w = new WebAssembly.Instance(
  new WebAssembly.Module(load("assets/engine/engine.wasm")),
  {
    wasi_snapshot_preview1: {
      fd_write: () => 0,
      fd_seek: () => 0,
      fd_close: () => 0,
    },
    browser: { sound() {} },
  },
).exports;
w._initialize();
const data = inflateSync(load("assets/data/nav.zlib"));
const ptr = w.reserve(data.length);
new Uint8Array(w.memory.buffer, ptr, data.length).set(data);
w.start(42);
const points = Array.from({ length: 34 }, (_, id) => {
  const start = w.mark(id, 0);
  const buffer = Buffer.from(w.memory.buffer);
  return {
    id,
    name: buffer.toString("utf8", start, buffer.indexOf(0, start)),
    x: w.markXY(id, 0),
    y: w.markXY(id, 1),
  };
});
const location = new URL("file:///game.html");
const stops = matchMarkers(catalog, points);
assert.equal(stops.length, catalog.length);
assert.equal(stops.length, 4);
assert.equal(
  matchMarkers(catalog, points.map((p) => ({ ...p, name: "?" }))).length,
  0,
);
function snapshot() {
  w.advance(.016, 0, 0, 0, 0, 0);
  w.snapshot(1.5, .016);
  return new Float32Array(w.memory.buffer, w.framePtr(0), 160);
}
for (const lang of ["zh", "en"]) {
  location.search = "?lang=" + lang;
  for (const stop of stops) {
    location.hash = "#landmark=" + stop.id;
    const tour = new CampusTour(catalog, location);
    if (player(snapshot()).firstPerson) w.action(Action.view, 0);
    tour.start(w, points);
    const d = snapshot();
    assert.equal(d[74], 1);
    assert.ok(Math.hypot(d[128] - stop.marker.x, d[129] - stop.marker.y) < .1);
    assert.equal(nearbyTour(stops, points, player(d), tour.selected), stop);
    const prefix = lang === "en" ? "/en/tour/" : "/tour/";
    assert.equal(
      tourPath(tour.request.lang, tour.request.origin),
      prefix + location.hash,
    );
    w.action(Action.teleport, 18);
    assert.equal(
      nearbyTour(stops, points, player(snapshot()), tour.selected),
      undefined,
    );
    assert.equal(tour.request.origin.id, stop.id);
  }
}
const ambiguous = snapshot().slice();
ambiguous[128] = -186.5;
ambiguous[129] = 32;
assert.equal(nearbyTour(stops, points, player(ambiguous)), undefined);
const position = snapshot().slice();
const library = stops.find((s) => s.id === "library");
position[128] = library.marker.x;
position[129] = library.marker.y;
assert.equal(nearbyTour(stops, points, player(position)), library);
position[90] = 1;
assert.equal(nearbyTour(stops, points, player(position), 7), undefined);
position[90] = 0;
position[75] = 0;
assert.equal(nearbyTour(stops, points, player(position), 7), undefined);
console.log(
  "Verified four tour arrivals, ambiguous areas and return paths in both languages",
);
