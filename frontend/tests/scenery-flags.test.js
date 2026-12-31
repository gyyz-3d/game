import assert from "node:assert/strict";
import {
  Color,
  Group,
  LinearSRGBColorSpace,
  ShaderLib,
  Vector3,
  Vector4,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { prepareFlags } from "../src/world/scenery-flags.ts";
import { ScaleModel } from "../src/world/scale-model.ts";
import { release } from "../src/world/stream.ts";

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
async function model(id) {
  const data = await Deno.readFile(
    "../src/world/assets/guiyang-" + id + ".glb",
  );
  const root = (await loader.parseAsync(data.buffer, "")).scene;
  root.updateMatrixWorld(true);
  return root;
}

// Count referenced vertices by colour around the actual mastheads.
// A stale ink decal is just as visible as a stale piece of cloth.
function tally(host, area) {
  const [x, z] = area === "plaza" ? [289.5, 527.6] : [117.5, 340];
  const flagColors = new Set(
    [0xb62b40, 0xfffdf7, 0x982036].map((rgb) =>
      new Color(rgb).getHex(LinearSRGBColorSpace)
    ),
  );
  const p = new Vector3(), c = new Color();
  let flags = 0, poles = 0;
  host.traverse((m) => {
    if (!m.isMesh || !m.geometry.attributes.color) return;
    const { position, color } = m.geometry.attributes;
    for (const i of m.geometry.index.array) {
      p.fromBufferAttribute(position, i).applyMatrix4(m.matrixWorld);
      if (p.y < 14 || Math.abs(p.x - x) > 4.5 || Math.abs(p.z - z) > .4) {
        continue;
      }
      if (
        flagColors.has(
          c.fromBufferAttribute(color, i).getHex(LinearSRGBColorSpace),
        )
      ) flags++;
      else poles++;
    }
  });
  return { flags, poles };
}

function checkPrint(map, overview) {
  const { width, height, data } = map.image;
  assert.equal(width, 3 * height);
  assert.equal(map.flipY, true);
  const sample = (x, y) => {
    const n = 4 *
      (Math.floor(y * height / 400) * width + Math.floor(x * height / 400));
    return data[n] << 16 | data[n + 1] << 8 | data[n + 2];
  };
  assert.equal(sample(10, 20), 0xb62b40);
  assert.equal(sample(10, 200), 0xfffdf7);
  assert.equal(sample(10, 380), 0xb62b40);
  assert.equal(sample(1100, 100), 0xee1c25);
  for (
    const [x, y] of [[100, 100], [200, 40], [240, 80], [240, 140], [200, 180]]
  ) {
    assert.equal(sample(x + 600, y), 0xffde00);
    if (overview) continue;
    const angle = x === 100 ? -Math.PI / 2 : Math.atan2(100 - y, 100 - x);
    const radius = x === 100 ? 60 : 20;
    const radial = (a) =>
      sample(
        x + 600 + radius * .8 * Math.cos(a),
        y + radius * .8 * Math.sin(a),
      );
    assert.equal(radial(angle), 0xffde00);
    assert.equal(radial(angle + Math.PI / 5), 0xee1c25);
  }
  // Check both cut-outs and strokes, not just a solid-colour proxy.
  if (!overview) {
    for (
      const [left, top, right, bottom] of [[76, 142, 201, 267], [
        228,
        148,
        541,
        225,
      ], [228, 230, 543, 259]]
    ) {
      let ink = 0;
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          if (sample(x, y) === 0x982036) ink++;
        }
      }
      assert.ok(ink > 500 && ink < (right - left) * (bottom - top) * .8);
    }
  }
}

for (const area of ["plaza", "sport"]) {
  Deno.test(
    area +
      " swaps all three flags with the streamed host, preserving poles and print",
    async () => {
      const phase = { value: new Vector4(1, .5, 0, 0) };
      const base = await model("yizhong"), near = await model(area);
      const anchors = [], maps = [];
      for (const root of [base, near]) {
        const overview = root === base;
        const host = root.getObjectByName(
          (overview ? "zone_" : "detail_") + area,
        );
        const before = tally(host, area);
        assert.ok(before.flags > 0 && before.poles > 0);
        const attach = prepareFlags(overview ? "base" : area, root, phase);
        assert.deepEqual(tally(host, area), { flags: 0, poles: before.poles });
        attach();
        root.updateMatrixWorld(true);
        const group = host.getObjectByName("flags_" + area);
        assert.deepEqual(group.children.map((c) => c.name), [
          "school_flag",
          "national_flag",
          "school_flag",
        ]);
        const [left, middle, right] = group.children.map((c) =>
          c.getWorldPosition(new Vector3())
        );
        anchors.push([left, middle, right]);
        assert.ok(middle.y - left.y > 1 && left.y === right.y);
        assert.ok(
          left.clone().lerp(right, .5).setY(middle.y).distanceTo(middle) < .001,
        );
        const material = group.children[1].material;
        checkPrint(material.map, overview);
        const shader = { ...ShaderLib.lambert, uniforms: {} };
        material.onBeforeCompile(shader);
        assert.equal(shader.uniforms.uPhase, phase);
        assert.ok(shader.vertexShader.includes("cloth(position.xy)"));
        material.map.addEventListener("dispose", () => maps.push(area));
      }
      for (let i = 0; i < 3; i++) {
        assert.ok(anchors[0][i].distanceTo(anchors[1][i]) < .001);
      }
      const preview = base.getObjectByName("zone_" + area);
      preview.visible = false;
      const count = () => {
        let n = 0;
        base.traverseVisible((m) => {
          if (m.name === "flags_" + area) n++;
        });
        return n;
      };
      assert.equal(count(), 0);
      release(near);
      preview.visible = true;
      assert.equal(count(), 1);
      release(base);
      assert.equal(maps.length, 2);
    },
  );
}

Deno.test("the glass table borrows prints and follows the shortened masts", async () => {
  const base = await model("yizhong"), outdoor = new Group();
  prepareFlags("base", base, { value: new Vector4() })();
  const table = new ScaleModel(base, outdoor);
  outdoor.updateMatrixWorld(true);
  const flag = base.getObjectByName("flags_plaza").children[1];
  let replica;
  outdoor.traverse((m) => {
    if (m.geometry === flag.geometry) replica = m;
  });
  assert.equal(replica.material, flag.material);
  const y = replica.getWorldPosition(new Vector3()).y;
  const hoist = 1.58 + 1.01 + 17.88 / 156;
  assert.ok(Math.abs(y - (hoist - (hoist - 2.684) * .72)) < 1e-6);
  let freed = 0;
  flag.material.map.addEventListener("dispose", () => freed++);
  table.dispose();
  assert.equal(freed, 0);
  release(base);
  assert.equal(freed, 1);
});
