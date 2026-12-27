import type { Frame } from "./collision";
import type { Vec3 } from "./types";

const signs = [-1, 1];
const westTrack = [116.5, 273, -.033] as const;
export const eastTrack = [551, 487, .061] as const;
const ovalOrigin = [117, 477, .036] as const;
const eastAisles = [-36, 0, 36];

function rows(side: number) {
  const [end, gap, height] = side > 0 ? [54, 12, 3.6] : [51, 12.75, 2.6];
  return { end, gap, height, aisles: [gap + .6, (gap + end) / 2, end - .6] };
}

// Leave an opening at the mouth of each full size goal. Training goals
// are low triangular frames resting on the touchlines.
function goals(f: Frame, length: number) {
  const unit = length / 100;
  for (const sign of signs) {
    const net = f.at(0, sign * length / 2, sign > 0 ? Math.PI : 0);
    const y = .3 + 2.6 * unit;
    net.wall(0, -2 * unit, 7.5 * unit, .09, y);
    for (const side of signs) {
      net.wall(side * 3.75 * unit, -unit, .09, 2 * unit, y);
    }
    net.wall(0, -unit, 7.5 * unit, 2 * unit, y + .04, y - .04);
  }
}

function grandstand(f: Frame, s: number) {
  const { end, gap, height, aisles } = rows(s);
  f.floor(50 * s, 0, 10.5, 2 * end + 2, .16);
  f.floor(49.8 * s, 0, 8, 2 * gap, height + .03);
  f.wall(45.8 * s, 0, .1, 2 * gap, height + 1);
  f.wall(53.8 * s, 0, .1, 2 * end, 4.61);
  // Each row of seats has an inset half-height walking step in the aisle.
  for (const side of signs) {
    const center = side * (gap + end) / 2;
    for (let i = 0; i < 8; i++) {
      const x = 45.8 + i, y = .59 + i * .43;
      f.floor(s * (x + .5), center, 1, end - gap, y + .02);
      for (const z of aisles) {
        f.floor(s * (x - .26), side * z, .52, 1.16, y - .195);
      }
    }
  }
}

function westCourt(site: Frame) {
  const f = site.at(...westTrack);
  f.floor(0, 0, 89, 164, .18);
  f.floor(0, 0, 64, 95, .32);
  goals(f, 95);
  f.floor(0, 67, 8.6, 2.17, .39);
  for (const i of [-1, 0, 1]) f.wall(i * 3.1, 67, .4, .4, i ? 16.37 : 17.5);
  for (const [x, z] of [[0, -59], [19, -54], [-19, 52]]) {
    f.wall(x, z, 6.1, 3.6, 1.42);
  }
  for (const s of signs) {
    grandstand(f, s);
    f.wall(43 * s, -59, .88, .88, 20);
    for (const z of [-33, -11, 11, 33]) f.wall(s * 32.34, z, 1.12, 3.33, 2.07);
  }
  site.wall(61, 344, .48, 30, 2.92);
}

function eastGallery(f: Frame) {
  // The west-facing stair is solid. On either side pedestrians can
  // still walk under the cantilever between the ground-floor columns.
  f.floor(0, 9, 12, 18, .11);
  f.ramp(0, 4.62, 11.22, 4.36, 4.435, .16, true);
  f.wall(0, 4.69, 4.36, .14, 4);
  f.deck(0, 2.5, 34.4, 4.24, 4.435, 4.005);
  f.wall(0, .7, 34.4, .8, 8, 4.435);
  for (const s of signs) {
    f.wall(s * 2.286, 6.84, .226, 4.44, 1.95);
    f.wall(s * 4.1, 3.94, .46, .46, 4.005);
    for (const x of [8.84, 15.12]) f.wall(s * x, 3.19, .52, .55, 4.005);
    f.wall(s * 8.9, 4.58, 13.24, .12, 5.47, 4.435);
    f.wall(s * 17.2, 1.66, .12, 2.56, 5.47, 4.435);
    // Three chords around the 1.68 m radius of each return.
    for (let i = 0; i < 3; i++) {
      const a = Math.PI * (i + .5) / 6;
      f.at(s * (15.52 + 1.6 * Math.sin(a)), 2.94 + 1.6 * Math.cos(a), -s * a)
        .wall(0, 0, .88, .12, 5.47, 4.435);
    }
  }
}

