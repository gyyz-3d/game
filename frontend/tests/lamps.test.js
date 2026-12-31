import assert from "node:assert/strict";
import { DataTexture, Group, Points } from "three";
import { lampAtlas } from "../scripts/lamps.mjs";
import {
  faceSize,
  fixtures,
  gallery,
  international,
  lampColumns,
  lampRows,
} from "../src/world/campus-lamps.ts";
import { lampAtlas as layout } from "../src/world/reflection-views.ts";
import { CampusHalos } from "../src/world/scenery-halos.ts";
import { daylight, WeatherUniforms } from "../src/world/scenery-light.ts";
import { release } from "../src/world/stream.ts";

Deno.test("lamp depths keep the first wall on each axis, leaving open faces and neighbouring tiles clear", () => {
  const wall = (axis, distance) => {
    const vertices = [];
    for (const [a, b] of [[-2, -2], [2, -2], [0, 2]]) {
      const p = [0, 0, 0, 0];
      p[axis] = distance;
      p[(axis + 1) % 3] = a;
      p[(axis + 2) % 3] = b;
      vertices.push(...p);
    }
    return { vertices, tri: [0, 4, 8], left: -6, right: 6, front: -6, back: 6 };
  };
  const lamp = { position: [0, 0, 0], radius: 1, zone: "courts" };
  const blocks = [wall(0, 2), wall(1, -3), wall(2, 4), wall(0, 5), wall(2, .1)];
  const data = lampAtlas(blocks, [lamp, { ...lamp, position: [60, 0, 0] }]);
  const at = (column, row) =>
    data[(row * faceSize + 32) * layout.width + column * faceSize + 32];
  assert.equal(at(0, 0), 32);
  assert.equal(at(1, 1), 48);
  assert.equal(at(2, 0), 64);
  assert.equal(at(0, 1), 255);
  assert.equal(at(1, 0), 255);
  assert.equal(at(2, 1), 255);
  assert.equal(at(3, 0), 255);
  assert.equal(at(4, 1), 255);
  assert.equal(data.length / layout.strips, 1966080);
});

Deno.test("lamp bake clips walls crossing the light plane before projecting them", () => {
  const block = {
    vertices: [-2, -2, -1, 0, 2, -2, 5, 0, 0, 2, 2, 0],
    tri: [0, 4, 8],
    left: -2,
    right: 2,
    front: -1,
    back: 5,
  };
  const data = lampAtlas([block], [{
    position: [0, 0, 0],
    radius: 1,
    zone: "courts",
  }]);
  // z = 2 + 1.5x, sampled just to the right of the optical axis.
  const k = 32 * layout.width + 2 * faceSize + 32;
  assert.equal(data[k], Math.round(32 / (1 - 1.5 / 64)));
  assert.equal(data[k + 7], Math.round(32 / (1 - 1.5 * 15 / 64)));
});

Deno.test("one halo per fitting, including only one set of tubes in the three teaching courts", () => {
  assert.equal(fixtures.length, 297);
  assert.equal(new Set(fixtures.map((f) => f.position.join("/"))).size, 297);
  assert.ok(Number.isInteger(lampColumns) && Number.isInteger(lampRows));
  assert.ok(fixtures.length <= lampColumns * lampRows);
  // Diffuser bounds measured on the actual exported meshes. Allow for
  // independent quantisation offsets between split buildings.
  for (
    const [id, xyz] of [[0, [267.66, 5.09, 470.19]], [gallery, [
      208.82,
      7.13,
      457.79,
    ]], [international, [624.57, 2.82, 330.64]]]
  ) {
    for (const [i, v] of xyz.entries()) {
      assert.ok(Math.abs(fixtures[id].position[i] - v) < .01);
    }
  }
  const state = new WeatherUniforms();
  const halos = new CampusHalos(state);
  const root = new Group();
  halos.prepare("details-courts", root);
  halos.prepare("base", root);
  assert.equal(root.children.length, 0);
  halos.prepare("courts", root);
  assert.equal(root.children.length, 1);
  const batch = root.children[0];
  assert.ok(batch instanceof Points);
  assert.equal(batch.geometry.attributes.position.count, 198);
  const m = batch.material;
  assert.ok(m.depthTest && !m.depthWrite);
  const env = {
    models: 2,
    quality: 2,
    hour: 20.5,
    season: "summer",
    weather: "clear",
    sky: "clear",
    elapsed: 0,
    wind: 0,
  };
  daylight(state, env);
  halos.update(env);
  assert.equal(m.visible, false);
  state.surfaces.maps.lamps.value = new DataTexture();
  for (
    const diff of [
      { indoors: true },
      { district: true },
      { models: 1 },
      { quality: 0 },
      { hour: 12 },
      {},
    ]
  ) {
    const e = { ...env, ...diff };
    daylight(state, e);
    halos.update(e);
    assert.equal(m.visible, Object.keys(diff).length === 0);
  }
  let released = 0, retired = 0;
  m.addEventListener("dispose", () => released++);
  batch.geometry.addEventListener("dispose", () => retired++);
  release(root);
  assert.equal(released, 0);
  assert.equal(retired, 1);
  halos.dispose();
  assert.equal(released, 1);
  state.surfaces.dispose();
  state.grain.value.dispose();
});
