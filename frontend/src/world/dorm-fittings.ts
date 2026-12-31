import type { Group } from "three";
import { displayShelf } from "./dorm-hobbies";
import { variantSeed } from "./prop-seed";
import type { Fittings } from "./room-furnishings";

// Both tiers store the room shell at 1/1024 m. Snap only the contact planes.
const surface = (mm: number) => Math.round(mm * 1.024) / 1.024;
const linen = 0xffefd0, ink = 0x293f4b, honey = 0xf0b754;
const fabrics = [
  [0x528889, 0x274e60],
  [0xc76d51, 0x803d35],
  [0x768e58, 0x3a5645],
  [0xcc9640, 0x85503a],
  [0x728abe, 0x3c5077],
  [0xb27c85, 0x73475c],
];

export type Bunk = {
  x: number;
  z: number;
  side: number;
  cloth: number;
  shade: number;
  detailed: boolean;
};

function bedding(f: Fittings, b: Bunk) {
  const { x, z, side, cloth, shade, detailed } = b;
  const rand = variantSeed(x, z, 1);
  // Both folded duvets have a 738 x 419 top, opposite the pillow.
  const cx = x - side * 12, foot = z + side * 704;
  const y = surface(2237);
  const roll = rand() < .45;
  if (roll) {
    // The cylinders lie along X. Two bands bind a rolled fleece blanket.
    const r = 76 + rand() * 28;
    const end = cx - side * 298;
    const round = (u: number, w: number, radius: number, color: number) =>
      f.tube(u, y + r, foot, radius * 2, w, radius * 2, color, 0, Math.PI / 2);
    round(cx, 596, r - 2, cloth);
    for (const s of [-1, 1]) round(cx + s * 203, 30, r, linen);
    round(end - side * 2, 4, r * .72, shade);
    if (detailed) round(end - side * 5, 2, r * .45, cloth);
  } else {
    const count = 2 + Math.floor(rand() * 2);
    for (let i = 0; i < count; i++) {
      const w = 445 - 23 * i;
      const t = foot + rand() * 32 - 16;
      const h = y + 47 * i;
      f.box(cx, h + 23.5, t, w, 47, 295, [shade, linen, cloth][i]);
      if (detailed) {
        f.box(
          cx - side * (w / 2 + 2),
          h + 18,
          t,
          4,
          5,
          252,
          i === 1 ? cloth : linen,
        );
      }
    }
  }

  // Keep the towel clear of the ladder, bed board and folded blanket.
  const rail = x - side * 444;
  const top = surface(2220), bottom = top - 232 - rand() * 65;
  const t = z + side * (295 + rand() * 206), w = 252 + rand() * 85;
  const front = rail - side * 36;
  f.box(rail, top + 8, t, 84, 16, w, cloth);
  f.box(front, (top + bottom) / 2, t, 12, top - bottom, w, cloth);
  f.box(rail + side * 34, top - 64, t, 12, 128, w, cloth);
  f.box(front - side * 8, bottom + 39, t, 4, 17, w, linen);
  if (!detailed) return;
  for (const h of [19, 59]) {
    f.box(front - side * 8, bottom + h, t, 4, 5, w, shade);
  }
  for (let i = -4; i <= 4; i++) {
    f.box(front, bottom - 8, t + i * w / 10, 9, 16, 11, cloth);
  }
}

// An open reference book beside the original exercise pad. Keep the fold
// and the ribbon in both tiers. The HD pages also carry short ruled lines.
function reading(f: Fittings, b: Bunk) {
  const { x, z, side, shade, detailed } = b;
  const edge = x - side * 205, fold = z - side * 382, y = surface(788);
  f.box(edge, y + 3, fold, 192, 6, 292, shade);
  const random = variantSeed(x, z, 6);
  for (const s of [-1, 1]) {
    const page = fold + s * 72;
    f.box(edge, y + 14, page, 184, 16, 139, linen);
    f.box(edge + side * 62, y + 23, page, 8, 2, 96, shade);
    if (detailed) {
      for (let i = 0; i < 6; i++) {
        f.box(
          edge + side * (37 - 17 * i),
          y + 23,
          page,
          3,
          2,
          73 + random() * 38,
          0xae9576,
        );
      }
    }
  }
  f.box(edge - side * 19, y + 21, fold, 215, 4, 8, 0xc24532);
}

