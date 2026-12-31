import assert from "node:assert/strict";
import { Scene } from "three";
import { Motion } from "../src/world/motion.ts";
import { clearDoor, Parking } from "../src/world/parking.ts";
import {
  courtAngle,
  parkingCourts,
  stopHeight,
  stopSetback,
  wheelStops,
} from "../src/world/parking-layout.ts";
import { createPhysics } from "../src/world/physics.ts";

const c = Math.cos(courtAngle), s = Math.sin(courtAngle);
const step = 1 / 60;
function point({ x, z, car }, u, v) {
  return { ...car, x: x + c * u - s * v, z: z + s * u + c * v };
}

function along(court, pose) {
  return (pose.z - court.z) * c - (pose.x - court.x) * s;
}

function bays(court) {
  const stops = [];
  wheelStops(court.lateral, court.along, (u, v) => stops.push({ u, v }));
  stops.sort((a, b) => a.u - b.u);
  const centres = [];
  for (let i = 0; i < stops.length; i += 2) {
    const a = stops[i], b = stops[i + 1];
    assert.ok(Math.abs(b.u - a.u - 1.7) < .0001);
    assert.equal(a.v, court.along - stopSetback);
    assert.equal(b.v, a.v);
    centres.push((a.u + b.u) / 2);
  }
  return centres;
}

function drive(body, speed, ticks, mode = "car") {
  const velocity = [-s * speed, 0, c * speed];
  let peak = 0;
  for (let i = 0; i < ticks; i++) {
    body.advance(step, velocity, body.pose.yaw, mode);
    peak = Math.max(peak, body.pose.y);
  }
  return peak;
}

Deno.test("all courtyard bays stop the tyres, leave the overhang clear and allow forward departure", async () => {
  const body = await createPhysics(parkingCourts[0].car);
  for (const court of parkingCourts) {
    const stop = court.along - stopSetback;
    for (const u of bays(court)) {
      body.teleport(point(court, u, court.along + 1.5), "car");
      drive(body, -9.3, 24);
      const at = along(court, body.pose);
      // Compare the rear hub with the upper edge of the bevel. A box
      // around the body would stop the bumper more than half a metre early.
      const radius = .377;
      const gap = Math.hypot(
        at - 1.5 - stop - .046,
        court.car.y + radius - .10 - stopHeight,
      ) - radius;
      assert.ok(gap >= -.0005 && gap < .005, JSON.stringify({ court, u, gap }));
      drive(body, -9.3, 30);
      assert.ok(Math.abs(along(court, body.pose) - at) < .001);
      assert.ok(!body.floorContactOnly);
      drive(body, 3, 28);
      assert.ok(along(court, body.pose) - at > 1.1);
    }
  }
  body.dispose();
});

Deno.test("a single offset wheel stops the car from either side of a bay", async () => {
  const body = await createPhysics(parkingCourts[0].car);
  for (const court of parkingCourts) {
    const nearCentre = bays(court).find((u) => u > 0);
    for (const side of [-1, 1]) {
      // One tyre lines up with the inboard stop while the other misses.
      const u = side * (nearCentre - 1.7);
      for (const direction of [1, -1]) {
        const stop = court.along - stopSetback;
        body.teleport(point(court, u, stop + 3 * direction), "car");
        drive(body, -8 * direction, 28);
        const contact = (along(court, body.pose) - stop) * direction;
        assert.ok(contact > 1.80 && contact < 1.89, String(contact));
        drive(body, 3 * direction, 24);
        assert.ok((along(court, body.pose) - stop) * direction > contact + .9);
      }
    }
  }
  body.dispose();
});

