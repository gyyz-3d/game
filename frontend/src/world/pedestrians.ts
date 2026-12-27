import { Group } from "three";
import type { Wardrobe } from "./walker";
import { Avatar, type Suit } from "./avatar";
import { Greeting } from "./room-people";
import type { CampusPhysics } from "./physics";
import type { Environment, Language, Pose } from "./types";

// Short walks along the actual plazas and footpaths, in metres relative
// to the same observation points as the map. A single offset is a bystander.
const routes: [string, number, number, number?, number?][] = [
  ["entrance", -3, -2.5],
  ["entrance", 2, -6, 12, -10],
  ["entrance", -11, -27, -10, -5],
  ["entrance", 12, -31, 5, -19],
  ["admin", -2, -5],
  ["nanming", 1.75, -3.5],
  ["nanming", 1.3, -10, 4, -16],
  ["nanming", 1.6, 3, 2.4, 16],
  ["library", 2.5, 2],
  ["library", 3, -4, 13, -5],
  ["library", -4, -14, 4, -15],
  ["library", -6, 6, -6, 35],
  ["library", -6, -25, -6, -45],
  ["lake", -3.2, -2],
  ["lake", -5, -3, -21, -3],
  ["lake", 1, 8, -1, 21],
  ["dining", -3, 0, -4, 25],
  ["residences", -1, 15, 20, 15],
  ["history", 3, 2, 24, 2],
  ["residences", -3, 8, -5, 32],
  ["west", -3, 0, -3, 20],
  ["daxia-gym", -2, 0, -20, 1],
  ["daxia-gym", 9, -1, 32, -2],
  ["gym", 22, 4, 46, 6],
  ["academy", 8, 5, 8, -14],
  ["bi-garden", -5, 3, -18, 3],
  ["science", -2, 1],
  ["science", 0, 18, 15, 20],
  ["yiqi", -14, -5, -14, 20],
  ["east", -14, 4, -14, 23],
  ["basketball", 25, -16, 25, 7],
  ["south-courts", -4, 3, 17, 3],
  ["international", -4, 1, -4, 8],
  ["intl-gate", 1, 13, 1, 27],
  ["hall-6", 2, 1],
  ["intl-services", 6, 8, 6, 25],
  ["music", 6, 18, -13, 17],
  ["courts", 1, 34, 23, 36],
  ["senxun", 25, 34, 2, 32],
  ["sport", 18, 6, 18, 27],
];
type Lane = {
  from: Pose;
  to: Pose;
  length: number;
  visitor: number;
  checked?: boolean;
};
const range = (a: Pose, b: Pose) => Math.hypot(a.x - b.x, a.z - b.z);
const bearing = (a: Pose, b: Pose) => Math.atan2(a.x - b.x, a.z - b.z);

class Student {
  readonly avatar: Avatar;
  readonly pose: Pose = { x: 0, y: 0, z: 0, yaw: 0 };
  lane?: Lane;
  private fraction = 0;
  private direction = 1;
  private pause = 0;
  private waving = 0;
  private pace: number;
  constructor(private index: number, suit: Suit) {
    this.avatar = new Avatar(index % 2 === 1, suit);
    this.pace = 1.12 + (index * 17 % 7) * .07;
    this.avatar.root.scale.setScalar(.95 + index * .015);
  }
  place(lane: Lane) {
    this.lane = lane;
    this.fraction = this.index * .37 % 1;
    this.direction = lane.length && this.index % 2 ? -1 : 1;
    this.pause = this.waving = 0;
    this.pose.yaw = this.direction === 1
      ? lane.from.yaw
      : lane.from.yaw + Math.PI;
  }
  greet() {
    this.waving = 2.4;
    this.avatar.greet();
  }
  update(dt: number, player: Pose, suit: Suit) {
    this.avatar.changeSuit(suit);
    const { from, to, length } = this.lane!, p = this.pose;
    this.pause -= dt;
    this.waving -= dt;
    const walking = length > 0 && this.waving <= 0 && this.pause <= 0;
    if (walking) {
      this.fraction += this.direction * dt * this.pace / length;
      if (this.fraction <= 0 || this.fraction >= 1) {
        this.fraction = this.direction === 1 ? 1 : 0;
        this.direction = -this.direction;
        this.pause = 1.2;
      }
    }
    p.x = from.x + (to.x - from.x) * this.fraction;
    p.y = from.y + (to.y - from.y) * this.fraction;
    p.z = from.z + (to.z - from.z) * this.fraction;
    const target = this.waving > 0
      ? bearing(p, player)
      : from.yaw + (this.direction < 0 ? Math.PI : 0);
    const turn = target - p.yaw;
    p.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(dt * 4, 1);
    const { root } = this.avatar;
    root.position.set(p.x, p.y, p.z);
    root.rotation.y = p.yaw;
    root.visible = range(p, player) > .54;
    this.avatar.update(dt, walking ? this.pace : 0, "walk", true);
  }
}

