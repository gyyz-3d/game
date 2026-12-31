import assert from "node:assert/strict";
import { Group, Scene } from "three";
import { Avatar } from "../src/world/avatar.ts";
import { waypoints } from "../src/world/destinations.ts";
import { distance, Motion } from "../src/world/motion.ts";
import { Parking } from "../src/world/parking.ts";
import { Pedestrians } from "../src/world/pedestrians.ts";
import { createPhysics, spawns } from "../src/world/physics.ts";
import { RoomPeople } from "../src/world/room-people.ts";
import catalog from "../../src/world/landmarks.json" with { type: "json" };

function ui() {
  const chat = { setAttribute() {} };
  globalThis.document = {
    documentElement: { lang: "zh" },
    getElementById: () => chat,
  };
  return chat;
}

function controls(forward) {
  return {
    held: (key) => Number(key === "ShiftLeft"),
    steer: [0, forward],
    orbit: 0,
    pitch: 0,
    takeJump: () => false,
  };
}

Deno.test("gate classmates stay visible and answer at contact, even on an overlapping save", async () => {
  const status = ui();
  const body = await createPhysics(spawns.entrance);
  const points = waypoints(body, catalog.landmarks);
  const people = new Pedestrians(body, points, "zh");
  const env = { hour: 11, quality: 0, elapsed: 1 };
  try {
    people.update(0, body.pose, true, env);
    const peer = people.peer;
    const p = peer.pose;
    const start = { ...p, z: p.z + 2.2, yaw: 0 };
    const input = controls(1);
    for (const fps of [15, 60, 120]) {
      for (const first of [false, true]) {
        const motion = new Motion();
        motion.first = first;
        body.teleport(start);
        for (let i = 0; i < fps * 2; i++) {
          motion.advance(body, input, 1 / fps, undefined, people.contacts);
          people.update(1 / fps, body.pose, true, env);
          assert.ok(distance(body.pose, p) > .73);
        }
        assert.ok(distance(body.pose, p) < .75);
        assert.equal(people.peer, peer);
        assert.ok(peer.avatar.root.visible);
        body.teleport(start);
        motion.reset();
        const goal = { ...start, z: p.z - 2 };
        for (let i = 0; i < fps * 3; i++) {
          motion.advance(body, input, 1 / fps, goal, people.contacts);
          assert.ok(distance(body.pose, p) > .73);
          if (distance(body.pose, goal) < .17) break;
        }
        assert.ok(distance(body.pose, goal) < .17);
      }
    }
    body.teleport({ ...p, yaw: 0 });
    people.update(0, body.pose, true, env);
    assert.ok(peer.avatar.root.visible && people.nearby);
    people.greet();
    assert.match(status.textContent, /同学/);
    const idle = controls(0), motion = new Motion();
    for (let i = 0; i < 90; i++) {
      motion.advance(body, idle, 1 / 60, undefined, people.contacts);
      people.update(1 / 60, body.pose, true, env);
      assert.ok(peer.avatar.root.visible && people.nearby);
    }
    assert.ok(distance(body.pose, p) > .72);
    people.update(0, body.pose, false, env);
    assert.equal(people.contacts.length, 0);
  } finally {
    people.dispose();
    body.dispose();
    delete globalThis.document;
  }
});

Deno.test("a sprint cannot wedge through the 1.22 m pair, but lateral escape and other floors stay clear", () => {
  for (const first of [true, false]) {
    const motion = new Motion();
    motion.first = first;
    const pose = { x: 0, y: 0, z: 2, yaw: 0 };
    const body = {
      grounded: true,
      pose,
      advance(dt, [x, , z]) {
        pose.x += dt * x;
        pose.z += dt * z;
      },
    };
    const contacts = [-.61, .61].map((x) => ({ ...pose, x, z: 0 }));
    const input = controls(1);
    const tick = () => motion.advance(body, input, .05, undefined, contacts);
    for (let i = 0; i < 40; i++) {
      tick();
      assert.ok(contacts.every((p) => distance(p, pose) > .73));
    }
    assert.ok(pose.z > 0 && pose.z < 1);
    input.steer = [1, -.5];
    for (let i = 0; i < 20; i++) tick();
    assert.ok(pose.x > 1);
    for (const p of contacts) p.y = 3.73;
    Object.assign(pose, { x: 0, z: 2 });
    input.steer = [0, 1];
    for (let i = 0; i < 24; i++) tick();
    assert.ok(pose.z < -1);
  }
});

