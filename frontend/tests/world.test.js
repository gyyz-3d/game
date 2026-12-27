import assert from "node:assert/strict";
import {
  Conditions,
  defaults,
  setSeason,
  setSky,
  setWeather,
} from "../src/world/conditions.ts";
import {
  districtIndex,
  gameLandmarks,
  matches,
  rooms,
  routes,
  shareURL,
  snapshot,
} from "../src/world/directory.ts";
import { portals } from "../src/world/portals.ts";
import { crossesDoor, fromDoor, nearbyDoor } from "../src/world/passage.ts";
import { nearbyZones } from "../src/world/stream.ts";
import catalog from "../../src/world/landmarks.json" with { type: "json" };

Deno.test("snow and rain are exclusive, and clearing snow keeps winter", () => {
  const p = defaults();
  const clock = new Conditions(p, false, () => {});
  setSky(p, 2);
  setWeather(p, 2);
  assert.deepEqual([p.season, p.sky, p.weather], ["winter", "clear", "heavy"]);
  clock.update(320);
  assert.equal(p.weather, "heavy");
  setWeather(p, 0);
  assert.deepEqual([p.season, p.weather], ["winter", "clear"]);
  p.autoWeather = true;
  for (const weather of ["light", "heavy", "light", "settled", "clear"]) {
    assert.equal(clock.update(80).weather, weather);
  }
  setSeason(p, 0);
  assert.equal(p.autoWeather, false);
  setWeather(p, 1);
  setSky(p, 1);
  assert.equal(p.weather, "clear");
});

Deno.test("a shared moment freezes the sky, view and local clock without copying settings or origin", () => {
  const p = {
    ...defaults(),
    clock: "cycle",
    hour: 18,
    season: "winter",
    weather: "settled",
  };
  const clock = new Conditions(p, false, () => {});
  assert.equal(clock.update(300).hour, 0);
  p.clock = "local";
  assert.equal(clock.update(1, false, 0).hour, 8);
  p.autoWeather = true;
  const pose = { x: 290.76, y: 1.59, z: 465, yaw: -.0343 };
  const share = new URL(
    shareURL(
      "https://example.org/game/?test=1#landmark=library",
      "en",
      "yiqun-model",
      { pose, state: p, first: true, pitch: .35 },
    ),
  );
  assert.equal(share.hash, "");
  assert.deepEqual([...share.searchParams.keys()], ["lang", "place", "scene"]);
  const scene = snapshot(share.searchParams);
  assert.deepEqual(scene.pose, pose);
  assert.equal(scene.first, true);
  assert.deepEqual(scene.preferences, {
    hour: 8,
    clock: "manual",
    autoWeather: false,
    season: "winter",
    weather: "settled",
    sky: "clear",
  });
  share.searchParams.set("sky", "rain");
  assert.equal(snapshot(share.searchParams), undefined);
});

Deno.test("render effects, geometry cap and advisory have independent lifetimes", () => {
  const p = { ...defaults(), models: "high", effects: "high" };
  let hints = 0;
  const web = new Conditions(p, true, () => hints++);
  const desktop = new Conditions(
    { ...p, models: "high", effects: "low" },
    false,
    () => {},
    2,
  );
  assert.deepEqual([web.env.models, web.env.quality], [1, 2]);
  assert.deepEqual([desktop.env.models, desktop.env.quality], [2, 0]);
  const auto = new Conditions(defaults(), true, () => {});
  for (let i = 0; i < 130; i++) {
    web.sample(.1);
    auto.sample(.1);
  }
  assert.equal(hints, 1);
  assert.equal(web.update(0).quality, 2);
  assert.deepEqual([auto.update(0).models, auto.env.quality], [0, 0]);
});

Deno.test("the bilingual index finds original activities without changing the tour catalog", () => {
  const before = structuredClone(catalog.landmarks);
  const list = gameLandmarks(catalog.landmarks);
  assert.deepEqual(catalog.landmarks, before);
  const ids = new Set(list.map((p) => p.id));
  for (const route of routes) {
    for (const id of route.ids) assert.ok(ids.has(id), id);
  }
  assert.equal(matches(list, "室内场景").length, rooms.length);
  assert.equal(matches(list, "ＹＹＨ")[0].id, "lake");
  assert.equal(matches(list, "qí chē").length, 2);
  assert.equal(matches(districtIndex, "district").length, 30);
  for (const entry of [...list, ...districtIndex]) {
    assert.ok(
      entry.description.zh.trim() && entry.description.en.trim(),
      entry.id,
    );
  }
});

Deno.test("Yiqun sight lines prioritize the scene ahead and keep the low model budget", () => {
  const pose = { x: 290.76, y: 1.59, z: 465, yaw: -.0343 };
  const zones = (at, tier) =>
    nearbyZones(
      catalog.landmarks,
      at,
      0,
      tier,
      new Set(["plaza", "bi-garden"]),
    );
  assert.deepEqual(zones(pose, 1), ["plaza", "garden"]);
  assert.deepEqual(zones({ ...pose, z: 516 }, 1), ["plaza", "courts"]);
  assert.deepEqual(zones({ ...pose, yaw: Math.PI }, 1), ["plaza", "bi-garden"]);
  assert.deepEqual(zones(pose, 0), ["plaza"]);
  assert.deepEqual(zones({ ...pose, y: 110 }, 2), []);
});

Deno.test("paired doors preserve residence slots, stairs and exit direction", () => {
  assert.equal(portals.length, 22);
  for (const door of portals) {
    assert.equal(nearbyDoor(door.outside), door, door.label.en);
    assert.equal(nearbyDoor(door.inside, door), door, door.label.en);
    for (const [side, inside] of [[door.outside, false], [door.inside, true]]) {
      assert.ok(crossesDoor(side, door, inside, side.yaw));
      assert.equal(crossesDoor(side, door, inside, fromDoor(side).yaw), false);
      assert.equal(
        nearbyDoor({ ...side, y: side.y + 4 }, inside ? door : undefined),
        undefined,
      );
    }
  }
});
