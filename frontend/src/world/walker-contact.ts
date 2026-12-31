import type { Pose, Vec3 } from "./types";

export const walkClearance = .74;

// Choose a side before a straight click or tour leg gets wedged between
// two shoulders. Include the neighbour even after it leaves the direct line
// of travel, so the walker finishes going around the same side of the pair.
function steerPast(
  pose: Pose,
  goal: Pose,
  velocity: Vec3,
  contacts: readonly Pose[],
) {
  const speed = Math.hypot(velocity[0], velocity[2]);
  if (!speed) return;
  const ux = velocity[0] / speed, uz = velocity[2] / speed;
  const look = Math.min(2.5, Math.hypot(goal.x - pose.x, goal.z - pose.z));
  let near = look;
  let side = 0;
  for (const other of contacts) {
    if (Math.abs(other.y - pose.y) > 1.6) continue;
    const dx = other.x - pose.x, dz = other.z - pose.z;
    const ahead = dx * ux + dz * uz, offset = dx * uz - dz * ux;
    if (ahead <= 0 || ahead >= near || Math.abs(offset) >= .82) continue;
    near = ahead;
    side = offset;
  }
  if (near === look) return;
  let left = side, right = side;
  for (const other of contacts) {
    if (Math.abs(other.y - pose.y) > 1.6) continue;
    const dx = other.x - pose.x, dz = other.z - pose.z;
    const ahead = dx * ux + dz * uz, offset = dx * uz - dz * ux;
    if (Math.abs(ahead - near) > 1.4 || Math.abs(offset - side) > 1.6) continue;
    left = Math.min(left, offset);
    right = Math.max(right, offset);
  }
  const lateral = left + right < 0 ? right + 1 : left - 1;
  const forward = Math.max(.08, near - .8);
  const rate = speed / Math.hypot(forward, lateral);
  velocity[0] = (ux * forward + uz * lateral) * rate;
  velocity[2] = (uz * forward - ux * lateral) * rate;
}

// Project only the inward part of a walking step onto each neighbour's
// clearance circle. Tangential motion stays available to pass on either
// side, and the normal controller still checks walls and stairs afterwards.
export function walkPast(
  pose: Pose,
  velocity: Vec3,
  contacts: readonly Pose[],
  dt: number,
  goal?: Pose,
) {
  if (goal) steerPast(pose, goal, velocity, contacts);
  const radius = walkClearance;
  // A rendered frame can consume a partial tick saved by the previous one.
  const horizon = Math.max(.1, dt + 1 / 60);
  let constrained = false;
  for (const other of contacts) {
    if (Math.abs(other.y - pose.y) > 1.6) continue;
    const dx = other.x - pose.x, dz = other.z - pose.z;
    const d = Math.hypot(dx, dz);
    if (d > 3) continue;
    // A restored save or a new timetable cohort may start in contact.
    // At identical coordinates, separate along the visitor's facing axis.
    const nx = d ? dx / d : Math.sin(pose.yaw);
    const nz = d ? dz / d : Math.cos(pose.yaw);
    const inward = velocity[0] * nx + velocity[2] * nz;
    const gap = d - radius;
    const limit = gap < -.01
      ? Math.max(-1.2, gap / horizon)
      : Math.max(0, gap / horizon);
    if (inward <= limit) continue;
    constrained = true;
    velocity[0] -= (inward - limit) * nx;
    velocity[2] -= (inward - limit) * nz;
    if (Math.abs(velocity[0] * nz - velocity[2] * nx) < .025 * inward) {
      // Ignore sub-degree steering noise when holding a head-on approach.
      velocity[0] = limit * nx;
      velocity[2] = limit * nz;
    }
  }
  // Sliding off a second shoulder must not undo the first contact.
  if (!constrained || contacts.length < 2) return;
  let fraction = 1;
  for (const other of contacts) {
    if (Math.abs(other.y - pose.y) > 1.6) continue;
    const dx = other.x - pose.x, dz = other.z - pose.z;
    const inward = velocity[0] * dx + velocity[2] * dz;
    if (inward <= 1e-7) continue;
    const d = Math.hypot(dx, dz);
    fraction = Math.min(
      fraction,
      Math.max(0, d - radius) * d / (inward * horizon),
    );
  }
  velocity[0] *= fraction;
  velocity[2] *= fraction;
}

// Half extents of the visible vehicle plus room for a pedestrian's shoulders.
// Use the same box whether the driver or the pedestrian moves first.
// The parked Rapier hull is 1.10 m wide on each side. Allow the .31 m
// walking capsule and a small margin as the active car becomes stationary.
const car = { width: 1.46, length: 2.9 };
const bike = { width: .74, length: 1.38 };

export function safeHeading(
  vehicle: Pose,
  driving: boolean,
  contacts: readonly Pose[],
  yaw: number,
) {
  if (yaw === vehicle.yaw) return yaw;
  const { width, length } = driving ? car : bike;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const other of contacts) {
    if (Math.abs(other.y - vehicle.y) > 1.6) continue;
    const dx = other.x - vehicle.x, dz = other.z - vehicle.z;
    if (
      Math.abs(dx * c - dz * s) >= width || Math.abs(dx * s + dz * c) >= length
    ) continue;
    const a = Math.cos(vehicle.yaw), b = Math.sin(vehicle.yaw);
    if (
      Math.abs(dx * a - dz * b) >= width || Math.abs(dx * b + dz * a) >= length
    ) {
      return vehicle.yaw;
    }
  }
  return yaw;
}

// Distance along the pedestrian's relative path to the vehicle. In reverse
// the relative direction flips, so a driver can always back away from contact.
export function vehicleGap(
  vehicle: Pose,
  driving: boolean,
  other: Pose,
  ux: number,
  uz: number,
  yaw = vehicle.yaw,
) {
  if (Math.abs(other.y - vehicle.y) > 1.6) return Infinity;
  const { width, length } = driving ? car : bike;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const dx = other.x - vehicle.x, dz = other.z - vehicle.z;
  const x = dx * c - dz * s, z = dx * s + dz * c;
  const vx = ux * c - uz * s, vz = ux * s + uz * c;
  const across = Math.abs(x) - width, along = Math.abs(z) - length;
  if (across >= 0 && x * vx >= 0 || along >= 0 && z * vz >= 0) return Infinity;
  if (across < 0 && along < 0) return x * vx + z * vz >= 0 ? Infinity : 0;
  return Math.max(
    across > 0 ? across / Math.abs(vx) : 0,
    along > 0 ? along / Math.abs(vz) : 0,
  );
}
