import assert from "node:assert/strict";
import {
  boardLabel,
  interactionHints,
  motionHint,
} from "../src/world/interaction-hints.ts";
import { Fleet } from "../src/world/places.ts";
import { Group } from "three";
import { RoomLife } from "../src/world/room-life.ts";
import { menu } from "../src/world/dining-menu.ts";

Deno.test("a door, vehicle and greeting remain available beside a higher priority prompt", () => {
  const hints = interactionHints("zh", { label: "进入室内" }, "car", true, {
    index: 1,
    open: false,
  });
  assert.deepEqual(hints, {
    action: { keys: "G", label: "进入室内" },
    rideAction: { keys: "F", label: "上车驾驶" },
    doorAction: { keys: "C", label: "打开副驾门" },
    greetAction: { keys: "Y", label: "打招呼" },
  });
});

Deno.test("greeting, riding and landing aliases share one button", () => {
  for (const mode of ["bike", "car", "fly"]) {
    const primary = { label: boardLabel(mode, "en"), shortcut: "ride" };
    const hints = interactionHints("en", primary, mode, false);
    assert.equal(hints.action.keys, "G F");
    assert.equal(hints.rideAction, undefined);
    assert.equal(hints.doorAction, undefined);
    assert.equal(hints.greetAction, undefined);
  }
  const hello = interactionHints(
    "en",
    { label: "Say hello", shortcut: "greet" },
    undefined,
    true,
  );
  assert.equal(hello.action.keys, "G Y");
  assert.equal(hello.greetAction, undefined);
  for (const label of ["Land", "Cancel landing"]) {
    const flight = interactionHints(
      "en",
      { label, shortcut: "land" },
      undefined,
      false,
    );
    assert.equal(flight.action.keys, "G X F");
    assert.equal(flight.doorAction, undefined);
  }
  assert.match(motionHint("fly", false, "en"), /Space Up · C Down/);
  assert.match(motionHint("walk", true, "zh"), /空格 上浮 · C 下潜/);
  assert.equal(motionHint("walk", false, "zh"), "");
  for (const mode of ["bike", "car"]) {
    assert.match(motionHint(mode, false, "en"), /Brake/);
  }
});

Deno.test("the open/close verb follows the chosen door even when another is already open", () => {
  const fleet = new Fleet();
  const body = {
    pose: { x: 0, y: 0, z: 0, yaw: 0 },
    standing: () => 0,
    passable: () => true,
  };
  const label = (index) =>
    interactionHints("en", { label: "Drive", shortcut: "ride" }, "car", false, {
      index,
      open: fleet.doorOpen(index),
    }).doorAction.label;
  for (
    const [index, name] of [
      "driver’s door",
      "passenger door",
      "rear left door",
      "rear right door",
    ].entries()
  ) {
    assert.equal(label(index), "Open " + name);
    fleet.toggleDoor(index, body);
    assert.equal(label(index), "Close " + name);
  }
  fleet.toggleDoor(0, body);
  assert.equal(label(0), "Open driver’s door");
  assert.equal(label(1), "Close passenger door");
  fleet.clear();
  assert.equal(label(1), "Open passenger door");
});

Deno.test("each canteen prompt retains its dish, language and independent greeting", () => {
  const room = new RoomLife("dining", new Group());
  for (const dish of menu) {
    const pose = { x: 9, z: dish.z, y: 0, yaw: 0 };
    for (const lang of ["zh", "en"]) {
      const prompt = () =>
        interactionHints(
          lang,
          { label: room.near(pose).label[lang] },
          undefined,
          true,
        );
      const order = prompt();
      assert.equal(order.action.keys, "G");
      assert.ok(
        order.action.label.toLowerCase().includes(dish[lang].toLowerCase()),
      );
      assert.equal(order.greetAction.keys, "Y");
      room.interact(pose);
      assert.equal(
        prompt().action.label,
        lang === "zh" ? "放回餐盘" : "Return tray",
      );
      room.interact(pose);
    }
  }
  room.dispose();
});
