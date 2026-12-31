import {
  Color,
  LinearSRGBColorSpace,
  Matrix4,
  type Mesh,
  Vector3,
} from "three";
import { variantSeed } from "./prop-seed";
import type { Plant } from "./scenery-plants";
import { courtHedges } from "./scenery-hedges";

// Only the raised, curbed lawns have a trustworthy perimeter. The main
// slab is also tagged as grass, including under roads, tracks and water.
// Filter on the top elevations from lanes, courts, forecourt, nanming,
// library_entry and international/landscaping before recovering the rim.
const levels = new Map([
  ["base", [.23]],
  ["courts", [.42]],
  ["plaza", [.495, .24]],
  ["centenary", [.096]],
  ["intl", [.56, .57]],
]);

// Mesh.tree bakes an opaque dark patch 20 mm above the turf. Preserve
// that depth separation at flying distances. Near the ground, lower the
// patch below the folded litter rather than raising all its neighbours.
export const lawnShadow = 250, shadowDrop = .017;
const shadowTone = new Color(0x688751).getHex(LinearSRGBColorSpace);

export interface Lawn {
  rim: Vector3[];
  low: Vector3;
  high: Vector3;
}

export function lawnsOf(
  mesh: Mesh,
  zone: string,
  leaf: Uint8Array,
  out: Lawn[],
) {
  const heights = levels.get(zone);
  if (!heights) return;
  const { index, attributes: { position } } = mesh.geometry;
  const edges = new Map<number, [number, number]>();
  const point = (i: number) =>
    new Vector3().fromBufferAttribute(position, i)
      .applyMatrix4(mesh.matrixWorld);
  const edge = (a: number, b: number) => {
    if (!edges.delete(b * position.count + a)) {
      edges.set(a * position.count + b, [a, b]);
    }
  };
  const vertices = index!.array;
  const shadows = new Set<number>();
  const tone = new Color();
  for (let i = 0; i < vertices.length; i += 3) {
    const a = vertices[i], b = vertices[i + 1], c = vertices[i + 2];
    if (leaf[a] !== 10 || leaf[b] !== 10 || leaf[c] !== 10) continue;
    const p = point(a);
    if (!heights.some((y) => Math.abs(p.y - y) < .004)) {
      if (
        (zone === "base" || zone === "intl") &&
        heights.some((y) => Math.abs(p.y - y - .02) < .001) &&
        tone.fromBufferAttribute(mesh.geometry.attributes.color, a).getHex(
            LinearSRGBColorSpace,
          ) === shadowTone
      ) {
        shadows.add(a).add(b).add(c);
      }
      continue;
    }
    const u = point(b).sub(p), v = point(c).sub(p);
    if (Math.abs(u.y) + Math.abs(v.y) > .005 || u.cross(v).y < .5) continue;
    edge(a, b);
    edge(b, c);
    edge(c, a);
  }
  for (const i of shadows) leaf[i] = lawnShadow;
  // Cancel the internal diagonals. Otherwise a straight gap in the grass
  // would run through the centre of every rectangular or chamfered bed.
  const next = new Map(edges.values());
  for (const start of next.keys()) {
    const rim: Vector3[] = [];
    const low = new Vector3(Infinity, Infinity, Infinity);
    const high = new Vector3(-Infinity, -Infinity, -Infinity);
    let i = start;
    while (next.has(i)) {
      const p = point(i);
      rim.push(p);
      low.min(p);
      high.max(p);
      const j = next.get(i)!;
      next.delete(i);
      i = j;
    }
    if (i === start && rim.length === (zone === "base" ? 8 : 4)) {
      out.push({ rim, low, high });
    }
  }
}

// The measured beds are convex, winding clockwise in the XZ plane.
export function inset(rim: Vector3[], x: number, z: number) {
  let distance = Infinity, a = rim[rim.length - 1];
  for (const b of rim) {
    const dx = b.x - a.x, dz = b.z - a.z;
    distance = Math.min(
      distance,
      ((x - a.x) * dz - (z - a.z) * dx) / Math.hypot(dx, dz),
    );
    a = b;
  }
  return distance;
}

// Leave the clipped hedge, the existing border flowers and gatehouse
// clear. Both their local frames and the turf are tilted in plan.
function occupied(zone: string, p: Vector3) {
  if (zone === "courts") {
    for (const { matrix, center } of courtHedges) {
      const dx = p.x - center.x, dz = p.z - center.z, m = matrix.elements;
      const u = dx * m[0] + dz * m[2], v = dx * m[8] + dz * m[10];
      if (u > -1.26 && u < 2.39 && Math.abs(v) < 3.66) return true;
    }
  } else if (zone === "plaza") {
    const x = p.x - 291, z = p.z - 458;
    const u = Math.abs(x * Math.cos(.035) + z * Math.sin(.035));
    const v = z * Math.cos(.035) - x * Math.sin(.035);
    return p.y > .4 ? u < 24.86 : Math.abs(v - 94.31) < 4.4;
  } else if (zone === "base") {
    const a = Math.atan2(5, 104), dx = p.x - 397.5, dz = p.z - 500;
    const u = dx * Math.cos(a) + dz * Math.sin(a),
      v = dz * Math.cos(a) - dx * Math.sin(a);
    return (u > 0 && u < 7.83 && v < 23) ||
      (u < 0 && u > -6.31 && Math.abs(v) < 10.5);
  }
  return false;
}

export function meadow(lawn: Lawn, zone: string, roots: Plant[]) {
  const { low, high, rim } = lawn;
  const trees = roots.filter(({ center: p }) =>
    Math.abs(p.y - low.y) < .012 && inset(rim, p.x, p.z) > 0
  );
  if (!trees.length) return [];
  const samples: Plant[] = [];
  const step = .385;
  for (let i = Math.floor(low.x / step); i * step < high.x; i++) {
    for (let j = Math.floor(low.z / step); j * step < high.z; j++) {
      const random = variantSeed(i, j, 719);
      const x = (i + .07 + .86 * random()) * step,
        z = (j + .07 + .86 * random()) * step;
      const edge = inset(rim, x, z);
      if (edge < .35) continue;
      const center = new Vector3(x, low.y, z);
      if (occupied(zone, center)) continue;
      let trunk = Infinity;
      for (const tree of trees) {
        trunk = Math.min(trunk, tree.center.distanceToSquared(center));
      }
      if (trunk < .47 ** 2) continue;
      const shade = trunk < 2.21 ** 2;
      const patch = .5 + .29 * Math.sin(.91 * x + .74 * z) +
        .21 * Math.cos(2.31 * x - 1.31 * z);
      if (random() > (shade || edge < 1.23 ? .63 : .14) + .44 * patch) continue;
      const scale = .68 + .4 * random();
      const matrix = new Matrix4().makeRotationY(random() * Math.PI * 2)
        .scale(new Vector3(scale, scale * (.78 + .47 * patch), scale))
        .setPosition(center);
      const flower = random() < patch * (shade ? .39 : .81);
      const light = (shade ? .76 : .97) * (.87 + .35 * random());
      // Two independent bits control the bloom and the leaf litter.
      samples.push({
        center,
        matrix,
        kind: 1,
        habit: 6,
        shape: shade ? (flower ? 3 : 2) : (flower ? 1 : 0),
        color: new Color(light, light, light),
      });
    }
  }
  return samples;
}
