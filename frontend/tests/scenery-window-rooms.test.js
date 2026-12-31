import assert from "node:assert/strict";
import { BufferGeometry, Group, Mesh, PerspectiveCamera } from "three";
import { teaching } from "../src/world/collision-footprints.ts";
import { layouts, roomModel } from "../src/world/scenery-room-model.ts";
import {
  recordOpening,
  WindowRooms,
} from "../src/world/scenery-window-rooms.ts";

Deno.test("furnished rooms have bounded, indexed, non-flat geometry and real light fittings", () => {
  for (const kind of Object.keys(layouts)) {
    const model = roomModel(kind, 1);
    const { position, pigment } = model.attributes;
    const [w, h, d] = layouts[kind];
    assert.equal(position.count, pigment.count);
    assert.ok(model.index.count / 3 < 8000);
    assert.ok(model.index.count / 3 > 800);
    assert.ok(model.index.array.every((i) => i < position.count));
    let fixtures = 0;
    const depths = new Set();
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      assert.ok(
        Math.abs(x) < w * .5 + .1 && y >= -.1 && y <= h + .1 && z <= .01 &&
          z >= -d - .1,
        kind,
      );
      if (y > .6 && y < 1.3) depths.add(Math.round(z * 10));
      if (pigment.getW(i) > 0) {
        assert.ok(y > h - .4);
        fixtures++;
      }
    }
    assert.ok(depths.size > 5, kind);
    assert.ok(fixtures >= 20, kind);
    model.dispose();
  }
});

Deno.test("teaching designs stay within budget and furnish the sill without closing the opening", () => {
  for (const kind of ["class", "study", "studio", "office"]) {
    const designs = kind === "studio" ? 3 : kind === "office" ? 4 : 8;
    const [width, h, d] = layouts[kind];
    for (let i = 0; i < designs; i++) {
      const model = roomModel(kind, i);
      const { position, pigment } = model.attributes;
      assert.ok(model.index.count / 3 < 8000);
      assert.equal(pigment.array.BYTES_PER_ELEMENT, 1);
      assert.ok(pigment.normalized);
      model.computeBoundingBox();
      const { min, max } = model.boundingBox;
      assert.ok(min.x >= -width / 2 - .1 && max.x <= width / 2 + .1);
      assert.ok(min.y >= -.1 && max.y <= h + .1);
      assert.ok(min.z >= -d - .1 && max.z <= 0);
      if (kind !== "office") {
        let leaves = 0;
        for (let j = 0; j < position.count; j++) {
          if (
            position.getZ(j) < -.32 || Math.abs(position.getX(j)) > width * .33
          ) continue;
          const y = position.getY(j);
          if (y <= 1.05 || y >= h - .1) continue;
          assert.ok(y < 1.7 && Math.abs(position.getX(j)) > .48);
          leaves++;
        }
        assert.ok(leaves > 8);
      }
      model.dispose();
    }
  }
});

function fixture(populate) {
  const rooms = new WindowRooms();
  const root = new Group();
  const mesh = new Mesh(new BufferGeometry());
  root.add(mesh);
  // Actual Dezhong study opening, including a split diagonal and an overlay.
  const a = .075,
    x = 226 + 10.5 * Math.cos(a) - 6.73 * Math.sin(a),
    z = 489 + 10.5 * Math.sin(a) + 6.73 * Math.cos(a);
  const bay = { x, y: 1.97, z, span: 3.95, rise: 1.9 };
  if (populate) populate(root, mesh);
  else {
    recordOpening(mesh.geometry, "courts", bay);
    recordOpening(mesh.geometry, "courts", bay);
    recordOpening(mesh.geometry, "courts", { ...bay, rise: .7 });
  }
  const campus = new Group().add(root);
  rooms.prepare("courts", root);
  const camera = new PerspectiveCamera(65, 1.6, .055, 1500);
  camera.position.set(x, 1.8, z + 4);
  const env = { models: 2, quality: 2, district: false, indoors: false };
  const state = { surfaces: { ready: { value: 1 } } };
  const renderer = {
    target: null,
    alpha: 1,
    info: { autoReset: true, render: { calls: 7, triangles: 100 } },
    shadowMap: { autoUpdate: true, needsUpdate: true },
    getDrawingBufferSize: (size) => size.set(2560, 1440),
    setRenderTarget(t) {
      this.target = t;
    },
    getRenderTarget() {
      return this.target;
    },
    getClearAlpha() {
      return this.alpha;
    },
    setClearAlpha(a) {
      this.alpha = a;
    },
    render(scene) {
      assert.equal(scene.children.filter((m) => m.visible).length, 1);
      assert.equal(this.shadowMap.needsUpdate, false);
      this.info.render.calls++;
      this.info.render.triangles += scene.children[0].geometry.index.count / 3;
    },
  };
  const draw = () => rooms.update(renderer, camera, env, state);
  const dispose = () => {
    campus.remove(root);
    for (const part of root.children) {
      part.geometry.dispose();
      part.material.dispose();
    }
  };
  return { rooms, camera, env, state, renderer, draw, dispose };
}

