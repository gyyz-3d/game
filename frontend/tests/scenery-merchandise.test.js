import assert from "node:assert/strict";
import { Color, LinearSRGBColorSpace, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { classify } from "../src/world/scenery-finishes.ts";
import { varyMerchandise } from "../src/world/scenery-merchandise.ts";
import { release } from "../src/world/stream.ts";

const linear = (tone) => new Color(tone).getHex(LinearSRGBColorSpace);
const ivory = linear(0xe9e0d0);

for (const zone of ["services", "intl"]) {
  const file = new URL(
    "../../src/world/assets/guiyang-" + zone + ".glb",
    import.meta.url,
  );
  Deno.test({
    name: zone +
      " shop stock stays on the original shelves through unloading and reloading",
    ignore: Deno.permissions.querySync({ name: "read", path: file }).state !==
      "granted",
    async fn() {
      const bytes = await Deno.readFile(file);
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const intl = zone === "intl";
      const tones = (intl
        ? [0xd7a060, 0xb36252, 0x719781]
        : [0x955842, 0x567981, 0xbca45e, 0x916e47]).map(linear);
      async function load() {
        const { scene } = await loader.parseAsync(bytes.buffer, "");
        scene.updateMatrixWorld(true);
        const stock = [], labels = [], colours = new Set();
        const shade = new Color();
        scene.traverse((mesh) => {
          if (!mesh.isMesh) {
            return;
          }
          const g = mesh.geometry;
          const { leaf } = classify(g, zone, zone, mesh.matrixWorld);
          const { position, color } = g.attributes;
          const before = g.clone();
          varyMerchandise(zone, g, mesh.matrixWorld, leaf);
          assert.equal(g.attributes.position, position);
          assert.equal(g.attributes.color, color);
          assert.deepEqual(g.index.array, before.index.array);
          for (let i = 0; i < position.count; i++) {
            const oldTone = shade.fromBufferAttribute(
              before.attributes.color,
              i,
            ).getHex(LinearSRGBColorSpace);
            const newTone = shade.fromBufferAttribute(color, i).getHex(
              LinearSRGBColorSpace,
            );
            const old = new Vector3().fromBufferAttribute(
              before.attributes.position,
              i,
            );
            const point = new Vector3().fromBufferAttribute(position, i);
            if (oldTone === newTone && point.equals(old)) {
              continue;
            }
            old.applyMatrix4(mesh.matrixWorld);
            point.applyMatrix4(mesh.matrixWorld);
            assert.ok(Math.hypot(point.x - old.x, point.z - old.z) < .034);
            assert.equal(leaf[i], 0);
            if (oldTone === ivory) {
              assert.equal(newTone, ivory);
              labels.push(point);
              continue;
            }
            assert.ok(tones.includes(oldTone));
            const first = intl ? .595 : -.385;
            const pitch = intl ? .37 : .35;
            const base = first +
              Math.floor((old.y - first + .001) / pitch) * pitch;
            if (old.y < base + .001) {
              assert.equal(point.y, old.y);
            } else {
              assert.ok(
                point.y > base + .149 && point.y < base + pitch - .07,
              );
            }
            stock.push({ point, newTone });
            colours.add(newTone);
          }
          before.dispose();
        });
        release(scene);
        assert.equal(stock.length, (intl ? 54 : 56) * 8);
        assert.ok(colours.size >= 10);
        assert.equal(labels.length, intl ? 54 * 4 : 0);
        for (const tag of labels) {
          // Both corners of the packet edge must bracket the label at
          // the original 15 mm standoff, including on the angled bays.
          const edge = stock.filter(({ point }) =>
            Math.abs(Math.hypot(point.x - tag.x, point.z - tag.z) - .015) < .005
          );
          assert.ok(
            edge.some(({ point }) =>
              point.y < tag.y && point.y > tag.y - .22
            ),
          );
          assert.ok(
            edge.some(({ point }) => point.y > tag.y && point.y < tag.y + .18),
          );
        }
        return { stock, labels };
      }
      assert.deepEqual(await load(), await load());
    },
  });
}
