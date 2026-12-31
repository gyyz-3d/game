import assert from "node:assert/strict";
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  Mesh,
  Vector3,
} from "three";
import { canopy } from "../src/world/scenery-canopy.ts";
import { boughs } from "../src/world/scenery-boughs.ts";
import { prepareCampus } from "../src/world/scenery-foliage.ts";
import { courtHedges, hedgeGeometry } from "../src/world/scenery-hedges.ts";
import { paintCampus, WeatherUniforms } from "../src/world/scenery-light.ts";
import { fineLayer } from "../src/world/scenery-puddles.ts";
import { release } from "../src/world/stream.ts";
import { classify } from "../src/world/scenery-finishes.ts";
import { crownsOf } from "../src/world/scenery-plants.ts";
import { trunkGeometry } from "../src/world/scenery-trunk.ts";

// One indexed Mesh.crown in a quantised zone's local coordinates.
function crown(sides, radius, height, tint, zone, upper = .145) {
  const geometry = new BufferGeometry();
  const mesh = new Mesh(geometry);
  mesh.scale.set(64, 16, 32);
  mesh.position.set(210, -2, 165);
  mesh.updateMatrixWorld();
  const xyz = [], rgb = [], indices = [];
  function point(x, y, z, color) {
    xyz.push(x / 64, y / 16, z / 32);
    rgb.push(...new Color(color).toArray());
  }
  point(0, -.5 * height, 0, 0x153842);
  point(-.16 * radius, .5 * height, 0, 0x91b64a);
  for (let i = 0; i < sides; i++) {
    const a = 2 * i * Math.PI / sides, b = a + 2.7 / sides;
    point(
      .85 * radius * Math.cos(a),
      -.28 * height,
      .85 * radius * Math.sin(a),
      0x245344,
    );
    point(
      radius * (.11 + Math.cos(b)),
      upper * height,
      radius * (-.1 + Math.sin(b)),
      tint,
    );
    const p = 2 + 2 * i, q = 2 + 2 * ((i + 1) % sides);
    indices.push(p, p + 1, q, q, p + 1, q + 1, p, q, 0, q + 1, p + 1, 1);
  }
  geometry.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(rgb, 3));
  geometry.setIndex(indices);
  const crowns = [];
  crownsOf(mesh, classify(geometry, zone), crowns, [], [], zone);
  return { mesh, crowns };
}

Deno.test("terraced shrubs and triangular crowns use local height and verified rings", () => {
  for (
    const [n, r, h, tone, zone] of [
      [3, 2.79, 4.13, 0x547d43, "history"],
      [4, .26, .31, 0x568243, "services"],
      [5, .47, .77, 0x20483d, "yiqi"],
      [5, 1.09, 1.81, 0xa35764, "courts"],
    ]
  ) {
    const { crowns } = crown(n, r, h, tone, zone);
    assert.equal(crowns.length, 1, zone);
    assert.equal(crowns[0].shape, 0);
    assert.equal(crowns[0].kind, 1);
    assert.equal(crown(n, r, h, tone, zone, .25).crowns.length, 0);
  }
  assert.equal(crown(5, .47, .77, 0x20483d, "history").crowns.length, 0);
});

Deno.test("crown families share the existing trait bytes without shifting LOD or branch flags", () => {
  const variants = [
    [.3, .46, 0x568243, 1],
    [1.22, 3.88, 0x578543, 2],
    [1.45, 1.87, 0x33765f, 3],
    [1.09, 1.81, 0xa35764, 4],
  ];
  const root = new Group(), expected = [];
  for (const [r, h, color, habit] of variants) {
    const { crowns, mesh } = crown(5, r, h, color, "courts");
    assert.equal(crowns[0].habit, habit);
    expected.push(32 * habit + 4 * (crowns[0].size + 1));
    root.add(mesh);
  }
  const state = new WeatherUniforms();
  const update = prepareCampus(root, paintCampus(state), "courts", state);
  for (const tier of [1, 2, 1]) {
    state.models = tier;
    update(root.children[0].position, new Vector3(1, 0, 0), .6);
    const packed = root.children.filter((o) => o.isInstancedMesh && o.visible)
      .flatMap((o) =>
        Array.from(
          { length: o.count },
          (_, i) => o.geometry.attributes.trait.getY(i),
        )
      );
    assert.deepEqual(packed.sort(), expected.sort());
  }
  release(root);
  state.sprigs.value.dispose();
  state.grain.value.dispose();
});

