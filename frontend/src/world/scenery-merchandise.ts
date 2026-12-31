import {
  type BufferGeometry,
  Color,
  LinearSRGBColorSpace,
  type Matrix4,
  Vector3,
} from "three";
import { variantSeed } from "./prop-seed";

// Local frames of dining/shop.py and international/storefronts.py. Only the two
// shop chords of the curved wing have goods. The preceding bay is a laundry.
type Front = [x: number, z: number, yaw: number, shelves: number[]];
const store: Front[] = [[92.8361, 152.4829, -.040796, [-8.3, 8.3]]];
const arcade: Front[] = [
  [605.526, 308.1843, -.864167, [-1.36, 1.36]],
  [608.4659, 305.2271, -.7125, [-1.38, -.46, .46, 1.38]],
];
const linear = (hex: number) => new Color(hex).getHex(LinearSRGBColorSpace);
const cartons = [0x955842, 0x567981, 0xbca45e, 0x916e47].map(linear);
const packets = [0xd7a060, 0xb36252, 0x719781].map(linear);
const ivory = linear(0xe9e0d0);
const wrappers = [
  0xb84e38,
  0x558795,
  0xe2ad4f,
  0x658950,
  0xc97044,
  0x91739a,
  0x3d8883,
  0xd48881,
  0xc29863,
  0x486884,
  0x9b514a,
  0xe2cc99,
].map((hex) => new Color(hex));

interface Vertex {
  index: number;
  point: Vector3;
}

function findCorners(
  candidates: Map<number, Vertex[]>,
  tone: number,
  centre: Vector3,
  c: number,
  s: number,
  h: number,
  labelled: boolean,
) {
  const corners = Array<number>(labelled ? 12 : 8).fill(-1);
  // Quantisation error is under 3 mm. A label has its own four vertices,
  // 15 mm in front of the packet and clear of the glass.
  for (const key of labelled ? [tone, ivory] : [tone]) {
    const label = key === ivory;
    const mid = label ? h * .64 - .025 : h / 2;
    for (const { point, index } of candidates.get(key)!) {
      const b = point.y - centre.y - mid;
      if (Math.abs(Math.abs(b) - (label ? .0235 : h / 2)) > .003) continue;
      const dx = point.x - centre.x, dz = point.z - centre.z;
      const a = dx * c + dz * s, d = dz * c - dx * s;
      if (
        Math.abs(Math.abs(a) - (labelled ? .095 : .09)) > .003 ||
        Math.abs(label ? d - .045 : Math.abs(d) - (labelled ? .03 : .08)) > .003
      ) continue;
      const slot = (label ? 8 : d > 0 ? 4 : 0) + (b > 0 ? 2 : 0) +
        Number(a > 0);
      if (corners[slot] !== -1) return;
      corners[slot] = index;
    }
  }
  if (!corners.includes(-1)) return corners;
}

/** Change the original quantised meshes once before upload. Match complete
 * sets of corners even when Meshopt has reordered the vertices. */
export function varyMerchandise(
  zone: string,
  geometry: BufferGeometry,
  world: Matrix4,
  leaf: Uint8Array,
) {
  if (zone !== "services" && zone !== "intl") return;
  const labelled = zone === "intl";
  const { position, color } = geometry.attributes;
  const candidates = new Map<number, Vertex[]>();
  const tones = labelled ? packets : cartons;
  for (const tone of tones) candidates.set(tone, []);
  if (labelled) candidates.set(ivory, []);
  const point = new Vector3();
  for (let i = 0; i < color.count; i++) {
    const tone = Math.round(color.getX(i) * 255) << 16 |
      Math.round(color.getY(i) * 255) << 8 | Math.round(color.getZ(i) * 255);
    const vertices = candidates.get(tone);
    if (!vertices) continue;
    point.fromBufferAttribute(position, i).applyMatrix4(world);
    // Ivory is also used for thousands of cornices across the wing.
    if (
      tone === ivory && (point.y > 1.7 || Math.abs(point.x - 607) > 4 ||
        Math.abs(point.z - 307) > 4)
    ) continue;
    vertices.push({ point: point.clone(), index: i });
  }
  if (!tones.some((tone) => candidates.get(tone)!.length)) return;

  const inverse = world.clone().invert();
  const depth = labelled ? .12 : -1.95;
  const half = labelled ? .095 : .09;
  const rows = labelled ? 3 : 4, columns = labelled ? 3 : 7;
  for (const [x, z, yaw, shelves] of labelled ? arcade : store) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (const shelf of shelves) {
      for (let row = 0; row < rows; row++) {
        const bottom = labelled ? .595 + row * .37 : -.385 + row * .35;
        for (let j = 0; j < columns; j++) {
          const u = shelf + (labelled ? (j - 1) * .26 : (j - 3) * .25);
          const h = labelled ? [.29, .21, .26][(row + j) % 3] : .21;
          const tone = labelled ? packets[j] : cartons[(row + j) % 4];
          const centre = point.set(
            x + u * c - depth * s,
            bottom,
            z + u * s + depth * c,
          );
          const corners = findCorners(
            candidates,
            tone,
            centre,
            c,
            s,
            h,
            labelled,
          );
          if (!corners) continue;
          // Neighbouring facings can carry a pair of the same product.
          const random = variantSeed(
            Math.round(x),
            Math.round(shelf * 100),
            row,
            labelled ? j : Math.floor((row % 2 + j) / 2),
          );
          const width = .13 + random() * .055;
          const height = .15 + random() * (labelled ? .14 : .11);
          const ink = wrappers[Math.floor(random() * wrappers.length)];
          const shade = .65 + random() * .24;
          for (const [slot, i] of corners.entries()) {
            point.fromBufferAttribute(position, i).applyMatrix4(world);
            const shift = (slot & 1 ? 1 : -1) * (width / 2 - half);
            point.x += shift * c;
            point.z += shift * s;
            point.y += (height - h) * (slot >= 8 ? .64 : slot & 2 ? 1 : 0);
            point.applyMatrix4(inverse);
            position.setXYZ(i, point.x, point.y, point.z);
            if (slot >= 8) continue;
            const k = slot & 2 ? 1 : shade;
            color.setXYZ(i, ink.r * k, ink.g * k, ink.b * k);
            // The original green packets are classified as wind-blown leaves.
            leaf[i] = 0;
          }
        }
      }
    }
  }
}
