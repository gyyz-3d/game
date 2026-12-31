import { diningSeats, type RoomLife } from "./room-life";
import { counterX, menu } from "./dining-menu";
import type { Language, Pose } from "./types";

const arrows = ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"];
const windows = menu.map(({ z }): [number, number] => [counterX, z]);

// Bearings are relative to the player's view. This indicates the actual
// seat or window, without asking the player to walk through the tables.
export function mealTarget(life: RoomLife, pose: Pose) {
  const full = life.phase === "carrying";
  if (!full && life.phase !== "returning") return;
  const action = life.near(pose);
  if (full ? action?.seat : action?.cue === "smeal") return;
  let range = Infinity, angle = 0;
  for (const [x, z] of full ? diningSeats : windows) {
    const dx = x - pose.x, dz = z - pose.z;
    const d = Math.hypot(dx, dz);
    if (d >= range) continue;
    range = d;
    angle = Math.atan2(-dx, -dz);
  }
  return { full, range, yaw: angle };
}

export function mealBearing(life: RoomLife, pose: Pose, lang: Language) {
  const targetSeat = mealTarget(life, pose);
  if (!targetSeat) return;
  const { full, range, yaw } = targetSeat;
  const angle = pose.yaw - yaw;
  const direction = arrows[(Math.round(angle * 4 / Math.PI) % 8 + 8) % 8];
  const target = lang === "zh"
    ? (full ? "空座" : "还盘")
    : (full ? "Seat" : "Return");
  return target + "  " + direction + "  " + Math.round(range) + " m";
}
