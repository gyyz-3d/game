import assert from "node:assert/strict";
import { Group } from "three";
import { Stream } from "../src/world/stream.ts";
import { prepareCampus } from "../src/world/scenery-foliage.ts";
import { paintCampus, WeatherUniforms } from "../src/world/scenery-light.ts";

Deno.test("streamed shoots take seasonal lighting once and leave with their zone", async () => {
  const state = new WeatherUniforms();
  const stream = new Stream({}, {
    scene: new Group(),
    prepare(zone, root) {
      const paint = paintCampus(state);
      // A folded shoot alone must never spawn a second animated canopy.
      assert.equal(prepareCampus(root, paint, zone, state), undefined);
      const mesh = root.getObjectByName("grove_sprays");
      if (!mesh) return;
      assert.equal(mesh.material, paint);
      assert.ok(mesh.castShadow && mesh.receiveShadow);
      const { position, leaf } = mesh.geometry.attributes;
      // A sunlit rim or a deep fold must not acquire a wall or lamp tag.
      assert.equal(position.count, leaf.count);
      assert.ok(leaf.array.slice(0, 60).every((tag) => tag === 1));
      assert.ok(leaf.array.slice(60, 120).every((tag) => tag === 2));
      assert.ok(leaf.array.every((tag) => tag === 1 || tag === 2));
    },
  }, assert.fail);
  stream.parse = (id) => {
    const node = new Group();
    if (id === "yiqi") {
      node.userData = {
        sprays: [
          20500,
          501,
          31500,
          48,
          0x51804c,
          20600,
          501,
          31500,
          48,
          0xe78a36,
        ],
        tufts: [20400, 9, 31400],
      };
    }
    return Promise.resolve(new Group().add(node));
  };
  await stream.destination("yiqi");
  const mesh = stream.loaded.get("yiqi").getObjectByName("grove_sprays");
  let disposed = 0;
  mesh.geometry.addEventListener("dispose", () => disposed++);
  await stream.destination("hill");
  assert.equal(disposed, 1);
  assert.equal(stream.loaded.get("hill").getObjectByName(mesh.name), undefined);
  stream.dispose();
  assert.equal(disposed, 1);
});