Deno.test("classroom seats, stationary students and corridor walkers survive close greetings", () => {
  const status = ui();
  const room = new RoomPeople("class", new Group(), {
    cameraDistance: () => 100,
  });
  try {
    for (
      const student of [
        room.students.find((s) => !!s.seat),
        room.students.find((s) => !s.seat && !s.path),
        room.students.find((s) => !!s.path),
      ]
    ) {
      const p = { ...student.pose, y: student.floor };
      room.update(0, p);
      assert.ok(room.contacts.includes(student.pose));
      assert.equal(room.peer, student);
      const count = room.count;
      room.greet();
      room.update(.1, p);
      assert.match(status.textContent, /同学/);
      assert.equal(room.count, count);
      assert.ok(
        room.rigs.get(student.path ? student : student.look).root.visible,
      );
      room.update(2, p);
    }
    const walker = room.students.find((s) => !!s.path);
    const blocker = { ...walker.pose, z: walker.pose.z + 2 };
    for (let i = 0; i < 120; i++) room.update(.05, blocker);
    assert.ok(Math.abs(distance(walker.pose, blocker) - .82) < .01);
    const start = walker.pose.z;
    blocker.x += 2;
    room.update(.05, blocker);
    assert.ok(walker.pose.z - start < .02);
    for (let i = 0; i < 60; i++) room.update(.05, blocker);
    assert.ok(walker.pose.z - start > 2);
    room.update(0, blocker, undefined, undefined, 23);
    assert.equal(room.contacts.length, 0);
  } finally {
    room.dispose();
    delete globalThis.document;
  }
});

Deno.test("forward and reverse approaches stop short of both bumpers and can leave freely", () => {
  for (const mode of ["bike", "car"]) {
    for (const sign of [1, -1]) {
      const pose = { x: 0, y: 0, z: 0, yaw: 1.1 };
      const motion = new Motion();
      motion.mode = mode;
      const body = {
        pose,
        grounded: true,
        advance(dt, [x, , z]) {
          pose.x += x * dt;
          pose.z += z * dt;
        },
      };
      const p = {
        ...pose,
        x: -sign * 4 * Math.sin(pose.yaw),
        z: -sign * 4 * Math.cos(pose.yaw),
      };
      const input = controls(sign);
      const tick = () => motion.advance(body, input, .05, undefined, [p]);
      const length = mode === "car" ? 2.9 : 1.38;
      for (let i = 0; i < 100; i++) {
        tick();
        assert.ok(distance(pose, p) >= length);
      }
      assert.ok(distance(pose, p) <= length + .01);
      input.steer[1] *= -1;
      for (let i = 0; i < 25; i++) tick();
      assert.ok(distance(pose, p) >= length + 1);
    }
  }
});

Deno.test("walkers brake for the side of an occupied car before restarting", async () => {
  ui();
  const body = await createPhysics(spawns.entrance);
  const points = waypoints(body, catalog.landmarks);
  const people = new Pedestrians(body, points, "zh");
  const env = { hour: 9.9, quality: 0, elapsed: 1 };
  try {
    people.update(0, points["qiyi-study"], true, env);
    const walker = people.pool[0];
    const p = { ...walker.pose, x: walker.pose.x + 3, yaw: 0 };
    for (let i = 0; i < 120; i++) {
      people.update(.05, p, true, env, undefined, undefined, "car");
    }
    assert.ok(Math.abs(p.x - walker.pose.x - 1.46) < .01);
    p.z += 4.5;
    for (let i = 0; i < 60; i++) {
      people.update(.05, p, true, env, undefined, undefined, "car");
    }
    assert.ok(walker.pose.x > p.x);
  } finally {
    people.dispose();
    body.dispose();
    delete globalThis.document;
  }
});

