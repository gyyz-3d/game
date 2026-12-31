import assert from "node:assert/strict";
import { DataTexture, Group, Mesh } from "three";
import catalog from "../../src/world/landmarks.json" with { type: "json" };
import { nearbyZones, Stream, watchContext } from "../src/world/stream.ts";
import { SurfaceMaps } from "../src/world/surface-maps.ts";

const pose = { x: 0, y: 0, z: 0, yaw: 0 };
const landmarks = ["a", "b", "c"].map((zone, i) => ({
  zone,
  anchor: [i * 40, 0, 0],
}));

Deno.test("network hints limit speculative zones independently of model quality", () => {
  const zones = (device) =>
    nearbyZones(landmarks, pose, 0, 2, new Set(), device);
  assert.deepEqual(zones(), ["a", "b", "c"]);
  assert.deepEqual(zones({ deviceMemory: 4 }), ["a", "b"]);
  assert.deepEqual(zones({ connection: { saveData: true } }), ["a"]);
  assert.deepEqual(zones({ connection: { effectiveType: "3g" } }), ["a"]);
});

function fixture(assets = {}, markers = landmarks) {
  const stream = new Stream(
    {
      catalog: { landmarks: markers, assets },
      source: { offline: true },
      zone: "a",
    },
    { scene: new Group(), prepare() {} },
    assert.fail,
  );
  // Skip the independent landscape texture job and control GLB completion.
  stream.ground = () => {};
  const calls = [];
  stream.parse = (id, signal) => {
    const { promise, resolve } = Promise.withResolvers();
    calls.push({ id, signal, resolve });
    return promise;
  };
  return { stream, calls };
}

const settle = (stream) =>
  Promise.all([...stream.pending.values()].map(({ task }) => task));

Deno.test("a neighbour must persist, and a late decode cannot replace a teleport", async () => {
  const { stream, calls } = fixture();
  stream.loaded.set("a", new Group());
  stream.update(.25, pose, 0, 1);
  assert.equal(calls.length, 0);
  stream.update(.25, pose, 0, 1);
  assert.equal(calls[0].id, "b");
  const moving = stream.destination("c");
  assert.equal(calls[0].signal.aborted, true);
  assert.equal(stream.loaded.has("a"), true);
  calls[1].resolve(new Group());
  await moving;
  calls[0].resolve(new Group());
  await settle(stream);
  assert.deepEqual([...stream.loaded.keys()], ["c"]);
  stream.dispose();
});

Deno.test("local detail precedes neighbours and tier swaps retain fittings until ready", async () => {
  const { stream, calls } = fixture({ "details-a": {}, "hd-details-a": {} });
  const shell = new Group();
  const fitting = new Group();
  fitting.name = "fittings_window";
  shell.add(fitting);
  stream.loaded.set("a", shell);
  stream.update(.25, pose, 0, 1);
  assert.equal(calls[0].id, "details-a");
  const detail = new Group().add(fitting.clone());
  calls[0].resolve(detail);
  await settle(stream);
  assert.equal(fitting.visible, false);
  stream.models = 2;
  stream.update(.25, pose, 0, 2);
  assert.equal(calls[1].id, "hd-details-a");
  assert.equal(detail.parent, stream.outdoor);
  calls[1].resolve(new Group().add(fitting.clone()));
  await settle(stream);
  assert.equal(detail.parent, null);
  assert.equal(fitting.visible, false);
  stream.update(.25, pose, 0, 0);
  assert.equal(fitting.visible, true);
  stream.dispose();
});

Deno.test("the east Dezhong gallery and Yiqun stay detailed at their shared edge", () => {
  const corner = { x: 259.5, z: 490.3, yaw: .24, y: .12 };
  // Even when arriving from the garden with three other zones resident.
  const warm = new Set(["bi-garden", "garden", "spring-fruit"]);
  for (const quality of [1, 2]) {
    for (const yaw of [.24, -1.5, 2.9]) {
      const zones = nearbyZones(
        catalog.landmarks,
        { ...corner, yaw },
        0,
        quality,
        warm,
      );
      assert.deepEqual(zones.slice(0, 2), ["courts", "plaza"]);
    }
  }
  assert.deepEqual(nearbyZones(catalog.landmarks, corner, 0, 0, warm), [
    "courts",
  ]);
});

