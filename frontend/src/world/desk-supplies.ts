import { variantSeed } from "./prop-seed";
import type { Fittings } from "./room-furnishings";

// Cover stock, printed ink and a contrasting label or bookmark.
const editions = [
  [0x284e74, 0xe4f2eb, 0xf3b85b],
  [0x528981, 0xf4f0cb, 0xd25b44],
  [0x943d38, 0xffe8b4, 0x629d9d],
  [0xebb569, 0x66352f, 0xe9744f],
  [0x92b6ca, 0x244665, 0xf9e7ae],
  [0xefe1bf, 0x214e55, 0xea8061],
  [0x706484, 0xf5deaf, 0xe38970],
  [0x416554, 0xffdf97, 0xe09a47],
];
const pages = [0xfff5d9, 0xeee4ca, 0xfaf8ed, 0xf1e6cd];

type Random = () => number;
function pick<T>(random: Random, options: T[]) {
  return options[Math.floor(random() * options.length)];
}

// A whole volume (including its print and binding) turns about its own
// centre. Heights here are from the supporting surface, in millimetres.
function onDesk(f: Fittings, x: number, y: number, z: number, yaw: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return (
    u: number,
    h: number,
    v: number,
    w: number,
    t: number,
    d: number,
    color: number,
    angle = 0,
  ) =>
    f.box(
      x + c * u + s * v,
      y + h + t / 2,
      z + c * v - s * u,
      w,
      t,
      d,
      color,
      yaw + angle,
    );
}

function textbooks(
  f: Fittings,
  random: Random,
  detailed: boolean,
  x: number,
  y: number,
  z: number,
  yaw: number,
  count: number,
) {
  for (let i = 0; i < count; i++) {
    const [cover, ink, tab] = pick(random, editions);
    const paper = pick(random, pages);
    const w = 131 + random() * 20 - i * 4;
    const d = w * 1.39;
    const h = 12 + random() * 16;
    const box = onDesk(f, x, y, z, yaw + (random() - .5) * .24);
    box(0, 0, 0, w, 2, d, cover);
    box(1.5, 2, 0, w - 9, h, d - 6, paper);
    box(3 - w / 2, 2, 0, 6, h, d, cover);
    box(0, h + 2, 0, w, 2, d, cover);
    if (detailed && h > 19) box(3 - w / 2, 3, d * .33, 7, h - 2, 13, ink);
    y += h + 4;
    if (i + 1 < count) continue;
    // A cloth-bound atlas, a coloured exercise book, or a geometry text.
    const style = Math.floor(random() * 3);
    const top = h + 4;
    if (style === 0) {
      box(0, top, -d * .22, w * .75, 1, 40, ink);
      if (detailed) {
        box(-6, top + 1, -d * .22 - 5, w * .49, 1, 6, cover);
        box(-13, top + 1, -d * .22 + 7, w * .39, 1, 3, cover);
        box(0, top, d * .21, 32, 1, 32, tab, Math.PI / 4);
      }
    } else if (style === 1) {
      box(0, top, d * .25, w, 1, d * .25, tab);
      box(4, top, -d * .24, w * .6, 1, 11, ink);
      if (detailed) {
        box(-8, top, -d * .24 + 16, w * .43, 1, 4, ink);
        box(w * .28, top + 1, d * .25, 25, 1, 20, ink);
      }
    } else {
      box(11 - w / 2, top, 0, 9, 1, d, tab);
      box(5, top, -d * .24, w * .6, 1, 14, ink);
      if (detailed) {
        box(-10, top, d * .14, 47, 1, 47, ink, .49);
        box(13, top + 1, d * .21, 39, 1, 39, tab, -.42);
      }
    }
    if (random() < .65) box(w * .23, 2 + h * .6, d / 2 + 5, 11, 1, 20, tab);
  }
}

function spread(
  f: Fittings,
  random: Random,
  detailed: boolean,
  x: number,
  y: number,
  z: number,
  yaw: number,
) {
  const [cover, , tab] = pick(random, editions);
  const box = onDesk(f, x, y, z, yaw + (random() - .5) * .19);
  const fold = 5 + Math.floor(random() * 11);
  const paper = pick(random, pages);
  box(0, 0, 0, 302, 3, 208, cover);
  for (const side of [-1, 1]) {
    const u = side * 75;
    const h = side === 1 ? fold : 20 - fold;
    box(u, 3, 0, 144, h, 202, 0xd2c5ad);
    box(u, h + 3, 0, 142, 2, 200, paper);
    box(u - 14, h + 5, -72, 82, 1, 9, cover);
    const diagram = random() < .45;
    if (diagram) box(u, h + 5, -23, 107, 1, 48, tab);
    for (let row = 0; row < 7; row++) {
      const w = 73 + Math.floor(random() * 38);
      if ((!detailed && row % 2) || (diagram && row < 3)) continue;
      box(u + w / 2 - 55, h + 5, -50 + row * 20, w, 1, 4, 0x887d71);
    }
  }
  box(0, 3, 8, 6, 4, 224, tab);
}

