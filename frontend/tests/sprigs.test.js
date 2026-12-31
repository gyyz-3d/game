import assert from "node:assert/strict";
import { Vector3 } from "three";
import { boughs } from "../src/world/scenery-boughs.ts";
import { sprigAtlas } from "../src/world/scenery-sprigs.ts";
import { streetTree } from "../src/world/scenery-trunk.ts";

Deno.test("veined blades keep distinct cutout, tint and transmission through upload", () => {
  const atlas = sprigAtlas();
  const { width, height, data } = atlas.image;
  assert.deepEqual([width, height, data.length], [512, 512, 512 * 512 * 4]);
  const sample = (x, y) => {
    const i = (y * width + x) * 4;
    return data.subarray(i, i + 4);
  };
  for (let i = 0; i < 4; i++) {
    const x = i * 128;
    assert.equal(sample(x, 190)[3], 0);
    assert.equal(sample(x + 64, 134)[2], 0);
    assert.equal(sample(x + 64, 134)[3], 255);
    assert.equal(sample(x + 64, 255)[3], 0);
  }
  // The broad blade bends left of centre. Its ridge is pale and opaque
  // while the two halves of the leaf show different folds.
  const row = Array.from({ length: 61 }, (_, i) => sample(29 + i, 190));
  const rib = row.reduce((a, b) => a[2] < b[2] ? a : b);
  assert.ok(rib[0] > 200 && rib[2] < 85);
  assert.ok(Math.abs(row[0][0] - row.at(-1)[0]) > 25);
  assert.ok(row[0][2] > 150 && row.at(-1)[2] > 150);
  const rowSize = width * 4;
  for (const [a, b] of [[256, 496], [504, 264]]) {
    assert.deepEqual(
      data.subarray(a * rowSize, (a + 8) * rowSize),
      data.subarray(b * rowSize, (b + 8) * rowSize),
    );
  }
  atlas.onUpdate(atlas);
  assert.equal(atlas.image.data, null);
  assert.equal(atlas.onUpdate, null);
  atlas.dispose();
});

Deno.test("folded terminal leaves never bleed across spray or shadow UVs", () => {
  const { geometry, short, stem } = boughs(true);
  const { uv, position } = geometry.attributes;
  let blades = 0;
  const index = geometry.index.array;
  for (let i = 0; i < index.length; i += 3) {
    const corner = Array.from(index.subarray(i, i + 3), (v) => uv.getY(v) > 2);
    assert.ok(corner.every((x) => x === corner[0]));
    if (!corner[0]) continue;
    assert.ok(i >= short);
    blades++;
  }
  assert.ok(blades > 0);
  assert.ok(position.array.every(Number.isFinite));
  assert.ok(stem.attributes.coverage.array.every((tag) => tag < 0));
  geometry.dispose();
  stem.dispose();
});

Deno.test("a baked street-tree fork separates two equal-height tips after vertex reordering", () => {
  const trunks = [], branches = [];
  const ring = (x, y, z, r, n = 5) =>
    Array.from({ length: n }, (_, i) => {
      const angle = 2 * Math.PI * i / n;
      return new Vector3(x + r * Math.cos(angle), y, z + r * Math.sin(angle));
    });
  streetTree(
    [...ring(0, 1.34, 0, .20), ...ring(0, 0, 0, .25)],
    trunks,
    branches,
  );
  streetTree(
    [...ring(.23, 3.5, .23, .16), ...ring(0, 1.34, 0, .20)],
    trunks,
    branches,
  );
  const a = ring(0, 6.63, 2.31, .065, 3), b = ring(0, 6.63, -2.31, .065, 3);
  streetTree(
    [...a.flatMap((v, i) => [v, b[i]]), ...ring(.23, 3.37, .23, .17, 3)],
    trunks,
    branches,
  );
  assert.equal(trunks.length, 1);
  assert.equal(branches.length, 11);
  for (const i of [3, 7]) {
    for (const j of [i, i + 1]) {
      const next = new Vector3(0, 1, 0).applyMatrix4(branches[j].matrix);
      assert.ok(next.distanceTo(branches[j + 1].center) < 1e-6);
    }
    assert.deepEqual(branches[i + 3].center, branches[i + 1].center);
  }
  for (const [i, side] of [[1, 1], [2, -1]]) {
    const tip = new Vector3(0, 1, 0).applyMatrix4(branches[i].matrix);
    assert.ok(tip.distanceTo(new Vector3(0, 6.63, side * 2.31)) < 1e-6);
  }
});

Deno.test("near crowns have closed painted volumes and short exterior fans", () => {
  const { geometry, full, short, tiny } = boughs(false);
  const { position, uv, coverage } = geometry.attributes;
  const index = geometry.index.array;
  assert.ok(full / 3 <= 3000 && short / 3 <= 560 && tiny / 3 <= 250);
  const edges = new Map();
  let leaves = 0;
  for (let i = 0; i < index.length; i += 3) {
    const triangle = index.subarray(i, i + 3);
    const solid = uv.getY(triangle[0]) < -2;
    assert.ok(triangle.every((v) => (uv.getY(v) < -2) === solid));
    const points = Array.from(
      triangle,
      (i) => new Vector3().fromBufferAttribute(position, i),
    );
    for (let k = 0; k < 3; k++) {
      const j = (k + 1) % 3;
      if (!solid) {
        if (coverage.getX(triangle[0]) < 0) continue;
        assert.ok(points[k].distanceTo(points[j]) < .46);
        continue;
      }
      const a = triangle[k], b = triangle[j];
      const key = Math.min(a, b) * position.count + Math.max(a, b);
      edges.set(key, (edges.get(key) ?? 0) + (a < b ? 1 : -1));
    }
    if (solid) leaves++;
  }
  assert.ok(leaves > 500);
  assert.ok([...edges.values()].every((balance) => balance === 0));
  geometry.dispose();
});

Deno.test("bark UVs wrap at duplicate endpoints instead of reversing on the last face", () => {
  for (const maple of [true, false]) {
    const { geometry, stem } = boughs(maple);
    for (const branch of [geometry, stem]) {
      if (!branch) continue;
      const { coverage, uv } = branch.attributes, a = branch.index.array;
      let faces = 0;
      for (let i = 0; i < a.length; i += 3) {
        if (coverage.getX(a[i]) !== -3) continue;
        const us = Array.from(a.subarray(i, i + 3), (j) => uv.getX(j));
        assert.ok(Math.max(...us) - Math.min(...us) <= 1);
        faces++;
      }
      assert.ok(faces > 0);
      branch.dispose();
    }
  }
});
