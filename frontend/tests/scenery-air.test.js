import assert from "node:assert/strict";
import { Group, PerspectiveCamera } from "three";
import { Atmosphere } from "../src/world/scenery-air.ts";
import { WeatherUniforms } from "../src/world/scenery-light.ts";
import { release } from "../src/world/stream.ts";

for (
  const [zone, season, radius] of [
    ["bi-garden", "spring", 21],
    ["zhuguang", "spring", 30],
    ["plaza", "autumn", 44],
  ]
) {
  Deno.test(
    zone + " fades individual folds before culling the whole strip",
    () => {
      const state = new WeatherUniforms();
      const air = new Atmosphere(state);
      const root = new Group(), camera = new PerspectiveCamera();
      air.addLeaves(root, zone);
      const [mesh] = root.children;
      const { seed } = mesh.geometry.attributes;
      const { uniforms, vertexShader } = mesh.material;
      assert.equal(uniforms.uReach.value, radius);
      assert.equal(uniforms.uPhase, state.phase);
      assert.ok(vertexShader.includes("distance(cameraPosition,seed.xyz)"));
      assert.ok(
        vertexShader.includes("size*=1.-smoothstep(.63*reach,reach,d)"),
      );

      // Each spinning fold has two faces. A shared origin and phase keep
      // both halves together during the fade, even at the edge of a gust.
      let last = 0;
      for (let i = 0; i < seed.count; i += 6) {
        if (seed.getX(i) > seed.getX(last)) last = i;
        for (let j = i + 1; j < i + 6; j++) {
          for (let k = 0; k < 4; k++) {
            assert.equal(seed.getComponent(i, k), seed.getComponent(j, k));
          }
        }
      }

      // Walk out past the old zone-centre cutoff, approach from the other
      // side of the new boundary, then turn back. No particles are reseeded.
      const env = { season, quality: 2, wind: .75 };
      function draw(distance) {
        camera.position.fromBufferAttribute(seed, last);
        camera.position.x += distance;
        air.update(1 / 60, env, camera);
        return mesh.visible;
      }
      const initial = seed.version;
      for (const quality of [1, 2]) {
        env.quality = quality;
        for (const offset of [-2, -.01, .01, 2, .01, -.01, -2]) {
          assert.equal(draw(radius + offset), offset < 0);
        }
        env.indoors = true;
        assert.equal(draw(1), false);
        env.indoors = false;
        assert.equal(draw(1), true);
      }
      env.quality = 0;
      assert.equal(draw(1), false);
      env.quality = 2;
      env.season = "winter";
      assert.equal(draw(1), false);
      assert.equal(seed.version, initial);
      release(root);
      air.dispose();
      state.grain.value.dispose();
    },
  );
}
