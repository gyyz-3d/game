import assert from "node:assert/strict";
import { Group, Mesh, Texture, Vector3 } from "three";
import { Avatar } from "../src/world/avatar.ts";
import { Motion } from "../src/world/motion.ts";
import { Wardrobe } from "../src/world/walker.ts";

// Only the shoe trim is needed from the shared wardrobe. Use the actual
// vertex coordinates and bone matrices of both rigs, without loading a GLB.
function wardrobe() {
  const source = new Group();
  for (
    const name of ["body", "face0", "outfit1", "tray", "backpack", "jetpack"]
  ) {
    const mesh = new Mesh();
    mesh.name = name;
    source.add(mesh);
  }
  return new Wardrobe(source, new Texture());
}

function vertices(geometry, bone) {
  const { position, uv } = geometry.attributes;
  const points = [];
  for (let i = 0; i < position.count; i++) {
    if (bone && uv.getX(i) !== bone) continue;
    points.push(new Vector3().fromBufferAttribute(position, i));
  }
  assert.ok(points.length);
  return points;
}

function clearance(points, matrix) {
  const out = new Vector3();
  let floor = Infinity;
  for (const point of points) {
    floor = Math.min(floor, out.copy(point).applyMatrix4(matrix).y);
  }
  return floor;
}

Deno.test("both shoe meshes roll without sliding through walk, route and sprint contacts at 30–120 Hz", () => {
  const models = wardrobe();
  const detailed = vertices(models.trim(0), 8);
  for (const fps of [30, 60, 120]) {
    for (const [speed, cadence] of [[1.7, 126], [3.6, 168], [5.4, 187]]) {
      const avatar = new Avatar();
      const { pelvis, torso, limbs } = avatar.shadowRig;
      const { thigh, shin, foot, shoulderJoint } = limbs[1];
      const fallback = vertices(foot.geometry);
      let peak = 0, last, slip = 0, locked = 0, correlation = 0;
      let spine = 0, minBend = Infinity, maxBend = 0;
      const landings = [];
      // Include the empty render ticks between 60 Hz physics updates.
      for (let i = 0; i < fps * 5; i++) {
        if (fps !== 120 || i % 2) {
          avatar.root.position.z -= speed / Math.min(fps, 60);
        }
        avatar.update(1 / fps, speed, "walk", true);
        avatar.detail(models);
        if (i < fps) continue;
        avatar.root.updateMatrixWorld();
        const floor = clearance(fallback, foot.matrixWorld);
        const near = clearance(detailed, avatar.figure.joints[8]);
        assert.ok(floor > -1e-6 && Math.abs(near - floor) < 1e-6);
        peak = Math.max(peak, floor);
        const bend = -shin.rotation.x;
        minBend = Math.min(minBend, bend);
        maxBend = Math.max(maxBend, bend);
        const pitch = Math.atan2(
          foot.matrixWorld.elements[6],
          foot.matrixWorld.elements[5],
        );
        // Check the same tread point on consecutive contact frames.
        const z = pitch > 0 ? .076 : pitch < -.349 ? -.202 : -.18;
        const point = new Vector3(0, z === -.202 ? -.083 : -.091, z)
          .applyMatrix4(foot.matrixWorld);
        if (last) {
          if (last.floor > 1e-6 && floor <= 1e-6) {
            assert.ok(pitch >= -1e-6);
            landings.push(i);
          }
          if (floor <= 1e-6 && last.floor <= 1e-6 && z === last.z) {
            locked++;
            slip = Math.max(slip, point.distanceTo(last.point));
          }
          assert.ok(Math.abs(bend - last.bend) < .58);
        }
        last = { floor, z, point, bend };
        correlation += (thigh.rotation.x - limbs[0].thigh.rotation.x) *
          (shoulderJoint.rotation.x - limbs[0].shoulderJoint.rotation.x);
        spine += pelvis.rotation.y * (torso.rotation.y + pelvis.rotation.y);
      }
      const rate = 120 * fps * (landings.length - 1) /
        (landings.at(-1) - landings[0]);
      assert.ok(Math.abs(rate - cadence) < 4);
      assert.ok(
        locked > 8 && slip < .0001,
        JSON.stringify({ speed, fps, locked, slip }),
      );
      assert.ok(peak > (speed === 1.7 ? .025 : .15));
      assert.ok(minBend > .16 && maxBend > 1.05 && maxBend < 2.4);
      assert.ok(correlation < -fps && spine < 0);
      avatar.dispose();
    }
  }
  models.dispose();
  models.thread.dispose();
});

