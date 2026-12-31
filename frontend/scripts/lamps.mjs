// Reuse the decoded campus blocks from the reflection bake. A light needs
// only one byte per ray, even where the geometry is very finely tessellated.
import {
  faceSize,
  fixtures,
  lampColumns,
  lampRows,
  passage,
} from "../src/world/campus-lamps.ts";

import { lampAtlas as layout } from "../src/world/reflection-views.ts";

const { width: lampWidth, height: lampHeight, strips } = layout;
const radius = 255 / 16;

function raster(depth, offset, a, b, c) {
  const x = b[0] - a[0], y = b[1] - a[1], u = c[0] - a[0], v = c[1] - a[1];
  const det = x * v - y * u;
  if (Math.abs(det) < 1e-6) return;
  const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0])));
  const x1 = Math.min(faceSize - 1, Math.floor(Math.max(a[0], b[0], c[0])));
  const y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1])));
  const y1 = Math.min(faceSize - 1, Math.floor(Math.max(a[1], b[1], c[1])));
  const dz = b[2] - a[2], dw = c[2] - a[2];
  for (let j = y0; j <= y1; j++) {
    let k = offset + lampWidth * j + x0;
    let s = ((x0 - a[0]) * v - (j - a[1]) * u) / det;
    let t = ((j - a[1]) * x - (x0 - a[0]) * y) / det;
    for (let i = x0; i <= x1; i++, k++, s += v / det, t -= y / det) {
      if (s < 0 || t < 0 || s + t > 1) continue;
      // Interpolate reciprocal depth. Quantise after perspective correction.
      const d = Math.round(16 / (a[2] + dz * s + dw * t));
      if (d < depth[k]) depth[k] = d;
    }
  }
}

function project(depth, offset, near, a, b, c, axis, sign) {
  const u = (axis + 1) % 3, v = (axis + 2) % 3;
  const x = sign * a[axis], y = sign * b[axis], z = sign * c[axis];
  if (Math.max(x, y, z) < near) return;
  if (
    a[u] > x && b[u] > y && c[u] > z || a[u] < -x && b[u] < -y && c[u] < -z ||
    a[v] > x && b[v] > y && c[v] > z || a[v] < -x && b[v] < -y && c[v] < -z
  ) return;
  // Clip at the diffuser before projection. Dropping crossing triangles
  // would punch holes in the ceiling, which often spans several bays.
  const points = [];
  let last = c;
  for (const p of [a, b, c]) {
    const d = sign * p[axis], prev = sign * last[axis];
    if ((d < near) !== (prev < near)) {
      const f = (near - prev) / (d - prev);
      points.push([
        last[u] + f * (p[u] - last[u]),
        last[v] + f * (p[v] - last[v]),
        near,
      ]);
    }
    if (d >= near) points.push([p[u], p[v], d]);
    last = p;
  }
  for (const q of points) {
    q[2] = 1 / q[2];
    q[0] = (1 + q[0] * q[2]) * faceSize * .5 - .5;
    q[1] = (1 + q[1] * q[2]) * faceSize * .5 - .5;
  }
  offset += faceSize * (axis + (sign < 0 ? lampWidth : 0));
  for (let j = 2; j < points.length; j++) {
    raster(depth, offset, points[0], points[j - 1], points[j]);
  }
}

// Six standards are embedded in the broad tree envelopes. The game
// replaces those closed green hulls with moving sprays. Baking the hulls
// here would put a solid lid directly under the lamps in every season.
function canopy(rgb, i) {
  return rgb[i + 1] > rgb[i] + 5 && rgb[i + 1] > rgb[i + 2] - 3;
}

export function lampAtlas(blocks, lamps = fixtures) {
  if (lamps.length > lampColumns * lampRows) throw Error("Lamp atlas overflow");
  const depth = new Uint8Array(lampWidth * lampHeight).fill(255);
  const xyz = [new Float64Array(3), new Float64Array(3), new Float64Array(3)];
  for (const [id, lamp] of lamps.entries()) {
    const [x, y, z] = lamp.position;
    const offset = faceSize *
      (3 * (id % lampColumns) + 2 * lampWidth * Math.floor(id / lampColumns));
    // Exclude the luminous fixture and its metal casing, including the
    // three globes on the library standards.
    const near = lamp.ceiling
      ? .74
      : lamp.zone === "centenary"
      ? .92
      : lamp.radius < 1
      ? .41
      : lamp.zone === "plaza"
      ? .54
      : .57;
    for (const { vertices: p, rgba, tri, left, right, front, back } of blocks) {
      if (
        left > x + radius || right < x - radius || front > z + radius ||
        back < z - radius
      ) continue;
      for (let i = 0; i < tri.length; i += 3) {
        const a = tri[i], b = tri[i + 1], c = tri[i + 2];
        if (
          Math.min(p[a], p[b], p[c]) > x + radius ||
          Math.max(p[a], p[b], p[c]) < x - radius ||
          Math.min(p[a + 2], p[b + 2], p[c + 2]) > z + radius ||
          Math.max(p[a + 2], p[b + 2], p[c + 2]) < z - radius ||
          Math.min(p[a + 1], p[b + 1], p[c + 1]) > y + radius ||
          Math.max(p[a + 1], p[b + 1], p[c + 1]) < y - radius
        ) continue;
        if (
          lamp.zone === "plaza" && id < passage && z < 515 && rgba &&
          Math.min(p[a + 1], p[b + 1], p[c + 1]) > 1.6 &&
          canopy(rgba, a) && canopy(rgba, b) && canopy(rgba, c)
        ) continue;
        for (let j = 0; j < 3; j++) {
          const k = tri[i + j];
          xyz[j][0] = p[k] - x;
          xyz[j][1] = p[k + 1] - y;
          xyz[j][2] = p[k + 2] - z;
        }
        for (let axis = 0; axis < 3; axis++) {
          project(depth, offset, near, xyz[0], xyz[1], xyz[2], axis, 1);
          project(depth, offset, near, xyz[0], xyz[1], xyz[2], axis, -1);
        }
      }
    }
  }
  return depth;
}

export async function bakeLamps(blocks, emit) {
  const data = lampAtlas(blocks);
  const bytes = data.length / strips;
  for (let i = 0; i < strips; i++) {
    await emit("lamps-" + i, data.subarray(i * bytes, (i + 1) * bytes));
  }
}
