import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  type Scene,
  TorusGeometry,
  Vector3,
} from "three";
import type { Stream } from "./stream";
import { walkClearance } from "./walker-contact";
import { parkingCourts } from "./parking-layout";
import { ParkedDetail } from "./parked-detail";
import type { CampusPhysics } from "./physics";
import type { Mode, Pose, Vec3 } from "./types";

export interface Vehicle {
  mode: Exclude<Mode, "walk">;
  paint: number;
  craft: boolean;
  city: boolean;
  pose: Pose;
  traffic: boolean;
}

const garages = [[253, 550], [323, 555]];

const colours = [0xc4b498, 0x63707c, 0xf5f1e9];
const signs = [-1, 1];
type Kind = "bike" | "fly" | number;

// Small coloured proxies keep the original drivable models out of startup.
// One geometry and one instanced draw per visible model / paint.
function proxy(kind: Kind) {
  const positions: number[] = [], coloursRGB: number[] = [];
  const add = (
    shape: BufferGeometry,
    colour: number,
    x: number,
    y: number,
    z: number,
  ) => {
    const p = shape.getAttribute("position"), c = new Color(colour);
    const indices = shape.getIndex()!;
    for (let i = 0; i < indices.count; i++) {
      const j = indices.getX(i);
      positions.push(x + p.getX(j), y + p.getY(j), z + p.getZ(j));
      coloursRGB.push(c.r, c.g, c.b);
    }
  };
  const box = (
    colour: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => add(new BoxGeometry(w, h, d), colour, x, y, z);
  const rubber = 0x212932, metal = 0x9baeb5, glass = 0x30485d;
  if (kind === "bike") {
    const frame = 0x16a293;
    const rod = (colour: number, a: Vec3, b: Vec3, r = .021) => {
      const axis = new Vector3(...b).sub(new Vector3(...a));
      const bar = new CylinderGeometry(r, r, axis.length(), 5);
      const centre = new Vector3(...a).addScaledVector(axis, .5);
      bar.rotateX(Math.atan2(axis.z, axis.y));
      add(bar, colour, centre.x, centre.y, centre.z);
    };
    const crank: Vec3 = [0, .31, .09],
      post: Vec3 = [0, .82, .19],
      fork: Vec3 = [0, .8, -.42];
    for (const s of signs) {
      const hub: Vec3 = [0, .343, s * .54];
      add(
        new TorusGeometry(.315, .031, 5, 18).rotateY(Math.PI / 2),
        rubber,
        ...hub,
      );
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        rod(metal, hub, [
          0,
          .343 + .312 * Math.sin(a),
          hub[2] + .312 * Math.cos(a),
        ], .006);
      }
      rod(frame, hub, s > 0 ? post : fork);
      if (s > 0) rod(frame, hub, crank);
    }
    rod(frame, crank, post);
    rod(frame, crank, fork);
    rod(frame, post, fork);
    rod(metal, post, [0, .98, .22]);
    rod(metal, fork, [0, 1.08, -.41]);
    box(rubber, 0, .98, .22, .17, .055, .24);
    box(rubber, 0, 1.08, -.41, .61, .042, .047);
    box(metal, 0, .31, .09, .41, .04, .062);
  } else if (kind === "fly") {
    for (
      const [top, bottom, height, y, c] of [
        [2.66, 1.46, .61, .89, metal],
        [2.74, 2.66, .11, 1.25, 0x5bfaff],
        [2.11, 2.74, .49, 1.55, 0xb2c8d4],
        [1.05, 2.11, .48, 2.03, glass],
        [.24, 1.05, .22, 2.38, metal],
      ]
    ) add(new CylinderGeometry(top, bottom, height, 24), c, 0, y, 0);
    for (let i = 0; i < 3; i++) {
      const x = Math.cos(i * Math.PI * 2 / 3) * 1.49,
        z = Math.sin(i * Math.PI * 2 / 3) * 1.49;
      add(new CylinderGeometry(.15, .24, .8, 8), glass, x, .4, z);
    }
  } else {
    const paint = colours[kind];
    // Cross-sections establish the tapered bonnet, cabin and rear haunch.
    const hull = (
      tint: number,
      y: number,
      h: number,
      w: number,
      d: number,
      topW: number,
      topD: number,
      z: number,
      sweep: number,
    ) => {
      const shell = new BoxGeometry(w, h, d);
      const a = shell.attributes.position;
      for (let i = 0; i < a.count; i++) {
        if (a.getY(i) > 0) {
          a.setXYZ(
            i,
            a.getX(i) * topW / w,
            h / 2,
            a.getZ(i) * topD / d + sweep,
          );
        }
      }
      add(shell, tint, 0, y, z);
    };
    hull(paint, .59, .59, 1.86, 4.87, 1.98, 4.96, 0, 0);
    hull(paint, .94, .2, 1.98, 4.96, 1.9, 4.52, 0, .08);
    hull(glass, 1.29, .51, 1.81, 3.46, 1.54, 1.87, .32, .21);
    box(paint, 0, 1.56, .53, 1.57, .065, 1.88);
    box(rubber, 0, .51, -2.47, 1.38, .19, .08);
    box(0xc02638, 0, .85, 2.48, 1.82, .087, .04);
    for (const side of signs) {
      box(0xe7fbff, side * .744, .855, -2.48, .37, .118, .052);
      box(paint, side * .993, 1.09, -.96, .2, .112, .243);
      for (const end of signs) {
        const wheel = (r: number, w: number) =>
          new CylinderGeometry(r, r, w, 16).rotateZ(Math.PI / 2);
        add(wheel(.373, .213), rubber, side * .887, .373, end * 1.52);
        add(wheel(.247, .018), metal, side * .996, .373, end * 1.52);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(coloursRGB, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// Lane samples from the original street simulation, in district space.
// Road heights are intentionally retained at intermediate bends and crests.
const lanes: Vec3[][] = [
  [[111.33, 5.3, 309.43], [-267.7, 5.3, 309.43]],
  [[-267.7, 5.3, 328.57], [111.33, 5.3, 328.57]],
  [
    [-410.54, 6.09, -482.77],
    [-422.61, 6.16, -546.57],
    [-438.29, 6.24, -609.51],
    [-458.03, 6.35, -671.15],
    [-482.13, 6.54, -731.16],
    [-510.14, 6.8, -789.79],
  ],
  [[1847.67, -12.83, -151.81], [1786.82, -13.09, -316.72], [
    1728.36,
    -13.14,
    -475.85,
  ]],
  [
    [1358.47, -11.55, 513.03],
    [1238.09, -10.81, 460.74],
    [1177.65, -10.19, 435.16],
    [1117.05, -9.16, 409.98],
    [995.82, -7.01, 359.67],
  ],
  [
    [-770.03, .45, -2243.69],
    [-663.43, -.61, -2279.63],
    [-556.82, -1.36, -2315.56],
    [-450.22, -2.07, -2351.5],
    [-343.61, -2.45, -2387.44],
  ],
  [
    [1178.07, -6.81, -2996.45],
    [1119.12, -6.02, -2981.02],
    [1001.21, -3.9, -2950.17],
    [942.26, -2.91, -2934.74],
    [883.31, -2.19, -2919.31],
    [824.39, -1.72, -2903.76],
    [647.85, -.49, -2856.29],
  ],
];
function lane(points: Vec3[], index: number) {
  let length = 0;
  const segments = points.slice(1).map(([x, y, z], i) => {
    const [a, b, c] = points[i], dx = x - a, dz = z - c;
    const size = Math.hypot(dx, dz);
    length += size;
    return {
      a,
      b,
      c,
      dx,
      dy: y - b,
      dz,
      size,
      end: length,
      yaw: Math.atan2(-dx, -dz),
    };
  });
  const count = Math.round(length / 82);
  const vehicles: Vehicle[] = Array.from({ length: count }, (_, i) => ({
    mode: "car" as const,
    paint: (i + index) % 3,
    city: true,
    craft: false,
    traffic: true,
    pose: { x: 0, y: 0, z: 0, yaw: 0 },
  }));
  let distance = 0;
  return {
    vehicles,
    advance(dt: number) {
      distance = (distance + dt * (11.4 + index % 3)) % length;
      for (let i = 0; i < count; i++) {
        const v = vehicles[i];
        if (!v.traffic) continue;
        const d = (distance + (i + .38) * length / count) % length;
        const s = segments.find((part) => d < part.end)!;
        const t = 1 - (s.end - d) / s.size;
        v.pose.x = s.a + t * s.dx;
        v.pose.y = s.b + t * s.dy;
        v.pose.z = s.c + t * s.dz;
        v.pose.yaw = s.yaw;
      }
    },
  };
}

function parkedVehicles() {
  const fixed: Vehicle[] = parkingCourts.map(({ car }, paint) => ({
    mode: "car",
    paint,
    craft: false,
    city: false,
    traffic: false,
    pose: { ...car },
  }));
  for (const [cx, cz] of garages) {
    for (const side of signs) {
      for (let i = 0; i < 6; i++) {
        const pose = {
          x: cx + (i - 2.5) * 1.42,
          y: .08,
          z: cz + side * 2.44,
          yaw: side === 1 ? 0 : Math.PI,
        };
        fixed.push({
          mode: "bike",
          paint: 0,
          craft: false,
          city: false,
          traffic: false,
          pose,
        });
      }
    }
  }
  fixed.push({
    mode: "fly",
    paint: 0,
    craft: true,
    city: true,
    traffic: false,
    pose: { x: 500, y: -2.94, z: -1862, yaw: 0 },
  });
  return fixed;
}

function distance(a: Pose, b: Pose) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

// GLB door tags 10–13 run front left, front right, rear left, rear right.
// The car faces -Z. A positive Y hinge angle swings a right-hand door out.
export const hinges = [[-.903, -.814], [.903, -.814], [-.876, .213], [
  .876,
  .213,
]] as const;
export const openAngle = 1.18;

function localX(car: Pose, at: Pose) {
  return (at.x - car.x) * Math.cos(car.yaw) -
    (at.z - car.z) * Math.sin(car.yaw);
}

export function frontDoor(car: Pose, foot: Pose) {
  return localX(car, foot) > 0 ? 1 : 0;
}

function occupiedByWalker(at: Pose, contacts?: readonly Pose[]) {
  return contacts?.some((p) =>
    Math.abs(p.y - at.y) < 1.6 &&
    Math.hypot(p.x - at.x, p.z - at.z) < walkClearance
  );
}

function pavement(
  body: CampusPhysics,
  car: Pose,
  x: number,
  z: number,
  contacts?: readonly Pose[],
) {
  const { yaw } = car;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const px = car.x + c * x + s * z, pz = car.z - s * x + c * z;
  const y = body.standing(px, pz, "walk", yaw, car.y, car);
  if (y === undefined) return;
  const point = { x: px, y, z: pz, yaw };
  if (occupiedByWalker(point, contacts)) return;
  if (body.passable(car, point, car)) return point;
}

// Sweep capsules out to the free edge of the panel only on interaction.
// A clear dismount point can still be behind a pillar or a garden railing.
export function clearDoor(
  body: CampusPhysics,
  car: Pose,
  id: number,
  contacts?: readonly Pose[],
) {
  const [x, z] = hinges[id], side = Math.sign(x);
  for (const angle of [openAngle * .5, openAngle]) {
    if (
      !pavement(
        body,
        car,
        x + side * 1.08 * Math.sin(angle),
        z + 1.08 * Math.cos(angle),
        contacts,
      )
    ) return false;
  }
  return true;
}

export class Parking {
  private readonly cars = new Set<Pose>();
  private readonly fixed = parkedVehicles();
  private readonly streets = lanes.map(lane);
  private readonly batches = new Map<
    Kind,
    InstancedMesh<BufferGeometry, MeshStandardMaterial>
  >();
  private readonly matrix = new Matrix4();
  private occupied?: Vehicle;
  private closest?: Vehicle;
  private detailed?: Vehicle;

  private preview?: ParkedDetail;
  constructor(
    private scene: Scene,
    stream?: Stream,
    private readonly contacts?: readonly Pose[],
  ) {
    if (stream) this.preview = new ParkedDetail(scene, stream, colours);
  }

  parked(mode: Mode, paint = 0) {
    return this.fixed.find((v) => v.mode === mode && v.paint === paint);
  }

  near() {
    return this.closest;
  }

  get shadowCars(): ReadonlySet<Pose> {
    return this.cars;
  }

  get current() {
    return this.occupied;
  }

  // A district selection without a local fixed car must still have a
  // physical vehicle beside which to step out. Reuse it on the next visit.
  summon(pose: Pose, city: boolean, paint: number): Vehicle {
    return this.fixed.find((v) =>
      v.mode === "car" && v.city === city && v.paint === paint
    ) ??
      {
        mode: "car",
        paint,
        pose: { ...pose },
        city,
        traffic: false,
        craft: false,
      };
  }

  door(viewer: Pose) {
    const v = this.closest;
    if (v?.mode !== "car" || Math.abs(viewer.y - v.pose.y) > .9) return;
    const car = v.pose;
    const x = localX(car, viewer);
    const z = (viewer.x - car.x) * Math.sin(car.yaw) +
      (viewer.z - car.z) * Math.cos(car.yaw);
    if (Math.abs(x) < .66 || Math.abs(x) > 2.22 || z < -1.28 || z > 1.72) {
      return;
    }
    return (x > 0 ? 1 : 0) + (z > hinges[2][1] ? 2 : 0);
  }

  carAccess(body: CampusPhysics, car: Pose) {
    // Approach just aft of the open panel. Prefer the driver's side.
    for (const id of [0, 1]) {
      const foot = pavement(
        body,
        car,
        id === 0 ? -1.59 : 1.59,
        .32,
        this.contacts,
      );
      if (foot && clearDoor(body, car, id, this.contacts)) return foot;
    }
  }

  board(vehicle: Vehicle) {
    if (
      vehicle.mode === "car" && !vehicle.traffic &&
      !this.fixed.includes(vehicle) &&
      !this.streets.some((road) => road.vehicles.includes(vehicle))
    ) {
      this.fixed.push(vehicle);
    }
    this.occupied = vehicle;
    this.closest = undefined;
  }

  reset() {
    this.occupied = this.closest = undefined;
  }

  leave(body: CampusPhysics, city: boolean): Pose | undefined {
    const { x, z, yaw } = body.pose;
    const vehicle = this.occupied;
    const level = body.standing(x, z);
    if (level === undefined) return;
    const base = { x, y: level, z, yaw };
    if (!vehicle) {
      return occupiedByWalker(base, this.contacts) ? undefined : base;
    }
    if (vehicle.mode === "car") {
      const foot = this.carAccess(body, base);
      if (!foot) return;
      vehicle.pose = base;
      vehicle.city = city;
      vehicle.traffic = false;
      this.reset();
      return foot;
    }
    // Keep the same side, front and rear preference as the ride controls.
    // Each candidate must clear both the scene and the people at the landing.
    const side = vehicle.craft ? 3.3 : .71;
    const end = vehicle.craft ? 3.3 : 1.42;
    for (const [dx, dz] of [[-side, 0], [side, 0], [0, -end], [0, end]]) {
      const landing = pavement(body, base, dx, dz, this.contacts);
      if (!landing) continue;
      vehicle.pose = base;
      vehicle.city = city;
      vehicle.traffic = false;
      this.reset();
      return landing;
    }
  }

  private draw(kind: Kind, x: number, y: number, z: number, yaw: number) {
    let batch = this.batches.get(kind);
    if (!batch) {
      batch = new InstancedMesh(
        proxy(kind),
        new MeshStandardMaterial({
          vertexColors: true,
          side: DoubleSide,
          roughness: .62,
          metalness: .16,
        }),
        kind === "bike" ? 24 : typeof kind === "number" ? 20 : 2,
      );
      batch.name = "parking-" + kind;
      batch.frustumCulled = false;
      batch.count = 0;
      this.scene.add(batch);
      this.batches.set(kind, batch);
    }
    batch.setMatrixAt(
      batch.count++,
      this.matrix.makeRotationY(yaw).setPosition(x, y, z),
    );
  }

  private remove(kind: Kind) {
    const batch = this.batches.get(kind)!;
    batch.removeFromParent();
    batch.geometry.dispose();
    batch.material.dispose();
    batch.dispose();
    this.batches.delete(kind);
  }

  private show(v: Vehicle, viewer: Pose, city: boolean, mode: Mode) {
    if (v === this.occupied || v.city !== city) return;
    const { x, y, z, yaw } = v.pose;
    const d = distance(viewer, v.pose);
    if (v.mode === "car" && (!v.traffic || d < 20)) this.cars.add(v.pose);
    if (d > 100) return;
    if (v !== this.detailed && !this.preview?.shows(v)) {
      this.draw(v.mode === "car" ? v.paint : v.mode, x, y, z, yaw);
    }
    const reach = v.craft ? 7 : v.mode === "car" ? 5.5 : 2.25;
    if (
      mode === "walk" && d < reach &&
      (!this.closest || d < distance(viewer, this.closest.pose))
    ) this.closest = v;
  }

  update(
    dt: number,
    body: CampusPhysics,
    city: boolean,
    indoors: boolean,
    mode: Mode,
    detailed?: Vehicle,
  ) {
    this.detailed = detailed;
    this.preview?.update(
      this.fixed,
      body.pose,
      city,
      !indoors && mode === "walk",
      detailed,
    );
    this.closest = undefined;
    if (mode === "walk") this.occupied = undefined;
    for (const batch of this.batches.values()) batch.count = 0;
    if (!indoors) {
      this.cars.clear();
      const viewer = body.pose;
      for (const vehicle of this.fixed) this.show(vehicle, viewer, city, mode);
      for (const road of this.streets) {
        // A hailed car holds the whole lane at the existing headway.
        if (
          city &&
          !road.vehicles.some((v) =>
            v.traffic && v !== this.occupied && distance(viewer, v.pose) < 5.25
          )
        ) road.advance(dt);
        for (const v of road.vehicles) this.show(v, viewer, city, mode);
      }
      const overlap = body.syncCars(this.cars);
      if (overlap && mode === "walk") {
        const free = this.carAccess(body, overlap) ??
          pavement(body, overlap, 0, 3.1, this.contacts) ??
          pavement(body, overlap, 0, -3.1, this.contacts);
        if (free) body.teleport({ ...free, yaw: viewer.yaw });
      }
    }
    for (const [kind, batch] of this.batches) {
      if (batch.count) batch.instanceMatrix.needsUpdate = true;
      else this.remove(kind);
    }
  }

  dispose() {
    this.preview?.clear();
    for (const key of this.batches.keys()) this.remove(key);
    this.reset();
  }
}
