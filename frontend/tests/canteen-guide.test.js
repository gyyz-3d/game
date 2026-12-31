import assert from "node:assert/strict";
import { Group } from "three";
import { mealBearing, mealTarget } from "../src/world/canteen-guide.ts";
import { counterX, menu } from "../src/world/dining-menu.ts";
import { diningSeats, RoomLife } from "../src/world/room-life.ts";

Deno.test("meal compass follows the camera and yields to the seat or counter interaction", () => {
  const life = new RoomLife("dining", new Group());
  const order = { x: counterX, y: 0, z: menu[0].z, yaw: 0 };
  const [x, z] = diningSeats[1];
  const aisle = { ...order, x: x + 2, z };
  assert.equal(mealBearing(life, order, "en"), undefined);
  life.interact(order);
  assert.equal(mealTarget(life, order).full, true);
  for (
    const [yaw, arrow] of [[0, "←"], [Math.PI / 2, "↑"], [-Math.PI / 2, "↓"], [
      Math.PI * 5,
      "→",
    ]]
  ) {
    assert.match(
      mealBearing(life, { ...aisle, yaw }, "en"),
      new RegExp("Seat +" + arrow + " +2 m"),
    );
  }
  const nearby = { ...aisle, x: x + .8 };
  assert.equal(mealBearing(life, nearby, "zh"), undefined);
  life.interact(nearby);
  life.update(6);
  assert.equal(mealTarget(life, aisle), undefined);
  life.stand();
  assert.equal(mealTarget(life, aisle).full, false);
  assert.match(
    mealBearing(life, { ...aisle, yaw: mealTarget(life, aisle).yaw }, "zh"),
    /还盘 +↑/,
  );
  for (const { z } of menu) {
    assert.equal(mealBearing(life, { ...order, z }, "zh"), undefined);
  }
  life.interact(order);
  assert.equal(mealTarget(life, aisle), undefined);
  life.dispose();
});
