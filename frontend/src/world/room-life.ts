import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
} from "three";
import type { Wardrobe } from "./walker";
import { release } from "./stream";
import type { Pose, TextPair } from "./types";

export interface RoomAction {
  label: TextPair;
  note?: TextPair;
  seat?: Pose;
  cue?: "sbell" | "smeal" | "spiano";
  backpack?: boolean;
  greet?: boolean;
}

const text = (zh: string, en: string): TextPair => ({ zh, en });
const pickup = {
  label: text("拿起书包", "Pick up backpack"),
  note: text("已背上书包", "Backpack on"),
  backpack: true,
};
const putBack = {
  label: text("放回书包", "Put backpack back"),
  note: text("书包已放回寝室", "Backpack returned to the dorm"),
  backpack: false,
};
const meal: RoomAction = {
  label: text("打一份三食堂烫菜", "Order tangcai"),
  note: text("打好烫菜了，找个座位吧", "Your tangcai is ready. Find a seat."),
  cue: "smeal",
};
const returnTray: RoomAction = {
  label: text("放回餐盘", "Return tray"),
  note: text("餐盘已放回", "Tray returned"),
  cue: "smeal",
};
const lunch = text("在餐桌旁坐下", "Sit at the table");
const eat: RoomAction = {
  label: text("坐下吃烫菜", "Sit down to eat"),
  note: text(
    "烫菜、米饭和蘸水，开饭了",
    "Tangcai, rice and dipping sauce. Enjoy!",
  ),
  cue: "smeal",
};

// 4210 nav.zlib → rooms[].points. Retain the horizontal radius and floor
// height. In GLB space (x, y, z) = (x, height, -north), yaw = -heading.
// Unlike the source floor-based avatar, our seated pose uses the seat top.
type Point = [
  x: number,
  y: number,
  z: number,
  radius: number,
  action: RoomAction,
];

function deskPoints(dx: number, dy: number, dz: number): Point[] {
  const points: Point[] = [];
  const selfStudy = text("坐下自习", "Sit down for self-study");
  const study = text("坐下学习", "Sit down to study");
  const seat = (
    x: number,
    y: number,
    z: number,
    r: number,
    label: TextPair,
    yaw = 0,
    height = .5,
    offset = 0,
  ) => {
    points.push([x + dx, y + dy, z + dz, r, {
      label,
      seat: { x: x + dx + offset, y: y + dy + height, z: z + dz, yaw },
    }]);
  };
  for (const y of [0, 3.73]) {
    seat(1.353, y, -9.556, 1.234, selfStudy, Math.PI / 2);
  }
  seat(
    .86,
    3.73,
    3.704,
    1.21,
    text("坐下听课", "Sit in on class"),
    0,
    .46,
    .008,
  );
  points.push([5.14 + dx, 3.73 + dy, 4.779 + dz, 1.63, {
    label: text("敲响下课铃", "Ring the school bell"),
    note: text("第五节下课了", "Fifth period is over"),
    cue: "sbell",
  }]);
  for (const z of [3.49, -7.858]) seat(1.26, 7.46, z, 1.19, study);
  for (const y of [11.19, 14.92]) {
    for (const z of [4.039, -7.309]) seat(1.433, y, z, 1.26, study);
  }
  return points;
}

function gallery(): Point[] {
  const points: Point[] = [];
  const physics = text("物理学", "Physics");
  for (let floor = 0; floor < 5; floor++) {
    const board = (
      x: number,
      y: number,
      z: number,
      subject: TextPair,
      radius = 1.036,
    ) => {
      const label = text(subject.zh + " · 学科展板", subject.en + " exhibit");
      points.push([x, 3.73 * floor + y, z, radius, { label, note: label }]);
    };
    board(19.815, .04, 26.623, physics, 1.03);
    board(19.815, -3.01, 78.812, physics, 1.03);
    board(28.102, -3.05, 68.995, text("材料科学", "Materials Science"));
    board(32.028, -3.05, 68.995, physics);
    board(
      28.102,
      -6.1 / 3,
      57.4982,
      text("中国语言文学", "Chinese Language and Literature"),
    );
    board(32.028, -6.1 / 3, 58.8368, text("心理学", "Psychology"));
    board(28.102, -3.05 / 3, 47.065, text("教育学", "Education"));
    board(32.028, -3.05 / 3, 47.065, text("临床医学", "Clinical Medicine"));
    board(28.102, 0, 35.855, text("建筑学", "Architecture"));
    board(32.028, 0, 35.855, text("法学", "Law"));
  }
  return points;
}

