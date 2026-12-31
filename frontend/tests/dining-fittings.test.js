import assert from "node:assert/strict";
import { Box3, Matrix4, Texture } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { furnishRoom } from "../src/world/room-furnishings.ts";
import { RoomLife } from "../src/world/room-life.ts";
import { Wardrobe } from "../src/world/walker.ts";
import { release } from "../src/world/stream.ts";

const assets = new URL("../../src/world/assets/", import.meta.url);

// Collect horizontal faces from the live draw range after clearing baked
// food. Test the actual outline (including rounded corners), not the GLB AABB.
function surfaces(mesh, level) {
  const g = mesh.geometry, p = g.attributes.position, a = g.index.array;
  const triangles = [];
  for (let i = 0; i < Math.min(g.drawRange.count, a.length); i += 3) {
    if (Math.round(p.getY(a[i]) * 1000) !== level) continue;
    const b = a[i + 1], c = a[i + 2];
    if (p.getY(a[i]) !== p.getY(b) || p.getY(b) !== p.getY(c)) continue;
    triangles.push(
      [a[i], b, c].map((k) => [p.getX(k) * 1000, p.getZ(k) * 1000]),
    );
  }
  return (x, z) =>
    triangles.some(([a, b, c]) => {
      const cross = ([u, v], [w, t]) => (w - u) * (z - v) - (t - v) * (x - u);
      const values = [cross(a, b), cross(b, c), cross(c, a)];
      return values.every((v) => v >= -.01) || values.every((v) => v <= .01);
    });
}

function inspect(root, wardrobe) {
  const details = root.getObjectByName("hd-furnishings");
  const shell = root.getObjectByName("shell");
  const supports = new Map([
    [793, surfaces(shell, 793)],
    [1043, surfaces(shell, 1043)],
    [1265, surfaces(root.getObjectByName("glass"), 1265)],
  ]);
  const matrix = new Matrix4(), parts = [], bases = [];
  assert.equal(details.children.length, 2);
  for (const mesh of details.children) {
    assert.ok(mesh.isInstancedMesh);
    mesh.geometry.computeBoundingBox();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      const { min, max } = new Box3().copy(mesh.geometry.boundingBox)
        .applyMatrix4(matrix);
      min.multiplyScalar(1000);
      max.multiplyScalar(1000);
      if (min.y < 0 || min.y > 3900) continue;
      const level = Math.round(min.y);
      const support = supports.get(level);
      const color = mesh.instanceColor.array.slice(i * 3, i * 3 + 3);
      const part = { min, max, level, color };
      parts.push(part);
      if (!support) continue;
      assert.ok(Math.abs(Math.round(level * 1.024) / 1.024 - min.y) < .001);
      for (const x of [min.x, max.x]) {
        for (const z of [min.z, max.z]) {
          assert.ok(support(x, z), `unsupported base at ${x},${level},${z}`);
        }
      }
      for (const other of bases) {
        if (other.level !== level) continue;
        assert.ok(
          max.x < other.min.x || min.x > other.max.x || max.z < other.min.z ||
            min.z > other.max.z,
          "separate dishes, cups and caddies",
        );
      }
      bases.push(part);
    }
  }
  const count = (y, w) =>
    bases.filter(({ level, min, max }) =>
      level === y && Math.round(max.x - min.x) === w
    ).length;
  assert.equal(count(793, 99), 7);
  assert.equal(count(793, 123), 21);
  assert.equal(count(793, 198), 34);
  assert.equal(count(793, 416), 20);
  assert.equal(count(1043, 366), 60);
  assert.equal(count(1265, 264), 5);
  for (const { min, max, level } of parts) {
    if (supports.has(level)) continue;
    const x = (min.x + max.x) / 2, z = (min.z + max.z) / 2;
    assert.ok(
      parts.some((p) =>
        Math.abs(p.max.y - min.y) < .01 && x >= p.min.x && x <= p.max.x &&
        z >= p.min.z && z <= p.max.z
      ),
      `floating part at ${x},${min.y},${z}`,
    );
  }
  const life = new RoomLife("dining", root);
  const counter = { x: 9.033, y: 0, z: -4.737, yaw: 0 };
  for (
    const [x, z] of [[-5.842, -3.594], [5.315, -3.594], [-8.504, -8.868], [
      2.396,
      -8.868,
    ]]
  ) {
    assert.equal(life.interact(counter).cue, "smeal");
    const chair = life.interact({ x, y: 0, z, yaw: 0 }, wardrobe);
    assert.equal(chair.label.en, "Sit down to eat");
    life.update(.5);
    const model = root.children.at(-1);
    const tray = model.position;
    const geometry = model.children[0].geometry;
    geometry.computeBoundingBox();
    const { min: lo, max: hi } = geometry.boundingBox;
    assert.equal(tray.y, .793);
    const left = (tray.x + lo.x) * 1000, right = (tray.x + hi.x) * 1000;
    const back = (tray.z + lo.z) * 1000, front = (tray.z + hi.z) * 1000;
    assert.ok(Math.abs(tray.y + lo.y - .793) < .0001);
    for (const u of [left, right]) {
      for (const v of [back, front]) assert.ok(supports.get(793)(u, v));
    }
    // The baked tea sets also have to clear the descending tray.
    const g = shell.geometry, p = g.attributes.position;
    for (let k = 0; k < g.drawRange.count; k++) {
      const i = g.index.array[k], y = p.getY(i);
      if (y < .794 || y > 1.08) continue;
      const u = p.getX(i) * 1000, v = p.getZ(i) * 1000;
      assert.ok(u < left || u > right || v < back || v > front);
    }
    for (const { min, max } of parts) {
      assert.ok(
        min.x > right || max.x < left || min.z > front || max.z < back,
        "HD tray descent stays clear",
      );
    }
    life.stand();
  }
  life.dispose();
  return bases;
}

Deno.test({
  name:
    "dining surfaces, servings and player trays stay aligned across both GLBs",
  ignore: Deno.permissions.querySync({ name: "read", path: assets }).state !==
    "granted",
  async fn() {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    let reference;
    for (const high of [false, true]) {
      const load = async (file) => {
        const bytes = await Deno.readFile(
          new URL((high ? "high/" : "medium/") + file, assets),
        );
        return (await loader.parseAsync(bytes.buffer, "")).scene;
      };
      const root = await load("room-dining.glb");
      const wardrobe = new Wardrobe(await load("walker.glb"), new Texture());
      const key = high ? "hd-room-dining" : "room-dining";
      const g = root.getObjectByName("shell").geometry;
      const collision = root.getObjectByName("collision").geometry.index.array
        .slice();
      furnishRoom(root, key);
      assert.equal(g.drawRange.count / 3, high ? 112920 : 38920);
      const bases = inspect(root, wardrobe);
      reference ??= bases;
      assert.deepEqual(bases, reference);
      const snapshot = () => {
        const details = root.getObjectByName("hd-furnishings");
        return details.children.map((m) => [
          m.instanceMatrix.array.slice(),
          m.instanceColor.array.slice(),
        ]);
      };
      const before = snapshot();
      furnishRoom(root, key);
      assert.equal(g.drawRange.count / 3, high ? 112920 : 38920);
      assert.deepEqual(snapshot(), before);
      assert.deepEqual(
        root.getObjectByName("collision").geometry.index.array,
        collision,
      );
      wardrobe.dispose();
      release(root);
    }
  },
});
