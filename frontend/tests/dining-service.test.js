import assert from "node:assert/strict";
import { Box3, Color, Group, Matrix4, Texture, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { Tray } from "../src/world/dining-tray.ts";
import { Wardrobe } from "../src/world/walker.ts";
import { Avatar } from "../src/world/avatar.ts";
import { Kitchen } from "../src/world/dining-chefs.ts";
import { menu } from "../src/world/dining-menu.ts";
import { diningSeats, RoomLife } from "../src/world/room-life.ts";
import { release } from "../src/world/stream.ts";

const counter = (i) => ({ x: 9.342, y: 0, z: menu[i].z, yaw: -Math.PI / 2 });
const frame = (life, avatar, dt, visible = true) => {
  avatar.root.visible = visible;
  avatar.update(dt, 0, "walk", true);
  return life.update(dt, avatar);
};

Deno.test("each bilingual window serves its own meal, with one tray from pickup through return", () => {
  const room = new Group(), avatar = new Avatar();
  const life = new RoomLife("dining", room);
  const variants = new Set();
  assert.equal(menu.length, 5);
  for (const [i, dish] of menu.entries()) {
    const window = counter(i);
    assert.equal(life.near({ ...window, y: 3.91 }), undefined);
    const order = life.interact(window);
    assert.ok(
      order.label.zh.includes(dish.zh) &&
        order.label.en.toLowerCase().includes(dish.en.toLowerCase()),
    );
    assert.equal(life.phase, "carrying");
    assert.equal(life.dish, i);
    avatar.root.position.set(window.x, window.y, window.z);
    avatar.root.rotation.y = window.yaw;
    avatar.posture = "standing";
    frame(life, avatar, .016);
    const tray = room.getObjectByName("dining-tray");
    const [, food, sticks, bite] = tray.children;
    const colors = food.geometry.attributes.color;
    const palette = new Set();
    for (let j = 0; j < colors.count; j++) {
      palette.add(new Color().fromBufferAttribute(colors, j).getHex());
    }
    for (const color of dish.recipe) assert.ok(palette.has(color));
    variants.add([...palette].join(","));
    assert.ok(
      new Box3().setFromObject(food, true).max.y < 1.256,
      "serving clears glass",
    );
    avatar.root.rotation.y = 0;
    avatar.root.position.set(5, 0, -3);
    frame(life, avatar, .1, false);
    assert.equal(tray.children[4].children.length, 2);
    assert.ok(Math.abs(tray.position.z + 3.362) < .001);
    avatar.changeSuit((i + 1) % 3);
    frame(life, avatar, .1, false);
    const sleeve = avatar.shadowRig.limbs[1].elbow.geometry;
    assert.equal(tray.children[4].children[1].geometry, sleeve);
    let destroyed = false;
    sleeve.addEventListener("dispose", () => destroyed = true);
    const [x, z] = diningSeats[i % diningSeats.length];
    const meal = life.interact({ x, y: 0, z, yaw: 0 });
    avatar.root.position.set(x, meal.seat.y, z);
    avatar.posture = "seated";
    assert.equal(life.phase, "eating");
    assert.ok(meal.note.zh.includes(i ? dish.zh : "烫菜"));
    assert.equal(room.getObjectByName("dining-tray"), tray);
    frame(life, avatar, .72);
    assert.equal(tray.children.length, 4);
    assert.ok(bite.visible);
    const bowl = sticks.position.clone();
    frame(life, avatar, 1.4, false);
    assert.ok(sticks.position.y - bowl.y > .25);
    assert.ok(sticks.position.distanceTo(bite.position) < .001);
    assert.equal(tray.children[4].children.length, 2);
    frame(life, avatar, 2.6);
    assert.ok(!bite.visible && !food.visible);
    assert.equal(tray.children.length, 4);
    assert.match(frame(life, avatar, 1.34).en, /return your tray/);
    assert.equal(frame(life, avatar, .01), undefined);
    assert.equal(life.phase, "finished");
    life.stand();
    assert.equal(life.phase, "returning");
    avatar.posture = "standing";
    frame(life, avatar, .016, false);
    assert.equal(room.getObjectByName("dining-tray"), tray);
    assert.equal(life.near({ x, y: 0, z, yaw: 0 }), undefined);
    assert.equal(life.interact(counter((i + 1) % 5)).label.zh, "放回餐盘");
    assert.equal(life.phase, "idle");
    assert.equal(life.dish, undefined);
    assert.equal(room.children.length, 0);
    assert.equal(destroyed, false);
  }
  assert.equal(variants.size, 5);
  life.dispose();
  avatar.dispose();
});

Deno.test("leaving before a return releases the meal, the borrowed arms survive", () => {
  const room = new Group(), avatar = new Avatar();
  const shell = new Group();
  shell.name = "shell";
  room.add(shell);
  const life = new RoomLife("dining", room);
  life.interact(counter(2));
  frame(life, avatar, .1, false);
  const tray = room.getObjectByName("dining-tray");
  let released = 0;
  tray.children[0].geometry.addEventListener("dispose", () => released++);
  avatar.shadowRig.limbs[0].elbow.geometry.addEventListener(
    "dispose",
    () => released++,
  );
  life.dispose();
  assert.deepEqual(room.children, [shell]);
  assert.equal(released, 1);
  avatar.dispose();
  assert.equal(released, 2);
});

Deno.test("five chefs share three batches, each ladle pivots at its sleeve and clears the pass", () => {
  const kitchen = new Kitchen();
  const [body, head, arm] = kitchen.root.children;
  for (const part of [body, head, arm]) assert.equal(part.count, 5);
  const a = new Matrix4(),
    b = new Matrix4(),
    hinge = new Vector3(),
    elbow = new Vector3();
  const bounds = new Box3();
  arm.geometry.computeBoundingBox();
  for (let i = 0; i < 5; i++) {
    kitchen.order(i);
    body.getMatrixAt(i, b);
    hinge.set(.259, 1.116, -.115).applyMatrix4(b);
    let high = -Infinity, low = Infinity;
    for (let j = 0; j < 100; j++) {
      kitchen.update(1 / 60);
      arm.getMatrixAt(i, a);
      elbow.setFromMatrixPosition(a);
      assert.ok(hinge.distanceTo(elbow) < .001);
      bounds.copy(arm.geometry.boundingBox).applyMatrix4(a);
      assert.ok(bounds.min.x > 10.09);
      const tip = new Vector3(-.13, 0, -.74).applyMatrix4(a);
      high = Math.max(high, tip.y);
      low = Math.min(low, tip.y);
    }
    assert.ok(high - low > .14);
  }
  release(kitchen.root);
});

// Use the transformed finger pinch, not the IK goal returned by Avatar.dine.
// Fingers approach and leave empty-handed while both sticks rest on the rack.
function checkChopsticks(models) {
  const player = new Avatar(false, 1), tray = new Tray(4);
  player.posture = "seated";
  player.root.position.y = .465;
  tray.place({ x: 0, y: .465, z: 0, yaw: 0 });
  const sticks = tray.root.children[2];
  const rest = sticks.position.clone(), angle = sticks.quaternion.clone();
  const pinch = new Vector3(), point = new Vector3();
  const vertices = sticks.geometry.attributes.position;
  try {
    for (let frame = 0; frame <= 280; frame++) {
      const t = frame / 60;
      if (frame === 0 || frame === 228) player.greet();
      player.update(1 / 60, 0, "walk", true);
      tray.eat(t, player, !!models);
      player.detail(models);
      player.root.updateMatrixWorld();
      tray.root.updateMatrixWorld();
      if (t < .35 || t > 4.35) {
        assert.equal(sticks.position.distanceTo(rest), 0);
        assert.ok(sticks.quaternion.angleTo(angle) < 1e-6);
        continue;
      }
      if (models) {
        pinch.set(.232, .706, -.044).applyMatrix4(player.figure.joints[12])
          .applyMatrix4(player.root.matrixWorld);
      } else {
        pinch.set(-.024, -.332, -.04).applyMatrix4(
          player.shadowRig.limbs[1].elbow.matrixWorld,
        );
      }
      point.set(0, 0, .188).applyMatrix4(sticks.matrixWorld);
      assert.equal(player.gesture.z, 0, "wave twists the grip at " + t);
      assert.ok(pinch.distanceTo(point) < .001, "grip slips at " + t);
      // Check both shafts against all three rims, in the tray frame.
      for (let i = 0; i < vertices.count; i++) {
        point.fromBufferAttribute(vertices, i).applyMatrix4(sticks.matrix);
        const { x, y, z } = point;
        if (Math.hypot(x - .083, z + .045) < .069) {
          assert.ok(y > .075, "rice at " + t);
        }
        if (Math.hypot(x + .085, z) < .102) assert.ok(y > .092, "soup at " + t);
        if (Math.hypot(x - .07, z - .073) < .045) {
          assert.ok(y > .046, "sauce at " + t);
        }
      }
    }
  } finally {
    player.dispose();
    tray.dispose();
  }
}

Deno.test("light grip follows the sticks through pickup, bite and return above all three rims", () =>
  checkChopsticks());
const walker = new URL(
  "../../src/world/assets/high/walker.glb",
  import.meta.url,
);
Deno.test({
  name: "imported fingers stay on the handles through pickup, bite and return",
  ignore: Deno.permissions.querySync({ name: "read", path: walker }).state !==
    "granted",
  async fn() {
    const source = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      .parseAsync((await Deno.readFile(walker)).buffer, "");
    const models = new Wardrobe(source.scene, new Texture());
    try {
      checkChopsticks(models);
    } finally {
      models.dispose();
      models.thread.dispose();
    }
  },
});

Deno.test("standing mid-bite places both sticks back on their rest before returning the tray", () => {
  const room = new Group(),
    life = new RoomLife("dining", room),
    player = new Avatar();
  try {
    life.interact(counter(0));
    const [x, z] = diningSeats[0];
    life.interact({ x, y: 0, z, yaw: 0 });
    player.posture = "seated";
    const sticks = room.getObjectByName("dining-tray").children[2];
    const rest = sticks.position.clone(), angle = sticks.quaternion.clone();
    frame(life, player, 1.45);
    assert.ok(sticks.quaternion.angleTo(angle) > 1);
    life.stand();
    assert.equal(life.phase, "returning");
    assert.equal(sticks.position.distanceTo(rest), 0);
    assert.ok(sticks.quaternion.angleTo(angle) < 1e-6);
  } finally {
    life.dispose();
    player.dispose();
  }
});
