import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Matrix4,
  Quaternion,
  Vector3,
} from "three";
import type { Plant } from "./scenery-plants";

// Both the limewashed foot and the short tapering limbs use a single ring
// template per zone. Vertical UVs follow the wood, including horizontal limbs.
export function trunkGeometry(branch = false) {
  const pos: number[] = [],
    shades: number[] = [],
    uv: number[] = [],
    indices: number[] = [],
    tags: number[] = [];
  const steps = branch ? 10 : 22;
  const bark = new Color(0x5b4735),
    base = new Color(0x75634f),
    lime = new Color(0xe5e1ce);
  let row = 0;
  function ring(y: number, r: number, color: Color) {
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, a = Math.PI * 2 * u;
      const root = .5 + .5 * Math.cos(5 * a + .51 * Math.sin(3 * a));
      const ridge = .042 * Math.cos(5 * a + .41 * y) +
        .023 * Math.sin(3 * a - 7 * y);
      const foot = branch ? 0 : Math.max(0, 1 - 3.64 * y) * root ** 4;
      const width = r * (1 + ridge) + .98 * foot;
      const height = y +
        (!branch && y > .9
          ? .025 * Math.sin(3 * a) + .012 * Math.sin(7 * a)
          : 0);
      const bow = branch
        ? .069 * Math.sin(y * Math.PI)
        : .054 * Math.sin(y * 5);
      pos.push(
        width * Math.cos(a) + bow,
        height,
        width * Math.sin(a) + .03 * Math.cos(3 * y),
      );
      uv.push(2 * u, y);
      const tint = .79 + .26 * root + .14 * Math.sin(9 * a + 3 * y) -
        .14 * foot;
      shades.push(color.r * tint, color.g * tint, color.b * tint);
      tags.push(branch ? -3 : -2);
      if (row && i) {
        const h = row * (steps + 1) + i, j = h - steps - 1;
        indices.push(j - 1, h - 1, h, j - 1, h, j);
      }
    }
    row++;
  }
  if (branch) {
    ring(-.035, .71, bark);
    ring(.011, 1.056, bark);
    ring(.27, 1.013, bark);
    ring(.69, .863, bark);
    ring(.95, .715, bark);
    ring(1.031, .43, bark);
  } else {
    ring(-.019, 1.29, bark);
    ring(.042, 1.175, base);
    ring(.094, 1.138, lime);
    ring(.24, 1.092, lime);
    ring(.56, 1.105, lime);
    ring(.966, 1.11, lime);
    ring(.967, 1.11, bark);
    ring(1.025, 1.12, bark);
    ring(1.081, .771, bark);
  }
  const mesh = new BufferGeometry();
  mesh.setIndex(indices);
  mesh.setAttribute("position", new Float32BufferAttribute(pos, 3));
  mesh.setAttribute("color", new Float32BufferAttribute(shades, 3));
  mesh.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  mesh.setAttribute("coverage", new Float32BufferAttribute(tags, 1));
  mesh.computeVertexNormals();
  return mesh;
}

const up = new Vector3(0, 1, 0), white = new Color(0xffffff);

// garden_gate.branch emits three rings for these trees. Meshopt reorders
// vertices, so recover the rings along the main axis before rounding them.
export function limbs(points: Vector3[], out: Plant[]) {
  const count = points.length / 3;
  const far = (p: Vector3) =>
    points.reduce((a, b) =>
      a.distanceToSquared(p) > b.distanceToSquared(p) ? a : b
    );
  const a = far(points[0]), axis = far(a).clone().sub(a).normalize();
  points.sort((p, q) => p.dot(axis) - q.dot(axis));
  const joints = [0, 1, 2].map((i) => {
    const ring = points.slice(i * count, (i + 1) * count);
    const center = ring.reduce((sum, p) => sum.add(p), new Vector3())
      .divideScalar(count);
    const r = ring.reduce((sum, p) => sum + center.distanceTo(p), 0) / count;
    return { center, r };
  });
  if (joints[0].r < joints[2].r) joints.reverse();
  if (joints[0].r < .051 || joints[0].r > .33) return;
  for (let i = 0; i < 2; i++) {
    const start = joints[i], end = joints[i + 1];
    const direction = end.center.clone().sub(start.center);
    const length = direction.length();
    const width = Math.max(start.r, end.r * 1.28);
    const turn = new Quaternion().setFromUnitVectors(up, direction.normalize());
    const matrix = new Matrix4().compose(
      start.center,
      turn,
      new Vector3(width, length, width),
    );
    out.push({ center: start.center, matrix, color: white, kind: 0, shape: 0 });
  }
}
