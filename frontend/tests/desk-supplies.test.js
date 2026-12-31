import assert from "node:assert/strict";
import { Box3, Matrix4, Triangle, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { readingTable, schoolDesks } from "../src/world/desk-supplies.ts";
import { Fittings } from "../src/world/room-furnishings.ts";
import { release } from "../src/world/stream.ts";

const assets = new URL("../../src/world/assets/", import.meta.url);
const desks = [768, 4498, 4503, 8212, 11965, 15695, 782];

function supplies(wing, high) {
  const fittings = new Fittings();
  if (wing === 3) {
    for (const z of [3249, 7789, 12328]) readingTable(fittings, z, high);
  } else schoolDesks(fittings, wing, high);
  const root = fittings.build(), parts = [];
  assert.equal(root.children.length, 1);
  const [mesh] = root.children, matrix = new Matrix4();
  mesh.geometry.computeBoundingBox();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix);
    const bounds = mesh.geometry.boundingBox.clone().applyMatrix4(matrix);
    const y = Math.round(bounds.min.y * 1000);
    const color = mesh.instanceColor.array.slice(i * 3, i * 3 + 3);
    parts.push({ bounds, y, key: [...matrix.elements, ...color].join() });
  }
  release(root);
  return parts;
}

Deno.test("desks vary by wing and retain the same bindings and poses at both tiers", () => {
  const layouts = new Set();
  for (const wing of [0, 1, 2, 3]) {
    const high = supplies(wing, true);
    const signatures = new Set(high.map((p) => p.key));
    const medium = supplies(wing, false);
    assert.ok(medium.length < high.length);
    for (const { key } of medium) assert.ok(signatures.has(key));
    if (wing === 3) {
      // The five reading places without a spread include the interactive seat.
      const open = high.filter(({ y, bounds }) =>
        y === 782 && bounds.max.x - bounds.min.x > .3
      );
      assert.equal(open.length, 5);
      assert.ok(
        open.some(({ bounds }) =>
          bounds.containsPoint(new Vector3(7.426, .783, 8.208))
        ),
      );
      continue;
    }
    const places = new Set(), styles = new Set();
    for (const { bounds, y, key } of medium) {
      if (y !== 4503) continue;
      const { x, z } = bounds.getCenter(new Vector3());
      const column = [-3.319, -2.654, -1.527, -.861, .861, 1.527, 2.654, 3.319]
        .find((v) => Math.abs(x - v) < .329);
      const row = Math.round((z + 3.295) / 1.092);
      const center = row * 1.092 - 3.295;
      assert.ok(Math.max(column - bounds.min.x, bounds.max.x - column) < .324);
      assert.ok(Math.max(center - bounds.min.z, bounds.max.z - center) < .228);
      places.add([column, row].join());
      styles.add(key);
    }
    assert.equal(places.size, 52);
    assert.ok(!places.has([3.319, 0].join()));
    layouts.add([...styles].join());
    for (const y of desks.slice(0, 6)) assert.ok(medium.some((p) => p.y === y));
  }
  assert.equal(layouts.size, 3);
});

// Narrow the GLB triangle checks to half-metre cells around the props.
// Include vertical faces, so the test catches a pen crossing a book edge.
function cells(box, visit) {
  const { min, max } = box;
  for (let x = Math.floor(min.x * 2); x <= Math.floor(max.x * 2); x++) {
    for (let y = Math.floor(min.y * 2); y <= Math.floor(max.y * 2); y++) {
      for (let z = Math.floor(min.z * 2); z <= Math.floor(max.z * 2); z++) {
        visit(x * 1e6 + y * 1e3 + z);
      }
    }
  }
}

function checkShell(scene, room, high) {
  const bins = new Map(), contact = [];
  for (
    const wing of room === "class" ? [0] : room === "bridge" ? [1, 2] : [3]
  ) {
    for (const { bounds, y } of supplies(wing, high)) {
      if (wing === 2) bounds.translate(new Vector3(-.98, -3.05, 105.38));
      const feet = [];
      if (wing === 3 ? y === 782 : y !== 782 && desks.includes(y)) {
        for (const x of [bounds.min.x, bounds.max.x]) {
          for (
            const z of [bounds.min.z, bounds.max.z]
          ) {
            feet.push(new Vector3(x, bounds.min.y, z));
          }
        }
        contact.push(feet);
      }
      cells(bounds.clone().expandByScalar(.002), (key) => {
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key).push({ bounds, feet });
      });
    }
  }
  const face = new Triangle(), box = new Box3();
  scene.traverse((mesh) => {
    if (!mesh.name.startsWith("shell") && mesh.name !== "print") return;
    const p = mesh.geometry.attributes.position,
      indices = mesh.geometry.index.array;
    for (let i = 0; i < indices.length; i += 3) {
      face.a.fromBufferAttribute(p, indices[i]);
      face.b.fromBufferAttribute(p, indices[i + 1]);
      face.c.fromBufferAttribute(p, indices[i + 2]);
      box.makeEmpty().expandByPoint(face.a).expandByPoint(face.b).expandByPoint(
        face.c,
      );
      cells(box, (key) => {
        for (const { bounds, feet } of bins.get(key) ?? []) {
          if (box.max.y < bounds.min.y - .002 || box.min.y > bounds.max.y) {
            continue;
          }
          if (
            feet.length && Math.abs(box.max.y - bounds.min.y) < .002 &&
            box.max.y === box.min.y
          ) {
            for (let j = feet.length - 1; j >= 0; j--) {
              if (face.containsPoint(feet[j])) feet.splice(j, 1);
            }
          }
          if (box.max.y > bounds.min.y + .001 && bounds.intersectsBox(box)) {
            assert.ok(!bounds.intersectsTriangle(face));
          }
        }
      });
    }
  });
  assert.deepEqual(contact.flat(), []);
}

for (const room of ["class", "bridge", "library"]) {
  Deno.test({
    name: room +
      " supplies rest on both GLBs and clear imported books and equipment",
    ignore: Deno.permissions.querySync({ name: "read", path: assets }).state !==
      "granted",
    async fn() {
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      for (const level of ["medium", "high"]) {
        const bytes = await Deno.readFile(
          new URL(level + "/room-" + room + ".glb", assets),
        );
        const { scene } = await loader.parseAsync(bytes.buffer, "");
        checkShell(scene, room, level === "high");
        release(scene);
      }
    },
  });
}
