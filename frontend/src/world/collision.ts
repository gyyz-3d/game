import type { Vec3 } from "./types";
import { buildSport, eastTrack } from "./collision-sport";
import {
  blocks,
  dorms,
  dormWalks,
  science,
  teaching,
} from "./collision-footprints";
import RAPIER from "@dimforge/rapier3d-compat";
import {
  clubBoard,
  courtAngle,
  parkingCourts,
  parkingSign,
  stopDepth,
  stopHeight,
  stopLength,
  wheelStops,
} from "./parking-layout";
import { shore } from "./lake";
import { terrain } from "./collision-terrain";

// Separate walkable surfaces from walls. A deck has a second path
// underneath it, so a low foot probe must see the ground, not the roof.
// A stop supports pedestrians. A car's bumper clears it, but its tyres do not.
export const stopGroup = 0x0008ffff;
export const stopMask = 0xffff0008;
export const chassisMask = 0xfffffff7;
const ground = 0x0001ffff, deck = 0x0004ffff;
export const obstacle = 0x0002ffff;
export const groundMask = (level: number) =>
  level < 2 ? 0xffff0001 : 0xffff0005;
export const wallMask = 0xffff0002;
const hullGroups = { wall: obstacle, floor: ground, deck, stop: stopGroup };
const signs = [-1, 1];

// Model Frame uses a positive angle from +X towards +Z. Rapier uses the
// right-hand rule about Y. All box dimensions here are full, not half, sizes.
export class Frame {
  constructor(
    private world: RAPIER.World,
    private x = 0,
    private z = 0,
    private angle = 0,
  ) {}

  point(x: number, z: number): [number, number] {
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    return [this.x + x * c - z * s, this.z + x * s + z * c];
  }

  at(x: number, z: number, angle = 0) {
    return new Frame(this.world, ...this.point(x, z), this.angle + angle);
  }

  hull(points: Vec3[], kind: keyof typeof hullGroups) {
    const vertices = points.flatMap(([x, y, z]) => {
      const [u, v] = this.point(x, z);
      return [u, y, v];
    });
    this.world.createCollider(
      RAPIER.ColliderDesc.convexHull(Float32Array.from(vertices))!
        .setCollisionGroups(
          hullGroups[kind],
        ),
    );
  }

  private box(
    group: number,
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    y: number,
    tilt = 0,
  ) {
    const [u, v] = this.point(x, z);
    const c = Math.cos(this.angle / 2), s = Math.sin(this.angle / 2);
    const i = Math.cos(tilt / 2), j = Math.sin(tilt / 2);
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
        .setTranslation(u, y, v)
        .setRotation({ x: c * j, y: -s * i, z: s * j, w: c * i })
        .setCollisionGroups(group),
    );
  }

  wall(x: number, z: number, w: number, d: number, top: number, base = -.3) {
    this.box(obstacle, x, z, w, d, top - base, (top + base) / 2);
  }

  floor(x: number, z: number, w: number, d: number, top: number, base = -.3) {
    this.box(ground, x, z, w, d, top - base, (top + base) / 2);
  }

  parkingStop(x: number, z: number, base: number) {
    const points: Vec3[] = [];
    for (const end of signs) {
      const u = x + end * stopLength / 2;
      for (const side of signs) {
        const v = z + side * stopDepth / 2;
        points.push([u, base, v], [u, base + .04, v], [
          u,
          base + stopHeight,
          z + side * .046,
        ]);
      }
    }
    this.hull(points, "stop");
  }

  deck(x: number, z: number, w: number, d: number, top: number, base: number) {
    this.box(deck, x, z, w, d, top - base, (top + base) / 2);
  }

  // Each flight uses one continuous walking surface. The visible treads
  // remain in the streamed model. The side rails follow the same grade.
  ramp(
    x: number,
    start: number,
    end: number,
    w: number,
    a: number,
    b: number,
    rails = false,
  ) {
    const angle = Math.atan2(a - b, end - start);
    const d = Math.hypot(end - start, a - b),
      z = (start + end) / 2,
      y = (a + b) / 2;
    this.box(
      ground,
      x,
      z - .08 * Math.sin(angle),
      w,
      d,
      .16,
      y - .08 * Math.cos(angle),
      angle,
    );
    if (rails) {
      for (const side of signs) {
        this.box(obstacle, x + side * w / 2, z, .12, d, 2.1, y, angle);
      }
    }
  }
}

