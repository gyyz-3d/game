import { Group, MathUtils } from "three";
import type { Wardrobe } from "./walker";
import { Avatar, type Suit } from "./avatar";
import { type Activity, atBreak, glance, paperback } from "./walker-break";
import { type Classmate, classmate } from "./walker-student";
import { vehicleGap } from "./walker-contact";
import { faceStudent, studentSpeed } from "./walker-step";
import { Greeting } from "./room-people";
import { clearSpeed, type Period, periodAt, walks } from "./school-day";
import type { CampusPhysics } from "./physics";
import type { Environment, Language, Mode, Pose } from "./types";

// Short walks along the actual plazas and footpaths, in metres relative
// to the same observation points as the map. A single offset is a bystander.
type Route = [string, number, number, number?, number?, Activity?, Period?];
const routes: Route[] = [
  ["entrance", -3, -2.5, undefined, undefined, "chat"],
  ["entrance", -1.35, -2.8, undefined, undefined, "listen"],
  ["entrance", 2, -6, 12, -10],
  ["entrance", -11, -27, -10, -5],
  ["entrance", 12, -31, 5, -19],
  ["admin", -2, -5],
  ["nanming", 1.75, -3.5],
  ["nanming", 1.3, -10, 4, -16],
  ["nanming", 1.6, 3, 2.4, 16],
  ["library", 2.5, 2],
  ["library", -3, -1, undefined, undefined, "read"],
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
  // Keep both east-west walks on the level shoulder, clear of traffic.
  ["bi-garden", -5, -2, -18, -2],
  ["science", -2, 1],
  ["science", 0, 15, 15, 15],
  ["yiqi", -14, -5, -14, 20],
  ["east", -14, 4, -14, 23],
  ["basketball", 25, -16, 25, 7],
  ["south-courts", -4, 3, 17, 3, "jog"],
  ["international", -4, 1, -4, 8],
  ["intl-gate", 1, 13, 1, 27],
  ["hall-6", 2, 1, undefined, undefined, "chat"],
  ["hall-6", .5, 1, undefined, undefined, "listen"],
  ["intl-services", 6, 8, 6, 25],
  ["music", 6, 18, -13, 17],
  ["courts", 1, 34, 23, 36],
  ["senxun", 25, 34, 2, 32],
  ["sport", 16, 8, undefined, undefined, "stretch"],
  ["sport", 18, 6, 18, 27, "jog"],
  ["sport", -3.7, 2.1, undefined, undefined, "stretch", "sports"],
  ["sport", -6.4, 2.3, undefined, undefined, "stretch", "sports"],
  ["dining", -1.85, -1.35, undefined, undefined, "chat", "meal"],
  ["dining", -1.45, .5, undefined, undefined, "listen", "meal"],
  ["hall-3", -1.5, -1.45, undefined, undefined, "chat", "meal"],
  ["hall-3", -1.2, .3, undefined, undefined, "listen", "meal"],
];
type Lane = {
  stop: string;
  periods?: Period[];
  together?: boolean;
  from: Pose;
  to: Pose;
  length: number;
  visitor: number;
  style: Classmate;
  activity?: Activity;
  companion?: Lane;
  checked?: boolean;
};
const range = (a: Pose, b: Pose) => Math.hypot(a.x - b.x, a.z - b.z);
const bearing = (a: Pose, b: Pose) => Math.atan2(a.x - b.x, a.z - b.z);

function returning(lane: Lane, period: Period) {
  return lane.stop.endsWith("-study")
    ? period === "arrival" || period === "return"
    : lane.stop === "residences" && period === "arrival";
}

