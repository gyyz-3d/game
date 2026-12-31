import { type Portal, portals } from "./portals";
import type { Pose } from "./types";

// Each approach ends on a walkable floor just before the threshold. Several
// residence doors share one interior, so an exact tie retains the entry slot.
export function nearbyDoor(pose: Pose, entry?: Portal, range = 2.4) {
  let closest: Portal | undefined;
  let limit = range;
  for (const door of portals) {
    if (entry && entry.room !== door.room) continue;
    const side = entry ? door.inside : door.outside;
    if (Math.abs(pose.y - side.y) > .65) continue;
    const dx = pose.x - side.x, dz = pose.z - side.z;
    // The store and hall land on the flat pavement below a short stair.
    // Measure from its entire approach if arriving sideways on the steps.
    let gap = Math.hypot(dx, dz);
    if (!entry && door.apron) {
      const c = Math.cos(side.yaw), s = Math.sin(side.yaw);
      const along = dx * s + dz * c;
      if (along < 0) {
        gap = Math.hypot(dx * c - dz * s, Math.min(0, along + door.apron));
      }
    }
    if (gap < limit || gap === limit && door === entry) {
      closest = door;
      limit = gap;
    }
  }
  return closest;
}

export function crossesDoor(
  pose: Pose,
  door: Portal,
  inside: boolean,
  heading: number,
) {
  const { x, z, yaw } = inside ? door.inside : door.outside;
  const toward = Math.cos(heading - yaw);
  const dx = pose.x - x, dz = pose.z - z;
  const along = dx * Math.sin(yaw) + dz * Math.cos(yaw);
  const lateral = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  if (Math.abs(lateral) >= door.radius - .1) return false;
  // An oblique approach can clear the jamb after passing the usual
  // trigger. Do not let the next step run off the interior floor.
  if (inside && along <= -.25 && along >= -1.65) return toward > .001;
  if (!inside && door.apron && along < 0 && along > -door.apron - .8) {
    return toward > .001;
  }
  return toward >= .7 && along > -.8 && along < .45;
}

export const fromDoor = (point: Pose) => ({
  ...point,
  yaw: point.yaw > 0 ? point.yaw - Math.PI : point.yaw + Math.PI,
});

// Preserve the bearing and offset within the opening while transforming
// between local and campus coordinates. Only shift a capsule onto a solid,
// clear floor. At an obstructed jamb fall back to the surveyed landing.
export function walkThrough(
  door: Portal,
  inside: boolean,
  pose: Pose,
  heading: number,
  standing: (pose: Pose) => number | undefined,
) {
  const src = inside ? door.inside : door.outside;
  const dst = fromDoor(inside ? door.outside : door.inside);
  const delta = heading - src.yaw;
  const x = pose.x - src.x, z = pose.z - src.z;
  const offset = x * Math.cos(src.yaw) - z * Math.sin(src.yaw);
  const aligned = dst.yaw;
  const yaw = aligned + Math.atan2(Math.sin(delta), Math.cos(delta));
  dst.yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  if (Math.abs(offset) >= door.radius - .1) return dst;
  const trial = {
    ...dst,
    x: dst.x + offset * Math.cos(aligned),
    z: dst.z - offset * Math.sin(aligned),
  };
  const level = standing(trial);
  if (level === undefined || Math.abs(level - trial.y) > .24) return dst;
  trial.y = level;
  return trial;
}

// Walk input alone misses a jump or a gently deflected joystick. Test the
// distance actually covered in the physics tick on either side of the door.
// Only allow a crossing at doorway height, never on a floor above the foyer.
export function crossedSill(
  entry: Portal | undefined,
  x: number,
  z: number,
  pose: Pose,
  travel?: number,
) {
  for (const door of portals) {
    if (entry && entry.room !== door.room) continue;
    if (entry && door !== entry && door.inside === entry.inside) continue;
    const p = entry ? door.inside : door.outside;
    if (pose.y - p.y > 1.35 || pose.y - p.y < -.45) continue;
    const dx = pose.x - p.x, dz = pose.z - p.z;
    const apron = entry ? 0 : door.apron;
    if (Math.abs(dx) > 2.5 + apron || Math.abs(dz) > 2.5 + apron) continue;
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
    const travelled = (x - pose.x) * s + (z - pose.z) * c;
    const along = -dx * s - dz * c;
    // The gym has only 32 cm of floor beyond the arrival marker.
    if (along < .10 || along > 1.65 + apron || travelled <= .000001) continue;
    // On the outdoor steps even a parallel strafe can drift a few
    // micrometres toward the entrance as Rapier resolves contact.
    if (!entry && (travel === undefined || Math.cos(travel - p.yaw) <= .001)) {
      continue;
    }
    if (Math.abs(dx * c - dz * s) <= door.radius) return door;
  }
}
