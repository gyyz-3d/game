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
  const steps = branch ? 12 : 32;
  const bark = new Color(0x75523e),
    base = new Color(0x795d4b),
    lime = new Color(0xe5e1ce);
  let row = 0;
  function ring(y: number, r: number, color: Color) {
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, a = Math.PI * 2 * u;
      // Root flares fade individually into shallow helical bark ridges.
      const root = .5 + .5 * Math.cos(5 * a + .51 * Math.sin(3 * a) - y);
      const ridge = .031 * Math.cos(5 * a + .41 * y) +
        .017 * Math.sin(3 * a - 7 * y) + .011 * Math.cos(11 * a + 5 * y);
      const foot = branch ? 0 : Math.max(0, 1 - 2.83 * y) ** 2 * root ** 3 *
        (1.25 + .34 * Math.sin(3 * a));
      const width = r * (1 + ridge) + foot;
      const height = y +
        (!branch && y > .9
          ? .025 * Math.sin(3 * a) + .012 * Math.sin(7 * a)
          : 0);
      const bow = branch
        ? .159 * Math.sin(y * Math.PI)
        : .054 * Math.sin(y * 5);
      pos.push(
        width * Math.cos(a) + bow,
        height,
        width * Math.sin(a) + .03 * Math.cos(3 * y),
      );
      uv.push(2 * u - 1, y * 2 - 1);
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
    ring(.24, 1.05, bark);
    ring(.43, 1.023, bark);
    ring(.71, .927, bark);
    ring(.95, .782, bark);
    ring(1.031, .43, bark);
  } else {
    ring(-.016, 1.29, bark);
    ring(.026, 1.21, base);
    ring(.063, 1.166, base);
    ring(.094, 1.138, lime);
    ring(.15, 1.121, lime);
    ring(.30, 1.104, lime);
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
  // The UV seam shares one smooth normal even on a flared root.
  const normals = mesh.attributes.normal;
  const first = new Vector3(), last = new Vector3();
  for (let i = 0; i < normals.count; i += steps + 1) {
    first.fromBufferAttribute(normals, i)
      .add(last.fromBufferAttribute(normals, i + steps)).normalize();
    normals.setXYZ(i, first.x, first.y, first.z);
    normals.setXYZ(i + steps, first.x, first.y, first.z);
  }
  return mesh;
}

const up = new Vector3(0, 1, 0), white = new Color(0xffffff);

// Mesh.tree in the persistent forest and along the outer lanes draws a
// crossed pair of triangles. The shared apex is 55% of tree height. Verify
// both pairs of feet before fitting a round shaft. These trees have no wash.
export function forestTrunk(points: Vector3[], branches: Plant[]) {
  points.sort((a, b) => a.y - b.y);
  const tip = points[4], foot = tip.clone();
  foot.y = points[0].y;
  const height = (tip.y - foot.y) / .55;
  const radius = height * .027;
  if (radius < .055 || radius > .44) return;
  let feet = 0;
  for (let i = 0; i < 4; i++) {
    const p = points[i];
    if (
      Math.abs(p.y - foot.y) > .01 ||
      Math.abs(p.distanceTo(foot) - radius) > .016
    ) return;
    if (Math.abs(p.x - foot.x) < .012) feet |= p.z < foot.z ? 1 : 2;
    else if (Math.abs(p.z - foot.z) < .012) feet |= p.x < foot.x ? 4 : 8;
    else return;
  }
  if (feet !== 15) return;
  const bend = .29 * radius;
  const joint = foot.clone();
  joint.y += height * .245;
  joint.x += bend * Math.sin(foot.z);
  joint.z += bend * Math.cos(foot.x);
  segment(branches, foot, joint, radius * 1.1);
  segment(branches, joint, tip, radius * .77);
  // Mesh.tree places the centre of its crown at 65% of total height.
  return new Vector3(foot.x, foot.y + height * .65, foot.z);
}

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
  // Avenue trees have two smaller leaf clusters either side of each
  // four-sided arm. Split from its outer half, never from a satellite.
  if (count === 4 && joints[2].r < .04 && joints[0].r > .075) {
    const mid = joints[1].center, end = joints[2].center;
    const axis = end.clone().sub(mid);
    if (axis.lengthSq() > .22) {
      const side = axis.clone().cross(up).normalize();
      for (const sign of [-1, 1]) {
        const phase = Math.sin(end.x * 2.31 + end.z * .935 + sign);
        const fork = mid.clone().lerp(end, .28 + phase * .15);
        const bud = end.clone().addScaledVector(
          side,
          sign * (.42 + .13 * phase),
        )
          .addScaledVector(axis, .21);
        bud.y += .13 + phase * .19;
        // Break the paired silhouette with a rising side shoot. The
        // inner end stays on the new arm, clear of its parent's bark.
        const elbow = fork.clone().lerp(bud, .58);
        elbow.y -= .08 + phase * .044;
        segment(out, fork, elbow, .037);
        segment(out, elbow, bud, .026, fork);
        const shoot = elbow.clone().lerp(bud, .48)
          .addScaledVector(side, -sign * .27);
        shoot.y += .21 + phase * .08;
        segment(out, elbow, shoot, .017, fork);
      }
    }
  }
  for (let i = 0; i < 2; i++) {
    const start = joints[i], end = joints[i + 1];
    segment(out, start.center, end.center, Math.max(start.r, end.r * 1.28));
  }
}