class Student {
  readonly avatar: Avatar;
  readonly pose: Pose = { x: 0, y: 0, z: 0, yaw: 0 };
  lane?: Lane;
  partner?: Student;
  parked?: Pose[];
  private fraction = 0;
  private direction = 1;
  private pause = 0;
  private waving = 0;
  private pace = 0;
  private speed = 0;
  private attention = 0;
  constructor(suit: Suit) {
    this.avatar = new Avatar(false, suit);
  }
  place(lane: Lane, period: Period) {
    this.lane = lane;
    this.parked = undefined;
    const { style, activity } = lane;
    this.avatar.dress(style, true);
    this.avatar.root.scale.setScalar(style.height);
    this.pace = style.speed + (activity === "jog" ? 1.88 : 0);
    this.fraction = style.fraction;
    this.direction = lane.length ? style.direction : 1;
    if (lane.together && returning(lane, period)) this.direction = -1;
    this.speed = 0;
    this.pause = this.waving = this.attention = 0;
    this.position();
    this.pose.yaw = this.direction === 1
      ? lane.from.yaw
      : lane.from.yaw + Math.PI;
  }
  turnFor(period: Period) {
    const direction = returning(this.lane!, period) ? -1 : 1;
    if (direction === this.direction) return;
    this.direction = direction;
    this.pause = .42;
  }
  private position() {
    const { from, to } = this.lane!, p = this.pose;
    p.x = from.x + (to.x - from.x) * this.fraction;
    p.y = from.y + (to.y - from.y) * this.fraction;
    p.z = from.z + (to.z - from.z) * this.fraction;
  }
  // Brake along the surveyed line. Never dodge through an unchecked wall.
  // The leading classmate waits just ahead, then eases back into step.
  private stride(player: Pose, pool: Student[], dt: number, mode: Mode) {
    const { from, to, length, together } = this.lane!;
    if (!length || this.pause > 0) return 0;
    // At the turn, both walkers wait for the last greeting to finish.
    // Mid-route the free walker may still go a little ahead.
    const atEnd = this.fraction === 0 || this.fraction === 1;
    const wave = atEnd && this.partner
      ? Math.max(this.waving, this.partner.waving)
      : this.waving;
    if (wave > 0) return 0;
    if (this.fraction === (this.direction > 0 ? 1 : 0)) {
      if (this.partner && this.fraction !== this.partner.fraction) return 0;
      this.direction *= -1;
      this.pause = 1.2;
      return 0;
    }
    let speed = this.pace * MathUtils.smoothstep(-wave, 0, .42);
    if (together && this.partner) {
      const lead = (this.fraction - this.partner.fraction) * this.direction *
        length;
      speed *= 1 + MathUtils.clamp(-lead * .65, -.4, .16);
      speed = Math.min(speed, Math.max(0, (.8 - lead) / Math.max(.2, dt)));
    }
    const ux = (to.x - from.x) / length * this.direction;
    const uz = (to.z - from.z) / length * this.direction;
    const available = mode === "car" || mode === "bike"
      ? vehicleGap(player, mode === "car", this.pose, ux, uz) /
        Math.max(.38, dt)
      : clearSpeed(this.pose, player, ux, uz, dt);
    speed = Math.min(speed, available);
    if (this.parked) {
      for (const car of this.parked) {
        speed = Math.min(
          speed,
          vehicleGap(car, true, this.pose, ux, uz) / Math.max(.38, dt),
        );
      }
    }
    for (const other of pool) {
      if (other !== this && other.lane && other !== this.partner) {
        speed = Math.min(speed, clearSpeed(this.pose, other.pose, ux, uz, dt));
      }
    }
    const remaining = (this.direction > 0 ? 1 - this.fraction : this.fraction) *
      length;
    return studentSpeed(
      this.speed,
      speed,
      remaining,
      from.yaw + (this.direction < 0 ? Math.PI : 0) - this.pose.yaw,
      dt,
    );
  }
  advanceTimers(dt: number) {
    this.pause -= dt;
    this.waving -= dt;
  }
  plan(dt: number, player: Pose, pool: Student[], mode: Mode) {
    this.speed = this.stride(player, pool, dt, mode);
  }
  greet() {
    this.waving = 2.4;
    this.avatar.greet();
  }
  update(
    dt: number,
    player: Pose,
    suit: Suit,
    time: number,
    nearby: boolean,
    eye: number,
    models?: Wardrobe,
  ) {
    this.avatar.changeSuit(suit);
    const partner = this.partner;
    const { from, length, activity, together } = this.lane!, p = this.pose;
    const speed = this.speed;
    if (speed > 0) {
      this.fraction = MathUtils.clamp(
        this.fraction + this.direction * dt * speed / length,
        0,
        1,
      );
      this.position();
    }
    const target = this.waving > .42
      ? bearing(p, player)
      : partner && !together
      ? bearing(from, partner.lane!.from) + (activity === "chat" ? -.38 : .38)
      : from.yaw + (this.direction < 0 ? Math.PI : 0);
    const pivot = faceStudent(p, target, dt);
    const { root } = this.avatar;
    root.position.set(p.x, p.y, p.z);
    root.rotation.y = p.yaw;
    const horizontal = range(p, player);
    root.visible = true;
    const d = Math.hypot(horizontal, this.headY - eye);
    const wardrobe = d < 9 ? models : undefined;
    this.avatar.update(dt, speed, "walk", true, speed ? 0 : pivot);
    if (activity && (!this.lane!.companion || partner)) {
      atBreak(this.avatar, activity, time, this.waving, !!wardrobe);
    }
    const notice = nearby && horizontal < 2.9 && activity !== "read";
    this.attention = MathUtils.damp(
      this.attention,
      this.waving > .42 ? 1 : notice ? .64 : 0,
      5,
      dt,
    );
    if (partner && this.waving <= .42) {
      glance(
        this.avatar,
        p,
        partner.pose,
        (1 - this.attention) *
          (together
            ? .62 *
              MathUtils.smoothstep(
                Math.sin(time * 1.4 + this.lane!.style.phase),
                .24,
                .8,
              )
            : 1),
        partner.headY,
      );
    }
    glance(this.avatar, p, player, this.attention, eye);
    this.avatar.detail(wardrobe, this.lane!.visitor);
    return d;
  }
  get headY() {
    return this.pose.y + 1.6 * this.avatar.root.scale.x;
  }
}

