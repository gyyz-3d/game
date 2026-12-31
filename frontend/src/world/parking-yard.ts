import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Mesh,
  type Object3D,
  Uint8BufferAttribute,
} from "three";
import {
  bayCentres,
  courtAngle,
  parkingCourts,
  parkingSign,
  stopDepth,
  stopHeight,
  stopLength,
  wheelStops,
} from "./parking-layout";
import { clubCorner } from "./parking-club";
import type { Vec3 } from "./types";

// Seven-segment enamel numerals on the pavement and the matching
// double-sided range plates. The vertical axis points down on both.
function digit(
  value: number,
  mark: (x: number, y: number, w: number, h: number) => void,
) {
  const bits = [0, 6, 91, 79, 102][value];
  for (
    const [i, [a, b]] of [[0, -1], [1, -.5], [1, .5], [0, 1], [-1, .5], [
      -1,
      -.5,
    ], [0, 0]].entries()
  ) {
    if (bits & (1 << i)) {
      mark(a * .152, b * .264, a === 0 ? .30 : .063, a === 0 ? .063 : .242);
    }
  }
}
const ink = 0x263643,
  rubber = 0x343944,
  ochre = 0xffb835,
  cream = 0xfff1ce,
  clay = 0xb3664e;
function yard(id: number) {
  const { x, z, lateral, along } = parkingCourts[id];
  const xyz: number[] = [], colors: number[] = [], triangles: number[] = [];
  const color = new Color();
  function face(tint: number, ...corners: Vec3[]) {
    const start = xyz.length / 3;
    const { r, g, b } = color.setHex(tint);
    for (const point of corners) {
      xyz.push(...point);
      colors.push(
        Math.round(r * 255),
        Math.round(g * 255),
        Math.round(b * 255),
      );
    }
    for (let i = 2; i < corners.length; i++) {
      triangles.push(start, start + i - 1, start + i);
    }
  }
  function tile(
    u: number,
    v: number,
    y: number,
    w: number,
    d: number,
    tint: number,
  ) {
    const a = u - w / 2, b = u + w / 2, l = v - d / 2, r = v + d / 2;
    face(tint, [a, y, r], [b, y, r], [b, y, l], [a, y, l]);
  }
  function box(
    u: number,
    v: number,
    y: number,
    w: number,
    h: number,
    d: number,
    tint: number,
  ) {
    tile(u, v, y + h, w, d, tint);
    for (const side of [-1, 1]) {
      const a = u - side * w / 2,
        b = u + side * w / 2,
        l = v - side * d / 2,
        r = v + side * d / 2;
      face(tint, [a, y, r], [b, y, r], [b, y + h, r], [a, y + h, r]);
      face(tint, [b, y, r], [b, y, l], [b, y + h, l], [b, y + h, r]);
    }
  }
  // Paint the two chamfers only. Bolt caps and recessed washers sit on the flat crown.
  function stop(u: number, v: number) {
    const y = .10, h = y + stopHeight, a = stopDepth / 2, b = stopLength / 2;
    const section = (d: number): Vec3[] => [
      [u + d, y, v + a],
      [u + d, y, v - a],
      [u + d, y + .04, v - a],
      [u + d, h, v - .046],
      [u + d, h, v + .046],
      [u + d, y + .04, v + a],
    ];
    face(ink, ...section(-b).reverse());
    face(ink, ...section(b));
    const edges = [-b, -.264, -.119, .119, .264, b];
    for (let i = 1; i < edges.length; i++) {
      const left = section(edges[i - 1]), right = section(edges[i]);
      for (let j = 1; j < 6; j++) {
        const stripe = i % 2 === 0 && (j === 2 || j === 4);
        face(
          stripe ? ochre : j === 3 ? 0x454d57 : rubber,
          left[j],
          left[(j + 1) % 6],
          right[(j + 1) % 6],
          right[j],
        );
      }
    }
    tile(u, v, .114, .708, .234, 0x424047);
    for (const side of [-1, 1]) {
      const t = u + side * .206;
      for (
        const [r, y0, y1, tone] of [[.039, h, h + .003, ink], [
          .023,
          h + .003,
          h + .011,
          0xbcc6c2,
        ]]
      ) {
        const ring = (
          k: number,
          y: number,
        ): Vec3 => [
          t + r * Math.cos(k * Math.PI / 3),
          y,
          v - r * Math.sin(k * Math.PI / 3),
        ];
        for (let k = 0; k < 6; k++) {
          face(
            tone,
            ring(k, y0),
            ring(k + 1, y0),
            ring(k + 1, y1),
            ring(k, y1),
          );
          face(tone, [t, y1, v], ring(k, y1), ring(k + 1, y1));
        }
      }
    }
  }
  // Warm stone edging encloses a continuous paved turning area and four
  // cool slate bays. Keep both corner walks and the undercroft approach free.
  const tones = [0xc7b69f, 0xcfbda4, 0xd4c4ab, 0xd2c1a8, 0xcdbca5];
  tile(0, 17.5, .102, 13.54, 18.18, 0xa39486);
  for (let row = 0; row < 32; row++) {
    for (let col = 0; col < 24; col++) {
      const k = Math.imul(663 * (row + 9) + col * 13, 1586957) >>> 0;
      tile(
        (col - 11.5) * .56,
        17.5 + (row - 15.5) * .565,
        .105,
        .552,
        .557,
        tones[((k ^ (k >>> 16)) >>> 0) % tones.length],
      );
    }
  }
  for (const side of [-1, 1]) {
    tile(0, 17.5 + side * 8.98, .109, 13.48, .115, clay);
    tile(side * 6.69, 17.5, .109, .115, 18, clay);
    // Channels bridge the aisle and stone border. Slats on both edges
    // give visible depth without placing a physical kerb across the exit.
    tile(side * 7, 17.31, .147, .301, 17.96, 0x73685f);
    tile(side * 7, 17.31, .149, .218, 17.93, ink);
    for (let j = 0; j < 158; j++) {
      tile(side * 7, 8.45 + j * .113, .151, .231, .061, 0x7d8484);
    }
    // The posts are entirely inside existing raised island colliders.
    const sx = side * parkingSign.u, sz = parkingSign.v;
    box(sx, sz, .305, .286, .12, .286, 0x82766a);
    box(sx, sz, .425, .245, .15, .245, ink);
    box(sx, sz, .57, .098, 1.27, .099, 0x425964);
    box(sx, sz, 1.52, .647, .715, .09, ink);
    box(sx, sz, parkingSign.height - .05, parkingSign.width, .05, .132, ochre);
    box(sx, sz, 1.222, .64, .254, .082, ink);
    for (const s of [-1, 1]) {
      const plate = sz + s * .05;
      box(sx, plate, 1.24, .60, .218, .02, cream);
      box(sx, sz + s * .064, 1.34, .066, .02, .012, ink);
      for (const [j, number] of [id + 1, 1, id + 1, 4].entries()) {
        digit(number, (a, b, w, h) => {
          const offset = (j - 1.5) * .117 + (j < 2 ? -.044 : .044);
          const x = sx + s * (offset + a * .254), y = 1.35 - b * .254;
          const dx = w * s * .127, dy = h * .127, z = sz + s * .066;
          face(ink, [x - dx, y - dy, z], [x + dx, y - dy, z], [
            x + dx,
            y + dy,
            z,
          ], [x - dx, y + dy, z]);
        });
      }
      const pos = sz + s * .051;
      box(sx, pos, 1.56, .58, .623, .014, 0x236877);
      for (
        const [a, b, w, h] of [
          [-.119, 1.66, .079, .436],
          [.012, 2.02, .218, .076],
          [.012, 1.837, .219, .076],
          [.124, 1.882, .075, .165],
        ]
      ) {
        box(sx + a * s, sz + s * .064, b, w, h, .018, cream);
      }
    }
  }
  const palette = [0x65777e, 0x66767e, 0x63747b, 0x65747c];
  const centres = bayCentres(lateral);
  for (const [j, u] of centres.entries()) {
    const v = along;
    tile(u, v, .108, 3.11, 5.83, 0x4f616a);
    for (let i = 0; i < 10; i++) {
      tile(
        u,
        v + (i - 4.5) * .561,
        .110,
        2.947,
        .553,
        palette[(i + 3 * j) % 4],
      );
    }
    for (const side of [-1, 1]) {
      tile(u + side * 1.497, v, .112, .088, 5.80, cream);
      tile(u + side * 1.21, v + 2.855, .112, .49, .09, cream);
      tile(u + side * .85, v, .112, .474, 5.49, 0x596c74);
    }
    tile(u, v - 2.84, .112, 2.906, .09, cream);
    tile(u, v - 2.62, .113, 1.96, .064, ochre);
    // Double-digit enamel bay numbers, seen from the entry (+Z).
    for (const [index, value] of [id + 1, j + 1].entries()) {
      digit(
        value,
        (a, b, w, h) =>
          tile(u + (index - .5) * .47 + a, v + 2.46 + b, .114, w, h, cream),
      );
    }
    // Reflective chevrons in the apron, outside tyre tracks.
    for (const s of [-1, 1]) {
      const a = u + s * .38, b = u + s * .67;
      face(
        ochre,
        [a, .113, v - 2.25],
        [b, .113, v - 2.46],
        [b, .113, v - 2.36],
        [a, .113, v - 2.15],
      );
    }
  }
  wheelStops(lateral, along, stop);
  clubCorner(id, face, box);
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  g.setAttribute("color", new Uint8BufferAttribute(colors, 3, true));
  g.setIndex(triangles);
  g.computeBoundingBox();
  const mesh = new Mesh(g);
  mesh.name = "parking_court_" + id;
  mesh.position.set(x, 0, z);
  mesh.rotation.y = -courtAngle;
  return mesh;
}

export function parkingYards(root: Object3D) {
  for (let i = 0; i < parkingCourts.length; i++) root.add(yard(i));
}
