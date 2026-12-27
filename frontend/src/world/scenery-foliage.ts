import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Float32BufferAttribute,
  FrontSide,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearSRGBColorSpace,
  Matrix4,
  Mesh,
  type MeshLambertMaterial,
  type Object3D,
  Vector3,
} from "three";
import { trunkGeometry } from "./scenery-trunk";
import { paintCampus, type WeatherUniforms } from "./scenery-light";

// Reconstruct Mesh.crown's four colour stops in sRGB before quantisation.
// The ochre walls and red signs must stay put when a maple changes colour.
function tint(hex: number, target: number, amount: number) {
  const channel = (n: number) =>
    Math.round((hex >> n & 255) * (1 - amount) + (target >> n & 255) * amount);
  return channel(16) << 16 | channel(8) << 8 | channel(0);
}

function linear(hex: number) {
  return new Color(hex).getHex(LinearSRGBColorSpace);
}

function crownTones(hex: number) {
  return [
    hex,
    tint(hex, 0x12364a, .40),
    tint(hex, 0x132d40, .68),
    tint(hex, 0xfff398, .28),
  ];
}

function leafPalette() {
  const tags = new Map<number, number>();
  function add(hex: number, kind: number, target = hex, amount = 0) {
    tags.set(linear(tint(hex, target, amount)), kind);
  }
  function crowns(hex: number, kind: number) {
    for (const tone of crownTones(hex)) add(tone, kind);
  }
  // 1 = evergreens, 2 = deciduous, 3 = maple, 4 = blossom.
  for (
    const hex of [
      0xf6b139,
      0xea7636,
      0xc74931,
      0xefa734,
      0xef8933,
      0xe78a36,
      0xf2b336,
      0xd75732,
      0xb68a31,
      0xdaa538,
      0xebbf42,
      0xf6cd54,
      0xdda632,
      0xf1c33e,
      0xe9b63e,
      0xd49c2f,
      0xf8bf1a,
      0xffdf3e,
      0xffd62f,
      0xefc33c,
      0xffde4a,
    ]
  ) crowns(hex, 2);
  for (const hex of [0xffe470, 0xfdc539, 0xe8a916, 0xffe996]) add(hex, 2);
  for (
    const hex of [0xb12336, 0xda2738, 0xcd1f3d, 0xad1b2e, 0xd83d30, 0xeb4731]
  ) {
    crowns(hex, 3);
    add(hex, 3, 0xff9961, .46);
    add(hex, 3, 0x61183a, .51);
  }
  for (
    const hex of [
      0xffc858,
      0x8e1232,
      0xff8a82,
      0xee212e,
      0xc70921,
      0xe82049,
      0xf24346,
      0xcf1744,
      0xfc6287,
      0xca3554,
      0xfe82a7,
      0xffbdd6,
      0xfff3ee,
      0xffa5c1,
      0xffdae0,
      0xffe5e3,
      0xfff3ef,
    ]
  ) add(hex, 4);
  // The western track's flowering trees are explicitly marked in trees.py.
  for (const base of [0xf3b2c6, 0xf6ced2, 0xf7dddc]) {
    for (let arm = 0; arm < 6; arm++) {
      crowns(tint(base, 0xfffae4, arm * .037), 5);
    }
  }
  return tags;
}
const palette = leafPalette();

const cherries = new Map(palette);
for (
  const hex of [
    0xdc8593,
    0xffd667,
    0xfff2ec,
    0xffebe7,
    0xfee0df,
    0xffe9e1,
    0xfff5ed,
    0xedbfc0,
    0xfffaf0,
    0xe9a9ab,
    0xfff4f1,
    0xffdfda,
    0xfff9ec,
    0xffbec9,
    0xffaeb5,
    0xffded7,
  ]
) {
  cherries.set(linear(hex), 4);
}

const lakeside = new Map(palette);
for (
  const base of [0xdc8e94, 0xe79d99, 0xf5b7b4, 0xffd5c5, 0xfff0da, 0xffbfbd]
) {
  for (const tone of crownTones(base)) lakeside.set(linear(tone), 5);
}
// The two low hedges carry the heads of the close-up flowers.
for (const base of [0xf7d7bc, 0xf39552]) {
  for (const tone of crownTones(base)) lakeside.set(linear(tone), 4);
}
for (
  const tone of [
    0xd07936,
    0xe99449,
    0xffc780,
    0xdb9781,
    0xfab69c,
    0xffe7ce,
    0xf8cb5e,
  ]
) {
  lakeside.set(linear(tone), 4);
}