Deno.test("the clipped canopy stays on the six courtyard lawns, clear of paving", () => {
  assert.equal(courtHedges.length, 6);
  // Top corners measured on the first and last hedges in guiyang-courts.glb.
  for (const [x, z] of [[212.125, 510.856], [462.942, 523.173]]) {
    const point = new Vector3(x, 1.035, z);
    const hedge = courtHedges.find((h) => h.center.distanceTo(point) < 4);
    point.applyMatrix4(hedge.matrix.clone().invert());
    assert.ok(Math.abs(Math.abs(point.x) - .90) < .004);
    assert.ok(Math.abs(Math.abs(point.z) - 3.265) < .004);
    assert.ok(Math.abs(point.y) < .001);
  }
  const geometry = hedgeGeometry();
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  assert.ok(min.x >= -.991 && max.x <= .991 && max.x > .97);
  assert.ok(min.z >= -3.356 && max.z <= 3.356 && max.z > 3.32);
  assert.ok(min.y >= -.616 && max.y <= .121 && max.y > .08);
  const vertices = geometry.attributes.position.count;
  assert.equal(vertices, 3664);
  assert.equal(geometry.index.count, vertices / 4 * 6);
  assert.equal(Math.max(...geometry.index.array), vertices - 1);
  for (const attribute of Object.values(geometry.attributes)) {
    assert.equal(attribute.count, vertices);
  }
});

Deno.test("courtyard flowers share one hedge draw and retire with their detail tier", () => {
  const { mesh } = crown(4, 1.2, 2.4, 0x548052, "courts");
  const root = new Group().add(mesh);
  const state = new WeatherUniforms();
  state.models = 2;
  const update = prepareCampus(root, paintCampus(state), "courts", state);
  const base = root.children.length;
  const eye = courtHedges[0].center.clone();
  const forward = new Vector3(1, 0, 0);
  const clipped = () =>
    root.children.filter((o) =>
      o.isInstancedMesh && !o.castShadow && o.visible
    );
  update(mesh.position, forward, .6);
  assert.equal(root.children.length, base + 3);
  assert.ok(root.children.slice(base).every((o) => o.castShadow));
  update(eye, forward, .6);
  assert.equal(root.children.length, base + 1);
  assert.deepEqual(clipped().map((o) => o.count), [1]);
  const [hedge] = clipped();
  assert.equal(hedge.layers.mask, 1 << fineLayer);
  let disposed = 0;
  hedge.geometry.addEventListener("dispose", () => disposed++);
  update(eye.clone().addScaledVector(forward, -27), forward, .6);
  assert.equal(hedge.visible, false);
  assert.equal(disposed, 0);
  update(eye.addScaledVector(forward, 11), forward, .6);
  assert.deepEqual(clipped().map((o) => o.count), [2]);
  assert.equal(clipped()[0], hedge);
  update(eye.addScaledVector(forward, 60), forward, .6);
  assert.equal(disposed, 1);
  assert.equal(root.children.length, base);
  for (const indoors of [true, false]) {
    update(courtHedges[0].center, forward, .6);
    assert.equal(root.children.length, base + 1);
    const [high] = clipped();
    state.season.value.z = 1;
    update(courtHedges[0].center, forward, .6);
    high.onBeforeRender();
    assert.ok(high.geometry.drawRange.count < high.geometry.index.count);
    state.season.value.z = 0;
    update(courtHedges[0].center, forward, .6);
    high.onBeforeRender();
    assert.equal(high.geometry.drawRange.count, Infinity);
    if (!indoors) state.models = 1;
    update(courtHedges[0].center, forward, .6, !indoors);
    assert.equal(high.parent, null);
    if (!indoors) {
      assert.equal(clipped().length, 1);
      const [medium] = clipped();
      assert.ok(medium.geometry.index.count < high.geometry.index.count);
      assert.ok(
        medium.geometry.attributes.coverage.array.every((t) => t < 2 || t >= 6),
      );
      state.models = 0;
      update(courtHedges[0].center, forward, .6);
      assert.equal(medium.parent, null);
    }
    assert.equal(root.children.length, base);
  }
  release(root);
  state.sprigs.value.dispose();
  state.grain.value.dispose();
});