function stationery(
  f: Fittings,
  random: Random,
  detailed: boolean,
  x: number,
  y: number,
  z: number,
  yaw: number,
  pen: boolean,
) {
  const [cloth, ink, pull] = pick(random, editions);
  const box = onDesk(f, x, y, z, yaw + (random() - .5) * .16);
  if (pen) {
    box(0, 0, 0, 141, 11, 11, cloth);
    box(57, 0, 0, 35, 13, 13, ink);
    box(-71, 3, 0, 11, 6, 6, 0x333544);
    if (detailed) box(55, 13, 0, 31, 2, 4, pull);
  } else {
    box(0, 0, 0, 152, 34, 61, cloth);
    box(0, 34, 0, 144, 8, 51, cloth);
    box(0, 42, 0, 137, 3, 6, 0x383842);
    box((random() - .5) * 105, 45, 3, 20, 3, 10, pull);
    if (detailed) {
      box(-35, 11, 31, 39, 14, 2, ink);
      box(0, 6, 0, 154, 3, 63, pull);
    }
  }
}

// Measured clear patches on the 52 desks, common to both LODs and
// both bridge wings. Letters indicate space, not a particular book.
// Corners are aisles (-). O open, L/R left/right, D/E deep/shallow back edge, V vertical strip,
// P pen only. The right edge of the last row's playable desk stays low.
const patches = [
  "-VDOPEO-",
  "VLDRLVDL",
  "VEODPLDV",
  "LPVLVELV",
  "PLDDLEVL",
  "PVLVPLRD",
  "-EDOPVL-",
];

export function schoolDesks(f: Fittings, wing: number, detailed: boolean) {
  const columns = [-3319, -2654, -1527, -861, 861, 1527, 2654, 3319];
  for (const [row, layout] of patches.entries()) {
    const z = -3295 + row * 1092;
    const y = 4503;
    for (const [column, x] of columns.entries()) {
      const slot = layout[column];
      if (slot === "-") continue;
      const random = variantSeed(wing, x, y, z);
      if (slot === "O") {
        if (random() < .55) spread(f, random, detailed, x - 74, y, z - 24, 0);
        else {
          textbooks(
            f,
            random,
            detailed,
            x - 155,
            y,
            z,
            0,
            2 + Math.floor(random() * 3),
          );
        }
        stationery(
          f,
          random,
          detailed,
          x + 140,
          y,
          z + 48,
          Math.PI / 2,
          random() < .55,
        );
      } else if (slot === "L" || slot === "R") {
        const left = slot === "L";
        textbooks(
          f,
          random,
          detailed,
          x + (left ? -195 : 131),
          y,
          z + (left ? -47 : 5),
          0,
          1 + Math.floor(random() * 3),
        );
      } else if (slot === "P" || slot === "V") {
        const pen = slot === "P";
        stationery(
          f,
          random,
          detailed,
          x + (pen ? 289 : 17),
          y,
          z + (pen ? 33 : -20),
          Math.PI / 2,
          pen,
        );
      } else {
        stationery(
          f,
          random,
          detailed,
          x + (slot === "D" ? 107 : 54),
          y,
          z - 162,
          0,
          random() < .3,
        );
      }
    }
  }

  // Face the reader across the shared tables on the first two levels.
  for (const y of [768, 4498]) {
    for (let z = -13347; z <= -9215; z += 1033) {
      for (const s of [-1, 1]) {
        const x = 230 + s * 500;
        const random = variantSeed(wing, x, y, z);
        const yaw = s * Math.PI / 2;
        if (random() < .32) {
          stationery(f, random, detailed, x, y, z, yaw, false);
        } else {
          textbooks(
            f,
            random,
            detailed,
            x,
            y,
            z,
            yaw,
            1 + Math.floor(random() * 2),
          );
        }
      }
    }
  }
  // Paired benches in the two rooms upstairs. Offset from the monitors,
  // keyboards, apparatus and the original stacks in front of each seat.
  for (const y of [8212, 11965, 15695]) {
    const small = y === 8212;
    const rows = small
      ? [-14622, -13076, -11530, -9984, -8438]
      : [-13282, -10669, -8092];
    for (const bay of [0, 11348]) {
      for (const row of rows) {
        for (const s of [-1, 1]) {
          const x = s * (small ? 1893 : 2163);
          const z = row + bay;
          const random = variantSeed(wing, x, y, z);
          const edge = random() < .5 ? -1 : 1;
          const center = x + edge * (small ? 966 : 1095);
          const depth = z + (small ? (random() - .5) * 200 : 100);
          if (small && random() < .34) {
            spread(f, random, detailed, center, y, depth, 0);
          } else {
            textbooks(
              f,
              random,
              detailed,
              center,
              y,
              depth,
              0,
              1 + Math.floor(random() * 3),
            );
          }
          if (random() < .62) {
            stationery(
              f,
              random,
              detailed,
              x - edge * (small ? 966 : 1095),
              y,
              z + 110,
              0,
              random() < .35,
            );
          }
        }
      }
    }
  }
}

export function readingTable(f: Fittings, z: number, detailed: boolean) {
  for (const x of [6057, 7426, 8795]) {
    for (const s of [-1, 1]) {
      const random = variantSeed(3, x, z, s);
      const yaw = s === 1 ? 0 : Math.PI;
      // Five unoccupied places have no imported spread. One is playable.
      const empty = s === 1
        ? (x === 7426 && z !== 12328) || (x === 8795 && z === 3249)
        : x !== 7426 && z === 12328;
      if (empty) spread(f, random, detailed, x, 782, z + s * 419, yaw);
      const edge = x + s * 495;
      const depth = z + s * (412 + random() * 83);
      if (random() < .46) {
        stationery(
          f,
          random,
          detailed,
          edge,
          782,
          depth,
          yaw + Math.PI / 2,
          random() < .4,
        );
      } else {
        textbooks(
          f,
          random,
          detailed,
          edge,
          782,
          depth,
          yaw,
          1 + Math.floor(random() * 3),
        );
      }
    }
  }
}
