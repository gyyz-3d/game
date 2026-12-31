import assert from "node:assert/strict";
import { Color, Matrix4, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { classify } from "../src/world/scenery-finishes.ts";
import { prepareCampus } from "../src/world/scenery-foliage.ts";
import {
  inset,
  lawnShadow,
  lawnsOf,
  meadow,
  shadowDrop,
} from "../src/world/scenery-lawns.ts";
import { meadowGeometry } from "../src/world/scenery-meadow.ts";
import { paintCampus, WeatherUniforms } from "../src/world/scenery-light.ts";
import { fineLayer } from "../src/world/scenery-puddles.ts";
import { crownsOf } from "../src/world/scenery-plants.ts";
import { release } from "../src/world/stream.ts";

Deno.test("folded grass, anchored stems, leaf litter and winter seed heads share one draw", () => {
  for (const high of [false, true]) {
    const { geometry, winter } = meadowGeometry(high);
    const { position, uv, coverage } = geometry.attributes;
    const indices = geometry.index.array;
    assert.ok(indices.length / 3 <= (high ? 104 : 50));
    assert.equal(Math.max(...indices), position.count - 1);
    for (const attr of Object.values(geometry.attributes)) {
      assert.ok(attr.array.every(Number.isFinite));
    }
    for (let i = 0; i < indices.length; i += 3) {
      const tri = indices.subarray(i, i + 3);
      const tag = coverage.getX(tri[0]);
      assert.ok(tri.every((j) => coverage.getX(j) === tag));
      assert.equal(i >= winter, tag === 9);
      for (const j of tri) {
        if (position.getY(j) <= 0 || tag === 11) assert.equal(uv.getY(j), 0);
        if (tag === 9 || tag === 10 || tag === 12 && position.getY(j) > 0) {
          assert.equal(uv.getY(j), 1);
        }
        // Allow the largest planted scale and maximum wind excursion.
        assert.ok(
          Math.hypot(position.getX(j), position.getZ(j)) * 1.08 *
                  (tag === 11 ? 1.24 : 1) +
              .14 * uv.getY(j) < .35,
        );
      }
      const [a, b, c] = Array.from(
        tri,
        (j) => new Vector3().fromBufferAttribute(position, j),
      );
      const normal = b.sub(a).cross(c.sub(a));
      if (tag !== 12) assert.ok(normal.y > 0);
    }
    // The rim has six ribs. Each top of the triangular stalk lies
    // directly on one of the ribs, even with the petals removed.
    const vertices = (tag) =>
      Array.from(
        coverage.array,
        (t, i) =>
          t === tag ? new Vector3().fromBufferAttribute(position, i) : null,
      ).filter(Boolean);
    const [apex, ...rim] = vertices(10);
    const tips = vertices(12).filter((p) => p.y > 0);
    assert.equal(tips.length, 3);
    for (const p of tips) {
      assert.ok(rim.some((q) => {
        const spoke = q.clone().sub(apex);
        const t = p.clone().sub(apex).dot(spoke) / spoke.lengthSq();
        return t > 0 && t < 1 && apex.clone().lerp(q, t).distanceTo(p) < 1e-7;
      }));
    }
    geometry.dispose();
  }
});

const assets = new URL("../../src/world/assets/", import.meta.url);
for (
  const [zone, sites] of [
    ["base", 3],
    ["courts", 6],
    ["plaza", 8],
    ["centenary", 2],
    ["intl", 4],
    ["north", 0],
    ["garden", 0],
  ]
) {
  Deno.test({
    name: zone +
      " ground cover stays inside raised lawns, clear of water and paving",
    ignore: Deno.permissions.querySync({ name: "read", path: assets }).state !==
      "granted",
    async fn() {
      const file = new URL(
        "guiyang-" + (zone === "base" ? "yizhong" : zone) + ".glb",
        assets,
      );
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const { scene } = await loader.parseAsync(
        (await Deno.readFile(file)).buffer,
        "",
      );
      scene.updateMatrixWorld(true);
      const lawns = [], trunks = [], branches = [], shadows = [];
      const pending = new Map();
      scene.traverse((m) => {
        if (
          !m.isMesh || !m.geometry.index || zone === "base" && m.name !== "base"
        ) return;
        const tags = classify(m.geometry, zone);
        lawnsOf(m, zone, tags.leaf, lawns);
        if (zone !== "base" && zone !== "intl" && zone !== "plaza") return;
        crownsOf(m, tags, [], trunks, branches, zone, pending);
        const { position, color, leaf } = m.geometry.attributes;
        for (let i = 0; i < position.count; i++) {
          if (leaf.getX(i) !== lawnShadow) continue;
          assert.equal(
            new Color().fromBufferAttribute(color, i).getHex(),
            0x688751,
          );
          shadows.push(
            new Vector3().fromBufferAttribute(position, i).applyMatrix4(
              m.matrixWorld,
            ),
          );
        }
      });
      assert.equal(lawns.length, sites);
      if (zone === "base" || zone === "intl") {
        assert.equal(shadows.length, zone === "base" ? 72 : 36);
        const roots = [...trunks, ...branches];
        let checked = 0;
        for (const high of [false, true]) {
          const { geometry } = meadowGeometry(high);
          const { position, coverage } = geometry.attributes;
          const litter = Array.from(
            coverage.array,
            (tag, i) => tag === 11 ? position.getY(i) : Infinity,
          );
          const bottom = Math.min(...litter);
          for (const lawn of lawns) {
            const level = lawn.low.y;
            const surfaces = shadows.filter((p) =>
              Math.abs(p.y - level - .02) < .002
            )
              .map((p) => p.y - shadowDrop);
            assert.ok(Math.min(...surfaces) > level);
            const top = Math.max(...surfaces);
            const samples = meadow(lawn, zone, roots);
            for (let i = 0; i < samples.length; i += high ? 1 : 2) {
              const { shape, matrix } = samples[i];
              if (shape < 2) continue;
              // This holds over the entire lawn, including leaves
              // crossing the edge of a shadow during their LOD fade.
              const y = matrix.elements[13] + bottom * matrix.elements[5];
              assert.ok(y > top && y - level < .01);
              if (high) checked += 5;
            }
          }
          geometry.dispose();
        }
        assert.equal(checked, zone === "base" ? 6270 : 1130);
      }
      const state = new WeatherUniforms(), paint = paintCampus(state);
      const refresh = prepareCampus(scene, paint, zone, state, {
        material: () => paint,
        bronze: () => paint,
      });
      const forward = new Vector3(0, 0, -1);
      const bed = () => scene.getObjectByName("meadow");
      const matrix = new Matrix4(), p = new Vector3();
      for (const { low, high, rim } of lawns) {
        const eye = low.clone().lerp(high, .5);
        eye.y += 1.5;
        const update = (tier, outdoor = true) => {
          state.models = tier;
          refresh(eye, forward, .5, outdoor);
        };
        update(0);
        assert.equal(bed(), undefined);
        let medium;
        for (const tier of [1, 2]) {
          update(tier);
          const batch = bed();
          assert.equal(batch.layers.mask, 1 << fineLayer);
          assert.equal(batch.castShadow, false);
          assert.equal(
            scene.children.filter((c) => c.name === "meadow").length,
            1,
          );
          const roots = new Set();
          let litter = 0, flowers = 0;
          for (let i = 0; i < batch.count; i++) {
            batch.getMatrixAt(i, matrix);
            p.setFromMatrixPosition(matrix);
            const edge = inset(rim, p.x, p.z);
            if (edge <= 0) {
              assert.ok(
                lawns.some((lawn) =>
                  inset(lawn.rim, p.x, p.z) > .3499 &&
                  Math.abs(lawn.low.y - p.y) < .001
                ),
              );
              continue;
            }
            assert.ok(edge > .3499);
            assert.ok(Math.abs(low.y - p.y) < .001);
            roots.add(p.toArray().join("/"));
            const flags = batch.geometry.attributes.trait.getY(i);
            assert.equal(flags >> 5, 6);
            if (flags & 1) flowers++;
            if (flags & 2) litter++;
          }
          assert.ok(roots.size > 10 && litter > 0 && flowers > 0);
          if (tier === 1) medium = roots;
          else assert.ok([...medium].every((key) => roots.has(key)));
          const snapshot = batch.instanceMatrix.array.slice();
          for (const season of [[1, 0, 0], [0, 0, 0], [0, 1, 0], [0, 0, 1]]) {
            state.season.value.set(...season, 2);
            update(tier);
            assert.equal(bed(), batch);
            assert.deepEqual(snapshot, batch.instanceMatrix.array);
            batch.onBeforeRender();
            assert.equal(
              batch.geometry.drawRange.count < batch.geometry.index.count,
              season[2] === 1,
            );
          }
        }
        let retired = 0;
        bed().addEventListener("dispose", () => retired++);
        bed().geometry.addEventListener("dispose", () => retired++);
        update(2, false);
        assert.equal(retired, 2);
        assert.equal(bed(), undefined);
      }
      if (zone === "plaza") {
        const eye = new Vector3(297, 1.79, 571);
        const clip = Math.cos(
          Math.atan(Math.hypot(1, 16 / 9) * Math.tan(65 * Math.PI / 360)) +
            12 * Math.PI / 180,
        );
        state.models = 2;
        const turn = (x) => refresh(eye, new Vector3(x, 0, 0), clip);
        turn(1);
        const active = bed();
        assert.ok(active.count > 0);
        turn(-1);
        assert.equal(active.count, 0);
        assert.equal(active.visible, false);
        turn(1);
        assert.equal(bed(), active);
        assert.ok(active.count > 0);
        // The outer tips of a fork can be closer than the junction.
        // At the cutoff these must disappear with the junction.
        const edge = new Vector3(296.168, 1.79, 573.572);
        refresh(edge, forward, clip);
        const wood = scene.children.find((o) =>
          o.isInstancedMesh && o.geometry.attributes.coverage?.getX(0) === -3
        );
        const activeJoints = new Set();
        for (let i = 0; i < wood.count; i++) {
          wood.getMatrixAt(i, matrix);
          activeJoints.add(p.setFromMatrixPosition(matrix).toArray().join("/"));
        }
        let hidden = 0;
        for (const branch of branches) {
          if (
            !branch.lodCenter || branch.lodCenter === branch.center ||
            branch.lodCenter.distanceTo(edge) < 15 ||
            branch.center.distanceTo(edge) >= 15
          ) continue;
          const id = branch.center.toArray().map(Math.fround).join("/");
          assert.ok(!activeJoints.has(id));
          hidden++;
        }
        assert.ok(hidden > 0);
      }
      if (sites) {
        state.models = 2;
        refresh(lawns[0].low, forward, .5);
        assert.ok(bed());
        refresh(new Vector3(321, 1.7, 56), forward, .5);
        assert.equal(bed(), undefined);
      }
      release(scene);
      state.sprigs.value?.dispose();
      state.grain.value.dispose();
    },
  });
}
