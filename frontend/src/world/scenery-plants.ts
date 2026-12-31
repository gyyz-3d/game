import { recordOpening } from "./scenery-window-rooms";
import { flowerHead, flowerProfile, flowerUnit } from "./scenery-flowers";
import { mapleFan, mapleJoint } from "./scenery-maple";
import { forestTrunk, limbs, streetTree } from "./scenery-trunk";
import {
  BufferAttribute,
  type BufferGeometry,
  Color,
  LinearSRGBColorSpace,
  Matrix4,
  type Mesh,
  Vector3,
} from "three";
import { type classify, lightPane, pine } from "./scenery-finishes";
import type { WeatherUniforms } from "./scenery-light";

const white = new Color(0xffffff), blush = new Color(0xf59399);

// The dark pines and red-leaved shrubs fall outside classify's green
// threshold. Match only the upper ring of a confirmed crown in its zone.
function tones(...colors: number[]) {
  return new Set(colors.map((c) => new Color(c).getHex(LinearSRGBColorSpace)));
}
const cloudPine = tones(0x285336);
const streetWood = tones(0xeee7d5, 0x654934);
const foliage = new Map([
  ["boya", tones(0x1e493d)],
  ["yiqi", tones(0x20483d)],
  ["courts", tones(0xa35764, 0x804255, 0x92475b, 0x753d4e, 0x984c5a)],
  ["zhuguang", tones(0x832f44, 0xe45773)],
  ["hill", tones(0xbd8e48)],
  ["base", tones(0x928638)],
]);

// Each pine tier has a separate, flat-coloured underside. Both meet at
// the rim, but Meshopt cannot share the vertices across the colour seam.
const pineSkirts = new Map([
  [new Color(0x1f5051).getHex(LinearSRGBColorSpace), 1.36 / .62],
  [new Color(0x286058).getHex(LinearSRGBColorSpace), 1.29 / .62],
]);

