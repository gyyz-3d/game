import assert from "node:assert/strict";
import { Group, Matrix4 } from "three";
import { furnishRoom } from "../src/world/room-furnishings.ts";

Deno.test("room fittings batch per wing and release cleanly when swapping tiers", () => {
  for (const room of ["class", "bridge", "library", "dorm", "dining"]) {
    const root = new Group();
    const shell = new Group();
    shell.name = "shell";
    root.add(shell);
    let batches = 0, released = 0;
    for (const high of [false, true, false]) {
      furnishRoom(root, (high ? "hd-room-" : "room-") + room);
      assert.equal(released, batches);
      const details = root.getObjectByName("hd-furnishings");
      assert.deepEqual(root.children, [shell, details]);
      const wings = room === "bridge" ? details.children : [details];
      if (room === "bridge") {
        assert.equal(wings.length, 2);
        assert.deepEqual(wings[1].position.toArray(), [-.98, -3.05, 105.38]);
      }
      for (const wing of wings) {
        assert.ok(wing.children.length > 0 && wing.children.length <= 3);
        for (const mesh of wing.children) {
          assert.ok(mesh.isInstancedMesh);
          assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
          assert.ok(mesh.count > 0);
          assert.ok(mesh.instanceColor.array.every(Number.isFinite));
          batches++;
          mesh.addEventListener("dispose", () => released++);
        }
      }
    }
    furnishRoom(root, "room-gym");
    assert.equal(released, batches);
    assert.deepEqual(root.children, [shell]);
  }
});

Deno.test("canteen caddies stay on all 34 rectangular tables and clear the meal placement", () => {
  const root = new Group();
  furnishRoom(root, "hd-room-dining");
  const matrix = new Matrix4();
  const diners = [[-5.842, -3.594], [5.315, -3.594], [-8.504, -8.868], [
    2.396,
    -8.868,
  ]];
  let bases = 0;
  root.traverse((mesh) => {
    if (!mesh.isInstancedMesh) return;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      const { 12: x, 13: y, 14: z, 5: h, 0: w, 10: d } = matrix.elements;
      if (y < .1 || y > 3) continue;
      assert.ok(y - h / 2 >= .7929);
      if (
        Math.abs(y - h / 2 - .793) < .0001 && Math.abs(w - .198) < .0001 &&
        Math.abs(d - .185) < .0001
      ) bases++;
      for (const [sx, sz] of diners) {
        // The imported tray spans ±269 mm by ±167 mm about its anchor.
        assert.ok(
          Math.abs(x - sx) > .269 + w / 2 ||
            Math.abs(z - (sz - .427)) > .167 + d / 2,
        );
      }
    }
  });
  assert.equal(bases, 34);
});
