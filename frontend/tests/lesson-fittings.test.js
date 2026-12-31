import assert from "node:assert/strict";
import { Box3, Group, Matrix4, Triangle, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { furnishLessons } from "../src/world/lesson-fittings.ts";
import { lessonPanels } from "../src/world/lesson-panels.ts";
import { Fittings } from "../src/world/room-furnishings.ts";
import { release } from "../src/world/stream.ts";

const assets = new URL("../../src/world/assets/", import.meta.url);
function panels(wing, high) {
  const labels = [];
  const context = new Proxy({ fillText: (value) => labels.push(value) }, {
    get: (target, key) => target[key] ?? (() => {}),
  });
  const mesh = lessonPanels({ getContext: () => context }, wing, high);
  return { mesh, labels };
}
Deno.test("one atlas per wing retains legible front and rear orientation and releases on removal", () => {
  const variants = new Set();
  for (const wing of [0, 1, 2]) {
    let medium;
    for (const high of [false, true]) {
      const { mesh, labels } = panels(wing, high);
      for (
        const label of [
          "二次函数的图像",
          "课 程 表",
          "随堂练习",
          "祝福墙",
          "读书角",
        ]
      ) assert.ok(labels.includes(label));
      if (!high) medium = labels;
      else assert.deepEqual(labels, medium);
      variants.add(labels.join());
      assert.equal(mesh.geometry.index.count, 30);
      const { position, normal, uv } = mesh.geometry.attributes;
      for (let i = 0; i < 20; i += 4) {
        assert.equal(
          Math.sign(position.getX(i + 1) - position.getX(i)),
          normal.getZ(i),
        );
        assert.equal(normal.getZ(i), -Math.sign(position.getZ(i)));
        assert.ok(uv.getX(i + 1) > uv.getX(i) && uv.getY(i + 2) > uv.getY(i));
      }
      assert.equal(mesh.material.map.flipY, false);
      assert.equal(mesh.material.map.image.width, high ? 2048 : 1536);
      let disposed = 0;
      for (const part of [mesh.geometry, mesh.material, mesh.material.map]) {
        part.addEventListener("dispose", () => disposed++);
      }
      release(new Group().add(mesh));
      assert.equal(disposed, 3);
    }
  }
  assert.equal(variants.size, 3);
});

function stations(wing, high) {
  const f = new Fittings();
  furnishLessons(f, wing, high);
  const root = f.build();
  const bench = new Map(), matrix = new Matrix4();
  for (const mesh of root.children) {
    mesh.geometry.computeBoundingBox();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      const part = mesh.geometry.boundingBox.clone().applyMatrix4(matrix);
      const { x, y, z } = part.getCenter(new Vector3());
      const row = [-13.282, -10.669, -8.092, -1.934, .679, 3.256].find((v) =>
        Math.abs(z - v) < .25
      );
      assert.ok(row !== undefined && Math.abs(Math.abs(x) - 2.163) < .22);
      assert.equal(y > 15, row > -3); // Seminar and geography rooms only.
      const key = [Math.sign(x), y > 15, row].join();
      if (!bench.has(key)) bench.set(key, { bounds: new Box3(), parts: [] });
      const { bounds, parts } = bench.get(key);
      bounds.union(part);
      parts.push(part);
    }
  }
  release(root);
  assert.equal(bench.size, 12);
  for (const { bounds, parts } of bench.values()) {
    // Leave the two imported place settings, student arms and outer
    // stationery patches free, including the two interactive back seats.
    const center = Math.sign(bounds.min.x) * 2.163;
    assert.ok(bounds.min.x > center - .24 && bounds.max.x < center + .24);
    assert.ok(Math.abs(bounds.min.x - 1.433) > .48);
    // Every separate assembly needs a contact chain down to its desk.
    const pending = new Set(parts);
    const supports = [
      ...parts.filter((part) => part.min.y - bounds.min.y < .0001),
    ];
    for (const support of supports) {
      pending.delete(support);
      const area = support.clone().expandByScalar(.0001);
      for (const part of pending) {
        if (area.intersectsBox(part)) {
          supports.push(part);
          pending.delete(part);
        }
      }
    }
    assert.equal(pending.size, 0);
  }
  return [...bench.values()].map(({ bounds }) => bounds);
}