Deno.test("rear culling has a turn buffer and preserves the driver's path", () => {
  const places = [{ zone: "road", anchor: [0, 0, -55] }];
  const orbit = (loaded, speed) =>
    nearbyZones(places, pose, speed, 2, new Set(loaded), {}, Math.PI);
  assert.deepEqual(orbit([], 0), []);
  assert.deepEqual(orbit(["road"], 0), ["road"]);
  assert.deepEqual(orbit([], 20), ["road"]);
});

Deno.test("in-zone travel keeps installed fittings and a pending replacement keeps its predecessor", async () => {
  const { stream, calls } = fixture({ "details-a": {} });
  const shell = new Group();
  const detail = new Group();
  stream.loaded.set("a", shell);
  stream.loaded.set("details-a", detail);
  stream.loaded.set("b", new Group());
  await stream.destination("a");
  assert.equal(stream.loaded.get("details-a"), detail);
  assert.equal(stream.loaded.has("b"), false);
  const arrival = { ...pose, x: 100 };
  stream.update(.25, arrival, 0, 1);
  assert.equal(calls[0].id, "c");
  assert.equal(stream.loaded.get("a"), shell);
  assert.equal(stream.loaded.get("details-a"), detail);
  calls[0].resolve(new Group());
  await settle(stream);
  stream.update(.25, arrival, 0, 1);
  calls[1].resolve(new Group());
  await settle(stream);
  stream.update(.25, arrival, 0, 1);
  assert.deepEqual([...stream.loaded.keys()], ["c", "b"]);
  stream.dispose();
});

Deno.test("altitude hysteresis keeps existing detail without loading new detail", () => {
  const { stream, calls } = fixture({ "details-a": {} });
  stream.loaded.set("a", new Group());
  stream.loaded.set("details-a", new Group());
  const fly = (y) => stream.update(.25, { ...pose, y }, 0, 2);
  fly(53);
  assert.equal(stream.loaded.has("details-a"), true);
  fly(57);
  fly(53);
  assert.equal(stream.loaded.has("details-a"), false);
  fly(96);
  assert.equal(stream.loaded.has("a"), true);
  fly(101);
  fly(96);
  assert.equal(stream.loaded.size, 0);
  assert.equal(calls.length, 0);
  stream.dispose();
});

Deno.test("rear walls retain their own model when nearby garden pins are closer", () => {
  for (
    const [x, z, zone] of [
      [181, 378, "sport"],
      [327, 382, "hill"],
      [648, 565, "east-sport"],
      [165, 108, "residences"],
      [266, 266, "centenary"],
      [620, 384, "intl"],
      [212, 192, "services"],
      [363, -23, "north"],
    ]
  ) {
    for (let i = 0; i < 8; i++) {
      const view = { x, y: .12, z, yaw: i * Math.PI / 4 };
      const previous = new Set(["yiqi", "garden", "boya", "north"]);
      assert.equal(
        nearbyZones(catalog.landmarks, view, 0, 2, previous, {
          connection: { saveData: true },
        })[0],
        zone,
      );
    }
  }
});

Deno.test("a turn after decoding skips the foliage pass and retires the unused buffers", async () => {
  const { stream, calls } = fixture();
  let prepared = 0, released = 0;
  stream.scene.prepare = () => prepared++;
  for (let i = 0; i < 10; i++) {
    stream.update(.25, pose, 0, 2);
    const mesh = new Mesh();
    mesh.geometry.addEventListener("dispose", () => released++);
    calls[i].resolve(new Group().add(mesh));
    await Promise.resolve();
    stream.indoors(true);
    await settle(stream);
    stream.indoors(false);
    assert.equal(stream.loaded.size, 0);
    assert.equal(stream.outdoor.children.length, 0);
  }
  assert.equal(prepared, 0);
  assert.equal(released, 10);
  stream.dispose();
});

