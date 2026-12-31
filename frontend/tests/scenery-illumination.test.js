import assert from "node:assert/strict";
import {
  DirectionalLight,
  FogExp2,
  Group,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  ShaderLib,
  Vector4,
} from "three";
import { roomShade } from "../src/world/room-shade.ts";
import {
  daylight,
  illuminate,
  paintCampus,
  WeatherUniforms,
} from "../src/world/scenery-light.ts";

const clear = {
  hour: 12.5,
  season: "summer",
  weather: "clear",
  sky: "clear",
  models: 2,
  quality: 2,
  elapsed: 0,
  wind: .5,
};

// Linear RGB on an untextured white Lambert surface, before material
// highlights, atmospheric haze, lamp spill and display conversion.
function sample(state, climate = {}, dt = 0) {
  const env = { ...clear, ...climate };
  const fill = new HemisphereLight(), key = new DirectionalLight();
  const fog = new FogExp2();
  daylight(state, env, dt);
  illuminate(state, fill, key, fog, 2, env.indoors);
  assert.ok(fog.color.equals(state.horizon.value));
  const sky = fill.color.clone().multiplyScalar(fill.intensity / Math.PI);
  const bounce = fill.groundColor.clone().multiplyScalar(
    fill.intensity / Math.PI,
  );
  const direct = key.color.clone().multiplyScalar(key.intensity / Math.PI);
  const lit = sky.clone().add(direct.clone().multiplyScalar(state.sun.value.y));
  const wall = sky.clone().lerp(bounce, .5);
  const east = wall.clone().add(
    direct.clone().multiplyScalar(Math.max(0, state.sun.value.x)),
  );
  return { key, sky, wall, lit, east, fog };
}

Deno.test("noon paving stays neutral and cloud cover trades hard shadows for sky fill", () => {
  const state = new WeatherUniforms();
  const noon = sample(state);
  const levels = noon.lit.toArray();
  assert.ok(Math.max(...levels) / Math.min(...levels) < 1.06);
  assert.ok(noon.lit.g > 1 && noon.lit.g < 1.22);
  assert.ok(noon.wall.g > .35 && noon.wall.g < .5);
  assert.ok(noon.sky.b > noon.sky.r);
  let last = noon;
  for (const sky of ["after", "cloudy", "rain"]) {
    const now = sample(state, { sky });
    assert.ok(now.key.intensity < last.key.intensity);
    assert.ok(now.key.shadow.intensity < last.key.shadow.intensity);
    assert.ok(now.sky.g > last.sky.g && now.lit.g < last.lit.g);
    assert.ok(now.fog.density > last.fog.density);
    last = now;
  }
  assert.ok(last.lit.g > .6);
  const snow = sample(state, { season: "winter", weather: "settled" });
  assert.ok(snow.wall.b > noon.wall.b);
  state.grain.value.dispose();
});

Deno.test("sunrise and sunset keep warm side light, cool shadows and a continuous horizon", () => {
  const state = new WeatherUniforms();
  const morning = sample(state, { hour: 7 }),
    evening = sample(state, { hour: 18 });
  assert.ok(morning.east.r > morning.east.b);
  assert.ok(morning.east.r > evening.east.r);
  assert.ok(evening.wall.b > evening.wall.r);
  assert.ok(morning.fog.color.g > evening.fog.color.g);
  for (const crossing of [6.5, 18.5, 24]) {
    let last;
    for (let i = -60; i <= 60; i++) {
      const now = sample(state, { hour: (crossing + i / 60) % 24 });
      const rgb = [now.east, now.lit, now.fog.color, state.top.value]
        .flatMap((color) => color.toArray());
      if (last) {
        assert.ok(rgb.every((value, j) => Math.abs(value - last[j]) < .032));
      }
      last = rgb;
    }
  }
  state.grain.value.dispose();
});

Deno.test("night shadows remain readable and a room keeps warm bounce through rain", () => {
  const state = new WeatherUniforms();
  for (const sky of ["clear", "cloudy", "rain"]) {
    const night = sample(state, { sky, hour: 0 });
    assert.ok(night.wall.g > .075 && night.wall.g < .125);
    assert.ok(night.lit.g > .125 && night.lit.g < .22);
    assert.ok(night.wall.b < night.wall.r * 2);
    const room = sample(state, { sky, hour: 0, indoors: true });
    assert.ok(room.wall.r > night.wall.r);
    assert.ok(room.sky.b > room.sky.r);
    assert.ok(room.wall.r > room.sky.r);
    assert.ok(room.key.intensity < night.key.intensity * .1);
  }
  state.grain.value.dispose();
});

