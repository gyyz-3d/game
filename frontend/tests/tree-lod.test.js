import assert from "node:assert/strict";
import { Matrix4, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { boughs } from "../src/world/scenery-boughs.ts";
import { canopy } from "../src/world/scenery-canopy.ts";
import { prepareCampus } from "../src/world/scenery-foliage.ts";
import { paintCampus, WeatherUniforms } from "../src/world/scenery-light.ts";
import {
  coreTag,
  crownRange,
  forkLayer,
  regroup,
  skirtLayer,
} from "../src/world/scenery-tree-lod.ts";
import { release } from "../src/world/stream.ts";

Deno.test("each canopy draw drops only its own retracting layer", () => {
  const { template, distant } = canopy();
  const { geometry, tiny, short, full } = boughs(false);
  const tags = template.attributes.coverage;
  for (const [i, vertex] of template.index.array.entries()) {
    assert.equal(tags.getX(vertex) === coreTag, i < distant);
  }
  const branch = geometry.attributes.coverage;
  for (let i = 0; i < full; i++) {
    const tag = branch.getX(geometry.index.getX(i));
    const layer = tag < 0 ? forkLayer : tag % 1;
    assert.equal(layer, i < tiny ? 0 : i < short ? skirtLayer : forkLayer);
    if (tag >= 0) assert.ok([2, 3].includes(Math.floor(tag)));
  }
  template.dispose();
  geometry.dispose();
});

const asset = new URL(
  "../../src/world/assets/guiyang-history.glb",
  import.meta.url,
);
Deno.test({
  name:
    "walking the history avenue in either direction keeps every live tree layer resident",
  ignore: Deno.permissions.querySync({ name: "read", path: asset }).state !==
    "granted",
  async fn() {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const root =
      (await loader.parseAsync((await Deno.readFile(asset)).buffer, "")).scene;
    const state = new WeatherUniforms(), material = paintCampus(state);
    const update = prepareCampus(root, material, "history", state, {
      material: () => material,
      bronze: () => material,
    });
    const { distant, medium } = canopy();
    const { tiny, short, full } = boughs(false);
    const tree = new Vector3(85.029, 4.901, 168.623);
    const eye = new Vector3(0, 1.6, 173), forward = new Vector3(-1, 0, 0);
    const point = new Vector3(), matrix = new Matrix4();
    function layers(x) {
      eye.x = x;
      update(eye, forward, .5);
      const draws = [];
      for (const batch of root.children) {
        if (!batch.isInstancedMesh || !batch.castShadow || !batch.visible) {
          continue;
        }
        batch.onBeforeRender();
        for (let i = 0; i < batch.count; i++) {
          batch.getMatrixAt(i, matrix);
          if (point.setFromMatrixPosition(matrix).distanceTo(tree) < .02) {
            draws.push(batch.geometry.drawRange.count);
          }
        }
      }
      return draws;
    }
    for (const tier of [0, 1, 2, 1, 0]) {
      state.models = tier;
      // The step does not divide the CPU regroup interval. Exercise both
      // sides of every handoff, with and without a turn during a stride.
      for (const sign of [-1, 1]) {
        for (let i = 0; i <= 400; i++) {
          const draws = layers((sign < 0 ? 175 : 85) + sign * i * .225);
          const d = eye.distanceTo(tree);
          if (!tier) {
            assert.deepEqual(draws, []);
            continue;
          }
          const near = draws.find((n) => n >= tiny);
          if (tier === 2 && d < crownRange.tuft) {
            assert.ok(near >= tiny);
            if (d < crownRange.skirt) assert.ok(near >= short);
            if (d < crownRange.fork) assert.equal(near, full);
          }
          if (tier === 1 || d > crownRange.tuft + regroup * 2) {
            assert.equal(near, undefined);
          }
          if (tier === 1 || d > crownRange.overlap) {
            if (d < crownRange.lobe[tier]) assert.ok(draws.includes(medium));
            else if (d < crownRange.large[tier]) {
              assert.ok(draws.some((n) => n === distant || n === medium));
            }
          }
          if (d > crownRange.large[tier] + 2 * regroup) {
            assert.deepEqual(draws, []);
          }
          assert.ok(draws.length <= tier);
        }
      }
      if (tier === 2) {
        const overlap = layers(102);
        assert.equal(overlap.length, 2);
        forward.negate();
        assert.deepEqual(layers(102), []);
        forward.negate();
        assert.deepEqual(layers(102), overlap);
        update(eye, forward, .5, false);
        assert.ok(root.children.every((o) => !o.isInstancedMesh || !o.visible));
        assert.deepEqual(layers(102), overlap);
      }
    }
    release(root);
    state.sprigs.value.dispose();
    state.grain.value.dispose();
  },
});