Deno.test("teaching bays reuse one design across glass layers and vary along rows, floors and buildings", () => {
  const c = Math.cos(.075), s = Math.sin(.075);
  const panes = [];
  const { rooms, camera, draw, dispose, renderer } = fixture((root, mesh) => {
    const overlay = new Mesh(new BufferGeometry());
    root.add(overlay);
    for (const [cx, cz] of teaching) {
      for (let level = 0; level < 5; level++) {
        for (let i = 0; i < 6; i++) {
          const along = (i - 2.5) * 7.22;
          for (const side of [1, -1]) {
            const front = side > 0;
            const depth = 36.2 + (front ? 5.56 : -3.73);
            const pane = {
              x: cx + c * along - s * depth,
              y: 2.04 + level * 3.66,
              z: cz + s * along + c * depth,
              span: front ? 5.92 : 5.61,
              rise: front ? 2.13 : 2.31,
            };
            panes.push({ ...pane, side });
            recordOpening(mesh.geometry, "courts", pane);
            if (front) {
              recordOpening(overlay.geometry, "courts", {
                ...pane,
                x: pane.x + .015 * s,
                z: pane.z - .015 * c,
              });
            }
          }
        }
      }
    }
  });
  let model;
  const render = renderer.render;
  renderer.render = function (scene) {
    render.call(this, scene);
    model = scene.children[0].geometry;
  };
  const designs = panes.map(({ x, y, z, side }) => {
    camera.position.set(x - side * 2 * s, y, z + side * 2 * c);
    camera.rotation.y = -.075 + (side < 0 ? Math.PI : 0);
    draw();
    assert.equal(rooms.stats.rooms, 1);
    return model;
  });
  assert.equal(new Set(designs).size, 8);
  for (let i = 0; i < designs.length; i += 2) {
    assert.equal(designs[i], designs[i + 1]);
    if (i % 12) assert.notEqual(designs[i], designs[i - 2]);
    if (i % 60 >= 12) assert.notEqual(designs[i], designs[i - 12]);
    if (i >= 60) assert.notEqual(designs[i], designs[i - 60]);
  }
  const last = model;
  rooms.suspend();
  draw();
  assert.notEqual(model, last);
  for (const name of ["pigment", "position"]) {
    assert.deepEqual(model.attributes[name].array, last.attributes[name].array);
  }
  dispose();
});

Deno.test("only visible HD openings render, static views reuse the target and tier changes release it", () => {
  const { rooms, camera, env, state, renderer, draw, dispose } = fixture();
  state.surfaces.ready.value = 0;
  draw();
  assert.equal(rooms.map.value, null);
  state.surfaces.ready.value = 1;
  draw();
  assert.equal(rooms.stats.calls, 1);
  assert.ok(rooms.stats.width * rooms.stats.height < 1262000);
  assert.equal(rooms.screen.value.z, 1);
  assert.deepEqual(renderer.info.render, { calls: 7, triangles: 100 });
  assert.equal(renderer.shadowMap.needsUpdate, true);
  assert.equal(renderer.alpha, 1);
  const view = rooms.map.value;
  draw();
  assert.equal(rooms.stats.calls, 0);
  assert.equal(rooms.map.value, view);
  camera.position.x += .2;
  draw();
  assert.equal(rooms.stats.calls, 1);
  camera.rotation.y = Math.PI;
  draw();
  assert.equal(rooms.stats.rooms, 0);
  assert.equal(rooms.screen.value.z, 0);
  camera.rotation.y = 0;
  for (const key of ["models", "quality"]) {
    env[key] = 1;
    draw();
    assert.equal(rooms.map.value, null);
    assert.equal(rooms.stats.width, 0);
    env[key] = 2;
    draw();
    assert.equal(rooms.stats.calls, 1);
    assert.notEqual(rooms.map.value, view);
  }
  dispose();
  assert.equal(rooms.map.value, null);
  draw();
  assert.equal(rooms.stats.rooms, 0);
  rooms.dispose();
});

Deno.test("an interrupted room pass restores the main camera target, light and counters", () => {
  const { rooms, renderer, draw, dispose } = fixture();
  renderer.render = () => {
    throw new Error("interrupted");
  };
  assert.throws(draw, /interrupted/);
  assert.equal(renderer.target, null);
  assert.equal(renderer.alpha, 1);
  assert.equal(renderer.info.autoReset, true);
  assert.equal(renderer.shadowMap.autoUpdate, true);
  assert.equal(renderer.shadowMap.needsUpdate, true);
  assert.equal(rooms.screen.value.z, 0);
  dispose();
});

Deno.test("switching tiers retires each room target, model and material exactly once", () => {
  const { rooms, renderer, draw, dispose, env } = fixture();
  const releases = { target: 0, model: 0, material: 0 };
  const render = renderer.render;
  renderer.render = function (scene) {
    const slot = scene.children[0];
    this.target.addEventListener("dispose", () => releases.target++);
    slot.geometry.addEventListener("dispose", () => releases.model++);
    slot.material.addEventListener("dispose", () => releases.material++);
    render.call(this, scene);
  };
  for (let i = 1; i <= 8; ++i) {
    env.quality = 2;
    draw();
    assert.equal(rooms.stats.calls, 1);
    // Settings can suspend the pass while the main update is paused.
    rooms.suspend();
    env.quality = 1;
    draw();
    draw();
    rooms.suspend();
    assert.equal(rooms.map.value, null);
    assert.equal(rooms.screen.value.z, 0);
    assert.equal(rooms.stats.rooms, 0);
    assert.deepEqual(releases, { target: i, model: i, material: i });
  }
  dispose();
  rooms.dispose();
});
