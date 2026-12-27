import assert from "node:assert/strict";
import { Group } from "three";
import { RoomLife } from "../src/world/room-life.ts";

const pose = (x, y, z) => ({ x, y, z, yaw: 0 });

Deno.test("room prompts use the current floor, both bridge wings and actual chair height", () => {
  const hall = new RoomLife("bridge", new Group());
  const desk = hall.interact(pose(.437, 3.73, 2.631));
  assert.equal(desk.label.zh, "坐下听课");
  assert.equal(desk.seat.x, .868);
  assert.equal(desk.seat.y, 4.19);
  assert.equal(hall.interact(pose(4.16, .68, 110.159)).cue, "sbell");
  for (const y of [-3.05, .68, 4.41, 8.14, 11.87]) {
    assert.equal(
      hall.near(pose(27.76, y, 69.94)).label.zh,
      "材料科学 · 学科展板",
    );
    assert.equal(
      hall.near(pose(31.09, y + .02, 69.15)).label.en,
      "Physics exhibit",
    );
    assert.equal(hall.near(pose(31.09, y + .82, 69.15)), undefined);
  }
});

Deno.test("the dining counter alternates between ordering and returning, then clears the table on standing", () => {
  const root = new Group();
  const life = new RoomLife("dining", root);
  const counter = pose(9.03, .02, -4.74);
  const chair = pose(-7.085, 0, -3.173);
  assert.equal(life.interact(chair).cue, undefined);
  assert.equal(life.interact(counter).cue, "smeal");
  assert.equal(life.interact(counter).label.zh, "放回餐盘");
  life.interact(counter);
  assert.equal(life.near(chair).label.en, "Sit down to eat");
  assert.equal(root.children.length, 0);
  assert.equal(life.interact(chair).seat.z, -3.594);
  life.update(.5);
  assert.equal(root.children.length, 1);
  life.stand();
  assert.equal(root.children.length, 0);
  assert.equal(life.near(chair).label.en, "Sit at the table");
});

Deno.test("a backpack can be returned in either dorm and reading uses separate journal and seat prompts", () => {
  const root = new Group();
  const dorm = new RoomLife("dorm", root);
  const bag = dorm.interact(pose(-2.312, .028, -.785)).backpack;
  assert.equal(bag, true);
  dorm.dispose();
  const returning = new RoomLife("dorm", root, bag);
  assert.equal(returning.interact(pose(1.65, .028, -1.3)).backpack, false);
  const library = new RoomLife("library", root);
  assert.match(library.interact(pose(-6.49, 0, 11.58)).note.zh, /本期推荐/);
  assert.equal(library.interact(pose(6.5, 0, 9.56)).seat.y, .5);
});
