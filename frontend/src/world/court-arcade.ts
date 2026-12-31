import type { Trim } from "./facade-trim";
import { variantSeed } from "./prop-seed";

// Illustrative fittings. Use the courtyard club colours, with dark enamel
// for the rims and cream paper against the blue lockers.
const ink = 0x213952, brass = 0xe4ae58, paper = 0xfff1d3, steel = 0x788c99;
const red = 0xd55343, blue = 0x376999, teal = 0x257482;
const accents = [red, teal, 0xdf913c], covers = [blue, red, teal, brass];
const bay = 5.5625, sides = [-1, 1];

function strip(
  t: Trim,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  colour: number,
) {
  t.fold(x, y, width, [[-height / 2, z, colour], [height / 2, z, colour]]);
}

function disc(
  t: Trim,
  x: number,
  y: number,
  z: number,
  radius: number,
  colour: number,
  n: number,
) {
  const ring: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const angle = i * Math.PI * 2 / n;
    ring.push([x + radius * Math.cos(angle), y + radius * Math.sin(angle)]);
  }
  t.panel(z, colour, ...ring);
}

// Three original prints per display. The same silhouettes survive a tier
// swap, with small details reserved for the high model.
function print(
  t: Trim,
  x: number,
  y: number,
  z: number,
  w: number,
  key: number,
  high: boolean,
) {
  const flip = key % 2 ? 1 : -1;
  const p = (
    u: number,
    v: number,
  ): [number, number] => [x + flip * u * w, y + v * w];
  const theme = key % 3;
  const sky = [0xf3bb6c, 0x243966, 0x278589][theme];
  strip(t, x, y, z, w, 1.42 * w, paper);
  strip(t, x, y + w * .09, z + .005, .88 * w, w * 1.1, sky);
  const dot = (u: number, v: number, r: number, tone: number) =>
    disc(t, ...p(u, v), z + .01, w * r, tone, high ? 16 : 8);
  if (theme === 0) {
    dot(.21, .38, .13, paper);
    t.panel(
      z + .015,
      teal,
      p(-.44, -.46),
      p(-.44, .08),
      p(-.19, .37),
      p(.44, -.46),
    );
    t.panel(
      z + .02,
      ink,
      p(-.44, -.46),
      p(.22, .11),
      p(.44, -.12),
      p(.44, -.46),
    );
    if (high) strip(t, x, y - w * .389, z + .025, w * .88, w * .085, 0x79bdcb);
  } else if (theme === 1) {
    // Planet and orbit.
    dot(-.02, .1, .245, 0xf48958);
    dot(.26, .465, .064, brass);
    t.panel(
      z + .015,
      paper,
      p(-.406, -.086),
      p(.35, .20),
      p(.385, .278),
      p(-.378, -.014),
    );
    for (const [u, v] of [[-.29, .414], [.245, -.206]]) {
      strip(t, ...p(u, v), z + .012, w * .024, w * .144, paper);
      strip(t, ...p(u, v), z + .014, w * .116, w * .024, paper);
    }
  } else {
    // Open book, sun and two fanned leaves.
    dot(0, .32, .167, brass);
    for (const side of sides) {
      const u = .371 * side;
      t.panel(z + .013, ink, p(0, -.35), p(u, -.24), p(u, .078), p(0, -.02));
      t.panel(
        z + .017,
        side > 0 ? paper : 0xf9d4a3,
        p(0, -.274),
        p(.9 * u, -.177),
        p(.9 * u, .165),
        p(0, .023),
      );
      if (high) {
        for (const h of [-.042, -.1, -.158]) {
          t.panel(
            z + .021,
            teal,
            p(u * .16, h),
            p(u * .74, h + .068),
            p(u * .74, h + .084),
            p(u * .16, h + .016),
          );
        }
      }
    }
  }
  strip(t, x - w * .166, y - .58 * w, z + .005, .53 * w, .062 * w, ink);
  if (high) {
    strip(t, x + w * .32, y - .58 * w, z + .005, .21 * w, .062 * w, red);
  }
}

function clock(t: Trim, high: boolean) {
  // Raised hands share the wall mesh and follow campus time.
  const y = 3.25, n = high ? 36 : 16;
  t.beam(0, y, -4.8, .86, .86, .073, ink, .027, steel);
  disc(t, 0, y, -4.718, .389, brass, n);
  disc(t, 0, y, -4.71, .357, paper, n);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    const p = (r: number, s: number): [number, number] => [
      Math.cos(a) * r - Math.sin(a) * s,
      y + Math.sin(a) * r + Math.cos(a) * s,
    ];
    const r = i % 3 ? .289 : .253;
    t.panel(
      -4.703,
      ink,
      p(r, -.013),
      p(.326, -.013),
      p(.326, .013),
      p(r, .013),
    );
  }
  t.hands(y, -4.696, ink);
  disc(t, 0, y, -4.684, .034, red, 8);
}