Deno.test("neighbouring groves reuse branch arrays but own their GPU buffers and traits", () => {
  const state = new WeatherUniforms();
  state.models = 2;
  const forward = new Vector3(1, 0, 0);
  function grove(zone) {
    const { mesh } = crown(4, 1.2, 2.4, 0x548052, zone);
    const root = new Group().add(mesh);
    const update = prepareCampus(root, paintCampus(state), zone, state);
    const base = root.children.length;
    update(mesh.position, forward, .6);
    const batches = root.children.slice(base);
    assert.equal(batches.length, 3);
    assert.equal(batches[0].geometry.index, batches[1].geometry.index);
    assert.equal(
      batches[0].geometry.attributes.position,
      batches[2].geometry.attributes.position,
    );
    return { root, geometry: batches[0].geometry };
  }
  const a = grove("courts"), b = grove("history");
  const expected = boughs(false).geometry;
  assert.notEqual(a.geometry.index, b.geometry.index);
  assert.equal(a.geometry.index.array, b.geometry.index.array);
  assert.deepEqual(a.geometry.index.array, expected.index.array);
  for (const [key, attr] of Object.entries(expected.attributes)) {
    const first = a.geometry.attributes[key],
      second = b.geometry.attributes[key];
    assert.notEqual(first, second);
    assert.equal(first.array, second.array);
    assert.deepEqual(first.array, attr.array);
  }
  assert.notEqual(
    a.geometry.attributes.trait.array,
    b.geometry.attributes.trait.array,
  );
  let disposed = 0;
  b.geometry.addEventListener("dispose", () => disposed++);
  release(a.root);
  assert.equal(disposed, 0);
  release(b.root);
  assert.equal(disposed, 1);
  state.sprigs.value.dispose();
  state.grain.value.dispose();
});

Deno.test("wide crown offsets reach the centre without clipping at four metres", () => {
  for (const radius of [.54, 4.57, 11.2]) {
    const { mesh, crowns } = crown(
      5,
      radius,
      1.6 * radius,
      0x548052,
      "history",
    );
    const { leaf, position } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const unit = leaf.getX(i) & 128 ? .128 : .032;
      const offset = new Vector3(leaf.getY(i), leaf.getZ(i), leaf.getW(i))
        .addScalar(-128).multiplyScalar(unit);
      const centre = new Vector3().fromBufferAttribute(position, i)
        .applyMatrix4(mesh.matrixWorld).add(offset);
      assert.ok(centre.distanceTo(crowns[0].center) < unit);
    }
  }
});

Deno.test("shrubs share the leafy prefix without growing a trunk, and closed bark rings shade smoothly", () => {
  const { geometry, tiny, short, full } = boughs(false);
  assert.ok(tiny > 0 && tiny < short && short < full);
  assert.equal(full, geometry.index.count);
  const tags = geometry.attributes.coverage;
  const indices = geometry.index.array;
  assert.ok(indices.slice(0, short).every((i) => tags.getX(i) >= 2));
  assert.ok(indices.slice(short).some((i) => tags.getX(i) < 0));
  for (const limb of [false, true]) {
    const { position, normal, uv } = trunkGeometry(limb).attributes;
    let start = 0;
    for (let i = 0; i < uv.count; i++) {
      if (uv.getX(i) === -1) start = i;
      if (uv.getX(i) !== 1) continue;
      for (const attr of [position, normal]) {
        const a = new Vector3().fromBufferAttribute(attr, start);
        const b = new Vector3().fromBufferAttribute(attr, i);
        assert.ok(a.distanceTo(b) < 1e-6);
      }
    }
  }
});