export class Pedestrians {
  readonly root = new Group();
  private pool: Student[] = [];
  private lanes: Lane[];
  private anchor?: Pose;
  private limit = 0;
  private peer?: Student;
  private readonly greeting: Greeting;
  get nearby() {
    return !!this.peer;
  }
  get count() {
    return this.root.visible ? this.pool.filter((s) => s.lane).length : 0;
  }
  constructor(
    private campus: CampusPhysics,
    points: Record<string, Pose>,
    lang: Language,
  ) {
    this.greeting = new Greeting(lang);
    this.lanes = routes.map(([id, x, z, u = x, v = z]) => {
      const origin = points[id];
      const from = { ...origin, x: origin.x + x, z: origin.z + z };
      const to = { ...origin, x: origin.x + u, z: origin.z + v };
      const length = range(from, to);
      from.yaw = bearing(from, length ? to : origin);
      // 4.2 also showed visitors in everyday clothes mixed in among
      // students. Give a handful of the existing paths those appearances.
      const guests: Record<string, number> = {
        admin: 4,
        lake: 5,
        nanming: 6,
        library: 7,
        science: 8,
      };
      const visitor = length ? 0 : guests[id] ?? 0;
      return { from, to, length, visitor };
    });
  }
  // Check only the nearby routes, once per route. A changed collision model
  // can close a lane without leaving walkers on a roof or inside a wall.
  private open(lane: Lane) {
    const { from, to, length } = lane;
    const a = this.campus.standing(from.x, from.z);
    const b = length ? this.campus.standing(to.x, to.z) : a;
    if (a === undefined || b === undefined) return false;
    from.y = a;
    to.y = b;
    return !length || this.campus.passable(from, to);
  }
  private select(player: Pose, limit: number, suit: Suit) {
    this.limit = limit;
    this.anchor = { ...player };
    const nearest = this.lanes.filter((lane) => range(player, lane.from) < 52)
      .sort((a, b) => range(a.from, player) - range(b.from, player))
      .filter((lane) => lane.checked ??= this.open(lane)).slice(0, limit);
    for (const s of this.pool) {
      if (s.lane && !nearest.includes(s.lane)) {
        s.lane = undefined;
        s.avatar.root.visible = false;
      }
    }
    for (const lane of nearest) {
      if (this.pool.some((s) => s.lane === lane)) continue;
      let student = this.pool.find((s) => !s.lane);
      if (!student) {
        student = new Student(this.pool.length, suit);
        this.root.add(student.avatar.root);
        this.pool.push(student);
      }
      student.place(lane);
    }
  }
  update(
    dt: number,
    pose: Pose,
    enabled: boolean,
    env: Environment,
    models?: Wardrobe,
  ) {
    this.greeting.update(dt);
    this.root.visible = enabled;
    this.peer = undefined;
    if (!enabled) return;
    const limit = 2 + 2 * env.quality;
    const suit = env.season === "winter" ? 1 : env.season === "summer" ? 2 : 0;
    if (!this.anchor || range(pose, this.anchor) > 6 || this.limit !== limit) {
      this.select(pose, limit, suit);
    }
    let radius = 5;
    for (const s of this.pool) {
      if (!s.lane) continue;
      s.update(dt, pose, suit);
      const { x, y, z } = s.pose;
      const d = Math.hypot(x - pose.x, y - pose.y, z - pose.z);
      s.avatar.detail(d < 9 ? models : undefined, s.lane.visitor);
      if (
        d < radius && s.avatar.root.visible &&
        this.campus.cameraDistance([pose.x, pose.y + 1.5, pose.z], [
            x,
            y + 1.5,
            z,
          ]) >= d - .01
      ) {
        this.peer = s;
        radius = d;
      }
    }
  }
  greet(volume = 0) {
    this.greeting.greet(volume, this.nearby);
    this.peer?.greet();
  }
  pause() {
    this.greeting.pause();
  }
  dispose() {
    this.pause();
    for (const s of this.pool) s.avatar.dispose();
    this.root.removeFromParent();
    this.root.clear();
  }
}
