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
    if (i % 3 === 0) assert.ok(facade > 17.99, "unobstructed north arcade");
    else assert.ok(facade > 5 && facade < 13, i.toString());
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

Deno.test("Qiyi stairs support both directions, retaining walls and railings block shortcuts", async () => {
  const b = await createPhysics(spawns.default);
  const c = Math.cos(.075), s = Math.sin(.075);
  function start(u, v) {
    const x = 354 + c * u - s * v, z = 498 + s * u + c * v;
    b.teleport({ x, z, y: b.standing(x, z), yaw: 0 });
  }
  function move(u, v, frames) {
    for (let i = 0; i < frames; i++) {
      b.advance(1 / 60, [c * u - s * v, 0, s * u + c * v], 0, "walk");
    }
  }
  for (const sign of [-1, 1]) {
    start(8 * sign, -7.905);
    for (let i = 0; i < 10; i++) {
      const u = (2.82 + (i + .5) * .355) * sign;
      const x = 354 + c * u + s * 7.905, z = 498 + s * u - c * 7.905;
      assert.ok(Math.abs(b.standing(x, z) - (1.76 - .1485 * i)) < .005);
    }
    move(-3 * sign, 0, 145);
    assert.ok(b.grounded && Math.abs(b.pose.y - 1.76) < .02);
    const z = b.pose.z;
    move(0, -3, 40);
    assert.ok(z - b.pose.z < .46);
    start(1.5 * sign, -7.905);
    move(3 * sign, 0, 155);
    assert.ok(b.grounded && Math.abs(b.pose.y - .29) < .02);
  }
  start(0, -12);
  const z = b.pose.z;
  move(0, 3, 120);
  assert.ok(b.pose.z - z < 3.2 && b.pose.y < .31);
  for (const v of [-19.1, 17.5]) {
    start(39, v);
    move(-3, 0, 90);
    assert.ok(b.grounded && Math.abs(b.pose.y - .95) < .02);
    move(3, 0, 110);
    assert.ok(b.grounded && b.pose.y < .11);
  }
  b.dispose();
});

Deno.test("holding forward from the gate clears the stone and crosses the footbridge", async () => {
  const body = await createPhysics(spawns.default);
  for (const start of [spawns.default, spawns.nanming]) {
    body.teleport(start);
    const { yaw } = start;
    body.advance(
      13,
      [-3.6 * Math.sin(yaw), 0, -3.6 * Math.cos(yaw)],
      yaw,
      "walk",
    );
    assert.ok(body.pose.z < 526, JSON.stringify(body.pose));
  }
  body.dispose();
});

Deno.test("both flag bank shoulders and diagonal returns follow the visible paving", async () => {
  const b = await createPhysics(spawns.entrance);
  const c = Math.cos(.035), s = Math.sin(.035);
  for (const side of [-1, 1]) {
    for (const [v, fraction] of [[-6.84, 1], [-9.25, 1], [-13.25, .5]]) {
      const z = 76.45 + v;
      const y = (x) => .124 + .796 * Math.max(0, fraction - (x - 13) / 5.5);
      const p = (x) => ({
        x: 291 + side * x * c - z * s,
        z: 458 + side * x * s + z * c,
        y: y(x) + .02,
        yaw: 0,
      });
      b.teleport({ ...p(19), y: .18 });
      for (let i = 0; i < 118; i++) {
        b.advance(1 / 60, [-side * 3 * c, 0, -side * 3 * s], 0, "walk");
        const u = Math.abs((b.pose.x - 291) * c + (b.pose.z - 458) * s);
        assert.ok(
          Math.abs(b.pose.y - y(u) - .02) < .05,
          JSON.stringify({ side, v, u, y: b.pose.y }),
        );
      }
    }
  }
  b.dispose();
});