function study(f: Fittings, b: Bunk) {
  const { x, z, side, cloth, shade, detailed } = b;
  const rand = variantSeed(x, z, 2);
  // On the aisle side of the printed books, clear of the exercise pad.
  const dx = x - side * 152, dy = surface(788);
  const dz = z - side * 725;
  const style = rand();
  if (style < .33) f.plant(dx, dy, dz, .84, cloth);
  else if (style < .6) f.bottle(dx, dy, dz, cloth);
  else {
    f.tube(dx, dy + 52, dz, 87, 104, 87, cloth);
    f.tube(dx, dy + 107, dz, 92, 6, 92, linen);
    f.tube(dx, dy + 111, dz, 76, 2, 76, ink);
    for (let i = -2; i <= 2; i++) {
      const h = 39 + rand() * 46;
      const p = dx + (i % 2) * 13, q = dz + i * 13;
      f.box(
        p,
        dy + 112 + h / 2,
        q,
        10,
        h,
        10,
        [honey, shade, linen, cloth, honey][i + 2],
      );
      if (detailed) f.box(p, dy + 116 + h, q, 10, 8, 10, 0xd98769);
    }
  }

  // Articulated lamp: a weighted base, pivot pin, stepped enamel shade and
  // recessed diffuser. Keep the emitter in sync with dorm-light.ts.
  const lx = x - side * 70, base = z + side * 248, tip = z + side * 10;
  f.tube(lx, dy + 12, base, 161, 24, 161, shade);
  f.tube(lx, dy + 30, base, 100, 12, 100, cloth);
  f.tube(lx, (dy + 36 + 1340) / 2, base, 23, 1340 - dy - 36, 23, ink);
  f.box(lx, 1340, (base + tip) / 2, 22, 22, 238, cloth);
  f.tube(lx, 1340, base, 54, 37, 54, honey, 0, Math.PI / 2);
  f.tube(lx, 1322, tip, 84, 36, 84, shade);
  f.tube(lx, 1300, tip, 126, 22, 126, cloth);
  f.tube(lx, 1275, tip, 176, 28, 176, cloth);
  f.tube(lx, 1253, tip, 151, 16, 151, linen);
  if (detailed) {
    f.tube(lx, 1265, tip, 180, 7, 180, honey);
    f.tube(lx - side * 62, dy + 27, base, 22, 6, 22, linen);
  }

  // Narrow end compartment of the 196 mm shelf, beyond the book divider.
  const sx = x + side * 242, sy = surface(1204), sz = z + side * 200;
  if (rand() < .5) {
    f.box(sx, sy + 86, sz, 148, 172, 214, cloth);
    f.box(sx, sy + 186, sz, 160, 28, 222, shade);
    f.box(sx - side * 76, sy + 102, sz, 4, 47, 112, linen);
    if (detailed) f.box(sx - side * 80, sy + 109, sz, 4, 13, 62, ink);
  } else {
    // Analogue alarm clock standing on a small plinth.
    const dial = sy + 109;
    f.box(sx, sy + 8, sz, 84, 16, 125, shade);
    f.tube(sx, dial, sz, 186, 75, 186, cloth, 0, Math.PI / 2);
    f.tube(sx - side * 40, dial, sz, 159, 5, 159, linen, 0, Math.PI / 2);
    const face = sx - side * 44;
    for (const [angle, length] of [[-.95, 44], [.61, 62]]) {
      f.box(
        face,
        dial + Math.cos(angle) * length / 2,
        sz + Math.sin(angle) * length / 2,
        8,
        length,
        3,
        ink,
        Math.PI / 2,
        angle,
      );
    }
    f.box(face - side * 3, dial, sz, 3, 17, 17, honey);
    if (detailed) {
      for (const s of [-1, 1]) {
        f.box(face, dial + s * 68, sz, 3, 14, 6, ink);
        f.box(face, dial, sz + s * 68, 3, 6, 14, ink);
      }
    }
  }
}

