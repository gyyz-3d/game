import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { Group, Mesh, MeshStandardMaterial, Vector4 } from "three";
import { bounce, markShell, soften, sunbeams } from "../scripts/room-light.mjs";
import { roomShade } from "../src/world/room-shade.ts";
import {
  roomChannels,
  roomChunk,
  roomGrids,
  roomStride,
} from "../src/world/room-grid.ts";

Deno.test("baked room contact falls off from a solid corner, leaving open floor clear", () => {
  const field = new Uint8Array(256 * 64 * 256);
  const grid = [0, 0, 0, 256, 64, 256, 64];
  const vertices = new Float32Array([
    15,
    7,
    8,
    80,
    7,
    8,
    80,
    7,
    64,
    15,
    7,
    64,
    15,
    28,
    8,
    15,
    28,
    64,
  ]);
  markShell(field, grid, vertices, [0, 1, 2, 0, 2, 3, 0, 4, 5, 0, 5, 3]);
  soften(field, 64);
  const point = (x, y) => field[x + 256 * (y + 64 * 30)];
  assert.ok(point(16, 8) > point(16, 14));
  assert.ok(point(16, 10) > point(17, 10));
  assert.equal(point(46, 10), 0);
});

Deno.test("window rays stop at desks, leaving indirect light on the far side", () => {
  const grid = [0, 0, 0, 256, 32, 256, 32];
  const windows = new Uint8Array(256 * 32 * 256),
    shell = new Uint8Array(windows.length);
  const cell = (x, y, z = 40) => x + 256 * (y + 32 * z);
  for (let z = 30; z < 51; z++) {
    for (let y = 5; y < 28; y++) {
      windows[cell(8, y, z)] = 255;
      shell[cell(24, y, z)] = 255;
    }
  }
  const rays = sunbeams(grid, windows, shell, [-1, .25, 0]);
  assert.equal(rays[cell(18, 14)], 255);
  assert.equal(rays[cell(30, 14)], 0);
  assert.equal(rays[cell(18, 14, 70)], 0);
  bounce(grid, windows, shell, 64);
  assert.ok(windows[cell(30, 14)] > 0);
  assert.ok(windows[cell(18, 14)] > windows[cell(30, 14)] + 50);
});

Deno.test("room light planes fit whole chunks for all nine local grids", () => {
  assert.equal(Object.keys(roomGrids).length, 9);
  for (const grid of Object.values(roomGrids)) {
    assert.equal((roomStride * roomStride * grid[6]) % roomChunk, 0);
  }
});

Deno.test("room volumes belong to one HD shell and are released on downgrade", async () => {
  const root = new Group(), original = new MeshStandardMaterial();
  const wall = new Mesh(undefined, original),
    pane = new Mesh(undefined, original);
  wall.name = "shell_1";
  pane.name = "glass";
  const fixture = new Mesh(undefined, original);
  fixture.name = "room-fitting";
  const outside = new MeshStandardMaterial();
  const yard = new Mesh(undefined, outside);
  yard.name = "dezhong-yard";
  root.add(wall, pane, fixture, yard);
  const data = new Uint8Array(roomChunk);
  let count = 0;
  const source = {
    read() {
      count++;
      return Promise.resolve(
        Uint8Array.from(deflateSync(data.fill(count))).buffer,
      );
    },
  };
  assert.equal(roomShade(root, "room-dorm", source, assert.fail), undefined);
  const phase = { value: new Vector4(0, 0, 1, 0) };
  const clear = roomShade(root, "hd-room-dorm", source, assert.fail, phase);
  for (let i = 0; i < 300 && wall.material === original; i++) {
    await new Promise((r) => setTimeout(r, 5));
  }
  assert.equal(count, 2 * roomChannels + 1);
  assert.notEqual(wall.material, original);
  assert.equal(pane.material, original);
  assert.equal(fixture.material, wall.material);
  assert.notEqual(yard.material, outside);
  const yardShader = { fragmentShader: "", uniforms: {} };
  yard.material.onBeforeCompile(yardShader);
  assert.equal(yardShader.uniforms.roomPhase, phase);
  assert.equal(yardShader.uniforms.roomField, undefined);
  const shader = { vertexShader: "", fragmentShader: "", uniforms: {} };
  wall.material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.roomPhase, phase);
  const pixels = shader.uniforms.roomField.value.image.data;
  assert.deepEqual(Array.from(pixels.slice(0, 4)), [1, 3, 5, 7]);
  assert.deepEqual(Array.from(pixels.slice(-4)), [2, 4, 6, 8]);
  let disposed = 0;
  shader.uniforms.roomField.value.addEventListener("dispose", () => disposed++);
  shader.uniforms.roomGrain.value.addEventListener("dispose", () => disposed++);
  clear();
  clear();
  assert.equal(disposed, 2);
  assert.equal(wall.material, original);
  assert.equal(fixture.material, original);
  assert.equal(yard.material, outside);
});

Deno.test("exiting cancels late indoor light volumes", async () => {
  const root = new Group();
  let signal;
  const source = {
    read(_key, s) {
      signal = s;
      return new Promise((_, reject) =>
        s.addEventListener("abort", () => reject(s.reason))
      );
    },
  };
  roomShade(root, "hd-room-dorm", source, assert.fail)();
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(signal.aborted);
});
