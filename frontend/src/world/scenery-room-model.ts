import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Uint8BufferAttribute,
} from "three";
import { variantSeed } from "./prop-seed";

export type RoomKind = "study" | "class" | "office" | "hall" | "studio";

// One indexed mesh per design. The front is open towards +Z. Coordinates
// are metres from the threshold. Keep this separate from walkable rooms.
const ink = 0x314450, pine = 0x36726b, jade = 0x4d9686;
const maple = 0xd89352, honey = 0xffc77b, trim = 0x995c39;
const paper = 0xfff1ce, chalk = 0xfffae4, coral = 0xe56e54;
const bindings = [0x4f999f, coral, 0xd1ad46, 0x5871a2, 0xf3ddac, jade];

export const layouts = {
  study: [4.84, 3.34, 5.2],
  class: [7.16, 3.42, 7.8],
  office: [3.32, 3.57, 4.96],
  hall: [3.98, 3.49, 8.6],
  studio: [11.92, 3.74, 6.8],
} as const;

export function roomModel(kind: RoomKind, variant: number) {
  const [width, H, D] = layouts[kind], W = width * .5;
  const vertices: number[] = [],
    pigments: number[] = [],
    indices: number[] = [];
  const color = new Color();
  const design = Math.round(width * 100);
  const binding = (roll: () => number) =>
    bindings[Math.floor(roll() * bindings.length)];
  // Small shifts in painted value on each face distinguish wood edges,
  // highlights and the cooler underside without real-time indoor shadows.
  function face(tone: number, gain: number, ...points: number[]) {
    const first = vertices.length / 3;
    color.setHex(tone);
    vertices.push(...points);
    for (let j = 0; j < points.length; j += 3) {
      // Bake the .8 exposure into normalized RGB. The brightest face
      // gain is 1.21, leaving headroom for the light marker in alpha.
      const shade = 204 * gain * (.81 + .19 * Math.min(1, points[j + 1] * 1.6));
      pigments.push(
        color.r * shade,
        color.g * shade,
        color.b * shade,
        tone === 0xfffed0 ? 255 : 0,
      );
    }
    for (let j = 2; j < points.length / 3; j++) {
      indices.push(first, first + j - 1, first + j);
    }
  }
  // Painted details sit on the front face, with no invisible box behind.
  function print(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    tone: number,
  ) {
    const l = x - w / 2, r = x + w / 2, b = y - h / 2, t = y + h / 2;
    face(tone, 1, l, b, z, r, b, z, r, t, z, l, t, z);
  }
  function block(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tone: number,
    bottom = true,
  ) {
    const l = x - w * .5,
      r = x + w * .5,
      b = y - h * .5,
      t = y + h * .5,
      f = z + d * .5,
      k = z - d * .5;
    // Rear faces are never visible through the opening.
    face(tone, .93, l, b, f, r, b, f, r, t, f, l, t, f);
    face(tone, .63, l, b, k, l, b, f, l, t, f, l, t, k);
    face(tone, .74, r, b, f, r, b, k, r, t, k, r, t, f);
    face(tone, 1.15, l, t, f, r, t, f, r, t, k, l, t, k);
    if (bottom) face(tone, .48, l, b, k, r, b, k, r, b, f, l, b, f);
  }
  function painting(x: number, y: number, z: number, w: number, h: number) {
    block(x, y, z, w + .08, h + .08, .046, trim);
    const u = w / 2, b = y - h / 2, f = z + .026;
    face(
      0x77babc,
      1,
      x - u,
      b,
      f,
      x + u,
      b,
      f,
      x + u,
      y + h / 2,
      f,
      x - u,
      y + h / 2,
      f,
    );
    face(
      0xe9b255,
      1,
      x + .17 * w,
      y + .27 * h,
      f + .004,
      x + .27 * w,
      y + .37 * h,
      f + .004,
      x + .37 * w,
      y + .27 * h,
      f + .004,
      x + .27 * w,
      y + .17 * h,
      f + .004,
    );
    face(
      0x327a70,
      1,
      x - u,
      b,
      f + .009,
      x + .36 * w,
      b,
      f + .009,
      x - .11 * w,
      y + .24 * h,
      f + .009,
    );
    face(
      0x84ae68,
      1,
      x + .5 * w,
      b,
      f + .013,
      x - .24 * w,
      b,
      f + .013,
      x + .19 * w,
      y + .07 * h,
      f + .013,
    );
  }
  function plant(x: number, y: number, z: number, s: number) {
    const roll = variantSeed(
      design,
      variant,
      Math.round(x * 100),
      Math.round(z * 100),
    );
    block(x, y + s * .155, z, s * .37, s * .31, s * .34, binding(roll));
    block(x, y + s * .31, z, s * .45, s * .085, s * .41, honey);
    for (let i = -2; i <= 2; i++) {
      const end = x + s * (i * .18 + (roll() - .5) * .1),
        top = y + s * (1.04 + roll() * .22 - .15 * Math.abs(i));
      const mx = (x + end) * .5,
        my = (y + s * .28 + top) * .5,
        front = z + s * (.08 + .06 * i);
      face(
        i % 2 ? 0x449267 : 0x95ba54,
        1,
        x,
        y + s * .31,
        z,
        mx - s * .118,
        my,
        front,
        end,
        top,
        z + .03,
        mx + s * .12,
        my,
        front,
      );
      face(
        0x337152,
        .82,
        x,
        y + s * .31,
        z + .005,
        mx,
        my,
        front + .01,
        end,
        top,
        z + .035,
        mx + s * .12,
        my,
        front + .004,
      );
    }
  }
  function bookcase(x: number, z: number, count: number) {
    const w = .74 * count;
    block(x, 1.09, z, w, 2.18, .28, trim);
    for (let row = 0; row < 5; row++) {
      const y = .15 + row * .395;
      block(x, y, z + .21, w, .047, .25, maple);
      // Group consecutive spines into sets, leaving a few gaps for
      // returning books. Only the open ends need full side faces.
      const roll = variantSeed(design, variant, Math.round(x * 100), row);
      for (let bay = 0; bay < count; bay++) {
        const left = x - w / 2 + .74 * bay;
        for (let i = 0; i < 2; i++) {
          const h = .18 + .15 * roll();
          const n = 3 + Math.floor(roll() * 3);
          const start = left + .043 + .343 * i;
          const span = (.24 + .08 * roll()) / n;
          block(
            start + n * span / 2,
            y + .024 + h / 2,
            z + .216,
            span * n,
            h,
            .15,
            binding(roll),
            false,
          );
          for (let j = 0; j < n; j++) {
            const u = start + (j + .5) * span;
            print(u, y + .024 + h / 2, z + .296, span - .006, h, binding(roll));
            if (roll() > .5) {
              print(u, y + .08, z + .301, span * .72, .029, paper);
            }
          }
        }
      }
    }
    for (let i = 0; i <= count; i++) {
      block(x - w * .5 + .74 * i, 1.1, z + .23, .05, 2.2, .19, maple);
    }
    block(x, 2.18, z + .06, w + .13, .082, .5, honey);
    plant(x - .17, 2.22, z + .07, .53);
  }
  function stack(
    x: number,
    y: number,
    z: number,
    n: number,
    roll: () => number,
  ) {
    for (let i = 0; i < n; i++) {
      const u = x + (roll() - .5) * .042, v = z + (roll() - .5) * .032;
      const w = .24 + roll() * .055, h = .025 + roll() * .03;
      const cover = binding(roll);
      block(u, y + h / 2, v, w, h, .195, paper, false);
      // The coloured binding is visible below the overhang of the cover.
      if (roll() < .48) print(u, y + h / 2, v + .1, w, h, cover);
      block(u, y + h + .005, v, w + .012, .01, .206, cover, false);
      y += h + .01;
    }
  }

  function workbook(x: number, z: number, cover: number) {
    block(x, .833, z, .383, .016, .248, cover, false);
    // Open pages curl slightly towards the centre seam. A ribbon marker
    // projects from the fore edge, just clear of the writing surface.
    for (const side of [-1, 1]) {
      const u = x + .18 * side, m = x + .054 * side;
      const f = z + .117, k = z - .117;
      face(chalk, 1, x, .849, f, m, .865, f, m, .865, k, x, .849, k);
      face(paper, 1.08, m, .865, f, u, .843, f, u, .843, k, m, .865, k);
      face(paper, .77, x, .843, f, x, .849, f, m, .865, f, u, .843, f);
    }
    block(x, .845, z + .09, .015, .006, .135, coral, false);
    block(x + .139, .859, z, .015, .014, .169, ink, false);
  }

  function flask(x: number, z: number, tone: number) {
    const h = .825 + .238;
    // A faceted metal bottle with a screw cap and a band of bare steel.
    const lid = h + .058;
    const light = [.57, .74, 1.17, .93, .64, .5];
    for (let i = 0; i < 8; i++) {
      const a = (i - 3) * Math.PI / 4, b = a + Math.PI / 4;
      const u = x + .046 * Math.sin(a), v = z + .046 * Math.cos(a);
      const r = x + .046 * Math.sin(b), t = z + .046 * Math.cos(b);
      face(ink, 1, x, lid, z, r, lid, t, u, lid, v);
      if (i >= 6) continue;
      const gain = light[i], neck = h + .018;
      face(tone, gain, u, .825, v, r, .825, t, r, h, t, u, h, v);
      face(chalk, gain, u, h, v, r, h, t, r, neck, t, u, neck, v);
      face(ink, gain, u, neck, v, r, neck, t, r, lid, t, u, lid, v);
    }
  }

  // Braced school desks with curved chair backs, pen trays and notebooks.
  function desk(x: number, z: number, w: number, row: number, col: number) {
    const office = kind === "office";
    const roll = variantSeed(design, variant, row, col);
    const finish = [jade, 0x568292, 0xb87148, 0x4e7e78][variant % 4];
    x += (roll() - .5) * .041;
    const seat = x + (roll() - .5) * .11;
    const chair = z + (roll() - .5) * .094;
    block(x, .69, z, w - .06, .205, .5, trim, false);
    block(x, .755, z, w, .085, .626, maple, false);
    block(x, .806, z, w + .035, .038, .64, honey, false);
    block(x, .59, z + .188, w - .16, .045, .094, ink);
    for (const side of [-1, 1]) {
      const leg = x + side * (w * .5 - .09);
      block(leg, .316, z, .048, .606, .261, finish, false);
      block(leg, .045, z, .061, .055, .487, ink, false);
      block(seat + .172 * side, .244, chair + .532, .041, .46, .043, ink);
      block(seat + .172 * side, .256, chair + .83, .041, .44, .043, ink);
    }
    block(seat, .485, chair + .69, .437, .065, .406, maple);
    const front = chair + .886;
    for (const side of [-1, 1]) {
      block(seat + side * .178, .76, front - .036, .036, .52, .046, finish);
    }
    face(
      finish,
      1,
      seat - .244,
      .876,
      front,
      seat + .244,
      .876,
      front,
      seat + .244,
      1.056,
      front,
      seat + .18,
      1.127,
      front,
      seat,
      1.151,
      front,
      seat - .18,
      1.127,
      front,
      seat - .244,
      1.056,
      front,
    );
    print(seat, 1.047, front + .008, .145, .027, ink);
    // A schoolbag hung on a chair, with webbing, a front pocket and
    // a stitched name patch. Keep the tight study aisles clear.
    if (!office && (row === 0 || kind !== "study") && roll() < .34) {
      const bag = binding(roll);
      for (const side of [-1, 1]) {
        block(seat + side * .098, 1.082, front + .029, .033, .124, .064, ink);
      }
      block(seat, .844, front + .09, .342, .391, .156, bag);
      block(seat, 1.047, front + .09, .272, .052, .134, bag);
      block(seat, .758, front + .185, .287, .158, .06, ink);
      print(seat, .819, front + .219, .269, .014, honey);
      print(seat, .982, front + .172, .093, .044, paper);
    }
    if (office) {
      block(x, .976, z - .12, .046, .29, .052, ink);
      block(x, 1.23, z - .105, .696, .403, .064, ink);
      block(x, 1.23, z - .061, .63, .346, .012, 0x80bac4);
      block(x, .844, z + .198, .469, .033, .127, 0x445564);
      plant(x + .52, .826, z - .069, .38);
      stack(x - .52, .825, z, 4, roll);
      return;
    }
    const side = roll() > .5 ? 1 : -1;
    const bx = x + side * (w / 2 - .204);
    if (roll() < .35) {
      // Upright exercise books between steel bookends.
      const count = 3 + Math.floor(roll() * 3);
      for (let i = 0; i < count; i++) {
        const u = bx + (i - (count - 1) / 2) * .051;
        const h = .22 + roll() * .118;
        block(u, .825 + h / 2, z - .11, .047, h, .194, binding(roll), false);
        print(u, .89, z - .009, .032, .041, paper);
      }
      for (const edge of [-1, 1]) {
        block(
          bx + edge * (count * .0255 + .008),
          .911,
          z - .11,
          .016,
          .172,
          .143,
          ink,
          false,
        );
      }
    } else {
      stack(bx, .825, z - .087, 1 + Math.floor(roll() * 4), roll);
    }
    if (roll() < .68) workbook(x - .055 * side, z + .144, binding(roll));
    const u = x - side * (w / 2 - .135);
    const item = roll();
    if (item < .36) flask(u, z - .089, binding(roll));
    else if (item < .62) {
      block(u, .9, z - .1, .099, .15, .091, binding(roll), false);
      for (let i = 0; i < 3; i++) {
        const h = .082 + roll() * .084;
        block(
          u + (i - 1) * .026,
          .975 + h / 2,
          z - .1,
          .017,
          h,
          .017,
          bindings[i],
          false,
        );
      }
    }
  }
  // Warm plaster, enamel skirting, floorboards and a suspended light grid.
  const panel = [0x589a8c, 0x6398aa, 0x87a58c, 0x628e95][variant % 4];
  block(0, -.044, -D / 2, width, .087, D, 0xd29b68);
  for (let i = 0; i < Math.floor(D / .39); i++) {
    const z = -.19 - i * .39;
    face(
      0xb58255,
      1,
      -W,
      .002,
      z,
      W,
      .002,
      z,
      W,
      .002,
      z - .018,
      -W,
      .002,
      z - .018,
    );
  }
  block(0, H + .04, -D / 2, width, .08, D, 0xf4ead4);
  block(0, H * .5, -D, width, H, .08, 0xffe5b9);
  block(0, .51, -D + .065, width, 1.02, .061, panel);
  block(0, 1.02, -D + .104, width, .051, .103, trim);
  for (const side of [-1, 1]) {
    block(side * W, H * .5, -D / 2, .08, H, D, 0xffeac0);
    block(side * (W - .05), .51, -D / 2, .081, 1.02, D, panel);
    block(side * (W - .106), 1.02, -D / 2, .081, .056, D, honey);
    block(side * (W - .08), H - .102, -D / 2, .148, .19, D, trim);
    for (let j = 1; j < D; j += 1.65) {
      block(side * (W - .064), H * .5, -j, .107, H, .103, maple);
    }
  }
  for (let i = 1; i < D - .25; i += 2.23) {
    block(0, H - .018, -i, width, .057, .092, 0xc4b39b);
    const pairs = Math.floor(width / 2.12);
    for (let j = 0; j < pairs; j++) {
      const x = width * ((j + .5) / pairs - .5);
      for (const side of [-1, 1]) {
        block(x + .38 * side, H - .125, -i, .021, .221, .021, ink);
      }
      block(x, H - .238, -i, 1.14, .065, .277, ink);
      block(x, H - .308, -i, 1.065, .084, .256, 0xfffed0);
      for (const side of [-1, 1]) {
        block(x + side * .548, H - .291, -i, .056, .139, .279, trim);
      }
    }
  }
  if (kind === "hall") {
    block(0, 1.31, -D + .121, 2.53, 2.62, .09, trim);
    for (const side of [-1, 1]) {
      block(side * .605, 1.29, -D + .19, 1.14, 2.43, .09, 0x84c3c8);
      block(side * .605, .34, -D + .23, 1.13, .51, .09, pine);
      block(side * .1, 1.13, -D + .31, .046, .63, .06, honey);
      for (let j = 0; j < 3; j++) {
        block(side * 1.58, H * .5, -1.64 - 2.31 * j, .291, H, .37, paper);
        block(side * 1.58, .238, -1.64 - 2.31 * j, .35, .476, .434, trim);
      }
      plant(side * 1.18, 0, -4.17, 1.06);
    }
    block(0, 2.87, -D + .136, .52, .18, .12, jade);
  } else if (kind === "office") {
    bookcase(-.788, -D + .23, 2);
    painting(.809, 1.87, -D + .092, 1.1, .776);
    desk(variant % 2 ? .21 : -.21, -2.78 + .23 * (variant - 1), 1.54, 0, 0);
    plant(W - .417, 0, -1.03, .91);
  } else {
    const wide = kind === "studio";
    const bw = Math.min(width * .65, 4.8);
    block(0, 1.814, -D + .183, bw + .22, 1.4, .121, trim);
    block(0, 1.814, -D + .253, bw, 1.237, .039, 0x235750);
    block(0, 1.171, -D + .301, bw + .15, .071, .146, honey);
    // Chalk lessons, pinned worksheets, an eraser and loose chalk.
    const z = -D + .285;
    const roll = variantSeed(design, variant, 17);
    const lesson = variant % 4;
    const yellow = 0xffdb70, mint = 0x84d9b3;
    const stroke = (
      x: number,
      y: number,
      u: number,
      v: number,
      tone: number,
    ) => {
      const size = .015 / Math.hypot(x - u, y - v);
      const dx = (y - v) * size, dy = (u - x) * size;
      face(
        tone,
        1,
        x - dx,
        y - dy,
        z,
        x + dx,
        y + dy,
        z,
        u + dx,
        v + dy,
        z,
        u - dx,
        v - dy,
        z,
      );
    };
    if (lesson === 0) {
      for (const side of [-1, 1]) {
        const x = .243 * side;
        face(
          mint,
          1,
          x - .42,
          1.54,
          z,
          x + .42,
          1.54,
          z,
          x,
          1.91 + .153 * side,
          z,
        );
      }
      for (let i = 0; i < 10; i++) {
        const a = i * Math.PI / 5, b = (i + 1) * Math.PI / 5;
        face(
          yellow,
          1,
          .51,
          2.11,
          z,
          .51 + .134 * Math.cos(a),
          2.11 + .134 * Math.sin(a),
          z,
          .51 + .134 * Math.cos(b),
          2.11 + .134 * Math.sin(b),
          z,
        );
      }
    } else if (lesson === 1) {
      stroke(-.68, 1.51, .65, 1.51, chalk);
      stroke(-.68, 1.51, .18, 2.21, chalk);
      stroke(.18, 2.21, .65, 1.51, chalk);
      stroke(.18, 2.21, .18, 1.51, mint);
      stroke(.18, 1.63, .30, 1.63, yellow);
      stroke(.30, 1.63, .30, 1.51, yellow);
    } else if (lesson === 2) {
      stroke(-.68, 1.8, .68, 1.8, mint);
      stroke(0, 1.35, 0, 2.25, mint);
      const curve = (i: number) => 1.8 + .29 * Math.sin(Math.PI * i / 9);
      for (let i = -9; i < 9; i++) {
        stroke(i * .067, curve(i), (i + 1) * .067, curve(i + 1), yellow);
      }
    } else {
      // A molecule with coloured atoms and double bonds.
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3, b = (i + 1) * Math.PI / 3;
        for (const r of i % 2 ? [.41] : [.34, .41]) {
          stroke(
            r * Math.cos(a),
            1.8 + r * Math.sin(a),
            r * Math.cos(b),
            1.8 + r * Math.sin(b),
            chalk,
          );
        }
        print(
          .41 * Math.cos(a),
          1.8 + .41 * Math.sin(a),
          z + .004,
          .079,
          .079,
          i % 2 ? coral : yellow,
        );
      }
    }
    const sign = variant < 4 ? 1 : -1;
    for (let i = 0; i < 6; i++) {
      print(
        -sign * bw * .345,
        2.16 - i * .122,
        z,
        .35 + .22 * roll(),
        .027,
        i % 3 ? chalk : yellow,
      );
    }
    for (let i = 0; i < 2; i++) {
      const x = sign * (.348 * bw + .162 * (2 * i - 1));
      const y = 1.88 + .24 * (roll() - .5);
      print(x, y, z, .295, .433, i ? paper : 0xaddddd);
      print(x, y + .18, z + .005, .05, .045, coral);
      for (let j = 0; j < 3; j++) {
        print(x, y + .092 - j * .076, z + .005, .18, .023, j ? ink : jade);
      }
    }
    block(.48 * sign, 1.24, z + .023, .183, .066, .091, ink, false);
    print(.48 * sign, 1.259, z + .072, .183, .024, honey);
    for (let i = 0; i < 3; i++) {
      block(
        -.055 - .135 * i,
        1.22,
        z + .036,
        .108,
        .027,
        .027,
        [chalk, yellow, coral][i],
        false,
      );
    }
    for (const side of [-1, 1]) {
      bookcase(side * (W - .473), -D + .241, 1);
      if (wide) painting(side * 3.71, 1.82, -D + .145, 1.49, 1.04);
      plant(side * (W - .36), 0, -.98, .76);
    }
    const cols = wide ? 6 : kind === "study" ? 3 : variant % 3 === 0 ? 4 : 5;
    const rows = kind === "class" ? 4 : 3;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const x = (i - (cols - 1) / 2) * (width - .93) / cols;
        const aisle = cols === 4 ? (i % 2 ? -.16 : .16) : 0;
        desk(
          x + aisle,
          -1.51 - j * (D - 2.55) / (rows - 1),
          Math.min(1.04, (width - .94) / cols - .13),
          j,
          i,
        );
      }
    }
  }
  if (kind !== "hall") {
    if (kind !== "office") {
      // Small shelves project inwards from the sill. Keep the centre clear
      // and leave a gap between the shelf and the nearest chair back.
      const roll = variantSeed(design, variant, 91);
      const y = kind === "study" ? .963 : .867;
      const sign = variant % 2 ? -1 : 1;
      const x = sign * (W * .46 + .14 * roll());
      block(x, y - .031, -.166, .882, .062, .283, honey);
      plant(x + .184 * sign, y, -.167, .39 + .132 * roll());
      if (variant % 3) stack(x - .205 * sign, y, -.17, 2 + variant % 3, roll);
      else plant(x - .19 * sign, y, -.167, .293);
    }
    // Alternating light and shadow on the folds of the gathered curtains.
    for (const side of [-1, 1]) {
      const roll = variantSeed(design, variant, 41, side);
      const span = Math.min(W * .32, .69 + .37 * roll());
      const tint = [0x639ba4, 0xd79e6a, 0x7796b3, 0x73aa90][variant % 4];
      for (let i = 0; i < 12; i++) {
        const x = side * (W - .029 - i * span / 12), u = x - side * span / 12;
        const z = -.14 - (i % 2) * .059, b = -.14 - ((i + 1) % 2) * .059;
        face(
          tint,
          i % 2 ? .63 : 1.21,
          x,
          .48,
          z,
          u,
          .48,
          b,
          u,
          H - .06,
          b,
          x,
          H - .06,
          z,
        );
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("pigment", new Uint8BufferAttribute(pigments, 4, true));
  geometry.setIndex(indices);
  return geometry;
}
