import type { Group, Mesh } from "three";
import { ingredient, menu } from "./dining-menu";
import { variantSeed } from "./prop-seed";
import type { Fittings } from "./room-furnishings";
import { occupants } from "./room-people-data";

// Both 4210 shells have the same table accessories and bain-marie inserts.
// Clear only these two layers of the indexed shell, before the first upload.
// Leave the original steel pans, printed menus, glass and physics untouched.
function clearMeals(root: Group) {
  const shell = root.getObjectByName("shell") as Mesh | undefined;
  if (!shell?.isMesh) return;
  const g = shell.geometry;
  const index = g.index;
  if (!index || g.userData.mealsCleared) return;
  const p = g.getAttribute("position");
  const food = new Uint8Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const y = Math.round(p.getY(i) * 1000);
    if (y < 794 || y > 1140) continue;
    const x = Math.round(p.getX(i) * 1000);
    const z = Math.round(p.getZ(i) * 1000);
    if (
      y <= 970 && x > -12610 && x < 7960 && z < -3800 && z > -17760
    ) food[i] = 1;
    if (
      y >= 1025 && x > 9850 && x < 10725 && z < -3370 && z > -18240
    ) {
      // The pan rim ends at 1043 mm. Some baked food extends below it.
      if (
        y === 1043 && (x === 9859 || x === 10276 || x === 10295 || x === 10712)
      ) continue;
      food[i] = 1;
    }
  }
  const a = index.array;
  let kept = 0;
  for (let i = 0; i < a.length; i += 3) {
    if (food[a[i]] && food[a[i + 1]] && food[a[i + 2]]) continue;
    a[kept++] = a[i];
    a[kept++] = a[i + 1];
    a[kept++] = a[i + 2];
  }
  g.setDrawRange(0, kept);
  index.needsUpdate = true;
  g.userData.mealsCleared = true;
}

// Broth, main ingredient, vegetable, garnish. The same ingredients recur
// in smaller portions on the pass and in the students' lunch bowls.
const recipes = [
  ...menu.map(({ recipe }) => recipe),
  [0xb87521, 0xffce58, 0xf8e68a, 0xb7361b], // shredded potato
];
const porcelain = 0xfff5dc, steel = 0xc0d2cf, chili = 0x9e2815;
const enamel = [0x346b87, 0x32877c, 0xb25138, 0x36566e];

// GLB points are quantised to 1/1024 m. Snap the contacts to the mesh
// even on the transparent pass, where a small gap shows up from below.
const tableTop = 812 * 1000 / 1024;
const panTop = 1068 * 1000 / 1024;
const passTop = 1295 * 1000 / 1024;

function pans(f: Fittings, z: number, bay: number, detailed: boolean) {
  for (const [row, x] of [10068, 10503].entries()) {
    for (let slot = 0; slot < 6; slot++) {
      const center = z + (slot - 2.5) * 454;
      // Repeat each window's featured dish behind its plate. Alternate
      // side dishes at the ends of the pan run.
      const dish = slot === 2 || slot === 3
        ? bay
        : (slot + bay * 2 + row * 3) % recipes.length;
      const recipe = recipes[dish];
      const random = variantSeed(x, center);
      f.box(x, panTop + 4, center, 366, 8, 390, recipe[0]);
      // Stagger the cuts. Separate the garnish sequence from the main
      // ingredients so the same serving survives a detail change.
      const garnish = variantSeed(x, center, 1);
      for (let k = 0; k < 16; k++) {
        const dx = (k % 4 - 1.5) * 83 + (random() - .5) * 15;
        const dz = ((k >> 2) - 1.5) * 87 + (random() - .5) * 16;
        const h = 16 + random() * 21 + (Math.abs(dx) < 80 ? 10 : 0);
        const yaw = random() * Math.PI;
        const color = random() < .35 ? recipe[2] : recipe[1];
        const long = dish === 3 || dish === 5;
        const w = long ? 96 : 59 + random() * 15;
        const d = long ? 27 : 52;
        // Carrot coins, tomato slices and garlic-topped leaves break up
        // the square tofu and pork cuts in the neighbouring trays.
        const round = (dish === 0 || dish === 2 || dish === 3) && k % 3 === 0;
        const shape = round ? f.tube : f.box;
        shape(x + dx, panTop + 8 + h / 2, center + dz, w, h, d, color, yaw);
        if (detailed && k % 2 === 0) {
          f.box(
            x + dx,
            panTop + 13 + h,
            center + dz,
            30,
            10,
            12,
            recipe[3],
            garnish() * Math.PI,
          );
        }
      }
    }
  }
}