Deno.test("turns look through the yaw seam, bank into the bend and settle at rest", () => {
  const a = new Avatar();
  try {
    const { head, torso, pelvis } = a.shadowRig;
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 40; i++) {
        const yaw = sign * (2 + i * .08);
        a.root.rotation.y = Math.atan2(Math.sin(yaw), Math.cos(yaw));
        a.root.position.x -= Math.sin(yaw) * .06;
        a.root.position.z -= Math.cos(yaw) * .06;
        a.update(1 / 60, 3.6, "walk", true);
      }
      assert.ok(
        (head.rotation.y + .78 * (pelvis.rotation.y + torso.rotation.y)) *
            sign > .15,
      );
      assert.ok(torso.rotation.z * sign > .03);
      for (let i = 0; i < 45; i++) a.update(1 / 60, 0, "walk", true);
      assert.ok(Math.abs(head.rotation.y) < .001);
      assert.ok(Math.abs(torso.rotation.z) < .001);
    }
  } finally {
    a.dispose();
  }
});

Deno.test("Bi Garden and science walkers stay on the level shoulder clear of the east-west drive", async () => {
  ui();
  const body = await createPhysics(spawns.entrance);
  const points = waypoints(body, catalog.landmarks);
  const people = new Pedestrians(body, points, "zh");
  try {
    // Check the nearest approach to each bend of the public driving loop.
    const bends = [[185, 439], [292, 440], [395, 442], [500, 444]];
    for (const id of ["bi-garden", "science"]) {
      const lane = people.lanes.find((l) => l.length && l.stop === id);
      assert.ok(people.open(lane));
      const { from, to } = lane;
      for (let i = 0; i <= 40; i++) {
        const x = from.x + (to.x - from.x) * i / 40;
        const z = from.z + (to.z - from.z) * i / 40;
        assert.ok(Math.abs(body.standing(x, z) - from.y) < .02);
        const j = bends.findIndex(([u]) => u >= x);
        const [a, b] = bends[j - 1], [c, d] = bends[j];
        const road = b + (x - a) * (d - b) / (c - a);
        assert.ok(Math.abs(z - road) > 3.5);
      }
    }
  } finally {
    people.dispose();
    body.dispose();
    delete globalThis.document;
  }
});

Deno.test("Qiyi dismount uses the free door and the same pair waits for the parked car", async () => {
  ui();
  const body = await createPhysics(spawns.entrance);
  const points = waypoints(body, catalog.landmarks);
  const people = new Pedestrians(body, points, "zh");
  const parking = new Parking(new Scene(), undefined, people.contacts);
  const env = { hour: 9.9, quality: 0, elapsed: 1 };
  try {
    const car = { x: 356.891127, y: .12, z: 510.357541, yaw: 0 };
    const v = parking.parked("car", 1);
    parking.board(v);
    body.teleport(car, "car");
    const tick = (mode) => {
      parking.update(.05, body, false, false, mode);
      people.update(
        .05,
        body.pose,
        true,
        env,
        undefined,
        undefined,
        mode,
        parking.shadowCars,
      );
    };
    for (let i = 0; i < 140; i++) tick("car");
    const pair = people.pool.map((s) => ({
      student: s,
      lane: s.lane,
      pose: { ...s.pose },
    }));
    assert.equal(pair.length, 2);
    for (const { pose } of pair) {
      assert.ok(Math.abs(car.x - pose.x - 1.46) < .01);
    }
    // If someone waits on the passenger side too, do not strand the
    // player or change vehicle ownership when neither door can open.
    people.contacts.push({ ...car, x: car.x + 1.59, z: car.z + .32 });
    assert.equal(parking.leave(body, false), undefined);
    assert.equal(parking.current, v);
    people.contacts.pop();
    const exit = parking.leave(body, false);
    assert.ok(exit.x > car.x);
    body.teleport(exit);
    for (let i = 0; i < 120; i++) {
      tick("walk");
      for (const { student, lane, pose } of pair) {
        assert.equal(student.lane, lane);
        assert.ok(student.avatar.root.visible);
        assert.ok(distance(student.pose, pose) < .01);
        assert.ok(distance(student.pose, body.pose) > .74);
        assert.notEqual(
          body.standing(student.pose.x, student.pose.z),
          undefined,
        );
      }
    }
    parking.board(v);
    body.teleport({ ...car, z: car.z + 6 }, "car");
    for (let i = 0; i < 35; i++) tick("car");
    for (const { student, pose } of pair) {
      assert.ok(student.pose.x > pose.x + 1);
    }
  } finally {
    parking.dispose();
    people.dispose();
    body.dispose();
    delete globalThis.document;
  }
});

