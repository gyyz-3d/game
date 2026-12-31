import assert from "node:assert/strict";
import { Group, Vector3 } from "three";
import { schoolGallery } from "../src/world/court-arcade.ts";
import { facadeTrim, Trim } from "../src/world/facade-trim.ts";
import { classify } from "../src/world/scenery-finishes.ts";
import { release } from "../src/world/stream.ts";

function trims(zone, high = true) {
  const root = new Group();
  facadeTrim(zone, root, high);
  root.updateMatrixWorld(true);
  return root;
}

Deno.test("trim remains in the correct streaming root, with finite, opaque, nondegenerate faces", () => {
  const batches = [
    ["courts", true, 15],
    ["courts", false, 3],
    ["plaza", true, 2],
    ["residences", true, 18],
    ["sport", true, 0],
    ["plaza", false, 0],
    ["residences", false, 0],
  ];
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (const [zone, high, count] of batches) {
    const root = trims(zone, high);
    assert.equal(root.children.length, count);
    let disposed = 0, lit = 0;
    for (const { geometry: g, matrixWorld: world } of root.children) {
      g.addEventListener("dispose", () => disposed++);
      const p = g.attributes.position;
      assert.ok(g.boundingBox && !g.boundingBox.isEmpty());
      assert.ok(p.array.every(Number.isFinite));
      assert.equal(g.attributes.color.count, p.count);
      const { leaf } = classify(g, "details-" + zone, zone, world);
      assert.ok(
        leaf.every((tag) => tag === 0 || tag === 16),
        "fittings stay opaque and static",
      );
      for (let i = 0; i < leaf.length; i++) {
        if (leaf[i] !== 16) continue;
        lit++;
        const y = p.getY(i);
        assert.ok((y >= 3.506 && y <= 3.555) || (y >= 4.946 && y <= 4.995));
      }
      const index = g.index.array;
      assert.ok(index.length > 0 && index.length % 3 === 0);
      for (let i = 0; i < index.length; i += 3) {
        a.fromBufferAttribute(p, index[i]);
        b.fromBufferAttribute(p, index[i + 1]).sub(a);
        c.fromBufferAttribute(p, index[i + 2]).sub(a);
        assert.ok(b.cross(c).lengthSq() > 1e-12);
      }
    }
    assert.equal(
      lit,
      zone === "courts" ? 60 * 2 * (high ? 4 : 8) : 0,
      "only arcade tubes glow",
    );
    release(root);
    assert.equal(disposed, count);
  }
});

Deno.test("teaching wings leave both arcades open and put downpipes on solid piers", () => {
  const root = trims("courts");
  for (let k = 0; k < 3; k++) {
    const front = root.getObjectByName("trim_classrooms_" + k + "_1");
    const rear = root.getObjectByName("trim_gallery_" + k + "_1");
    for (const m of [front, rear]) {
      const p = m.geometry.attributes.position;
      let seats = 0;
      for (let i = 0; i < p.count; i++) {
        if (Math.abs(p.getY(i) - 2.922) < .0001) seats++;
        const x = Math.abs(p.getX(i)), y = p.getY(i), z = p.getZ(i);
        if (y >= 5.08 || x > 5.9) continue;
        assert.equal(m, front);
        if (y > 4.94) {
          assert.ok(Math.abs(x - 2.78125) < .74);
          assert.ok(Math.min(Math.abs(z + 1.37), Math.abs(z - 3.21)) < .19);
        } else {
          assert.ok(x > 4.66 && x < 4.81, "display hugs the study wall");
          assert.ok(Math.abs(z - .92) < 3.4, "both entrances stay clear");
        }
      }
      assert.equal(
        seats,
        6 * 2 * 4,
        "two square corbel seats at each window soffit",
      );
    }
    const north = root.getObjectByName("trim_classrooms_" + k + "_0");
    const n = north.geometry.attributes.position;
    for (let i = 0; i < n.count; i++) {
      const x = n.getX(i), y = n.getY(i), z = n.getZ(i);
      if (y >= 3.5) continue;
      assert.ok(Math.abs(x - 5.5625 * Math.round(x / 5.5625)) < .24);
      const distance = Math.min(Math.abs(z - 5.05), Math.abs(z + 3.25));
      assert.ok(distance > .239 && distance < .315, "poster inside pier shoe");
    }
    const south = root.getObjectByName("trim_classrooms_" + k + "_2");
    const p = south.geometry.attributes.position;
    let outlets = 0;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) < .92 && p.getZ(i) > 6.1) {
        assert.ok(Math.abs(Math.abs(p.getX(i)) - 14.44) < .09);
        assert.ok(p.getZ(i) > 6.27);
        outlets++;
      }
    }
    assert.equal(outlets, 32, "two open octagonal outlets");
  }
  release(root);
});

Deno.test("Yiqun trim clears its front corner drainpipes and the dormitory porches", () => {
  const plaza = trims("plaza"), dorms = trims("residences");
  for (const mesh of plaza.children) {
    const p = mesh.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = Math.abs(p.getX(i));
      assert.ok(x > 16);
      if (mesh.name === "trim_yiqun_1") {
        // Keep clear of the 66 mm pipe and 84 mm unions.
        assert.ok(Math.hypot(x - 32.546, p.getZ(i) - 8.754) > .084);
      }
    }
  }
  for (const mesh of dorms.children) {
    const p = mesh.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) < 3.75) assert.ok(Math.abs(p.getX(i)) > 4.7);
    }
  }
  release(plaza);
  release(dorms);
});