function segment(
  out: Plant[],
  center: Vector3,
  tip: Vector3,
  width: number,
  lodCenter = center,
) {
  const direction = tip.clone().sub(center);
  const length = direction.length();
  const turn = new Quaternion().setFromUnitVectors(up, direction.normalize());
  const matrix = new Matrix4().compose(
    center,
    turn,
    new Vector3(width, length, width),
  );
  out.push({ center, lodCenter, matrix, color: white, kind: 0, shape: 0 });
}

// history.street_tree has two pentagonal bands below the fork. Its two
// arms share one triangular ring after Meshopt. The upper tips can be at
// almost identical elevations, so split the two tips by proximity.
export function streetTree(
  points: Vector3[],
  trunks: Plant[],
  branches: Plant[],
) {
  points.sort((a, b) => a.y - b.y);
  const fork = points.length === 9;
  const count = fork ? 3 : 5;
  const joint = (ring: Vector3[]) =>
    ring.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(count);
  const bottom = points.slice(0, count), start = joint(bottom);
  const radius = bottom[0].distanceTo(start);
  if (!fork) {
    const end = joint(points.slice(count));
    if (
      Math.abs(radius - .25) < .006 && Math.abs(end.y - start.y - 1.34) < .006
    ) {
      segment(trunks, start, end, .238);
    } else if (Math.abs(radius - .20) < .006 && end.y - start.y > 1.6) {
      segment(branches, start, end, .224);
    }
    return;
  }
  if (Math.abs(radius - .17) > .006) return;
  const tips = points.slice(count);
  tips.sort((a, b) =>
    a.distanceToSquared(points[count]) - b.distanceToSquared(points[count])
  );
  const arms: Vector3[] = [];
  for (let i = 0; i < 6; i += 3) {
    const end = joint(tips.slice(i, i + 3));
    // Reach is measured from the root. The bent joint shifts up to
    // 23 cm on each axis, while the branch tips stay fixed.
    if (
      Math.abs(Math.hypot(end.x - start.x, end.z - start.z) - 2.31) < .34 &&
      Math.abs(tips[i].distanceTo(end) - .065) < .006
    ) {
      segment(branches, start, end, .17);
      arms.push(end);
    }
  }
  // Continue the authored Y into secondary forks. Bend outwards under
  // the crown first, then turn up inside the source tip's 2.79 m radius.
  for (const end of arms) {
    const axis = end.clone().sub(start);
    axis.y = 0;
    axis.normalize();
    const side = axis.clone().cross(up);
    const turn = Math.sin(start.x * 2.63 + end.z * .57);
    const base = start.clone().lerp(end, .24 + .072 * turn);
    const control = base.clone().addScaledVector(side, 1.39 + .24 * turn)
      .addScaledVector(axis, .43);
    control.y += .62;
    const tip = end.clone().addScaledVector(side, 1.18 + .17 * turn);
    tip.y += .17;
    const arc = (t: number) =>
      base.clone().lerp(control, t)
        .lerp(control.clone().lerp(tip, t), t);
    const joint = arc(.29), bud = arc(.61);
    segment(branches, base, joint, .102);
    segment(branches, joint, bud, .079, base);
    segment(branches, bud, tip, .052, base);
    const high = end.clone().addScaledVector(axis, -.81).addScaledVector(
      side,
      .15,
    );
    high.y += .16;
    segment(branches, joint, high, .051, base);
  }
}
