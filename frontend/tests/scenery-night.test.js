import assert from "node:assert/strict";
import {
  BufferGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  HemisphereLight,
  Matrix4,
} from "three";
import { teaching } from "../src/world/collision-footprints.ts";
import { classify, lightPane } from "../src/world/scenery-finishes.ts";
import {
  daylight,
  indoorFill,
  WeatherUniforms,
} from "../src/world/scenery-light.ts";

const clear = {
  models: 2,
  quality: 2,
  season: "summer",
  sky: "clear",
  weather: "clear",
  elapsed: 0,
  wind: 0,
};

Deno.test("street lamps follow dusk while occupied rooms fade after evening study", () => {
  const state = new WeatherUniforms();
  const sample = (hour) => {
    daylight(state, { ...clear, hour });
    return state.lighting.value.toArray();
  };
  assert.deepEqual(sample(12), [0, 1, 1]);
  assert.deepEqual(sample(20), [1, 1, 1]);
  assert.deepEqual(sample(0), [1, 0, 1]);
  assert.deepEqual(sample(24), sample(0));
  assert.ok(sample(22)[1] > sample(23)[1]);
  for (const crossing of [6.5, 18.5]) {
    // The moon and sun swap directions here. Neither disc should flash.
    assert.ok(sample(crossing)[2] < 1e-8);
    let last = sample(crossing - 2)[0];
    for (let i = -119; i <= 120; i++) {
      const now = sample(crossing + i / 60)[0];
      assert.ok(Math.abs(now - last) < .025);
      assert.ok(crossing < 12 ? now <= last : now >= last);
      last = now;
    }
  }
  state.grain.value.dispose();
});

Deno.test("indoor fill retains noon settings and warms the lower hemisphere at night", () => {
  const state = new WeatherUniforms();
  const light = (hour) => {
    daylight(state, { ...clear, hour });
    const fill = new HemisphereLight(0x91a5c1, 0x888888);
    const sun = new DirectionalLight(0xffffff, 1);
    indoorFill(fill, sun, state);
    assert.equal(sun.intensity, .08);
    return fill;
  };
  const day = light(12), night = light(20);
  assert.equal(day.intensity, 1.16 + .23);
  assert.ok(
    day.groundColor.equals(new Color(0x888888).lerp(new Color(0xd1e3ff), .43)),
  );
  assert.ok(night.groundColor.r > night.groundColor.b);
  assert.ok(night.color.b > night.color.r);
  state.grain.value.dispose();
});

Deno.test("lamp shades are scoped to their original zones and leave nearby frames matte", () => {
  const cases = [
    ["courts", 0xfff2d2],
    ["courts", 0xb5b5a4],
    ["details-courts", 0xfff9e3],
    ["details-intl", 0xffedc9],
    ["plaza", 0xfff2c8],
    ["plaza", 0xfff2cc],
    ["garden", 0xfff1cb],
    ["residences", 0xfff7d4],
    ["centenary", 0xfffbe0],
  ];
  for (const [zone, tone] of cases) {
    const mesh = new BufferGeometry();
    mesh.setAttribute(
      "color",
      new Float32BufferAttribute(
        [tone, 0x465461, 0x928574].flatMap((c) => new Color(c).toArray()),
        3,
      ),
    );
    const surface = zone.replace(/^details-/, "");
    assert.deepEqual([...classify(mesh, zone, surface).leaf], [16, 0, 0]);
    assert.equal(classify(mesh, "hill").leaf[0], 0);
    mesh.dispose();
  }
});

Deno.test("each classroom shares one light level across the front, rear and tilted transom", () => {
  const c = Math.cos(.075), s = Math.sin(.075);
  const states = new Set();
  for (const [x, z] of teaching) {
    for (const [row, h] of [[-1, 3.96], [0, 5.4], [1, 0]]) {
      for (let i = 0; i < 4; i++) {
        const y = h + (18.3 - h) * i / (row === 1 ? 5 : 4) + 1.78;
        for (let j = 0; j < 6; j++) {
          const pane = (dx, dy, dz, width, height) => {
            const a = 7.22 * (j - 2.5) + dx,
              b = 36.2 * row + (row === -1 ? -dz : dz);
            const xyz = [-1, 1].flatMap((side) =>
              [-1, 1].flatMap((top) => {
                const u = a + side * width * .5;
                return [
                  x + u * c - b * s,
                  y + dy + top * height * .5,
                  z + u * s + b * c,
                ];
              })
            );
            const tags = new Uint8Array(4).fill(6);
            lightPane(
              [0, 1, 2, 3],
              tags,
              new Float32BufferAttribute(xyz, 3),
              new Matrix4(),
            );
            assert.equal(new Set(tags).size, 1);
            return tags[0];
          };
          const front = pane(0, 0, 5.56, 5.92, 2.13);
          assert.equal(pane(0, 0, -3.73, 5.61, 2.31), front);
          assert.equal(pane(2.22, .77, 5.79, 1.37, .42), front);
          states.add(front);
        }
      }
    }
  }
  assert.deepEqual(states, new Set([12, 13, 14, 15]));
});

Deno.test("Yiqun gradient layers, vents and split triangles share one window light", () => {
  const c = Math.cos(.035), s = Math.sin(.035);
  const world = new Matrix4();
  const layers = [
    [0x1a3e52, 0x256074, 0x62a2a8, 0x256074],
    [0x1f5162, 0x31919c, 0x68bbbc, 0x31919c],
    [0x1e3d51, 0x305e71, 0x68a2a6, 0x305e71],
    [0x1b4f5e, 0x278b91, 0x63b8b6, 0x278b91],
    [0x285161, 0x4a9099, 0x74baba, 0x4a9099],
    [0x143548, 0x256074, 0x31919c, 0x73c6c5],
    [0x397889, 0x529795, 0xb9e4dd, 0x83c9ce],
  ];
  for (
    const [x, y, z, width] of [[0, 17.43, 9.3, 11.4], [-24.47, 6.18, 8.5, 2.68]]
  ) {
    const tags = new Set();
    for (const [i, tones] of layers.entries()) {
      const vent = i === 6;
      const w = vent ? 1.1 : width;
      const u = x + (vent ? (width - 1.425) / 2 : 0);
      const h = vent ? .4 : 1.1;
      const xyz = [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, b]) => {
        const dx = u + a * w * .5, dz = z + (vent ? .295 - b * .115 : .07);
        return [291 + dx * c - dz * s, y + h * b, 458 + dx * s + dz * c];
      });
      const mesh = new BufferGeometry();
      mesh.setAttribute(
        "color",
        new Float32BufferAttribute(
          tones.flatMap((t) => new Color(t).toArray()),
          3,
        ),
      );
      const pos = new Float32BufferAttribute(xyz, 3);
      const centres = [];
      for (const corners of [[0, 1, 2, 3], [2, 0, 1], [3, 0, 2]]) {
        const { leaf } = classify(mesh, "plaza");
        const pane = lightPane(corners, leaf, pos, world);
        assert.ok(pane);
        centres.push(pane);
        for (const j of corners) tags.add(leaf[j]);
      }
      assert.deepEqual(centres[1], centres[2]);
      // Float32 positions are rounded separately for the fourth corner.
      for (const axis of ["x", "y", "z"]) {
        assert.ok(Math.abs(centres[1][axis] - centres[0][axis]) < .00004);
      }
      mesh.dispose();
    }
    assert.equal(tags.size, 1);
    assert.ok([...tags][0] >= 12);
  }
});