const hall = new Map(palette);
for (
  const tone of [
    0x3b4b51,
    0x23545f,
    0x187580,
    0x258a91,
    0x4f9ba2,
    0xaec8c7,
    0x1b4750,
    0x195360,
    0x206670,
    0x237884,
    0x203a43,
    0x234953,
    0x30656b,
    0x152d34,
    0x1a3f47,
    0x1e4f57,
    0x284957,
    0x2d666e,
    0x13252e,
    0x294651,
    0x1b3940,
    0x2b4c55,
  ]
) {
  hall.set(linear(tone), 6);
  hall.set(linear(tint(tone, 0x96c6d2, .16)), 6);
}
const gym = new Map(palette);
for (
  const tone of [
    0x5d6065,
    0x544f50,
    0x4b4648,
    0x344e5c,
    0x416275,
    0x3e5e70,
    0x3e5871,
    0x3d6288,
    0x2c4d78,
    0x456b90,
    0x405979,
    0x446382,
    0x546574,
    0x193444,
    0x537f8a,
    0x162d40,
    0x1c3848,
    0x315566,
    0x365969,
    0x305366,
    0x274859,
    0x2a5060,
    0x365669,
    0x1b3441,
  ]
) gym.set(linear(tone), 6);

const zones = new Map([
  ["zhuguang", cherries],
  ["north", lakeside],
  ["details-north", lakeside],
  ["centenary", hall],
  ["sport", gym],
]);

// Source colours from facade.py, architecture.offices, residences and
// academy_hall.siding. Keep the material tag in the existing one-byte channel.
// In particular, a blue roof or a red motto is not light-emitting glass.
const finishes = new Map<number, number>();
for (
  const [kind, tones] of [
    [6, [
      0x34556a,
      0x39566a,
      0x16344d,
      0x203d50,
      0x6095a8,
      0x225269,
      0x305b6c,
      0x84c1d4,
      0xa2d7dd,
      0x568595,
      0x497787,
      0x436c7a,
      0x316a72,
      0x204251,
      0x152e39,
      0x32758a,
      0x3c8889,
      0x507786,
      0x445b6d,
      0x295363,
      0x5a9fac,
      0x344955,
      0x547078,
      0x466175,
      0x256074,
      0x31919c,
      0x305e71,
      0x278b91,
      0x4a9099,
      0x478da3,
    ]],
    [7, [
      0xbd4b32,
      0xaf5d47,
      0xaf5a40,
      0xbb6750,
      0x964e41,
      0xcc785b,
      0xbd7053,
      0xae614d,
      0xce7351,
      0xb55d44,
      0xb96950,
      0xb95f47,
      0xe49378,
      0xbc6d56,
      0xc37358,
      0xd88661,
      0xb76b53,
      0xd88966,
      0xd98c68,
      0xe49d77,
      0xdf9970,
      0xbf7960,
    ]],
    [8, [
      0xda915c,
      0xda8b56,
      0xd48b55,
      0xcc804d,
      0xcf7e4f,
      0xda8d52,
      0xf2b06e,
      0x9c4b37,
    ]],
    [11, [0x6e5340, 0x604135, 0x775942]],
    [9, [0x64666a, 0x65696b, 0x686865]],
    [10, [
      0xa4c574,
      0x95b772,
      0x688751,
      0x688147,
      0x98aa62,
      0x71934e,
      0x91a869,
      0x819857,
    ]],
  ] as const
) {
  for (const tone of tones) {
    finishes.set(linear(tone), kind);
    if (kind === 7) {
      finishes.set(linear(tint(tone, 0x25304b, .29)), kind);
    }
  }
}

const pine = new Set([linear(0x246659), linear(0x348366)]);
const wash = new Set([linear(0xefe9d7), linear(0xefece1)]);
const lakesideWash = linear(0xf2e8d9);
const white = new Color(0xffffff);
const calyx = linear(0xca3554), blush = new Color(0xf59399);
const inscription = linear(0xffc07c);
const cinnabar = new Color(0xe66648);