// Keep the maple twigs and bare branches visible in winter. Move only
// entirely deciduous triangles to the end; indices stay in the same buffer.
export function groupFlowers(
  mesh: Mesh,
  leaf: Uint8Array,
  state: WeatherUniforms,
  onlyBeds = false,
) {
  const index = mesh.geometry.index!;
  const vertices = index.array;
  let end = index.count;
  for (let j = index.count - 3; j >= 0; j -= 3) {
    const a = vertices[j], b = vertices[j + 1], c = vertices[j + 2];
    if (
      Math.min(leaf[a], leaf[b], leaf[c]) < (onlyBeds ? 5 : 3) ||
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
  // Split limbs share the attachment's visibility range.
  lodCenter?: Vector3;
  matrix: Matrix4;
  color: Color;
  kind: number;
  shape: 0 | 1 | 2 | 3; // cluster, leader, conical pine, spreading pine
  habit?: 0 | 1 | 2 | 3 | 4 | 5 | 6; // rounded, cushion, column, umbrella, burgundy, bedding flower, ground cover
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
  pending = new Map<string, Crown | Vector3>(),
  flowers: Plant[] = [],
) {
  const geometry: BufferGeometry = mesh.geometry;
  const base = zone === "base";
  const bed = zone === "plaza" || zone === "services";
  const { position, color } = geometry.attributes;
  const index = geometry.index!.array;
  const links = new Int32Array(position.count).fill(-1);
  const shade = new Color();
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
    // Some crimson flower heads quantise all three green channels to
    // the same byte. Their red gradient still connects both rings.
    if (
      (leaf[a] !== 11 && (base || leaf[a] !== 6)) && !pale?.[a] &&
      color.getY(a) === color.getY(b) &&
      color.getY(a) === color.getY(c) &&
      (!bed ||
        color.getX(a) === color.getX(b) && color.getX(a) === color.getX(c))
    ) {
      if (!base && zone !== "history") continue;
      const rgb = shade.fromBufferAttribute(color, a).getHex(
        LinearSRGBColorSpace,
      );
      if (base ? leaf[a] || !pineSkirts.has(rgb) : !streetWood.has(rgb)) {
        continue;
      }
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
  const components = new Map<number, number[]>();
  for (let i = 0; i < position.count; i++) {
    if (links[i] === -1) continue;
    const id = parent(i);
    let group = components.get(id);
    if (!group) components.set(id, group = [id]);
    group.push(i);
  }
  // Crown offsets and recessed windows occupy disjoint vertices. Both use
  // the same optional four-byte stream. Other meshes keep the scalar tag.
  let packed: Uint8Array | undefined;
  const windowCorner = new Vector3();
  const { elements: m } = mesh.matrixWorld;
  const sx = Math.hypot(m[0], m[1], m[2]) / .032,
    sy = Math.hypot(m[4], m[5], m[6]) / .032,
    sz = Math.hypot(m[8], m[9], m[10]) / .032;
  const byte = (v: number) => Math.max(1, Math.min(255, Math.round(v) + 128));
  // The international wing splits one tree between two primitives.
  // Pair in either order on the shared grid, checking predicted height
  // as well as X/Z so a shrub below the tree never inherits its fork.
  function pair(part: Crown | Vector3) {
    const point = part instanceof Vector3 ? part : part.center;
    const key = point.x + "/" + point.z;
    const other = pending.get(key);
    if (!other) {
      pending.set(key, part);
      return;
    }
    const stem = part instanceof Vector3 ? part : other;
    const crown = part instanceof Vector3 ? other : part;
    if (
      stem instanceof Vector3 && !(crown instanceof Vector3) &&
      Math.abs(stem.y - crown.center.y) < .02
    ) {
      crown.shape = 1;
      pending.delete(key);
    }
  }
  for (const verts of components.values()) {
    if (leaf[verts[0]] === 6) {
      const pane = lightPane(verts, leaf, position, mesh.matrixWorld);
      if (pane) {
        recordOpening(geometry, zone, pane);
        packed ??= new Uint8Array(position.count * 4);
        for (const i of verts) {
          const point = windowCorner.fromBufferAttribute(position, i)
            .applyMatrix4(mesh.matrixWorld);
          // Y stays zero so no tree animation ever runs on a pane.
          const right = pane.alongX ? point.x > pane.x : point.z > pane.z;
          packed[4 * i + 2] = pane.width | (pane.alongX ? 0 : 128) |
            (right ? 64 : 0);
          packed[4 * i + 3] = pane.height | (point.y > pane.y ? 128 : 0);
        }
      }
      continue;
    }
    if (
      zone === "history" && (verts.length === 9 || verts.length === 10) &&
      streetWood.has(
        shade.fromBufferAttribute(color, verts[0]).getHex(LinearSRGBColorSpace),
      )
    ) {
      streetTree(
        verts.map((i) =>
          new Vector3().fromBufferAttribute(position, i)
            .applyMatrix4(mesh.matrixWorld)
        ),
        trunks,
        branches,
      );
      continue;
    }
    if (leaf[verts[0]] === 11) {
      if (verts.length === 5) {
        const stem = forestTrunk(
          verts.map((i) =>
            new Vector3().fromBufferAttribute(position, i).applyMatrix4(
              mesh.matrixWorld,
            )
          ),
          branches,
        );
        if (stem) pair(stem);
      } else if (
        verts.length === 12 || verts.length === 15 || verts.length === 21
      ) {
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
    if ((!cone && verts.length < 8) || verts.length > 22 || verts.length % 2) {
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
      // Mesh.tree's five-sided cylinder continues past the limewash up
      // to 38% of the tree height. Overlap the taper with the first fork.
      if (!avenue) {
        const joint = foot.clone();
        joint.y += h;
        branches.push({
          center: joint,
          matrix: new Matrix4().makeScale(r * 1.21, h * 2.12, r * 1.21)
            .setPosition(joint),
          color: white,
          kind: 0,
          shape: 0,
        });
      }
      continue;
    }
    const radius = (center.x - tip.x) / .16, height = tip.y - center.y;
    center.y += height * .5;
    if (cone) {
      const tint = new Color().fromBufferAttribute(color, bottom);
      const tone = tint.getHex(LinearSRGBColorSpace);
      const ratio = pineSkirts.get(tone);
      if (ratio) {
        middle.y = position.getY(top) + .31 * ratio *
            (position.getY(top) - position.getY(bottom));
        pack(verts, middle, 3, 1, true);
        continue;
      }
      if (!pine.has(tone)) continue;
      const r = Math.hypot(center.x - tip.x, center.z - tip.z);
      center.set(tip.x, tip.y - .69 * height, tip.z);
      middle.fromBufferAttribute(position, top);
      middle.y -= .69 * (middle.y - position.getY(bottom));
      pack(verts, middle, 3, 1, true);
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
      Math.abs(center.z - tip.z) > .02 || radius < (bed ? .07 : .11) ||
      height < (bed ? .13 : .17) ||
      height / radius < .55 || height / radius > (zone === "boya" ? 9 : 5)
    ) continue;
    // Check both staggered rings, including the three-sided forks of the
    // history walk. A world-space floor would drop shrubs on lower terraces.
    const low = position.getY(bottom);
    const span = position.getY(top) - low;
    if (
      !verts.every((i) => {
        if (i === top || i === bottom) return true;
        const level = (position.getY(i) - low) / span;
        return Math.abs(level - (level > .5 ? .645 : .22)) < .012;
      })
    ) continue;
    const side = verts.find((i) => i !== top && position.getY(i) > middle.y);
    if (side === undefined) continue;
    const tint = new Color().fromBufferAttribute(color, side);
    if (bed && verts.length === 10) {
      const flower = flowerHead(zone, center, radius, height, tint);
      if (flower) {
        flowers.push(flower);
        pack(verts, middle, flowerProfile, 5);
        continue;
      }
    }
    if (radius < .11 || height < .17) continue;
    const kind = leaf[side] ||
      (foliage.get(zone)?.has(tint.getHex(LinearSRGBColorSpace)) ? 1 : 0);
    if (kind !== 1 && kind !== 2 && kind !== 3 && kind !== 5) continue;
    // In Mesh.tree the trunk sits under a 7- or 4-sided central crown.
    // Secondary 5-sided clusters must not grow free-floating forks.
    const trunk = verts.length === 16 && height > 2.5 &&
      center.y > height * .84 &&
      center.y < height * 1.16 && radius < height * .567;
    const small = radius < 1.05 || height < 1.18;
    // Upright secondary crowns have a narrow radius but extend well over
    // a metre. Keep those visible at the same distance as the main cluster.
    const tiny = (radius < .55 && height < .93) || height < .60;
    const scale = base ? 1.19 : small ? 1.088 : 1.13;
    const matrix = new Matrix4().makeRotationY(center.x * .32 + center.z * .89)
      .scale(new Vector3(scale * radius, scale * height, scale * radius))
      .setPosition(center);
    // Use the authored pigment and aspect ratio. A broadleaf crown and
    // its satellites keep their colour family regardless of load order.
    const pineFan = zone === "yiqi" && center.y > 2 ||
      zone === "boya" && tint.g < .12 ||
      zone === "bi-garden" && cloudPine.has(tint.getHex(LinearSRGBColorSpace));
    const habit = kind !== 1 || pineFan
      ? 0
      : tint.r > tint.g * 1.7
      ? 4
      : small && height < 1.25
      ? 1
      : height > 2.45 * radius
      ? 2
      : tint.b > tint.r * .92 || height < radius * 1.57
      ? 3
      : 0;
    const crown: Crown = {
      center,
      matrix,
      size: tiny ? 0 : small ? 1 : 2,
      color: tint,
      kind,
      shape: pineFan ? 3 : trunk ? 1 : 0,
      habit,
      ridge: base && radius > 4,
    };
    crowns.push(crown);
    if (verts.length === 10 && height > 1.4) pair(crown);
    pack(
      verts,
      middle,
      tiny ? 1 : small ? 2 : 3,
      kind,
      Math.max(radius * 1.15, height * .5) > 4,
    );
  }
  if (zone === "garden") {
    for (const verts of components.values()) {
      if (verts.length === 25 && leaf[verts[0]] === 11) {
        mapleJoint(mesh, verts, crowns);
      }
    }
  }
  function pack(
    verts: number[],
    middle: Vector3,
    size: number,
    kind: number,
    wide = false,
  ) {
    if (!packed) packed = new Uint8Array(position.count * 4);
    // A 32 mm signed offset clips at 4.064 m on the largest trees, leaving
    // spikes through their sprays. Flag those crowns for a wider unit.
    const unit = size === flowerProfile ? .032 / flowerUnit : wide ? .25 : 1;
    for (const i of verts) {
      leaf[i] = kind;
      packed[i * 4] = size * 16 + (wide ? 128 : 0);
      packed[i * 4 + 1] = byte((middle.x - position.getX(i)) * sx * unit);
      packed[i * 4 + 2] = byte((middle.y - position.getY(i)) * sy * unit);
      packed[i * 4 + 3] = byte((middle.z - position.getZ(i)) * sz * unit);
    }
  }
  if (packed) {
    for (let i = 0; i < leaf.length; i++) packed[i * 4] += leaf[i];
    geometry.setAttribute("leaf", new BufferAttribute(packed, 4));
  }
}
