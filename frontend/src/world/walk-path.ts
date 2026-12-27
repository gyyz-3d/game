import { sportLanes } from "./collision-sport";
import { trail } from "./collision-terrain";
import { type CampusPhysics, probeInterval } from "./physics";
import type { Pose } from "./types";

type Point = [x: number, z: number, level?: number];

// Ground links follow the GLB centre lines. Preserve the exact landings
// through Yiqun, the two bridges, the academy and the recessed court.
const lanes: Point[][] = [
  [
    [300, 557],
    [299, 542],
    [298.6, 538],
    [299.2, 529],
    [299.5, 520],
    [289, 516],
    [290, 482],
    [290.76, 465],
    [286.93, 462.76],
    [287.28, 452.96],
    [291.6, 442],
    [292, 437],
    [292, 433],
    [283.6, 434.8],
    [276, 437],
  ],
  // Both aisles around Yiqun's model table connect to the crossing.
  [[290.76, 465], [294.73, 463.03], [295.07, 453.24], [291.6, 442]],
  [[180, 542], [253, 541.5], [277.1, 542]],
  [[299, 542], [323, 546.5], [398, 550], [398, 578]],
  [[275, 557], [277.1, 542], [277.4, 538], [277.8, 529], [278.1, 520], [
    289,
    516,
  ]],
  [
    [292, 433],
    [308.32, 433],
    [308.32, 427.6],
    [308.32, 422],
    [308.32, 410.55],
    [297, 410.55],
    [297, 415],
    [294, 415],
    [289.38, 415],
    // Descend the west stairs to the lawn and pass the east end of
    // the garden wall, keeping the moon doorway out of the route.
    [280.8, 415.9],
    [280.8, 423.5],
    [283.6, 427],
    [283.6, 434.8],
  ],
  [
    [185, 439],
    [257, 442],
    [291.6, 442],
    [384, 439],
    [437, 442],
    [
      500,
      442,
    ],
  ],
  [[308.32, 433], [384, 439]],
  [[292, 433], [298, 427.6], [308.32, 427.6]],
  [[185, 439], [193.55, 467]],
  [[384, 439], [384, 426], [411, 418], [427, 418], [437, 442]],
  [
    [183, 194],
    [185, 275],
    [185, 355],
    [185, 423],
    [185, 439],
    [180, 542],
    [180, 569],
    [273, 571],
    [273, 586],
    [299, 586],
    [299, 573],
    [398, 578],
    [500, 575],
  ],
  [[275, 557], [273, 571]],
  [[300, 557], [299, 573]],
  [[398, 578], [398, 487], [398, 441], [384, 439]],
  [[185, 423], [120, 423], [55, 423], [55, 525], [115, 530], [180, 542]],
  [[55, 423], [55, 357], [55, 193], [34, 189], [34, 171], [34, 44]],
  [[117, 350], [176, 340], [185, 275]],
  [[55, 357], [55, 362], [117, 350], [108, 331], [116, 273], [108, 238], [
    106,
    191,
  ], [183, 194]],
  [[117, 350], [185, 355]],
  [[34, 171], [67, 171], [120, 171], [148, 171], [183, 194]],
  [[120, 171], [120, 105], [120, 41], [145, 25], [210, 25], [309, 25], [
    309,
    10,
  ], [365, 10]],
  [[148, 171], [145, 105], [145, 25]],
  [[145, 105], [210, 105], [210, 145], [174, 145], [148, 171]],
  [[210, 145], [210, 105], [210, 62], [210, 25]],
  [[210, 62], [267, 62], [294, 62], [308, 68]],
  [[183, 194], [270, 178], [308, 169], [321, 153], [319, 119], [308, 99], [
    308,
    68,
  ]],
  [[319, 119], [352, 118], [375, 123], [382, 160]],
  [
    [500, 575],
    [500, 442],
    [508, 426],
    [523, 426],
    [555, 414],
    [580, 425],
    [595.4, 426],
    [594.8, 436],
    [603.2, 436.5],
    [
      604,
      502,
    ],
  ],
  [[595.4, 426], [632, 427], [636, 472], [639, 472], [646.2, 472], [
    648,
    472,
    4.435,
  ]],
  [[555, 414], [590, 393], [590, 341], [615, 340], [616, 317], [617, 276], [
    650,
    276,
  ]],
  [[523, 426], [527, 438], [523, 484], [551, 488]],
  [
    [523, 426],
    [548, 437],
    [551, 488],
    [558, 517],
    [551, 550],
    [512.5, 547.65],
    [500, 575],
  ],
  [[580, 425], [551, 488]],
  [[180, 542], [183, 506], [191.4, 496], [225.3, 498.5], [226, 506]],
  [[213.55, 467.81], [193.55, 467], [191.4, 496]],
  [[341.55, 476.81], [321.55, 476], [319.4, 505], [353.3, 507.5], [354, 515]],
  [[289, 516], [319.4, 505]],
  [
    [467.47, 486.91],
    [468, 484.5],
    [487.6, 486],
    [485.2, 518.1],
    [451.3, 515.5],
    [452, 524],
  ],
  [[398, 487], [398, 515], [387.2, 510], [353.3, 507.5]],
  [[398, 515], [398, 529], [410, 529], [417.5, 512.9], [451.3, 515.5]],
  [[485.2, 518.1], [500, 528], [500, 486], [500, 442]],
  [[487.6, 486], [500, 486]],
  [[183, 194], ...trail.slice(0, -1), [617, 276]],
  ...sportLanes(),
];

