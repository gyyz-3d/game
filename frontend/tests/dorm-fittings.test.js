import assert from "node:assert/strict";
import { Box3, Matrix4, Triangle } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { furnishRoom } from "../src/world/room-furnishings.ts";
import { RoomLife } from "../src/world/room-life.ts";
import { release } from "../src/world/stream.ts";

const assets = new URL("../../src/world/assets/", import.meta.url);

// Allow .01 mm of rounding at contacts. Test the full bounds of each
// instance against actual triangles, including the original printed faces.
function checkContacts(root, parts) {
  const face = new Triangle(), bounds = new Box3(), attached = new Set();
  const probes = parts.map((box) => ({
    box,
    inside: box.clone().expandByScalar(-.00001),
    outside: box.clone().expandByScalar(.00001),
  }));
  for (const name of ["shell", "print"]) {
    const g = root.getObjectByName(name).geometry;
    const p = g.attributes.position, index = g.index.array;
    for (let i = 0; i < index.length; i += 3) {
      face.a.fromBufferAttribute(p, index[i]);
      face.b.fromBufferAttribute(p, index[i + 1]);
      face.c.fromBufferAttribute(p, index[i + 2]);
      bounds.makeEmpty().expandByPoint(face.a).expandByPoint(face.b)
        .expandByPoint(face.c);
      if (bounds.max.y < .78 || bounds.min.y > 3.05) continue;
      for (const { box, inside, outside } of probes) {
        if (
          !outside.intersectsBox(bounds) || !outside.intersectsTriangle(face)
        ) continue;
        assert.ok(
          !inside.intersectsTriangle(face),
          `crossed ${name} triangle ${i / 3} at ${box.min.toArray()}`,
        );
        attached.add(box);
      }
    }
  }

  // Flood from the actual contacts through adjacent bounds. This also checks
  // the upper folds, towel fringes, clock hands and other secondary details.
  for (const support of attached) {
    for (const { box, outside } of probes) {
      if (support.intersectsBox(outside)) attached.add(box);
    }
  }
  for (const part of parts) {
    assert.ok(attached.has(part), `floating detail at ${part.min.toArray()}`);
  }
}

Deno.test({
  name:
    "dorm props stay on the twelve bunks, desks and wardrobes across both tiers",
  ignore: Deno.permissions.querySync({ name: "read", path: assets }).state !==
    "granted",
  async fn() {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const medium = new Set();
    for (const high of [false, true]) {
      const path = high ? "high" : "medium";
      const bytes = await Deno.readFile(
        new URL(path + "/room-dorm.glb", assets),
      );
      const root = (await loader.parseAsync(bytes.buffer, "")).scene;
      const collision = root.getObjectByName("collision").geometry;
      const bounds = [], matrix = new Matrix4(), towels = new Set();
      furnishRoom(root, high ? "hd-room-dorm" : "room-dorm");
      const details = root.getObjectByName("hd-furnishings");
      assert.equal(details.children.length, 3);
      for (const mesh of details.children) {
        mesh.geometry.computeBoundingBox();
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, matrix);
          const box = mesh.geometry.boundingBox.clone().applyMatrix4(matrix);
          if (box.max.y < .04) continue; // Recessed floor joints.
          bounds.push(box);
          const color = mesh.instanceColor.array.slice(i * 3, i * 3 + 3);
          if (Math.abs(box.min.y - 2.220) < .0005) towels.add(color.join());
          const key = [mesh.geometry.type, ...matrix.elements, ...color].join();
          if (high) medium.delete(key);
          else medium.add(key);
          const center = matrix.elements[12] < 0 ? -2.309 : 2.309;
          if (box.max.z < -7.3) {
            // Washroom fittings stay on the rear shelf or in the outermost
            // 150 mm on the side of the 1.74 m wide recess.
            assert.ok(
              box.max.z < -8.86 ||
                box.max.x < center - .72 || box.min.x > center + .72,
            );
          } else {
            assert.ok(box.max.x < center - 1.25 || box.min.x > center + 1.25);
          }
        }
      }
      assert.ok(towels.size >= 4);
      checkContacts(root, bounds);
      const miniatures = new Set();
      let books = 0;
      assert.equal(
        bounds.filter(({ min, max }) =>
          min.z < -7.3 && min.y > 1.75 && max.y > 2.29 && max.y < 2.30 &&
          max.z - min.z > .399
        ).length,
        2,
      );
      assert.equal(
        bounds.filter(({ min, max }) =>
          min.z < -8.86 && Math.abs(min.y - 1.175) < .0005 &&
          Math.abs(max.y - min.y - .104) < .0005
        ).length,
        4,
      );
      for (const x of [-4.088, -.530, .530, 4.088]) {
        for (const z of [-1.425, -3.523, -5.621]) {
          const bunk = bounds.filter(({ min, max }) =>
            min.x > x - .56 && max.x < x + .56 &&
            min.z > z - 1 && max.z < z + 1
          );
          const side = Math.sign(x - Math.sign(x) * 2.309);
          const led = bunk.find(({ min, max }) =>
            Math.abs(min.y - 1.245) < .0001 && Math.abs(max.y - 1.261) < .0001
          );
          assert.ok(led);
          assert.ok(
            Math.abs((led.min.x + led.max.x) / 2 - (x - side * .07)) < .0001,
          );
          assert.ok(
            Math.abs((led.min.z + led.max.z) / 2 - (z + side * .010)) < .0001,
          );
          assert.ok(
            bunk.some(({ min, max }) => min.y > 2.25 && max.y - min.y > .67),
          );
          const shelf = bunk.filter(({ min, max }) =>
            min.y > 1.5299 && max.y < 1.759 && (min.x - x) * side > .07
          );
          assert.ok(shelf.length);
          miniatures.add(
            shelf.map(({ min, max }) =>
              max.clone().sub(min).toArray().map((v) => Math.round(v * 1000))
            ).join(),
          );
          if (
            bunk.some(({ min, max }) =>
              Math.abs(min.y - .788) < .0005 &&
              Math.abs(max.z - min.z - .292) < .0005
            )
          ) books++;
          for (const y of [.788, 1.204, 2.220, 2.237]) {
            assert.ok(bunk.some(({ min }) => Math.abs(min.y - y) < .0005));
          }
          assert.ok(
            bunk.some(({ min, max }) =>
              min.y > .94 && max.y < 1.5 && Math.abs(min.z - z) > .5 &&
              Math.abs(min.x - x) > .37
            ),
          );
        }
      }
      assert.equal(miniatures.size, 12);
      assert.equal(books, 6);
      assert.equal(root.getObjectByName("collision").geometry, collision);
      const life = new RoomLife("dorm", root);
      for (const x of [-2.965, 1.653]) {
        const pose = { x, y: 0, z: -1.301, yaw: 0 };
        assert.equal(life.interact(pose)?.backpack, true);
        assert.equal(life.interact(pose)?.backpack, false);
      }
      release(root);
    }
    assert.equal(medium.size, 0, "medium placements and colours persist in HD");
  },
});