function plaza(f: Frame) {
  f.floor(0, 39.25, 63, 78.5, .16);
  f.floor(0, 107.25, 34, 57.5, .16);
  f.wall(0, 110.94, 12.8, 27.12, 1);
  f.wall(0, 94.35, 18, 3.1, 3.55);

  // Central opening under Yiqun, including the overhead floor.
  f.floor(0, 0, 12.05, 19.24, 1.57);
  f.wall(0, 0, 4.6, 5.2, 2.8, 1.57); // model table in the centre aisle
  f.wall(0, 0, 12.4, 18.6, 20, 7.45);
  f.ramp(0, -13.87, -9.62, 13, .12, 1.57);
  f.ramp(0, 9.62, 13.07, 24, 1.57, .9);
  f.floor(0, 16.535, 24, 6.93, .9);
  f.ramp(0, 20, 23, 24, .9, .16);
  for (const side of signs) {
    f.wall(side * 19.5, 0, 27, 18.6, 19.3);
    // Relief between the four masonry piers, with a clear aisle on
    // either side of the scale model.
    f.wall(side * 5.35, -.077, 1.3, 6.955, 7.44);
    for (const z of [-8.1, -3.95, 3.95, 8.1]) {
      f.wall(side * 5.65, z, .57, .76, 7.44);
    }
    f.wall(side * 2.1, 19.28, .6, .6, 1.74, .9);
    f.wall(side * 9.78, 18.22, 1.08, 1.08, 1.85, .9);
    f.wall(side * 3.46, 21.5, .09, 2.8, 1.8);
    f.wall(side * 17.78, 94.31, 4.9, 6.3, 3.8);
    f.wall(side * 15, 13, 10.4, 2.8, 1.1);
    for (const [a, b] of [[12, 28], [33, 46], [50, 72]]) {
      f.wall(side * 26, (a + b) / 2, 5.52, b - a, 1.3);
    }
  }

  // The two bridge crowns connect the gate path to the raised flag bank.
  const pool = f.at(0, 76.45);
  pool.wall(0, 0, 19.1, 6.12, 1);
  pool.floor(0, -6.155, 26, 6.19, .92);
  pool.ramp(0, -17.25, -9.25, 26, .16, .92);
  pool.wall(0, -6.84, 8.52, 4.24, 1.48);
  for (const x of [-2.15, 0, 2.15]) pool.wall(x, -6.84, .2, .2, 14);
  for (const side of signs) {
    // pool.py north_bank: the shoulder slopes sideways and meets the
    // central ramp at a diagonal. Neither surface is a vertical step.
    const inner = side * 13, outer = side * 18.5;
    for (
      const face of [
        [[inner, .92, -3.06], [inner, .92, -9.25], [outer, .124, -9.25], [
          outer,
          .124,
          -3.06,
        ]],
        [[inner, .92, -9.25], [inner, .124, -17.25], [outer, .124, -9.25]],
      ]
    ) {
      pool.hull(
        face.flatMap(([x, y, z]): Vec3[] => [[x, y, z], [x, -.1, z]]),
        "floor",
      );
    }
    pool.wall(side * 12.4, 0, .9, 6.12, 1);
    const x = side * 10.75;
    pool.ramp(x, 3.82, 6.05, 2.34, 1, .16);
    for (const s of signs) {
      pool.floor(x, s * 3.44, 2.34, .76, 1);
      pool.wall(x + s * 1.17, 0, .1, 6.12, 2.51);
    }
    const arch = (z: number) => 1.47 - .47 * (z / 3.06) ** 2;
    for (let i = -3; i < 3; i++) {
      const a = i * 1.02, b = (i + 1) * 1.02;
      pool.ramp(x, a, b, 2.34, arch(a), arch(b));
    }
  }
}

