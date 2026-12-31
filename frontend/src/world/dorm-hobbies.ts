import type { Bunk } from "./dorm-fittings";
import { variantSeed } from "./prop-seed";
import type { Fittings } from "./room-furnishings";

const cream = 0xffedcf, black = 0x25353e, brass = 0xe9ae49, blue = 0x70b6c9;
const red = 0xd96351, oak = 0xb37c53;

// Keep the imported textbooks on the lower shelf. A second oak shelf
// between the uprights carries a different collection at each bunk.
export function displayShelf(
  f: Fittings,
  b: Bunk,
  hobby: number,
  base: number,
) {
  const { x, z, side, cloth, shade, detailed } = b;
  const shelf = x + side * 228;
  const rand = variantSeed(x, z, 5);
  const top = 1530;
  f.box(shelf, top - 11, z - side * 315, 190, 22, 590, oak);
  f.box(
    shelf,
    (base + top - 22) / 2,
    z - side * 41,
    187,
    top - 22 - base,
    25,
    oak,
  );
  // The original book row grows towards the window and is offset one
  // further spine on the right side of each aisle.
  const count = [6, 6, 5, 4, 2, 1][hobby % 6];
  for (let i = 0; i < count; i++) {
    const u = z - side * (79 + 39 * i);
    const h = 193 + rand() * 74;
    f.box(
      shelf,
      base + h / 2,
      u,
      167,
      h,
      36,
      [cloth, brass, red, shade, cream, blue][i],
    );
    f.box(shelf - side * 85, base + 51, u, 4, 36, 28, cream);
    if (detailed) f.box(shelf - side * 85, base + h - 32, u, 4, 7, 31, brass);
  }

  // Miniatures in shelf-local coordinates; positive depth faces the aisle.
  const panel = (
    u: number,
    h: number,
    w: number,
    t: number,
    d: number,
    color: number,
    out = 0,
    tilt = 0,
  ) =>
    f.box(
      shelf - side * out,
      top + h,
      z + side * (u - 315),
      w,
      t,
      d,
      color,
      -side * Math.PI / 2,
      tilt,
    );
  const disc = (
    u: number,
    h: number,
    r: number,
    d: number,
    c: number,
    out = 0,
  ) =>
    f.tube(
      shelf - side * out,
      top + h,
      z + side * (u - 315),
      2 * r,
      d,
      2 * r,
      c,
      0,
      Math.PI / 2,
    );
  const drum = (u: number, h: number, d: number, t: number, c: number) =>
    f.tube(shelf, top + h, z + side * (u - 315), d, t, d, c);

  switch (hobby) {
    case 0: // Film camera and a spare telephoto lens.
      panel(-39, 64, 215, 128, 85, black);
      panel(-39, 115, 216, 32, 86, cream);
      panel(-69, 142, 73, 24, 52, black);
      disc(-29, 62, 54, 62, black, 73);
      disc(-29, 62, 42, 6, blue, 106);
      disc(-29, 62, 32, 7, shade, 111);
      drum(145, 73, 93, 146, black);
      drum(145, 114, 97, 12, red);
      break;
    case 1: // Headphones resting on a stand.
      panel(0, 9, 170, 18, 120, oak);
      panel(0, 105, 21, 183, 22, brass);
      panel(0, 196, 133, 22, 40, black);
      for (const s of [-1, 1]) {
        panel(82 * s, 166, 21, 87, 31, black, 0, s * .45);
        disc(96 * s, 88, 52, 86, black);
        disc(96 * s, 88, 36, 10, cloth, 47);
        disc(96 * s, 88, 17, 6, brass, 55);
      }
      break;
    case 2: // Running awards.
      for (const i of [-1, 0, 1]) {
        const u = i * 159,
          h = [118, 161, 95][i + 1],
          metal = [cream, brass, oak][i + 1];
        panel(u, 17, 114, 34, 87, black);
        drum(u, h / 2 + 12, 23, h - 24, metal);
        drum(u, h, 78, 64, metal);
        drum(u, h + 29, 93, 12, metal);
        for (const s of [-1, 1]) {
          panel(u + s * 43, h, 10, 54, 11, metal, 0, -s * .54);
        }
      }
      break;
    case 3: // Steam locomotive on a display track.
      panel(0, 7, 434, 14, 122, black);
      panel(0, 69, 383, 55, 96, cloth);
      panel(-123, 134, 114, 84, 96, red);
      panel(-123, 135, 69, 53, 98, blue);
      panel(-123, 185, 143, 18, 119, black);
      panel(56, 116, 228, 48, 93, shade);
      drum(122, 157, 44, 49, black);
      drum(122, 181, 58, 17, black);
      for (const i of [-126, -42, 55, 136]) disc(i, 49, 35, 22, brass, 55);
      break;
    case 4: // Portable radio.
      panel(0, 86, 294, 172, 90, oak);
      panel(0, 133, 266, 38, 6, cream, 47);
      panel(50, 133, 8, 28, 5, red, 52);
      for (let i = 0; i < 6; i++) panel(-53, 27 + 14 * i, 153, 7, 6, black, 47);
      for (const u of [58, 111]) disc(u, 62, 21, 18, brass, 54);
      break;
    case 5: // Model launch vehicle.
      panel(0, 11, 198, 22, 118, black);
      drum(0, 100, 65, 161, cream);
      drum(0, 149, 70, 28, red);
      drum(0, 192, 38, 31, brass);
      for (const s of [-1, 1]) panel(43 * s, 57, 27, 76, 23, red, 0, s * .41);
      break;
    case 6: // Propagation pots.
      for (const i of [-1, 0, 1]) {
        f.plant(
          shelf,
          top,
          z + side * (i * 147 - 315),
          i ? .52 : .71,
          i ? cloth : cream,
        );
      }
      break;
    case 7: // Framed sunset and paint pots.
      panel(-54, 101, 246, 202, 24, shade);
      panel(-54, 101, 223, 178, 8, red, 16);
      disc(-102, 130, 42, 5, brass, 22);
      panel(-54, 50, 223, 76, 7, blue, 23);
      panel(-54, 66, 128, 7, 4, cream, 28);
      for (const i of [0, 1]) {
        drum(120 + 71 * i, 36, 60, 72, i ? blue : red);
        drum(120 + 71 * i, 76, 65, 13, cream);
      }
      break;
    case 8: // Upright piano.
      panel(0, 93, 365, 186, 82, black);
      panel(0, 192, 385, 12, 93, oak);
      panel(0, 91, 342, 32, 52, cream, 62);
      for (let i = 0; i < 14; i++) {
        if (i % 7 !== 2 && i % 7 !== 6) {
          panel((i - 6.5) * 23, 103, 12, 21, 45, black, 71);
        }
      }
      for (const s of [-1, 1]) panel(s * 158, 42, 24, 84, 78, black, 46);
      break;
    case 9: // Twin sails above a blue hull.
      panel(0, 26, 301, 52, 94, blue);
      panel(0, 55, 382, 15, 101, cream);
      panel(0, 133, 9, 174, 14, brass);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
          const w = (6 - i) * 22;
          panel(s * (w / 2 + 4), 80 + i * 21, w, 21, 12, s > 0 ? red : cream);
        }
      }
      break;
    case 10: // Records propped in their sleeves.
      for (const s of [-1, 1]) {
        panel(s * 112, 96, 204, 192, 37, s > 0 ? cloth : brass);
        disc(s * 112, 96, 88, 11, black, 21);
        disc(s * 112, 96, 36, 7, s > 0 ? red : blue, 29);
        disc(s * 112, 96, 8, 6, cream, 35);
      }
      break;
    case 11: // Building-block castle.
      panel(0, 52, 334, 104, 107, cream);
      panel(0, 45, 58, 90, 12, shade, 59);
      for (const i of [-1, 0, 1]) {
        const h = i ? 146 : 184;
        panel(i * 149, h / 2, 76, h, 110, brass);
        panel(i * 149, h + 15, 98, 30, 116, red);
        panel(i * 149, h - 34, 24, 47, 9, blue, 59);
      }
      break;
  }
}