function range(a: Pick<Pose, "x" | "z">, b: Pick<Pose, "x" | "z">) {
  return Math.hypot(b.x - a.x, b.z - a.z);
}

interface Junction {
  x: number;
  z: number;
  level?: number;
  next: Junction[];
}

const junctions: Junction[] = [];
for (const line of lanes) {
  let prev: Junction | undefined;
  for (const [x, z, level] of line) {
    let point = junctions.find((p) =>
      p.x === x && p.z === z && p.level === level
    );
    if (!point) {
      point = { x, z, level, next: [] };
      junctions.push(point);
    }
    if (prev) {
      point.next.push(prev);
      prev.next.push(point);
    }
    prev = point;
  }
}

// Attach both ends to the nearest visible junction, then search the small
// static road network. This also works after interrupting an active tour.
function byRoad(physics: CampusPhysics, start: Pose, target: Pose) {
  const attach = (p: Pose) => {
    const near = [...junctions].sort((a, b) => range(a, p) - range(b, p)).slice(
      0,
      12,
    );
    return near.find((j) => {
      if (range(j, p) > 115) return false;
      const y = physics.standing(j.x, j.z, "walk", 0, j.level);
      return y !== undefined &&
        physics.passable(p, { x: j.x, z: j.z, y, yaw: 0 });
    });
  };
  const first = attach(start), end = attach(target);
  if (!first || !end) return;

  const cost = new Map([[first, range(start, first)]]);
  const previous = new Map<Junction, Junction>();
  const frontier = new Set([first]);
  // Near the portal the two levels overlap on the map, but changing
  // floors takes a full return around the curved external staircase.
  const gallery = Math.abs((first.level ?? 0) - (end.level ?? 0)) > 4.5;
  const budget = Math.max(3.7 * range(start, target) + 55, gallery ? 165 : 0);
  while (frontier.size) {
    let current = first, best = Infinity;
    for (const j of frontier) {
      const score = cost.get(j)! + range(j, end);
      if (score < best) {
        current = j;
        best = score;
      }
    }
    if (best > budget) return;
    if (current === end) {
      const path = [target];
      for (let j: Junction | undefined = current; j; j = previous.get(j)) {
        if (range(j, start) < .17 || range(j, target) < .17) continue;
        const y = physics.standing(j.x, j.z, "walk", 0, j.level);
        if (y === undefined) return;
        const point = { x: j.x, z: j.z, y, yaw: 0 };
        if (!physics.passable(point, path[path.length - 1])) return;
        path.push(point);
      }
      if (physics.passable(start, path[path.length - 1])) return path.reverse();
      return;
    }
    frontier.delete(current);
    for (const n of current.next) {
      const c = cost.get(current)! + range(current, n);
      if (c >= (cost.get(n) ?? Infinity)) continue;
      cost.set(n, c);
      previous.set(n, current);
      frontier.add(n);
    }
  }
}