function bulletin(t: Trim, court: number, side: number, high: boolean) {
  const accent = accents[court];
  t.beam(0, 1.92, -4.8, 3.62, 1.56, .057, ink, .025, steel);
  strip(t, 0, 1.92, -4.735, 3.48, 1.42, 0xaa7049);
  t.beam(0, 2.61, -4.74, 3.52, .095, .048, brass, .01, accent);
  t.beam(0, 1.218, -4.74, 3.52, .064, .074, steel, .01, ink);
  print(t, -1.197, 1.906, -4.724, .835, court + (side > 0 ? 3 : 0), high);
  for (let j = 0; j < 6; j++) {
    const random = variantSeed(court, side, j, 81);
    const x = -.355 + (j % 3) * .815 + random() * .055;
    const y = (j < 3 ? 2.196 : 1.576) + random() * .04;
    const colour = covers[Math.floor(random() * covers.length)];
    const width = .61 + random() * .107;
    // Fold the lower edge away from the backing. The contrasting strips
    // suggest headings and type at walking distance without false text.
    t.fold(x, y, width, [
      [-.266, -4.696, 0xf5d6ac],
      [-.202, -4.723, paper],
      [.263, -4.723, paper],
    ]);
    strip(t, x, y + .138, -4.716, width - .087, .093, colour);
    for (let i = 0; i < (high ? 5 : 3); i++) {
      const w = (width - .105) * (.56 + .44 * random());
      strip(
        t,
        x + (w - width + .105) / 2,
        y + .023 - .05 * i,
        -4.715,
        w,
        .018,
        steel,
      );
    }
    if (high) disc(t, x, y + .223, -4.707, .023, accent, 8);
  }
  if (side > 0) clock(t, high);
  for (const s of sides) {
    const x = s * 2.772;
    t.beam(x, 1.94, -4.8, 1.07, 1.476, .05, ink, .014, steel);
    print(
      t,
      x,
      1.94,
      -4.74,
      .975,
      court + (side > 0 ? 3 : 0) + (s > 0 ? 1 : 2),
      high,
    );
    if (high) t.beam(x, 2.67, -4.8, 1.128, .056, .103, brass, .01, ink);
  }
}

function luminaire(
  t: Trim,
  x: number,
  ceiling: number,
  z: number,
  high: boolean,
) {
  // high_courts.arcade already supplies the tray, conduits and tubes.
  // Seat the luminous faces below those tubes; medium gets its own tray.
  if (!high) {
    t.fold(x, ceiling, 1.46, [
      [0, z - .185, steel],
      [-.086, z - .185, ink],
      [-.086, z + .185, ink],
      [0, z + .185, steel],
    ]);
    for (const s of sides) {
      t.web(x + s * .73, ceiling - .086, z - .185, .086, .37, steel);
    }
  }
  for (const s of sides) {
    const v = z + s * .081, y = ceiling - .133;
    const glow = 0xfff2d2;
    if (!high) {
      t.fold(x, y, 1.288, [
        [.047, v - .046, glow],
        [0, v - .046, glow],
        [0, v + .046, glow],
        [.047, v + .046, glow],
      ]);
    } else {
      t.fold(x, y, 1.288, [[0, v - .046, glow], [0, v + .046, glow]]);
      strip(t, x + s * .67, ceiling - .106, z - .151, .065, .067, steel);
      t.beam(
        x + s * .67,
        ceiling - .106,
        z - .151,
        .065,
        .067,
        .302,
        ink,
        .012,
        steel,
      );
    }
  }
}

export function arcade(t: Trim, court: number, row: number, high: boolean) {
  const north = row === 0, ceiling = north ? 3.64 : 5.08;
  for (let j = north ? -4 : -1; j < (north ? 4 : 1); j++) {
    for (const z of [-1.37, 3.21]) {
      luminaire(t, (j + .5) * bay, ceiling, z, high);
    }
  }
  if (!north) {
    for (const side of sides) {
      bulletin(t.wing(.92, side, true), court, side, high);
    }
    return;
  }
  // Only mount prints on the existing 480 mm piers, inside the footprint
  // of the stone shoes. Both directions of approach get a clear view.
  for (const side of sides) {
    const face = t.wing(0, side);
    for (let j = -3; j <= 3; j++) {
      const z = (j % 2 ? 5.05 : -3.25) * side + .24;
      const key = Math.floor(variantSeed(court, side, j, 42)() * 6);
      face.beam(j * bay, 1.989, z, .438, .743, .026, ink, .009, steel);
      print(face, j * bay, 1.995, z + .032, .375, key, high);
      face.beam(j * bay, 2.373, z, .454, .05, .052, accents[court], .006, ink);
    }
  }
}

