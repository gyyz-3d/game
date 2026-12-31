import assert from "node:assert/strict";
import { Box3, Matrix4, Texture, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { Avatar, waveReach } from "../src/world/avatar.ts";
import { Motion } from "../src/world/motion.ts";
import { createInteriorPhysics } from "../src/world/physics.ts";
import { furnishRoom } from "../src/world/room-furnishings.ts";
import { release } from "../src/world/stream.ts";
import { Wardrobe } from "../src/world/walker.ts";

const assets = new URL("../../src/world/assets/", import.meta.url);
const start = { x: 9.033, y: .02, z: -4.737, yaw: 0 };

Deno.test("only the ground-floor dining pass limits a greeting", () => {
  for (const room of [undefined, "class", "library", "gym"]) {
    assert.equal(waveReach(room, start), 1);
  }
  assert.equal(waveReach("dining", { ...start, y: 3.91 }), 1);
  assert.equal(waveReach("dining", { ...start, x: 7 }), 1);
  const halfway = waveReach("dining", { ...start, x: 8.36 });
  assert.ok(halfway > 0 && halfway < 1);
  const player = new Avatar();
  try {
    player.greet();
    player.update(.35, 0, "walk", true);
    assert.ok(player.shadowRig.limbs[1].shoulderJoint.rotation.z > 1.4);
  } finally {
    player.dispose();
  }
});

// For a stationary turn bound both arms by their horizontal radius.
// When sprinting, project the sleeve, forearm and fingers onto the pass
// normal (+X). Reserve 12 mm for the shader's small adjustments.
function armExtent(avatar, models, running = false) {
  avatar.root.updateMatrixWorld();
  const point = new Vector3();
  let extent = 0;
  function inspect(geometry, transform) {
    const { position, uv } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const joint = uv.getX(i);
      if (!transform && (joint < 9 || joint > 12)) continue;
      point.fromBufferAttribute(position, i).applyMatrix4(
        transform ?? avatar.figure.joints[joint],
      );
      if (running && !transform) point.applyMatrix4(avatar.root.matrixWorld);
      extent = Math.max(
        extent,
        running ? point.x : point.x * point.x + point.z * point.z,
      );
    }
  }
  if (models) {
    for (
      const geometry of [
        models.part("body"),
        avatar.figure.jacket.geometry,
        avatar.figure.accents.geometry,
      ]
    ) inspect(geometry);
  } else {
    for (const { shoulderJoint, elbow } of avatar.shadowRig.limbs) {
      for (const part of [shoulderJoint, elbow]) {
        inspect(part.geometry, part.matrixWorld);
      }
    }
  }
  return running ? extent : Math.sqrt(extent);
}

function trays(root) {
  const bounds = [];
  for (const mesh of root.getObjectByName("hd-furnishings").children) {
    mesh.geometry.computeBoundingBox();
    const matrix = new Matrix4();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      const box = new Box3().copy(mesh.geometry.boundingBox).applyMatrix4(
        matrix,
      );
      if (
        Math.round(box.min.y * 1000) === 1265 &&
        Math.round(1000 * (box.max.x - box.min.x)) === 264
      ) bounds.push(box);
    }
  }
  return bounds.sort((a, b) => b.max.z - a.max.z);
}

function checkGesture(standing, edge, models) {
  const player = new Avatar();
  player.backpack = true;
  let maxRadius = 0;
  try {
    for (const suit of [0, 1, 2]) {
      player.changeSuit(suit);
      player.update(0, 0, "walk", true);
      const { pelvis, limbs } = player.shadowRig;
      const stable = [
        pelvis,
        limbs[0].shoulderJoint,
        limbs[0].elbow,
        ...limbs.flatMap((l) => [l.thigh, l.shin, l.foot]),
      ];
      const before = stable.map((p) => p.quaternion.toArray());
      player.waveReach = waveReach("dining", standing);
      player.greet();
      for (let frame = 1; frame <= 108; frame++) {
        player.update(1 / 60, 0, "walk", true);
        player.detail(models);
        maxRadius = Math.max(maxRadius, armExtent(player, models));
        assert.ok(
          standing.x + maxRadius < edge - .012,
          "right arm reaches the serving tray at frame " + frame,
        );
        assert.ok(models ? player.figure.bag.visible : player.bag.visible);
        if (frame === 14) assert.ok(player.shadowRig.head.rotation.x < -.18);
        assert.deepEqual(stable.map((p) => p.quaternion.toArray()), before);
      }
    }
  } finally {
    player.dispose();
  }
}

