import { Atlas } from "./atlas";
import { CampusCat } from "./cat";
import { District } from "./district";
import { districtStops } from "./district-stops";
import { Underwater } from "./underwater";
import { Parking, type Vehicle } from "./parking";
import { Pedestrians } from "./pedestrians";
import { seatNear } from "./rest";
import { Avatar } from "./avatar";
import { Cast } from "./walker";
import type { Launch } from "./boot";
import {
  Conditions,
  type Preferences,
  restore,
  save,
  timeText,
} from "./conditions";
import { byId, Controls } from "./controls";
import { closestStop, wingPoints } from "./destinations";
import { Dialogs, isDialog } from "./dialogs";
import { rooms, routes } from "./directory";
import { destinationAt, distance, Motion, turn } from "./motion";
import { type CampusPhysics, spawns } from "./physics";
import type { Scenery } from "./scenery";
import { Soundscape } from "./sound";
import { type Stream } from "./stream";
import type { Mode, Pose } from "./types";
import { pathTo } from "./walk-path";
import { Fleet, Interior } from "./places";
import { lens, type Sightline } from "./sightlines";
import { crossesDoor, fromDoor, nearbyDoor } from "./passage";
import { type Portal, portals, studySpawns } from "./portals";

export class Game {
  readonly motion = new Motion();
  readonly avatar = new Avatar();
  readonly fleet = new Fleet();
  readonly mobile = matchMedia("(pointer:coarse)").matches;
  readonly state = restore();
  readonly conditions: Conditions;
  readonly sound: Soundscape;
  private readonly people: Pedestrians;
  private readonly cast: Cast;
  private readonly cat: CampusCat;
  private readonly parking: Parking;
  private readonly wings: Pose[];
  private tier: number;
  private readonly underwater: Underwater;
  private sitting?: Pose;
  private viewBeforeSwim = false;
  private get seat() {
    return !this.city && !this.floor && this.mode === "walk" &&
        this.body.grounded
      ? seatNear(this.body.pose)
      : undefined;
  }
  private activity() {
    return this.floor?.activity.near(this.pose);
  }
  readonly controls: Controls;
  readonly dialogs: Dialogs;
  readonly atlas: Atlas;
  readonly visited = new Set<string>();
  private readonly canvas = byId<HTMLCanvasElement>("game");
  private readonly listeners = new AbortController();
  private readonly routeVisits = new Set<string>();
  private path: Pose[] = [];
  private route = -1;
  private routePlaying = false;
  private see?: string;
  private dwell = 0;
  private stuck = 0;
  private frameId = 0;
  private last = 0;
  private hudTime = 0;
  private toastTime = 0;
  private introTime = 7;
  private floor?: Interior;
  private entry?: Portal;
  framing?: Sightline;
  frameView(shot?: Sightline) {
    this.framing = shot;
    const camera = this.scene.camera;
    camera.zoom = shot ? lens(shot, camera.aspect, camera.fov) : 1;
    this.controls.sensitivity = 1 / camera.zoom;
    camera.updateProjectionMatrix();
  }
  private resetMotion() {
    if (this.framing) this.frameView();
    this.motion.reset();
  }
  private city?: District;
  private safePose = { ...spawns.default };
  get district() {
    return !!this.city;
  }
  get pose() {
    return this.body.pose;
  }
  private busy = false;
  private running = false;
  private zoneWarning = false;
  private get body() {
    return this.floor?.body ?? this.city?.body ?? this.campus;
  }
  get room() {
    return this.floor?.id ?? -1;
  }
  get outdoorPose() {
    return this.city?.body.pose ?? this.campus.pose;
  }
  get high() {
    return this.catalog.edition === "desktop";
  }
  get offline() {
    return this.launch.source.offline;
  }
  get catalog() {
    return this.launch.catalog;
  }
  get lang() {
    return this.launch.request.lang;
  }
  get en() {
    return this.lang === "en";
  }
  get first() {
    return this.motion.first;
  }
  set first(value: boolean) {
    this.motion.first = value;
  }
  get mode() {
    return this.motion.mode;
  }
  get nearest() {
    if (this.city) return this.city.nearest;
    const pose = this.outdoorPose;
    return this.catalog.landmarks.reduce((a, b) =>
      distance(pose, this.points[a.id]) < distance(pose, this.points[b.id])
        ? a
        : b
    );
  }
  t(zh: string, en: string) {
    return this.en ? en : zh;
  }
  currentStop() {
    if (
      this.city || this.floor || this.campus.swimming || this.mode === "fly"
    ) return;
    return closestStop(this.outdoorPose, this.points);
  }
  constructor(
    readonly launch: Launch,
    readonly scene: Scenery,
    readonly stream: Stream,
    readonly campus: CampusPhysics,
    readonly points: Record<string, Pose>,
  ) {
    this.conditions = new Conditions(
      this.state,
      this.mobile,
      () =>
        this.toast(this.t(
          "建议切换到自适应画质，改善流畅度",
          "For smoother motion, try Auto quality",
        )),
      this.high ? 2 : 1,
    );
    this.tier = this.stream.models = this.conditions.env.models;
    this.first = !!launch.request.origin;
    this.wings = wingPoints(campus);
    this.parking = new Parking(scene.scene, this.stream);
    this.cast = new Cast(
      this.stream,
      () =>
        this.toast(
          this.t("人物细节暂时无法加载", "Character detail unavailable"),
        ),
    );
    this.atlas = new Atlas(
      this.catalog.landmarks,
      points,
      this.lang,
      (id) => this.travel(id),
    );
    this.dialogs = new Dialogs(this);
    this.controls = new Controls(
      this.canvas,
      () => this.paused,
      (key) => this.action(key),
      (x, y) => {
        if (this.mode !== "walk" || this.body.swimming) return;
        const target = destinationAt(this.scene.camera, this.body, x, y);
        if (!target) {
          this.boundary();
          return;
        }
        this.stopWalking();
        this.stand();
        this.navigate(target);
      },
    );
    this.sound = new Soundscape(
      launch.source,
      this.state,
      () => this.toast(this.t("音效加载失败", "Sound unavailable")),
    );
    this.underwater = new Underwater(scene.scene, scene.renderer);
    this.people = new Pedestrians(campus, points, this.lang);
    this.cat = new CampusCat(points.residences);
    scene.scene.add(
      this.avatar.root,
      this.fleet.root,
      this.people.root,
      this.cat.root,
    );
  }
  private get paused() {
    return !this.running || !!this.dialogs.mode || this.busy || document.hidden;
  }
  pause(value: boolean) {
    this.last = 0;
    this.controls.clear();
    if (value && document.pointerLockElement) document.exitPointerLock();
    this.canvas.inert = value;
    byId("hud").inert = value;
    this.sound.pause(value);
    if (value) (this.floor?.people ?? this.people).pause();
    if (value) cancelAnimationFrame(this.frameId);
    else if (!this.paused) {
      this.hudTime = 0;
      this.resume();
    }
  }
  private resume() {
    cancelAnimationFrame(this.frameId);
    this.frameId = requestAnimationFrame(this.frame);
  }
  toast(message: string) {
    const el = byId("toast");
    el.textContent = message;
    el.hidden = false;
    this.toastTime = 3;
  }
  private boundary() {
    if (!this.zoneWarning) {
      this.toast(this.t("请沿开放步道行走", "Please stay on open paths"));
    }
    this.zoneWarning = true;
  }
  private get atPortal() {
    return this.city
      ? distance(this.outdoorPose, districtStops[0]) < 14
      : distance(this.outdoorPose, spawns.default) < 7;
  }
  private hint() {
    const label = byId("action");
    const text = this.interaction()?.label ?? "";
    label.hidden = !text;
    label.textContent = text;
    byId("intro").hidden = !!text || this.introTime <= 0;
  }
  // Use the same choice for the HUD, the G key and the touch action.
  private interaction(): { label: string; run: () => void } | undefined {
    const option = (zh: string, en: string, run: () => void) => ({
      label: this.t(zh, en),
      run,
    });
    const greet = () =>
      option("打招呼", "Say hello", () => this.action("greet"));
    if (this.framing) {
      return option("收起镜头", "Exit close-up", () => this.frameView());
    }
    if (this.sitting) return option("起身", "Stand", () => this.stand());
    if (this.body.swimming) {
      return option("回到岸边", "Return to shore", () => this.toLand());
    }
    const room = this.floor;
    if (room) {
      const door = nearbyDoor(this.pose, this.entry);
      const exit = option("回到室外", "Go outside", () => this.leave(door));
      if (door) {
        return {
          label: this.t("出门 · ", "Exit · ") + door.label[this.lang],
          run: exit.run,
        };
      }
      if (room.activity.active) return exit;
      const trigger = this.activity();
      if (trigger) {
        const labels = {
          gym: this.t("投篮", "Shoot a basket"),
          store: this.t("打开冷柜", "Open the fridge"),
          science: this.t("唤醒机器狗", "Wake up the robot"),
        };
        return {
          label: labels[trigger],
          run: () => {
            if (!room.activity.interact(this.pose)) return;
            if (trigger === "store") this.sound.cue("sdoor");
            if (trigger === "science") this.sound.cue("sbot");
            this.stopWalking();
            this.first = true;
            this.pose.yaw = Math.atan2(
              this.pose.x,
              this.pose.z -
                ({ gym: -7.147, store: -8.366, science: 0 })[trigger],
            );
            this.controls.orbit = 0;
            this.controls.pitch = trigger === "gym" ? .08 : -.3;
          },
        };
      }
      const next = room.life.near(this.pose);
      if (next) {
        return {
          label: next.label[this.lang],
          run: () => {
            const action = room.life.interact(this.pose, this.cast.current);
            if (!action) return;
            this.stopWalking();
            if (action.seat) {
              this.sitting = action.seat;
              this.controls.orbit = this.controls.pitch = 0;
            }
            if (action.backpack !== undefined) {
              this.avatar.backpack = action.backpack;
            }
            if (action.greet) this.action("greet");
            if (action.note) this.toast(action.note[this.lang]);
            if (action.cue) this.sound.cue(action.cue);
          },
        };
      }
      return room.people.nearby ? greet() : exit;
    }
    if (this.mode === "fly") {
      return this.motion.landing
        ? option("取消降落", "Cancel landing", () => this.onFoot())
        : option("自动降落", "Land", () => this.onFoot());
    }
    if (this.mode !== "walk") {
      return option("返回步行", "On foot", () => this.onFoot());
    }
    if (this.routePlaying) {
      return option("暂停漫游", "Pause walk", () => this.stopWalking());
    }
    if (!this.city && (this.cat.watching || this.cat.nearby(this.pose))) {
      const watch = () => {
        this.stopWalking();
        if (this.cat.toggle()) this.sound.cue("scat");
      };
      return this.cat.watching
        ? option("返回漫步", "Keep walking", watch)
        : option("蹲下看看橘猫", "Crouch by the tabby", watch);
    }
    const near = this.parking.near();
    if (!this.city) {
      const door = nearbyDoor(this.pose);
      if (door) {
        return {
          label: this.t("进入 · ", "Enter · ") + door.label[this.lang],
          run: () => this.visit(door.room, door),
        };
      }
      const reach = near
        ? Math.min(6, distance(this.outdoorPose, near.pose))
        : 6;
      const i = rooms.findIndex(([, place]) =>
        distance(this.outdoorPose, this.points[place]) < reach
      );
      if (i >= 0) return option("进入室内", "Go inside", () => this.visit(i));
    }
    if (near) {
      const ride = () => this.action("ride");
      return near.mode === "bike"
        ? option("骑车", "Ride bicycle", ride)
        : near.craft
        ? option("登上飞行器", "Board orbiter", ride)
        : option("上车驾驶", "Drive", ride);
    }
    if (this.atPortal) {
      return this.city
        ? option("返回校园", "Back to campus", () => this.travel("nanming"))
        : option(
          "探索观山湖区",
          "Explore district",
          () => this.travel(districtStops[0].id),
        );
    }
    if (this.body.canSwim()) {
      return option("游泳", "Go for a swim", () => {
        this.body.enterWater();
        this.swimView();
      });
    }
    if (this.city) return;
    const seat = this.seat;
    if (seat) {
      return option("坐下", "Sit down", () => {
        this.sitting = seat;
        this.controls.orbit = 0;
        this.stopWalking();
      });
    }
    if (this.hasWalk) {
      return option("继续漫游", "Resume walk", () => this.resumeWalk());
    }
    if (this.people.nearby) return greet();
  }
  private inspectPrompt() {
    const choice = this.interaction();
    if (choice) choice.run();
    else this.dialogs.open(this.city ? "map" : "search");
  }
  private swimView() {
    this.sound.cue("ssplash");
    this.stopWalking();
    this.viewBeforeSwim = this.first;
    this.first = true;
    this.controls.orbit = this.controls.pitch = 0;
  }
  private toLand() {
    if (this.body.exitWater()) {
      this.first = this.viewBeforeSwim;
      this.controls.orbit = this.controls.pitch = 0;
    }
    this.stand();
  }
  private stand() {
    if (!this.sitting) return;
    this.sitting = undefined;
    this.controls.orbit = 0;
    this.floor?.life.stand();
  }
  private stopWalking(play = false) {
    this.path = [];
    this.see = undefined;
    this.routePlaying = play;
    this.dwell = this.stuck = 0;
  }
  private navigate(target: Pose) {
    this.path = this.city || this.floor
      ? (this.body.passable(this.body.pose, target) ? [target] : [])
      : pathTo(this.campus, this.outdoorPose, target);
    if (!this.path.length) {
      this.stopWalking();
      this.boundary();
    }
  }
  get hasWalk() {
    return this.route >= 0;
  }
  endWalk() {
    this.route = -1;
    this.stopWalking();
    this.dialogs.close();
  }
  resumeWalk() {
    this.follow(this.route);
  }
  follow(index: number) {
    if (this.mode === "fly") {
      this.dialogs.close();
      this.toast(this.t("请先降落，再开始漫步", "Land before starting a walk"));
      return;
    }
    this.toLand();
    if (this.route !== index) this.routeVisits.clear();
    this.route = index;
    this.stopWalking(true);
    this.dialogs.close();
    this.leave();
    this.leaveCity();
    if (this.mode !== "walk") {
      this.parking.reset();
      this.campus.teleport(this.campus.pose);
    }
    this.fleet.clear();
    this.resetMotion();
    this.first = true;
    for (const id of this.visited) this.routeVisits.add(id);
    this.next();
  }
  private next() {
    const id = routes[this.route].ids.find((id) => !this.routeVisits.has(id));
    if (!id) {
      this.route = -1;
      this.stopWalking();
      this.toast(this.t("已走完这条路线", "Walk complete"));
      return;
    }
    this.see = id;
    this.navigate(this.points[id]);
  }
  private walk(dt: number) {
    if (this.fleet.transitioning) return 0;
    const c = this.controls;
    if (this.sitting) {
      if (
        !c.steer.some(Boolean) &&
        !["KeyW", "KeyS", "KeyA", "KeyD", "Space"].some((key) => c.held(key))
      ) return 0;
      this.stand();
    }
    if (this.path.length || this.routePlaying) {
      if (
        c.steer.some(Boolean) ||
        ["KeyW", "KeyS", "KeyA", "KeyD", "Space"].some((key) => c.held(key))
      ) this.stopWalking();
      while (this.path.length && distance(this.body.pose, this.path[0]) < .17) {
        this.path.shift();
      }
    }
    const target = this.path[0];
    if (
      !this.city && !this.routePlaying && this.mode === "walk" &&
      this.body.grounded
    ) {
      const forward = c.held("KeyW") - c.held("KeyS") + c.steer[1];
      if (forward > .2 || target) {
        const door = nearbyDoor(this.pose, this.entry);
        const heading = target
          ? Math.atan2(this.pose.x - target.x, this.pose.z - target.z)
          : this.pose.yaw + c.orbit;
        if (door && crossesDoor(this.pose, door, !!this.floor, heading)) {
          if (this.floor) this.leave(door);
          else void this.visit(door.room, door);
          return 0;
        }
      }
    }
    if (this.routePlaying && this.see && !target) {
      if (!this.dwell) {
        this.dwell = 3.5;
        this.routeVisits.add(this.see);
        this.toast(
          this.catalog.landmarks.find((item) =>
            item.id === this.see
          )![this.lang],
        );
      }
      if (!c.looking) {
        if (this.dwell > 2.7) {
          const pose = this.body.pose;
          pose.yaw += turn(this.points[this.see].yaw - pose.yaw) *
            Math.min(1, dt * 5);
        }
        this.dwell -= dt;
        if (this.dwell <= 0) {
          this.dwell = 0;
          this.next();
        }
      }
    }
    const wasSwimming = this.body.swimming;
    const moved = this.motion.advance(this.body, c, dt, target);
    if (this.framing && (moved > .001 || !this.body.grounded)) this.frameView();
    if (!wasSwimming && this.body.swimming) this.swimView();
    if (this.motion.landing && this.motion.altitude < .15) {
      this.motion.landing = false;
      this.transport("walk");
    }
    if (this.city) {
      const { x, y, z } = this.body.pose;
      if (!this.city.canEnter(x, z) || y < -46) {
        this.body.teleport(this.safePose, this.mode);
        this.motion.drive = 0;
        this.stopWalking();
        this.boundary();
        return 0;
      }
      if (this.body.grounded || this.mode === "fly") {
        Object.assign(this.safePose, this.body.pose);
      }
    }
    if (moved > .005) this.zoneWarning = false;
    this.stuck = target && moved < .001 ? this.stuck + dt : 0;
    if (this.stuck > 1) {
      this.stopWalking();
      this.boundary();
    }
    return moved;
  }
  private async switchPlace(task: () => Promise<void>) {
    if (this.busy) return;
    this.busy = true;
    this.dialogs.close();
    this.pause(true);
    this.toast(this.t("正在准备场景…", "Preparing the scene…"));
    try {
      await task();
      byId("toast").hidden = true;
    } catch (error) {
      console.warn(error);
      this.toast(
        this.t(
          "暂时无法前往，已留在原地。可重试。",
          "Unavailable. You can retry from here.",
        ),
      );
    } finally {
      this.busy = false;
      this.pause(false);
      this.canvas.focus();
    }
  }
  private leaveCity() {
    if (!this.city) return;
    this.city.dispose();
    this.city = undefined;
    this.stream.indoors(false);
  }
  travel(id: string, shot?: Sightline) {
    const destination = districtStops.find((stop) => stop.id === id);
    if (destination) {
      return this.switchPlace(async () => {
        const city = await District.visit(destination, this.stream, () => {
          this.toast(
            this.t(
              "街区暂未加载，请稍后再试",
              "Waiting for the next street to load",
            ),
          );
        });
        this.toLand();
        this.leave();
        this.leaveCity();
        this.stopWalking();
        this.route = -1;
        this.resetMotion();
        this.fleet.clear();
        this.city = city;
        this.sound.cue("smark");
        Object.assign(this.safePose, city.body.pose);
        this.stream.indoors(true);
        city.backdrop();
        this.scene.scene.add(city.root);
        this.controls.pitch = this.controls.orbit = 0;
      });
    }
    const place = this.catalog.landmarks.find((p) => p.id === id)!;
    return this.switchPlace(async () => {
      await this.stream.destination(place.zone);
      this.toLand();
      this.leave();
      this.leaveCity();
      this.stopWalking();
      this.fleet.clear();
      this.resetMotion();
      this.campus.teleport(shot?.pose ?? this.points[id]);
      this.sound.cue("smark");
      this.controls.orbit = 0;
      this.controls.pitch = shot?.pitch ?? 0;
      if (shot) {
        this.first = true;
        this.frameView(shot);
      }
    });
  }
  wing(index: number) {
    const point = this.wings[index];
    if (index % 3 === 1) {
      const block = Math.floor(index / 3);
      const room = block === 0 ? 0 : 4;
      const door = portals.find((p) =>
        p.room === room && p.slot === (block === 2 ? 3 : 1)
      );
      return this.visit(room, door, studySpawns[block]);
    }
    return this.switchPlace(async () => {
      await this.stream.destination("courts");
      this.toLand();
      this.leave();
      this.leaveCity();
      this.stopWalking();
      this.fleet.clear();
      this.resetMotion();
      this.campus.teleport(point);
      this.controls.pitch = this.controls.orbit = 0;
      this.first = true;
    });
  }
  visit(id: number, door?: Portal, study?: Pose) {
    return this.switchPlace(async () => {
      const room = await Interior.enter(id, this.stream, this.avatar.backpack);
      this.toLand();
      this.leave();
      this.stopWalking();
      this.resetMotion();
      this.fleet.clear();
      this.leaveCity();
      this.entry = door ??
        portals.find((p) => p.room === id && p.slot === (id === 2 ? 1 : 0))!;
      this.campus.teleport(fromDoor(this.entry.outside));
      if (study) room.body.teleport(study);
      else if (door) room.body.teleport(fromDoor(door.inside));
      this.floor = room;
      this.sound.cue("sdoor");
      this.stream.indoors(true);
      this.scene.scene.add(room.root);
      this.first = true;
      this.controls.pitch = this.controls.orbit = 0;
    });
  }
  private leave(door?: Portal) {
    if (!this.floor) return;
    if (door) this.campus.teleport(fromDoor(door.outside));
    this.entry = undefined;
    this.stand();
    this.floor.dispose();
    this.floor = undefined;
    this.stream.indoors(false);
    this.resetMotion();
    this.controls.pitch = this.controls.orbit = 0;
  }
  private onFoot() {
    if (this.mode === "fly") {
      this.dialogs.close();
      this.motion.landing = !this.motion.landing;
    } else this.transport("walk");
  }
  private transport(mode: Mode, craft = false, paint = 0, vehicle?: Vehicle) {
    this.toLand();
    const body = this.city?.body ?? this.campus;
    const p = vehicle?.pose ?? body.pose;
    const exiting = mode === "walk" && this.mode === "car"
      ? this.parking.current
      : undefined;
    let landing: Pose | undefined;
    if (mode === "walk") {
      const level = this.mode === "fly" ? body.standing(p.x, p.z) : p.y;
      if (level !== undefined && Math.abs(level - p.y) < .35) {
        landing = this.parking.leave(body, this.district);
      }
    } else if (mode === "fly") landing = { ...p, y: p.y + 2 };
    else {
      const y = body.standing(p.x, p.z, mode, p.yaw);
      if (y !== undefined) landing = { ...p, y };
    }
    if (!landing) {
      this.dialogs.close();
      this.toast(this.t("请先到开阔的路面", "Move to an open path first"));
      return;
    }
    const target = landing;
    const curb = mode === "car"
      ? this.parking.carAccess(body, target)
      : undefined;
    if (mode === "car" && !curb) {
      this.dialogs.close();
      this.doorBlocked();
      return;
    }
    if (mode === "car") {
      vehicle ??= this.parking.summon(target, this.district, paint);
    }
    return this.switchPlace(async () => {
      await this.fleet.change(
        this.stream,
        mode,
        craft,
        paint,
        curb
          ? { car: target, foot: curb, enter: true, vehicle: vehicle! }
          : exiting
          ? { car: exiting.pose, foot: target, enter: false, vehicle: exiting }
          : undefined,
      );
      if (vehicle) this.parking.board(vehicle);
      else this.parking.reset();
      this.leave();
      this.stopWalking();
      this.resetMotion();
      this.motion.mode = mode;
      this.controls.orbit = this.controls.pitch = 0;
      this.body.teleport(target, mode);
      this.first = false;
    });
  }
  private doorBlocked() {
    this.toast(this.t("车门旁空间不足", "Not enough room to open the door"));
  }
  private get door() {
    if (this.mode === "car" && Math.abs(this.motion.drive) < .1) return 0;
    return this.mode === "walk" && !this.body.swimming && !this.floor
      ? this.parking.door(this.pose)
      : undefined;
  }
  private async carDoor() {
    const door = this.door;
    if (door === undefined) return;
    const vehicle = this.mode === "walk" ? this.parking.near() : undefined;
    if (vehicle && this.fleet.parked !== vehicle) {
      await this.switchPlace(() => this.fleet.inspect(this.stream, vehicle));
      if (this.fleet.parked !== vehicle) return;
    }
    const open = this.fleet.toggleDoor(door, this.body);
    if (open === undefined) return this.doorBlocked();
    const name = this.t(
      ["主驾门", "副驾门", "左后门", "右后门"][door],
      [
        "Driver’s door",
        "Passenger door",
        "Rear left door",
        "Rear right door",
      ][door],
    );
    this.toast(
      name + (open ? this.t("已打开", " open") : this.t("已关闭", " closed")),
    );
    this.sound.cue(open ? "sopenCar" : "scloseCar");
  }
  private action(key: string) {
    if (this.busy || this.fleet.transitioning) return;
    if (key === "hide") {
      byId("hud").hidden = !byId("hud").hidden;
      this.canvas.focus();
      return;
    }
    if (isDialog(key)) return this.dialogs.open(key);
    switch (key) {
      case "close":
        this.dialogs.close();
        break;
      case "back":
        this.dialogs.back();
        break;
      case "district":
        this.dialogs.open("map");
        this.atlas.command(key);
        break;
      case "campus":
      case "locate":
      case "zoomIn":
      case "zoomOut":
        this.atlas.command(key);
        break;
      case "zoomInKey":
      case "zoomOutKey":
        this.atlas.zoom(key === "zoomInKey" ? 1.22 : .82);
        break;
      case "view":
        if (this.framing) this.frameView();
        if (this.mode === "car") {
          this.switchPlace(async () => {
            await this.fleet.switchView(this.stream, !this.first);
            this.first = !this.first;
            this.controls.orbit = this.controls.pitch = 0;
          });
        } else {
          this.first = !this.first;
          this.canvas.focus();
        }
        break;
      case "door":
        void this.carDoor();
        break;
      case "sound":
        (this.floor?.people ?? this.people).pause();
        void this.sound.toggle();
        break;
      case "full":
        if (document.fullscreenElement) void document.exitFullscreen();
        else void document.documentElement.requestFullscreen();
        break;
      case "lock":
        void this.canvas.requestPointerLock();
        break;
      case "leave":
        this.dialogs.close();
        this.leave(nearbyDoor(this.pose, this.entry));
        break;
      case "walk":
        this.onFoot();
        break;
      case "drive":
      case "drive1":
      case "drive2": {
        const paint = Number(key.slice(5));
        const parked = this.parking.parked("car", paint);
        this.transport(
          "car",
          false,
          paint,
          parked?.city === this.district ? parked : undefined,
        );
        break;
      }
      case "ride": {
        const v = this.parking.near();
        if (this.mode !== "walk") this.onFoot();
        else if (v) this.transport(v.mode, v.craft, v.paint, v);
        else {this.toast(
            this.t(
              "请走近车辆，或按 Z 选择交通工具",
              "Move closer to a vehicle or press Z to choose one",
            ),
          );}
        break;
      }
      case "bike":
        this.transport("bike");
        break;
      case "jetpack":
        this.transport("fly");
        break;
      case "flight":
        if (this.mode === "fly") this.onFoot();
        else this.transport("fly");
        break;
      case "orbiter":
        this.transport("fly", true);
        break;
      case "prompt":
        this.inspectPrompt();
        break;
      case "greet": {
        this.avatar.greet();
        const { levels } = this.state;
        (this.floor?.people ?? this.people).greet(
          this.sound.enabled ? levels[0] * levels[3] / 10000 : 0,
        );
        break;
      }
      case "person":
      case "suit":
        if (this.framing) this.frameView();
        if (key === "person") this.avatar.changePerson();
        else {
          this.avatar.changeSuit();
          this.toast(
            [
              this.t("红黄白运动校服", "Sports uniform"),
              this.t("红白绗缝冬装", "Quilted winter uniform"),
              this.t("白色短袖夏装", "Summer uniform"),
            ][this.avatar.suitIndex],
          );
        }
        this.dialogs.close();
        this.first = false;
        break;
      case "reset": {
        this.route = -1;
        const id = this.launch.request.origin?.id;
        if (id) this.travel(id);
        else {
          this.toLand();
          this.leave();
          this.leaveCity();
          this.stopWalking();
          this.resetMotion();
          this.fleet.clear();
          this.campus.teleport(spawns.default);
          this.first = false;
        }
        break;
      }
      case "photo": {
        this.preview();
        const a = document.createElement("a");
        a.download = "Guiyang-" + Date.now() + ".png";
        a.href = this.canvas.toDataURL("image/png");
        a.click();
        this.toast(this.t("已保存画面", "Photo saved"));
      }
    }
  }
  private hud() {
    const near = this.nearest, p = this.outdoorPose;
    const point = "x" in near ? near : this.points[near.id];
    if (!this.floor && distance(p, point) < 5 && Math.abs(p.y - point.y) < 4) {
      this.visited.add(near.id);
      this.routeVisits.add(near.id);
    }
    const atGate = !this.city && distance(p, spawns.default) < 6;
    byId("region").textContent = this.city
      ? this.t("观山湖区", "DISTRICT")
      : this.t("观山湖校区", "GUANSHANHU");
    byId("place").textContent = this.framing
      ? this.framing[this.lang]
      : this.floor
      ? rooms[this.room][this.en ? 3 : 2]
      : atGate
      ? this.t("一号门外", "Outside Gate 1")
      : near[this.lang];
    byId("watch").textContent = timeText(this.state.hour);
    byId("period").textContent = ({
      spring: this.t("春", "Spring"),
      summer: this.t("夏", "Summer"),
      autumn: this.t("秋", "Autumn"),
      winter: this.t("冬", "Winter"),
    })[this.state.season];
    byId("weather").textContent = ({
      clear: ({
        clear: this.t("晴", "Sunny"),
        after: this.t("雨后", "After rain"),
        rain: this.t("下雨", "Rain"),
        cloudy: this.t("多云", "Cloudy"),
      })[this.state.sky],
      light: this.t("小雪", "Snow"),
      heavy: this.t("大雪", "Snowfall"),
      settled: this.t("积雪", "Settled"),
    })[this.state.weather];
    const dial = byId("dial");
    dial.hidden = this.mode === "walk" && !this.body.swimming;
    if (!dial.hidden) {
      const velocity = Math.round(this.motion.speed * 3.6) + " km/h";
      dial.textContent = this.body.swimming
        ? this.t("水深 ", "Depth ") + this.body.depth.toFixed(1) + " m"
        : this.mode === "fly"
        ? velocity + " · " + this.motion.altitude.toFixed(1) + " m"
        : velocity;
    }
    const door = this.door !== undefined;
    byId("touchDown").hidden = this.mode !== "fly" && !door &&
      !this.body.swimming;
    byId("touchDownLabel").textContent = door
      ? this.t("门", "Door")
      : this.body.swimming
      ? this.t("潜", "Dive")
      : this.t("降", "Down");
    byId("touchUpLabel").textContent =
      (this.mode === "fly" || this.body.swimming)
        ? this.t("升", "Up")
        : this.mode === "walk"
        ? this.t("跳", "Jump")
        : this.t("刹", "Brake");
    this.atlas.mini(this.outdoorPose, this.district);
    this.hint();
  }
  private paint(dt: number) {
    const pose = this.sitting ?? this.body.pose;
    const outsideView = this.motion.view(
      this.scene.camera,
      this.body,
      this.controls,
      dt,
      this.sitting,
    );
    this.avatar.crouch = this.cat.update(
      dt,
      this.scene.camera,
      pose,
      !this.floor && !this.city && this.mode === "walk" && !this.sitting &&
        !this.body.swimming,
    );
    this.avatar.posture = this.sitting
      ? "seated"
      : this.body.swimming
      ? "swimming"
      : "standing";
    this.avatar.root.visible = outsideView && this.mode !== "car" &&
      !this.fleet.craft;
    this.avatar.root.position.set(pose.x, pose.y, pose.z);
    if (this.body.swimming) this.avatar.root.position.y += 1.47;
    this.avatar.root.rotation.y = pose.yaw;
    this.avatar.update(dt, this.motion.speed, this.mode, this.body.grounded);
    const cue = this.fleet.update(
      pose,
      this.first,
      this.motion.odometer,
      this.avatar.crank,
      dt,
      this.scene.camera,
      this.avatar,
      this.body,
      this.motion,
      this.conditions.env.hour,
    );
    if (cue) this.sound.cue(cue);
    const env = this.conditions.update(dt, !!this.floor);
    if (this.tier !== env.models) {
      this.tier = this.stream.models = env.models;
      const active = this.floor ?? this.fleet;
      active.refresh(this.stream).then(() => {
        if (this.dialogs.mode) this.preview();
      })
        .catch(() =>
          this.toast(this.t("当前细节暂时无法加载", "Model detail unavailable"))
        );
    }
    this.parking.update(
      dt,
      this.body,
      this.district,
      !!this.floor,
      this.mode,
      this.fleet.parked,
    );
    env.district = this.district;
    const nearby = this.floor?.people.nearby ??
      (!this.city && this.people.nearby);
    const models = this.cast.models(
      env.models > 0 && dt > 0 && (this.avatar.root.visible || nearby),
    );
    this.avatar.detail(models, 0, this.floor?.life.carrying);
    this.people.update(dt, pose, !this.floor && !this.city, env, models);
    this.floor?.people.update(dt, pose, models);
    this.floor?.life.update(dt);
    if (this.floor?.activity.update(dt)) this.sound.cue("sswish");
    this.scene.update(dt, env);
    this.underwater.update(
      this.body.swimming && !this.city,
      this.scene.camera,
      env.elapsed,
      env.hour,
    );
    this.city?.underwater(this.scene.camera, env.elapsed, env.hour);
    this.scene.renderer.render(this.scene.scene, this.scene.camera);
  }
  change(patch: Partial<Preferences>) {
    Object.assign(this.state, patch);
  }
  preview() {
    this.paint(0);
  }
  private frame = (now: number) => {
    if (this.paused) return;
    const raw = this.last ? (now - this.last) / 1000 : 1 / 60;
    this.last = now;
    const dt = Math.max(.0001, Math.min(.05, raw));
    const moved = this.walk(dt);
    if (this.paused) return;
    if (this.city) this.city.update(dt, this.motion.speed);
    else {this.stream.update(
        dt,
        this.outdoorPose,
        this.motion.speed,
        this.conditions.env.models,
        this.framing?.id,
      );}
    this.paint(dt);
    this.conditions.sample(raw);
    if (this.sound.enabled) {
      const p = this.outdoorPose;
      this.sound.update(
        this.body.grounded ? moved : 0,
        this.mode,
        this.motion.speed,
        !!this.floor,
        this.city ? 0 : Math.max(0, 1 - distance(p, this.points.lake) / 60),
        !this.city && !this.floor && p.y < .4 && this.stream.grass(p.x, p.z),
        this.fleet.craft,
        this.body.depth,
      );
    }
    if ((this.hudTime -= dt) <= 0) {
      this.hudTime = .16;
      this.hud();
    }
    if ((this.toastTime -= dt) <= 0) byId("toast").hidden = true;
    this.introTime -= dt;
    this.frameId = requestAnimationFrame(this.frame);
  };
  inspect() {
    return {
      edition: this.catalog.edition,
      player: {
        ...this.body.pose,
        firstPerson: Number(this.first),
        mode: this.mode,
        room: this.room,
        outside: this.district,
        swimming: this.body.swimming,
        depth: this.body.depth,
        seated: !!this.sitting,
        grounded: this.body.grounded,
        speed: this.motion.speed,
        landing: this.motion.landing,
        altitude: this.motion.altitude,
        pitch: this.controls.pitch,
      },
      stops: this.catalog.stops.map(({ id }) => ({
        id,
        ...this.points[id],
        pin: this.atlas.pin(id),
      })),
      origin: this.launch.request.origin?.id,
      warning: this.launch.request.invalid || undefined,
      keys: [...this.controls.keys],
      steer: this.controls.steer,
      looking: this.controls.looking,
      suit: this.avatar.suitIndex,
      backpack: this.avatar.backpack,
      watchingCat: this.cat.watching,
      activity: this.floor?.activity.active,
      students: this.floor?.people.count ?? this.people.count,
      roomPopulation: this.floor?.people.total,
      vehicle: this.fleet.name,
      transitioning: this.fleet.transitioning,
      nearby: this.parking.near()?.mode,
      open: this.fleet.open,
      framing: this.framing?.id,
      nearest: this.nearest.id,
      door: this.entry?.slot,
      city: this.city?.keys,
      assets: {
        loaded: [...this.stream.loaded.keys()],
        ...this.launch.source.stats,
      },
      visited: [...this.visited],
      route: this.routePlaying,
      env: { ...this.conditions.env },
      drawCalls: this.scene.renderer.info.render.calls,
      triangles: this.scene.renderer.info.render.triangles,
      reflection: { ...this.scene.reflectionStats },
      buffers: { ...this.scene.renderer.info.memory },
    };
  }
  private localize() {
    byId("region").textContent = this.t("观山湖校区", "GUANSHANHU");
    byId("guideLabel").textContent = byId("mapTourLabel").textContent = this.t(
      "校园导览",
      "Campus tour",
    );
    byId("guideLabel").hidden = this.offline;
    byId<HTMLButtonElement>("where").disabled = this.offline;
    byId("touch").hidden = !this.mobile;
    byId("action").dataset.do = "prompt";
    if (!this.en) return;
    byId("intro").textContent =
      "W A S D   Move    ·    Drag to look    ·    M   Map    ·    ?   Controls";
    for (
      const [key, label] of Object.entries({
        map: "Map M",
        photo: "Photo P",
        menu: "Menu Esc",
        close: "Close",
        back: "Back",
        light: "Time and weather",
        tour: "Campus tour",
        view: "View",
      })
    ) {
      document.querySelectorAll('[data-do="' + key + '"]').forEach((el) =>
        el.setAttribute("aria-label", label)
      );
    }
    byId("compass").title = "Open map · M";
    this.canvas.setAttribute("aria-label", "Explore Guiyang No. 1 High School");
    byId("touchDownLabel").textContent = "Down";
    document.querySelector('[data-hold="ShiftLeft"]')!.textContent = "Run";
    document.querySelector('[data-do="view"]')!.textContent = "View";
  }
  restoreView(pose: Pose) {
    const { x, y, z } = pose;
    if (this.city && !this.city.canEnter(x, z)) return;
    const feet = this.body.standing(x, z, "walk", 0, y);
    if (feet !== undefined && Math.abs(y - feet) < .4) {
      this.body.teleport({ ...pose, y: feet });
    }
  }
  start() {
    this.running = true;
    this.localize();
    byId("hud").hidden = false;
    this.hud();
    this.preview();
    if (this.launch.request.invalid) {
      this.toast(
        this.t(
          "起点无效，可打开地图选择",
          "Unknown stop. Open the map to choose a place.",
        ),
      );
    }
    const signal = this.listeners.signal;
    const store = () => {
      if (!new URLSearchParams(location.search).has("scene")) save(this.state);
    };
    window.addEventListener("resize", () => {
      this.scene.resize();
      if (this.framing) this.frameView(this.framing);
      this.preview();
    }, { signal });
    this.canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      this.pause(true);
      this.launch.fail(Error("WebGL context lost"));
    }, { signal });
    document.addEventListener("visibilitychange", () => {
      this.pause(document.hidden || !!this.dialogs.mode);
      if (document.hidden) store();
    }, { signal });
    window.addEventListener("pagehide", (event) => {
      store();
      if (!event.persisted) this.dispose();
    }, { signal });
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) this.pause(!!this.dialogs.mode);
    }, { signal });
    byId("loading").hidden = true;
    this.canvas.focus();
    document.documentElement.dataset.ready = "yes";
    this.resume();
  }
  dispose() {
    this.running = false;
    this.listeners.abort();
    cancelAnimationFrame(this.frameId);
    this.controls.dispose();
    this.dialogs.dispose();
    this.atlas.dispose();
    this.stream.dispose();
    this.campus.dispose();
    this.floor?.dispose();
    this.city?.dispose();
    this.sound.dispose();
    this.fleet.clear();
    this.parking.dispose();
    this.underwater.dispose();
    this.people.dispose();
    this.cat.dispose();
    this.avatar.dispose();
    this.cast.dispose();
    this.scene.dispose();
  }
}
