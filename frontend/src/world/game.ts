import { yieldStartup } from "./startup";
import { Atlas } from "./atlas";
import { CampusCat } from "./cat";
import { District } from "./district";
import { districtStops } from "./district-stops";
import { Underwater } from "./underwater";
import { Parking, type Vehicle } from "./parking";
import { Pedestrians } from "./pedestrians";
import { seatNear } from "./rest";
import { Avatar, waveReach } from "./avatar";
import { Cast } from "./walker";
import type { Launch } from "./boot";
import { Conditions, type Preferences, save, timeText } from "./conditions";
import { byId, Controls } from "./controls";
import {
  boardLabel,
  doorName,
  interactionHints,
  motionHint,
  type Prompt,
} from "./interaction-hints";
import { closestStop, wingPoints } from "./destinations";
import { Dialogs, isDialog } from "./dialogs";
import { rooms, routes } from "./directory";
import { mealBearing, mealTarget } from "./canteen-guide";
import { destinationAt, distance, eyeHeight, Motion, turn } from "./motion";
import { type CampusPhysics, gateLane, spawns } from "./physics";
import type { Scenery } from "./scenery";
import { Soundscape } from "./sound";
import { type Stream } from "./stream";
import type { Mode, Pose } from "./types";
import { pathTo } from "./walk-path";
import { Fleet, Interior } from "./places";
import { lens, type Sightline } from "./sightlines";
import { doorwayView } from "./doorway-view";
import {
  crossedSill,
  crossesDoor,
  fromDoor,
  nearbyDoor,
  walkThrough,
} from "./passage";
import { type Portal, portals, studySpawns } from "./portals";

