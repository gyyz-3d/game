import assert from "node:assert/strict";
import { Motion, turn } from "../src/world/motion.ts";
import {
  createInteriorPhysics,
  createPhysics,
  spawns,
} from "../src/world/physics.ts";

function setup() {
  const motion = new Motion();
  const keys = new Set();
  const input = {
    held: (k) => Number(keys.has(k)),
    steer: [0, 0],
    orbit: 0,
    pitch: 0,
    takeJump: () => false,
  };
  const pose = { x: 0, y: 0, z: 0, yaw: 0 };
  const body = {
    pose,
    grounded: true,
    advance(dt, [x, , z], yaw) {
      pose.x += dt * x;
      pose.z += dt * z;
      pose.yaw = yaw;
    },
  };
  const step = (dt = 1 / 60, goal) => motion.advance(body, input, dt, goal);
  return { motion, keys, input, pose, step };
}

Deno.test("idle mouse orbit preserves body direction, then forward follows the view", () => {
  const { motion, keys, input, pose, step } = setup();
  input.orbit = 2.8;
  step();
  assert.equal(motion.facing, 0);
  assert.equal(pose.yaw, 2.8);
  keys.add("KeyW");
  assert.equal(step(), 0);
  assert.ok(motion.pivot > 0);
  for (let i = 0; i < 60; i++) step();
  assert.ok(Math.abs(turn(motion.facing - 2.8)) < 1e-6);
  keys.clear();
  input.orbit = 2;
  step();
  assert.ok(Math.abs(turn(motion.facing - 2.8)) < 1e-6);
  motion.reset();
  step();
  assert.equal(motion.facing, pose.yaw);
});

Deno.test("lateral, backward, diagonal and stick travel face the path at 30–120 Hz", () => {
  for (const fps of [30, 60, 120]) {
    for (
      const [side, forward] of [[1, 0], [-1, 0], [0, -1], [1, 1], [-.6, .8]]
    ) {
      const { motion, input, pose, step } = setup();
      input.steer = [side, forward];
      for (let i = 0; i < fps; i++) {
        const before = motion.facing ?? 0;
        step(1 / fps);
        assert.ok(Math.abs(turn(motion.facing - before)) <= 8 / fps + 1e-7);
      }
      assert.equal(pose.yaw, 0);
      assert.ok(Math.hypot(pose.x, pose.z) > 1);
      assert.ok(
        Math.abs(turn(Math.atan2(-pose.x, -pose.z) - motion.facing)) < 1e-5,
      );
    }
  }
});

Deno.test("steering through the yaw seam takes the short turn and first person keeps strafe", () => {
  const { motion, keys, input, pose, step } = setup();
  pose.yaw = Math.PI - .03;
  keys.add("KeyW");
  step();
  input.orbit = .06;
  step();
  assert.ok(Math.abs(turn(motion.facing - Math.PI)) < .04);
  motion.first = true;
  keys.clear();
  keys.add("KeyA");
  step();
  assert.equal(motion.facing, undefined);
});

Deno.test("driving at 120 Hz matches 60 Hz until a wall stops the vehicle", async () => {
  const body = await createInteriorPhysics(
    { x: 0, y: 0, z: 0, yaw: 0 },
    // A vertical wall isolates horizontal contact from floor friction.
    new Float32Array([-5, -30, -7, 5, -30, -7, 5, 4, -7, -5, 4, -7]),
    new Uint32Array([0, 1, 2, 0, 2, 3]),
  );
  function drive(mode, fps) {
    const { motion, keys, input, pose } = setup();
    body.teleport(pose, mode);
    motion.mode = mode;
    keys.add("KeyW");
    for (let i = 0; i < fps; i++) {
      const speed = motion.speed;
      const moved = motion.advance(body, input, 1 / fps);
      if (fps === 120 && i % 2 === 0) {
        assert.equal(moved, 0);
        assert.equal(motion.speed, speed);
      }
    }
    const sample = [motion.drive, motion.speed, motion.odometer];
    assert.ok(motion.drive > 3.9 && motion.speed > 3 && motion.odometer > 1.9);
    for (let i = 0; i < fps; i++) {
      const moved = motion.advance(body, input, 1 / fps);
      if ((fps === 60 || i % 2 === 1) && moved < .01 / 60) {
        assert.equal(motion.drive, 0);
        break;
      }
    }
    assert.ok(body.pose.z < -4 && body.pose.z > -7);
    assert.equal(motion.drive, 0);
    return sample;
  }
  try {
    for (const mode of ["car", "bike"]) {
      const baseline = drive(mode, 60);
      const high = drive(mode, 120);
      baseline.forEach((v, i) => assert.ok(Math.abs(v - high[i]) < 1e-5));
    }
  } finally {
    body.dispose();
  }
});

Deno.test("brief floor-only contacts preserve acceleration along the gate lane", async () => {
  const body = await createPhysics(spawns.default);
  try {
    for (const fps of [60, 120]) {
      body.teleport(spawns.default, "car");
      const { motion, keys, input } = setup();
      motion.mode = "car";
      keys.add("KeyW");
      for (let i = 0; i < 2 * fps; i++) {
        motion.advance(body, input, 1 / fps);
        assert.ok(Math.abs(motion.drive - 6 * (i + 1) / fps) < 1e-6);
      }
      assert.ok(motion.odometer > 11.5);
    }
  } finally {
    body.dispose();
  }
});

Deno.test("floor correction grace expires on the third blocked physics tick", () => {
  const { motion, keys, input, pose } = setup();
  motion.mode = "car";
  motion.drive = 6;
  keys.add("KeyW");
  let tick = false;
  const body = {
    pose,
    grounded: true,
    floorContactOnly: true,
    advance() {
      tick = !tick;
      return tick ? 1 / 60 : 0;
    },
  };
  for (let i = 0; i < 4; i++) {
    motion.advance(body, input, 1 / 120);
    assert.ok(motion.drive > 6);
  }
  motion.advance(body, input, 1 / 120);
  assert.equal(motion.drive, 0);
});
