import assert from "node:assert/strict";
import { Group, Raycaster, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { portals } from "../src/world/portals.ts";
import {
  crossedSill,
  crossesDoor,
  fromDoor,
  nearbyDoor,
  walkThrough,
} from "../src/world/passage.ts";
import { doorwayView } from "../src/world/doorway-view.ts";
import { classify } from "../src/world/scenery-finishes.ts";
import { release, Stream } from "../src/world/stream.ts";
import { Motion } from "../src/world/motion.ts";

Deno.test("every walking handoff keeps direction, offset, floor and stride", () => {
  for (const door of portals) {
    for (const indoor of [false, true]) {
      const src = indoor ? door.inside : door.outside;
      const dst = fromDoor(indoor ? door.outside : door.inside);
      const pose = {
        ...src,
        x: src.x + .29 * Math.cos(src.yaw),
        z: src.z - .29 * Math.sin(src.yaw),
      };
      const forward = src.yaw - .17;
      const to = walkThrough(door, indoor, pose, forward, (p) => p.y + .01);
      assert.ok(Math.abs(to.x - dst.x - .29 * Math.cos(dst.yaw)) < 1e-5);
      assert.ok(Math.abs(to.z - dst.z + .29 * Math.sin(dst.yaw)) < 1e-5);
      assert.equal(to.y, dst.y + .01);
      assert.ok(Math.cos(to.yaw - dst.yaw + .17) > .999999);
      assert.equal(crossesDoor(to, door, !indoor, to.yaw), false);
      assert.equal(
        walkThrough(door, indoor, pose, forward, () => undefined).x,
        dst.x,
      );
      assert.equal(
        walkThrough(door, indoor, pose, forward, (p) => p.y + 1).z,
        dst.z,
      );
      const motion = new Motion();
      motion.facing = forward + .29;
      motion.speed = 1.7;
      motion.crossing(to.yaw - forward);
      assert.ok(Math.cos(motion.facing - to.yaw - .29) > .999999);
      assert.equal(motion.speed, 1.7);
    }
  }
});

Deno.test("a jump or light stick movement cannot miss the sill or switch dorms", () => {
  for (const door of portals) {
    const p = door.inside;
    for (const height of [0, 1.03]) {
      const pose = {
        ...p,
        x: p.x - .21 * Math.sin(p.yaw),
        z: p.z - .21 * Math.cos(p.yaw),
        y: p.y + height,
      };
      assert.equal(crossedSill(door, p.x, p.z, pose), door);
      assert.equal(crossedSill(door, pose.x, pose.z, p), undefined);
      assert.equal(
        crossedSill(door, p.x, p.z, { ...pose, y: p.y + 3.73 }),
        undefined,
      );
    }
  }
});

Deno.test("an outdoor jump crosses the entrance but a parallel walk or an upper floor does not", () => {
  for (const door of portals) {
    const p = door.outside;
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
    const pose = {
      ...p,
      x: p.x - .2 * s,
      z: p.z - .2 * c,
      y: p.y + 1.03,
    };
    assert.equal(crossedSill(undefined, p.x, p.z, pose, p.yaw), door);
    assert.equal(
      crossedSill(
        undefined,
        pose.x + .04 * c + .00001 * s,
        pose.z - .04 * s + .00001 * c,
        pose,
        p.yaw - Math.PI / 2,
      ),
      undefined,
    );
    assert.equal(
      crossedSill(undefined, p.x, p.z, { ...pose, y: p.y + 3 }, p.yaw),
      undefined,
    );
    assert.equal(crossedSill(undefined, pose.x, pose.z, p, p.yaw), undefined);
  }
});

Deno.test("only the threshold zone can remain resident; walking away cancels a speculative reload", async () => {
  const stream = new Stream(
    { catalog: { assets: {} } },
    { scene: new Group() },
    assert.fail,
  );
  for (const key of ["base", "courts", "hd-details-courts", "plaza"]) {
    stream.loaded.set(key, new Group());
  }
  stream.indoors(true, "courts");
  assert.deepEqual([...stream.loaded.keys()], [
    "base",
    "courts",
    "hd-details-courts",
  ]);
  stream.threshold("courts", false);
  assert.deepEqual([...stream.loaded.keys()], ["base"]);
  const request = Promise.withResolvers();
  let signal;
  stream.parse = (_, s) => {
    signal = s;
    return request.promise;
  };
  stream.threshold("courts", true);
  assert.equal(signal.aborted, false);
  const pending = stream.pending.get("courts").task;
  stream.threshold("courts", false);
  assert.equal(signal.aborted, true);
  request.resolve(new Group());
  await pending;
  assert.deepEqual([...stream.loaded.keys()], ["base"]);
  stream.dispose();
});

Deno.test("doorway crops contain real paving, retain canopy tags and own their geometry", async () => {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  async function model(id) {
    const data = await Deno.readFile(
      "../src/world/assets/guiyang-" + id + ".glb",
    );
    const root = (await loader.parseAsync(data.buffer, "")).scene;
    root.updateMatrixWorld(true);
    root.traverse((m) => {
      if (m.isMesh) {
        classify(
          m.geometry,
          id === "yizhong" ? "base" : id,
          m.name.replace(/^zone_/, ""),
        );
      }
    });
    return root;
  }
  const base = await model("yizhong");
  let released = 0;
  base.traverse((m) => {
    if (m.isMesh) m.geometry.addEventListener("dispose", () => released++);
  });
  for (
    const [id, zone] of [
      [1, "services"],
      [2, "residences"],
      [3, "centenary"],
      [4, "courts"],
      [5, "hill"],
      [6, "services"],
      [7, "sport"],
      [8, "hill"],
    ]
  ) {
    const detail = await model(zone);
    const exits = portals.filter((d) => d.room === id);
    const yard = doorwayView(exits[0], base, detail);
    yard.updateMatrixWorld(true);
    assert.equal(yard.children.length, id === 4 ? 4 : 1);
    for (const [i, mesh] of yard.children.entries()) {
      const g = mesh.geometry;
      const { position, color, leaf } = g.attributes;
      assert.ok(g.index.count > 300);
      assert.equal(position.count, color.count);
      assert.equal(position.count, leaf.count);
      if (id === 6) assert.ok(leaf.array.some((v) => v === 2));
      for (const j of g.index.array) {
        assert.ok(position.getZ(j) >= -1e-5);
        if (id === 4) assert.ok(Math.abs(position.getX(j)) <= 19.001);
      }
      const p = exits[i].inside;
      const ray = new Raycaster(
        new Vector3(
          p.x - 2.1 * Math.sin(p.yaw),
          p.y + 2,
          p.z - 2.1 * Math.cos(p.yaw),
        ),
        new Vector3(0, -1, 0),
        0,
        4,
      );
      assert.ok(ray.intersectObject(mesh).length, exits[i].label.en);
    }
    release(yard);
    release(detail);
    assert.equal(released, 0);
  }
  release(base);
  assert.ok(released > 0);
});

Deno.test("side approaches on the store and concert steps still enter the right opening", () => {
  for (const door of portals.filter((d) => d.apron)) {
    const { x, y, z, yaw } = door.outside;
    for (const depth of [1, 1.7, 2.2, 2.7]) {
      for (const side of [-.8, 0, .8]) {
        const p = {
          x: x - depth * Math.sin(yaw) + side * Math.cos(yaw),
          y,
          z: z - depth * Math.cos(yaw) - side * Math.sin(yaw),
          yaw,
        };
        assert.equal(nearbyDoor(p), door);
        assert.ok(crossesDoor(p, door, false, yaw));
        assert.equal(crossesDoor(p, door, false, yaw + Math.PI), false);
      }
    }
  }
});