function eastCourt(f: Frame) {
  f.floor(0, 0, 65, 123, .18);
  f.floor(0, 0, 47, 70, .32);
  goals(f, 70);
  for (const s of signs) {
    for (const z of [-17.5, 17.5]) f.wall(s * 24.14, z, 1.35, 4.25, 2.32);
  }

  // Three access aisles on the eight concrete tiers west of the blue straight.
  f.floor(-34.12, 0, 1.23, 107.88, .135);
  for (let i = 0; i < 8; i++) {
    const x = -34.74 - .62 * i, y = .11 + .34 * i;
    f.floor(x - .31, 0, .62, 107.88, y + .34);
    for (const z of eastAisles) f.floor(x + .155, z, .31, 1.34, y + .17);
  }
  f.wall(-39.7, 0, .1, 107.88, 2.83);

  for (const x of [-31, 1, 35, 67]) f.wall(x, 76.4, .14, 24, 2.6);
  for (const x of [-22, -7, 17, 52]) {
    const court = f.at(x, 76.4, x > 0 ? Math.PI / 2 : 0);
    court.floor(0, 0, 12.96, 24.12, .22);
    court.wall(0, 0, 11.65, .16, 1.31);
  }
  for (const x of [42, 56]) {
    for (let i = 0; i < 4; i++) {
      for (const side of signs) {
        f.wall(x, -36.5 + 28 * i + side * 12.54, 1, .86, 1.25, -2.5);
      }
    }
  }
  f.floor(49.5, 1.25, 31, 122.5, -2.16, -2.6);
  for (const x of [34, 65]) f.wall(x, 1.25, .2, 122.5, 1.3, -2.5);
  f.wall(56, -60, 18, .2, 1.3, -2.5);
  f.wall(49.5, 62.5, 31, .2, 1.3, -2.5);
  f.ramp(40.5, -60, -55, 13, .11, -2.16, true);
}

// An edge spans the clear width of the stairs. Keep the cross section at
// each end so mirrored, tapered and turning flights share the same landings.
type Edge = [outside: Vec3, inside: Vec3];

function rail(f: Frame, a: Vec3, b: Vec3) {
  const [x, , z] = a, [u, , w] = b;
  const dx = u - x, dz = w - z;
  const length = Math.hypot(dx, dz);
  const rx = .08 * dz / length, rz = -.08 * dx / length;
  f.hull(
    [a, b].flatMap(([x, y, z]): Vec3[] => [
      [x - rx, y - .29, z - rz],
      [x + rx, y - .29, z + rz],
      [x - rx, y + 1.11, z - rz],
      [x + rx, y + 1.11, z + rz],
    ]),
    "wall",
  );
}

function flight(f: Frame, a: Edge, b: Edge, openBack = false) {
  const slab = [...a, ...b].flatMap((
    pt,
  ): Vec3[] => [pt, [pt[0], pt[1] - .29, pt[2]]]);
  f.hull(slab, Math.min(a[0][1], b[0][1]) < 2 ? "floor" : "deck");
  rail(f, a[0], b[0]);
  if (!openBack) rail(f, a[1], b[1]);
}

