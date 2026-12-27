import {
  BufferAttribute,
  type BufferGeometry,
  Color,
  LinearSRGBColorSpace,
} from "three";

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

export const pine = new Set([linear(0x246659), linear(0x348366)]);
const wash = new Set([linear(0xefe9d7), linear(0xefece1)]);
const lakesideWash = linear(0xf2e8d9);
const calyx = linear(0xca3554);
const inscription = linear(0xffc07c);
const cinnabar = new Color(0xe66648);

export function classify(geometry: BufferGeometry, zone: string) {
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