export class Game {
  readonly motion = new Motion();
  readonly avatar = new Avatar();
  readonly fleet = new Fleet();
  readonly mobile = matchMedia("(pointer:coarse)").matches;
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
  private crossingScene = false;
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
    readonly state: Preferences,
    private readonly contextLost: AbortSignal,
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
    this.stream.effects = this.conditions.env.quality;
    this.first = !!launch.request.origin;
    this.wings = wingPoints(campus);
    this.people = new Pedestrians(campus, points, this.lang);
    this.parking = new Parking(scene.scene, this.stream, this.people.contacts);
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
    this.cat = new CampusCat(points.residences);
    scene.scene.add(
      this.avatar.root,
      this.fleet.root,
      this.people.root,
      this.cat.root,
    );
    contextLost.addEventListener("abort", () => {
      this.running = false;
      this.pause(true);
      this.floor?.releaseShade();
      this.scene.surfaces.dispose();
      this.scene.windowRooms.suspend();
    }, { once: true, signal: this.listeners.signal });
  }
  private get paused() {
    return !this.running || !!this.dialogs.mode || this.busy || document.hidden;
  }
  pause(value: boolean) {
    if (!value && this.contextLost.aborted) return;
    this.last = 0;
    // During a walking handoff, keyup and lostpointercapture still clear
    // released inputs. Preserve held movement across the two scene loads.
    if (!this.crossingScene || document.hidden) this.controls.clear();
    if (
      value && document.pointerLockElement &&
      (!this.crossingScene || document.hidden)
    ) document.exitPointerLock();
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
      ? this.city.atGate || distance(this.outdoorPose, districtStops[0]) < 14
      : distance(this.outdoorPose, spawns.default) < 7;
  }
  private hint() {
    const prompts = byId("prompts");
    if (prompts.hidden !== this.fleet.transitioning) {
      prompts.hidden = this.fleet.transitioning;
    }
    if (prompts.hidden) {
      byId("intro").hidden = byId("touchDown").hidden = true;
      return;
    }
    const near = this.parking.near(), door = this.door;
    const open = door !== undefined &&
      (this.mode === "car" || this.fleet.parked === near) &&
      this.fleet.doorOpen(door);
    const main = this.interaction();
    const hints = interactionHints(
      this.lang,
      main ?? this.fallback(),
      this.mode === "walk" && !this.body.swimming ? near?.mode : undefined,
      this.floor?.people.nearby ?? (!this.city && this.people.nearby),
      door === undefined ? undefined : { index: door, open },
    );
    const hideIntro = !!main || this.introTime <= 0 ||
      this.mode !== "walk" ||
      this.body.swimming || !!this.floor || !!this.framing || !!this.sitting ||
      !!hints.doorAction || !!hints.rideAction || !!hints.greetAction;
    if (byId("intro").hidden !== hideIntro) byId("intro").hidden = hideIntro;
    for (const [id, hint] of Object.entries(hints)) {
      const button = byId(id);
      const hidden = !hint || (this.mobile && id === "doorAction");
      if (button.hidden !== hidden) button.hidden = hidden;
      if (!hint || button.hidden) continue;
      const keys = hint.keys.replaceAll(" ", " / ");
      if (button.textContent === hint.label && button.dataset.key === keys) {
        continue;
      }
      button.dataset.key = keys;
      button.setAttribute("aria-keyshortcuts", hint.keys);
      button.setAttribute("aria-label", hint.label);
      (button.querySelector("[dir]") ?? button).textContent = hint.label;
    }
    if (!this.mobile) return;
    const down = byId("touchDown");
    const hidden = this.mode !== "fly" && !hints.doorAction &&
      !this.body.swimming;
    if (down.hidden !== hidden) down.hidden = hidden;
    const label = hints.doorAction
      ? (open ? this.t("关门", "Close") : this.t("开门", "Open"))
      : this.body.swimming
      ? this.t("潜", "Dive")
      : this.t("降", "Down");
    if (byId("touchDownLabel").textContent !== label) {
      byId("touchDownLabel").textContent = label;
    }
    const name = hints.doorAction?.label ?? label;
    if (down.getAttribute("aria-label") !== name) {
      down.setAttribute("aria-label", name);
    }
    const fast = document.querySelector<HTMLElement>(
      '[data-hold="ShiftLeft"]',
    )!;
    if (fast.hidden !== this.body.swimming) fast.hidden = this.body.swimming;
    const speed = this.mode === "walk"
      ? this.t("快跑", "Run")
      : this.t("加速", "Fast");
    if (fast.textContent !== speed) {
      fast.querySelector("[dir]")!.textContent = speed;
    }
    const up = this.mode === "fly" || this.body.swimming
      ? this.t("升", "Up")
      : this.mode === "walk"
      ? this.t("跳", "Jump")
      : this.t("刹车", "Brake");
    if (byId("touchUpLabel").textContent !== up) {
      byId("touchUpLabel").textContent = up;
    }
    if (byId("touchUp").getAttribute("aria-label") !== up) {
      byId("touchUp").setAttribute("aria-label", up);
    }
  }
  private fallback() {
    return this.city
      ? {
        label: this.t("打开地图", "Open map"),
        run: () => this.dialogs.open("map"),
      }
      : {
        label: this.t("地标图志", "Landmarks"),
        run: () => this.dialogs.open("search"),
      };
  }
  // Use the same choice for the HUD, the G key and the touch action.
  private interaction(): (Prompt & { run: () => void }) | undefined {
    const option = (
      zh: string,
      en: string,
      run: () => void,
      shortcut?: Prompt["shortcut"],
    ) => ({
      label: this.t(zh, en),
      run,
      shortcut,
    });
    const greet = () =>
      option("打招呼", "Say hello", () => this.action("greet"), "greet");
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
            const action = room.life.interact(this.pose);
            if (!action) return;
            this.stopWalking();
            if (action.seat) {
              // Consume the approach input. Only a new step should stand up.
              this.controls.clear();
              this.sitting = action.seat;
              this.controls.orbit = 0;
              if (room.life.phase === "eating") {
                this.mealView = {
                  zoom: this.controls.zoom,
                  pitch: this.controls.pitch,
                };
                this.frameMeal();
              } else this.controls.pitch = 0;
            } else if (this.first && room.life.phase === "carrying") {
              this.controls.pitch = Math.min(this.controls.pitch, -.32);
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
      const target = mealTarget(room.life, this.pose);
      if (target) {
        return option(
          target.full ? "看向空座" : "看向还盘处",
          target.full ? "Face a seat" : "Face a window",
          () => {
            this.stopWalking();
            this.pose.yaw = target.yaw;
            this.controls.pitch = -.13;
            this.controls.orbit = 0;
          },
        );
      }
      return room.people.nearby ? greet() : exit;
    }
    if (this.mode === "fly") {
      return this.motion.landing
        ? option("取消降落", "Cancel landing", () => this.onFoot(), "land")
        : option("自动降落", "Land", () => this.onFoot(), "land");
    }
    if (this.mode !== "walk") {
      return this.mode === "car"
        ? option("下车", "Exit car", () => this.onFoot(), "ride")
        : option("下车", "Dismount", () => this.onFoot(), "ride");
    }
    if (this.city?.atGate) {
      return option("进入校园", "Enter campus", () => this.enterGate());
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
      return {
        label: boardLabel(near.mode, this.lang),
        shortcut: "ride",
        run: () => this.action("ride"),
      };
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
    (this.interaction() ?? this.fallback()).run();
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
  private mealView?: { zoom: number; pitch: number };
  private frameMeal() {
    // In third person, frame the near side of the table instead of backing
    // into the next row. Keep the regular camera collision and mouse orbit.
    this.controls.orbit = this.first ? 0 : Math.PI * .63;
    this.controls.pitch = this.first ? -.53 : -.08;
    this.controls.zoom = 1.8;
  }
  private stand() {
    if (!this.sitting) return;
    if (this.mealView) {
      Object.assign(this.controls, this.mealView);
      this.mealView = undefined;
    }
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
    let travel: number | undefined;
    if (
      !this.city && !this.routePlaying && this.mode === "walk" &&
      !this.body.swimming
    ) {
      const forward = c.held("KeyW") - c.held("KeyS") + c.steer[1];
      const side = c.held("KeyD") - c.held("KeyA") + c.steer[0];
      if (Math.hypot(forward, side) > .001 || target) {
        const door = this.body.grounded && nearbyDoor(this.pose, this.entry);
        const heading = this.pose.yaw + c.orbit;
        travel = target
          ? Math.atan2(this.pose.x - target.x, this.pose.z - target.z)
          : heading - Math.atan2(side, forward);
        if (door && crossesDoor(this.pose, door, !!this.floor, travel)) {
          if (this.floor) this.leave(door, heading);
          else void this.visit(door.room, door, undefined, heading);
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
    const { x: startX, z: approach } = this.body.pose;
    const moved = this.motion.advance(
      this.body,
      c,
      dt,
      target,
      this.city ? undefined : (this.floor?.people ?? this.people).contacts,
    );
    if (moved && (this.floor || travel !== undefined) && !this.body.swimming) {
      const door = crossedSill(this.entry, startX, approach, this.pose, travel);
      if (door) {
        if (this.floor) this.leave(door, this.pose.yaw);
        else void this.visit(door.room, door, undefined, this.pose.yaw);
        return 0;
      }
    }
    if (this.floor && this.entry) {
      // No room extends below the eastern skybridge floor (-3.05 m).
      if (this.pose.y < -4) {
        this.stopWalking();
        this.controls.clear();
        this.resetMotion();
        this.body.teleport(fromDoor(this.entry.inside));
        return 0;
      }
    }
    if (
      this.city?.crossingGate && this.mode === "walk" &&
      this.body.pose.z < approach && this.body.grounded
    ) {
      void this.enterGate(true);
      return 0;
    }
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
  private async switchPlace(task: () => Promise<void>, crossing = false) {
    if (this.busy) return;
    if (crossing) this.crossingScene = true;
    this.busy = true;
    this.dialogs.close();
    this.pause(true);
    // Avoid a one-frame loading flash on a warm crossing.
    const announce = () =>
      this.toast(this.t("正在准备场景…", "Preparing the scene…"));
    const pending = crossing ? window.setTimeout(announce, 160) : undefined;
    if (!crossing) announce();
    try {
      await task();
      byId("toast").hidden = true;
    } catch (error) {
      if (crossing) {
        this.controls.clear();
        this.stopWalking();
      }
      console.warn(error);
      this.toast(
        this.t(
          "暂时无法前往，已留在原地。可重试。",
          "Unavailable. You can retry from here.",
        ),
      );
    } finally {
      clearTimeout(pending);
      this.busy = false;
      this.pause(false);
      if (crossing) this.crossingScene = false;
      this.canvas.focus();
    }
  }
  private leaveCity() {
    if (!this.city) return;
    this.city.dispose();
    this.city = undefined;
    this.stream.indoors(false);
  }
  private async enterGate(walking = false) {
    if (!this.city || this.busy) return;
    this.crossingScene = walking;
    try {
      // Continue on the same side of the central stone, aligned with a bridge.
      await this.travel(
        "nanming",
        undefined,
        gateLane(this.city.body.pose.x < -57 ? -1 : 1, 90),
      );
    } finally {
      this.crossingScene = false;
    }
  }
  travel(id: string, shot?: Sightline, arrival?: Pose) {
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
      this.campus.teleport(arrival ?? shot?.pose ?? this.points[id]);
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
  private exitZone?: string;

  private crossingPose(
    door: Portal,
    destination: CampusPhysics,
    heading: number,
  ) {
    return walkThrough(
      door,
      !!this.floor,
      this.pose,
      heading,
      (p) => destination.standing(p.x, p.z, "walk", p.yaw, p.y),
    );
  }

  visit(id: number, door?: Portal, study?: Pose, heading?: number) {
    const walking = heading !== undefined;
    const entry = door ??
      portals.find((p) => p.room === id && p.slot === (id === 2 ? 1 : 0))!;
    const zone = this.catalog.landmarks.find((mark) => mark.id === rooms[id][1])
      ?.zone;
    return this.switchPlace(async () => {
      const room = await Interior.enter(id, this.stream, this.avatar.backpack);
      const base = this.stream.loaded.get("base");
      if (base && id !== 0) {
        room.root.add(
          doorwayView(
            entry,
            base,
            zone ? this.stream.loaded.get(zone) : undefined,
          ),
        );
      }
      const arrival = walking
        ? this.crossingPose(entry, room.body, heading)
        : fromDoor(entry.inside);
      this.toLand();
      this.leave();
      this.stopWalking();
      if (walking) this.motion.crossing(arrival.yaw - heading);
      else this.resetMotion();
      this.fleet.clear();
      this.leaveCity();
      this.entry = entry;
      this.exitZone = zone;
      this.campus.teleport(fromDoor(this.entry.outside));
      if (study) room.body.teleport(study);
      else if (door) room.body.teleport(arrival);
      this.floor = room;
      this.sound.cue("sdoor");
      this.stream.indoors(true, door && !study ? zone : undefined);
      this.scene.scene.add(room.root);
      if (!door || study) {
        this.first = true;
        this.controls.pitch = 0;
      }
      this.controls.orbit = 0;
    }, walking);
  }
  private leave(door?: Portal, heading?: number) {
    if (!this.floor) return;
    if (door) {
      this.stopWalking();
      const arrival = heading === undefined
        ? fromDoor(door.outside)
        : this.crossingPose(door, this.campus, heading);
      this.campus.teleport(arrival);
      if (heading !== undefined) this.motion.crossing(arrival.yaw - heading);
    }
    this.exitZone = undefined;
    this.entry = undefined;
    this.stand();
    this.floor.dispose();
    this.floor = undefined;
    this.stream.indoors(false);
    if (heading === undefined) this.resetMotion();
    if (!door) this.controls.pitch = 0;
    this.controls.orbit = 0;
    this.hudTime = 0;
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
      const y = body.standing(p.x, p.z, mode, p.yaw, p.y, vehicle?.pose);
      if (y !== undefined) landing = { ...p, y };
    }
    if (!landing) {
      this.dialogs.close();
      this.toast(this.t("请先到开阔的路面", "Move to an open path first"));
      return;
    }
    const target = landing;
    const curb = mode === "car"
      ? this.parking.carAccess(body, vehicle?.pose ?? target)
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
    const name = doorName(door, this.lang);
    this.toast(
      name + (open ? this.t("已打开", " open") : this.t("已关闭", " closed")),
    );
    this.sound.cue(open ? "sopenCar" : "scloseCar");
  }
  private action(key: string) {
    if (this.busy || this.fleet.transitioning) return;
    this.hudTime = 0;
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
          if (this.mealView) this.frameMeal();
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
        else {
          this.toast(
            this.t(
              "请走近车辆，或按 Z 选择交通工具",
              "Move closer to a vehicle or press Z to choose one",
            ),
          );
        }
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
        if (this.first) {
          this.first = false;
          if (this.mealView) this.frameMeal();
        }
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
    const bearing = this.floor &&
      mealBearing(this.floor.life, this.pose, this.lang);
    dial.hidden = !bearing && this.mode === "walk" && !this.body.swimming;
    if (bearing) dial.textContent = bearing;
    else if (!dial.hidden) {
      const velocity = Math.round(this.motion.speed * 3.6) + " km/h";
      dial.textContent = this.body.swimming
        ? this.t("水深 ", "Depth ") + this.body.depth.toFixed(1) + " m"
        : this.mode === "fly"
        ? velocity + " · " + this.motion.altitude.toFixed(1) + " m"
        : velocity;
    }
    dial.dataset.motion = this.mobile
      ? ""
      : motionHint(this.mode, this.body.swimming, this.lang);
    this.atlas.mini(this.outdoorPose, this.district);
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
    this.avatar.root.rotation.y = this.sitting
      ? pose.yaw
      : this.motion.facing ?? pose.yaw;
    if (this.mode !== "car") {
      this.avatar.waveReach = waveReach(
        this.floor && rooms[this.floor.id][0],
        pose,
      );
      this.avatar.update(
        dt,
        this.motion.speed,
        this.mode,
        this.body.grounded,
        this.sitting ? 0 : this.motion.pivot,
      );
    }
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
    this.stream.effects = env.quality;
    if (!this.floor && !this.city) this.stream.schoolTime(env.hour);
    if (this.tier !== env.models) {
      this.tier = this.stream.models = env.models;
      if (!this.tier) this.cast.dispose();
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
    const mealNotice = this.floor?.life.update(dt, this.avatar, !!models);
    if (mealNotice) this.toast(mealNotice[this.lang]);
    this.avatar.detail(models, 0);
    const eye = pose.y + eyeHeight(!!this.sitting, this.mode);
    this.people.update(
      dt,
      pose,
      !this.floor && !this.city,
      env,
      models,
      eye,
      this.mode,
      this.parking.shadowCars,
    );
    this.floor?.people.update(dt, pose, models, eye, env.hour);
    this.floor?.updateShade(this.stream, env.models === 2 && env.quality === 2);
    if (this.floor?.activity.update(dt)) this.sound.cue("sswish");
    this.scene.lampCasters.update(
      env,
      this.avatar,
      this.people.root,
      this.fleet,
      this.parking.shadowCars,
      this.mode,
    );
    this.scene.update(dt, env);
    this.underwater.update(
      this.body.swimming && !this.city,
      this.scene.camera,
      env.elapsed,
      env.hour,
    );
    this.city?.underwater(this.scene.camera, env.elapsed, env.hour);
    // Resolve against this frame's contacts and door, even at running
    // speed. Only the map, clock and labels use the slower HUD cadence.
    this.hint();
    this.scene.render();
  }
  change(patch: Partial<Preferences>) {
    Object.assign(this.state, patch);
  }
  preview() {
    if (!this.running) return;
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
    else {
      this.stream.update(
        dt,
        this.outdoorPose,
        this.motion.speed,
        this.conditions.env.models,
        this.framing?.id,
      );
    }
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
      if (this.floor && this.entry && this.exitZone) {
        this.stream.threshold(
          this.exitZone,
          !!nearbyDoor(this.pose, this.entry, 5),
        );
      }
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
        bodyYaw: this.avatar.root.rotation.y,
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
      meal: this.floor && rooms[this.floor.id][0] === "dining"
        ? { phase: this.floor.life.phase, dish: this.floor.life.dish }
        : undefined,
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
      windowRooms: { ...this.scene.windowRooms.stats },
      surfaces: this.scene.surfaces.stats,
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
    for (
      const [command, key, zh, en] of [
        ["light", "T", "时间与天气", "Time and weather"],
        ["photo", "P", "拍照", "Photo"],
        ["menu", "Escape", "菜单", "Menu"],
        ["map", "M", "地图", "Map"],
        ["view", "V", "切换视角", "Change view"],
        ["zoomIn", "=", "放大", "Zoom in"],
        ["zoomOut", "-", "缩小", "Zoom out"],
      ]
    ) {
      const el = document.querySelector<HTMLElement>(
        '[data-do="' + command + '"]',
      )!;
      el.setAttribute("aria-keyshortcuts", key);
      el.title = this.t(zh, en) + " · " + key;
    }
    byId("intro").textContent = this.t(
      "WASD 移动 · Shift 快跑 · 空格 跳跃 · 拖动环顾 · / 操作指南",
      "WASD Move · Shift Run · Space Jump · Drag to look · / Controls",
    );
    if (!this.en) return;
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
    const view = document.querySelector('[data-do="view"]')!;
    (view.querySelector("[dir]") ?? view).textContent = "View";
  }
  restoreView(pose: Pose) {
    const { x, y, z } = pose;
    if (this.city && !this.city.canEnter(x, z)) return;
    const feet = this.body.standing(x, z, "walk", 0, y);
    if (feet !== undefined && Math.abs(y - feet) < .4) {
      this.body.teleport({ ...pose, y: feet });
    }
  }
  async start(shaders: Promise<unknown>) {
    this.localize();
    byId("hud").hidden = false;
    this.hud();
    await Promise.all([yieldStartup(), shaders]);
    if (this.contextLost.aborted) return this.dispose();
    this.running = true;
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
      if (!this.running) return;
      this.scene.resize();
      if (this.framing) this.frameView(this.framing);
      this.preview();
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