function garden(site: Frame) {
  // Yiqun's crossing stays in front of the hall. Walk left on the
  // opposite pavement to reach the moon gate. The doorway is closed.
  const gate = site.at(276, 431);
  site.floor(287.85, 432.38, 32.3, 4.83, .116);
  gate.wall(0, 0, 13.38, .56, 5.5);
  gate.wall(0, -1.7, 6, 3, 2.4);
  gate.floor(.96, 1.8, 7.82, 3.04, .59);
  gate.ramp(0, 3.32, 4.52, 2.35, .59, .1);
  gate.wall(3.1, 3.32, 3.52, .1, 1.62);
  gate.wall(-2.14, 3.32, 1.62, .1, 1.62);

  const f = site.at(297, 416);
  f.wall(5.86, -10.09, 10, 8.6, 11.5);
  f.floor(-2.625, -10.5, 31.25, 11, 4);
  f.ramp(-2.625, -23, -16, 31.25, .06, 4);
  f.floor(5.65, -5.79, 13.3, 1.78, 4.125);
  f.wall(5.6, -4.97, 9.26, .1, 5.21);
  f.ramp(11.32, -4.9, 5.45, 1.96, 4.125, .12, true);
  f.ramp(0, -4.9, -1.98, 1.96, 4.125, 2.82, true);
  f.floor(-1.83, -.95, 5.7, 2.08, 2.82);
  f.wall(-1.85, .06, 5.6, .1, 3.87);
  f.wall(-2.8, -1.98, 3.56, .1, 3.87);
  const pavilion = f.at(-7.62, -1.06, .14);
  pavilion.floor(0, 0, 6.48, 6.46, 2.82);
  pavilion.wall(0, 0, 6.48, 6.46, 7.9, 5.54);
  for (const side of signs) {
    for (const s of signs) pavilion.wall(side * 2.58, s * 2.58, .31, .31, 5.84);
    pavilion.wall(0, side * 2.82, 5.7, .1, 3.87);
  }
  f.floor(-13.96, -.1, 7.02, 2.42, 2.82);
  f.wall(-14.06, -1.31, 6.86, .1, 3.87);
  f.wall(-12.81, 1.1, 4.24, .1, 3.87);
  f.wall(-17.47, -.1, .1, 2.4, 3.87);
  f.ramp(-16.2, 1.1, 5.6, 2.54, 2.82, .58, true);
  f.ramp(-16.2, 5.6, 6.55, 2.54, .58, .11);
  f.wall(-2.5, 5.7, 21, 4.6, 1.4);
  site.wall(287.93, 426.97, 1.15, 1.15, 3.2);
  site.wall(295.55, 425.59, 1.3, 1.3, 2.3);
  const heart = site.at(292.25, 425.55);
  heart.wall(0, 0, 3.55, .59, 2.1);
  for (const s of signs) heart.wall(s * 1.923, .042, .22, .22, .9);
}

function library(f: Frame) {
  f.floor(0, 17, 26, 34, .11);
  f.ramp(0, 1.2, 8.2, 23.4, 3.2, .11, true);
  f.wall(0, -16.3, 22, 35, 20.28);
  f.wall(0, 20.35, 6, 2.5, 4.8);
  for (const side of signs) f.wall(side * 18.1, -18.8, 14.2, 40, 20.28);
}