export class Pedestrians {
  readonly root = new Group();
  readonly contacts: Pose[] = [];
  private pool: Student[] = [];
  private lanes: Lane[];
  private anchor?: Pose;
  private parkingVersion = -1;
  private limit = 0;
  private period?: Period;
  private peer?: Student;
  private readonly greeting: Greeting;
  private book?: ReturnType<typeof paperback>;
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
    const route = ([id, x, z, u = x, v = z, activity, period]: Route): Lane => {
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
      const visitor = length || activity ? 0 : guests[id] ?? 0;
      const style = classmate(
        from.x,
        from.z,
        !visitor && activity !== "jog" && activity !== "stretch",
      );
      return {
        stop: id,
        from,
        to,
        length,
        visitor,
        style,
        activity,
        periods: period && [period],
      };
    };
    this.lanes = routes.map(route);
    for (const [i, lane] of this.lanes.entries()) {
      if (lane.activity !== "chat") continue;
      lane.companion = this.lanes[i + 1];
      lane.companion.companion = lane;
    }
    for (const [id, x, z, u, v, fraction, periods, jog] of walks) {
      const dx = x === u ? -1.22 : 0, dz = z === v ? 1.22 : 0;
      const activity = jog ? "jog" : undefined;
      const lead = route([id, x, z, u, v, activity]);
      const friend = route([id, x + dx, z + dz, u + dx, v + dz, activity]);
      lead.companion = friend;
      friend.companion = lead;
      for (const lane of [lead, friend]) {
        lane.periods = periods;
        lane.together = true;
        lane.style.direction = 1;
        lane.style.fraction = fraction;
        lane.style.speed = lead.style.speed;
        this.lanes.push(lane);
      }
    }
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
  private select(
    player: Pose,
    limit: number,
    suit: Suit,
    period: Period,
    parked?: ReadonlySet<Pose>,
  ) {
    this.limit = limit;
    this.anchor = { ...player };
    // An approaching walker may be far from the start of a long lane.
    // Keep the current conversation in range when the pool is re-ranked.
    const close = new Set<Lane>();
    for (const s of this.pool) {
      s.parked = undefined;
      if (s.lane && range(player, s.pose) < 5) close.add(s.lane);
    }
    const distance = (lane: Lane) =>
      close.has(lane) ? -52 : range(player, lane.from) -
        (lane.periods ? 18 : 0) - (lane.together ? 12 : 0);
    const candidates = this.lanes.filter((lane) => {
      if (period === "quiet" || range(player, lane.from) >= 52) return false;
      if (lane.periods) return lane.periods.includes(period);
      if (period === "home") return false;
      if (
        period === "study" &&
        (lane.activity === "jog" || lane.activity === "stretch")
      ) return false;
      if (period === "arrival" && lane.stop === "entrance" && lane.length) {
        return false;
      }
      if (period === "meal" && lane.stop === "dining") return false;
      if (period === "study" && lane.stop === "library" && lane.length) {
        return false;
      }
      return true;
    }).sort((a, b) => distance(a) - distance(b));
    // Parking can cut an already surveyed lane in two. Keep a visible
    // walker on the clear portion and brake at the new obstruction. Never
    // spawn a fresh walker on that lane, or retain one inside a parked car.
    const available = (lane: Lane) => {
      lane.checked ??= this.open(lane);
      if (lane.checked) return true;
      if (!parked?.size) return false;
      const current = this.pool.find((s) => s.lane === lane);
      if (!current || range(player, current.pose) > 12) return false;
      const { x, z } = current.pose;
      if (this.campus.standing(x, z) === undefined) return false;
      const { from, to } = lane;
      current.parked = [...parked].filter((car) =>
        car.x >= Math.min(from.x, to.x) - 3.3 &&
        car.x <= Math.max(from.x, to.x) + 3.3 &&
        car.z >= Math.min(from.z, to.z) - 3.3 &&
        car.z <= Math.max(from.z, to.z) + 3.3
      );
      return current.parked.length > 0;
    };
    const nearest: Lane[] = [];
    for (const lane of candidates) {
      if (nearest.length === limit) break;
      if (nearest.includes(lane)) continue;
      const pair = lane.companion;
      if (
        pair &&
        (nearest.length + 2 > limit || !available(pair))
      ) continue;
      if (!available(lane)) continue;
      nearest.push(lane);
      if (pair) nearest.push(pair);
    }
    for (const s of this.pool) {
      if (s.lane && !nearest.includes(s.lane)) {
        if (s.lane.activity === "read") this.book?.removeFromParent();
        s.lane = undefined;
        s.avatar.detail();
        s.avatar.root.visible = false;
      }
    }
    for (const lane of nearest) {
      const current = this.pool.find((s) => s.lane === lane);
      if (current) {
        if (
          lane.together && this.period &&
          returning(lane, period) !== returning(lane, this.period)
        ) current.turnFor(period);
        continue;
      }
      let student = this.pool.find((s) => !s.lane);
      if (!student) {
        student = new Student(suit);
        this.root.add(student.avatar.root);
        this.pool.push(student);
      }
      student.place(lane, period);
      if (lane.activity === "read") {
        // The lamp uniforms belong to the rig slot. Only carry the book
        // geometry across a reassignment, never a previous reader's lights.
        this.book ??= paperback(student.avatar);
        this.book.material = student.avatar.shadowRig.torso.material;
        student.avatar.root.add(this.book);
      }
    }
    this.period = period;
    for (const s of this.pool) {
      const pair = s.lane?.companion;
      s.partner = pair
        ? this.pool.find((other) => other.lane === pair)
        : undefined;
    }
  }
  update(
    dt: number,
    pose: Pose,
    enabled: boolean,
    env: Environment,
    models?: Wardrobe,
    eye = pose.y + 1.61,
    mode: Mode = "walk",
    parked?: ReadonlySet<Pose>,
  ) {
    this.greeting.update(dt);
    if (this.root.visible && !enabled) {
      for (const s of this.pool) s.avatar.detail();
    }
    this.contacts.length = 0;
    this.root.visible = enabled;
    const previous = this.peer;
    this.peer = undefined;
    if (!enabled) return;
    const limit = 2 + 2 * env.quality;
    const suit = env.season === "winter" ? 1 : env.season === "summer" ? 2 : 0;
    const period = periodAt(env.hour);
    if (this.parkingVersion !== this.campus.parkingVersion) {
      // A vacated route can reopen just as a newly parked car can close
      // one. Recheck only candidates of the next local selection.
      this.parkingVersion = this.campus.parkingVersion;
      for (const lane of this.lanes) lane.checked = undefined;
      this.anchor = undefined;
    }
    if (
      !this.anchor || range(pose, this.anchor) > 6 || this.limit !== limit ||
      this.period !== period
    ) {
      this.select(pose, limit, suit, period, parked);
    }
    // Sample both timers and positions from the same frame, independent
    // of which rig slot each walker received during the last selection.
    for (const s of this.pool) {
      if (s.lane) s.advanceTimers(dt);
    }
    for (const s of this.pool) {
      if (s.lane) s.plan(dt, pose, this.pool, mode);
    }
    let radius = 5;
    for (const s of this.pool) {
      if (!s.lane) continue;
      const d = s.update(
        dt,
        pose,
        suit,
        env.elapsed,
        previous === s,
        eye,
        models,
      );
      this.contacts.push(s.pose);
      const { x, z } = s.pose;
      if (
        d < radius &&
        this.campus.cameraDistance([pose.x, eye, pose.z], [
            x,
            s.headY,
            z,
          ]) >= d - .01
      ) {
        this.peer = s;
        radius = d;
      }
    }
  }
  greet(volume = 0) {
    const lane = this.peer?.lane;
    const activity = lane?.companion && !this.peer?.partner
      ? undefined
      : lane?.activity;
    const plan = lane?.together && activity !== "jog"
      ? this.period
      : lane?.periods && this.period === "meal"
      ? "meal"
      : activity;
    this.greeting.greet(volume, this.nearby, plan);
    this.peer?.greet();
  }
  pause() {
    this.greeting.pause();
  }
  dispose() {
    this.pause();
    this.book?.geometry.dispose();
    for (const s of this.pool) s.avatar.dispose();
    this.root.removeFromParent();
    this.root.clear();
  }
}