function classify(geometry: BufferGeometry, zone: string) {
  const colors = zones.get(zone) ?? palette;
  const color = geometry.attributes.color;
  const leaf = new Uint8Array(color.count);
  let pale: Uint8Array | undefined;
  const buds: number[] = [];
  const near = zone !== "base" && !zone.startsWith("details-");
  for (let i = 0; i < color.count; i++) {
    const r = Math.round(color.getX(i) * 255);
    const g = Math.round(color.getY(i) * 255);
    const b = Math.round(color.getZ(i) * 255);
    const rgb = r << 16 | g << 8 | b;
    if (near && (wash.has(rgb) || zone === "north" && rgb === lakesideWash)) {
      pale ??= new Uint8Array(color.count);
      pale[i] = 1;
    }
    if (zone === "north" && rgb === calyx) buds.push(i);
    if (zone === "bi-garden" && rgb === inscription) {
      // Preserve the hand-drawn strokes, giving them the photographed red lacquer.
      color.setXYZ(i, cinnabar.r, cinnabar.g, cinnabar.b);
    }
    leaf[i] = finishes.get(rgb) ?? colors.get(rgb) ??
      (g > Math.max(r, b) + 5 ? 1 : 0);
  }
  geometry.setAttribute("leaf", new BufferAttribute(leaf, 1));
  return { leaf, pale, buds };
}

// Keep the maple twigs and bare branches visible in winter. Move only
// entirely deciduous triangles to the end; indices stay in the same buffer.
function groupFlowers(mesh: Mesh, leaf: Uint8Array, state: WeatherUniforms) {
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

interface Plant {
  center: Vector3;
  matrix: Matrix4;
  color: Color;
  kind: number;
  shape: 0 | 1 | 2; // cluster, tree with branches, or conifer
}

interface Crown extends Plant {
  size: 0 | 1 | 2; // satellite, small tuft, or full crown
  ridge: boolean;
}

/** GLBs are merged by zone and vertex order is optimised by Meshopt. Recover
 * connected, graded crowns from Mesh.crown's base, two rings and offset tip.
 * Retain the original silhouette for the low tier and distant crowns. */
function crownsOf(
  mesh: Mesh,
  { leaf, pale, buds }: ReturnType<typeof classify>,
  crowns: Crown[],
  trunks: Plant[],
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
      !pale?.[a] && color.getY(a) === color.getY(b) &&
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
    // The hillside uses a pair of five-sided cones for each conifer.
    // A graded ring and its tip are the only six-vertex groups we need.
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
    const tiny = radius < .55 || height < .60;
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
    if (!packed) packed = new Uint8Array(position.count * 4);
    for (const i of verts) {
      leaf[i] = kind;
      packed[i * 4 + 1] = byte((middle.x - position.getX(i)) * sx);
      packed[i * 4 + 2] = byte((middle.y - position.getY(i)) * sy);
      packed[i * 4 + 3] = byte((middle.z - position.getZ(i)) * sz);
    }
  }
  if (packed) {
    for (let i = 0; i < leaf.length; i++) packed[i * 4] = leaf[i];
    geometry.setAttribute("leaf", new BufferAttribute(packed, 4));
  }
}