// Match yard_gallery.terrace in the model, including the solid retaining
// wall. The two flights run along the facade, not towards the building.
function courtStairs(group: Frame, east: boolean, wrap: boolean) {
  const yard = group.at(0, -17.5);
  yard.floor(0, 10.715, 45.8, .79, 1.74);
  yard.floor(0, 9.595, 5.64, 1.45, 1.74);
  yard.wall(0, 8.93, 5.64, .12, 2.82);
  for (const sign of signs) {
    yard.wall(sign * 12.86, 10.375, 20.08, .12, 2.82);
    if (wrap) {
      yard.floor(sign * 23.62, 7.54, 1.44, 5.56, 1.74);
      yard.wall(sign * 22.95, 7.54, .12, 5.56, 2.82);
    }
    for (let i = 0; i < 10; i++) {
      const x = sign * (2.82 + (i + .5) * .355);
      const h = 1.74 - .1485 * i;
      yard.floor(x, 9.595, .355, 1.45, h);
      yard.wall(x, 8.93, .355, .12, h + 1.04);
    }
  }
  if (!east) return;
  // Qiyi has two covered east entrances with five individual stone treads.
  for (const z of [-19.1, 17.5]) {
    const porch = group.at(32.33, z, -Math.PI / 2);
    porch.floor(0, 0, 12.05, 7.86, .93);
    porch.wall(0, 0, 12.28, 7.97, 3.8, 3.39);
    for (const sign of signs) {
      for (const v of [-2.73, 2.94]) porch.wall(sign * 5.55, v, .63, .72, 3.43);
      porch.wall(sign * 5.56, 0, .39, 5.55, 1.72);
    }
    for (let i = 0; i < 5; i++) {
      porch.floor(0, 4.12 + .405 * i, 10.9, .405, .92 - .174 * i);
    }
  }
}

// Coordinates follow architecture/courts.py and yard_gallery.py. Keep
// the upper storeys solid for flight and the chase camera, but leave the
// ground storey walkable between the piers and enclosed end stairs.
function teachingPassages(group: Frame) {
  group.floor(0, -34.4, 44.6, 15.4, .30);
  group.wall(0, -34.4, 44.6, 15.4, 19, 3.64);
  group.wall(0, -.6, 44.6, 14.7, 19, 5.08);
  for (const side of signs) {
    for (const v of [-35, 0]) group.wall(26 * side, v, 8.66, 13.28, 19.6);
    group.wall(side * 13.55, 2.12, 17.5, 9.17, 5.08);
  }
  for (let i = -4; i <= 4; i++) {
    const u = i * 5.5625;
    for (const v of [-41.25, -32.95]) group.wall(u, v, .48, .48, 3.64);
    group.wall(u, -27.6, .43, .50, 3.64);
    if (i !== 0) group.wall(u, -6.07, .43, .50, 5.08);
  }
  for (const u of [-2.4, 2.4]) group.wall(u, -6.07, .43, .50, 5.08);
  // The landing turns down eight steps to the lower study corridor.
  for (let i = 0; i < 8; i++) {
    group.floor(0, -6.25 + i * .28, 44.5, .28, 1.74 - .18 * i);
  }
  group.floor(0, -3.305, 44.5, 1.69, .30);
  group.floor(0, 2.12, 9.6, 9.17, .30);
}

