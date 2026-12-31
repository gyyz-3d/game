import { type Group, Mesh } from "three";
import { variantSeed } from "./prop-seed";
import type { Fittings } from "./room-furnishings";

// The printed headers belong to the room, including the two runs flanking
// the fridge. Centres in mm, facing along ±X or towards +Z on the back wall.
type Section = "chips" | "bread" | "drinks" | "cookies";
type Rack = [x: number, z: number, facing: number, section: Section];
const racks: Rack[] = [
  [-4855, -4360, 1, "drinks"],
  [-4855, -6534, 1, "bread"],
  [-2111, -3523, -1, "bread"],
  [-2111, -5711, -1, "cookies"],
  [-1433, -3523, 1, "chips"],
  [-1433, -5711, 1, "bread"],
  [1433, -3523, -1, "bread"],
  [1433, -5711, -1, "cookies"],
  [2111, -3523, 1, "chips"],
  [2111, -5711, 1, "bread"],
  [4855, -4360, -1, "drinks"],
  [4855, -6534, -1, "bread"],
  [-3541, -8755, 0, "chips"],
  [3866, -8756, 0, "drinks"],
];

const envelopes = racks.map(([x, z, side]) => ({
  x,
  z,
  halfX: side ? 117 : 995,
  halfZ: side ? 995 : 117,
}));

// Only the stock, including its printed fronts, lies inside these volumes.
// The shelf boards end at 133 + 312n mm and the stock starts 1 mm above.
// Compact the local shell index before upload. Geometry, not room identity,
// changes when Interior.refresh swaps tiers.
function clearStock(root: Group) {
  const shell = root.getObjectByName("shell");
  if (!(shell instanceof Mesh)) return false;
  const g = shell.geometry;
  if (g.userData.stockCleared) return true;
  const p = g.getAttribute("position");
  const index = g.index;
  if (!index) return false;
  const goods = new Uint8Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const y = Math.round(p.getY(i) * 1000) - 134;
    if (y < 0 || y >= 5 * 312 || y % 312 > 245) continue;
    const x = p.getX(i) * 1000, z = p.getZ(i) * 1000;
    for (const v of envelopes) {
      if (Math.abs(x - v.x) < v.halfX && Math.abs(z - v.z) < v.halfZ) {
        goods[i] = 1;
        break;
      }
    }
  }
  const a = index.array;
  let kept = 0;
  for (let i = 0; i < a.length; i += 3) {
    if (goods[a[i]] && goods[a[i + 1]] && goods[a[i + 2]]) continue;
    a[kept++] = a[i];
    a[kept++] = a[i + 1];
    a[kept++] = a[i + 2];
  }
  if (kept === a.length) return false;
  g.setDrawRange(0, kept);
  index.needsUpdate = true;
  g.userData.stockCleared = true;
  return true;
}

const cream = 0xffefca, cocoa = 0x713c2d, foil = 0xd2dbd9;
const assortments = {
  chips: {
    colors: [0xd85c34, 0x458952, 0xe9ab29, 0xb64138, 0x308298],
    packs: ["bag", "bag", "tube"],
  },
  bread: {
    colors: [0x99503b, 0x498784, 0xbd753f, 0x9c404b, 0x637c9f],
    packs: ["loaf", "roll", "bun"],
  },
  drinks: {
    colors: [0x368598, 0x7c9540, 0xe69928, 0xab5161, 0x27867b],
    packs: ["bottle", "carton", "juice"],
  },
  cookies: {
    colors: [0x415681, 0xcd8238, 0xad4432, 0x32655c, 0x79516f],
    packs: ["wafer", "box", "box"],
  },
} as const;

export function stockStore(f: Fittings, detailed: boolean, root: Group) {
  if (!clearStock(root)) return;
  for (const rack of racks) {
    const [cx, cz, side, section] = rack;
    const { colors, packs } = assortments[section];
    const yaw = side * Math.PI / 2;
    const phase = Math.floor(variantSeed(cx, cz)() * packs.length);
    for (let level = 0; level < 5; level++) {
      // Match the GLB board tops, quantised at 1/1024 metre.
      const y = Math.round((133 + 312 * level) * 1.024) / 1.024;
      const row = variantSeed(cx, cz, level);
      const first = Math.floor(row() * colors.length);
      // Keep each flavour together. An occasional missing facing reveals
      // part of the shelf, with the other columns unchanged across tiers.
      for (let bay = 0; bay < 3; bay++) {
        const rand = variantSeed(cx, cz, level, bay);
        const pack =
          packs[(phase + level + (bay === 2 ? 1 : 0)) % packs.length];
        const ink = colors[(first + bay * 2) % colors.length];
        const count = pack === "bottle" || pack === "tube"
          ? 5
          : pack === "juice" || pack === "box"
          ? 4
          : 3;
        const gap = rand() < .19 ? Math.floor(rand() * count) : -1;
        const pitch = 636 / count;
        if (detailed) {
          // Match the flavour to a narrow tab on the existing price card.
          const tab = (bay - 1) * 652 - 60;
          f.box(
            cx + (side ? side * 138 : tab),
            y - 32,
            cz + (side ? -side * tab : 138),
            36,
            26,
            3,
            ink,
            yaw,
          );
        }
        const height = 183 + Math.floor(rand() * 36);
        for (let i = 0; i < count; i++) {
          if (i === gap) continue;
          const jitter = variantSeed(cx, cz, level, bay, i);
          const u = (bay - 1) * 652 + (i - (count - 1) / 2) * pitch;
          const front = 93 - jitter() * 13;
          packageAt(f, detailed, rack, y, u, front, pack, ink, height);
        }
      }
    }
  }
}

