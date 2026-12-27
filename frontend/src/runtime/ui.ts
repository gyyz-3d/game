import {
  $,
  bytes,
  cstring,
  description,
  frame,
  meta,
  renderer,
  sound,
  txt,
  w,
} from "./engine";
import { Action, type ActionId, type Player, player } from "./model";
import { Atlas, glyphs, MiniMap } from "./map";
import type { CampusTour } from "./tour";
import { type Panel, show } from "../panels";
import { bindInput } from "./input";
export type Mode = Panel["mode"] | "map";
const clockAt = (n: number) =>
  [Math.floor(n / 60), n % 60].map((k) => String(k).padStart(2, "0")).join(":");
const cardUrl: Record<string, string> = {};
function getCard(name: string) {
  if (!cardUrl[name]) {
    cardUrl[name] = URL.createObjectURL(
      new Blob([bytes("img" + name)], { type: "image/webp" }),
    );
  }
  return cardUrl[name];
}
const topics: Record<Mode, string> = {
  tour: "校园导览",
  menu: "漫游贵阳一中",
  light: "时间与天气",
  map: "漫游地图",
  help: "操作指南",
  rooms: "室内场景",
  wings: "教学楼首层",
  cars: "校园车辆",
  about: "场景与来源",
};
export class GameUI {
  panel: Mode | "" = "";
  stack: { mode: Mode; control?: string }[] = [];
  hide = false;
  hold = new Set<string>();
  steer = [0, 0];
  msg = "";
  ends = 0;
  started = performance.now();
  intro = true;
  mini = new MiniMap();
  atlas = new Atlas((id) => this.action(Action.teleport, id));
  look: [number, number, number] | null = null;
  shot = false;
  contextAction?: ActionId;
  lastHint = "";
  prevDial = "";
  constructor(
    private canvas: HTMLCanvasElement,
    private campusTour: CampusTour,
    private resetTime: () => void,
  ) {
    bindInput(this, canvas, resetTime);
    $("hud").hidden = false;
    $("touch").hidden = !matchMedia("(pointer:coarse)").matches;
  }
  text(s: string, seconds = 1.85) {
    this.ends = performance.now() + seconds * 1000;
    this.msg = s;
  }
  reset() {
    this.hold.clear();
    this.steer = [0, 0];
    this.look = null;
    $("joystick").querySelector<HTMLElement>(":scope > *")!.style.transform =
      "";
    document.querySelectorAll("#mobileKeys button").forEach((x) =>
      x.classList.remove("active")
    );
  }
  close() {
    show(null);
    this.reset();
    this.panel = "";
    this.stack = [];
    this.canvas.inert = false;
    $("shade").hidden = true;
    if (!this.hide) $("hud").hidden = false;
    sound.pause(document.hidden);
    this.canvas.focus({ preventScroll: true });
    this.intro = false;
    this.resetTime();
  }
  action(id: ActionId, value = 0) {
    this.intro = false;
    if (!w.action(id, value)) {
      this.text("请等上下车动作完成");
      return;
    }
    if (id === Action.teleport || id === Action.reset) {
      this.campusTour.selected = id === Action.teleport ? value : 0;
    }
    if (id === Action.hour || id === Action.weather) return;
    if (this.panel) this.close();
    else $("action").hidden = true;
  }
  switchPanel(mode: Mode | "", from = false, restore?: string) {
    if (!mode) return this.close();
    this.reset();
    this.intro = false;
    if (!from && this.panel && this.panel !== mode) {
      this.stack.push({
        mode: this.panel,
        control: (document.activeElement as HTMLElement)?.dataset.do,
      });
    }
    this.panel = mode;
    this.canvas.inert = true;
    sound.pause(true);
    $("hud").hidden = true;
    $("shade").hidden = false;
    $("back").hidden = this.stack.length === 0;
    $("sheet").dataset.mode = mode;
    txt("caption", mode === "tour" ? this.campusTour.label : topics[mode]);
    const d = player(frame());
    txt(
      "aside",
      mode === "menu"
        ? "已暂停"
        : mode === "map"
        ? (matchMedia("(pointer:coarse)").matches
          ? "再点一次图标前往"
          : "点击图标前往")
        : (mode === "about" ? "v4.2" : ""),
    );
    $("world").hidden = mode !== "map";
    $("mapTour").hidden = mode !== "map" || !this.campusTour.web;
    if (mode === "menu") {
      const actions: [string, string, string][] = [
        ["map", "map", "地图"],
        ["light", "sun", "时间与天气"],
        ["rooms", "home", "室内场景"],
        ["wings", "school", "教学楼首层"],
        ["cars", "car", "校园车辆"],
        ["person", "profile", "切换人物"],
        ["suit", "shirt", "更换校服"],
      ];
      if (d.room >= 0) actions.push(["leave", "leave", "返回室外"]);
      else if ([1, 2, 3].includes(d.mode)) {
        actions.push([
          "vehicle",
          "leave",
          d.mode === 3 ? "着陆离舱" : "停车下车",
        ]);
      } else actions.push(["flight", "fly", d.flying ? "降落" : "喷气背包"]);
      actions.push([
        "sound",
        sound.mute ? "mute" : "sound",
        sound.mute ? "开启声音" : "关闭声音",
      ], ["help", "key", "操作指南"]);
      if (this.campusTour.web) {
        actions.push(["tour", "pin", this.campusTour.label]);
      }
      show({
        mode,
        actions: actions.map((
          [id, key, label],
        ) => [id, glyphs[key] || glyphs.pin, label]),
        fullscreen: !!document.fullscreenElement,
      });
    } else if (mode === "tour") {
      show({ mode, ...this.campusTour.panel(d) });
    } else if (mode === "map") {
      show(null);
      this.atlas.jump(d.outside ? "locate" : "campus");
    } else if (mode === "light") {
      show({
        mode,
        hour: d.minutes,
        weather: d.weather,
        quality: renderer.quality,
        setHour: (n) => this.action(Action.hour, n),
        setWeather: (n) => this.action(Action.weather, n),
        setQuality: (n) => {
          renderer.fixed = true;
          renderer.quality = n;
          renderer.resolution = 1;
          renderer.resize(true);
        },
      });
    } else if (mode === "help") {
      show({ mode });
    } else if (mode === "about") {
      show({ mode, credits: $("credit").textContent });
    } else {
      const cards = [], car = mode === "cars", room = mode === "rooms";
      for (let i = 0; i < (car ? 3 : 9); i++) {
        const picture = car
          ? "car" + w.paintIndex(i)
          : (room ? "card" : "cardwing") + i;
        const [title, sub] = car
          ? [
            "小米 YU7 · " + cstring(w.paintName(i)),
            ["西教学楼", "中教学楼", "东教学楼"][i] + "　上车驾驶",
          ]
          : room
          ? meta.rooms[i]
          : [
            ["德忠楼", "其毅楼", "森璕楼"][Math.floor(i / 3)],
            ["北楼架空层", "中楼自习室", "南楼实验室"][i % 3],
          ];
        cards.push({ title, subtitle: sub, image: getCard(picture) });
      }
      show({ mode, cards, select: (i) => this.selectScene(mode, i) });
    }
    const sheet = $("sheet");
    const target = restore &&
      sheet.querySelector<HTMLElement>('[data-do="' + restore + '"]');
    const first = sheet.querySelector<HTMLElement>(
      mode === "map"
        ? "#tabs button"
        : "#body a, #body button, #body [role=slider], #body input",
    );
    (target || first || sheet.querySelector<HTMLElement>("[data-do=close]")!)
      .focus({ preventScroll: true });
  }
  back() {
    if (!this.panel) this.switchPanel("menu");
    else {
      const parent = this.stack.pop();
      this.switchPanel(parent?.mode ?? "", true, parent?.control);
    }
  }
  photo() {
    if (this.shot) return;
    this.shot = true;
    const a = document.createElement("a"),
      id = new Date().toISOString().replace(/[T:]/g, "-").slice(0, 19);
    a.download = "漫游贵阳一中_" + description(0) + "_" + id + ".png";
    this.canvas.toBlob((blob) => {
      this.shot = false;
      if (!blob) {
        this.text("照片暂时无法保存");
        return;
      }
      const url = URL.createObjectURL(blob);
      a.href = url;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 15000);
      this.text("已拍摄  ·  " + description(0));
    }, "image/png");
  }
  selectScene(mode: "rooms" | "wings" | "cars", index: number) {
    this.action(
      ({ rooms: Action.room, wings: Action.wing, cars: Action.car })[mode],
      index,
    );
  }
  choose(v: string) {
    if (v === "close") return this.close();
    if (v === "back") return this.back();
    if (Object.hasOwn(topics, v)) return this.switchPanel(v as Mode);
    if (["campus", "district", "locate"].includes(v)) return this.atlas.jump(v);
    if (v === "zoomIn" || v === "zoomOut") {
      return this.atlas.zoom(v === "zoomIn" ? 1.5 : 1 / 1.5);
    }
    if (v === "sound") {
      sound.mute = !sound.mute;
      w.action(Action.mute, +sound.mute);
      sound.pause(!!this.panel);
      if (!sound.mute) sound.unlock();
      if (this.panel === "menu") this.switchPanel("menu", true, "sound");
      else this.text(sound.mute ? "声音已关闭" : "声音已开启");
      return;
    }
    if (v === "screen") {
      try {
        const task = document.fullscreenElement
          ? document.exitFullscreen()
          : document.documentElement.requestFullscreen();
        task.catch(() => this.text("请使用浏览器全屏按钮"));
      } catch {
        this.text("请使用浏览器全屏按钮");
      }
      return this.close();
    }
    if (v === "photo") return this.photo();
    if (v === "prompt") {
      return this.action(this.contextAction || Action.interact);
    }
    if (v === "hide") {
      this.hide = !this.hide;
      $("hud").hidden = this.hide;
      return;
    }
    const commands: Record<string, ActionId> = {
      suit: Action.suit,
      person: Action.person,
      view: Action.view,
      flight: Action.flight,
      leave: Action.leave,
      reset: Action.reset,
      vehicle: Action.vehicle,
    };
    const id = commands[v];
    if (id) this.action(id);
  }
  simulate(dt: number) {
    const held = (c: string) => +this.hold.has(c);
    let forward = held("KeyW") - held("KeyS") + this.steer[1],
      side = held("KeyD") - held("KeyA") + this.steer[0];
    const turn = held("KeyE") + held("ArrowRight") - held("KeyQ") -
        held("ArrowLeft"),
      tilt = held("ArrowDown") - held("ArrowUp");
    const mask = (held("ShiftLeft") || held("ShiftRight")) + 2 * held("Space") +
      4 * held("KeyC");
    const len = Math.max(1, Math.hypot(side, forward));
    forward /= len;
    side /= len;
    const n = Math.ceil(dt / .08);
    for (let i = 0; i < n; i++) {
      w.advance(dt / n, forward, side, turn, tilt, mask);
    }
  }
  render(d: Player, time: number) {
    if (this.hide || this.panel) return;
    txt("region", description(1));
    txt("place", description(0));
    txt("watch", clockAt(d.minutes));
    txt("period", description(3));
    txt("weather", description(2));
    const note = time < this.ends ? this.msg : description(4),
      reply = description(6);
    $("toast").hidden = !note;
    txt("toast", note);
    $("chat").hidden = !reply;
    txt("chat", reply);
    const mode = d.mode,
      alt = mode === 3 || mode === 5,
      speed = Math.abs(d.speed);
    let msg = description(5), key = d.canRide ? "F" : "G";
    if (mode === 3) msg = d.landing ? "取消降落" : "着陆离舱";
    if (mode === 1) msg = "停车下车";
    if (mode === 2) msg = "停放自行车";
    if (mode === 5) {
      msg = d.landing ? "取消降落" : "降落";
      key = "X";
    }
    if (mode === 4) {
      msg = "上浮　/　潜水";
      key = "空格 · C";
    }
    this.contextAction = key === "F"
      ? Action.vehicle
      : key === "X"
      ? Action.flight
      : Action.interact;
    const a = $("action");
    a.hidden = !msg || mode === 4;
    if (msg && this.lastHint !== key + msg) {
      this.lastHint = key + msg;
      const k = document.createElement("kbd");
      k.textContent = key;
      a.replaceChildren(k, document.createTextNode(msg));
    }
    $("intro").hidden = !this.intro || time - this.started > 9200 || !!msg;
    if (!$("touch").hidden) {
      txt(
        "touchUpLabel",
        alt || mode === 4 ? "升" : mode === 1 || mode === 2 ? "刹车" : "跳",
      );
      txt("touchDownLabel", mode === 4 ? "潜" : alt ? "降" : "门");
      $("touchDown").hidden = !alt && mode !== 4 && mode !== 1;
    }
    const dial = $("dial");
    dial.hidden = mode < 1 || mode > 5;
    if (!dial.hidden) {
      const state = mode === 4
        ? (d.underwater > 0 ? "水下" : "水面")
        : alt
        ? (d.landing ? "降落中" : speed < .55 ? "悬停" : "飞行中")
        : d.speed < -.2
        ? "倒车"
        : speed > .32
        ? "行驶中"
        : "静止";
      const label = mode === 4
        ? d.depth.toFixed(1) + " <i>米</i>"
        : alt
        ? Math.round(d.height) + " <i>m</i>　" + Math.round(speed) +
          " <i>m/s</i>"
        : Math.round(speed * 3.6) + " <i>km/h</i>";
      const h = "<small><b>" + description(1) + "</b>" + state +
        "</small><div>" + label + "</div>";
      if (this.prevDial !== h) {
        this.prevDial = h;
        dial.innerHTML = h;
      }
    }
    this.mini.render(d, time);
  }
}