function wardrobe(f: Fittings, b: Bunk, door: number) {
  const { x, z, side, cloth, shade, detailed } = b;
  const rand = variantSeed(x, z, 3);
  // Stay below the original nameplate and above the handle. Local right
  // points along Z on one side of the aisle and -Z on the opposite side.
  const center = z + side * 708;
  const part = (
    u: number,
    y: number,
    out: number,
    w: number,
    h: number,
    d: number,
    color: number,
    tilt = 0,
  ) =>
    f.box(
      door - side * (out + d / 2),
      y,
      center + side * u,
      w,
      h,
      d,
      color,
      -side * Math.PI / 2,
      tilt,
    );
  const style = rand();
  if (style < .33) {
    // Canvas tote, with two handles looped over the peg.
    part(0, 1420, 0, 48, 42, 42, shade);
    for (const s of [-1, 1]) part(s * 44, 1338, 18, 17, 190, 9, cloth, s * .46);
    part(0, 1120, 0, 291, 280, 71, cloth);
    part(0, 1239, 71, 291, 23, 5, shade);
    part(0, 1092, 71, 192, 139, 15, linen);
    if (detailed) {
      part(0, 1144, 86, 192, 9, 4, shade);
      part(0, 1080, 86, 49, 49, 4, cloth, .785);
    }
  } else if (style < .7) {
    // Paper timetable and a sticky note.
    part(-17, 1266, 0, 305, 216, 4, linen);
    part(-17, 1351, 4, 305, 30, 3, shade);
    for (let i = 0; i < 5; i++) {
      const u = i * 56 - 129;
      part(u, 1254, 4, 47, 137, 3, 0xe4d4b7);
      part(
        u,
        1305 - Math.floor(rand() * 4) * 32,
        7,
        47,
        26,
        3,
        i % 2 ? cloth : honey,
      );
      if (detailed) part(u, 1351, 7, 21, 5, 3, linen);
    }
    part(108, 1097, 0, 89, 86, 4, honey, .11);
    if (detailed) part(106, 1110, 4, 53, 5, 3, shade, .11);
  } else {
    // Two taped souvenir prints. A setting sun above layered hills.
    for (const s of [-1, 1]) {
      const u = s * 90, y = 1254 + s * 46;
      part(u, y, 0, 160, 182, 4, linen);
      part(u, y + 12, 4, 139, 133, 3, s > 0 ? 0xf2ae79 : 0x8bc2d6);
      f.tube(
        door - side * 8.5,
        y + 43,
        center + side * (u + s * 28),
        34,
        3,
        34,
        linen,
        0,
        Math.PI / 2,
      );
      part(u - s * 21, y - 12, 7, 65, 65, 3, cloth, .785);
      part(u, y - 34, 10, 139, 42, 3, shade);
      if (detailed) {
        part(u, y + 83, 7, 65, 23, 3, honey, -.13 * s);
        part(u + s * 32, y - 29, 13, 40, 5, 2, linen);
        part(u + s * 17, y - 42, 13, 22, 4, 2, linen);
      }
    }
  }
}

function curtains(f: Fittings, b: Bunk) {
  const { x, z, side, cloth, shade, detailed } = b;
  const rand = variantSeed(x, z, 4);
  const rail = x - side * 387;
  for (const end of [-1, 1]) {
    const y = surface(2231);
    f.tube(rail, (2980 + y) / 2, z + end * 979, 23, 2980 - y, 23, ink);
    f.tube(rail, 2982, z + end * 979, 43, 27, 43, honey);
    // The foot end is partly drawn. Leave the ladder open by the pillow.
    const extent = end === side ? 340 + rand() * 510 : 155 + rand() * 120;
    const count = Math.ceil(extent / 59);
    const width = extent / count;
    for (let i = 0; i < count; i++) {
      const at = z + end * (945 - (i + .5) * width);
      const tilt = i % 2 ? -.50 : .50;
      const length = 699 + 9 * Math.sin(i * .7);
      const panel = (h: number, t: number, c: number, out: number) =>
        f.box(rail - side * out, h, at, 9, t, width / Math.cos(tilt), c, tilt);
      panel(2970 - length / 2, length, cloth, 0);
      // Both layers are 9 mm thick. Offset across the tilted fold.
      const trim = 9 / Math.cos(tilt);
      panel(3016 - length, 19, linen, trim);
      if (detailed) {
        panel(3041 - length, 7, shade, trim);
        f.tube(rail, 2960, at, 18, 48, 18, honey);
      }
    }
  }
  f.box(rail, 2978, z, 21, 21, 1958, ink);
}

