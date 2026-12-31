import assert from "node:assert/strict";
import { Group, Matrix4, Texture, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { waypoints } from "../src/world/destinations.ts";
import { Pedestrians } from "../src/world/pedestrians.ts";
import { createPhysics, spawns } from "../src/world/physics.ts";
import { occupants } from "../src/world/room-people-data.ts";
import { RoomPeople } from "../src/world/room-people.ts";
import { Wardrobe } from "../src/world/walker.ts";
import { classmate } from "../src/world/walker-student.ts";
import catalog from "../../src/world/landmarks.json" with { type: "json" };

function chat() {
  const status = { setAttribute() {} };
  globalThis.document = {
    documentElement: { lang: "zh" },
    getElementById: () => status,
  };
  return status;
}

Deno.test("student identity follows the route and pinned hair clears satchels", () => {
  const styles = Array.from(
    { length: 200 },
    (_, i) => classmate(250 + i / 10, 80, true),
  );
  assert.equal(new Set(styles.map((s) => s.face)).size, 5);
  assert.equal(new Set(styles.map((s) => s.bag?.cloth)).size, 6);
  for (const [i, style] of styles.entries()) {
    assert.deepEqual(style, classmate(250 + i / 10, 80, true));
    assert.ok(!style.ponytail || !style.bag || style.pinned);
    assert.ok(style.height >= .915 && style.height < 1.03);
    assert.equal(classmate(250 + i / 10, 80, false).bag, undefined);
  }
});

Deno.test("pairs, reader and runners stand on open campus routes and stay within the crowd budget", async () => {
  const physics = await createPhysics(spawns.default);
  const points = waypoints(physics, catalog.landmarks);
  const status = chat();
  const crowd = new Pedestrians(physics, points, "zh");
  try {
    const visit = (name, quality = 1, elapsed = 1.2, season = "summer") => {
      crowd.update(.1, points[name], true, { quality, season, elapsed });
      assert.ok(crowd.count <= 2 + quality * 2);
      return crowd.pool.filter((s) => s.lane);
    };
    // Arms sweep a wider arc than the walking capsule on a full stretch.
    for (const lane of crowd.lanes) {
      if (!lane.activity || lane.length) continue;
      for (let k = 0; k < 12; k++) {
        const angle = k * Math.PI / 6;
        const floor = physics.standing(
          lane.from.x + .78 * Math.cos(angle),
          lane.from.z + .78 * Math.sin(angle),
        );
        assert.ok(Math.abs(floor - lane.from.y) < .15, lane.activity);
      }
    }
    const pair = visit("entrance", 0);
    const first = pair.find((s) => s.lane.activity === "chat");
    const second = pair.find((s) => s.lane.activity === "listen");
    const identity = first.lane.style;
    const elbow = (s) => s.avatar.shadowRig.limbs[0].elbow.rotation.x;
    assert.ok(elbow(first) > elbow(second) + 1);
    visit("entrance", 0, 4.9);
    assert.ok(elbow(second) > elbow(first) + 1);
    crowd.greet();
    assert.match(status.textContent, /同学/);
    const book = visit("library").find((s) => s.lane.activity === "read");
    assert.equal(crowd.book.parent, book.avatar.root);
    const paperback = crowd.book;
    let released = 0;
    for (const resource of [paperback.geometry, paperback.material]) {
      resource.addEventListener("dispose", () => released++);
    }
    assert.equal(
      visit("sport").filter((s) =>
        s.lane.activity === "jog" || s.lane.activity === "stretch"
      ).length,
      2,
    );
    assert.equal(paperback.parent, null);
    assert.equal(visit("hall-6").filter((s) => s.lane.companion).length, 2);
    const runner = visit("south-courts").find((s) => s.lane.activity === "jog");
    assert.ok(runner.pace > 2.8 && !runner.avatar.backpack);
    const again = visit("entrance", 2, 6, "winter").find((s) =>
      s.lane.activity === "chat"
    );
    assert.equal(again.avatar.student, identity);
    assert.equal(again.avatar.suitIndex, 1);
    assert.equal(again.avatar.backpack, !!identity.bag);
    visit("library", 2);
    assert.equal(crowd.book, paperback);
    crowd.dispose();
    assert.equal(released, 2);
  } finally {
    physics.dispose();
    delete globalThis.document;
  }
});

const assets = new URL("../../src/world/assets/", import.meta.url);
for (const level of ["medium", "high"]) {
  Deno.test({
    name: level +
      " readers keep a hand on the book and seated classmates return to their batch",
    ignore: Deno.permissions.querySync({ name: "read", path: assets }).state !==
      "granted",
    async fn() {
      const bytes = await Deno.readFile(new URL(level + "/walker.glb", assets));
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const { scene } = await loader.parseAsync(bytes.buffer, "");
      const models = new Wardrobe(scene, new Texture());
      const physics = await createPhysics(spawns.default);
      const points = waypoints(physics, catalog.landmarks);
      const status = chat();
      const crowd = new Pedestrians(physics, points, "en");
      const room = new RoomPeople("class", new Group(), {
        cameraDistance: () => 100,
      });
      try {
        const env = { quality: 2, season: "spring", elapsed: 2 };
        const tick = () => crowd.update(.1, points.library, true, env, models);
        for (let i = 0; i < 44; i++) {
          crowd.update(1 / 60, points["south-courts"], true, env, models);
        }
        const runner = crowd.pool.find((s) => s.lane?.activity === "jog");
        assert.ok(runner.avatar.gait.speed > 2);
        crowd.update(1 / 60, points.library, true, env, models);
        const reader = crowd.peer;
        assert.equal(reader, runner);
        assert.equal(reader.lane.activity, "read");
        const fig = reader.avatar.figure;
        assert.equal(
          fig.head.geometry,
          models.part("face" + reader.lane.style.face),
        );
        assert.equal(fig.jacket.geometry, models.part("outfit1"));
        const handGap = (side) =>
          new Vector3(side * .259, .76, 0)
            .applyMatrix4(fig.joints[side < 0 ? 10 : 12])
            .distanceTo(
              crowd.book.position.clone().add(new Vector3(side * .16, 0, .028)),
            );
        for (let i = 0; i < 22; i++) {
          for (const side of [-1, 1]) {
            assert.ok(
              handGap(side) < .045,
              "runner to reader, frame " + i + ", side " + side + ", gap " +
                handGap(side),
            );
          }
          crowd.update(1 / 60, points.library, true, env, models);
        }
        crowd.greet();
        assert.match(status.textContent, /pages/);
        for (let i = 0; i < 30; i++) {
          tick();
          assert.ok(fig.joints.every((j) => j.elements.every(Number.isFinite)));
          assert.ok(handGap(-1) < .045);
          if (i === 5) {
            assert.ok(
              reader.avatar.shadowRig.limbs[1].shoulderJoint.rotation.z > 1.3,
            );
          }
        }
        assert.ok(reader.avatar.shadowRig.head.rotation.x < -.3);
        crowd.update(0, points.library, false, env);
        assert.equal(reader.avatar.figure, undefined);
        const player = { x: -.17, y: 0, z: -11.622, yaw: 0 };
        room.update(.1, player, models);
        room.update(.1, player, models);
        const seat = room.peer;
        assert.ok(seat.seat && !seat.batched);
        const pose = { ...seat.pose };
        room.greet();
        room.update(.4, player, models);
        const actor = room.rigs.get(seat.look);
        assert.deepEqual(seat.pose, pose);
        assert.equal(actor.posture, "seated");
        assert.ok(actor.shadowRig.head.rotation.x > .08);
        assert.ok(!actor.backpack && !actor.figure.bag.visible);
        room.update(2, player);
        assert.ok(seat.batched && !actor.figure);
      } finally {
        room.dispose();
        crowd.dispose();
        physics.dispose();
        models.dispose();
        models.thread.dispose();
        delete globalThis.document;
      }
    },
  });
}

Deno.test("all static classmates keep their hair, tint and head transform through a greeting without a wardrobe", () => {
  chat();
  const pose = new Matrix4();
  const matrixAt = (room, student) => {
    const head = room.batches.get(student.haircut);
    const family = room.students.filter((s) =>
      s.batched && s.haircut === student.haircut
    );
    assert.equal(head.count, family.length);
    assert.ok(family.includes(student));
    head.getMatrixAt(family.indexOf(student), pose);
    return head;
  };
  let total = 0, buns = 0, reverse = 0, warm = 0;
  for (const name of Object.keys(occupants)) {
    let target;
    const room = new RoomPeople(name, new Group(), {
      cameraDistance: (_origin, [x, , z]) =>
        x === target.x && z === target.z ? 100 : 0,
    });
    try {
      for (const student of room.students) {
        if (student.path) continue;
        target = student.pose;
        const player = {
          x: target.x - .7,
          y: student.floor,
          z: target.z,
          yaw: 0,
        };
        room.update(0, player);
        assert.equal(room.peer, student);
        const head = matrixAt(room, student);
        const before = pose.clone();
        const version = head.instanceMatrix.version;
        room.update(0, player);
        assert.equal(head.instanceMatrix.version, version);
        room.greet();
        room.update(0, player);
        assert.ok(!student.batched);
        const actor = room.rigs.get(student.look);
        actor.root.updateMatrixWorld();
        const live = actor.shadowRig.head;
        for (const key of ["position", "color", "uv"]) {
          assert.deepEqual(
            head.geometry.attributes[key].array,
            live.geometry.attributes[key].array,
          );
        }
        assert.ok(
          live.matrixWorld.elements.every((v, i) =>
            Math.abs(v - before.elements[i]) < .00001
          ),
          name,
        );
        room.update(.42, player);
        assert.ok(actor.shadowRig.limbs[1].shoulderJoint.rotation.z > 1.3);
        room.update(1.4, player);
        assert.equal(matrixAt(room, student), head);
        assert.deepEqual(pose.elements, before.elements);
        total++;
        if (student.style.pinned) buns++;
        if (student.style.face === 7) reverse++;
        if (student.style.warm) warm++;
      }
      assert.ok(room.batches.size <= 15);
    } finally {
      room.dispose();
    }
  }
  delete globalThis.document;
  assert.deepEqual([total, buns, reverse, warm], [172, 21, 50, 87]);
});
