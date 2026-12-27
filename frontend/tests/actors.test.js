import assert from "node:assert/strict";
import { PerspectiveCamera } from "three";
import { Avatar } from "../src/world/avatar.ts";
import { CampusCat } from "../src/world/cat.ts";

Deno.test("looking at the residence cat preserves the walking pose and stops on movement", () => {
  const pose = Object.freeze({
    x: 211,
    y: .08,
    z: 85,
    yaw: Math.atan2(-12, 7),
  });
  const cat = new CampusCat(pose),
    camera = new PerspectiveCamera(65, 390 / 844);
  assert.ok(cat.nearby(pose));
  assert.equal(cat.nearby({ ...pose, x: 177, z: 103 }), false);
  assert.equal(cat.toggle(), true);
  camera.position.set(pose.x, pose.y + 1.61, pose.z);
  assert.equal(cat.update(.7, camera, pose, true), 1);
  assert.ok(Math.abs(camera.position.y - .53) < .01);
  assert.equal(cat.update(.5, camera, { ...pose, x: 211.4 }, true), 0);
  assert.equal(cat.watching, false);
  cat.toggle();
  assert.equal(cat.update(.016, camera, pose, false), 0);
  assert.equal(cat.root.visible, false);
  cat.dispose();
});

Deno.test("schoolbag survives outfit changes without overlapping the jetpack", () => {
  const avatar = new Avatar();
  const parts = () => {
    const visible = new Set();
    avatar.root.traverseVisible((part) => {
      if (part.isMesh) visible.add(part);
    });
    return visible;
  };
  const initial = parts();
  avatar.backpack = true;
  avatar.update(0, 0, "walk", true);
  const [bag] = [...parts()].filter((part) => !initial.has(part));
  assert.ok(bag);
  for (const suit of [1, 2, 0]) {
    avatar.changeSuit();
    avatar.changePerson();
    avatar.update(.1, 2, "fly", false);
    assert.equal(avatar.suitIndex, suit);
    assert.ok(!parts().has(bag));
    avatar.update(.1, 0, "walk", true);
    assert.ok(parts().has(bag));
  }
  avatar.dispose();
});
