import type { Vec3 } from "./types";

// Source: gyyz-3d/model, 3d-render/guanshanhu/landscape.py. Keep all 49
// shared ridge cross-sections so the trail stays level across its width.
export function height(x: number, z: number) {
  const dome = (u: number, v: number, w: number, d: number) =>
    Math.exp(-(((x - u) / w) ** 2) - ((z - v) / d) ** 2);
  const summit = 63 * dome(501, 135, 116, 148) + 29 * dome(589, 192, 125, 94) +
    33 * dome(332, 246, 86, 125) + 19 * dome(249, 353, 62, 70);
  const clearance = Math.min(
    x - 197,
    674 - x,
    z + 40,
    Math.hypot(x - 234, z - 266) - 47,
    Math.max(
      z - 175,
      x - 369 + 3 * Math.sin(z / 23),
      Math.min(x - 355, z - 168),
    ),
    Math.max(
      Math.min(267 - z, Math.max(235 - z, 613 - x)),
      539 - x,
      Math.min(533 - x, 335 - z),
    ),
    Math.max(
      x < 313 ? 382 - z : 354 - z + 5 * Math.sin(x / 15),
      Math.min(256 - x, 418 - z),
    ),
    Math.max(x - 213, 305 - z, z - 326),
  );
  const t = Math.min(1, Math.max(0, clearance / 48));
  return summit * t * t * (3 - 2 * t) - .08;
}

export const trail: [number, number][] = [
  [197, 197],
  [236, 202],
  [291, 217],
  [350, 246],
  [410, 218],
  [430, 227],
  [465, 261],
  [500, 264],
  [555, 272],
  [616, 281],
  [675, 276],
];
function section(x: number) {
  const index = trail.findIndex(([end], i) => i > 0 && x <= end);
  const [a, b] = trail[index - 1], [c, d] = trail[index];
  const z = b + (d - b) * (x - a) / (c - a);
  const y = Math.max(x <= 615 ? .08 : -.08, height(x, z));
  const row: Vec3[] = [];
  for (let i = 0; i <= 21; i++) {
    const v = -40 + i * (z + 34) / 21;
    row.push([x, x < 228 && v < 195 ? -.08 : height(x, v), v]);
  }
  for (const offset of [-2.42, -2, 2, 2.42]) row.push([x, y, z + offset]);
  for (let i = 0; i <= 17; i++) {
    const v = z + 6 + i * (412 - z) / 17;
    row.push([x, height(x, v), v]);
  }
  return row;
}

type Plan = [number, number];
export function terrain(court: Plan[]) {
  const vertices: number[] = [], indices: number[] = [];
  const quad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3) => {
    const i = vertices.length / 3;
    vertices.push(...a, ...b, ...c, ...d);
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  let left = section(197);
  for (let i = 1; i <= 48; i++) {
    const right = section(197 + 477 * i / 48);
    for (let j = 1; j < right.length; j++) {
      const a = left[j - 1], b = left[j], c = right[j], d = right[j - 1];
      if (Math.max(a[1], b[1], c[1], d[1]) >= 0) quad(a, b, c, d);
    }
    left = right;
  }

  // The foot of the dining ramp is 3.01 units below the track. Match the
  // grade changes at the junction and the short retaining bank at z=181.
  const grade = (x: number, z: number) => {
    const ramp = Math.max(-3.01, Math.min(0, .035 * (x - 150)));
    if (z <= 180) return ramp;
    return Math.min(
      0,
      Math.max(
        ramp,
        (z - 240) * 3.01 / 60,
        Math.min(3.01 * (z - 181), (x - 68) * 3.01 / 4),
      ),
    );
  };
  // Keep floor faces short. The long (~650 unit) fan triangles used by
  // the distant visual mesh lose contact precision during capsule sweeps.
  const triangle = (a: Vec3, b: Vec3, c: Vec3) => {
    const edges = [a, b, c];
    const lengths = edges.map(([x, , z], i) =>
      (x - edges[(i + 1) % 3][0]) ** 2 + (z - edges[(i + 1) % 3][2]) ** 2
    );
    const max = Math.max(...lengths);
    if (max > 48 ** 2) {
      const j = lengths.indexOf(max);
      const u = edges[j], v = edges[(j + 1) % 3], w = edges[(j + 2) % 3];
      const mid: Vec3 = [
        (u[0] + v[0]) / 2,
        (u[1] + v[1]) / 2,
        (u[2] + v[2]) / 2,
      ];
      triangle(u, mid, w);
      triangle(mid, v, w);
      return;
    }
    const first = vertices.length / 3;
    vertices.push(...a, ...b, ...c);
    indices.push(first, first + 2, first + 1);
  };
  const fill = (...points: Plan[]) => {
    const edge = points.map(([x, z]): Vec3 => [x, .06 + grade(x, z), z]);
    for (let i = 2; i < edge.length; i++) {
      triangle(edge[0], edge[i - 1], edge[i]);
    }
  };
  const middle: Plan = [150, 240], ne: Plan = [680, -42], se: Plan = [680, 647];
  const [nwCourt, neCourt, seCourt, swCourt] = court;
  fill([19, -42], [64, -42], [64, 180], [19, 180]);
  fill([64, -42], [150, -42], [150, 180], [64, 180]);
  fill([19, 180], [64, 180], [64, 240], [19, 240]);
  fill([64, 180], [68, 180], [68, 181]);
  fill([64, 180], [68, 181], [68, 240], [64, 240]);
  fill([68, 180], [150, 180], [68, 181]);
  fill([68, 181], [150, 180], [150, 181]);
  fill([68, 181], [150, 181], middle, [68, 240]);
  // Leave a rotated hole for the sunken court and its north stair.
  fill(middle, [150, -42], ne);
  fill(middle, ne, neCourt, nwCourt);
  fill(ne, se, seCourt, neCourt);
  fill(se, middle, swCourt, seCourt);
  fill(middle, nwCourt, swCourt);
  fill(middle, se, [19, 604], [19, 240]);
  return {
    vertices: new Float32Array(vertices),
    indices: new Uint32Array(indices),
  };
}
