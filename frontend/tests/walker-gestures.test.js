import assert from "node:assert/strict";
import { MathUtils, Texture, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { Avatar } from "../src/world/avatar.ts";
import { Wardrobe } from "../src/world/walker.ts";
import { atBreak, glance } from "../src/world/walker-break.ts";

function poseUniform(material) {
  const shader = { uniforms: {}, vertexShader: "", fragmentShader: "" };
  material.onBeforeCompile(shader);
  return shader.uniforms.uGesture.value;
}

Deno.test("eyes follow a visible visitor, lift from the lap, then settle without retaining a stale target", () => {
  const a = new Avatar();
  const seat = { x: 0, y: .46, z: 0, yaw: 0 };
  const pose = poseUniform(a.shadowRig.head.material);
  try {
    a.posture = "seated";
    a.update(0, 0, "walk", true);
    const rest = pose.clone();
    assert.ok(rest.x < 0 && rest.y === 0);
    for (const side of [-1, 1]) {
      a.update(0, 0, "walk", true);
      glance(a, seat, { ...seat, x: side, z: -1.5 }, 1, 1.65);
      assert.ok(a.faceMotion.x * side > 2 && pose.x > 0 && pose.y > 0);
    }
    a.update(0, 0, "walk", true);
    glance(a, seat, { ...seat, z: 1 }, 1, 1.65);
    assert.deepEqual(pose, rest);
    a.greet();
    a.update(.5, 0, "walk", true);
    assert.equal(pose.z, 1);
    assert.ok(a.faceMotion.w > 0);
    a.update(2, 0, "walk", true);
    assert.equal(pose.z, 0);
    atBreak(a, "chat", 1, 0, false);
    assert.ok(a.faceMotion.w > 0);
    a.update(0, 0, "walk", true);
    atBreak(a, "listen", 1, 0, false);
    assert.equal(a.faceMotion.w, 0);
  } finally {
    a.dispose();
  }
});

function checkHands(models) {
  const a = new Avatar(false, 1);
  const hd = !!models;
  const p = new Vector3(), target = new Vector3();
  const gesture = poseUniform(a.shadowRig.head.material);
  const arm = (i, point) => {
    const { elbow, shoulderJoint } = a.shadowRig.limbs[i];
    const parts = hd
      ? [a.figure.jacket, a.figure.accents]
      : [elbow, shoulderJoint];
    for (const part of parts) {
      const { position, uv } = part.geometry.attributes;
      for (let k = 0; k < position.count; k++) {
        const bone = uv.getX(k);
        if (hd && bone !== 9 + 2 * i && bone !== 10 + 2 * i) continue;
        p.fromBufferAttribute(position, k).applyMatrix4(
          hd ? a.figure.joints[bone] : part.matrixWorld,
        );
        point(p);
      }
    }
  };
  function sync() {
    a.detail(models);
    a.root.updateMatrixWorld();
  }
  try {
    a.greet();
    for (const [distance, drop] of [[.362, 0], [.306, .03]]) {
      a.update(.23, 0, "walk", true);
      const tray = a.carry(hd, distance, drop);
      sync();
      assert.equal(gesture.z, 0);
      assert.equal(tray.z, -distance);
      if (hd) assert.equal(gesture, poseUniform(a.figure.head.material));
      for (const side of [0, 1]) {
        let gap = Infinity;
        arm(side, (v) => {
          if (Math.abs(v.x) <= .205 && Math.abs(v.z - tray.z) <= .12) {
            gap = Math.min(gap, tray.y - v.y);
          }
        });
        assert.ok(Math.abs(gap) < .009, "tray-to-hand clearance " + gap);
      }
    }

    a.posture = "seated";
    a.update(2, 0, "walk", true);
    sync();
    for (const { elbow, side } of a.shadowRig.limbs) {
      if (hd) {
        p.set(side * .259, .73, -.003).applyMatrix4(
          a.figure.joints[side < 0 ? 10 : 12],
        );
      } else p.set(0, -.309, 0).applyMatrix4(elbow.matrixWorld);
      const knee = target.set(side * .115, .198, -.236);
      assert.ok(p.distanceTo(knee) < .004);
    }
    // Canteen tabletop is at .793, 328 mm above this seat. Check
    // the near lip during a greeting and the complete dining cycle.
    const clearTable = (t) => {
      for (const side of [0, 1]) {
        arm(side, (v) => {
          if (v.z < -.251 && v.y > .28) {
            assert.ok(v.y > .328, "table edge at " + t + "s, " + v.toArray());
          }
        });
      }
    };
    a.greet();
    for (let frame = 1; frame <= 54; frame++) {
      a.update(1 / 30, 0, "walk", true);
      sync();
      clearTable(frame / 30);
    }
    for (let frame = 0; frame <= 96; frame++) {
      const t = frame / 20;
      const amount = MathUtils.smoothstep(t, .23, .64) *
        (1 - MathUtils.smoothstep(t, 4.05, 4.65));
      a.update(.05, 0, "walk", true);
      const grip = a.dine(t, hd, amount);
      sync();
      if (amount === 1) {
        if (hd) p.set(.232, .706, -.044).applyMatrix4(a.figure.joints[12]);
        else {
          p.set(-.024, -.332, -.04).applyMatrix4(
            a.shadowRig.limbs[1].elbow.matrixWorld,
          );
        }
        assert.ok(p.distanceTo(grip) < .001);
      }
      if (t === 2.2) assert.ok(a.faceMotion.w > .95);
      clearTable(t);
    }
  } finally {
    a.dispose();
  }
}

Deno.test("light hands sit on the lap and support the tray, then clear the table while dining", () =>
  checkHands());
const file = new URL("../../src/world/assets/high/walker.glb", import.meta.url);
Deno.test({
  name:
    "detailed hands support the tray and meet the chopsticks throughout the bite",
  ignore: Deno.permissions.querySync({ name: "read", path: file }).state !==
    "granted",
  async fn() {
    const source = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      .parseAsync((await Deno.readFile(file)).buffer, "");
    const models = new Wardrobe(source.scene, new Texture());
    try {
      checkHands(models);
    } finally {
      models.dispose();
      models.thread.dispose();
    }
  },
});
