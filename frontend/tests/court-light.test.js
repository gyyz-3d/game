import assert from "node:assert/strict";
import { courtField } from "../scripts/court-light.mjs";
import { canopyReflection } from "../scripts/reflections.mjs";
import { SurfaceMaps } from "../src/world/surface-maps.ts";
import { deflateSync } from "node:zlib";

Deno.test("a wall casts the same shade in overlapping world-aligned volumes", () => {
  const block = {
    left: 0,
    right: 0,
    front: -6,
    back: 6,
    vertices: [0, 0, -6, 0, 0, 12, -6, 0, 0, 0, 6, 0],
    tri: [0, 4, 8],
  };
  const grid = { side: 24, height: 16, step: 1, bottom: -3 };
  const a = courtField([block], [0, 0, 0], grid),
    b = courtField([block], [2.2, 0, 0], grid);
  const at = (x, y, z) => x + 24 * (z + 24 * y);
  const center = at(12, 5, 12);
  assert.ok(a[center] > a[center + 1] && a[center + 1] > a[center + 2]);
  assert.equal(a[center + 3], 0);
  assert.equal(a[center], b[center - 2]);
  assert.equal(a[at(12, 14, 12)], 0);
  assert.equal(courtField([block], [100, 0, 0], grid).some(Boolean), false);
});

Deno.test("only reflected foliage moves and each probe face stays isolated", () => {
  const side = 32;
  const pixels = new Uint8Array(16 * side * side);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      if (x < 16) pixels.set([15, 90, 35, 255], 4 * (4 * side * y + x));
      pixels.set([99, 45, 35, 255], 4 * (4 * side * y + x + side));
    }
  }
  const result = canopyReflection(pixels, side);
  assert.notDeepEqual(result, pixels);
  assert.deepEqual(result, canopyReflection(pixels, side));
  for (let y = 0; y < side; y++) {
    const start = (4 * y + 1) * side * 4, end = start + 12 * side;
    assert.deepEqual(result.subarray(start, end), pixels.subarray(start, end));
  }
});

Deno.test("a downgrade releases partially uploaded 2K maps even when the next strip is pending", async () => {
  const maps = new SurfaceMaps();
  const next = Promise.withResolvers(), released = Promise.withResolvers();
  const source = {
    read(id) {
      assert.equal(id, "hd-material-worker");
      return deflateSync(`
        globalThis.onmessage = () => {
          globalThis.onmessage = null;
          const part = new Uint8Array(2 * 1024 ** 2);
          postMessage(part, [part.buffer]);
        };
      `);
    },
  };
  const renderer = {
    capabilities: { maxTextureSize: 4096 },
    copyTextureToTexture(strip, tile) {
      assert.equal(strip.image.height, 256);
      assert.equal(tile.image.data, null);
      assert.equal(tile.source.dataReady, false);
      assert.equal(tile.mipmapsAutoUpdate, false);
      tile.addEventListener("dispose", () => released.resolve());
      next.resolve();
    },
  };
  // Deno only implements module workers. The desktop browser test
  // exercises the actual classic script on an offline file: page.
  const Original = globalThis.Worker;
  let started = 0, terminated = 0;
  globalThis.Worker = class extends Original {
    constructor(url) {
      super(url, { type: "module" });
      started++;
    }
    terminate() {
      terminated++;
      super.terminate();
    }
  };
  try {
    maps.update(source, { x: 900, y: 0, z: 900 }, true, next.reject, renderer);
    await next.promise;
    maps.dispose();
    await released.promise;
    await Promise.resolve();
    const cores = navigator.hardwareConcurrency;
    assert.equal(started, cores >= 8 ? 4 : cores >= 4 ? 2 : 1);
    assert.equal(terminated, started);
  } finally {
    globalThis.Worker = Original;
  }
  assert.equal(maps.maps.brick.value, null);
  assert.equal(maps.stats.tiles, 0);
});

Deno.test("small GPU limits skip unsupported exterior textures", () => {
  const maps = new SurfaceMaps(), ids = [];
  const source = {
    read(id, signal) {
      ids.push(id);
      return new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason))
      );
    },
  };
  maps.update(source, { x: 291, z: 487, y: 0 }, true, assert.fail, {
    capabilities: { maxTextureSize: 2048 },
  });
  assert.deepEqual(ids, ["hd-probe-0"]);
  maps.dispose();
});

Deno.test("an edge voxel never wraps to the opposite row or plane", () => {
  const grid = { side: 16, height: 16, step: 1, bottom: 0 };
  const sample = (x, y, z) =>
    courtField(
      [{
        left: x,
        right: x,
        front: z,
        back: z,
        vertices: [x, y, z, 0],
        tri: [0, 0, 0],
      }],
      [0, 0, 0],
      grid,
    );
  const a = sample(-8, 8, 0);
  const b = sample(0, 8, -8);
  const c = sample(0, 0, 0);
  // Two tent passes yield 5/16 at a zero-padded edge and 6/16
  // inside. Rounding each axis to bytes allows one level of error.
  const expected = 255 * (5 / 16) * (6 / 16) ** 2;
  for (const peak of [a[8 * 256 + 8 * 16], b[8 * 256 + 8], c[8 * 16 + 8]]) {
    assert.ok(Math.abs(peak - expected) < 1);
  }
  assert.equal(a[8 * 256 + 8 * 16 - 1], 0);
  assert.equal(b[8 * 256 - 16 + 8], 0);
  assert.equal(c[15 * 256 + 8 * 16 + 8], 0);
});

Deno.test("a failed strip cancels pending peers and publishes no partial map", async () => {
  const Original = globalThis.Worker;
  const pending = new Set(), warned = Promise.withResolvers();
  const maps = new SurfaceMaps();
  let calls = 0;
  globalThis.Worker = class {
    constructor() {
      pending.add(this);
    }
    postMessage({ lane }) {
      if (lane === 0) queueMicrotask(() => this.onmessageerror());
      // Leave the peers pending until the failed worker tears down the pool.
    }
    terminate() {
      pending.delete(this);
    }
  };
  try {
    maps.update(
      { read: () => deflateSync("unused") },
      { x: 900, y: 0, z: 900 },
      true,
      () => {
        calls++;
        warned.resolve();
      },
      {
        capabilities: { maxTextureSize: 4096 },
        copyTextureToTexture: assert.fail,
      },
    );
    await warned.promise;
    assert.equal(calls, 1);
    assert.equal(maps.stats.tiles, 0);
    assert.equal(maps.maps.brick.value, null);
    assert.equal(pending.size, 0);
  } finally {
    maps.dispose();
    globalThis.Worker = Original;
  }
});