function support(f: Frame, [a, b]: Edge, width: number) {
  f.wall((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, width, width, a[1] - .29);
}

function southEdge(sign: number, t: number, y: number): Edge {
  return [
    [sign * 36.2 * Math.cos(t), y, 44.2 * Math.sin(t)],
    [sign * 33 * Math.cos(t), y, 41 * Math.sin(t)],
  ];
}

function southStairs(sign: number, intervals: number) {
  const steps: Edge[] = [];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j <= intervals; j++) {
      steps.push(
        southEdge(
          sign,
          .22 + .386 * i + .34 * j / intervals,
          1 + 1.7 * (i + j / intervals),
        ),
      );
    }
  }
  return steps;
}

function southGallery(f: Frame, sign: number) {
  // Four chords stay within four centimetres of each 10-tread flight.
  const steps = southStairs(sign, 4);
  for (let i = 1; i < steps.length; i++) flight(f, steps[i - 1], steps[i]);
  for (let i = 1; i <= 2; i++) {
    support(f, southEdge(sign, .197 + .386 * i, 1 + 1.7 * i), .79);
  }
  const corner = steps[steps.length - 1][0];
  const middle = southEdge(sign, (1.332 + Math.PI / 2) / 2, 6.1)[0];
  rail(f, corner, middle);
  rail(f, middle, [0, 6.1, 44.2]);
  const outline: Vec3[] = [corner, middle, [0, 6.1, 44.2], [0, 6.1, 38.36], [
    corner[0],
    6.1,
    38.36,
  ]];
  f.hull(
    outline.flatMap(([x, y, z]): Vec3[] => [[x, y, z], [x, 5.832, z]]),
    "deck",
  );
}

// The swimming pool side has two ground approaches per side. A third
// flight starts at the common landing and ends against the upper glazing.
function northStairs(sign: number) {
  function edge(x: number, y: number, z: number, dx: number, dz: number): Edge {
    return [[sign * x, y, -z], [sign * (x + dx), y, -z - dz]];
  }
  const stairs = [
    edge(6.3, .21, 48.7, 0, -3.8),
    edge(14.5, 3.26, 45.2, -.6, -3.8),
    edge(16.3, 3.26, 44.9, -.7, -3.8),
    edge(24.5, 6.14, 42.6, -1.4, -3.8),
    edge(30.7, 6.14, 38.9, -2.5, -3.25),
    edge(34.7, 3.14, 30.1, -3.3, -2.28),
    edge(35.6, 3.14, 28.3, -3.42, -2.03),
    edge(38.4, .17, 19, -3.7, -1.2),
  ];
  const bend: Edge = [stairs[3][1], stairs[4][1]];
  const landing = edge(16.9, 10.85, 34.6, 4.2, -3.6);
  const door = edge(14.9, 10.85, 31.95, 4, -3.35);
  return { stairs, bend, landing, door };
}

function northGallery(f: Frame, sign: number) {
  const { stairs, bend, landing, door } = northStairs(sign);
  for (let i = 0; i < 7; i++) flight(f, stairs[i], stairs[i + 1], i === 3);
  for (const i of [1, 3, 4, 6]) support(f, stairs[i], 1.12);
  flight(f, bend, landing);
  flight(f, landing, door);
  f.at(sign * 17.43, -30.93, sign * .715).wall(0, 0, 4.18, .86, 14.46, 10.85);
}

