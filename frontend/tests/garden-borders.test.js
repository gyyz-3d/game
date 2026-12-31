import assert from "node:assert/strict";
import { Matrix4, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { prepareCampus } from "../src/world/scenery-foliage.ts";
import { paintCampus, WeatherUniforms } from "../src/world/scenery-light.ts";
import { courtHedges } from "../src/world/scenery-hedges.ts";
import {
  flowerGeometry,
  flowerHeight,
  flowerProfile,
  flowerRoot,
  flowerUnit,
} from "../src/world/scenery-flowers.ts";
import { clubBench, courtAngle } from "../src/world/parking-layout.ts";
import { teaching } from "../src/world/collision-footprints.ts";
import { release } from "../src/world/stream.ts";

Deno.test("both tiers retain the same flower heads inside the six lawns and shed petals only", () => {
  let previous;
  for (const high of [false, true]) {
    const { geometry, winter } = flowerGeometry(high, true);
    const repeat = flowerGeometry(high, true);
    const { position, coverage } = geometry.attributes;
    const { array: indices } = geometry.index;
    assert.ok(indices.length / 3 < (high ? 5000 : 2550));
    assert.ok(Math.max(...indices) === position.count - 1);
    assert.deepEqual(indices, repeat.geometry.index.array);
    for (const [name, attr] of Object.entries(geometry.attributes)) {
      assert.ok(attr.array.every(Number.isFinite));
      assert.deepEqual(attr.array, repeat.geometry.attributes[name].array);
    }
    const centers = [];
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      const tag = coverage.getX(a);
      assert.equal(tag, coverage.getX(b));
      assert.equal(tag, coverage.getX(c));
      assert.equal(i >= winter, tag === 7);
      if (tag < 6) continue;
      const [p, q, r] = [a, b, c].map((v) =>
        new Vector3().fromBufferAttribute(position, v)
      );
      assert.ok(q.sub(p).cross(r.sub(p)).y > 0);
      if (tag === 6 && b === a + 1) centers.push(p.toArray());
    }
    assert.equal(centers.length, 54);
    if (previous) assert.deepEqual(previous, centers);
    previous = centers;
    for (const [i, hedge] of courtHedges.entries()) {
      const [x, z] = teaching[Math.floor(i / 2)];
      const inv = new Matrix4().makeRotationY(courtAngle);
      const p = new Vector3();
      let bottom = Infinity;
      for (let j = 0; j < position.count; j++) {
        p.fromBufferAttribute(position, j);
        if (p.x <= 1) continue;
        p.applyMatrix4(hedge.matrix);
        p.x -= x;
        p.z -= z;
        p.applyMatrix4(inv);
        bottom = Math.min(bottom, p.y);
        assert.ok(Math.abs(p.x) > 9.065 && Math.abs(p.x) < 10.4);
        assert.ok(p.y > .4 && p.y < 1.2);
        assert.ok(p.z > clubBench.v + 1.13 && p.z < 23.365);
      }
      assert.ok(bottom <= .42);
    }
    geometry.dispose();
    repeat.geometry.dispose();
  }
});

