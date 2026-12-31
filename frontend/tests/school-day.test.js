import assert from "node:assert/strict";
import { Group } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { menu } from "../src/world/dining-menu.ts";
import { waypoints } from "../src/world/destinations.ts";
import { Pedestrians } from "../src/world/pedestrians.ts";
import {
  createInteriorPhysics,
  createPhysics,
  spawns,
} from "../src/world/physics.ts";
import { RoomPeople } from "../src/world/room-people.ts";
import { periodAt } from "../src/world/school-day.ts";
import catalog from "../../src/world/landmarks.json" with { type: "json" };

function chat() {
  const status = { setAttribute() {} };
  globalThis.document = {
    documentElement: { lang: "zh" },
    getElementById: () => status,
  };
  return status;
}

Deno.test("the manual slider and accelerated clock agree at each bell", () => {
  const expected = [
    [375, "arrival"],
    [480, "lesson"],
    [590, "break"],
    [600, "return"],
    [660, "lesson"],
    [700, "meal"],
    [795, "return"],
    [840, "lesson"],
    [985, "sports"],
    [1070, "meal"],
    [1120, "study"],
    [1260, "home"],
    [1350, "quiet"],
  ];
  for (const [minute, period] of expected) {
    assert.equal(periodAt(minute / 60), period);
    assert.equal(periodAt((minute + .04) / 60), period);
    assert.notEqual(periodAt((minute - .04) / 60), period);
  }
  assert.equal(periodAt(0), periodAt(24));
});

Deno.test("both lines stay on walkable ground and the crowd budget never splits a pair", async () => {
  chat();
  const physics = await createPhysics(spawns.default);
  const points = waypoints(physics, catalog.landmarks);
  const crowd = new Pedestrians(physics, points, "en");
  try {
    for (const lane of crowd.lanes.filter((l) => l.periods)) {
      assert.ok(crowd.open(lane), lane.stop);
      const { from, to } = lane;
      for (let i = 0; i <= 40; i++) {
        const f = i / 40;
        const ground = physics.standing(
          from.x + f * (to.x - from.x),
          from.z + f * (to.z - from.z),
        );
        assert.ok(
          Math.abs(ground - from.y - f * (to.y - from.y)) < .02,
          lane.stop,
        );
      }
    }
    for (
      const [id, hour] of [
        ["entrance", 7.75],
        ["dezhong-study", 9.9],
        ["qiyi-study", 10.05],
        ["senxun-study", 13.5],
        ["dining", 12],
        ["hall-3", 12],
        ["hall-6", 12],
        ["sport", 16.75],
        ["south-courts", 17],
        ["library", 19.5],
        ["residences", 21.5],
      ]
    ) {
      for (const quality of [0, 1, 2]) {
        crowd.update(0, points[id], true, { hour, quality, elapsed: 0 });
        const active = crowd.pool.filter((s) => s.lane);
        assert.ok(active.length <= 2 + 2 * quality);
        assert.ok(
          active.some((s) => s.lane.stop === id && s.lane.together),
          id,
        );
        for (const s of active) {
          if (s.lane.companion) assert.equal(s.partner?.partner, s);
        }
      }
      const pair = crowd.pool.find((s) =>
        s.lane?.stop === id && s.lane.together
      );
      const ends = new Set();
      for (let k = 0; k < 760; k++) {
        crowd.update(.05, points[id], true, {
          hour,
          quality: 2,
          elapsed: k * .05,
        });
        if (pair.fraction === 0 || pair.fraction === 1) ends.add(pair.fraction);
        for (const other of crowd.pool) {
          if (!other.lane || other === pair) continue;
          assert.ok(
            Math.hypot(pair.pose.x - other.pose.x, pair.pose.z - other.pose.z) >
              .8,
            id,
          );
        }
      }
      assert.equal(ends.size, 2, id);
    }
    crowd.update(0, points.residences, true, {
      hour: 23,
      quality: 2,
      elapsed: 0,
    });
    assert.equal(crowd.count, 0);
    assert.equal(crowd.nearby, false);
  } finally {
    crowd.dispose();
    physics.dispose();
    delete globalThis.document;
  }
});