Deno.test("accelerating, changing pace and stopping against a wall settle both soles without a knee snap", () => {
  for (const fps of [30, 60, 120]) {
    const avatar = new Avatar(), motion = new Motion();
    const pose = { x: 0, y: 0, z: 0, yaw: 0 };
    const body = {
      pose,
      grounded: true,
      advance(dt, [, , z]) {
        pose.z = Math.max(-7, pose.z + dt * z);
      },
    };
    const legs = avatar.shadowRig.limbs;
    const shoes = legs.map((l) => vertices(l.foot.geometry));
    let fast = false, previous;
    const input = {
      steer: [0, 0],
      orbit: 0,
      pitch: 0,
      takeJump: () => false,
      held: (k) => Number(k === "KeyW" || fast && k === "ShiftLeft"),
    };
    for (let i = 0; i < fps * 4; i++) {
      fast = i >= fps;
      motion.advance(body, input, 1 / fps);
      avatar.root.position.z = pose.z;
      avatar.update(1 / fps, motion.speed, "walk", true);
      avatar.root.updateMatrixWorld();
      const knees = legs.map((l) => l.shin.rotation.x);
      for (const [j, leg] of legs.entries()) {
        assert.ok(knees[j] < -.15);
        if (previous) assert.ok(Math.abs(knees[j] - previous[j]) < .64);
        assert.ok(clearance(shoes[j], leg.foot.matrixWorld) > -1e-6);
      }
      previous = knees;
    }
    assert.equal(pose.z, -7);
    for (const [j, leg] of legs.entries()) {
      assert.ok(Math.abs(clearance(shoes[j], leg.foot.matrixWorld)) < 1e-6);
      assert.ok(Math.abs(leg.foot.matrixWorld.elements[14] - pose.z) < 1e-6);
    }
    avatar.dispose();
  }
});

Deno.test("pivoting steps in place and switching modes clears all walking bank and twist", () => {
  const avatar = new Avatar();
  const { pelvis, limbs } = avatar.shadowRig;
  const shoes = limbs.map((l) => vertices(l.foot.geometry));
  const peak = [0, 0];
  for (let i = 0; i < 60; i++) {
    avatar.root.rotation.y += .1;
    avatar.update(1 / 60, 0, "walk", true, 1);
    avatar.root.updateMatrixWorld();
    for (const [j, leg] of limbs.entries()) {
      const h = clearance(shoes[j], leg.foot.matrixWorld);
      assert.ok(h >= -1e-6);
      peak[j] = Math.max(h, peak[j]);
    }
  }
  assert.ok(peak.every((y) => y > .05));
  for (const posture of ["seated", "swimming", "bike", "car", "fly", "jump"]) {
    for (let i = 0; i < 40; i++) {
      avatar.root.position.z -= 1.7 / 60;
      avatar.update(1 / 60, 1.7, "walk", true);
    }
    assert.ok(Math.abs(pelvis.rotation.y) + Math.abs(pelvis.rotation.z) > .02);
    const walk = ["seated", "swimming", "jump"].includes(posture);
    avatar.posture = walk && posture !== "jump" ? posture : "standing";
    avatar.update(.016, 1.7, walk ? "walk" : posture, posture !== "jump");
    assert.equal(Math.abs(pelvis.rotation.y) + Math.abs(pelvis.rotation.z), 0);
    for (const { foot } of limbs) {
      assert.equal(Math.abs(foot.rotation.y) + Math.abs(foot.rotation.z), 0);
    }
    avatar.posture = "standing";
  }
  avatar.dispose();
});

Deno.test("sprint reversals and interrupted stops keep the same recovery leg across a half-cycle", () => {
  for (const fps of [30, 60, 120]) {
    const dt = 1 / fps;
    const tick = Math.max(dt, 1 / 60);
    // The 128-frame turn and 141-frame release put the left leg just
    // before phase .5 at 60 Hz. Exercise both sides of that boundary.
    for (const reverse of [true, false]) {
      for (const offset of [-2, 0, 2]) {
        const avatar = new Avatar(), motion = new Motion();
        const pose = { x: 0, y: 0, z: 0, yaw: 0 };
        let elapsed = 0;
        const body = {
          pose,
          grounded: true,
          advance(dt, [, , z], yaw) {
            elapsed += dt;
            if (elapsed < 1 / 60) return 0;
            const simulated = elapsed;
            elapsed = 0;
            pose.yaw = yaw;
            pose.z += simulated * z;
            return simulated;
          },
        };
        let key = "KeyW";
        const input = {
          steer: [0, 0],
          orbit: 0,
          pitch: 0,
          takeJump: () => false,
          held: (k) => Number(k === key || k === "ShiftLeft"),
        };
        const change = Math.round((offset + (reverse ? 128 : 141)) * fps / 60);
        const resume = change + Math.round(19 * fps / 60);
        const previous = [];
        let peak = 0;
        for (let i = 0; i < resume + fps; i++) {
          if (i >= change) key = reverse ? "KeyS" : i < resume ? "" : "KeyW";
          motion.advance(body, input, dt);
          avatar.root.position.z = pose.z;
          avatar.update(dt, motion.speed, "walk", true, motion.pivot);
          if (i < change - 1) continue;
          // Inspect in body space to isolate changes in the leg pose from yaw.
          avatar.root.updateMatrixWorld();
          for (const [j, { foot, shin }] of avatar.shadowRig.limbs.entries()) {
            const y = foot.matrixWorld.elements[13];
            const z = foot.matrixWorld.elements[14] - pose.z;
            const knee = shin.rotation.x;
            const last = previous[j];
            if (last) {
              assert.ok(Math.abs(last.y - y) < 5 * tick);
              assert.ok(Math.abs(last.z - z) < 7 * tick);
              assert.ok(Math.abs(last.knee - knee) < 24 * tick);
            }
            if (reverse && i === change + Math.round(14 * fps / 60)) {
              assert.ok(y < .19);
            }
            if (i > resume + fps * .5) peak = Math.max(peak, y);
            previous[j] = { y, z, knee };
          }
        }
        assert.ok(peak > .39);
        if (reverse) {
          assert.ok(Math.abs(Math.abs(motion.facing) - Math.PI) < 1e-5);
        }
        avatar.dispose();
      }
    }
  }
});
