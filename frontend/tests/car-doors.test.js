import assert from "node:assert/strict";
import { Group, Mesh, PerspectiveCamera, Scene } from "three";
import { Avatar } from "../src/world/avatar.ts";
import { Fleet } from "../src/world/places.ts";
import { Parking } from "../src/world/parking.ts";
import { createPhysics, spawns } from "../src/world/physics.ts";

Deno.test("the door sweep must clear the wall, even when the landing is free", () => {
  const parking = new Parking(new Scene());
  const car = { x: 0, y: .12, z: 0, yaw: 0 };
  const body = {
    standing: (x, z) => x < 0 && z < 0 ? undefined : .12,
    passable: () => true,
  };
  assert.ok(parking.carAccess(body, car).x > 1.5);
  body.standing = (_, z) => z < 0 ? undefined : .12;
  assert.equal(parking.carAccess(body, car), undefined);
});

Deno.test("boarding, cabin switch and dismount preserve the selected door and its glass", async () => {
  const stream = {
    model: (name) => name,
    parse: () => {
      const group = new Group();
      for (
        const name of [
          "door10",
          "door10_paint",
          "pane10",
          "door11",
          "door12",
          "door13",
        ]
      ) {
        const mesh = new Mesh();
        mesh.name = name;
        group.add(mesh);
      }
      return group;
    },
  };
  const scene = new Scene(), parking = new Parking(scene);
  const body = await createPhysics(spawns.default), fleet = new Fleet();
  const avatar = new Avatar(), camera = new PerspectiveCamera();
  const vehicle = parking.parked("car", 1), car = vehicle.pose;
  const foot = parking.carAccess(body, car);
  const tick = (dt) =>
    fleet.update(body.pose, false, 0, 0, dt, camera, avatar, body);
  const joint = (name) => fleet.root.getObjectByName(name).parent;
  await fleet.change(stream, "car", false, 1, {
    enter: true,
    car,
    foot,
    vehicle,
  });
  parking.board(vehicle);
  body.teleport(car, "car");
  assert.equal(tick(.14), "sopenCar");
  tick(.5);
  const angle = joint("door10").rotation.y;
  assert.ok(angle < 0);
  assert.equal(joint("door10"), joint("pane10"));
  assert.equal(joint("door10"), joint("door10_paint"));
  assert.equal(tick(.96), "scloseCar");
  assert.ok(fleet.transitioning);
  assert.equal(tick(.55), "signite");
  assert.ok(!fleet.transitioning);
  fleet.toggleDoor(0, body);
  tick(.5);
  await fleet.switchView(stream, true);
  tick(0);
  assert.equal(joint("pane10").rotation.y, angle);
  const exit = parking.leave(body, false);
  body.teleport(exit);
  await fleet.change(stream, "walk", false, 0, {
    car: vehicle.pose,
    foot: exit,
    enter: false,
    vehicle,
  });
  tick(1.53);
  tick(.56);
  parking.update(0, body, false, false, "walk", fleet.parked);
  assert.equal(scene.getObjectByName("parking-1"), undefined);
  assert.equal(parking.door(exit), 2);
  fleet.toggleDoor(2, body);
  tick(.5);
  assert.ok(joint("door12").rotation.y < 0);
  for (const name of ["door10", "door11", "door13"]) {
    assert.ok(!joint(name).rotation.y);
  }
  fleet.clear();
  parking.dispose();
  avatar.dispose();
  body.dispose();
});