// Overlapping lobes at different tilts make a ragged silhouette from above
// and below. The lowest model tier keeps just the original canopy.
const stems = 3, inner = 6, outer = 7, edges = 4;
const coreIndices = 3 * inner * edges;
const haloIndices = coreIndices + 3 * (outer * edges + stems * 6);
const mediumTips = 8, highTips = 28;
function branchGeometry() {
  const pos: number[] = [],
    norm: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    coverage: number[] = [],
    indices: number[] = [];
  function point(p: Vector3, shade: number, cover: number, u = 0, v = 0) {
    uv.push(u, v);
    pos.push(p.x, cover < 0 ? p.y * .5 : p.y * .47 + .007, p.z);
    norm.push(p.x, p.y * 1.5, p.z);
    colors.push(shade, shade, shade);
    coverage.push(cover);
  }
  const tau = 2 * Math.PI;
  const up = new Vector3(0, 1, 0);
  for (const count of [inner, outer]) {
    for (let i = 0; i < count; i++) {
      const a = i * 2.4 + count;
      const y = 1 - (2 * i + 1) / count, r = Math.sqrt(1 - y * y);
      const n = new Vector3(r * Math.cos(a), y, r * Math.sin(a));
      const u = new Vector3().crossVectors(up, n).normalize();
      const v = new Vector3().crossVectors(n, u);
      const head = coverage.length;
      const shade = .92 + y * .34 + .21 * Math.sin(a * 7);
      point(
        n.clone().multiplyScalar(.938 + .127 * Math.sin(a * 11)),
        shade * 1.12,
        1,
      );
      for (let k = 0; k < edges; k++) {
        const angle = k * tau / edges + a;
        const width = (count === inner ? .972 : .765) +
          .148 * Math.cos(angle * 17);
        const p = n.clone().multiplyScalar(.62 + .22 * Math.sin(angle * 5))
          .addScaledVector(u, width * Math.cos(angle))
          .addScaledVector(v, width * Math.sin(angle));
        point(
          p,
          shade * (.94 + .19 * Math.cos(angle * 4)),
          0,
          Math.cos(angle),
          Math.sin(angle),
        );
        indices.push(head, head + k + 1, head + (k + 1) % edges + 1);
      }
    }
  }
  for (let i = 0; i < stems; i++) {
    const a = i * 2.4;
    const x = Math.cos(a), z = Math.sin(a);
    const first = coverage.length;
    for (let k = 0; k < 3; k++) {
      const side = k * tau / 3;
      const dx = Math.cos(side), dz = Math.sin(side);
      point(new Vector3(dx * .061, -1.08, dz * .061), 1, -1);
      point(
        new Vector3(x * .72 + dx * .021, -.31 + i * .049, z * .72 + dz * .021),
        1,
        -1,
      );
      const v = first + k * 2, w = first + (k + 1) % 3 * 2;
      indices.push(v, v + 1, w, w, w + 1, v + 1);
    }
  }
  // Folded terminal leaves break the last few centimetres of each edge.
  // Only the separate high-detail pack enables the denser terminal sprays.
  const tips = highTips;
  for (let i = 0; i < tips; i++) {
    const a = i * 2.4,
      y = .82 - ((i + .5) * .381966 % 1) * 1.7,
      r = Math.sqrt(1 - y * y);
    const p = new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    const u = new Vector3().crossVectors(up, p).normalize();
    const h = coverage.length;
    const scale = .071 + .027 * Math.sin(i * 9);
    const shade = .92 + .24 * y + .23 * Math.sin(i * 5);
    if (i % 2 === 0) {
      const v = new Vector3().crossVectors(p, u);
      const swing = .38 * Math.sin(i * 2.7);
      const a0 = p.clone().multiplyScalar(.56);
      const a1 = p.clone().multiplyScalar(.92).addScaledVector(u, .43)
        .addScaledVector(v, swing);
      const a2 = p.clone().multiplyScalar(1.37 + .08 * Math.sin(i))
        .addScaledVector(up, -.30);
      const a3 = p.clone().multiplyScalar(.91).addScaledVector(u, -.37)
        .addScaledVector(v, -swing);
      point(a0, shade * .57, .76, -.76, 0);
      point(a1, shade * 1.27, .52, 0, .77);
      point(a2, shade * 1.62, .04, .73, 0);
      point(a3, shade * .97, .52, 0, -.73);
      indices.push(h, h + 1, h + 2, h + 2, h + 3, h);
      continue;
    }
    point(p.clone().multiplyScalar(.808), shade * .69, 2);
    point(
      p.clone().multiplyScalar(.962).addScaledVector(u, scale),
      shade * 1.17,
      2,
    );
    point(
      p.clone().multiplyScalar(1.143).addScaledVector(
        up,
        -.077 * Math.sin(a * 3),
      ),
      shade * 1.36,
      2,
    );
    point(
      p.clone().multiplyScalar(.954).addScaledVector(u, -scale * .68)
        .addScaledVector(up, -.09),
      shade,
      2,
    );
    indices.push(h, h + 1, h + 2, h + 2, h + 3, h);
  }
  const geometry = new BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setAttribute("normal", new Float32BufferAttribute(norm, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setAttribute("coverage", new Float32BufferAttribute(coverage, 1));
  return geometry;
}

export function prepareCampus(
  root: Object3D,
  paint: MeshLambertMaterial,
  zone: string,
  state: WeatherUniforms,
) {
  const crowns: Crown[] = [], trunks: Plant[] = [];
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    object.material = paint;
    object.castShadow = object.receiveShadow = true;
    if (object.name === "base") object.renderOrder = 1;
    const geometry: BufferGeometry = object.geometry;
    const tags = classify(geometry, zone);
    const { leaf } = tags;
    if (zone === "details-north") groupFlowers(object, leaf, state);
    if (
      (zone === "base" && object.name !== "base") || !geometry.index ||
      zone.startsWith("details-")
    ) return;
    crownsOf(object, tags, crowns, trunks, zone);
    if (
      zone === "garden" || zone === "bi-garden" || zone === "zhuguang" ||
      zone === "sport" || zone === "north"
    ) groupFlowers(object, leaf, state);
  });
  if (!crowns.length) return;
  // Two canopy batches share the branch template. Only matrix/colour/trait streams
  // change, and only when the observer moves or changes winter/detail mode.
  const material = paintCampus(state, true);
  // Outward winding on the curved fans avoids shading hidden back layers.
  material.side = FrontSide;
  const template = branchGeometry();

  const base = zone === "base";
  function batch(source = template, size = crowns.length) {
    const geometry = new BufferGeometry().setIndex(source.index);
    for (const [key, attr] of Object.entries(source.attributes)) {
      geometry.setAttribute(key, attr);
    }
    const traits = new InstancedBufferAttribute(new Uint8Array(size * 2), 2)
      .setUsage(DynamicDrawUsage);
    geometry.setAttribute("trait", traits);
    const mesh = new InstancedMesh(geometry, material, size);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    const colors = new InstancedBufferAttribute(new Float32Array(size * 3), 3)
      .setUsage(DynamicDrawUsage);
    mesh.instanceColor = colors;
    mesh.receiveShadow = mesh.castShadow = true;
    mesh.frustumCulled = false;
    let limit = Infinity, visible = 0, total = 0;
    mesh.onBeforeShadow = () => {
      mesh.count = total;
      geometry.setDrawRange(0, coreIndices);
    };
    mesh.onBeforeRender = () => {
      mesh.count = visible;
      geometry.setDrawRange(0, limit);
    };
    root.add(mesh);
    return {
      mesh,
      add(tree: Plant) {
        const i = mesh.count++;
        mesh.setMatrixAt(i, tree.matrix);
        mesh.setColorAt(i, tree.color);
        traits.setXY(i, tree.kind, tree.shape);
      },
      finish(indices: number, back?: Crown[]) {
        visible = mesh.count;
        if (back) { for (const tree of back) this.add(tree); }
        total = mesh.count;
        limit = indices;
        mesh.visible = mesh.count > 0;
        if (!mesh.visible) return;
        for (const attr of [mesh.instanceMatrix, colors, traits]) {
          attr.clearUpdateRanges();
          attr.addUpdateRange(0, mesh.count * attr.itemSize);
          attr.needsUpdate = true;
        }
      },
    };
  }
  const close = batch(), outer = batch();
  const bases = trunks.length ? batch(trunkGeometry(), trunks.length) : null;
  if (bases) {
    bases.mesh.castShadow = false;
    bases.mesh.visible = false;
  }
  const last = new Vector3(Infinity, Infinity, Infinity);
  const facing = new Vector3(), relative = new Vector3();
  const behind: Crown[] = [];
  let season = -1, tier = -1, view = 0;
  return function update(eye: Vector3, forward: Vector3, clip: number) {
    const winter = state.season.value.z;
    const { models } = state;
    if (
      last.distanceToSquared(eye) < 9 && tier === models && season === winter &&
      view === clip && facing.dot(forward) > .986
    ) return;
    last.copy(eye);
    facing.copy(forward);
    view = clip;
    behind.length = 0;
    tier = models;
    season = winter;
    if (bases) {
      bases.mesh.count = 0;
      if (models === 2) {
        for (const stem of trunks) {
          if (stem.center.distanceToSquared(eye) < 16 * 16) bases.add(stem);
        }
      }
      bases.finish(Infinity);
    }
    close.mesh.count = outer.mesh.count = 0;
    if (!models) {
      close.mesh.visible = outer.mesh.visible = false;
      return;
    }
    const radius = base ? 49 : 81;
    const forest = models === 2 ? 169 : 125;
    const near = models === 2 ? 23 : 18;
    for (const tree of crowns) {
      if (winter && tree.kind >= 3) continue;
      const d2 = relative.subVectors(tree.center, eye).lengthSq();
      if (d2 > (tree.ridge ? forest * forest : radius * radius)) continue;
      if (tree.size < 2 && d2 >= near * near) continue;
      if (!tree.size && d2 >= 16 * 16) continue;
      // Append off-screen crowns to the shadow pass only. The 3 m movement
      // and 10° turn thresholds fit inside the conservative view margin.
      const padding = tree.ridge ? 21 : 9;
      if (relative.dot(forward) + padding < Math.sqrt(d2) * clip) {
        behind.push(tree);
      } else if (
        d2 < near * near &&
        (tree.size === 2 ||
          models === 2 && (tree.size || tree.kind !== 4 && d2 < 6 * 6))
      ) close.add(tree);
      else outer.add(tree);
    }
    close.finish(models === 2 ? Infinity : haloIndices + 6 * mediumTips);
    outer.finish(coreIndices, behind);
  };
}
