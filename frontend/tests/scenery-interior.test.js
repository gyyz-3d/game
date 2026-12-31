import assert from "node:assert/strict";
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
} from "three";
import { classify } from "../src/world/scenery-finishes.ts";
import { crownsOf } from "../src/world/scenery-plants.ts";

function glass(points, tones) {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new Float32BufferAttribute(points.flat(), 3),
  );
  geometry.setAttribute(
    "color",
    new Float32BufferAttribute(
      tones.flatMap((tone) => new Color(tone).toArray()),
      3,
    ),
  );
  return geometry;
}

Deno.test("rotated openings pack metric width, height and room variation across both triangles", () => {
  // The two dormitory wings at the lake straddle the dominant-axis switch.
  for (const angle of [.72, -.82]) {
    const points = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map((
      [u, v],
    ) => [1.76 * u, 2.13 + 1.02 * v, 0]);
    const geometry = glass(points, [0x163544, 0x203844, 0x52808f, 0x45829c]);
    geometry.setIndex([2, 0, 1, 3, 0, 2]);
    const mesh = new Mesh(geometry);
    mesh.rotation.y = angle;
    mesh.position.set(297, 0, 136);
    mesh.updateMatrixWorld(true);
    const tags = classify(geometry, "residences");
    crownsOf(mesh, tags, [], [], [], "residences");
    const { leaf } = geometry.attributes;
    assert.equal(leaf.itemSize, 4);
    for (let i = 0; i < 4; i++) {
      const z = leaf.getZ(i), w = leaf.getW(i);
      assert.equal(leaf.getY(i), 0);
      assert.equal(z >> 7, Number(angle < 0));
      assert.equal((z >> 6) & 1, Number(i === 1 || i === 2));
      assert.equal(w >> 7, Number(i >= 2));
      assert.ok(Math.abs((z & 63) * .1875 - 3.52) < .094);
      assert.ok(Math.abs((w & 31) * .15 - 2.04) < .076);
      assert.equal((w >> 5) & 3, (leaf.getW(0) >> 5) & 3);
      assert.equal(leaf.getX(i), leaf.getX(0));
    }
    geometry.dispose();
    mesh.material.dispose();
  }
});

Deno.test("Yiqun transoms and doors share one opening while the passage, frames and mural stay clear", () => {
  // The hinge-side jamb in the eastern wall of the through passage.
  const geometry = glass([
    [296.81, 1.61, 462.93],
    [296.75, 4.27, 464.1],
    [296.75, 2.32, 464.1],
    [291, 2.32, 464.1],
    [296.75, 3.11, 464.1],
    [296.75, 3.11, 460.1],
  ], [0x243644, 0x274055, 0x67989b, 0x67989b, 0xc2c9ca, 0x67989b]);
  const world = new Matrix4();
  const base = classify(geometry, "plaza", "plaza", world).leaf;
  const details = classify(geometry, "details-plaza", "plaza", world).leaf;
  assert.ok(base[0] > 16);
  assert.equal(details[1], base[0]);
  assert.equal(details[2], base[0]);
  assert.deepEqual([...details.slice(3)], [0, 0, 0]);
  assert.ok(
    classify(geometry, "hill", "hill", world).leaf.every((tag) => tag <= 16),
  );
  geometry.dispose();
});

Deno.test("the oval gym's shared front and return corners use one hall across the model and detail layer", () => {
  const geometry = glass([
    [108.12, .93, 515.29],
    [108.2, 4.97, 513.1],
    [123.11, 4.97, 515.83],
    [123.19, .93, 513.64],
    [115.58, 4.13, 515.6],
    [115.58, 4.13, 513.00],
  ], [0x324b60, 0x365669, 0x365669, 0x324b60, 0x78a2ae, 0x78a2ae]);
  const world = new Matrix4();
  const { leaf } = classify(geometry, "sport", "sport", world);
  const details = classify(geometry, "details-sport", "sport", world).leaf;
  assert.ok(leaf[0] > 16);
  const hall = (tag) => (tag - 17) >> 1;
  assert.equal(new Set([...leaf.slice(0, 4)].map(hall)).size, 1);
  assert.equal(hall(details[4]), hall(leaf[0]));
  assert.equal(details[5], 0);
  geometry.dispose();
});

Deno.test("the science centre entrance excludes similarly coloured upper trim", () => {
  const geometry = glass([
    [380.84, 3.77, 403.41],
    [379.21, 3.76, 403.59],
    [376.27, 3.82, 404.14],
    [389.09, 7.28, 401.32],
  ], [0x16242c, 0x25444b, 0x253943, 0x253943]);
  const { leaf } = classify(geometry, "hill", "hill", new Matrix4());
  assert.ok(leaf[0] > 16);
  assert.equal(leaf[0], leaf[1]);
  assert.deepEqual([...leaf.slice(2)], [6, 6]);
  geometry.dispose();
});