const classroom = deskPoints(0, 0, 0);
const stillLife = text(
  "静物写生 · 观察明暗与投影",
  "Still life · Study light, shade and cast shadows",
);
const points: Record<string, Point[]> = {
  class: classroom,
  bridge: [...classroom, ...deskPoints(-.98, -3.05, 105.38), ...gallery()],
  dining: [
    [9.033, 0, -4.737, 1.277, meal],
    ...[[-5.842, -3.594], [5.315, -3.594], [-8.504, -8.868], [2.396, -8.868]]
      .map((
        [x, z],
      ): Point => [x, 0, z, 1.394, {
        label: lunch,
        seat: { x, y: .465, z, yaw: 0 },
      }]),
  ],
  dorm: [[-2.965, 0, -1.301, .849, pickup], [1.653, 0, -1.301, .849, pickup]],
  library: [
    [-7.519, 0, 11.01, 1.272, {
      label: text("翻阅本月期刊", "Browse this month’s journals"),
      note: text(
        "本期推荐 · 城市建筑与校园地理",
        "Editor’s pick · Urban Architecture and Campus Geography",
      ),
    }],
    [7.426, 0, 8.75, 1.26, {
      label: text("坐下阅读", "Sit down to read"),
      seat: { x: 7.426, y: .5, z: 8.75, yaw: 0 },
    }],
  ],
  science: [
    [-1.794, 3.96, -1.495, 1.152, {
      label: text("坐在画架前写生", "Sit at the easel"),
      seat: { x: -1.794, y: 4.46, z: -1.495, yaw: Math.PI },
    }],
    [0, 3.96, 4.079, 1.564, { label: stillLife, note: stillLife }],
  ],
  concert: [
    ...[[.39, -6.662], [1.755, .646], [3.12, 7.954]].map((
      [y, z],
    ): Point => [-3.418, y, z, .97, {
      label: text("在观众席坐下", "Take a seat"),
      seat: { x: -3.418, y: y + .49, z, yaw: 0 },
    }]),
    [-.5043, 1.05, -15.4344, 2.344, {
      label: text("弹奏一段钢琴曲", "Play the piano"),
      note: text("音乐厅 · 午后练习曲", "Concert Hall · Afternoon Étude"),
      cue: "spiano",
    }],
  ],
};

// A meal uses two instanced draws on the existing 79 cm tabletop.
function lunchTray() {
  const tray = new Group();
  const material = new MeshStandardMaterial({ roughness: .6 });
  const parts = (shape: BoxGeometry | CylinderGeometry, rows: number[][]) => {
    const mesh = new InstancedMesh(shape, material, rows.length);
    for (const [index, [x, y, z, w, h, d, color]] of rows.entries()) {
      mesh.setMatrixAt(
        index,
        new Matrix4().makeScale(w, h, d).setPosition(x, y, z),
      );
      mesh.setColorAt(index, new Color(color));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
    tray.add(mesh);
  };
  parts(new BoxGeometry(), [
    [0, .006, 0, .36, .012, .237, 0x8babb5],
    [.148, .017, 0, .005, .007, .214, 0x693a1f],
    [.159, .017, 0, .005, .007, .214, 0x693a1f],
  ]);
  parts(new CylinderGeometry(.5, .38, 1, 16), [
    [-.072, .048, 0, .177, .072, .177, 0xeeeeea],
    [-.072, .084, 0, .156, .005, .156, 0x996032],
    [-.092, .09, -.018, .069, .013, .044, 0x598238],
    [-.044, .089, .026, .052, .013, .046, 0xe49849],
    [.077, .043, -.045, .115, .062, .115, 0x476f99],
    [.077, .074, -.045, .101, .016, .101, 0xfff6de],
    [.076, .032, .065, .075, .039, .075, 0xeceee7],
    [.076, .051, .065, .062, .005, .062, 0x96351c],
  ]);
  return tray;
}

export class RoomLife {
  private readonly locations: Point[];
  private serving = false;
  get carrying() {
    return this.serving;
  }
  private tray?: Group;
  constructor(key: string, private root: Group, private backpack = false) {
    this.locations = points[key] ?? [];
  }

  near(pose: Pose): RoomAction | undefined {
    let nearest: RoomAction | undefined;
    let range = Infinity;
    for (const [x, y, z, radius, action] of this.locations) {
      if (Math.abs(pose.y - y) >= .72) continue;
      const distance = Math.hypot(pose.x - x, pose.z - z);
      if (distance < radius && distance < range) {
        nearest = action;
        range = distance;
      }
    }
    if (nearest === pickup && this.backpack) return putBack;
    if (nearest === meal && this.serving) return returnTray;
    if (nearest?.label === lunch && this.serving) {
      return { ...eat, seat: nearest.seat };
    }
    return nearest;
  }

  interact(pose: Pose, models?: Wardrobe): RoomAction | undefined {
    const action = this.near(pose);
    if (!action) return;
    if (action.backpack !== undefined) this.backpack = action.backpack;
    if (action.cue === "smeal") {
      this.serving = action === meal;
      if (action.seat) {
        this.tray = models?.lunch() ?? lunchTray();
        this.tray.position.set(action.seat.x, .938, action.seat.z - .427);
        this.root.add(this.tray);
      }
    }
    return action;
  }

  update(dt: number) {
    if (this.tray) {
      this.tray.position.y = Math.max(.793, this.tray.position.y - dt * .45);
    }
  }

  stand() {
    if (this.tray) release(this.tray);
    this.tray = undefined;
  }

  dispose() {
    this.stand();
  }
}