Deno.test("holding reverse with either steering direction cannot pivot past a contacted tyre", async () => {
  const body = await createPhysics(parkingCourts[0].car);
  for (const court of parkingCourts) {
    for (const steer of [-1, 1]) {
      const motion = new Motion();
      motion.mode = "car";
      const input = {
        pitch: 0,
        steer: [0, -1],
        held: () => 0,
        takeJump: () => false,
      };
      body.teleport(point(court, court.lateral, court.along + 1), "car");
      for (let i = 0; i < 75; i++) motion.advance(body, input, step);
      const { x, z, yaw } = body.pose;
      input.steer[0] = steer;
      for (let i = 0; i < 60; i++) motion.advance(body, input, step);
      assert.ok(Math.hypot(x - body.pose.x, z - body.pose.z) < .002);
      assert.ok(Math.abs(body.pose.yaw - yaw) < .002);
      input.steer = [0, 1];
      for (let i = 0; i < 50; i++) motion.advance(body, input, step);
      assert.ok(along(court, body.pose) > court.along + 1);
    }
  }
  body.dispose();
});

Deno.test("the walking capsule can step over every stop, including its sloping shoulders", async () => {
  const body = await createPhysics(parkingCourts[0].car);
  for (const court of parkingCourts) {
    wheelStops(court.lateral, court.along, (u, v) => {
      const from = point(court, u, v - .8);
      const to = point(court, u, v + .8);
      body.teleport(from);
      const top = point(court, u, v);
      const bevel = point(court, u, v + .066);
      assert.ok(
        Math.abs(body.standing(top.x, top.z) - (.12 + stopHeight)) < .002,
      );
      assert.ok(body.standing(bevel.x, bevel.z) > .12);
      assert.ok(Math.abs(body.standing(top.x, top.z, "car") - .12) < .002);
      assert.ok(body.passable(from, to));
      const peak = drive(body, 2.8, 44, "walk");
      assert.ok(peak > .23 && peak < .3);
      assert.ok(along(court, body.pose) > v + .7);
      assert.ok(body.pose.y < .14);
    });
  }
  body.dispose();
});

Deno.test("all doors open and the driver can board and dismount in each courtyard", async () => {
  const parking = new Parking(new Scene());
  const body = await createPhysics(parkingCourts[0].car);
  for (const [i, court] of parkingCourts.entries()) {
    const vehicle = parking.parked("car", i);
    body.teleport(point(court, court.lateral + 1.59, court.along - .32));
    parking.update(0, body, false, false, "walk");
    assert.equal(parking.near(), vehicle);
    for (const u of bays(court)) {
      const car = Math.abs(u - court.lateral) < .001
        ? vehicle.pose
        : point(court, u, court.along);
      assert.ok(parking.carAccess(body, car));
      for (const door of [0, 1, 2, 3]) assert.ok(clearDoor(body, car, door));
    }
    parking.board(vehicle);
    body.teleport(vehicle.pose, "car");
    parking.update(0, body, false, false, "car");
    drive(body, -2, 15);
    const exit = parking.leave(body, false);
    assert.ok(exit && body.passable(vehicle.pose, exit));
    body.teleport(exit);
    parking.update(0, body, false, false, "walk");
    assert.equal(parking.near(), vehicle);
    assert.ok(parking.carAccess(body, vehicle.pose));
    assert.ok(Math.abs(exit.y - .12) < .002);
  }
  parking.dispose();
  body.dispose();
});

Deno.test("accelerating with steering already held leaves every bay from rest", async () => {
  const body = await createPhysics(parkingCourts[0].car);
  for (const court of parkingCourts) {
    for (const u of bays(court)) {
      for (
        const key of ["ArrowLeft", "ArrowRight", "KeyQ", "KeyE", "KeyA", "KeyD"]
      ) {
        const motion = new Motion();
        motion.mode = "car";
        const input = {
          pitch: 0,
          steer: [0, 0],
          held: (k) => Number(k === "KeyW" || k === key),
          takeJump: () => false,
        };
        body.teleport(point(court, u, court.along), "car");
        for (let i = 0; i < 40; i++) motion.advance(body, input, step);
        assert.ok(
          along(court, body.pose) > court.along + .75,
          JSON.stringify({ x: court.x, key, u, p: body.pose }),
        );
      }
    }
  }
  body.dispose();
});
