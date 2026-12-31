import { teaching as courts } from "./collision-footprints";
import type { Pose, TextPair } from "./types";

export interface Portal {
  room: number;
  slot: number;
  label: TextPair;
  outside: Pose;
  inside: Pose;
  radius: number;
  // Depth of the approach from the exterior landing to the old threshold.
  apron: number;
}

// Preserve the gate order in 4210 nav.zlib. Both poses look at the doorway,
// so face the other way on arrival. The inside point is set back from the
// seam to allow the full walking capsule to fit between the door and furniture.
const point = (x: number, y: number, z: number, yaw: number): Pose => ({
  x,
  y,
  z,
  yaw,
});
function gate(
  room: number,
  slot: number,
  zh: string,
  en: string,
  outside: Pose,
  inside: Pose,
  radius: number,
  apron = 0,
): Portal {
  return { room, slot, label: { zh, en }, outside, inside, radius, apron };
}

function teaching(
  room: number,
  slot: number,
  zh: string,
  en: string,
  block: number,
) {
  // Stand beside the study doors, clear of the through aisle and stairs.
  const [cx, cz] = courts[block];
  const c = Math.cos(.075), s = Math.sin(.075);
  const approach = (v: number, y: number, yaw: number) =>
    point(cx - 7 * c - v * s, y, cz - 7 * s + v * c, yaw - .075);
  const north = approach(-3.35, .32, Math.PI);
  const south = approach(8.1, .12, 0);
  const east = slot === 2;
  const y = east ? -3.03 : .02, z = east ? 105.38 : 0;
  return [
    gate(
      room,
      slot,
      zh + " · 北门",
      en + " · North door",
      north,
      point(east ? 4.995 : 5.975, y, z, -Math.PI / 2),
      1.26,
    ),
    gate(
      room,
      slot + 1,
      zh + " · 南门",
      en + " · South door",
      south,
      point(east ? -4.006 : -3.026, y, z, Math.PI / 2),
      .951,
    ),
  ];
}

function front(x: number, z: number, y = .02) {
  return point(x, y, z, Math.PI);
}
const dining = front(-9.164, -1.265);
const dorm = front(0, 1.976);
const residences = [
  [5, 247.756, 134.577, .06],
  [1, 177.756, 100.577, .06],
  [4, 243.756, 96.577, .06],
  [3, 240.63, 55.584, .05],
  [2, 174.567, 59.587, .045],
  [6, 288.692, 145.473, -.72],
  [7, 362.212, 153.596, .82],
  [8, 229.944, 12.565, .075],
  [9, 283.944, 5.565, .075],
];

export const portals: Portal[] = [
  ...teaching(
    0,
    0,
    "德忠楼",
    "Dezhong",
    0,
  ),
  gate(
    1,
    0,
    "第三食堂",
    "Canteen 3",
    point(113.772, -1.188, 143.121, Math.PI - 1.53),
    dining,
    1.345,
  ),
  gate(
    1,
    1,
    "第三食堂",
    "Canteen 3",
    point(113.282, -1.207, 131.131, Math.PI - 1.53),
    dining,
    1.345,
  ),
  ...residences.map(([n, x, z, yaw], slot) =>
    gate(
      2,
      slot,
      "学生公寓 · " + n + " 栋",
      "Residence " + n,
      point(x, .08, z, yaw),
      dorm,
      .974,
    )
  ),
  gate(
    3,
    0,
    "图书馆正门",
    "Library entrance",
    point(213.452, 2.625, 267.102, .04 - Math.PI / 2),
    front(0, 14.426),
    1.408,
  ),
  ...teaching(
    4,
    0,
    "其毅楼",
    "Qiyi",
    1,
  ),
  ...teaching(
    4,
    2,
    "森璕楼",
    "Senxun",
    2,
  ),
  gate(
    5,
    0,
    "科技艺术馆",
    "Science and Art Centre",
    point(384.219, 2.82, 409.873, .2171),
    front(0, 5.275),
    1.128,
  ),
  gate(
    6,
    0,
    "学生超市",
    "Campus store",
    point(101.415, -1.620, 159.138, .0408),
    front(0, -1.266),
    1.158,
    2.2,
  ),
  // The rebuilt oval arena has its glazed ground-floor entrance on the south.
  gate(
    7,
    0,
    "原体育馆",
    "Original gymnasium",
    point(115.424, .90, 520.772, -.036),
    front(0, 19.334, .026),
    1.385,
  ),
  gate(
    8,
    0,
    "音乐厅南门",
    "Concert Hall · South door",
    point(485.765, .08, 432.878, .593),
    front(0, 16.457, 4.31),
    1.375,
    2.2,
  ),
];

// L 2/5/8 use the ground-floor study room. The eastern wing is one
// storey lower at the far end of the glass bridge.
export const studySpawns: Pose[] = [
  point(2.66, .02, -7.079, .576),
  point(2.66, .02, -7.079, .576),
  point(1.68, -3.03, 98.301, .576),
];