Deno.test("base registrations survive indoor visits but detach once on teardown", async () => {
  const { stream, calls } = fixture();
  let detached = 0, disposed = 0;
  const mesh = new Mesh();
  mesh.geometry.addEventListener("dispose", () => disposed++);
  const base = new Group().add(mesh);
  base.addEventListener("removed", () => detached++);
  const ready = stream.start();
  calls[0].resolve(base);
  calls[1].resolve(new Group());
  await ready;
  stream.indoors(true);
  assert.equal(base.parent, stream.outdoor);
  assert.equal(detached, 0);
  stream.dispose();
  assert.equal(base.parent, null);
  assert.equal(stream.loaded.size, 0);
  assert.deepEqual([detached, disposed], [1, 1]);
});

Deno.test("HD detail follows distant wings of selected zones without adding slots", async () => {
  for (
    const [zone, x, z, markers] of [
      ["east-sport", 675, 565, catalog.landmarks],
      [
        "courts",
        259.5,
        490.3,
        catalog.landmarks.filter((m) => m.id === "senxun"),
      ],
      [
        "residences",
        165,
        108,
        catalog.landmarks.filter((m) => m.id === "dorm-7"),
      ],
      ["intl", 620, 384, catalog.landmarks.filter((m) => m.id === "dorm-11")],
    ]
  ) {
    const layer = "hd-details-" + zone;
    const { stream, calls } = fixture({ [layer]: {} }, markers);
    stream.models = 2;
    const p = { ...pose, x, z };
    assert.ok(
      markers.filter((m) => m.zone === zone).every((m) =>
        Math.hypot(x - m.anchor[0], z - m.anchor[2]) > 80
      ),
    );
    stream.loaded.set(zone, new Group());
    stream.update(.25, p, 0, 2);
    assert.equal(calls[0]?.id, layer, zone);
    calls[0].resolve(new Group());
    await settle(stream);
    assert.deepEqual([...stream.loaded.keys()], [zone, layer]);
    stream.models = 1;
    stream.update(.25, p, 0, 1);
    assert.equal(stream.loaded.has(layer), false);
    stream.dispose();
    await settle(stream);
  }
});

Deno.test("context loss ends a launch once, even if the browser restores WebGL", () => {
  const canvas = new EventTarget();
  const failures = [];
  const lost = watchContext(canvas, (error) => failures.push(error));
  const event = new Event("webglcontextlost", { cancelable: true });
  assert.equal(lost.aborted, false);
  canvas.dispatchEvent(event);
  assert.equal(event.defaultPrevented, true);
  assert.equal(lost.aborted, true);
  assert.deepEqual(failures, [lost.reason]);
  canvas.dispatchEvent(new Event("webglcontextrestored"));
  canvas.dispatchEvent(new Event("webglcontextlost"));
  assert.equal(lost.aborted, true);
  assert.equal(failures.length, 1);
});

Deno.test("menu downgrades stop HD surfaces before the next outdoor tick", async () => {
  for (const setting of ["models", "effects"]) {
    const near = { ...pose, x: 291, z: 487, yaw: Math.PI };
    const { stream } = fixture({ "hd-material-worker": {} }, [
      { zone: "a", anchor: [near.x, 0, near.z] },
    ]);
    const signals = [];
    const maps = stream.scene.surfaces = new SurfaceMaps();
    const brick = maps.maps.brick.value = new DataTexture();
    maps.ready.value = 1;
    let retired = 0;
    brick.addEventListener("dispose", () => retired++);
    stream.launch.source.read = (_id, signal) => {
      signals.push(signal);
      return new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason))
      );
    };
    stream.models = 2;
    stream.effects = 2;
    stream.loaded.set("a", new Group());
    const tick = () => stream.update(.25, near, 0, stream.tier);
    tick();
    assert.equal(signals.length, 2);
    stream[setting] = 1;
    assert.equal(retired, 1);
    assert.equal(maps.maps.brick.value, null);
    assert.equal(maps.ready.value, 0);
    assert.ok(signals.every((signal) => signal.aborted));
    tick();
    assert.equal(signals.length, 2);
    stream[setting] = 2;
    tick();
    assert.equal(signals.length, 4);
    stream.dispose();
    assert.ok(signals.every((signal) => signal.aborted));
  }
  await Promise.resolve();
});
