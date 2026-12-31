import assert from "node:assert/strict";
import { BufferGeometry, Uint8BufferAttribute } from "three";
import { classify } from "../src/world/scenery-finishes.ts";
import { nearestView, SurfaceMaps } from "../src/world/surface-maps.ts";
import { panorama, reflectionMip } from "../scripts/reflections.mjs";

Deno.test("both ends of the Dezhong red brick gradient stay masonry", () => {
  // Quantised linear RGB for mesh.py's #90574f and #bb6750.
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "color",
    new Uint8BufferAttribute([71, 24, 20, 145, 127, 35, 20, 255], 4, true),
  );
  assert.deepEqual([...classify(geometry, "courts").leaf], [7, 7]);
});

Deno.test("reflection projections keep the nearest face and leave open sky clear", () => {
  const wall = (z, r) => ({
    vertices: [-2, -2, z, 0, 2, -2, z, 0, 0, 2, z, 0],
    rgba: [r, 0, 0, 255, r, 0, 0, 255, r, 0, 0, 255],
    tri: [0, 4, 8],
    left: -2,
    right: 2,
    front: z,
    back: z,
  });
  for (
    const blocks of [[wall(2, 90), wall(4, 180)], [wall(4, 180), wall(2, 90)]]
  ) {
    const pixels = panorama(blocks, [0, 0, 0], 32);
    const middle = (16 * 128 + 16) * 4;
    assert.deepEqual([...pixels.subarray(middle, middle + 4)], [90, 0, 0, 255]);
    assert.equal(pixels[middle + 64 * 4 + 3], 0);
  }
});

Deno.test("a small movement between probes keeps the resident view", () => {
  assert.equal(nearestView({ x: 291, z: 487 }, -1), 0);
  assert.equal(nearestView({ x: 275, z: 482 }, -1), 1);
  assert.equal(nearestView({ x: 275, z: 482 }, 0), 0);
  assert.equal(nearestView({ x: 900, z: 800 }, 0), -1);
});

Deno.test("a downgrade cancels pending surfaces and cannot publish stale textures", async () => {
  const maps = new SurfaceMaps(), signals = [];
  const source = {
    read(_id, signal) {
      signals.push(signal);
      return new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason))
      );
    },
  };
  const pose = { x: 291, z: 487, y: 0 };
  for (let i = 0; i < 10; i++) {
    maps.update(source, pose, true, assert.fail);
    maps.update(source, pose, false, assert.fail);
    maps.advance(1);
  }
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(signals.length, 20);
  assert.ok(signals.every((signal) => signal.aborted));
  assert.deepEqual(maps.stats, {
    tiles: 0,
    view: -1,
    requested: -1,
    failed: 0,
  });
});

Deno.test("reflection atlas filters each face separately, retaining partial sky coverage", () => {
  const rgba = new Uint8Array(16 * 4 * 4);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 16; x++) {
      if (x === 0 && y === 0 || x >= 4) {
        rgba.set(
          [40 + Math.floor(x / 4) * 20, y * 2, x * 4, 255],
          (16 * y + x) * 4,
        );
      }
    }
  }
  const mip = reflectionMip(rgba, 4);
  assert.equal(mip.length, 8 * 2 * 4);
  assert.deepEqual([...mip.slice(0, 12)], [
    10,
    0,
    0,
    64,
    0,
    0,
    0,
    0,
    60,
    1,
    18,
    255,
  ]);
  assert.deepEqual([...mip.slice(44, 52)], [60, 5, 26, 255, 80, 5, 34, 255]);
  assert.deepEqual([...mip.slice(-4)], [100, 5, 58, 255]);
  assert.throws(() => reflectionMip(rgba, 3));
});
