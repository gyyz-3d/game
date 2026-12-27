import assert from "node:assert/strict";
import RAPIER from "@dimforge/rapier3d-compat";
import { Camera, FogExp2, Group, Mesh, PlaneGeometry, Scene } from "three";
import { DistrictWater } from "../src/world/district-water.ts";
import { CampusPhysics } from "../src/world/physics.ts";

Deno.test("district lakes support manual and automatic entry from a dry boardwalk", async () => {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const scene = new Scene(), root = new Group(), camera = new Camera();
  const fog = new FogExp2(0xaaaaaa, .002);
  scene.fog = fog;
  scene.add(root);
  const water = new DistrictWater(world, root);
  const level = -7.41;
  const geometry = new PlaneGeometry(40, 14).rotateX(-Math.PI / 2).translate(
    0,
    level,
    0,
  );
  geometry.computeBoundingBox();
  const surface = new Mesh(geometry), original = surface.material;
  root.add(surface);
  const sheet = world.createCollider(RAPIER.ColliderDesc.trimesh(
    geometry.attributes.position.array,
    new Uint32Array(geometry.index.array),
  ));
  water.add(sheet, surface);
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(20, .5, 7).setTranslation(0, level - 5.5, 0),
  );
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(1.3, .1, 7).setTranslation(0, level + .8, 0),
  );
  const start = { x: 0, y: level + .92, z: 0, yaw: -Math.PI / 2 };
  const body = new CampusPhysics(world, start, true, water);
  body.advance(1, [0, 0, 2], start.yaw, "walk");
  assert.ok(body.grounded && !body.swimming);
  const pier = { ...body.pose };
  assert.ok(body.enterWater());
  assert.equal(body.standing(body.pose.x, body.pose.z), undefined);
  body.advance(5, [2, -1, 0], start.yaw, "walk");
  assert.ok(Math.abs(body.pose.y - (level - 5 + .18)) < .001);
  camera.position.y = body.pose.y + 1.61;
  water.update(camera, body.swimLevel, 12, 13);
  assert.notEqual(scene.fog, fog);
  assert.notEqual(surface.material, original);
  body.advance(4, [0, 1, 0], start.yaw, "walk");
  assert.equal(body.depth, 0);
  camera.position.y = body.pose.y + 1.61;
  water.update(camera, body.swimLevel, 16, 13);
  assert.equal(surface.material, original);
  assert.equal(scene.fog, fog);
  assert.ok(body.exitWater());
  assert.deepEqual(body.pose, pier);
  body.advance(2, [2, 0, 0], start.yaw, "walk");
  assert.ok(body.swimming);
  assert.ok(body.exitWater() && body.grounded && Math.abs(body.pose.x) < 1.3);
  water.remove(sheet);
  assert.ok(!body.canSwim());
  water.dispose();
  body.dispose();
});