Deno.test("history bark and folded foliage enter on high and retire on downgrade", () => {
  const { mesh } = crown(5, 4.57, 6.52, 0x548052, "history");
  const root = new Group().add(mesh);
  const eye = mesh.position.clone();
  for (
    const [bottom, top, y, h, color] of [
      [.25, .20, 0, 1.34, 0xeee7d5],
      [.20, .16, 1.34, 2.20, 0x654934],
    ]
  ) {
    const xyz = [], rgb = [], triangles = [];
    for (let i = 0; i < 5; i++) {
      const a = i * 2 * Math.PI / 5;
      xyz.push(
        bottom * Math.cos(a),
        y,
        bottom * Math.sin(a),
        top * Math.cos(a),
        y + h,
        top * Math.sin(a),
      );
      const tint = new Color(color).toArray();
      rgb.push(...tint, ...tint);
      const p = i * 2, q = (p + 2) % 10;
      triangles.push(p, p + 1, q, q, p + 1, q + 1);
    }
    const band = new Mesh(
      new BufferGeometry()
        .setAttribute("position", new Float32BufferAttribute(xyz, 3))
        .setAttribute("color", new Float32BufferAttribute(rgb, 3))
        .setIndex(triangles),
    );
    band.position.copy(eye);
    root.add(band);
  }
  const state = new WeatherUniforms();
  const update = prepareCampus(root, paintCampus(state), "history", state);
  const base = root.children.length;
  const forward = new Vector3(1, 0, 0);
  state.models = 1;
  update(eye, forward, .6);
  assert.equal(root.children.length, base);
  assert.equal(state.sprigs.value, null);
  state.models = 2;
  update(eye, forward, .6);
  const wood = root.children.slice(base).filter((mesh) => !mesh.castShadow);
  assert.equal(wood.length, 2);
  assert.ok(
    wood.every((mesh) => mesh.visible && mesh.layers.mask === (1 << fineLayer)),
  );
  let retired = 0;
  for (const mesh of wood) {
    mesh.geometry.addEventListener("dispose", () => retired++);
  }
  update(eye.clone().addScaledVector(forward, -28), forward, .6);
  assert.ok(wood.every((mesh) => !mesh.visible));
  assert.equal(retired, 0);
  state.models = 1;
  update(eye, forward, .6);
  assert.equal(retired, 2);
  assert.equal(root.children.length, base);
  release(root);
  state.sprigs.value.dispose();
  state.grain.value.dispose();
});

