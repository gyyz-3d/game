import assert from "node:assert/strict";
import { Group, Mesh, Scene, Vector3 } from "three";
import { Activities } from "../src/world/activities.ts";
import { seatNear } from "../src/world/rest.ts";
import { Parking } from "../src/world/parking.ts";
import {
  closestStop,
  waypoints,
  wingPoints,
} from "../src/world/destinations.ts";
import { distance, Motion } from "../src/world/motion.ts";
import {
  createInteriorPhysics,
  createPhysics,
  spawns,
} from "../src/world/physics.ts";
import { pathTo } from "../src/world/walk-path.ts";
import catalog from "../../src/world/landmarks.json" with { type: "json" };

Deno.test("all tour stops resolve to distinct outdoor positions on level ground or the hill trail", async () => {
  const physics = await createPhysics(spawns.default);
  const points = waypoints(physics, catalog.landmarks);
  assert.equal(Object.keys(points).length, catalog.landmarks.length);
  for (
    const [id, point] of Object.entries({ default: spawns.default, ...points })
  ) {
    physics.teleport(point);
    assert.ok(physics.grounded, id);
    physics.advance(1 / 30, [0, 0, 0], point.yaw, "walk");
    assert.ok(Math.abs(physics.pose.y - point.y) < .06, id);
    if (id !== "default") assert.equal(closestStop(physics.pose, points), id);
  }
  for (const id of ["nanming", "entrance", "lake", "library"]) {
    assert.deepEqual(points[id], spawns[id]);
  }
  const middle = { ...points.library, x: 185, z: 271.5 };
  assert.equal(closestStop(middle, points), undefined);
  assert.equal(closestStop({ ...middle, x: 0 }, points), undefined);
  for (
    const [x, z] of [
      [24, 100],
      [316, 69],
      [216, 267],
      [276, 431],
      [291, 458],
      [292.25, 425.55],
      [253, 553.62],
      [323, 551.38],
      [303.8, 55.8],
      [
        287.93,
        426.97,
      ],
    ]
  ) {
    assert.equal(physics.standing(x, z), undefined);
  }
  physics.dispose();
});

function walkRoute(physics, stops) {
  const motion = new Motion();
  const input = {
    held: () => 0,
    steer: [0, 0],
    takeJump: () => false,
    pitch: 0,
  };
  for (const [id, target] of Object.entries(stops)) {
    const path = pathTo(physics, physics.pose, target);
    assert.deepEqual(path.at(-1), target, id);
    if (id === "pavilion") assert.ok(path[0].x > physics.pose.x);
    for (const goal of path) {
      assert.ok(distance(physics.pose, goal) > .16);
      let frames = Math.ceil(distance(physics.pose, goal) * 14) + 15;
      while (distance(physics.pose, goal) > .17 && frames-- > 0) {
        motion.advance(physics, input, 1 / 30, goal);
      }
      assert.ok(distance(physics.pose, goal) <= .17, id);
      assert.ok(Math.abs(physics.pose.y - goal.y) < .2, id);
    }
  }
}

Deno.test("the walking controller passes the model table, turns right outside the moon gate and crosses the boardwalk", async () => {
  const physics = await createPhysics(spawns.nanming);
  const {
    entrance,
    admin,
    pavilion,
    academy,
    yongxin,
    "yiqun-model": model,
    "bi-garden": gate,
  } = waypoints(physics, catalog.landmarks);
  assert.ok(!physics.passable(model, gate));
  walkRoute(physics, {
    entrance,
    admin,
    model,
    gate,
    pavilion,
    academy,
    yongxin,
  });
  physics.dispose();
});

Deno.test("the east gallery stair reaches both wings while the undercroft remains open", async () => {
  const physics = await createPhysics(spawns.entrance);
  const start = waypoints(physics, catalog.landmarks)["east-extension"];
  physics.teleport(start);
  const north = { x: 648, z: 461, y: 4.455, yaw: 0 };
  const south = { ...north, z: 483 };
  walkRoute(physics, { north, south, start });
  const under = { ...north, y: physics.standing(north.x, north.z) };
  assert.ok(under.y < .15);
  assert.ok(physics.passable(under, { ...under, x: 644 }));
  assert.ok(!physics.passable(under, { ...under, z: 456 }));
  physics.dispose();
});

Deno.test("the gate blocks crossing and the camera, flight and walking share one body", async () => {
  const physics = await createPhysics({ x: 276, y: .08, z: 437, yaw: 0 });
  assert.ok(physics.cameraDistance([276, 2, 437], [276, 2, 427]) < 6);
  assert.equal(
    pathTo(physics, physics.pose, { x: 276, y: .08, z: 431, yaw: 0 }).length,
    0,
  );
  for (let i = 0; i < 120; i++) {
    physics.advance(1 / 30, [0, 0, -3.6], 0, "walk");
  }
  assert.ok(physics.pose.z > 431.5 && physics.pose.z < 432);
  physics.teleport(spawns.entrance);
  physics.advance(1 / 120, [0, 0, 0], 0, "walk", true);
  physics.advance(.3, [0, 0, 0], 0, "walk");
  assert.ok(physics.pose.y > .9);
  physics.advance(1, [0, 0, 0], 0, "walk");
  assert.ok(physics.grounded);
  physics.advance(.5, [0, 4, 0], 0, "fly");
  assert.ok(physics.pose.y > 2 && !physics.grounded);
  physics.advance(1, [0, 0, 0], 0, "walk");
  assert.ok(physics.grounded);
  assert.equal(physics.standing(276, 433, "car"), undefined);
  physics.dispose();
});

