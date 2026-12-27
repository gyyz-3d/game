import { blocks, dorms, science, teaching } from "./collision-footprints";
import RAPIER from "@dimforge/rapier3d-compat";
import { shore } from "./lake";
import { terrain } from "./collision-terrain";

// Separate walkable surfaces from walls. A deck has a second path
// underneath it, so a low foot probe must see the ground, not the roof.
const ground = 0x0001ffff, obstacle = 0x0002ffff, deck = 0x0004ffff;
export const groundMask = (level: number) =>
  level < 2 ? 0xffff0001 : 0xffff0005;
export const wallMask = 0xffff0002;
const signs = [-1, 1];

// Model Frame uses a positive angle from +X towards +Z. Rapier uses the
// right-hand rule about Y. All box dimensions here are full, not half, sizes.
class Frame {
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

function buildings(site: Frame) {
  for (const [x, z, w, d, h, a] of [...blocks, ...science]) {
    site.at(x, z, a).wall(0, 0, w, d, h, -3.1);
  }
  for (const [x, z, w, a] of dorms) site.at(x, z, a).wall(0, 0, w, 18, 20.5);
  for (const [x, z] of teaching) {
    const group = site.at(x, z, .075);
    // The north and middle galleries face the badminton courts. Keep
    // pedestrian access under both end galleries, outside the stair cores.
    group.floor(0, 0, 62.53, 86.2, .10);
    group.floor(0, -17.5, 59, 19.3, .27);
    group.wall(0, -35, 60, 14, 19);
    group.wall(0, 0, 60, 14, 19);
    group.wall(0, 35, 60, 14, 19);
    for (const side of signs) {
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
  site.wall(108, 180.46, 78, 1.04, 2, -3.2);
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
  const west = site.at(116.5, 273, -.033);
  west.floor(0, 0, 89, 164, .18);
  west.floor(0, 0, 64, 95, .29);
  for (const side of signs) west.wall(side * 49.8, 0, 8, 103, 3.6);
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
  f.floor(0, 0, 47, 70, .29);
  f.floor(49.5, 1.25, 31, 122.5, -2.16, -2.6);
  for (const x of [34, 65]) f.wall(x, 1.25, .2, 122.5, 1.3, -2.5);
  f.wall(56, -60, 18, .2, 1.3, -2.5);
  f.wall(49.5, 62.5, 31, .2, 1.3, -2.5);
  f.ramp(40.5, -60, -55, 13, .11, -2.16, true);
}

export function buildCampus(world: RAPIER.World) {
  const site = new Frame(world);
  const court = site.at(551, 487, .061);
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
  eastCourt(court);
  eastGallery(site.at(651, 472, Math.PI / 2));
  site.floor(642.95, 535, 16.1, 12, .11);

  // The silver oval arena and polygonal waterline need curved boundaries.
  const hull = (points: readonly (readonly number[])[], top: number) => {
    const vertices = points.flatMap(([x, z]) => [x, -.3, z, x, top, z]);
    world.createCollider(
      RAPIER.ColliderDesc.convexHull(Float32Array.from(vertices))!
        .setCollisionGroups(obstacle),
    );
  };
  hull(
    Array.from(
      { length: 32 },
      (
        _,
        i,
      ) => [
        117 + 33 * Math.cos(i * Math.PI / 16),
        477 + 41 * Math.sin(i * Math.PI / 16),
      ],
    ),
    18,
  );
  // Fill each west/east shore strip independently to preserve the coves.
  for (let i = 0; i < shore.length / 2; i++) {
    hull([
      shore[i],
      shore[i + 1],
      shore[shore.length - 1 - i],
      shore[(shore.length - i) % shore.length],
    ], 1.7);
  }
}
