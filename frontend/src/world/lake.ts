import type { Pose, Vec3 } from "./types";

export const waterLevel = .23;
const eyeHeight = 1.61;
const bankClearance = 1.6;

// Same closed Catmull–Rom shoreline as guanshanhu/landscape.py lake() at
// near detail. The first 50 edges run from the north tip along the west bank.
const bank = [
  [326, 22],
  [306, 28],
  [302, 40],
  [305, 51],
  [311, 61],
  [314, 69],
  [313, 81],
  [310, 91],
  [312, 101],
  [317, 107],
  [324, 109],
  [330, 106],
  [333, 100],
  [332, 91],
  [332, 81],
  [335, 69],
  [341, 59],
  [347, 47],
  [349, 35],
  [343, 24],
];

export const shore = Array.from({ length: bank.length * 5 }, (_, i) => {
  const axis = (j: number) => {
    const k = Math.floor(i / 5), t = i % 5 / 5;
    const p = bank[(k + bank.length - 1) % bank.length][j],
      q = bank[k][j],
      r = bank[(k + 1) % bank.length][j],
      s = bank[(k + 2) % bank.length][j];
    return q +
      .5 * t *
        ((r - p) +
          t * ((2 * p - 5 * q + 4 * r - s) + t * (3 * q - 3 * r + s - p)));
  };
  return [axis(0), axis(1)] as const;
});

function nearestBank(x: number, z: number) {
  let distance2 = Infinity,
    edgeX = 0,
    edgeZ = 0,
    inside = false,
    inwardX = 0,
    inwardZ = 0;
  for (let i = 0; i < shore.length; i++) {
    const a = shore[i], b = shore[(i + 1) % shore.length];
    const dx = b[0] - a[0], dz = b[1] - a[1], length2 = dx * dx + dz * dz;
    if ((a[1] > z) !== (b[1] > z) && x < a[0] + dx * (z - a[1]) / dz) {
      inside = !inside;
    }
    const t = Math.max(
      0,
      Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / length2),
    );
    const u = a[0] + dx * t, v = a[1] + dz * t, d = (x - u) ** 2 + (z - v) ** 2;
    if (d < distance2) {
      distance2 = d;
      edgeX = u;
      edgeZ = v;
      inwardX = dz / Math.sqrt(length2);
      inwardZ = -dx / Math.sqrt(length2);
    }
  }
  return {
    distance: (inside ? 1 : -1) * Math.sqrt(distance2),
    edgeX,
    edgeZ,
    inwardX,
    inwardZ,
  };
}

// The model defines the waterline and banks, but has no depth survey.
// The synthetic bed rises towards the bank, clear of the reed clusters.
function bottom(distance: number) {
  return waterLevel - 2.25 - Math.min(distance * .38, 4.25);
}

export function lakeBed(x: number, z: number) {
  return bottom(nearestBank(x, z).distance);
}

export interface WaterEntry {
  x: number;
  z: number;
  yaw: number;
  level: number;
  landing: Pose;
  // Move within the shoreline and return the bed height at the new point.
  move(p: Pose, x: number, z: number): number;
}

function moveInLake(p: Pose, x: number, z: number) {
  const edge = nearestBank(x, z);
  // Remove the outward component so glancing motion follows the shore.
  const overlap = Math.max(0, bankClearance - edge.distance);
  p.x = x + overlap * edge.inwardX;
  p.z = z + overlap * edge.inwardZ;
  return bottom(Math.max(edge.distance, bankClearance));
}

export function lakeEntry(p: Pose): WaterEntry | undefined {
  if (p.x < 294 || p.x > 357 || p.z < 14 || p.z > 117 || Math.abs(p.y) > .75) {
    return;
  }
  const { distance, edgeX, edgeZ, inwardX, inwardZ } = nearestBank(p.x, p.z);
  if (distance > 0 || distance < -6.5) return;
  return {
    level: waterLevel,
    landing: { ...p },
    x: edgeX + inwardX * 3.4,
    z: edgeZ + inwardZ * 3.4,
    yaw: Math.atan2(-inwardX, -inwardZ),
    move: moveInLake,
  };
}

export class Swim {
  private rise = 0;
  depth = 0;
  constructor(p: Pose, readonly entry: WaterEntry) {
    p.y = entry.level + .18 - eyeHeight;
    p.x = entry.x;
    p.z = entry.z;
    p.yaw = entry.yaw;
  }

  advance(p: Pose, [vx, vy, vz]: Vec3, dt: number) {
    const bed = this.entry.move(p, p.x + vx * dt, p.z + vz * dt);
    const surface = this.entry.level + .18 - eyeHeight;
    const floor = bed + .18;
    const speed = vy === 0 ? Math.min(.34, (surface - p.y) * 1.8) : vy * 1.65;
    this.rise += (speed - this.rise) * (1 - Math.exp(-7 * dt));
    p.y = Math.max(floor, Math.min(surface, p.y + this.rise * dt));
    this.depth = Math.max(0, this.entry.level - p.y - eyeHeight);
  }
}
