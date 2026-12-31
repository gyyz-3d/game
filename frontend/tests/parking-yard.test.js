import assert from "node:assert/strict";
import { Group } from "three";
import {
  bayCentres,
  clubBench,
  clubBoard,
  courtAngle,
  parkingCourts,
  parkingSign,
  stopDepth,
  stopHeight,
  stopLength,
  wheelStops,
} from "../src/world/parking-layout.ts";
import { parkingYards } from "../src/world/parking-yard.ts";
import { createPhysics } from "../src/world/physics.ts";
import { release } from "../src/world/stream.ts";

function near(a, b) {
  assert.ok(Math.abs(a - b) < .00001, a + " ≠ " + b);
}

Deno.test("each teaching group has four bay surfaces and eight paired stops aligned with collision", () => {
  const root = new Group();
  parkingYards(root);
  assert.equal(root.children.length, 3);
  for (const [id, court] of parkingCourts.entries()) {
    const mesh = root.getObjectByName("parking_court_" + id);
    near(mesh.position.x, court.x);
    near(mesh.position.z, court.z);
    near(mesh.rotation.y, -courtAngle);
    const p = mesh.geometry.attributes.position;
    const centres = bayCentres(court.lateral);
    assert.equal(centres.length, 4);
    const stops = [];
    wheelStops(
      court.lateral,
      court.along,
      (x, z) => stops.push({ x, z, us: [], vs: [], base: [] }),
    );
    assert.equal(stops.length, 8);
    const bays = centres.map((x) => ({ x, us: [], vs: [] }));
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      assert.ok(z > 8 && z < 27, "inside the south courtyard");
      if (Math.abs(y - .108) < .00001) {
        const bay = bays.find((b) => Math.abs(x - b.x) < 1.56);
        bay.us.push(x - bay.x);
        bay.vs.push(z - court.along);
      }
      if (
        Math.abs(y - (.10 + stopHeight)) < .00001 || Math.abs(y - .10) < .00001
      ) {
        const stop = stops.find((t) =>
          Math.abs(x - t.x) < .34 && Math.abs(z - t.z) < .1
        );
        assert.ok(stop, "no extra stops outside the collision layout");
        if (y < .11) stop.base.push(z - stop.z);
        else {
          stop.us.push(x - stop.x);
          stop.vs.push(z - stop.z);
        }
      }
    }
    for (const bay of bays) {
      assert.equal(bay.us.length, 4);
      near(Math.max(...bay.us) - Math.min(...bay.us), 3.11);
      near(Math.max(...bay.vs) - Math.min(...bay.vs), 5.83);
    }
    for (const { us, vs, base } of stops) {
      for (const sign of [-1, 1]) {
        const edge = sign < 0 ? Math.min : Math.max;
        near(edge(...us), sign * stopLength / 2);
        near(edge(...vs), sign * .046);
        near(edge(...base), sign * stopDepth / 2);
      }
    }
  }
  release(root);
});

Deno.test("the activity corners stay on the islands and unload with the three yard batches", () => {
  const root = new Group();
  parkingYards(root);
  let released = 0;
  const posters = new Set();
  for (const mesh of root.children) {
    const { geometry } = mesh;
    assert.equal(mesh.children.length, 0);
    assert.ok(geometry.index.count > 0);
    geometry.addEventListener("dispose", () => released++);
    const { position, color } = geometry.attributes;
    const print = [];
    let seat = false, board = false;
    for (let i = 0; i < position.count; i++) {
      const u = position.getX(i), v = position.getZ(i), y = position.getY(i);
      if (y < .30) continue;
      assert.ok(Math.abs(u) >= 8.66 && Math.abs(u) <= 19.74);
      assert.ok(v >= 10.65 && v <= 24.15);
      if (u > 0 || Math.abs(v - parkingSign.v) < .2) continue;
      if (v > parkingSign.v) {
        assert.ok(Math.abs(v - clubBench.v) < 1.14 && y <= 1);
        if (Math.abs(y - .56) < .001) seat = true;
      } else {
        assert.ok(Math.abs(v - clubBoard.v) <= clubBoard.width / 2 + .001);
        if (Math.abs(y - clubBoard.height) < .001) board = true;
        if (
          v > clubBoard.v + .2 && y > 1.08 && y < 1.96 && u > clubBoard.u + .067
        ) {
          print.push(color.getX(i), color.getY(i), color.getZ(i));
        }
      }
    }
    assert.ok(board && seat && print.length);
    posters.add(print.join(","));
  }
  assert.equal(posters.size, 3);
  release(root);
  assert.equal(released, 3);
});

Deno.test("cameras stop at the boards and parking signs while both side walks stay clear", async () => {
  const body = await createPhysics(parkingCourts[0].car);
  const c = Math.cos(courtAngle), s = Math.sin(courtAngle);
  for (const { x, z } of parkingCourts) {
    const point = (u, v, y = 1.7) => [x + u * c - v * s, y, z + u * s + v * c];
    for (const side of [-1, 1]) {
      near(
        body.cameraDistance(point(side * 7.95, 11), point(side * 7.95, 23)),
        12,
      );
      const u = side * parkingSign.u;
      assert.ok(
        body.cameraDistance(
          point(u, parkingSign.v - 1),
          point(u, parkingSign.v + 1),
        ) < 1,
      );
    }
    for (const v of [clubBoard.v - .75, clubBoard.v + .75]) {
      const span = (y) =>
        body.cameraDistance(point(-8, v, y), point(-10, v, y));
      assert.ok(span(1.6) < 1);
      near(span(2.3), 2);
    }
  }
  body.dispose();
});