Deno.test("crossed forest stems anchor one fork per tree even above the terraces", () => {
  const { mesh } = crown(4, 2.31, 4.9, 0x548052, "base");
  const geometry = mesh.geometry;
  mesh.position.y = 24;
  mesh.updateMatrixWorld(true);
  const xyz = Array.from(geometry.attributes.position.array);
  const rgb = Array.from(geometry.attributes.color.array);
  const indices = Array.from(geometry.index.array);
  const first = xyz.length / 3;
  // The two low-poly trunk faces meet at a single point. Put a second
  // copy of the foliage off-axis, without a supporting stem.
  for (let i = 0; i < first; i++) {
    xyz.push(xyz[i * 3] + .12, xyz[i * 3 + 1], xyz[i * 3 + 2]);
    rgb.push(...rgb.slice(i * 3, i * 3 + 3));
  }
  indices.push(...indices.map((i) => i + first));
  const base = xyz.length / 3;
  for (
    const [x, y, z] of [[0, -4.55, .189], [0, -.7, 0], [.189, -4.55, 0], [
      0,
      -4.55,
      -.189,
    ], [-.189, -4.55, 0]]
  ) {
    xyz.push(x / 64, y / 16, z / 32);
    rgb.push(...new Color(0x775942).toArray());
  }
  indices.push(base + 2, base + 1, base + 4, base + 3, base + 1, base);
  geometry.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(rgb, 3));
  geometry.setIndex(indices);
  const crowns = [], trunks = [], branches = [];
  crownsOf(mesh, classify(geometry, "base"), crowns, trunks, branches, "base");
  assert.deepEqual(crowns.map((c) => c.shape), [1, 0]);
  assert.equal(trunks.length, 0);
  assert.equal(branches.length, 2);
  const joint = new Vector3(0, 1, 0).applyMatrix4(branches[0].matrix);
  assert.ok(joint.distanceTo(branches[1].center) < 1e-6);
  const top = new Vector3(0, 1, 0).applyMatrix4(branches[1].matrix);
  assert.ok(top.distanceTo(new Vector3(210, 23.3, 165)) < 1e-5);
  // Both templates write half-height Y coordinates into the position
  // buffer. Measure these in world space against the actual tree foot.
  const foot = branches[0].center;
  const height = (top.y - foot.y) / .55;
  for (
    const [model, sides] of [[canopy().template, 3], [
      boughs(false).geometry,
      8,
    ]]
  ) {
    const { position, coverage } = model.attributes;
    const start = coverage.array.findIndex((value) => value < 0);
    assert.ok(start >= 0);
    const point = new Vector3(), center = new Vector3();
    for (let i = start; i < position.count; i++) {
      if (coverage.getX(i) >= 0) continue;
      point.fromBufferAttribute(position, i).applyMatrix4(crowns[0].matrix);
      assert.ok(point.y > foot.y + .2 * height);
      if (i < start + 2 * sides && (i - start) % 2 === 0) center.add(point);
    }
    center.divideScalar(sides);
    assert.ok(center.y < joint.y);
    const shaft = foot.clone().lerp(
      joint,
      (center.y - foot.y) / (joint.y - foot.y),
    );
    assert.ok(center.distanceTo(shaft) < .02 * height);
    model.dispose();
  }
  // The international wing stores one crown and its crossed stem in
  // separate primitives of the same GLB. Test either traversal order.
  for (const stemFirst of [false, true]) {
    const foliage = mesh.clone(), wood = mesh.clone();
    foliage.geometry = geometry.clone().setIndex(indices.slice(0, -6));
    wood.geometry = geometry.clone().setIndex(indices.slice(-6));
    const root = new Group().add(
      ...(stemFirst ? [wood, foliage] : [foliage, wood]),
    );
    const state = new WeatherUniforms();
    state.models = 1;
    const update = prepareCampus(root, paintCampus(state), "intl", state);
    update(mesh.position, new Vector3(1, 0, 0), .6);
    const batch = root.children.find((o) => o.isInstancedMesh && o.visible);
    assert.equal(batch.count, 2);
    const traits = batch.geometry.attributes.trait;
    assert.deepEqual([traits.getY(0) % 4, traits.getY(1) % 4], [1, 0]);
    release(root);
    state.grain.value.dispose();
  }
  geometry.attributes.position.setZ(base + 3, .189 / 32);
  const invalid = [];
  crownsOf(mesh, classify(geometry, "base"), [], [], invalid, "base");
  assert.equal(invalid.length, 0);
});

Deno.test("pavilion pines keep the needle profile only above the ground plantings", () => {
  const { mesh } = crown(5, .68, .96, 0x20483d, "yiqi");
  const state = new WeatherUniforms();
  state.models = 2;
  const shrub = mesh.clone();
  shrub.geometry = mesh.geometry.clone();
  shrub.position.y = .7;
  mesh.position.y = 5.8;
  const root = new Group().add(mesh, shrub);
  const update = prepareCampus(root, paintCampus(state), "yiqi", state);
  const forward = new Vector3(1, 0, 0);
  update(mesh.position, forward, .6);
  const visible = root.children.find((o) => o.isInstancedMesh && o.visible);
  assert.equal(visible.count, 2);
  const traits = visible.geometry.attributes.trait;
  assert.deepEqual([traits.getY(0) % 4, traits.getY(1) % 4], [3, 0]);
  state.models = 0;
  update(mesh.position, forward, .6);
  assert.equal(visible.parent, null);
  assert.ok(root.children.every((o) => !o.isInstancedMesh || !o.visible));
  release(root);
  state.sprigs.value.dispose();
  state.grain.value.dispose();
});
