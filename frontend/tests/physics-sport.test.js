import assert from "node:assert/strict";
import { distance, Motion } from "../src/world/motion.ts";
import { createPhysics, spawns } from "../src/world/physics.ts";
import { portals } from "../src/world/portals.ts";
import { pathTo } from "../src/world/walk-path.ts";

Deno.test("stadium stairs connect both levels and both tracks without shortcutting the rails", async () => {
  const p = await createPhysics(spawns.entrance);
  const motion = new Motion();
  const input = {
    held: () => 0,
    steer: [0, 0],
    takeJump: () => false,
    pitch: 0,
  };
  const go = (target) => {
    const path = pathTo(p, p.pose, target);
    assert.deepEqual(path.at(-1), target);
    for (const point of path) {
      let frames = 30 + Math.ceil(18 * distance(p.pose, point));
      while (distance(p.pose, point) > .17 && frames-- > 0) {
        motion.advance(p, input, 1 / 30, point);
      }
      assert.ok(distance(p.pose, point) <= .17);
      assert.ok(Math.abs(point.y - p.pose.y) < .25);
    }
  };
  const { outside } = portals.find((g) => g.room === 7);
  p.teleport(outside);
  assert.ok(p.grounded);
  assert.ok(Math.abs(outside.y - .9) < .03);
  const lower = { x: 115.524, z: 517.973, y: 1.045, yaw: 0 };
  const upper = { ...lower, y: 6.12 };
  go(lower);
  assert.ok(!p.passable(lower, upper));
  go(upper);
  go(lower);
  go(outside);
  for (
    const [x, z, y] of [[136.8, 445.3, 10.87], [170.8, 304.2, 3.64], [
      511.8,
      484.6,
      2.85,
    ]]
  ) {
    assert.ok(Math.abs(p.standing(x, z, "walk", 0, y) - y) < .06);
    go({ x, z, y, yaw: 0 });
  }
  p.dispose();
});
