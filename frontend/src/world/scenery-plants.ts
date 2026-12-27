import { mapleFan, mapleJoint } from "./scenery-maple";
import { limbs } from "./scenery-trunk";
import {
  BufferAttribute,
  type BufferGeometry,
  Color,
  LinearSRGBColorSpace,
  Matrix4,
  type Mesh,
  Vector3,
} from "three";
import { type classify, pine } from "./scenery-finishes";
import type { WeatherUniforms } from "./scenery-light";

const white = new Color(0xffffff), blush = new Color(0xf59399);

// Keep the maple twigs and bare branches visible in winter. Move only
// entirely deciduous triangles to the end; indices stay in the same buffer.
export function groupFlowers(
  mesh: Mesh,
  leaf: Uint8Array,
  state: WeatherUniforms,
) {
  const index = mesh.geometry.index!;
  const vertices = index.array;
  let end = index.count;
  for (let j = index.count - 3; j >= 0; j -= 3) {
    const a = vertices[j], b = vertices[j + 1], c = vertices[j + 2];
    if (
      Math.min(leaf[a], leaf[b], leaf[c]) < 3 ||
      Math.max(leaf[a], leaf[b], leaf[c]) > 5
    ) continue;
    end -= 3;
    vertices.copyWithin(j, end, end + 3);
    vertices[end] = a;
    vertices[end + 1] = b;
    vertices[end + 2] = c;
  }
  const show = () =>
    mesh.geometry.setDrawRange(0, state.season.value.z ? end : index.count);
  mesh.onBeforeRender = show;
  mesh.onBeforeShadow = show;
}

export interface Plant {
  center: Vector3;
  matrix: Matrix4;
  color: Color;
  kind: number;
  shape: 0 | 1 | 2; // cluster, tree with branches, or conifer
}

export interface Crown extends Plant {
  size: 0 | 1 | 2; // satellite, small tuft, or full crown
  ridge: boolean;
  mapleTip?: boolean;
}

/** GLBs are merged by zone and vertex order is optimised by Meshopt. Recover
 * connected, graded crowns from Mesh.crown's base, two rings and offset tip.
 * Retain the original silhouette for the low tier and distant crowns. */
