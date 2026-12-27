import { type Portal, portals } from "./portals";
import type { Pose } from "./types";

// Each approach ends on a walkable floor just before the threshold. Several
// residence doors share one interior, so an exact tie retains the entry slot.
export function nearbyDoor(pose: Pose, entry?: Portal) {
  let closest: Portal | undefined;
  let limit = 2.4;
  for (const door of portals) {
    if (entry && entry.room !== door.room) continue;
    const side = entry ? door.inside : door.outside;
    if (Math.abs(pose.y - side.y) > .65) continue;
    const dx = pose.x - side.x, dz = pose.z - side.z;
    const gap = Math.hypot(dx, dz);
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
  if (Math.cos(heading - yaw) < .7) return false;
  const dx = pose.x - x, dz = pose.z - z;
  const along = dx * Math.sin(yaw) + dz * Math.cos(yaw);
  const lateral = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  return along > -.8 && along < .45 && Math.abs(lateral) < door.radius - .1;
}

export const fromDoor = (point: Pose) => ({
  ...point,
  yaw: point.yaw > 0 ? point.yaw - Math.PI : point.yaw + Math.PI,
});
