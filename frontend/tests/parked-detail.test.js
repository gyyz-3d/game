import assert from "node:assert/strict";
import { Group, Scene } from "three";
import { ParkedDetail } from "../src/world/parked-detail.ts";

Deno.test("a parked campus car stays detailed from the undercroft, without reloading at the edge", async () => {
  let hd = true;
  const calls = [];
  const scene = new Scene();
  const preview = new ParkedDetail(scene, {
    model: (name) => hd ? "hd-" + name : name,
    parse: async (name) => {
      calls.push(name);
      return new Group();
    },
  }, [0xeeeeee]);
  const car = {
    mode: "car",
    city: false,
    paint: 0,
    pose: { x: 230, y: .12, z: 508, yaw: 0 },
  };
  const approach = async (distance) => {
    preview.update([car], { ...car.pose, z: 508 - distance }, false, true);
    await Promise.resolve();
    return preview.shows(car);
  };
  assert.equal(await approach(23), false);
  assert.equal(await approach(16), true);
  assert.equal(await approach(23), true);
  assert.equal(await approach(21), true);
  assert.deepEqual(calls, ["hd-YU7"]);
  assert.equal(await approach(25), false);
  assert.equal(scene.children.length, 0);
  hd = false;
  assert.equal(await approach(16), false);
  assert.equal(await approach(12), true);
  assert.deepEqual(calls, ["hd-YU7", "YU7"]);
  preview.clear();
  assert.equal(scene.children.length, 0);
});