for (
  const [zone, count, eye] of [
    ["plaza", 20, [290, 1.55, 481.7]],
    ["services", 282, [111.1, .08, 163.12]],
  ]
) {
  const file = new URL(
    "../../src/world/assets/guiyang-" + zone + ".glb",
    import.meta.url,
  );
  Deno.test({
    name: zone +
      " beds follow the GLB, winter and terrain without retaining retired instances",
    ignore: Deno.permissions.querySync({ name: "read", path: file }).state !==
      "granted",
    async fn() {
      const bytes = await Deno.readFile(file);
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const { scene } = await loader.parseAsync(bytes.buffer, "");
      const state = new WeatherUniforms();
      const paint = paintCampus(state);
      const update = prepareCampus(scene, paint, zone, state, {
        material: () => paint,
        bronze: () => paint,
      });
      const camera = new Vector3(...eye), forward = new Vector3(0, 0, -1);
      const refresh = () => update(camera, forward, .6);
      const beds = () =>
        scene.children.filter((o) =>
          o.isInstancedMesh && o.geometry.attributes.coverage?.array.includes(7)
        );
      let last;
      for (const tier of [1, 2]) {
        state.models = tier;
        const seasons = [
          [1, 0, 0],
          [0, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
          [1, 0, 0],
        ];
        for (const [spring, autumn, winter] of seasons) {
          state.season.value.set(spring, autumn, winter, 2);
          refresh();
          // The far GLB and shadow pass must lose the same 16 triangles
          // per bud.
          let hidden = 0;
          scene.traverse((object) => {
            if (
              !object.isMesh || object.isInstancedMesh || !object.geometry.index
            ) return;
            const { index, drawRange } = object.geometry;
            object.onBeforeShadow();
            const length = Math.min(index.count, drawRange.count);
            object.onBeforeRender();
            assert.equal(Math.min(index.count, drawRange.count), length);
            hidden += index.count - length;
          });
          if (!winter) assert.equal(hidden, 0);
          else assert.equal(hidden, count * 16 * 3);
          if (winter) {
            assert.equal(beds().length, 0);
            assert.equal(last.parent, null);
            continue;
          }
          assert.equal(beds().length, 1);
          const [bed] = beds();
          assert.equal(bed.count, count);
          assert.equal(bed.castShadow, false);
          if (tier === 1) assert.equal(state.sprigs.value, null);
          if (autumn) assert.equal(last, bed);
          if (last) {
            assert.deepEqual(
              last.instanceMatrix.array,
              bed.instanceMatrix.array,
            );
          }
          last = bed;
          const point = new Vector3(), matrix = new Matrix4();
          const centers = [];
          for (let i = 0; i < bed.count; i++) {
            bed.getMatrixAt(i, matrix);
            point.set(0, 0, 0).applyMatrix4(matrix);
            centers.push(point.clone());
            if (zone === "plaza") {
              const x = point.x - 291, z = point.z - 458;
              assert.ok(
                Math.abs(
                  Math.abs(x * Math.cos(.035) + z * Math.sin(.035)) - 2.964,
                ) < .004,
              );
              const row = (z * Math.cos(.035) - x * Math.sin(.035) - 20.14) /
                .3;
              assert.ok(Math.abs(row - Math.round(row)) < .016);
              assert.ok(
                Math.abs(point.y - (1.311 - .076 * Math.round(row))) < .002,
              );
            } else {
              const t = Math.hypot(
                (point.x - 109) / 4.91,
                (point.z - 159.6) / 1.83,
              );
              assert.ok(Math.abs(t - 1) < .08);
              assert.ok(point.y < -.8 && point.y > -1.18);
            }
          }
          if (spring && tier === 1) checkCoreOffsets(scene, centers);
        }
      }
      let disposed = 0;
      last.addEventListener("dispose", () => disposed++);
      last.geometry.addEventListener("dispose", () => disposed++);
      camera.x += 54;
      refresh();
      assert.equal(disposed, 2);
      release(scene);
      assert.equal(disposed, 2);
      state.sprigs.value?.dispose();
      state.grain.value.dispose();
    },
  });
}

const garden = new URL(
  "../../src/world/assets/guiyang-bi-garden.glb",
  import.meta.url,
);
Deno.test({
  name: "four cloud-pruned pine tiers stay anchored to the moon gate planter",
  ignore: Deno.permissions.querySync({ name: "read", path: garden }).state !==
    "granted",
  async fn() {
    const bytes = await Deno.readFile(garden);
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const { scene } = await loader.parseAsync(bytes.buffer, "");
    const state = new WeatherUniforms();
    const paint = paintCampus(state);
    const update = prepareCampus(scene, paint, "bi-garden", state, {
      material: () => paint,
      bronze: () => paint,
    });
    const camera = new Vector3(276, 1.8, 432), forward = new Vector3(0, 0, -1);
    for (const tier of [1, 2]) {
      state.models = tier;
      update(camera, forward, .6);
      const matrix = new Matrix4(), point = new Vector3();
      let layers = 0;
      for (const object of scene.children) {
        if (!object.isInstancedMesh || !object.visible) continue;
        for (let i = 0; i < object.count; i++) {
          if (object.geometry.attributes.trait.getY(i) % 4 !== 3) continue;
          object.getMatrixAt(i, matrix);
          point.set(0, 0, 0).applyMatrix4(matrix);
          assert.ok(
            Math.abs(point.x - 276) < 1 && Math.abs(point.z - 428.7) < .6,
          );
          assert.ok(point.y > 1.8 && point.y < 3.1);
          layers++;
        }
      }
      assert.equal(layers, 4);
    }
    release(scene);
    state.grain.value.dispose();
    state.sprigs.value.dispose();
  },
});

function checkCoreOffsets(root, centers) {
  const points = new Vector3(), offset = new Vector3();
  let matched = 0;
  root.traverse((mesh) => {
    const { leaf, position } = mesh.geometry?.attributes ?? {};
    if (leaf?.itemSize !== 4) return;
    for (let i = 0; i < leaf.count; i++) {
      if (leaf.getX(i) !== 16 * flowerProfile + 5) continue;
      offset.set(leaf.getY(i) - 128, leaf.getZ(i) - 128, leaf.getW(i) - 128)
        .multiplyScalar(flowerUnit);
      points.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)
        .add(offset);
      // For every vertex of every GLB bud, the shader must recover the
      // same centre as its matching instance within half a step per axis.
      assert.ok(centers.some((c) => c.distanceToSquared(points) < .0018 ** 2));
      matched++;
    }
  });
  assert.equal(matched, centers.length * 10);
}

