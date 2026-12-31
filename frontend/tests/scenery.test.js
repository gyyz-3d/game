import assert from "node:assert/strict";
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  Mesh,
  Vector3,
} from "three";
import { prepareCampus } from "../src/world/scenery-foliage.ts";
import { paintCampus, WeatherUniforms } from "../src/world/scenery-light.ts";
import { fineLayer } from "../src/world/scenery-puddles.ts";
import { release } from "../src/world/stream.ts";

Deno.test("near foliage retires as a set without freeing shared material or thrashing at the cutoff", () => {
  const state = new WeatherUniforms();
  state.models = 2;
  // The north garden's pink calyx produces a cluster at the first vertex.
  const calyx = new Color(0xca3554);
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3),
  );
  geometry.setAttribute(
    "color",
    new Float32BufferAttribute(
      [calyx.r, calyx.g, calyx.b, 1, 1, 1, 1, 1, 1],
      3,
    ),
  );
  geometry.setIndex([0, 1, 2]);
  const paint = paintCampus(state);
  const root = new Group().add(new Mesh(geometry, paint));
  const update = prepareCampus(root, paint, "north", state);
  state.puddles.prepare("north", root);
  const base = root.children.length;
  const eye = new Vector3(), forward = new Vector3(0, 0, -1);
  const move = (z, outdoor = true) =>
    update(eye.set(0, 0, z), forward, .5, outdoor);
  move(5);
  const detail = root.children.slice(base);
  assert.equal(detail.length, 3);
  assert.ok(detail.some((mesh) => mesh.visible));
  let meshes = 0, geometries = 0, materials = 0;
  for (const mesh of detail) {
    assert.equal(mesh.layers.mask, 1 << fineLayer);
    mesh.addEventListener("dispose", () => meshes++);
    mesh.geometry.addEventListener("dispose", () => geometries++);
  }
  detail[0].material.addEventListener("dispose", () => materials++);
  move(26);
  move(4);
  assert.equal(root.children[base], detail[0]);
  move(50);
  assert.equal(root.children.length, base);
  assert.deepEqual([meshes, geometries, materials], [3, 3, 0]);
  move(5);
  assert.equal(root.children.length, base + 3);
  assert.notEqual(root.children[base], detail[0]);
  move(5, false);
  assert.equal(root.children.length, base);
  move(5);
  assert.equal(root.children.length, base + 3);
  state.models = 1;
  move(5);
  assert.equal(root.children.length, base);
  assert.equal(materials, 0);
  release(root);
  assert.deepEqual([meshes, geometries, materials], [3, 3, 1]);
  state.sprigs.value.dispose();
  state.grain.value.dispose();
});

Deno.test("a graduated pane uses one light level across its diagonal and keeps its frame matte", () => {
  for (
    const [zone, tones] of [
      ["residences", [0x163544, 0x203844, 0x52808f, 0x45829c]],
      ["hill", [0x253943, 0x344955, 0x7896a0, 0x6c8d9d]],
      ["intl", [0x325b6d, 0x3d7580, 0x82c4c6, 0x6eb2b8]],
      ["east-sport", [0x27485b, 0x34586b, 0x84b8c8, 0x91c8d3]],
      ["sport", [0x223d51, 0x27465d, 0x3e5871, 0x628ba4]],
      ["courts", [0x203744, 0x293f4b, 0x587887, 0x628694]],
      ["centenary", [0x233e4a, 0x304e56, 0x739aa8, 0x80a8b0]],
      ["services", [0x384448, 0x313a42, 0x5c6c76, 0x4e6874]],
    ]
  ) {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new Float32BufferAttribute([
        -2,
        1,
        0,
        2,
        1,
        0,
        2,
        3,
        0,
        -2,
        3,
        0,
        0,
        1,
        .1,
        0,
        3,
        .1,
        .1,
        3,
        .1,
      ], 3),
    );
    geometry.setAttribute(
      "color",
      new Float32BufferAttribute(
        [...tones, 0x586062, 0x586062, 0x586062].flatMap((c) =>
          new Color(c).toArray()
        ),
        3,
      ),
    );
    geometry.setIndex([2, 0, 1, 3, 0, 2, 4, 5, 6]);
    const state = new WeatherUniforms();
    const material = paintCampus(state);
    const root = new Group().add(new Mesh(geometry, material));
    prepareCampus(root, material, zone, state);
    const tags = geometry.attributes.leaf;
    const first = tags.getX(0);
    assert.ok(first >= 12 && first <= 15, zone);
    assert.deepEqual([1, 2, 3, 4, 5, 6].map((i) => tags.getX(i)), [
      first,
      first,
      first,
      0,
      0,
      0,
    ], zone);
    release(root);
    state.grain.value.dispose();
  }
});