function ovalHall(f: Frame) {
  function ring(offset: number, y: number): Vec3[] {
    return Array.from({ length: 48 }, (_, i) => {
      const a = i * Math.PI / 24;
      return [(33 + offset) * Math.cos(a), y, (41 + offset) * Math.sin(a)];
    });
  }
  // The recess below the silver upper ribbon leaves both galleries
  // accessible. A single upright ellipse would close off their stairheads.
  f.hull([...ring(12, .04), ...ring(12, .12), ...ring(5, .21)], "floor");
  f.hull(
    [...ring(4, .22), ...ring(3, .62), ...ring(2, .97), ...ring(-4, 1)],
    "floor",
  );
  f.hull([...ring(-3.91, .84), ...ring(-3.91, 8.62)], "wall");
  f.hull([
    ...ring(-3.9, 8.62),
    ...ring(-1.2, 8.84),
    ...ring(-.54, 9.77),
    ...ring(-1.4, 10.78),
  ], "wall");
  f.hull([...ring(-2.82, 10.78), ...ring(-2.82, 14.83)], "wall");
  f.hull([
    ...ring(0, 14.83),
    ...ring(0, 17.55),
    ...ring(-6, 20.2),
    ...ring(-16, 23.6),
    [0, 25.46, 0],
  ], "wall");
  f.floor(0, 40.865, 16, 4.57, 1.025);
  f.ramp(0, 43.15, 46.55, 15.2, 1.025, .26, true);
  f.wall(0, 37.49, 15, 2.19, 5.1);
  f.wall(0, 40.78, 16.6, 6.77, 5.855, 5.42);
  f.wall(0, 37.47, 16, 2.06, 8.6, 6.1);
  for (const sign of signs) {
    f.wall(sign * 7.6, 43.1, .52, .57, 5.61);
    f.floor(sign * 33.8, 0, 4.25, 14, 1.01);
    f.at(0, 0, -sign * Math.PI / 2).ramp(0, 35.925, 40.475, 14, 1.01, .195);
    f.wall(33.8 * sign, 0, 8.2, 15, 4.9, 4.3);
    for (const z of [-6.5, 6.5]) f.wall(sign * 37, z, .66, .66, 4.63);
    southGallery(f, sign);
    northGallery(f, sign);
  }
}

export function buildSport(site: Frame, court: Frame) {
  westCourt(site);
  ovalHall(site.at(...ovalOrigin));
  eastCourt(court);
  eastGallery(site.at(651, 472, Math.PI / 2));
}

type Point = [x: number, z: number, level?: number];

function local(x: number, z: number, angle: number) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return (
    u: number,
    v: number,
    level = 0,
  ): Point => [x + u * c - v * s, z + u * s + v * c, level];
}

// The two concourses overlap in plan. Give each junction its own height
// and derive stair centre lines from the same profiles as their colliders.
export function sportLanes(): Point[][] {
  const oval = local(...ovalOrigin),
    west = local(...westTrack),
    east = local(...eastTrack);
  const center = ([a, b]: Edge) =>
    oval((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, a[1]);
  const lanes: Point[][] = [[[115, 530], oval(0, 47.5), oval(0, 43.8)]];
  for (const side of signs) {
    const front = oval(side * 42, 0);
    const x = side < 0 ? 70 : 164;
    lanes.push([front, [x, 476], [x, 423], [120, 423]]);
    const apron = [.35, .7, 1.05, 1.32].map((a) =>
      oval(side * 39.5 * Math.cos(a), 47.5 * Math.sin(a))
    );
    lanes.push([front, ...apron, oval(side * 9, 47.5), oval(0, 47.5)]);
    lanes.push([
      front,
      oval(side * 33, 0),
      ...southStairs(side, 2).map(center),
      oval(0, 41, 6.1),
    ]);

    const { stairs, bend, landing } = northStairs(side);
    const junction = oval(26.6 * side, -38.8, 6.14);
    lanes.push([
      [120, 423],
      ...stairs.slice(0, 4).map(center),
      junction,
      center(bend),
      center(landing),
    ]);
    lanes.push([front, ...stairs.slice(4).reverse().map(center), junction]);

    const track: Point[] = [[106, 191]];
    const row = rows(side).aisles;
    for (const z of [-row[2], -row[1], -row[0], ...row]) {
      const aisle = west(side * 41.8, z);
      track.push(aisle);
      lanes.push([aisle, west(side * 53.17, z)]);
    }
    track.push([117, 350]);
    lanes.push(track);
  }
  lanes.push([[527, 438], ...eastAisles.map((z) => east(-33, z)), [
    512.5,
    547.65,
  ]]);
  for (const z of eastAisles) lanes.push([east(-33, z), east(-39.23, z)]);
  return lanes;
}