// Use the real third-person acceleration and coast after impact. The
// shorter approach used to put the left hand in the hot food at frame 24.
function sprint(physics, edge, models, hello, x = 8.392) {
  physics.teleport({ ...start, x, yaw: -Math.PI / 2 });
  const motion = new Motion(), player = new Avatar();
  const input = {
    held: (key) => Number(key === "ShiftLeft" || key === "KeyW"),
    steer: [0, 0],
    orbit: 0,
    pitch: 0,
    takeJump: () => false,
  };
  if (hello) player.greet();
  let peak = 0;
  try {
    for (let frame = 1; frame <= 66; frame++) {
      motion.advance(physics, input, 1 / 60);
      const p = physics.pose;
      player.root.position.set(p.x, p.y, p.z);
      player.root.rotation.y = motion.facing ?? p.yaw;
      player.waveReach = waveReach("dining", p);
      player.update(
        1 / 60,
        motion.speed,
        "walk",
        physics.grounded,
        motion.pivot,
      );
      player.detail(models);
      const arm = armExtent(player, models, true);
      peak = Math.max(arm, peak);
    }
    assert.ok(physics.pose.x > 9.33);
    assert.ok(
      peak < edge - .012,
      "arms reach x=" + peak + " at pass x=" + edge,
    );
  } finally {
    player.dispose();
  }
}
for (const level of ["medium", "high"]) {
  Deno.test({
    name: level +
      " canteen greetings and sprints keep both arms clear of the servings",
    ignore: Deno.permissions.querySync({ name: "read", path: assets }).state !==
      "granted",
    async fn() {
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const load = async (file) =>
        (await loader.parseAsync(
          (await Deno.readFile(new URL(level + "/" + file + ".glb", assets)))
            .buffer,
          "",
        )).scene;
      const root = await load("room-dining");
      const shell = root.getObjectByName("collision").geometry;
      const physics = await createInteriorPhysics(
        start,
        shell.attributes.position.array,
        shell.index.array,
      );
      const models = new Wardrobe(await load("walker"), new Texture());
      try {
        furnishRoom(root, level === "high" ? "hd-room-dining" : "room-dining");
        const windows = trays(root);
        assert.equal(windows.length, 5);
        let closest = 0;
        for (const [i, box] of windows.entries()) {
          const z = (box.min.z + box.max.z) / 2;
          physics.teleport({ ...start, z });
          for (let j = 0; j < 60; j++) {
            physics.advance(1 / 60, [1, 0, 0], 0, "walk");
          }
          const { pose } = physics;
          if (i === 0) {
            assert.ok(
              Math.abs(pose.x - 9.342) < .001 &&
                Math.abs(pose.z + 4.737) < .001,
            );
          }
          assert.equal(waveReach("dining", pose), 0);
          closest = Math.max(closest, pose.x);
        }
        const edge = Math.min(...windows.map((b) => b.min.x));
        for (const hello of [false, true]) {
          sprint(physics, edge, models, hello);
          sprint(physics, edge, models, hello, 7.1);
          if (level === "medium") sprint(physics, edge, undefined, hello);
        }
        checkGesture({ ...start, x: closest }, edge, models);
        if (level === "medium") checkGesture({ ...start, x: closest }, edge);
      } finally {
        physics.dispose();
        release(root);
        models.dispose();
        models.thread.dispose();
      }
    },
  });
}