function lunch(
  f: Fittings,
  detailed: boolean,
  x: number,
  y: number,
  z: number,
  facing: number,
  dish: number,
) {
  // Rotate the whole place setting towards its diner, or along the pass.
  const cos = Math.cos(facing), sin = Math.sin(facing);
  const part = (
    shape: Fittings["tube"],
    u: number,
    h: number,
    v: number,
    w: number,
    t: number,
    d: number,
    color: number,
    angle = 0,
  ) =>
    shape(
      x + u * cos + v * sin,
      y + h,
      z - u * sin + v * cos,
      w,
      t,
      d,
      color,
      facing + angle,
    );
  const disc = (
    u: number,
    h: number,
    v: number,
    w: number,
    t: number,
    c: number,
  ) => part(f.tube, u, h, v, w, t, w, c);
  const random = variantSeed(x, z);
  const display = y === passTop;
  const rim = display ? 0x2c6d86 : enamel[Math.floor(random() * enamel.length)];
  const recipe = recipes[dish];
  part(f.box, 0, 6, 0, 416, 12, 264, 0x526c79);
  part(f.box, 0, 14, 0, 410, 4, 258, steel);
  part(f.box, 0, 17, 0, 398, 2, 246, 0x91a7a6);
  for (const a of [163, 176]) {
    part(f.box, a, 21, 0, 6, 6, 220, 0x70371f);
    if (detailed) part(f.box, a, 25, 87, 6, 2, 11, 0xe3b54a);
  }
  if (display) {
    part(f.box, -191, 23, 10, 13, 10, 145, porcelain);
    part(f.tube, -184, 25, -66, 34, 14, 52, porcelain);
  }
  // Flared soup bowl, contrasting foot and rolled lip.
  disc(-89, 32, 0, 139, 28, rim);
  disc(-89, 65, 0, 171, 38, porcelain);
  disc(-89, 89, 0, 186, 10, rim);
  disc(-89, 96, 0, 167, 4, recipe[0]);
  for (let i = 0; i < (display ? 16 : 10); i++) {
    if (display) {
      const { x, z, cube, color, depth } = ingredient(dish, i);
      part(
        cube ? f.box : f.tube,
        x * 1000,
        107,
        z * 1000,
        34,
        18,
        cube ? 32 : depth * 2000,
        color,
      );
      if (i % 2) part(f.tube, x * 1000, 118, z * 1000, 15, 4, 10, recipe[3]);
      continue;
    }
    const a = i * 2.4;
    const r = Math.sqrt(i) * 19;
    const u = -89 + r * Math.cos(a), v = r * Math.sin(a);
    const h = 9 + random() * 12;
    const color = recipe[1 + i % 2];
    const slice = i === 0 || (dish !== 4 && i % 3 === 0);
    part(
      slice ? f.tube : f.box,
      u,
      98 + h / 2,
      v,
      34,
      h,
      dish === 5 ? 13 : 24,
      color,
      a,
    );
    if (detailed && i % 3 === 0) {
      part(f.box, u, 100 + h, v, 14, 4, 7, recipe[3], a + .7);
    }
  }
  // Rice with an egg or sesame, plus a separate bowl of red dipping oil.
  disc(79, 40, -48, 106, 44, display ? porcelain : rim);
  disc(79, 67, -48, 124, 10, display ? 0x237569 : porcelain);
  disc(79, 78, -48, 112, 12, 0xfff8df);
  disc(79, 89, -48, 87, 10, 0xfffdf1);
  if (!display && random() < .55) {
    disc(79, 98, -48, 71, 8, porcelain);
    disc(75, 108, -47, 38, 12, 0xffaa16);
  } else if (detailed) {
    for (let i = 0; i < 8; i++) {
      part(
        f.box,
        79 + Math.sin(i * 2.4) * i * 4,
        95,
        -48 + Math.cos(i * 2.4) * i * 4,
        7,
        2,
        3,
        0x70432a,
        i,
      );
    }
  }
  disc(68, 33, 66, 80, 30, display ? 0xa55232 : porcelain);
  disc(68, 50, 66, 68, 4, chili);
  if (detailed) {
    for (let i = 0; i < 5; i++) {
      part(
        f.box,
        68 + Math.sin(i * 2.4) * 18,
        54,
        66 + Math.cos(i * 2.4) * 18,
        11,
        4,
        6,
        i % 2 ? 0x8bc13e : 0xffbf77,
        i,
      );
    }
  }
}

