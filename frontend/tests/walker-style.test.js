import assert from "node:assert/strict";
import { studentFabric } from "../src/world/walker-material.ts";
import { Group, Mesh, Texture, Vector4 } from "three";
import { Avatar } from "../src/world/avatar.ts";
import { expression } from "../src/world/walker-face.ts";
import { Wardrobe } from "../src/world/walker.ts";

function wardrobe() {
  const source = new Group();
  const parts = ["body", "backpack", "tray", "jetpack"];
  for (let i = 0; i < 8; i++) parts.push("face" + i, "outfit" + (i + 1));
  for (const name of parts) {
    const mesh = new Mesh();
    mesh.name = name;
    source.add(mesh);
  }
  return new Wardrobe(source, new Texture());
}

Deno.test("shared hair, collar, hands and sneakers retain valid joints across all eight faces", () => {
  const models = wardrobe();
  const trims = new Set();
  for (let face = 0; face < 8; face++) {
    const geometry = models.trim(face);
    assert.equal(models.trim(face), geometry);
    trims.add(geometry);
    const { uv, position, normal, color } = geometry.attributes;
    assert.equal(position.count, uv.count);
    assert.equal(normal.count, uv.count);
    assert.equal(color.count, uv.count);
    assert.ok(position.array.every(Number.isFinite));
    assert.ok(normal.array.every(Number.isFinite));
    assert.ok(geometry.index.array.every((i) => i < position.count));
    const joints = new Set();
    let tailCount = 0;
    for (let i = 0; i < uv.count; i++) {
      const joint = uv.getX(i);
      const hand = joint === 10 || joint === 12;
      const tail = joint === 2 && uv.getY(i) === 16;
      if (!tail) assert.equal(uv.getY(i), joint === 1 ? 96 : hand ? 5 : 0);
      joints.add(joint);
      if (joint === 1) {
        assert.ok(position.getY(i) > 1.38 && position.getY(i) < 1.5);
      } else if (tail) {
        tailCount++;
        assert.ok(position.getZ(i) > .16 && position.getY(i) > 1.26);
      } else if (joint === 2) assert.ok(position.getY(i) > 1.53);
      else if (hand) {
        assert.ok(position.getY(i) > .63 && position.getY(i) < .825);
        assert.equal(joint, position.getX(i) < 0 ? 10 : 12);
      } else {
        assert.equal(joint, position.getX(i) < 0 ? 5 : 8);
      }
    }
    for (const id of [1, 5, 8, 10, 12]) assert.ok(joints.has(id));
    assert.equal(joints.has(2), face !== 3 && face !== 4);
    assert.equal(tailCount > 0, [1, 2, 6].includes(face));
  }
  assert.equal(trims.size, 3);
  let disposed = 0;
  for (const trim of trims) trim.addEventListener("dispose", () => disposed++);
  models.dispose();
  assert.equal(disposed, 3);
  models.thread.dispose();
});

Deno.test("the high-detail shoes retain the heel and toe support points through outfit changes", () => {
  const models = wardrobe();
  for (const face of [0, 1, 3]) {
    const geometry = models.trim(face);
    const { uv, position } = geometry.attributes;
    for (const ankle of [5, 8]) {
      const rings = new Map([[5, []], [13, []]]);
      for (const i of geometry.index.array) {
        if (uv.getX(i) !== ankle) continue;
        const y = Math.round(1000 * position.getY(i));
        assert.ok(y >= 5);
        rings.get(y)?.push(Math.round(1000 * position.getZ(i)));
      }
      for (const [height, points] of rings) {
        const bounds = [Math.min(...points), Math.max(...points)];
        assert.deepEqual(bounds, height === 5 ? [-180, 76] : [-202, 98]);
      }
    }
  }
  models.dispose();
  models.thread.dispose();
});