Deno.test("automatic snowfall eases between states, while paused previews are immediate", () => {
  const state = new WeatherUniforms();
  const snow = { season: "winter", weather: "heavy" };
  const original = sample(state, {}, 1 / 60);
  const start = sample(state, snow, 1 / 60);
  assert.ok(state.changingWeather);
  assert.ok(start.key.intensity < original.key.intensity);
  assert.ok(start.key.intensity > original.key.intensity * .96);
  assert.ok(state.snow.value > 0 && state.snow.value < .04);
  for (let i = 0; i < 45; i++) daylight(state, { ...clear, ...snow }, 1 / 60);
  assert.equal(state.changingWeather, false);
  const settled = state.phase.value.clone();
  sample(state, snow);
  assert.ok(state.phase.value.equals(settled));
  assert.equal(sample(state).key.intensity, original.key.intensity);
  assert.equal(state.snow.value, 0);
  state.grain.value.dispose();
});

Deno.test("the classroom yard follows outdoor light before and without HD volumes", async () => {
  const root = new Group(), yard = new Group();
  yard.name = "dezhong-yard";
  const original = new MeshStandardMaterial(),
    outside = new Mesh(undefined, original);
  const wall = new Mesh(undefined, new MeshStandardMaterial()),
    shell = wall.material;
  wall.name = "shell_0";
  yard.add(outside);
  root.add(yard, wall);
  const phase = { value: new Vector4(0, 0, 0, .93) };
  let reads = 0;
  const source = {
    read(_id, signal) {
      reads++;
      return new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason))
      );
    },
  };
  for (const key of ["room-class", "hd-room-class", "room-class"]) {
    const release = roomShade(root, key, source, assert.fail, phase);
    assert.notEqual(outside.material, original);
    assert.equal(wall.material, shell);
    const shader = {
      fragmentShader: "#include <opaque_fragment>",
      uniforms: {},
    };
    outside.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.roomPhase, phase);
    assert.equal(shader.uniforms.roomField, undefined);
    release();
    assert.equal(outside.material, original);
  }
  assert.equal(reads, 1);
  await Promise.resolve();
});

function campusShader(state, crown) {
  const material = paintCampus(state, crown);
  const shader = { ...ShaderLib.lambert, uniforms: {} };
  material.onBeforeCompile(shader);
  material.dispose();
  return shader;
}

Deno.test("even a fully exposed snow patch fades in on the first frame and out on the last", () => {
  const state = new WeatherUniforms();
  const winter = { ...clear, season: "winter" };
  const snow = { ...winter, weather: "light" };
  for (const crown of [false, true]) {
    const { uniforms, fragmentShader } = campusShader(state, crown);
    assert.equal(uniforms.uSnow, state.snow);
    // At a low noise sample the slope mask can be one even at zero snow.
    const ramp = fragmentShader.match(
      /accumulation\s*\*=\s*smoothstep\(0\.,([.\d]+),uSnow\)/,
    );
    assert.ok(ramp);
    const amount = () =>
      MathUtils.smoothstep(uniforms.uSnow.value, 0, Number(ramp[1]));
    daylight(state, winter);
    daylight(state, snow, 1 / 60);
    assert.ok(amount() > 0 && amount() < .05);
    daylight(state, snow);
    assert.equal(amount(), 1);
    for (let i = 0; i < 19; i++) daylight(state, winter, 1 / 60);
    assert.ok(amount() > 0 && amount() < .05);
    daylight(state, winter, 1 / 60);
    assert.equal(amount(), 0);
  }
  state.grain.value.dispose();
});

Deno.test("leaf backlighting fades before the sun and moon exchange directions", () => {
  const state = new WeatherUniforms();
  const { uniforms, fragmentShader } = campusShader(state, true);
  assert.equal(uniforms.uLighting, state.lighting);
  assert.match(fragmentShader, /#ifdef CROWN\s+uniform vec3 uLighting;/);
  assert.match(
    fragmentShader,
    /float sun=[^;]*uLighting\.z[^;]*smoothstep\(-.34,.89,back\)/,
  );
  const east = (hour) => {
    daylight(state, { ...clear, hour });
    const phase = uniforms.uPhase.value;
    return phase.z * (1 - phase.w) * uniforms.uLighting.value.z *
      MathUtils.smoothstep(uniforms.uSun.value.x, -.34, .89);
  };
  assert.ok(east(8) > .8);
  for (const crossing of [6.5, 18.5]) {
    const before = east(crossing - 1 / 3600);
    const after = east(crossing + 1 / 3600);
    assert.ok(Math.max(before, after) < .000001);
  }
  state.grain.value.dispose();
});