function buildings(site: Frame) {
  for (const [x, z, w, d, h, a] of [...blocks, ...science]) {
    site.at(x, z, a).wall(0, 0, w, d, h, -3.1);
  }
  for (const [x, z, w, a] of dorms) site.at(x, z, a).wall(0, 0, w, 18, 20.5);
  for (const { x, z, angle, length, halfWidth, roof } of dormWalks) {
    const walk = site.at(x, z, angle);
    walk.wall(0, 0, halfWidth * 2, length + .17, roof, 3.31);
    for (const side of signs) {
      for (let bay = -2; bay <= 2; bay++) {
        walk.wall(1.94 * side, (length - 5.6) * bay / 4, .39, .39, 3.31, .11);
      }
    }
  }
  for (const [index, [x, z]] of teaching.entries()) {
    const group = site.at(x, z, courtAngle);
    // The north and middle galleries face the badminton courts. Keep
    // pedestrian access under both end galleries, outside the stair cores.
    group.floor(0, 0, 62.53, 86.2, .10);
    const { lateral, along } = parkingCourts[index];
    wheelStops(lateral, along, (u, v) => group.parkingStop(u, v, .10));
    group.floor(0, -17.5, 59, 19.3, .27);
    courtStairs(group, index === 1, index === 2);
    teachingPassages(group);
    // The plum behind Dezhong's landing occupies the chase camera path.
    // Leave the court open beneath its crown.
    if (index === 0) group.wall(.44, -12.4, 4.2, 4.2, 6.6, 3.25);
    group.wall(0, 35, 60, 14, 19);
    // The island already blocks feet and tyres. Continue just the signs
    // and the club board above it for the camera and jumping players.
    const board = clubBoard, sign = parkingSign;
    group.wall(board.u, board.v, board.depth, board.width, board.height, 1);
    for (const side of signs) {
      group.wall(side * sign.u, sign.v, sign.width, .164, sign.height, 1);
      group.wall(14.2 * side, 17.4, 11.08, 13.5, 1);
    }
  }
  for (const [x, z] of [[253, 550], [323, 555]]) {
    const shelter = site.at(x, z);
    for (const s of signs) {
      shelter.wall(0, s * 2.44, 9.6, 2.57, 2.9, 2.52);
      for (const u of [-4.5, 0, 4.5]) shelter.wall(u, s * 3.62, .12, .12, 2.65);
    }
  }
  const sculpture = site.at(303.8, 55.8, 1.05);
  sculpture.floor(0, 3, 13, 10, .104);
  sculpture.wall(0, 0, 3.6, 1.55, 2.75);
  sculpture.wall(-3, .32, 2.4, .65, 1);
  sculpture.wall(1.75, 0, .68, .68, 3.5, 1.85);
  site.floor(369, 412, 98, 32, 2.8);
  site.ramp(384, 428, 437, 11, 2.8, .12, true);
  site.at(418, 418, -Math.PI / 2).ramp(0, 0, 9, 6, 2.8, .12, true);
  site.at(411.5, 472.5, .048).wall(0, 0, 52, 4, 18, 6.5);
  site.at(590, 378, .06).wall(0, 0, 22, 3, 7, 3.34);
  site.at(397.5, 500, .048).wall(6.7, 0, 1.3, 45, 1.4);
  site.wall(181, 129, 1.9, 1.7, 2);
  site.wall(108, 180.46, 78, 1.6, 4.15, -3.2);
  for (const x of [79.25, 98.75, 111.75, 131.25, 144.25]) {
    site.wall(x, 167.69, .42, .4, 3.35, -3.1);
  }
  for (
    const [x, z, a, h] of [[500, 586, .05, 0], [54, 44, Math.PI / 2, -3.01], [
      50,
      475,
      Math.PI / 2,
      0,
    ], [58, 172, Math.PI / 2, -3.01]]
  ) {
    const gate = site.at(x, z, a);
    for (const side of signs) gate.wall(side * 6, 0, 1.39, 1.39, h + 5.5, h);
    gate.wall(0, 0, 14, 1.87, h + 6.8, h + 5.2);
    if (x !== 58) gate.wall(9, 0, 4.2, 4.7, h + 3.3, h);
  }
}

export function buildCampus(world: RAPIER.World) {
  const site = new Frame(world);
  const court = site.at(...eastTrack);
  const mesh = terrain([
    court.point(34, -60),
    court.point(65, -60),
    court.point(65, 62.5),
    court.point(34, 62.5),
  ]);
  world.createCollider(
    RAPIER.ColliderDesc.trimesh(
      mesh.vertices,
      mesh.indices,
      RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES,
    )
      .setCollisionGroups(ground),
  );
  for (const x of [25, 675]) site.wall(x, 300, 1, 700, 100, -4);
  site.wall(350, -35, 665, 1, 100, -4);
  site.at(19, 602, .065).wall(330, 0, 665, 1, 100, -4);
  plaza(site.at(291, 458, .035));
  garden(site);
  library(site.at(216, 267, Math.PI / 2 - .04));
  buildings(site);
  buildSport(site, court);
  site.floor(642.95, 535, 16.1, 12, .11);

  // Fill each west/east shore strip independently to preserve the coves.
  for (let i = 0; i < shore.length / 2; i++) {
    const strip = [
      shore[i],
      shore[i + 1],
      shore[shore.length - 1 - i],
      shore[(shore.length - i) % shore.length],
    ];
    site.hull(
      strip.flatMap(([x, z]): Vec3[] => [[x, -.3, z], [x, 1.7, z]]),
      "wall",
    );
  }
}