Deno.test("a click through the centre of the approaching Qiyi pair walks around their outside", async () => {
  ui();
  const body = await createPhysics(spawns.entrance);
  const points = waypoints(body, catalog.landmarks);
  const env = { hour: 9.9, quality: 0, elapsed: 1 };
  try {
    for (const first of [true, false]) {
      for (const fps of [15, 30, 60, 120]) {
        const people = new Pedestrians(body, points, "zh");
        try {
          const start = {
            x: 356.891127,
            y: .12,
            z: 509.747541,
            yaw: Math.PI / 2,
          };
          const goal = { ...start, x: start.x - 5 };
          body.teleport(start);
          assert.ok(body.passable(start, goal));
          const motion = new Motion();
          motion.first = first;
          const input = controls(0);
          people.update(0, body.pose, true, env);
          let stuck = 0, swing = 0;
          for (let i = 0; i < fps * 5 && distance(body.pose, goal) > .17; i++) {
            const moved = motion.advance(
              body,
              input,
              1 / fps,
              goal,
              people.contacts,
            );
            people.update(1 / fps, body.pose, true, env);
            stuck = moved < .001 ? stuck + 1 / fps : 0;
            swing = Math.max(swing, Math.abs(body.pose.z - start.z));
            assert.ok(
              stuck <= 1,
              JSON.stringify({ first, fps, i, pose: body.pose }),
            );
            assert.ok(
              people.contacts.every((other) =>
                distance(other, body.pose) > .73
              ),
            );
          }
          assert.ok(distance(body.pose, goal) <= .17);
          assert.ok(swing > 1.34);
        } finally {
          people.dispose();
        }
      }
    }
  } finally {
    body.dispose();
    delete globalThis.document;
  }
});

Deno.test("Qiyi bike dismount avoids the pair waiting on its left", async () => {
  ui();
  const body = await createPhysics(spawns.entrance);
  const points = waypoints(body, catalog.landmarks);
  const people = new Pedestrians(body, points, "zh");
  const parking = new Parking(new Scene(), undefined, people.contacts);
  const env = { hour: 9.9, quality: 0, elapsed: 1 };
  try {
    const bike = { x: 356.891127, y: .12, z: 510.357541, yaw: 0 };
    parking.board(parking.parked("bike"));
    body.teleport(bike, "bike");
    const tick = (mode) => {
      parking.update(.05, body, false, false, mode);
      people.update(
        .05,
        body.pose,
        true,
        env,
        undefined,
        undefined,
        mode,
        parking.shadowCars,
      );
    };
    for (let i = 0; i < 140; i++) tick("bike");
    const pair = [...people.contacts];
    assert.equal(pair.length, 2);
    assert.ok(
      pair.some((p) => distance(p, { ...bike, x: bike.x - .71 }) < .04),
    );
    const exit = parking.leave(body, false);
    assert.ok(exit.x > bike.x);
    body.teleport(exit);
    for (let i = 0; i < 60; i++) {
      tick("walk");
      for (const p of pair) {
        assert.ok(people.contacts.includes(p));
        assert.ok(distance(body.pose, p) > .74);
      }
    }
  } finally {
    parking.dispose();
    people.dispose();
    body.dispose();
    delete globalThis.document;
  }
});

Deno.test("bike and aircraft keep the rider aboard until one landing is clear", () => {
  const body = {
    pose: { x: 0, y: 0, z: 0, yaw: 0 },
    standing: () => 0,
    passable: () => true,
  };
  const contacts = [];
  const parking = new Parking(new Scene(), undefined, contacts);
  try {
    contacts.push({ ...body.pose });
    assert.equal(parking.leave(body, false), undefined);
    contacts.length = 0;
    assert.deepEqual(parking.leave(body, false), body.pose);
    for (const mode of ["bike", "fly"]) {
      const vehicle = parking.parked(mode);
      parking.board(vehicle);
      const side = vehicle.craft ? 3.3 : .71;
      const end = vehicle.craft ? 3.3 : 1.42;
      contacts.length = 0;
      for (const [x, z] of [[-side, 0], [side, 0], [0, -end], [0, end]]) {
        contacts.push({ ...body.pose, x, z });
      }
      assert.equal(parking.leave(body, false), undefined);
      assert.equal(parking.current, vehicle);
      contacts.at(-1).y = 3.73;
      const exit = parking.leave(body, false);
      assert.ok(Math.abs(exit.z - end) < .001);
      assert.equal(parking.current, undefined);
    }
  } finally {
    parking.dispose();
  }
});