function packageAt(
  f: Fittings,
  detailed: boolean,
  [cx, cz, side]: Rack,
  y: number,
  u: number,
  front: number,
  pack: typeof assortments[Section]["packs"][number],
  ink: number,
  height: number,
) {
  const yaw = side * Math.PI / 2;
  // Local right, height above board, depth measured back from
  // the aligned fronts. The same silhouettes face all three aisles.
  const part = (
    right: number,
    up: number,
    back: number,
    w: number,
    h: number,
    d: number,
    color: number,
    tilt = 0,
    round = false,
  ) => {
    const a = u + right, b = front - back;
    const x = cx + (side ? side * b : a);
    const z = cz + (side ? -side * a : b);
    (round ? f.tube : f.box)(x, y + up, z, w, h, d, color, yaw, tilt);
  };
  const body = (w: number, h: number, d: number, color: number) =>
    part(0, h / 2, d / 2, w, h, d, color);
  const label = (
    up: number,
    w: number,
    h: number,
    color: number,
    tilt = 0,
  ) => part(0, up, -1.5, w, h, 3, color, tilt);

  switch (pack) {
    case "bag":
      body(174, height, 90, ink);
      part(0, height + 8, 45, 188, 16, 14, cream);
      label(height * .63, 135, 49, cream, -.12);
      if (detailed) {
        part(0, height * .63, -4, 82, 9, 2, cocoa, -.12);
        part(20, 44, -2, 64, 27, 4, 0xffce5c, .29);
        part(-17, 40, -6, 58, 23, 4, 0xffe29b, -.31);
      }
      break;
    case "tube":
    case "bottle": {
      const bottle = pack === "bottle";
      const d = bottle ? 86 : 102;
      const h = bottle ? height - 26 : height;
      part(0, h / 2, d / 2, d, h, d, ink, 0, true);
      const lid = bottle ? 42 : d + 3;
      part(
        0,
        h + 8,
        d / 2,
        lid,
        16,
        lid,
        bottle ? cream : foil,
        0,
        true,
      );
      if (detailed) {
        part(0, h * .54, d / 2, d + 2, 54, d + 2, cream, 0, true);
        label(h * .54, 34, 23, ink, .22);
      }
      break;
    }
    case "carton":
    case "juice": {
      const tall = pack === "carton";
      const h = tall ? height : height - 45;
      const w = tall ? 147 : 113;
      body(w, h, 106, cream);
      label(h * .36, w - 1, h * .72, ink);
      if (tall) part(0, h + 9, 53, w, 18, 18, ink);
      else part(w * .32, h + 6, 38, 32, 12, 32, ink);
      if (detailed) {
        part(-7, h * .36, -5, 43, 43, 4, 0xffcb58, .65);
        // Leave a gap between the tilted leaf and fruit on the same plane.
        part(16, h * .36 + 34, -5, 28, 10, 4, 0x4c7131, .44);
      }
      break;
    }
    case "loaf":
      body(165, height - 34, 168, 0xdfa058);
      part(0, height - 23, 84, 82, 22, 52, ink);
      part(0, height - 1, 84, 124, 22, 90, cream);
      label(79, 133, 61, cream);
      if (detailed) part(0, 79, -5, 108, 25, 4, ink);
      break;
    case "roll":
    case "bun": {
      const roll = pack === "roll";
      const h = roll ? 98 : 134;
      if (roll) {
        part(0, h / 2, 79, h, 182, 158, 0xba753e, Math.PI / 2, true);
        label(h / 2, 77, 29, ink);
      } else {
        body(182, h, 158, 0xe4a451);
        label(h / 2, 182, 47, ink);
        if (detailed) part(0, h + 1, 79, 182, 2, 35, ink);
      }
      if (detailed) part(0, h / 2, -5, 30, 19, 4, cream);
      break;
    }
    case "wafer":
      for (let j = 0; j < 3; j++) {
        part(0, 28 + j * 56, 86, 184, 56, 172, j === 1 ? cream : ink);
        if (detailed) part(-46, 28 + j * 56, -2, 39, 49, 4, 0xe1ae58);
      }
      break;
    case "box":
      body(134, height, 115, ink);
      label(height * .65, 112, 42, cream);
      if (detailed) {
        label(49, 53, 53, 0xe6b462, .26);
        part(0, 49, -5, 38, 38, 4, cocoa, .26);
      }
      break;
  }
}