Deno.test("a pair waits for a greeting, yields in its lane and turns back for class without teleporting", async () => {
  const status = chat();
  const physics = await createPhysics(spawns.default);
  const points = waypoints(physics, catalog.landmarks);
  const crowd = new Pedestrians(physics, points, "zh");
  try {
    const origin = points["qiyi-study"];
    const env = { hour: 9.9, quality: 1, elapsed: 0 };
    const tick = (pose, frames = 1, dt = .05) => {
      for (let i = 0; i < frames; i++) {
        env.elapsed += dt;
        crowd.update(dt, pose, true, env);
      }
    };
    tick(origin);
    const walker = crowd.pool.find((s) =>
      s.lane?.together && s.pose.x - origin.x < 5
    );
    const friend = walker.partner;
    const player = { ...walker.pose, z: walker.pose.z - 1 };
    tick(player, 1, 0);
    const greeted = crowd.peer;
    assert.ok(greeted === walker || greeted === friend);
    const x = greeted.pose.x;
    crowd.greet();
    assert.match(status.textContent, /下课/);
    tick(player, 44);
    assert.equal(greeted.pose.x, x);
    assert.ok(
      greeted.partner.pose.x > x + .3 && greeted.partner.pose.x <= x + .801,
    );
    tick(origin, 70);
    assert.ok(greeted.pose.x > x + 2);
    assert.ok(Math.abs(walker.pose.x - friend.pose.x) < .08);
    const blocker = { ...walker.pose, x: walker.pose.x + 1.8 };
    tick(blocker, 70);
    assert.ok(blocker.x - walker.pose.x >= .819);
    assert.ok(Math.abs(walker.pose.x - friend.pose.x) < .801);
    const before = { ...walker.pose };
    env.hour = 10.05;
    tick(origin, 1, 0);
    assert.deepEqual(walker.pose, before);
    tick(origin, 40);
    assert.ok(walker.pose.x < before.x - 1);
    assert.ok(Math.abs(walker.pose.x - friend.pose.x) < .15);
  } finally {
    crowd.dispose();
    physics.dispose();
    delete globalThis.document;
  }
});

Deno.test("a greeting at either turnaround keeps both walkers together for the next lap", async () => {
  chat();
  const physics = await createPhysics(spawns.default);
  const points = waypoints(physics, catalog.landmarks);
  const crowd = new Pedestrians(physics, points, "zh");
  try {
    const origin = points["qiyi-study"];
    const player = { ...origin, x: origin.x + 13, z: origin.z + .36 };
    const env = { hour: 9.9, quality: 0, elapsed: 0 };
    const tick = () => {
      env.elapsed += .05;
      crowd.update(.05, player, true, env);
      const [a, b] = crowd.pool;
      assert.equal(a.direction, b.direction);
      assert.ok(Math.abs(a.pose.x - b.pose.x) <= .801);
    };
    tick();
    const [a, b] = crowd.pool;
    const arrive = (end) => {
      for (
        let i = 0;
        i < 340 && (a.fraction !== end || b.fraction !== end);
        i++
      ) tick();
      assert.equal(a.fraction, end);
      assert.equal(b.fraction, end);
    };
    arrive(1);
    assert.equal(crowd.peer, a);
    crowd.greet();
    for (let i = 0; i < 46; i++) tick();
    assert.equal(a.fraction, 1);
    assert.equal(b.fraction, 1);
    player.x = origin.x + .1;
    player.z = origin.z - 1.8;
    arrive(0);
    assert.equal(crowd.peer, b);
    crowd.greet();
    arrive(1);
    arrive(0);
  } finally {
    crowd.dispose();
    physics.dispose();
    delete globalThis.document;
  }
});

Deno.test("indoor cohorts follow the same clock and clear stale batches and conversations", () => {
  const status = chat();
  try {
    for (
      const [id, peak, off, x, y, z] of [
        ["class", 11, 12, 0, 3.73, 0],
        ["dining", 12, 11, 7.7, 0, -7.5],
        ["gym", 17, 12, 0, 0, 0],
        ["library", 20, 17, 0, 0, 0],
        ["dorm", 21.5, 11, 0, 0, 0],
      ]
    ) {
      const room = new RoomPeople(id, new Group(), {
        cameraDistance: () => 100,
      });
      try {
        const tick = (hour, dt = 0) => {
          room.update(dt, { x, y, z, yaw: 0 }, undefined, y + 1.6, hour);
          return room.count;
        };
        const full = tick(peak);
        const initial = room.students.filter((s) => s.batched);
        assert.ok(full > tick(off), id);
        assert.equal(tick(peak), full);
        assert.deepEqual(room.students.filter((s) => s.batched), initial);
        if (id === "dining") {
          const early = tick(11);
          const group = tick(700 / 60);
          assert.ok(early < group && group < full);
          assert.equal(tick(702 / 60), full);
          room.greet();
          assert.match(status.textContent, /吃饭/);
          assert.equal(tick(23, .5), 1);
        }
        assert.equal(tick(23, 3), 0);
        assert.ok(!room.nearby);
        assert.ok([...room.batches.values()].every((b) => !b.visible));
      } finally {
        room.dispose();
      }
    }
  } finally {
    delete globalThis.document;
  }
});