Deno.test("bed shaders share the 10–13 metre handoff, summer palette and local stem anchor", () => {
  const state = new WeatherUniforms();
  for (const near of [false, true]) {
    const material = paintCampus(state, near);
    const shader = {
      uniforms: {},
      vertexShader: "#include <begin_vertex>",
      fragmentShader: "",
    };
    material.onBeforeCompile(shader);
    const code = shader.vertexShader;
    const centre = near ? "place[3].xyz" : "centre";
    assert.ok(
      code.includes(
        "1.-smoothstep(10.,13.,distance(cameraPosition," + centre + "))",
      ),
    );
    assert.ok(
      code.includes(
        "vec3 petals=mix(mix(summer,spring,uSeason.x),autumn,uSeason.y)",
      ),
    );
    if (near) {
      assert.ok(code.includes("transformed*=bloomScale"));
      assert.ok(code.includes("vLeaf=growth*growth*bloomScale*"));
    } else assert.ok(code.includes("vColor.rgb=petals*"));
    material.dispose();
    const { geometry } = flowerGeometry(near, false);
    const { position, coverage } = geometry.attributes;
    let roots = 0, petals = 0;
    for (let i = 0; i < position.count; i++) {
      const t = (position.getY(i) - flowerRoot) / flowerHeight;
      if (Math.abs(t) < 1e-6) roots++;
      if (coverage.getX(i) === 7) {
        assert.ok(t > .75);
        petals++;
      }
    }
    assert.equal(roots, 3);
    assert.ok(petals > 0);
    geometry.dispose();
  }
  state.grain.value.dispose();
});

for (
  const [zone, eye, expected, far] of [
    ["plaza", [290, 1.55, 494], 18, 18],
    ["services", [109, .08, 173.6], 282, 216],
    ["north", [301.2, 1.52, 57.29], 0, 0],
  ]
) {
  const assets = new URL("../../src/world/assets/", import.meta.url);
  Deno.test({
    name: zone +
      " avoids duplicate flowers with native detail and cached instances",
    ignore: Deno.permissions.querySync({ name: "read", path: assets }).state !==
      "granted",
    async fn() {
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const load = async (file) => {
        const bytes = await Deno.readFile(new URL(file + ".glb", assets));
        return (await loader.parseAsync(bytes.buffer, "")).scene;
      };
      const state = new WeatherUniforms();
      const paint = paintCampus(state);
      const gilt = { material: () => paint, bronze: () => paint };
      const root = await load("guiyang-" + zone);
      const update = prepareCampus(root, paint, zone, state, gilt);
      const camera = new Vector3(...eye), forward = new Vector3(0, 0, -1);
      for (const [models, tier] of [[1, "medium"], [2, "high"]]) {
        const detail = await load(tier + "/details-" + zone);
        state.models = models;
        state.season.value.set(0, 0, 0, 2);
        update(camera, forward, .6);
        prepareCampus(detail, paint, "details-" + zone, state, gilt);
        const bed = root.children.find((o) =>
          o.isInstancedMesh && o.geometry.attributes.coverage?.array.includes(7)
        );
        assert.equal(bed?.count ?? 0, expected);
        const centers = [], matrix = new Matrix4();
        for (let i = 0; i < expected; i++) {
          bed.getMatrixAt(i, matrix);
          centers.push(new Vector3().applyMatrix4(matrix));
          assert.equal(
            bed.geometry.attributes.trait.getY(i),
            32 * flowerProfile,
          );
        }
        assert.equal(
          centers.filter((c) => c.distanceTo(camera) > 13.1).length,
          far,
        );
        // The camera moves inside the regroup threshold. Instances now
        // outside the blend remain cached, with the same GPU fade tag.
        update(camera.clone().addScaledVector(forward, -2.9), forward, .6);
        if (bed) assert.equal(bed.count, expected);
        let seasonal = 0, hidden = 0;
        state.season.value.z = 1;
        update(camera, forward, .6);
        if (bed) assert.equal(bed.parent, null);
        detail.traverse((o) => {
          if (!o.isMesh || !o.geometry.index) return;
          const { position, leaf } = o.geometry.attributes;
          const point = new Vector3();
          for (let j = 0; j < position.count; j++) {
            point.fromBufferAttribute(position, j).applyMatrix4(o.matrixWorld);
            if (leaf?.getX(j) === 4) seasonal++;
            if (Math.abs(point.y) > 2) continue;
            for (const center of centers) {
              assert.ok(point.distanceToSquared(center) > .25 ** 2);
            }
          }
          o.onBeforeShadow();
          const count = o.geometry.drawRange.count;
          o.onBeforeRender();
          assert.equal(o.geometry.drawRange.count, count);
          hidden += Math.max(0, o.geometry.index.count - count);
        });
        if (zone === "north") {
          assert.equal(seasonal, 42 * (models === 1 ? 52 : 78));
          assert.ok(hidden >= 42 * 42 * 3);
        } else assert.equal(seasonal, 0);
        release(detail);
      }
      release(root);
      state.sprigs.value?.dispose();
      state.grain.value.dispose();
    },
  });
}