Deno.test("both tiers register all 234 sills, tilted vents, blinds and gallery rails in shell coordinates", () => {
  const point = new Vector3();
  const key = (x, y, z) =>
    [x, y, z].map((v) => Math.round(v * 10000)).join(",");
  for (const high of [false, true]) {
    const root = trims("courts", high), points = new Set();
    for (const mesh of root.children) {
      const p = mesh.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        point.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
        points.add(key(point.x, point.y, point.z));
      }
    }
    // Independent coordinates from architecture/courts.py and classroom_bays.
    const c = Math.cos(.075), s = Math.sin(.075);
    let count = 0;
    for (const [cx, cz] of [[226, 489], [354, 498], [452, 506]]) {
      for (const [row, depth] of [-36.2, 1.2, 36.2].entries()) {
        const facing = row === 0 ? -1 : 1;
        const has = (x, y, z) => {
          const u = facing * x, v = depth + facing * z;
          return points.has(key(cx + c * u - s * v, y, cz + s * u + c * v));
        };
        for (let i = row === 2 ? 0 : 1; i < 5; i++) {
          const floor = row === 2
            ? i * 3.66
            : row === 0
            ? 3.96 + (i - 1) * 3.585
            : 5.4 + (i - 1) * 3.225;
          const y = floor + (row === 2 ? 2.04 : 1.78);
          if (row !== 2) assert.ok(has(-22.24, floor + 1.35, -6.37 - 2.57));
          for (let j = 0; j < 6; j++) {
            const x = (j - 2.5) * 7.22, k = 7 * i + j + row;
            assert.ok(has(x - 3.063, y - 1.129, 5.87));
            assert.equal(has(x - 3.063, y - 1.055, 5.87), high);
            for (let pane = 0; pane < 4; pane++) {
              const u = x + (pane - 1.5) * 1.48;
              assert.equal(
                has(u - .685, y + .56, 5.88),
                k % 3 !== 0 && pane === k % 4,
              );
              const rows = Math.floor((.15 + (k % 5) * .095) / .065);
              for (let n = 1; n <= 8; n++) {
                const blade = k % 4 !== 0 && n < rows && (high || n % 2 === 1);
                assert.equal(has(u - .7, y + .52 - .065 * n, 5.595), blade);
              }
            }
            count++;
          }
        }
      }
    }
    assert.equal(count, 234);
    release(root);
  }
});

Deno.test("both tiers keep lamps, pier prints and wall displays in the same court frames", () => {
  const p = new Vector3();
  for (const high of [false, true]) {
    const root = trims("courts", high);
    const positions = new Set();
    const key = (x, y, z) =>
      [x, y, z].map((a) => Math.round(a * 1e4)).join("/");
    for (const mesh of root.children) {
      const attr = mesh.geometry.attributes.position;
      for (let i = 0; i < attr.count; i++) {
        p.fromBufferAttribute(attr, i).applyMatrix4(mesh.matrixWorld);
        positions.add(key(p.x, p.y, p.z));
      }
    }
    const c = Math.cos(.075), s = Math.sin(.075);
    for (const [cx, cz] of [[226, 489], [354, 498], [452, 506]]) {
      const has = (u, y, v) =>
        positions.has(key(cx + c * u - s * v, y, cz + s * u + c * v));
      for (const side of [-1, 1]) {
        assert.ok(has(side * 4.8, 1.14, 2.12 + side * 1.81));
        assert.ok(has(side * .219, 1.6175, -32.95 + side * .24));
      }
      for (const [north, depth] of [[true, -36.2], [false, 1.2]]) {
        for (let j = north ? -4 : -1; j < (north ? 4 : 1); j++) {
          for (const z of [-1.37, 3.21]) {
            for (const d of [-.081, .081]) {
              const x = (j + .5) * 5.5625 - .644;
              const v = z + d - .046;
              assert.ok(
                has(
                  north ? -x : x,
                  north ? 3.507 : 4.947,
                  depth + (north ? -v : v),
                ),
              );
            }
          }
        }
      }
    }
    release(root);
  }
});

Deno.test("gallery storage follows alternating cabinets and survives LOD switches", () => {
  const anchors = new Set();
  for (let court = 0; court < 3; court++) {
    for (let row = 0; row < 2; row++) {
      for (let level = 1; level <= 4; level++) {
        const banks = level === 4
          ? []
          : level % 2
          ? [-18.05, 3.61, 18.05]
          : [-10.83, -3.61, 10.83];
        const signature = (high) => {
          const root = new Group(), trim = new Trim();
          schoolGallery(trim, court, row, level, 0, high);
          trim.add(root, "gallery", 0, 0, 0);
          const attr = root.children[0].geometry.attributes.position;
          const files = new Set(), used = new Set();
          for (let i = 0; i < attr.count; i++) {
            const x = attr.getX(i), y = attr.getY(i), z = attr.getZ(i);
            if (z > 0) {
              assert.ok(
                y > 1.73 && y < 2.69,
                "clear planting and ceiling beams",
              );
              continue;
            }
            assert.ok(z >= -2.37 && z < -1.9 && y > 1.25);
            const bank = banks.find((b) => Math.abs(x - b) < 2.82);
            assert.notEqual(bank, undefined, "clear door and window bays");
            used.add(bank);
            if (Math.abs(z + 2.056) < 1e-5 && y > 2.14) {
              files.add([x, y].join("/"));
            }
          }
          assert.equal(used.size, banks.length);
          release(root);
          return [...files].join(",");
        };
        const low = signature(false);
        assert.equal(low, signature(true));
        if (level !== 4) anchors.add(low);
      }
    }
  }
  assert.equal(anchors.size, 18, "each wing and level has its own seed");
});