Deno.test("parked cars close and reopen cached routes without per-frame sweeps", async () => {
  chat();
  const physics = await createPhysics(spawns.default);
  const points = waypoints(physics, catalog.landmarks);
  const crowd = new Pedestrians(physics, points, "zh");
  try {
    const origin = points["qiyi-study"];
    const cars = new Set();
    let sweeps = 0;
    const passable = physics.passable.bind(physics);
    physics.passable = (...args) => {
      sweeps++;
      return passable(...args);
    };
    const tick = () => {
      physics.syncCars(cars);
      crowd.update(.05, origin, true, { hour: 9.9, quality: 0, elapsed: 0 });
    };
    tick();
    const [a, b] = crowd.pool;
    const lane = a.lane;
    const car = { ...a.pose, x: a.pose.x + 2, yaw: Math.PI / 2 };
    const onPath = car.z;
    cars.add(car);
    tick();
    assert.notEqual(a.lane, lane);
    assert.notEqual(b.lane, lane.companion);
    const parked = sweeps;
    for (let i = 0; i < 45; i++) {
      tick();
      for (const s of [a, b]) {
        assert.ok(physics.standing(s.pose.x, s.pose.z) !== undefined);
      }
    }
    assert.equal(sweeps, parked);
    car.z += 7;
    tick();
    assert.equal(a.lane, lane);
    car.z = onPath;
    tick();
    assert.notEqual(a.lane, lane);
    cars.clear();
    tick();
    assert.equal(a.lane, lane);
  } finally {
    crowd.dispose();
    physics.dispose();
    delete globalThis.document;
  }
});

Deno.test("gym warmups use one nearby simple rig even without a wardrobe", () => {
  chat();
  const room = new RoomPeople("gym", new Group(), {
    cameraDistance: () => 100,
  });
  try {
    const p = { x: -5, y: .02, z: 3.2, yaw: 1.57 };
    let raised = 0;
    for (let i = 0; i < 200; i++) {
      room.update(.05, p, undefined, 1.6, 17);
      const bodies = [...room.rigs].filter(([key, m]) =>
        typeof key === "string" && m.root.visible
      );
      assert.ok(bodies.length <= 1);
      if (bodies.length) {
        raised = Math.max(
          raised,
          bodies[0][1].shadowRig.limbs[1].shoulderJoint.rotation.z,
        );
      }
    }
    assert.ok(raised > 2);
    room.update(.05, p, undefined, 1.6, 11);
    assert.ok(room.peer.batched);
  } finally {
    room.dispose();
    delete globalThis.document;
  }
});

const assets = new URL("../../src/world/assets/", import.meta.url);
Deno.test({
  name:
    "dining queues keep all five pickup areas and tray turns clear on both floor meshes",
  ignore: Deno.permissions.querySync({ name: "read", path: assets }).state !==
    "granted",
  async fn() {
    chat();
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    try {
      for (const level of ["medium", "high"]) {
        const file = new URL(level + "/room-dining.glb", assets);
        const root =
          (await loader.parseAsync((await Deno.readFile(file)).buffer, ""))
            .scene;
        const shell = root.getObjectByName("collision").geometry;
        const p = { x: 8.8, y: .02, z: menu[0].z, yaw: -Math.PI / 2 };
        const body = await createInteriorPhysics(
          p,
          shell.attributes.position.array,
          shell.index.array,
        );
        const room = new RoomPeople("dining", root, body);
        try {
          const queue = room.students.filter((s) => !s.seat && s.pose.x > 6);
          assert.equal(queue.length, 5);
          for (const { z } of menu) {
            room.update(.05, { ...p, z }, undefined, 1.63, 12);
            for (const s of queue) {
              const q = s.pose;
              assert.ok(s.batched);
              assert.ok(
                Math.abs(body.standing(q.x, q.z, "walk", q.yaw, .1) - q.y) <
                  .03,
              );
              // Order radius, full forward reach including rim, then
              // shoulder clearance independent of the player's heading.
              assert.ok(Math.hypot(q.x - 9.033, q.z - z) > 1.277 + .56 + .4);
            }
          }
        } finally {
          room.dispose();
          body.dispose();
        }
      }
    } finally {
      delete globalThis.document;
    }
  },
});