Deno.test("scopes, microscopes and weather models are connected in all wings and tiers", () => {
  for (const wing of [0, 1, 2]) {
    const medium = stations(wing, false), high = stations(wing, true);
    for (let i = 0; i < medium.length; i++) {
      assert.ok(high[i].containsBox(medium[i]));
    }
  }
});

function checkScene(scene, room, high) {
  const benches = [], prints = [];
  for (const wing of room === "class" ? [0] : [1, 2]) {
    const offset = wing === 2
      ? new Vector3(-.98, -3.05, 105.38)
      : new Vector3();
    for (const bounds of stations(wing, high)) {
      bounds.translate(offset);
      const feet = [];
      for (const x of [bounds.min.x, bounds.max.x]) {
        for (const z of [bounds.min.z, bounds.max.z]) {
          feet.push(new Vector3(x, bounds.min.y, z));
        }
      }
      benches.push({ bounds, feet });
    }
    const { mesh } = panels(wing, high);
    const attr = mesh.geometry.attributes.position;
    for (let i = 0; i < attr.count; i += 4) {
      const min = new Vector3().fromBufferAttribute(attr, i);
      const max = new Vector3().fromBufferAttribute(attr, i + 3);
      const bounds = new Box3().expandByPoint(min).expandByPoint(max).translate(
        offset,
      );
      prints.push({
        bounds,
        normal: mesh.geometry.attributes.normal.getZ(i),
        backed: false,
      });
    }
    release(mesh);
  }
  const tri = new Triangle(), box = new Box3();
  scene.traverse((mesh) => {
    const print = mesh.name === "print";
    if (!print && !mesh.name.startsWith("shell")) return;
    const { position } = mesh.geometry.attributes,
      idx = mesh.geometry.index.array;
    for (let i = 0; i < idx.length; i += 3) {
      tri.a.fromBufferAttribute(position, idx[i]);
      tri.b.fromBufferAttribute(position, idx[i + 1]);
      tri.c.fromBufferAttribute(position, idx[i + 2]);
      box.makeEmpty().expandByPoint(tri.a).expandByPoint(tri.b).expandByPoint(
        tri.c,
      );
      for (const { bounds, feet } of benches) {
        if (box.max.y < bounds.min.y - .0001 || box.min.y > bounds.max.y) {
          continue;
        }
        if (
          box.min.y === box.max.y && Math.abs(box.max.y - bounds.min.y) < .0001
        ) {
          for (let j = feet.length - 1; j >= 0; j--) {
            if (tri.containsPoint(feet[j])) feet.splice(j, 1);
          }
        } else if (bounds.intersectsBox(box)) {
          assert.ok(!bounds.intersectsTriangle(tri));
        }
      }
      for (const face of prints) {
        const { bounds, normal } = face;
        if (box.max.y < bounds.min.y || box.min.y > bounds.max.y) continue;
        if (bounds.intersectsBox(box)) {
          assert.ok(!bounds.intersectsTriangle(tri));
        }
        if (!print || box.min.z !== box.max.z) continue;
        const gap = (bounds.min.z - box.min.z) * normal;
        if (
          gap > .002 && gap < .005 &&
          Math.abs(bounds.min.x - box.min.x) < .002 &&
          Math.abs(bounds.max.x - box.max.x) < .002 &&
          Math.abs(bounds.min.y - box.min.y) < .002 &&
          Math.abs(bounds.max.y - box.max.y) < .002
        ) face.backed = true;
      }
    }
  });
  for (const { feet } of benches) assert.equal(feet.length, 0);
  assert.ok(prints.every((p) => p.backed));
}
Deno.test({
  name:
    "lesson faces match the imported print quads and all instruments sit on clear GLB desktops",
  ignore: Deno.permissions.querySync({ name: "read", path: assets }).state !==
    "granted",
  async fn() {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    for (const level of ["medium", "high"]) {
      for (const room of ["class", "bridge"]) {
        const bytes = await Deno.readFile(
          new URL(level + "/room-" + room + ".glb", assets),
        );
        const { scene } = await loader.parseAsync(bytes.buffer, "");
        checkScene(scene, room, level === "high");
        release(scene);
      }
    }
  },
});
