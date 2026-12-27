import { teaching } from "./collision-footprints";
import { type CampusPhysics, spawns } from "./physics";
import type { Landmark, Pose } from "./types";

// Ground-level observation points. A tour pin is often on a roof or inside
// a statue. Only its horizontal bearing is used for the initial view.
const viewpoints: Record<string, [number, number]> = {
  residences: [211, 85],
  dining: [125, 105],
  history: [85, 170],
  clinic: [207, 189],
  "faculty-residence": [340, 6],
  "changhong-boya": [181, 136],
  "campus-supermarket": [95, 160],
  "hall-3": [116, 143],
  "hall-2": [113, 105],
  "history-wall": [105, 173],
  mofan: [47, 172],
  "zhongshan-gate": [42, 44],
  "dorm-1": [177, 103],
  "dorm-2": [174, 63],
  "dorm-3": [240, 59],
  "dorm-4": [243, 100],
  "dorm-5": [247, 138],
  "dorm-6": [286, 149],
  "dorm-7": [365, 157],
  "dorm-8": [230, 16],
  "dorm-9": [284, 10],
  sport: [156, 424],
  west: [87, 292],
  "daxia-gym": [123, 418],
  pool: [118, 427],
  gym: [115, 529],
  "west-flags": [120, 329],
  "west-football": [116, 304],
  "shiyuan-gate": [38, 475],
  admin: [290, 482],
  "yiqun-model": [290.76, 465],
  yongxin: [292, 431],
  "west-bike-shed": [253, 541.5],
  "east-bike-shed": [323, 546.5],
  "lakeside-sculpture": [299, 65],
  badminton: [366, 488],
  "east-extension": [636, 472],
  dezhong: [226, 506],
  courts: [354, 515],
  skybridge: [398, 488],
  senxun: [452, 524],
  yucui: [399, 223],
  science: [387, 423],
  music: [487, 436],
  academy: [298, 427.6],
  "spring-fruit": [290, 544],
  "plaza-flags": [282, 525],
  "bi-garden": [276, 437],
  "centenary-roots": [284, 426],
  "li-duanfen": [295, 431],
  pavilion: [294, 415],
  centenary: [183, 267],
  zhuguang: [556, 413],
  yiqi: [195, 318],
  east: [523, 484],
  basketball: [606, 502],
  "south-courts": [525, 577],
  "east-football": [549, 504],
  "daxia-gate": [500, 598],
  international: [618, 340],
  "international-dining": [542, 364],
  "intl-services": [615, 319],
  "international-life": [631, 316],
  "intl-gate": [589, 391],
  "hall-5": [546, 350],
  "hall-6": [588, 367],
  "dorm-10": [650, 315],
  "dorm-11": [653, 273],
};

const wingIds = ["dezhong", "qiyi", "senxun"].flatMap((block) =>
  ["arcade", "study", "lab"].map((wing) => block + "-" + wing)
);

export function waypoints(
  physics: CampusPhysics,
  landmarks: Landmark[],
): Record<string, Pose> {
  const points: Record<string, Pose> = {};
  const wings = wingPoints(physics);
  for (const { id, anchor } of landmarks) {
    if (
      id === "entrance" || id === "lake" || id === "library" || id === "nanming"
    ) {
      points[id] = spawns[id];
      continue;
    }
    const wing = wingIds.indexOf(id);
    if (wing !== -1) {
      points[id] = wings[wing];
      continue;
    }
    const [x, z] = viewpoints[id];
    const y = physics.standing(x, z);
    if (y === undefined) throw new Error("Blocked viewpoint: " + id);
    points[id] = { x, y, z, yaw: Math.atan2(x - anchor[0], z - anchor[2]) };
  }
  return points;
}

export function closestStop(
  pose: Pose,
  points: Record<string, Pose>,
): string | undefined {
  let first = Infinity, second = Infinity, nearest: string | undefined;
  for (const id in points) {
    const { x, z } = points[id];
    const distance = Math.hypot(x - pose.x, z - pose.z);
    if (distance < first) {
      second = first;
      first = distance;
      nearest = id;
    } else if (distance < second) second = distance;
  }
  if (first <= 24 && second - first >= 2) return nearest;
}

// Legacy L selector order: Dezhong, Qiyi, Senxun, north to south in each.
// The north gallery faces the courts, the south gallery faces the garden.
export function wingPoints(campus: CampusPhysics): Pose[] {
  const angle = .075, c = Math.cos(angle), s = Math.sin(angle);
  return teaching.flatMap(([cx, cz], i) => {
    const north = i === 2 ? 14 : -14;
    return [[north, -20.2], [-2.7, 13.5], [-2.7, 21.5]].map(([a, b], wing) => {
      const x = cx + a * c - b * s, z = cz + a * s + b * c;
      const y = campus.standing(x, z);
      if (y === undefined) {
        throw new Error("Blocked teaching wing: " + (i * 3 + wing));
      }
      return { x, y, z, yaw: wing === 2 ? Math.PI - angle : -angle };
    });
  });
}
