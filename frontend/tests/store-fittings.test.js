import assert from "node:assert/strict";
import { Box3, Matrix4, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { furnishRoom } from "../src/world/room-furnishings.ts";
import { release } from "../src/world/stream.ts";

const assets = new URL("../../src/world/assets/", import.meta.url);

// Read the actual header positions and atlas columns. Their 192px strips
// say snacks, bread, drinks and cookies, respectively, in the print texture.
function headers(root) {
  const { position, uv } = root.getObjectByName("print").geometry.attributes;
  const shelves = [];
  for (let i = 0; i < position.count; i++) {
    if (Math.round(position.getY(i) * 1000) !== 1604) continue;
    const a = new Vector3().fromBufferAttribute(position, i);
    const b = new Vector3().fromBufferAttribute(position, i + 1);
    assert.ok(Math.abs(a.distanceTo(b) - 1.91) < .002);
    const axis = Math.abs(a.z - b.z) > 1 ? "z" : "x";
    const normal = axis === "x" ? "z" : "x";
    const center = a.lerp(b, .5).multiplyScalar(1000);
    const sign = Math.abs(center.x);
    const facing = normal === "z"
      ? 1
      : Math.sign(center.x) * (Math.abs(sign - 2260) < 1 ? 1 : -1);
    center[normal] -= facing * 149;
    const category = Math.round((uv.getX(i) * 4096 - 2360) / 202);
    shelves.push({
      center,
      axis,
      normal,
      category,
      rows: Array.from({ length: 5 }, () => []),
    });
    i++;
  }
  assert.equal(shelves.length, 14);
  return shelves;
}

function inspect(root, high) {
  const shelves = headers(root);
  const matrix = new Matrix4(), box = new Box3(), size = new Vector3();
  const fittings = root.getObjectByName("hd-furnishings");
  const bases = [];
  let triangles = 0, tags = 0;
  assert.equal(fittings.children.length, 2);
  for (const mesh of fittings.children) {
    triangles += mesh.count * mesh.geometry.index.count / 3;
    mesh.geometry.computeBoundingBox();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      box.copy(mesh.geometry.boundingBox).applyMatrix4(matrix);
      box.min.multiplyScalar(1000);
      box.max.multiplyScalar(1000);
      box.getSize(size);
      const rack = shelves.find(({ center, axis, normal }) =>
        box.min[axis] >= center[axis] - 982 &&
        box.max[axis] <= center[axis] + 982 &&
        box.min[normal] >= center[normal] - 141 &&
        box.max[normal] <= center[normal] + 141
      );
      assert.ok(rack, "no instances in the aisles or fridge");
      const { center, axis, normal, category, rows } = rack;
      const level = Math.floor((box.min.y - 133 + 50) / 312);
      const base = 133 + level * 312;
      if (box.min.y < base - 1) {
        assert.ok(Math.abs(box.min.y - base + 45) < .6 && size[normal] < 4);
        tags++;
        continue;
      }
      assert.ok(box.max.y < base + 253 && rows[level]);
      assert.ok(
        box.min[normal] > center[normal] - 115 &&
          box.max[normal] < center[normal] + 115,
      );
      if (Math.abs(box.min.y - base) > .6 || size[normal] < 50) continue;
      const widths = [[174, 102], [165, 182], [147, 113, 86], [134, 184]];
      assert.ok(
        widths[category].includes(Math.round(size[axis])),
        "correct package under header",
      );
      rows[level].push([box.min[axis], box.max[axis]]);
      bases.push(matrix.toArray());
    }
  }
  assert.equal(tags, high ? 210 : 0);
  assert.ok(triangles < (high ? 60000 : 36000));
  for (const { rows } of shelves) {
    for (const row of rows) {
      assert.ok(row.length >= 6 && row.length <= 15);
      row.sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < row.length; i++) {
        assert.ok(row[i][0] > row[i - 1][1] + 12);
      }
    }
  }
  return bases;
}

Deno.test({
  name:
    "store replaces the existing stock on all 70 boards and releases batches on tier swaps",
  ignore: Deno.permissions.querySync({ name: "read", path: assets }).state !==
    "granted",
  async fn() {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    async function room(tier) {
      const bytes = await Deno.readFile(
        new URL(tier + "/room-store.glb", assets),
      );
      return (await loader.parseAsync(bytes.buffer, "")).scene;
    }
    const root = await room("medium"), other = await room("high");
    const shell = root.getObjectByName("shell"),
      next = other.getObjectByName("shell");
    let disposed = 0, original;
    for (const high of [false, true, false]) {
      furnishRoom(root, high ? "hd-room-store" : "room-store");
      assert.equal(shell.geometry.drawRange.count / 3, high ? 34536 : 14464);
      const bases = inspect(root, high);
      original ??= bases;
      assert.deepEqual(bases, original);
      for (const batch of root.getObjectByName("hd-furnishings").children) {
        batch.addEventListener("dispose", () => disposed++);
      }
      [shell.geometry, next.geometry] = [next.geometry, shell.geometry];
    }
    assert.equal(disposed, 4);
    release(root);
    release(other);
    assert.equal(disposed, 6);
  },
});
