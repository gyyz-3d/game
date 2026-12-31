import type { Pose } from "./types";

// A fictional school day in game time. Fixed, accelerated and Guiyang
// clocks all use this same timetable. Never seed a crowd from wall time.
export type Period =
  | "quiet"
  | "arrival"
  | "lesson"
  | "break"
  | "return"
  | "meal"
  | "sports"
  | "study"
  | "home";

const bells = [
  8 * 60 + 45,
  9 * 60 + 50,
  10 * 60 + 40,
  14 * 60 + 45,
  15 * 60 + 40,
];

export function periodAt(hour = 11): Period {
  const minute = Math.floor(hour * 60 + 1e-7);
  if (minute < 6 * 60 + 15 || minute >= 22 * 60 + 30) return "quiet";
  if (minute < 8 * 60) return "arrival";
  if (minute >= 21 * 60) return "home";
  if (minute >= 18 * 60 + 40) return "study";
  if (minute >= 17 * 60 + 50) return "meal";
  if (minute >= 16 * 60 + 25) return "sports";
  if (minute >= 13 * 60 + 15 && minute < 14 * 60) return "return";
  if (minute >= 11 * 60 + 40 && minute < 13 * 60 + 15) return "meal";
  for (const bell of bells) {
    if (minute >= bell && minute < bell + 10) return "break";
    if (minute >= bell + 10 && minute < bell + 20) return "return";
  }
  return "lesson";
}

// Reuse only surveyed seats, queues and corridors. Thin the crowd in
// stable cohorts, so returning to a place restores the same neighbours.
export function attending(
  room: string,
  period: Period,
  index: number,
  seated: boolean,
) {
  if (period === "quiet") return false;
  const smallGroup = index % 4 === 0;
  switch (room) {
    case "class":
    case "bridge":
    case "science":
      if (period === "lesson" || period === "return") return true;
      if (period === "break") return !seated || index % 2 === 0;
      if (period === "study") return seated && index % 3 !== 2;
      return period !== "home" && smallGroup;
    case "dining":
      return period === "meal" || period === "arrival" ||
        (period !== "home" && period !== "study" && index % 6 === 0);
    case "gym":
      return period === "sports" || (period === "lesson" && smallGroup);
    case "library":
      return period === "study" || period === "lesson" ||
        (period !== "home" && smallGroup);
    case "dorm":
      return period === "home" || period === "arrival" || period === "meal";
    case "concert":
      return period === "sports" || period === "lesson" ||
        (period === "study" && smallGroup);
    default:
      return period !== "home";
  }
}

// A pair follows parallel, separately capsule-tested lines, in local
// metres from each map stop. The teaching wings share the same plan.
type Walk = [
  stop: string,
  x: number,
  z: number,
  endX: number,
  endZ: number,
  fraction: number,
  periods: Period[],
  jog?: boolean,
];
const change: Period[] = ["arrival", "break", "return", "meal", "sports"];
export const walks: Walk[] = [
  ["entrance", 2.2, .85, 2.2, -18, .34, ["arrival"]],
  ["entrance", 4.5, .85, 4.5, -18, .63, ["arrival"]],
  ...["dezhong-study", "qiyi-study", "senxun-study"].flatMap((id): Walk[] => [
    [id, 1.1, -4.65, 13, -4.65, .29, change],
    [id, 1.1, -1.8, 13, -1.8, .57, change],
  ]),
  ["dining", -3.45, 11, -3.45, -7, .54, ["meal"]],
  ["hall-3", -3.2, 9, -3.2, -7, .48, ["meal"]],
  ["hall-6", -3.8, -7, -3.8, 6, .42, ["meal"]],
  ["sport", -13, 4.3, 9, 4.3, .3, ["sports"], true],
  ["south-courts", 3.85, -13.5, 3.85, -3.7, .36, ["sports"], true],
  ["library", 10, -1.2, 1.6, -1.2, .54, ["study"]],
  ["residences", -7, -3.85, 9, -3.85, .65, ["home", "arrival"]],
  ["residences", -7, 1.3, 9, 1.3, .34, ["home", "arrival"]],
];

// Upper speed bound along the surveyed line. Walkers can yield without
// stepping sideways into an unchecked wall, desk or adjacent lane.
export function clearSpeed(
  walker: Pose,
  obstacle: Pose,
  ux: number,
  uz: number,
  dt: number,
) {
  const x = obstacle.x - walker.x, z = obstacle.z - walker.z;
  const ahead = ux * x + uz * z;
  if (
    Math.abs(obstacle.y - walker.y) > 1.6 || ahead <= 0 ||
    Math.abs(ux * z - uz * x) >= .78
  ) return Infinity;
  return Math.max(0, (ahead - .82) / Math.max(.38, dt));
}