Deno.test("two-sided indoor floor and wall use the same controller and block click-through", async () => {
  const start = { x: 0, y: 0, z: 2, yaw: 0 };
  // Production receives a collision primitive from the exported GLB.
  const xyz = new Float32Array([
    -2,
    0,
    -4,
    2,
    0,
    -4,
    2,
    0,
    4,
    -2,
    0,
    4,
    -2,
    0,
    0,
    2,
    0,
    0,
    2,
    4,
    0,
    -2,
    4,
    0,
  ]);
  const physics = await createInteriorPhysics(
    start,
    xyz,
    new Uint32Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]).reverse(),
  );
  assert.ok(physics.passable(start, { ...start, x: 1 }));
  assert.ok(!physics.passable(start, { ...start, z: -1 }));
  for (let i = 0; i < 60; i++) physics.advance(1 / 30, [0, 0, -3], 0, "walk");
  assert.ok(physics.grounded && physics.pose.z > .3 && physics.pose.z < .4);
  physics.dispose();
});

Deno.test("swimming respects the lake outline and returns to the original dry spot", async () => {
  const body = await createPhysics(spawns.default);
  assert.equal(body.enterWater(), false);
  body.advance(.3, [0, 4, 0], 0, "fly");
  body.teleport(spawns.lake);
  assert.ok(body.enterWater());
  body.advance(3, [0, -1, 0], 0, "walk");
  assert.ok(body.depth > 1);
  body.advance(6, [-1.8, 1, 0], 0, "walk");
  assert.equal(body.depth, 0);
  assert.equal(body.standing(body.pose.x, body.pose.z), undefined);
  assert.ok(body.exitWater());
  assert.deepEqual(body.pose, spawns.lake);
  body.enterWater();
  body.teleport(spawns.library);
  assert.ok(!body.swimming && body.grounded);
  assert.equal(seatNear(body.pose), undefined);
  assert.ok(seatNear({ x: 177.5, z: 120, y: 0, yaw: 0 }));
  body.dispose();
});

Deno.test("gym shot animates the exported ball about its centre and resets after interruption", () => {
  const room = new Group(), ball = new Mesh();
  ball.name = "interactive208";
  room.add(ball);
  const activity = new Activities("gym", room);
  const pose = { x: -1.24, y: 0, z: -5.64, yaw: 0 };
  assert.ok(activity.interact(pose));
  assert.ok(!activity.interact(pose));
  activity.update(1.05);
  const centre = new Vector3(0, .131, -7.147);
  const apex = ball.localToWorld(centre.clone());
  assert.ok(apex.y > 4 && apex.z < -10);
  activity.dispose();
  assert.ok(!activity.active);
  assert.deepEqual(ball.localToWorld(centre.clone()), centre);
});

Deno.test("nine teaching viewpoints face a gallery and connect back to the school grounds", async () => {
  const body = await createPhysics(spawns.entrance);
  const wings = wingPoints(body);
  assert.equal(wings.length, 9);
  for (const [i, a] of wings.entries()) {
    const { x, y, z, yaw } = a;
    body.teleport(a);
    assert.ok(body.grounded);
    assert.equal(Math.cos(yaw) > 0, i % 3 !== 2);
    const facade = body.cameraDistance([x, y + 1.61, z], [
      x - 18 * Math.sin(yaw),
      y + 1.61,
      z - 18 * Math.cos(yaw),
    ]);
    assert.ok(facade > 5 && facade < 13, i.toString());
    assert.ok(pathTo(body, a, spawns.entrance).length);
    assert.ok(pathTo(body, spawns.entrance, a).length);
  }
  body.dispose();
});

Deno.test("boarding hides the parked model, dismount picks a reachable side and traffic stops nearby", async () => {
  const scene = new Scene(), parking = new Parking(scene);
  const body = await createPhysics(spawns.nanming);
  parking.update(0, body, false, false, "walk");
  assert.equal(scene.getObjectByName("parking-bike").count, 24);
  const car = parking.parked("car", 1);
  body.teleport(car.pose);
  parking.update(.01, body, false, false, "walk");
  assert.equal(parking.near(), car);
  parking.board(car);
  parking.update(.01, body, false, false, "car");
  assert.equal(scene.getObjectByName("parking-1"), undefined);
  body.advance(.45, [0, 0, 3], car.pose.yaw, "car");
  const exit = parking.leave(body, false);
  assert.ok(
    exit && distance(exit, body.pose) > 1.5 && body.passable(car.pose, exit),
  );
  assert.ok(Math.abs(car.pose.z - body.pose.z) < .01);
  body.teleport({ x: -65, y: 5.3, z: 309.43, yaw: 0 });
  for (let i = 0; i < 145 && !parking.near(); i++) {
    parking.update(.05, body, true, false, "walk");
  }
  const hailed = parking.near();
  assert.ok(hailed?.traffic);
  const position = { ...hailed.pose };
  parking.update(1, body, true, false, "walk");
  assert.deepEqual(hailed.pose, position);
  parking.dispose();
  assert.equal(scene.children.length, 0);
  body.dispose();
});