interface Node {
  point: Pose;
  previous?: Node;
  cost: number;
  score: number;
}

export function pathTo(
  physics: CampusPhysics,
  start: Pose,
  target: Pose,
): Pose[] {
  const height = physics.standing(target.x, target.z, "walk", 0, target.y);
  if (height === undefined || Math.abs(target.y - height) > .28) return [];
  const distance = range(start, target);
  // A walkable grade over the forest ridge need not be a straight line
  // of sight. In that case prefer the trail instead of crossing the slope.
  const sight = physics.cameraDistance([start.x, start.y + 1.6, start.z], [
    target.x,
    target.y + 1.6,
    target.z,
  ]);
  if (
    sight >=
      Math.hypot(target.x - start.x, target.y - start.y, target.z - start.z) -
        .001 && physics.passable(start, target)
  ) return [target];

  const floor = (x: number, z: number) => {
    const y = physics.standing(x, z);
    return y === undefined ? null : { x, y, z, yaw: 0 };
  };

  const road = !physics.interior && byRoad(physics, start, target);
  if (road) return road;

  // Weighted A* on a local grid. Budget the collision probes, not frames.
  const cell = Math.max(.9, Math.min(9, distance / 14));
  const frontier = new Map<number, Node>();
  const visited = new Set<number>();
  const levels = new Map<number, Pose | null>();
  frontier.set(0, { point: start, cost: 0, score: distance });
  const key = (ix: number, iz: number) => (ix + 2048) * 4096 + iz + 2048;
  let probes = 0;
  while (frontier.size && probes < 5000) {
    let id = 0, best = Infinity;
    for (const [i, { score }] of frontier) {
      if (score < best) {
        best = score;
        id = i;
      }
    }
    const current = frontier.get(id)!;
    frontier.delete(id);
    visited.add(id);
    const here = current.point;
    const remaining = range(here, target);
    if (id !== 0 && remaining < cell * 2 && physics.passable(here, target)) {
      const path: Pose[] = [target];
      for (
        let node: Node | undefined = current;
        node?.previous;
        node = node.previous
      ) {
        if (
          range(node.previous.point, path[path.length - 1]) > cell * 6 ||
          !physics.passable(node.previous.point, path[path.length - 1])
        ) {
          path.push(node.point);
        }
      }
      return path.reverse();
    }
    const offer = (id: number, x: number, z: number) => {
      if (visited.has(id)) return;
      let point = levels.get(id);
      if (point === undefined) {
        point = floor(x, z);
        levels.set(id, point);
      }
      if (!point) return;
      const length = range(here, point);
      const cost = current.cost + length;
      if ((frontier.get(id)?.cost ?? Infinity) <= cost) return;
      probes += Math.ceil(length / probeInterval);
      if (!physics.passable(here, point)) return;
      frontier.set(id, {
        point,
        previous: current,
        cost,
        score: cost + 1.18 * range(point, target),
      });
    };
    const ix = Math.round((here.x - start.x) / cell),
      iz = Math.round((here.z - start.z) / cell);
    for (let i = ix - 1; i <= ix + 1; i++) {
      for (let j = iz - 1; j <= iz + 1; j++) {
        if (i || j) offer(key(i, j), start.x + i * cell, start.z + j * cell);
      }
    }
  }
  return [];
}