export function crownsOf(
  mesh: Mesh,
  { leaf, pale, buds }: ReturnType<typeof classify>,
  crowns: Crown[],
  trunks: Plant[],
  branches: Plant[],
  zone: string,
) {
  const geometry: BufferGeometry = mesh.geometry;
  const base = zone === "base";
  const { position, color } = geometry.attributes;
  const index = geometry.index!.array;
  const links = new Int32Array(position.count).fill(-1);
  function parent(v: number): number {
    while (links[v] !== -1) {
      const p = links[v];
      if (links[p] !== -1) links[v] = links[p];
      v = p;
    }
    return v;
  }
  for (let j = 0; j < index.length; j += 3) {
    const a = index[j], b = index[j + 1], c = index[j + 2];
    if (
      (base || leaf[a] !== 11) && !pale?.[a] &&
      color.getY(a) === color.getY(b) &&
      color.getY(a) === color.getY(c)
    ) {
      continue;
    }
    const u = parent(a), v = parent(b), w = parent(c);
    if (u !== v) links[v] = u;
    if (u !== w) links[w] = u;
  }
  // The lakeside blossom meshes share a distinctive pink calyx. Use its
  // authored position to keep hanging leaves attached to the fine twigs.
  for (const i of buds) {
    const center = new Vector3().fromBufferAttribute(position, i)
      .applyMatrix4(mesh.matrixWorld);
    const matrix = new Matrix4().makeRotationY(center.x * 17 + center.z)
      .scale(new Vector3(.193, .284, .177)).setPosition(center);
    crowns.push({
      center,
      matrix,
      color: blush,
      kind: 4,
      size: 0,
      shape: 0,
      ridge: false,
    });
  }
  const byCrown = new Map<number, number[]>();
  for (let i = 0; i < position.count; i++) {
    if (links[i] === -1) continue;
    const id = parent(i);
    let group = byCrown.get(id);
    if (!group) byCrown.set(id, group = [id]);
    group.push(i);
  }
  // Spend the extra three bytes per vertex only on meshes with a crown.
  // All other surfaces (including the winter overlays) keep the scalar tag.
  let packed: Uint8Array | undefined;
  const { elements: m } = mesh.matrixWorld;
  const sx = Math.hypot(m[0], m[1], m[2]) / .032,
    sy = Math.hypot(m[4], m[5], m[6]) / .032,
    sz = Math.hypot(m[8], m[9], m[10]) / .032;
  const byte = (v: number) => Math.max(1, Math.min(255, Math.round(v) + 128));
  for (const verts of byCrown.values()) {
    if (leaf[verts[0]] === 11) {
      if (verts.length === 12 || verts.length === 15 || verts.length === 21) {
        limbs(
          verts.map((i) =>
            new Vector3().fromBufferAttribute(position, i).applyMatrix4(
              mesh.matrixWorld,
            )
          ),
          branches,
        );
      }
      continue;
    }
    if (zone === "garden" && leaf[verts[0]] === 3 && verts.length < 15) {
      mapleFan(mesh, verts, crowns, pack);
      continue;
    }
    // The hillside uses a pair of five-sided cones for each conifer.
    const cone = base && verts.length === 6;
    if ((!cone && verts.length < 10) || verts.length > 22 || verts.length % 2) {
      continue;
    }
    let bottom = verts[0], top = bottom;
    for (const i of verts) {
      if (position.getY(i) < position.getY(bottom)) bottom = i;
      if (position.getY(i) > position.getY(top)) top = i;
    }
    const center = new Vector3().fromBufferAttribute(position, bottom);
    const middle = center.clone();
    middle.y = (middle.y + position.getY(top)) * .5;
    center.applyMatrix4(mesh.matrixWorld);
    const tip = new Vector3().fromBufferAttribute(position, top).applyMatrix4(
      mesh.matrixWorld,
    );
    // Cylinders of two rings, originally painted lime white. Test the
    // original dimensions too, so walls and lamps remain untouched.
    if (pale?.[bottom]) {
      const h = tip.y - center.y;
      const avenue = verts.length === 14 && Math.abs(h - 1.32) < .01;
      if (!avenue && verts.length !== 10) continue;
      const foot = new Vector3();
      const pt = new Vector3();
      for (const i of verts) foot.add(pt.fromBufferAttribute(position, i));
      foot.divideScalar(verts.length).applyMatrix4(mesh.matrixWorld);
      foot.y = center.y;
      const r = foot.distanceTo(center);
      if (r < .09 || r > .36 || (!avenue && Math.abs(r / h - .16) > .006)) {
        continue;
      }
      const matrix = new Matrix4().makeRotationY(foot.x + foot.z)
        .scale(new Vector3(r, h, r)).setPosition(foot);
      trunks.push({
        center: foot,
        matrix,
        color: white,
        kind: 0,
        shape: 0,
      });
      continue;
    }
    const radius = (center.x - tip.x) / .16, height = tip.y - center.y;
    center.y += height * .5;
    if (cone) {
      const tint = new Color().fromBufferAttribute(color, bottom);
      if (!pine.has(tint.getHex(LinearSRGBColorSpace))) continue;
      const r = Math.hypot(center.x - tip.x, center.z - tip.z);
      center.set(tip.x, tip.y - .69 * height, tip.z);
      const matrix = new Matrix4().makeRotationY(center.x + center.z)
        .scale(new Vector3(r * 1.06, height, r * 1.06)).setPosition(center);
      crowns.push({
        center,
        matrix,
        size: 2,
        color: tint,
        kind: 1,
        shape: 2,
        ridge: true,
      });
      continue;
    }
    if (
      Math.abs(center.z - tip.z) > .02 || radius < .19 || height < .24 ||
      center.y < .17 ||
      height / radius < .55 || height / radius > 5
    ) continue;
    const side = verts.find((i) => i !== top && position.getY(i) > middle.y);
    if (side === undefined) continue;
    const tint = new Color().fromBufferAttribute(color, side);
    const kind = leaf[side];
    if (kind !== 1 && kind !== 2 && kind !== 3 && kind !== 5) continue;
    // In Mesh.tree the trunk sits under a 7- or 4-sided central crown.
    // Secondary 5-sided clusters must not grow free-floating forks.
    const trunk = (verts.length === 16 || verts.length === 10) &&
      height > 2.5 && center.y < height * 1.16 && radius < height * .567;
    const small = radius < 1.05 || height < 1.18;
    // Upright secondary crowns have a narrow radius but extend well over
    // a metre. Keep those visible at the same distance as the main cluster.
    const tiny = (radius < .55 && height < .93) || height < .60;
    const scale = base ? 1.19 : small ? 1.088 : 1.13;
    const matrix = new Matrix4().makeRotationY(center.x * .32 + center.z * .89)
      .scale(new Vector3(scale * radius, scale * height, scale * radius))
      .setPosition(center);
    crowns.push({
      center,
      matrix,
      size: tiny ? 0 : small ? 1 : 2,
      color: tint,
      kind,
      shape: trunk ? 1 : 0,
      ridge: base && radius > 4,
    });
    pack(verts, middle, tiny ? 1 : small ? 2 : 3, kind);
  }
  if (zone === "garden") {
    for (const verts of byCrown.values()) {
      if (verts.length === 25 && leaf[verts[0]] === 11) {
        mapleJoint(mesh, verts, crowns);
      }
    }
  }
  function pack(verts: number[], middle: Vector3, size: number, kind: number) {
    if (!packed) packed = new Uint8Array(position.count * 4);
    for (const i of verts) {
      leaf[i] = kind;
      packed[i * 4] = size * 16;
      packed[i * 4 + 1] = byte((middle.x - position.getX(i)) * sx);
      packed[i * 4 + 2] = byte((middle.y - position.getY(i)) * sy);
      packed[i * 4 + 3] = byte((middle.z - position.getZ(i)) * sz);
    }
  }
  if (packed) {
    for (let i = 0; i < leaf.length; i++) packed[i * 4] += leaf[i];
    geometry.setAttribute("leaf", new BufferAttribute(packed, 4));
  }
}