Deno.test("all three north arcades and middle landings lead through to the other side", async () => {
  const b = await createPhysics(spawns.entrance);
  const c = Math.cos(.075), s = Math.sin(.075);
  for (const [x, z] of [[226, 489], [354, 498], [452, 506]]) {
    const start = (u, v) => {
      const a = x + u * c - v * s, d = z + u * s + v * c;
      b.teleport({ x: a, z: d, y: b.standing(a, d), yaw: 0 });
    };
    const depth = () => -(b.pose.x - x) * s + (b.pose.z - z) * c;
    for (const u of [-14, 14]) {
      start(u, -21);
      b.advance(7.7, [3 * s, 0, -3 * c], 0, "walk");
      assert.ok(depth() < -43 && b.grounded, JSON.stringify(b.pose));
      b.advance(7.7, [-3 * s, 0, 3 * c], 0, "walk");
      assert.ok(depth() > -22 && b.grounded);
    }
    start(0, -7.905);
    if (x === 226) {
      const { x, z } = b.pose;
      const gap = b.cameraDistance([x, 3.22, z], [x + 4 * s, 4.5, z - 4 * c]);
      assert.ok(gap > 1.8 && gap < 2.6, "camera stops before plum canopy");
    }
    b.advance(6.7, [-3 * s, 0, 3 * c], 0, "walk");
    assert.ok(depth() > 10 && b.grounded, JSON.stringify(b.pose));
    b.advance(7.3, [3 * s, 0, -3 * c], 0, "walk");
    assert.ok(
      depth() < -7.3 && b.pose.y > 1.74 && b.grounded,
      JSON.stringify(b.pose),
    );
    start(0, -22);
    b.advance(3, [3 * s, 0, -3 * c], 0, "walk");
    assert.ok(depth() > -27.2, "columns remain solid");
  }
  b.dispose();
});

Deno.test("Rapier blocks all four sides of parked cars and follows a reparked car", async () => {
  const parking = new Parking(new Scene()),
    body = await createPhysics(spawns.nanming);
  const update = () => parking.update(0, body, false, false, "walk");
  update();
  for (const paint of [0, 1, 2]) {
    const vehicle = parking.parked("car", paint);
    const car = vehicle.pose;
    assert.equal(body.standing(car.x, car.z), undefined);
    assert.ok(parking.carAccess(body, car));
    for (
      const [x, z, min] of [[1, 0, 1.39], [-1, 0, 1.39], [0, 1, 2.81], [
        0,
        -1,
        2.81,
      ]]
    ) {
      const c = Math.cos(car.yaw), s = Math.sin(car.yaw);
      const dx = x * c + z * s, dz = z * c - x * s;
      const at = (r) => ({
        ...car,
        x: car.x + r * dx,
        z: car.z + r * dz,
        y: .12,
      });
      body.teleport(at(4));
      assert.ok(!body.passable(at(4), at(-4)));
      body.advance(1.5, [-dx * 5.4, 0, -dz * 5.4], 0, "walk");
      const gap = (body.pose.x - car.x) * dx + (body.pose.z - car.z) * dz;
      assert.ok(
        gap > min && gap < min + .12,
        JSON.stringify({ paint, x, z, gap }),
      );
    }
  }
  const v = parking.parked("car"), original = v.pose;
  body.teleport(original);
  update();
  assert.ok(distance(original, body.pose) > 1.5);
  parking.board(v);
  parking.update(0, body, false, false, "car");
  assert.ok(body.standing(original.x, original.z) !== undefined);
  body.teleport({ ...original, x: 224, yaw: Math.PI / 2 }, "car");
  const exit = parking.leave(body, false);
  assert.ok(exit);
  body.teleport(exit);
  update();
  assert.ok(body.standing(original.x, original.z) !== undefined);
  assert.equal(body.standing(v.pose.x, v.pose.z), undefined);
  assert.ok(body.standing(exit.x, exit.z) !== undefined);
  parking.dispose();
  body.dispose();
});

Deno.test("dormitory walks keep their centre clear with solid columns and roof", async () => {
  const body = await createPhysics(spawns.default);
  try {
    for (const [x, z] of [[175.57, 67.5], [241.55, 63.5]]) {
      assert.ok(body.cameraDistance([x, 1.6, z - 7], [x, 1.6, z + 7]) > 13.9);
      assert.ok(body.cameraDistance([x, 1.6, z], [x, 5, z]) < 1.6);
      for (const sign of [-1, 1]) {
        const hit = body.cameraDistance([x, 1.6, z], [x + 3 * sign, 1.6, z]);
        assert.ok(hit > 1.4 && hit < 1.8);
      }
    }
  } finally {
    body.dispose();
  }
});
