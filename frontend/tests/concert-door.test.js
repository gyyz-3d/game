import assert from "node:assert/strict";
import { Group, Raycaster, Texture, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { Interior } from "../src/world/places.ts";
import { portals } from "../src/world/portals.ts";
import { crossesDoor } from "../src/world/passage.ts";

Deno.test("concert south opening stays clear through a shell upgrade and downgrade", async () => {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let high = false;
  const stream = {
    model: (id) => high ? "hd-" + id : id,
    texture: () => new Texture(),
    async parse(key) {
      const tier = key.startsWith("hd-") ? "high" : "medium";
      const data = await Deno.readFile(
        "../src/world/assets/" + tier + "/room-concert.glb",
      );
      return (await loader.parseAsync(data.buffer, "")).scene;
    },
  };
  const door = portals.find((p) => p.label.zh === "音乐厅南门");
  let room;
  globalThis.document = {
    documentElement: { lang: "zh" },
    getElementById: () => ({ setAttribute() {} }),
  };
  try {
    room = await Interior.enter(door.room, stream, false);
    new Group().add(room.root);
    const body = room.body;
    const shell = room.root.getObjectByName("shell");
    const hits = (x, y) =>
      new Raycaster(new Vector3(x, y, 15.1), new Vector3(0, 0, 1), 0, 5)
        .intersectObject(shell).map((hit) => Math.round(hit.point.z * 1000));
    for (const next of [false, true, false]) {
      const before = shell.geometry;
      const changing = next !== high;
      high = next;
      await room.refresh(stream);
      assert.equal(before !== shell.geometry, changing);
      assert.equal(room.body, body);
      for (
        const [x, y] of [[0, 4.32], [-1.24, 4.39], [0, 5.92], [1.24, 6.74]]
      ) {
        assert.deepEqual(hits(x, y), []);
      }
      assert.ok(hits(-1.37, 5.92).includes(17593)); // jamb
      assert.ok(hits(1.37, 5.92).some((z) => z < 17000)); // open leaf
      assert.ok(hits(.3, 6.8).includes(17615)); // lintel
      for (const x of [-1.75, 1.75]) {
        const wall = hits(x, 5.9);
        assert.ok(wall.includes(17810) && wall.includes(18030));
        assert.ok(hits(x, 4.34).includes(17797));
      }
      assert.ok(body.cameraDistance([0, 5.92, 15.1], [0, 5.92, 19]) > 3.8);
      assert.ok(body.cameraDistance([2, 5.92, 15.1], [2, 5.92, 19]) < 2.8);
      const { x, y, z, yaw } = door.inside;
      assert.ok(Math.abs(body.standing(x, z, "walk", yaw, y) - y) < .02);
      assert.ok(crossesDoor(door.inside, door, true, yaw));
    }
  } finally {
    room?.dispose();
    delete globalThis.document;
  }
});
