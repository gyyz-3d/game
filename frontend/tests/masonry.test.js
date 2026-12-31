import assert from "node:assert/strict";
import { surface } from "../scripts/masonry.mjs";
import { heightRange, repeat } from "../src/world/masonry-scale.ts";

Deno.test("running bond has 16 bricks per course and 42 staggered courses", () => {
  const n = 1344;
  const relief = new Uint8Array(4 * n * n);
  const pixels = surface("brick", n, relief);
  const at = (x, y, c) => relief[4 * (y * n + (x + n) % n) + c];
  let depth = 0, roughness = 0, gain = 0;
  const read = (x, y, c) => pixels[4 * (y * n + (x + n) % n) + c];
  let left = 0, right = 0, top = 0, bottom = 0;
  for (let row = 0; row < 42; row++) {
    for (let col = 0; col < 16; col++) {
      const x = 84 * col + 42 * (row % 2), y = 32 * row;
      // A dark kiln spot can be darker than the adjacent joint. Identify
      // every brick by actual relief and coverage, then check mean contrast.
      const centre = at(x + 42, y + 16, 0);
      assert.ok(centre > at(x, y + 16, 0));
      assert.ok(centre > at(x + 42, y, 0));
      assert.equal(at(x + 42, y + 16, 3), 0);
      assert.ok(at(x, y + 16, 3) > 220);
      assert.ok(at(x + 42, y, 3) > 220);
      depth += (centre - at(x, y + 16, 0)) * heightRange.brick / 255;
      roughness += read(x, y + 16, 3) - read(x + 42, y + 16, 3);
      gain += read(x + 42, y + 16, 2) - read(x, y + 16, 2);
      // The normals on the edges point down into the grooves.
      left += read(x + 1, y + 16, 0);
      right += read(x - 2, y + 16, 0);
      top += read(x + 42, y + 1, 1);
      bottom += read(x + 42, y + 30, 1);
    }
  }
  assert.ok(depth > 5 * 672 && depth < 6 * 672);
  assert.ok(roughness > 40 * 672 && gain > 35 * 672);
  assert.ok(left < 100 * 672 && right > 156 * 672);
  assert.ok(top > 156 * 672 && bottom < 100 * 672);
});

Deno.test("stone and wood wrap continuously, wood grain runs along X", () => {
  const n = 512;
  for (const kind of ["wood", "stone"]) {
    const pixels = surface(kind, n);
    assert.equal(pixels.length, n * n * 4);
    for (let channel = 0; channel < 4; channel++) {
      const read = (x, y) => pixels[4 * (y * n + x) + channel];
      let horizontal = 0, vertical = 0, seamX = 0, seamY = 0;
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const c = read(x, y);
          const dx = Math.abs(c - read((x + 1) % n, y));
          const dy = Math.abs(c - read(x, (y + 1) % n));
          horizontal += dx;
          vertical += dy;
          if (x === n - 1) seamX += dx;
          if (y === n - 1) seamY += dy;
        }
      }
      assert.ok(seamX * n < 1.5 * horizontal);
      assert.ok(seamY * n < 1.5 * vertical);
      if (kind === "wood" && channel === 2) {
        assert.ok(vertical > 2 * horizontal);
      }
    }
  }
});

Deno.test("packed relief preserves each normal field across texels and wrapped borders", () => {
  const n = 384;
  const relief = new Uint8Array(4 * n * n);
  const kinds = ["brick", "stone", "wood"];
  const tiles = kinds.map((kind) => surface(kind, n, relief));
  for (const [channel, kind] of kinds.entries()) {
    const scale = n * heightRange[kind] / (2 * repeat * 255);
    const read = (x, y) =>
      relief[4 * (((y + n) % n) * n + (x + n) % n) + channel];
    const tile = tiles[channel];
    let high = 0, low = 255;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const index = 4 * (y * n + x);
        const nx = (read(x - 1, y) - read(x + 1, y)) * scale;
        const ny = (read(x, y + 1) - read(x, y - 1)) * scale;
        const k = 127 / Math.sqrt(1 + nx * nx + ny * ny);
        // Allow height quantisation and rounding to the nearest normal byte.
        assert.ok(Math.abs(tile[index] - 128 - k * nx) < 1);
        assert.ok(Math.abs(tile[index + 1] - 128 - k * ny) < 1);
        high = Math.max(high, tile[index + 3]);
        low = Math.min(low, tile[index + 3]);
      }
    }
    assert.ok(high - low > 70);
  }
});

Deno.test("a partial or mismatched relief buffer cannot be baked", () => {
  assert.throws(
    () => surface("brick", 64, new Uint8Array(64 * 64)),
    RangeError,
  );
  assert.throws(
    () => surface("stone", 64, new Float32Array(64 * 64 * 4)),
    RangeError,
  );
});

Deno.test("independent strips match full masonry and relief at every row and seam", () => {
  const n = 128, rows = n / 8;
  const full = new Uint8Array(4 * n * n);
  const strips = Array.from({ length: 8 }, () => new Uint8Array(4 * n * rows));
  for (const kind of ["brick", "stone", "wood"]) {
    const reference = surface(kind, n, full);
    for (const [i, relief] of strips.entries()) {
      const off = i * relief.length;
      const pixels = surface(kind, n, relief, i * rows, rows);
      assert.deepEqual(pixels, reference.subarray(off, off + relief.length));
      assert.deepEqual(relief, full.subarray(off, off + relief.length));
    }
  }
  assert.throws(
    () => surface("wood", n, strips[0], n - rows + 1, rows),
    RangeError,
  );
});
