import assert from "node:assert/strict";
import { Texture, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { Avatar } from "../src/world/avatar.ts";
import { Wardrobe } from "../src/world/walker.ts";

// Verify topology as well as coincident positions. Each interior edge must
// be traversed exactly twice in opposite directions, even across joint IDs.
function connected(geometry, trousers) {
  const { position, uv, normal, color } = geometry.attributes;
  const indices = geometry.index.array;
  const edges = new Map();
  const crossings = new Set();
  assert.equal(position.count, color.count);
  assert.equal(position.count, normal.count);
  assert.equal(position.count, uv.count);
  const unit = new Vector3();
  for (let i = 0; i < indices.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = indices[i + k], b = indices[i + (k + 1) % 3];
      assert.ok(a < position.count);
      const one = uv.getX(a), two = uv.getX(b);
      const low = Math.min(position.getY(a), position.getY(b));
      const high = Math.max(position.getY(a), position.getY(b));
      if (one === 1) {
        // A flat fan used to stretch the white hem stripe across both thighs.
        if (high < .95) {
          assert.ok(Math.abs(position.getX(a) - position.getX(b)) < .11);
        }
        continue;
      }
      assert.ok(
        Math.abs(unit.fromBufferAttribute(normal, a).length() - 1) < .02,
      );
      if (trousers) {
        assert.ok([3, 4, 6, 7].includes(one));
        assert.equal(uv.getY(a), 4);
        if (low < .09 || high > 1.09) continue;
      } else {
        assert.ok([9, 10, 11, 12].includes(one));
        if (low < .96 || high > 1.112) continue;
      }
      if (one !== two) {
        crossings.add(Math.min(one, two) + "-" + Math.max(one, two));
      }
      const key = Math.min(a, b) * position.count + Math.max(a, b);
      const pair = edges.get(key) ?? [0, 0];
      pair[Number(a < b)]++;
      edges.set(key, pair);
    }
  }
  for (const [forward, backward] of edges.values()) {
    assert.equal(forward, 1);
    assert.equal(backward, 1);
  }
  assert.deepEqual(
    crossings,
    new Set(trousers ? ["3-4", "6-7", "3-6"] : ["9-10", "11-12"]),
  );
}

for (const lod of ["medium", "high"]) {
  const file = new URL(
    "../../src/world/assets/" + lod + "/walker.glb",
    import.meta.url,
  );
  Deno.test({
    name: lod +
      " walker GLB joins both knees, inseam and all eight sets of elbows, and retains seated faces",
    ignore: Deno.permissions.querySync({ name: "read", path: file }).state !==
      "granted",
    async fn() {
      const bytes = await Deno.readFile(file);
      const source = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
        .parseAsync(bytes.buffer, "");
      const wardrobe = new Wardrobe(source.scene, new Texture());
      const avatar = new Avatar();
      try {
        connected(wardrobe.part("body"), true);
        for (let i = 1; i <= 8; i++) {
          const name = "outfit" + i;
          const original = source.scene.getObjectByName(name).geometry;
          const before = original.index;
          const garment = wardrobe.part(name);
          assert.notEqual(garment.index, before);
          const sewn = garment.index;
          connected(garment, false);
          assert.equal(wardrobe.part(name).index, sewn);
        }
        for (const mode of ["walk", "car"]) {
          avatar.crouch = 1;
          avatar.update(.1, 0, mode, true);
          avatar.detail(wardrobe);
          const figure = avatar.figure;
          const face = figure.head.geometry;
          const point = new Vector3(0, 1.62, -.1).applyMatrix4(
            figure.joints[2],
          );
          assert.ok(face.boundingSphere.containsPoint(point));
        }
      } finally {
        avatar.dispose();
        wardrobe.dispose();
        wardrobe.thread.dispose();
      }
    },
  });
}