// Four different floor numerals on the columns above the rail, always
// above the planting. The short stripe identifies the courtyard.
function marker(
  t: Trim,
  x: number,
  y: number,
  z: number,
  level: number,
  court: number,
) {
  t.beam(x, y, z, .405, .618, .043, ink, .012, steel);
  strip(t, x, y - .249, z + .049, .363, .066, accents[court]);
  const digit = ["abdeg", "abcdg", "bcfg", "acdfg"][level - 1];
  for (const [i, seg] of [..."abcdefg"].entries()) {
    if (!digit.includes(seg)) continue;
    const vertical = i % 3 !== 0;
    strip(
      t,
      x + (vertical ? i < 3 ? .094 : -.094 : 0),
      y + [.228, .137, -.045, -.136, -.045, .137, .046][i],
      z + .05,
      vertical ? .042 : .224,
      vertical ? .139 : .043,
      paper,
    );
  }
}

function files(
  t: Trim,
  x: number,
  y: number,
  random: () => number,
  high: boolean,
) {
  // Magazine files rest on the metal cabinet. Each has an index pocket
  // and a finger hole on its exposed spine.
  const count = 3 + Math.floor(random() * 4);
  for (let i = 0; i < count; i++) {
    const u = x + i * .134;
    const h = .325 + random() * .071;
    const tint = covers[Math.floor(random() * 4)];
    t.fold(u, y, .128, [
      [0, -2.056, ink],
      [h, -2.056, tint],
      [h, -2.349, paper],
    ]);
    strip(t, u, y + h - .113, -2.05, .087, .128, paper);
    if (high) {
      strip(t, u, y + h - .089, -2.044, .06, .02, ink);
      disc(t, u, y + .069, -2.049, .023, ink, 6);
    }
    if (i === 0) t.web(u - .064, y, -2.349, h, .293, tint);
    if (high || i === count - 1) t.web(u + .064, y, -2.349, h, .293, tint);
  }
}

function exerciseBooks(
  t: Trim,
  x: number,
  y: number,
  random: () => number,
  high: boolean,
) {
  const count = 3 + Math.floor(random() * 3);
  for (let i = 0; i < count; i++) {
    const u = x + random() * .056, w = .321 + random() * .043;
    const h = .039 + random() * .016;
    const tint = covers[Math.floor(random() * 4)];
    const z = -2.04 - random() * .048;
    t.fold(u, y, w, [[0, z, ink], [h, z, tint], [h, z - .253, tint]]);
    for (const s of sides) t.web(u + s * w / 2, y, z - .253, h, .253, paper);
    if (high) strip(t, u - w * .27, y + h * .48, z + .005, .074, .018, paper);
    y += h;
  }
}

export function schoolGallery(
  t: Trim,
  court: number,
  row: number,
  level: number,
  floor: number,
  high: boolean,
) {
  const z = row === 0 ? 2.48 : 1.15;
  for (const s of sides) {
    marker(t, s * bay, floor + 2.112, z, level, court);
    const x = s * bay * 3;
    const key = Math.floor(variantSeed(court, row, level, s, 77)() * 6);
    t.beam(x, floor + 2.106, z, .407, .624, .024, ink, .009, steel);
    print(t, x, floor + 2.106, z + .029, .354, key, high);
  }
  // Match yard_gallery._balcony. No cabinets on the top floor.
  if (level === 4) return;
  const banks = level % 2 ? [-18.05, 3.61, 18.05] : [-10.83, -3.61, 10.83];
  for (const [i, bank] of banks.entries()) {
    const random = variantSeed(court, row, level, i, 91);
    const x = bank - 2.34 + random() * 3.85;
    files(t, x, floor + 1.835, random, high);
    if (random() < .65) {
      const offset = (x < bank - .4 ? 1 : -1) * (1.1 + random());
      exerciseBooks(t, bank + offset, floor + 1.835, random, high);
    }
    // Small magnetic snapshots stay below the vents and left of the
    // latch. Leave occasional doors bare rather than filling a grid.
    for (let j = -2; j <= 2; j++) {
      if (random() < .58) continue;
      const u = bank + j * 1.12 + random() * .24 - .26;
      const y = floor + 1.437;
      const colour = covers[Math.floor(random() * 4)];
      strip(t, u, y, -1.931, .198, .266, paper);
      strip(t, u, y + .014, -1.924, .161, .183, colour);
      if (high) {
        t.panel(-1.918, ink, [u - .077, y - .077], [u + .021, y + .033], [
          u + .077,
          y - .077,
        ]);
        disc(t, u, y + .117, -1.912, .026, brass, 6);
      }
    }
  }
}
