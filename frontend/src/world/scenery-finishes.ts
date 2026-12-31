import {
  BufferAttribute,
  type BufferGeometry,
  Color,
  LinearSRGBColorSpace,
  type Matrix4,
  Vector3,
} from "three";
import { teaching } from "./collision-footprints";
import { entrances } from "./scenery-interior";

// Reconstruct Mesh.crown's four colour stops in sRGB before quantisation.
// The ochre walls and red signs must stay put when a maple changes colour.
function tint(hex: number, target: number, amount: number) {
  // Match mesh.py's operation order and its round-to-even at ties. For
  // example 187 + (37 - 187) * .29 is 143.5, but the weighted sum is one
  // ULP below it. A single mismatched byte loses the entire wall finish.
  const channel = (n: number) => {
    const a = hex >> n & 255, b = target >> n & 255;
    const value = a + (b - a) * amount;
    const low = Math.floor(value);
    return value - low === .5 ? low + (low & 1) : Math.round(value);
  };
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

// Classroom links and the glass skybridge use their own blue glazing.
// Keep the navy sign recesses and aluminium frames matte.
const courts = new Map(palette);
for (const tone of [0x426170, 0x304c59, 0x3e607b, 0x8dbbd1]) {
  courts.set(linear(tone), 6);
}
for (const tone of [0xcc7358, 0xc7735d]) {
  courts.set(linear(tone), 7);
  courts.set(linear(tint(tone, 0x25304b, .29)), 7);
}

// Each corner of a graduated pane must carry the same finish. Otherwise
// interpolating its four colour tags creates strips of paint across glass.
// Scope the extra swatches to their authoring zones, including the preview.
function glazing(tones: number[], tags = new Map(palette)) {
  for (const tone of tones) tags.set(linear(tone), 6);
  return tags;
}

// East stair tower, paired ribbon windows and projecting return at
// Dezhong. Leave the painted stair flight and open sash untouched.
glazing([
  0x34dcef,
  0x81fcfd,
  0x308aa1,
  0x327384,
  0x42768c,
  0x4197a6,
  0x3b94a7,
  0x58a4b9,
  0x316988,
  0x1d5364,
  0x467e87,
  0x62aab3,
  0x34677b,
  0x235065,
], courts);
glazing([
  0x203744,
  0x293f4b,
  0x587887,
  0x628694,
  0x437687,
  0x62909e,
  0xbfe2de,
  0xa0cfd5,
], courts);
glazing([
  0x223d51,
  0x27465d,
  0x628ba4,
  0x192f40,
  0x264451,
  0x516f7d,
  0x628896,
  0x193649,
  0x25485a,
  0x638597,
  0x7497a6,
], gym);
glazing([0x233e4a, 0x304e56, 0x739aa8, 0x80a8b0], hall);
for (const tone of [0x2b4852, 0x235f69, 0x25818a, 0x61a2a8]) {
  hall.set(linear(tone), 6);
  hall.set(linear(tint(tone, 0x96c6d2, .16)), 6);
}
const residences = glazing([
  0x365161,
  0x163544,
  0x203844,
  0x52808f,
  0x45829c,
  0x183946,
  0x293740,
  0x49727b,
  0x497489,
  0x1a4956,
  0x1c4148,
  0x5396a1,
  0x518197,
]);
const international = glazing([
  // Storefront infill only. BLUE is also used by signs and laundry drums.
  0x284458,
  0x365a62,
  0x80c0ca,
  0x599aaa,
  0x448994,
  0x59b7bc,
  0x375565,
  0x1f4450,
  0x214857,
  0x77b6bf,
  0x68aaba,
  0x325b6d,
  0x3d7580,
  0x82c4c6,
  0x6eb2b8,
]);
const arts = glazing([
  0x253943,
  0x7896a0,
  0x6c8d9d,
  0x54707a,
  0x204550,
  0x27525b,
  0x70a1a6,
  0x719ca1,
]);
const east = glazing([
  0x27485b,
  0x34586b,
  0x84b8c8,
  0x91c8d3,
  0x1b3849,
  0x234456,
  0x6596a2,
  0x72a6b7,
]);

// Yiqun offices have overlapping glass, a graduated reflection sheet and
// occasional tilted vents. Meshopt may rotate either triangle of the quad,
// so every corner, including both tints, must carry the same glass tag.
const plaza = glazing([
  0x143548,
  0x73c6c5,
  0x397889,
  0x529795,
  0xb9e4dd,
  0x83c9ce,
]);
for (const cloth of [0x256074, 0x31919c, 0x305e71, 0x278b91, 0x4a9099]) {
  glazing(
    [cloth, tint(cloth, 0x13283d, .61), tint(cloth, 0x9fe5db, .5)],
    plaza,
  );
}

// Limit self-emission to the fixture colours in their authoring zones.
// Tag 16 is unambiguous for a static vertex (no encoded crown offset).
function fixtures(tags: Map<number, number>, ...tones: number[]) {
  for (const tone of tones) tags.set(linear(tone), 16);
  return tags;
}
fixtures(courts, 0xfff2d2, 0xfff9e3, 0xb5b5a4);
fixtures(residences, 0xfff7d4, 0xfff3d6, 0xc4bca9);
fixtures(international, 0xffedc9);
fixtures(hall, 0xefd49c, 0xfff1c7, 0xfffbe0);

const zones = new Map([
  ["plaza", fixtures(plaza, 0xfff2c8, 0xfff2cc)],
  ["garden", fixtures(new Map(palette), 0xfff1cb, 0xc1ab84)],
  ["residences", residences],
  ["services", glazing([0x384448, 0x313a42, 0x5c6c76, 0x4e6874])],
  ["intl", international],
  ["hill", arts],
  ["east-sport", east],
  ["courts", courts],
  ["zhuguang", cherries],
  ["north", lakeside],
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
      0xbd6e52,
      0xc67856,
      0xa75142,
      0x984b3c,
      0x984b3d,
      0xa3513d,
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
    [9, [0x64666a, 0x65696b, 0x686865, 0x606271, 0x697581, 0x73787c]],
    [10, [
      0x789954,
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

export const pine = new Set([linear(0x246659), linear(0x348366)]);
const wash = new Set([linear(0xefe9d7), linear(0xefece1)]);
const lakesideWash = linear(0xf2e8d9);
const calyx = linear(0xca3554);
const inscription = linear(0xffc07c);
const cinnabar = new Color(0xe66648);

// Match both authoring palette and transformed location. In particular,
// the gym doors are a box with shared vertices and tinted lower corners.
const doorFrames = entrances.map((door) => ({
  ...door,
  tones: new Set(door.tones.flatMap((tone) => [
    linear(tone),
    linear(tint(tone, 0x25304b, .29)),
  ])),
}));
const header = linear(0x253943);
const point = new Vector3();

export function classify(
  geometry: BufferGeometry,
  zone: string,
  surface = zone,
  world?: Matrix4,
) {
  const candidates = world && zone !== "base"
    ? doorFrames.filter((door) => door.zone === surface)
    : [];
  const colors = zones.get(surface) ?? palette;
  const color = geometry.attributes.color;
  // Meshopt exports normalized RGB bytes padded to a four-byte stride.
  // Read the original bytes directly, also supporting packed and float assets.
  const bytes = color.normalized && color.array instanceof Uint8Array
    ? color.array
    : undefined;
  const stride = "data" in color ? color.data.stride : color.itemSize;
  const offset = "offset" in color ? color.offset : 0;
  const leaf = new Uint8Array(color.count);
  let pale: Uint8Array | undefined;
  const buds: number[] = [];
  const near = zone !== "base" && !zone.startsWith("details-");
  for (let i = 0; i < color.count; i++) {
    const j = offset + i * stride;
    const r = bytes ? bytes[j] : Math.round(color.getX(i) * 255);
    const g = bytes ? bytes[j + 1] : Math.round(color.getY(i) * 255);
    const b = bytes ? bytes[j + 2] : Math.round(color.getZ(i) * 255);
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
    for (const door of candidates) {
      if (!door.tones.has(rgb)) continue;
      point.fromBufferAttribute(geometry.attributes.position, i).applyMatrix4(
        world!,
      );
      const dx = point.x - door.x, dz = point.z - door.z;
      const recess = dx * door.s - dz * door.c;
      // The painted strip at the art centre shares its shadow colour with
      // the lower left corner of the graduated entrance glazing.
      if (surface === "hill" && rgb === header && point.y > door.base + .025) {
        continue;
      }
      if (
        point.y < door.base - .02 || point.y > door.base + door.height + .02 ||
        Math.abs(dx * door.c + dz * door.s) > door.width * .5 + .02 ||
        recess < -.24 || recess > door.recess
      ) continue;
      leaf[i] = door.id + Number(leaf[i] === 6);
      break;
    }
  }
  geometry.setAttribute("leaf", new BufferAttribute(leaf, 1));
  return { leaf, pale, buds };
}

// Meshopt shares the two triangles of a pane. Reuse the connected component
// from foliage preparation. Tags 12–15 fit below the packed foliage range.
// Tall curtain walls span several floors and retain banded lighting.
const corners = Array.from({ length: 4 }, () => new Vector3());
const centre = new Vector3();
const courtCos = Math.cos(.075), courtSin = Math.sin(.075);
const plazaCos = Math.cos(.035), plazaSin = Math.sin(.035);

function roomSeed({ x, y, z }: Vector3) {
  let u = Math.floor(x / 5), v = Math.floor(y / 3.6), w = Math.floor(z / 5);
  // The large central windows span eight sections, with separate vent
  // and shade meshes. Group each facade by opening, not by overlay centre.
  if (Math.abs(x - 291) < 34 && Math.abs(z - 458) < 12) {
    const depth = (z - 458) * plazaCos - (x - 291) * plazaSin;
    const along = (x - 291) * plazaCos + (z - 458) * plazaSin;
    const a = Math.abs(along);
    if (Math.abs(depth) > 8.5 && Math.abs(depth) < 9.8 && a < 33) {
      const bay = a < 5.8
        ? 0
        : a < 9.12
        ? 1
        : a < 12.48
        ? 2
        : a < 16
        ? 3
        : 4 + Math.round((a - 17.73) / 3.37);
      u = 291 + Math.sign(along) * bay;
      v = Math.round((y - 2.45) / 3.73);
      w = 458 + Math.sign(depth);
    }
  }
  // Match the six actual classrooms on both sides of a wing, including
  // the small tilted transoms. The two raised wings have different pitches.
  if (z > 440 && z < 553) {
    for (const [cx, cz] of teaching) {
      const along = (x - cx) * courtCos + (z - cz) * courtSin;
      if (Math.abs(along) > 22) continue;
      const across = (z - cz) * courtCos - (x - cx) * courtSin;
      const row = Math.round(across / 36.2);
      if (Math.abs(row) > 1 || Math.abs(across - 36.2 * row) > 8) break;
      const first = row < 0 ? 3.96 : row === 0 ? 5.4 : 0;
      const height = row === 1 ? 3.66 : (18.3 - first) / 4;
      u = cx + Math.floor(along / 7.22);
      v = Math.floor((y - first) / height);
      w = cz + row;
      break;
    }
  }
  return Math.imul(u * 73856093 ^ v * 19349663 ^ w * 83492791, 2654435761) >>>
    27;
}
export function lightPane(
  verts: number[],
  tags: Uint8Array,
  position: BufferGeometry["attributes"][string],
  world: Matrix4,
) {
  if (
    (verts.length !== 4 && verts.length !== 3) ||
    !verts.every((i) => tags[i] === 6)
  ) return;
  let low = Infinity, high = -Infinity;
  let left = Infinity, right = -Infinity, front = Infinity, back = -Infinity;
  centre.set(0, 0, 0);
  for (let i = 0; i < verts.length; i++) {
    const corner = corners[i].fromBufferAttribute(position, verts[i])
      .applyMatrix4(world);
    centre.add(corner);
    low = Math.min(low, corner.y);
    high = Math.max(high, corner.y);
    left = Math.min(left, corner.x);
    right = Math.max(right, corner.x);
    front = Math.min(front, corner.z);
    back = Math.max(back, corner.z);
  }
  if (high - low > 4.4) return;
  if (verts.length === 3) {
    // Split rectangles share their longest edge. Its midpoint recovers
    // the same centre even on tilted vents where world bounds differ.
    const [a, b, c] = corners;
    const ab = a.distanceToSquared(b),
      bc = b.distanceToSquared(c),
      ca = c.distanceToSquared(a);
    if (ab >= bc && ab >= ca) centre.copy(a).add(b);
    else if (bc >= ca) centre.copy(b).add(c);
    else centre.copy(c).add(a);
    centre.multiplyScalar(.5);
  } else centre.multiplyScalar(.25);
  // Quantise the centre instead of each fragment so the light stays
  // within the frame even for an angled window crossing two grid cells.
  const hash = roomSeed(centre);
  const seed = hash >> 2;
  const level = seed < 3 ? 12 : seed < 5 ? 13 : seed < 7 ? 14 : 15;
  for (const i of verts) tags[i] = level;
  // Only use openings wide enough to see a recess. Store the
  // dominant axis along with UVs to avoid a seam on diagonally facing glass.
  if (high - low < .72 || Math.max(right - left, back - front) < .86) return;
  return {
    // Z packs axis, corner and six bits of width. W packs corner, two
    // bits of room variation and five bits of height. The two triangles
    // share dimensions even when Meshopt reorders or splits the quad.
    span: Math.round(Math.hypot(right - left, back - front) * 1000) / 1000,
    rise: Math.round((high - low) * 1000) / 1000,
    width: Math.min(
      63,
      Math.round(Math.hypot(right - left, back - front) / .1875),
    ),
    height: Math.round((high - low) / .15) | ((hash & 3) << 5),
    alongX: right - left >= back - front,
    x: centre.x,
    y: centre.y,
    z: centre.z,
  };
}