// Each pair of washstands sits behind the rear door. Keep all new
// silhouettes inside the basin ledges or tight to the side partition.
function washroom(f: Fittings, center: number, detailed: boolean) {
  const colors = center < 0 ? [0x378992, 0x547599] : [0xd77355, 0x91aa5e];
  for (const s of [-1, 1]) {
    const y = surface(1175);
    const x = center + s * 419, z = -8922;
    const cup = x + 143, color = colors[s < 0 ? 0 : 1];
    f.tube(cup, y + 52, z, 84, 104, 84, color);
    f.tube(cup, y + 102, z, 88, 9, 88, linen);
    f.tube(cup, y + 107, z, 72, 2, 72, ink);
    for (const d of [-1, 1]) {
      f.box(
        cup + d * 22,
        y + 154,
        z,
        12,
        103,
        12,
        d > 0 ? linen : honey,
        0,
        -d * .16,
      );
      f.box(cup + d * 32, y + 212, z, 15, 34, 15, linen);
      if (detailed) f.box(cup + d * 42, y + 212, z, 6, 25, 14, color);
    }
    const pump = x + 265;
    f.tube(pump, y + 74, z, 80, 148, 80, linen);
    f.tube(pump, y + 77, z, 81, 61, 81, color);
    f.tube(pump, y + 158, z, 33, 20, 33, ink);
    f.box(pump - 14, y + 174, z, 62, 12, 22, ink);
  }
  const wall = surface(3179) * Math.sign(center), inward = -Math.sign(center);
  const rail = wall + inward * 112;
  for (const dz of [-8400, -7330]) {
    f.box((wall + rail) / 2, 2430, dz, 112, 30, 25, ink);
  }
  f.box(rail, 2430, -7865, 20, 22, 1070, ink);
  // A jersey on a wooden hanger, with ribbed collar and cuffs.
  const shirt = -8040;
  const front = rail + inward * 18;
  f.box(rail, 2393, shirt, 13, 74, 13, honey);
  for (const s of [-1, 1]) {
    f.box(rail, 2321, shirt + s * 93, 209, 14, 16, honey, Math.PI / 2, s * .38);
    f.box(
      rail,
      2216,
      shirt + s * 222,
      135,
      171,
      32,
      colors[0],
      Math.PI / 2,
      -s * .37,
    );
    f.box(
      rail,
      2144,
      shirt + s * 250,
      132,
      19,
      34,
      linen,
      Math.PI / 2,
      -s * .37,
    );
  }
  f.box(rail, 2024, shirt, 32, 541, 400, colors[0]);
  f.box(front, 2288, shirt, 7, 30, 137, linen);
  f.box(front, 1782, shirt, 7, 24, 400, linen);
  if (detailed) {
    for (const s of [-1, 1]) {
      f.box(front, 2142, shirt + s * 106, 7, 233, 12, colors[1]);
      f.box(front, 1951, shirt + s * 163, 6, 339, 8, linen);
    }
  }
  const z = -7530;
  f.box(rail, 2448, z, 63, 14, 249, colors[1]);
  for (const s of [-1, 1]) {
    const h = s === inward ? 418 : 241;
    f.box(rail + s * 24, 2441 - h / 2, z, 14, h, 249, colors[1]);
    f.box(rail + s * 33, 2467 - h, z, 4, 21, 249, linen);
  }
}

export function furnishDorm(
  f: Fittings,
  detailed: boolean,
  root: Group,
): void {
  if (!root.getObjectByName("shell")) return;
  for (const offset of [0, 4618]) {
    washroom(f, offset - 2309, detailed);
    if (detailed) f.joints(offset - 3409, 28, -6820, 2200, 6600, 550, 0xcfc3a9);
    for (let row = 0; row < 3; row++) {
      const z = -1425 - row * 2098;
      for (const side of [-1, 1]) {
        const x = offset + (side < 0 ? -4088 : -530);
        const slot = 2 * row + (side > 0 ? 1 : 0);
        const suite = offset === 0 ? 0 : 1;
        const [cloth, shade] =
          fabrics[(suite ? [1, 3, 5, 3, 1, 5] : [0, 4, 2, 0, 4, 2])[slot]];
        const b = { x, z, side, cloth, shade, detailed };
        bedding(f, b);
        curtains(f, b);
        displayShelf(f, b, slot + suite * 6, surface(1204));
        study(f, b);
        if ((slot + row + suite) % 2 === 0) reading(f, b);
        // Outer wall wardrobes face inward, centre wall wardrobes face out.
        const outer = (offset === 0) === (side < 0);
        wardrobe(f, b, surface(side * (outer ? 3705 : -912)));
      }
    }
  }
}
