import assert from "node:assert/strict";
import {
  DataTexture,
  Group,
  Mesh,
  MeshLambertMaterial,
  MeshStandardMaterial,
} from "three";
import { ActorLamps } from "../src/world/actor-lamps.ts";
import { Avatar } from "../src/world/avatar.ts";
import { LampCasters } from "../src/world/lamp-casters.ts";

const night = { quality: 2, models: 2, hour: 21 };
function fixture() {
  const avatar = new Avatar();
  const crowd = new Group(),
    fleet = { root: new Group(), name: "", transitioning: false, craft: false };
  const parked = new Set();
  const casters = new LampCasters();
  const update = (mode = "walk", env = night) =>
    casters.update(env, avatar, crowd, fleet, parked, mode);
  return { avatar, crowd, fleet, parked, update, ...casters.uniforms };
}

Deno.test("lamp occlusion follows shoe, wrist and head transforms even when the third-person mesh is hidden", () => {
  const { avatar, update, uCasterCount, uJoints } = fixture();
  avatar.root.position.set(276.7, .12, 547.2);
  avatar.root.visible = false;
  avatar.shadowRig.pelvis.visible = false;
  update();
  assert.deepEqual(uCasterCount.value.toArray(), [1, 0, 0, 0]);
  const joint = (i) => uJoints.value.slice(i * 3, i * 3 + 3);
  const toe = joint(6), hip = joint(0), head = joint(2);
  assert.ok(toe[1] < .22 && head[1] > 1.65);
  avatar.root.rotation.y = Math.PI / 2;
  update();
  assert.ok(Math.abs(joint(6)[0] - hip[0] - (toe[2] - hip[2])) < .0001);
  assert.ok(Math.abs(joint(6)[2] - hip[2] + toe[0] - hip[0]) < .0001);
  const hand = joint(16);
  avatar.greet();
  avatar.update(.46, 0, "walk", true);
  update();
  assert.ok(joint(16)[1] > hand[1] + .45);
  const foot = joint(5);
  avatar.update(.13, 2.2, "walk", true);
  update();
  assert.notDeepEqual(joint(5), foot);
  avatar.dispose();
});

Deno.test("nearest parked cars, the active vehicle and each nearby pedestrian are packed exactly once", () => {
  const {
    avatar,
    crowd,
    fleet,
    parked,
    update,
    uCars,
    uBike,
    uWalkers,
    uCasterCount,
  } = fixture();
  const driver = { x: 1, y: 0, z: 0, yaw: 0 };
  for (const x of [45, 17, 25, 3, 9, 5]) {
    parked.add({ x, y: 0, z: 0, yaw: .55 });
  }
  fleet.parked = { pose: driver };
  fleet.name = "YU7";
  fleet.root.position.x = 1;
  fleet.root.rotation.y = -.75;
  parked.add(driver);
  for (const x of [2, 50, 8]) {
    const child = new Group();
    child.position.x = x;
    child.rotation.y = 1.5;
    child.visible = x !== 8;
    crowd.add(child);
  }
  update();
  assert.deepEqual(uCasterCount.value.toArray(), [1, 1, 4, 0]);
  assert.deepEqual([...uWalkers.value.slice(0, 4)], [2, 0, 0, 1.5]);
  assert.deepEqual(
    [...uCars.value.filter((_, i) => i % 4 === 0)].sort((a, b) => a - b),
    [1, 3, 5, 9],
  );
  assert.equal(uCars.value[3], -.75);
  fleet.parked = undefined;
  parked.clear();
  crowd.visible = false;
  fleet.name = "cabin";
  update("car");
  assert.deepEqual(uCasterCount.value.toArray(), [0, 0, 1, 0]);
  fleet.transitioning = true;
  update("car");
  assert.equal(uCasterCount.value.x, 1);
  fleet.name = "Bicycle";
  update("bike");
  assert.deepEqual(uCasterCount.value.toArray(), [1, 0, 0, 1]);
  assert.deepEqual(uBike.value.toArray(), [1, 0, 0, -.75]);
  for (
    const diff of [{ hour: 12 }, { indoors: true }, { district: true }, {
      models: 1,
    }, { quality: 1 }]
  ) {
    update("bike", { ...night, ...diff });
    assert.deepEqual(uCasterCount.value.toArray(), [0, 0, 0, 0]);
  }
  avatar.dispose();
});

Deno.test("daytime contact follows the parked car through boarding and clears on exit", () => {
  const { avatar, fleet, parked, update, uCars, uCasterCount } = fixture();
  const day = { ...night, hour: 11 };
  const pose = { x: 2, y: 0, z: -3, yaw: .5 };
  parked.add(pose);
  update("walk", day);
  assert.deepEqual(uCasterCount.value.toArray(), [0, 0, 1, 0]);
  assert.deepEqual(Array.from(uCars.value.slice(0, 4)), [2, 0, -3, .5]);
  fleet.parked = { pose };
  fleet.name = "YU7";
  fleet.root.position.set(8, 0, -1);
  update("car", day);
  assert.deepEqual(uCasterCount.value.toArray(), [0, 0, 1, 0]);
  assert.equal(uCars.value[0], 8);
  update("walk", { ...day, indoors: true });
  assert.equal(uCasterCount.value.z, 0);
  avatar.dispose();
});

Deno.test("actor lights preserve the existing fabric shader, clear after leaving the light and reset indoors", () => {
  const lamps = new ActorLamps(), map = new DataTexture();
  const actor = new Group();
  const material = new MeshLambertMaterial();
  const mesh = new Mesh(undefined, material);
  actor.add(mesh);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uThread = { value: 1 };
    shader.fragmentShader = "/* tailoring */" + shader.fragmentShader;
  };
  const update = () => {
    lamps.begin();
    lamps.track(actor);
    lamps.set(map, .84);
  };
  update();
  assert.equal(material.version, 0);
  actor.position.set(273.8, .12, 546.45);
  update();
  const shader = { uniforms: {}, fragmentShader: "#include <opaque_fragment>" };
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.uThread.value, 1);
  assert.equal(shader.uniforms.uActorGain.value, .84);
  assert.equal(shader.uniforms.uLamps.value, map);
  assert.equal(shader.uniforms.uActorSources.value[0].w, 6);
  assert.ok(shader.fragmentShader.includes("/* tailoring */"));
  assert.ok(shader.fragmentShader.includes("actorLamplight("));
  actor.position.set(272.8, .12, 574.44);
  update();
  assert.equal(shader.uniforms.uActorSources.value[0].w, 10);
  assert.equal(material.version, 1);
  actor.position.set(0, 0, 0);
  update();
  assert.ok(shader.uniforms.uActorSources.value.every((v) => v.w < 0));
  lamps.set(null, 0);
  assert.equal(shader.uniforms.uActorGain.value, 0);
  assert.equal(shader.uniforms.uLamps.value, null);
  mesh.geometry.dispose();
  material.dispose();
  map.dispose();
});

Deno.test("swapping vehicle detail binds the current lights without retaining another view's shader", () => {
  const lamps = new ActorLamps(), map = new DataTexture();
  const root = new Group();
  root.position.set(273.8, .12, 546.45);
  for (const id of [6, 8]) {
    const mesh = new Mesh(undefined, new MeshStandardMaterial());
    root.add(mesh);
    lamps.begin();
    lamps.track(root);
    lamps.set(map, 1);
    const shader = {
      uniforms: {},
      fragmentShader: "#include <opaque_fragment>",
    };
    mesh.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.uActorSources.value[0].w, id);
    root.position.z += 14;
    root.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
  lamps.set(null, 0);
  map.dispose();
});