function caddy(f: Fittings, x: number, z: number, detailed: boolean) {
  const rim = enamel[Math.floor(variantSeed(x, z)() * enamel.length)];
  f.box(x, (tableTop + 809) / 2, z, 198, 809 - tableTop, 185, rim);
  f.box(x, 818, z, 187, 18, 175, steel);
  f.tube(x + 39, 890, z, 86, 126, 86, 0x718d96);
  if (detailed) f.tube(x + 39, 958, z, 92, 10, 92, steel);
  f.tube(x + 39, detailed ? 965 : 955, z, 75, 4, 75, 0x294048);
  for (let k = -3; k <= 3; k++) {
    const h = 89 + (k % 3) * 8;
    const tilt = -k * .046;
    const rise = h / 2 * Math.cos(tilt) + 3 * Math.abs(Math.sin(tilt));
    f.box(
      x + 39 + k * 9 - h / 2 * Math.sin(tilt),
      (detailed ? 967 : 957) + rise,
      z + (k % 3) * 10,
      6,
      h,
      6,
      k % 2 ? 0xb5824c : 0xe0b374,
      0,
      tilt,
    );
  }
  f.tube(x - 51, 868, z, 71, 82, 71, 0x8c452c);
  f.tube(x - 51, 915, z, 76, 12, 76, porcelain);
  if (detailed) f.tube(x - 51, 929, z, 20, 16, 20, chili);
}

export function furnishDining(
  f: Fittings,
  detailed: boolean,
  root: Group,
): void {
  clearMeals(root);
  if (detailed) {
    f.joints(-14400, 0, -19900, 27600, 19800, 800, 0x898b86);
    f.joints(-14400, 3910, -19900, 27600, 19800, 1200, 0xc5c8c3, 15);
  }
  for (const [i, item] of menu.entries()) {
    const z = Math.round(item.z * 1000);
    pans(f, z, i, detailed);
    // The pass has a glass top, with stacked bowls at one end and a
    // register at the other. Keep the order point directly in front.
    lunch(f, detailed, 9880, passTop, z, -Math.PI / 2, i);
  }
  const rows = [-4212, -6847, -9487, -12117, -14756, -17390];
  for (
    const [i, center] of [-11708, -8978, -6316, -3523, -688, 1922, 4841, 7052]
      .entries()
  ) {
    for (const [j, tableZ] of rows.entries()) {
      if ((i === 0 || i === 3 || i === 6) && j !== 0 && j !== 2 && j !== 5) {
        continue;
      }
      if (i === 7 && j !== 5) continue;
      caddy(f, center + 775, tableZ - 145, detailed);
    }
  }
  for (const [x, , z, yaw, , , , seat] of occupants.dining) {
    if (!seat) continue;
    const tx = Math.round(x * 1000),
      tz = Math.round(z * 1000) + (yaw ? 427 : -427);
    const dish = Math.floor(variantSeed(tx, tz, 1)() * recipes.length);
    lunch(f, detailed, tx, tableTop, tz, yaw ? Math.PI : 0, dish);
  }
  // Two additional lunches in the first row, across from playable seats.
  for (const x of [-6736, 4421]) {
    lunch(f, detailed, x, tableTop, -4397, Math.PI, 0);
  }
  // Keep the original tea services on the far half of their tables.
  // In the GLB two of them overlapped the player's descending tray.
  for (
    const [x, z] of [
      [-5873, -4212],
      [-8535, -6847],
      [-8535, -9487],
      [-8535, -14756],
      [-8535, -17390],
      [5285, -9487],
      [5285, -17390],
    ]
  ) {
    f.tube(x, tableTop + 69, z - 131, 99, 138, 99, porcelain);
    f.tube(x, tableTop + 140, z - 131, 87, 4, 87, 0x94511f);
    for (let k = -1; k <= 1; k++) {
      f.box(x - 133, tableTop + 7, z - 131 + k * 21, 123, 14, 18, 0xc79148);
    }
  }
}