Deno.test("all uniforms and guest faces follow the existing rig through greetings, cycling and driving", () => {
  const model = wardrobe();
  const avatar = new Avatar();
  for (const girl of [false, true]) {
    if (girl) avatar.changePerson();
    for (const suit of [0, 1, 2]) {
      avatar.changeSuit(suit);
      avatar.greet();
      for (const mode of ["walk", "bike", "car", "fly"]) {
        avatar.update(.18, 1.3, mode, true);
        avatar.detail(model);
        const fig = avatar.figure;
        assert.equal(fig.jacket.geometry, model.part("outfit" + (suit + 1)));
        assert.equal(fig.head.geometry, model.part("face" + Number(girl)));
        assert.equal(fig.accents.geometry, model.trim(Number(girl)));
        assert.equal(fig.joints.length, 14);
        assert.ok(fig.joints.every((m) => m.elements.every(Number.isFinite)));
        assert.equal(fig.jet.visible, mode === "fly");
      }
    }
  }
  for (const [visitor, face] of [[4, 1], [5, 1], [6, 3], [7, 5], [8, 4]]) {
    avatar.update(.016, 0, "walk", true);
    avatar.detail(model, visitor);
    assert.equal(avatar.figure.jacket.geometry, model.part("outfit" + visitor));
    assert.equal(avatar.figure.head.geometry, model.part("face" + face));
    assert.equal(avatar.figure.accents.geometry, model.trim(face));
  }
  avatar.dispose();
  model.dispose();
  model.thread.dispose();
});

Deno.test("a blink closes both eyelids, pauses and eases open independently of a greeting", () => {
  const state = new Vector4();
  const at = (t, wave = 3) => {
    expression(state, t, wave);
    return state.z;
  };
  assert.equal(at(0), 0);
  assert.ok(at(2.08) > .5);
  assert.equal(at(2.12), 1);
  assert.equal(at(2.13), 1);
  assert.ok(at(2.18) > 0 && at(2.18) < 1);
  assert.equal(at(2.29), 0);
  assert.equal(at(5.51), 1);
  assert.equal(at(8.90), 1);
  assert.equal(at(8.90, .64), 1);
  assert.ok(state.y > .7 && state.w > 0);
  at(11.9);
  assert.equal(state.w, 0);
});

Deno.test("light and detailed portraits share one expression through seated rig and outfit changes", () => {
  const avatar = new Avatar();
  const models = wardrobe();
  avatar.posture = "seated";
  avatar.update(2.12, 0, "walk", true);
  avatar.detail(models);
  const shader = (material) => {
    const shader = { vertexShader: "", fragmentShader: "", uniforms: {} };
    material.onBeforeCompile(shader);
    return shader.uniforms.uExpression.value;
  };
  const state = shader(avatar.shadowRig.head.material);
  assert.equal(state.z, 1);
  assert.equal(state, shader(avatar.figure.head.material));
  avatar.changePerson();
  avatar.changeSuit();
  avatar.greet();
  avatar.update(.34, 0, "walk", true);
  avatar.detail(models);
  assert.equal(state, shader(avatar.figure.head.material));
  assert.ok(state.z === 0 && state.w > 0);
  const { position, uv } = avatar.shadowRig.head.geometry.attributes;
  const front = [];
  for (let i = 0; i < uv.count; i++) {
    if (uv.getY(i) === 0) continue;
    assert.ok(position.getZ(i) < 0);
    front.push(uv.getX(i));
  }
  assert.ok(Math.min(...front) < -6000 && Math.max(...front) > 6000);
  avatar.dispose();
  models.dispose();
  models.thread.dispose();
});

Deno.test("batched students start at rest instead of holding the speaking pose", () => {
  const fabric = studentFabric();
  const shader = { vertexShader: "", fragmentShader: "", uniforms: {} };
  fabric.onBeforeCompile(shader);
  assert.equal(shader.uniforms.uExpression.value.w, 0);
  fabric.dispose();
});
