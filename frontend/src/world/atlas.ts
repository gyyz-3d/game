import { CampusPlan } from "./atlas-plan";
import { districtStops } from "./district-stops";
import type { Landmark, Language, Pose } from "./types";

type Context = CanvasRenderingContext2D;
type Point = { x: number; y: number };
type Box = Point & { w: number; h: number };
type Stop = Landmark | (typeof districtStops)[number];
type Pin = Point & { stop: Stop; label?: Box };
const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const byId = (id: string) => document.getElementById(id)!;
const tau = Math.PI * 2;

const routes = [
  "lake",
  "library",
  "entrance",
  "nanming",
  "district-60",
  "district-69",
  "district-85",
];
const cityPriority = [60, 69, 85, 79, 83, 62, 82, 72, 76, 75, 80].map((i) =>
  "district-" + i
);
// Extent of the original Guanshanhu street plan, converted from Y to -Z.
const bounds = { x: -1430, z: -4188, w: 3968, h: 5120 };
const priority = <T extends Stop>(stops: T[], order: string[]) => {
  const rank = (id: string) =>
    order.includes(id) ? order.indexOf(id) : order.length;
  return stops.slice().sort((a, b) => rank(a.id) - rank(b.id));
};
const districtById = new Map(districtStops.map((s) => [s.id, s]));
const city = priority(districtStops, cityPriority);
const overview = [
  ...routes,
  "west",
  "east",
  "daxia-gym",
  "yucui",
  "international",
  "dining",
  "residences",
  "academy",
  "admin",
  "science",
  "history",
];
const icons: Record<string, Path2D> = {
  lake: new Path2D(
    "M-8 -4Q-6 -6 -4 -4T0 -4T4 -4T8 -4M-8 0Q-6 -2 -4 0T0 0T4 0T8 0M-8 4Q-6 2 -4 4T0 4T4 4T8 4",
  ),
  library: new Path2D("M0 -5Q-3 -7 -8 -6V5Q-3 4 0 6Q3 4 8 5V-6Q3 -7 0 -5V6"),
  entrance: new Path2D("M0 -8L2 -3L8 -2L4 2L5 7L0 4L-5 7L-4 2L-8 -2L-2 -3Z"),
  nanming: new Path2D(
    "M-8 6H8 M-6 6V-3H6V6 M-8 -3L0 -7L8 -3 M-2 6V1A2 2 0 012 1V6",
  ),
};
icons["district-60"] = icons.nanming;
icons["district-69"] = icons.entrance;
icons["district-85"] = new Path2D(
  "M-9 7H9M-7 7V-1H0V-7H6V7M0 -1V7M3 -4V-3M3 0V1M-4 2V3",
);
function fit(canvas: HTMLCanvasElement) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    d = Math.min(devicePixelRatio, 2);
  if (
    canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)
  ) {
    canvas.width = Math.round(w * d);
    canvas.height = Math.round(h * d);
  }
  const ctx = canvas.getContext("2d", { alpha: false })!;
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.lineCap = ctx.lineJoin = "round";
  return { ctx, w, h };
}
function arrow(c: Context, p: Point, yaw: number, size: number) {
  c.save();
  c.translate(p.x, p.y);
  c.rotate(-yaw);
  c.scale(size, size);
  c.fillStyle = "rgb(0 91 138 / 14%)";
  c.beginPath();
  c.arc(0, 0, 20, 0, tau);
  c.fill();
  c.fillStyle = "rgb(8 76 140)";
  c.lineWidth = 2;
  c.strokeStyle = "white";
  const head = new Path2D("M0 -15L9 10L0 6L-9 10Z");
  c.fill(head);
  c.stroke(head);
  c.restore();
}

export class Atlas {
  private chart = byId("chart") as HTMLCanvasElement;
  private compass = byId("mini") as HTMLCanvasElement;
  private credit = document.createElement("a");
  private tooltip = byId("pin");
  private plan = new CampusPlan();
  private miniPose?: Pose & { district: boolean };
  // The open tab and the player's region are independent while previewing a trip.
  private district = false;
  private outside = false;
  private surround?: ImageBitmap;
  private loading = false;
  private landmarks: Landmark[];
  private pins: Pin[] = [];
  private selected?: Pin;
  private view = "campus";
  private player!: Pose;
  private x = 0;
  private z = 0;
  private scale = 1;
  private min = 1;
  private events = new AbortController();
  private resize = new ResizeObserver(() => {
    // The HUD can become visible while the game is paused at the first frame.
    this.paintMini();
    if (this.chart.clientHeight && this.player) this.command(this.view);
    else if (!this.outside) void this.syncSurround();
  });

  constructor(
    landmarks: Landmark[],
    private points: Record<string, Pose>,
    private lang: Language,
    private travel: (id: string) => void,
  ) {
    this.landmarks = priority(landmarks, overview);
    const en = lang === "en";

    this.tooltip.setAttribute("role", "status");
    byId("source").setAttribute("role", "status");
    this.credit.id = "miniSource";
    this.credit.textContent = "© OpenStreetMap contributors";
    this.credit.href = "https://www.openstreetmap.org/copyright";
    this.credit.target = "_blank";
    this.credit.rel = "noreferrer";
    this.credit.hidden = true;
    byId("compass").after(this.credit);
    const labels: Record<string, string> = en
      ? {
        campus: "Campus",
        district: "District",
        locate: "My location",
        zoomIn: "Zoom in",
        zoomOut: "Zoom out",
      }
      : {
        campus: "校园",
        district: "街区",
        locate: "定位",
        zoomIn: "放大",
        zoomOut: "缩小",
      };
    for (
      const el of document.querySelectorAll<HTMLButtonElement>(
        "#world button[data-do]",
      )
    ) {
      const label = labels[el.dataset.do!];
      el.setAttribute("aria-label", label);
      el.title = label;
      const text = el.querySelector("span[dir]");
      if (text) text.textContent = label;
    }
    this.listen();
    this.resize.observe(this.chart);
    this.resize.observe(this.compass);
  }

  private listen() {
    const chart = this.chart, opts = { signal: this.events.signal };
    const contacts = new Map<number, Point>();
    const position = (e: MouseEvent) => {
      const r = chart.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const pinch = () => {
      const [a, b] = contacts.values();
      return {
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        r: Math.max(6, distance(a, b)),
      };
    };
    let dragged = false;
    chart.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      chart.setPointerCapture(e.pointerId);
      contacts.set(e.pointerId, position(e));
      dragged = contacts.size > 1;
    }, opts);
    chart.addEventListener("pointermove", (e) => {
      const p = position(e), from = contacts.get(e.pointerId);
      if (!from) {
        if (e.pointerType === "mouse") this.show(this.pick(p));
        return;
      }
      if (!dragged && distance(p, from) < 6) return;
      dragged = true;
      const before = contacts.size > 1 ? pinch() : undefined;
      contacts.set(e.pointerId, p);
      if (before) {
        const after = pinch();
        this.transform(before, after, after.r / before.r);
      } else this.transform(from, p, 1);
    }, opts);
    chart.addEventListener("pointerup", (e) => {
      if (!contacts.delete(e.pointerId) || dragged || contacts.size) return;
      const hit = this.pick(position(e));
      if (!hit || (e.pointerType !== "mouse" && hit !== this.selected)) {
        this.show(hit);
      } else this.travel(hit.stop.id);
    }, opts);
    chart.addEventListener(
      "lostpointercapture",
      (e) => contacts.delete(e.pointerId),
      opts,
    );
    chart.addEventListener(
      "pointercancel",
      (e) => contacts.delete(e.pointerId),
      opts,
    );
    chart.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "mouse") this.show();
    }, opts);
    chart.addEventListener("wheel", (e) => {
      e.preventDefault();
      const p = position(e);
      this.transform(p, p, Math.exp(-clamp(e.deltaY, -180, 180) * .0025));
    }, { ...opts, passive: false });
  }

  // A district visit and the full-size preview share one optional bitmap.
  private get needsSurround() {
    return this.outside || (this.district && this.chart.clientHeight > 0);
  }
  private async syncSurround() {
    if (!this.needsSurround) {
      this.surround?.close();
      this.surround = undefined;
      return;
    }
    if (this.loading || this.surround) return;
    const { signal } = this.events;
    this.loading = true;
    try {
      const raw = await window.campus.source.read("surround", signal);
      if (signal.aborted || !this.needsSurround) return;
      const bitmap = await createImageBitmap(
        new Blob([raw], { type: "image/png" }),
        {
          resizeWidth: matchMedia("(pointer:coarse)").matches ? 1536 : 2304,
          resizeQuality: "high",
        },
      );
      if (signal.aborted || !this.needsSurround) {
        bitmap.close();
        return;
      }
      this.surround = bitmap;
      if (this.outside) this.paintMini();
    } catch {
      // Pins remain interactive. Selecting District again retries the image.
    } finally {
      this.loading = false;
    }
    if (!signal.aborted && this.district && this.chart.clientHeight) {
      this.draw(true);
    }
  }

  open(pose: Pose, districtMode = false) {
    this.player = pose;
    this.outside = districtMode;
    this.command(districtMode ? "district" : "campus");
  }
  zoom(factor: number) {
    const { clientWidth: w, clientHeight: h } = this.chart;
    if (!w || !h) return;
    const center = { x: w / 2, y: h / 2 };
    this.transform(center, center, factor);
  }
  command(action: string) {
    if (action === "zoomIn" || action === "zoomOut") {
      return this.zoom(action === "zoomIn" ? 1.6 : 1 / 1.6);
    }
    const { clientWidth: w, clientHeight: h } = this.chart;
    if (!w || !h) return;
    if (action === "district" || action === "campus") {
      this.district = action === "district";
    }
    if (action === "locate") this.district = this.outside;
    this.min = this.district
      ? Math.min((w - 26) / bounds.w, (h - 28) / bounds.h)
      : Math.min((w - 32) / 670, (h - 28) / 690);
    this.view = action;
    void this.syncSurround();
    const en = this.lang === "en";
    byId("caption").textContent = this.district
      ? (en ? "District map" : "街区地图")
      : (en ? "Campus map" : "校园地图");
    this.chart.setAttribute(
      "aria-label",
      this.district
        ? (en ? "Guanshanhu district map" : "观山湖街区地图")
        : (en ? "Guanshanhu campus map" : "观山湖校园地图"),
    );
    if (action === "campus") {
      this.x = 345;
      this.z = 300;
      this.scale = Math.max(this.min, Math.min((w - 32) / 610, (h - 50) / 554));
    } else if (action === "district") {
      this.x = bounds.x + bounds.w / 2;
      this.z = bounds.z + bounds.h / 2;
      this.scale = this.min;
    } else if (action === "locate") {
      this.x = this.player.x;
      this.z = this.player.z;
      this.scale = this.district
        ? Math.max(this.min, Math.min(w, h) / 762)
        : Math.max(this.scale, 2.5);
    }
    this.draw();
  }
  private transform(from: Point, to: Point, factor: number) {
    const next = clamp(this.scale * factor, this.min, this.district ? 3 : 12);
    const w = this.chart.clientWidth / 2, h = this.chart.clientHeight / 2;
    this.x = clamp(
      this.x + (from.x - w) / this.scale - (to.x - w) / next,
      this.district ? bounds.x : 19,
      this.district ? bounds.x + bounds.w : 680,
    );
    this.z = clamp(
      this.z + (from.y - h) / this.scale - (to.y - h) / next,
      this.district ? bounds.z : -42,
      this.district ? bounds.z + bounds.h : 647,
    );
    this.scale = next;
    this.view = "";
    this.draw();
  }
  private position(id: string): Pose {
    return this.points[id] ?? districtById.get(id)!;
  }
  private project(p: Pose) {
    return {
      x: this.chart.clientWidth / 2 + (p.x - this.x) * this.scale,
      y: this.chart.clientHeight / 2 + (p.z - this.z) * this.scale,
    };
  }
  pin(id: string) {
    const { x, y } = this.pins.find((p) => p.stop.id === id) ??
      this.project(this.position(id));
    return { x, y };
  }
  private pick(mouse: Point) {
    let best: Pin | undefined;
    let d = 20;
    for (const pin of this.pins) {
      const box = pin.label;
      if (
        box && mouse.x >= box.x && mouse.x <= box.x + box.w &&
        mouse.y >= box.y && mouse.y <= box.y + box.h
      ) return pin;
      const diff = distance(pin, mouse);
      if (diff < d) {
        d = diff;
        best = pin;
      }
    }
    return best;
  }
  private show(pin?: Pin) {
    if (pin === this.selected) return;
    this.selected = pin;
    const card = this.tooltip;
    card.hidden = !pin;
    this.chart.style.cursor = pin ? "pointer" : "grab";
    if (!pin) return;
    const { stop, x, y } = pin, en = this.lang === "en";
    card.replaceChildren(stop[this.lang]);
    if ("description" in stop) {
      const line = document.createElement("p");
      line.textContent = stop.description[this.lang];
      card.append(line);
    }
    const tip = document.createElement("small");
    tip.textContent = matchMedia("(pointer:coarse)").matches
      ? (en ? "Tap the pin again to travel" : "再次轻触地标前往")
      : (en ? "Click to travel" : "点击前往");
    card.append(tip);
    const w = card.offsetWidth, h = card.offsetHeight;
    card.style.left = clamp(x - w / 2, 6, this.chart.clientWidth - w - 6) +
      "px";
    const tabs = byId("tabs");
    const clear = y - h - 19 > tabs.offsetHeight + tabs.offsetTop + 5;
    card.style.top = clamp(
      clear || y + h + 25 > this.chart.clientHeight ? y - h - 19 : y + 19,
      6,
      this.chart.clientHeight - h - 6,
    ) + "px";
  }

  private ground(
    c: Context,
    w: number,
    h: number,
    x: number,
    z: number,
    scale: number,
    district: boolean,
  ) {
    c.fillStyle = "rgb(225 233 227)";
    c.fillRect(0, 0, w, h);
    if (district && this.surround) {
      c.drawImage(
        this.surround,
        w / 2 - (x - bounds.x) * scale,
        h / 2 - (z - bounds.z) * scale,
        bounds.w * scale,
        bounds.h * scale,
      );
      return;
    }
    const step = (district ? 500 : scale > .75 ? 50 : 100) * scale;
    c.beginPath();
    for (let i = (w / 2 - x * scale) % step; i <= w; i += step) {
      c.moveTo(i, 0);
      c.lineTo(i, h);
    }
    for (let j = (h / 2 - z * scale) % step; j <= h; j += step) {
      c.moveTo(0, j);
      c.lineTo(w, j);
    }
    c.strokeStyle = "rgb(47 97 73 / 10%)";
    c.lineWidth = 1;
    c.stroke();
    if (district) return;
    this.plan.draw(
      c,
      w / 2 - x * scale,
      h / 2 - z * scale,
      scale,
      c.canvas === this.compass,
    );
  }

  private markers(c: Context, w: number, h: number) {
    const player = this.district === this.outside
      ? this.project(this.player)
      : undefined;
    const taken: Box[] = [];
    if (player) {
      taken.push({ x: player.x - 15, y: player.y - 15, w: 30, h: 30 });
    }
    if (w > 300 && h > 250) taken.push({ x: w - 48, y: 10, w: 34, h: 48 });
    for (
      const el of byId("world").querySelectorAll<HTMLElement>(
        "#tabs,#zoom,#source,#barScale",
      )
    ) {
      taken.push({
        x: el.offsetLeft,
        y: el.offsetTop,
        w: el.offsetWidth,
        h: el.offsetHeight,
      });
    }
    const blocked = (x: number, y: number, a: number, b: number) =>
      x < 4 || y < 4 || x + a > w - 4 || y + b > h - 4 ||
      taken.some((box) =>
        x < box.x + box.w + 2 && x + a > box.x - 2 && y < box.y + box.h + 2 &&
        y + b > box.y - 2
      );
    const small = Math.min(w, h) < 420;
    const shade: Record<string, string> = {
      life: "rgb(44 108 99)",
      study: "rgb(137 77 44)",
      intl: "rgb(79 100 153)",
      east: "rgb(63 117 74)",
      west: "rgb(63 117 74)",
    };
    this.pins = [];
    const zoom = this.scale * (this.district ? 6 : 1);
    for (const stop of this.district ? city : this.landmarks) {
      const main = routes.includes(stop.id),
        region = this.district || overview.includes(stop.id);
      if (!region && this.scale < 1.25) continue;
      const base = this.project(this.position(stop.id));
      if (base.x < 0 || base.x > w || base.y < 0 || base.y > h) continue;
      const r = main ? 14 : region ? 9 : 7;
      const hit = main || zoom >= 1.25 ? 17 : 13;
      let x = base.x, y = base.y, i = 0;
      // Offset coincident viewpoints with a leader. Protect the four guide
      // destinations even when the player stands right on top of one.
      const limit = main ? 32 : zoom >= 1.6 ? 16 : 0;
      while (blocked(x - hit, y - hit, hit * 2, hit * 2) && i < limit) {
        const a = (i % 8) * Math.PI / 4, step = 36 + Math.floor(i / 8) * 19;
        x = base.x + step * Math.cos(a);
        y = base.y + step * Math.sin(a);
        i++;
      }
      if (blocked(x - hit, y - hit, hit * 2, hit * 2)) continue;
      if (i) {
        c.beginPath();
        c.moveTo(base.x, base.y);
        c.lineTo(x, y);
        c.strokeStyle = "rgb(14 59 57 / 50%)";
        c.lineWidth = 1.3;
        c.stroke();
      }
      const pin: Pin = { x, y, stop };
      this.pins.push(pin);
      taken.push({ x: x - hit, y: y - hit, w: hit * 2, h: hit * 2 });
      c.beginPath();
      c.arc(x, y, r, 0, tau);
      c.fillStyle = main
        ? "rgb(16 79 75)"
        : "area" in stop
        ? shade[stop.area]
        : "rgb(54 92 146)";
      c.fill();
      c.strokeStyle = "white";
      c.lineWidth = main ? 2 : 1.5;
      c.stroke();
      if (main) {
        c.save();
        c.translate(x, y);
        c.lineWidth = 1.5;
        c.stroke(icons[stop.id]);
        c.restore();
      }
      if (!main && small && zoom < 1.5) continue;
      const label = stop.id === "district-60" && this.lang === "en"
        ? "Nanming Gate"
        : stop[this.lang];
      const size = main ? small ? 12 : 14 : 12;
      c.font = "600 " + size + "px system-ui,sans-serif";
      c.textBaseline = "middle";
      const a = c.measureText(label).width + 10, b = size + 9;
      for (
        const [l, t] of [
          [x + hit + 3, y - b / 2],
          [x - hit - a - 3, y - b / 2],
          [x - a / 2, y + hit + 3],
          [x - a / 2, y - hit - b - 3],
        ]
      ) {
        if (blocked(l, t, a, b)) continue;
        const badge = new Path2D();
        badge.roundRect(l, t, a, b, 6);
        c.fillStyle = main
          ? "rgb(255 255 251 / 96%)"
          : "rgb(255 255 251 / 84%)";
        c.fill(badge);
        c.fillStyle = "rgb(16 62 59)";
        c.fillText(label, l + 5, t + b / 2);
        pin.label = { x: l, y: t, w: a, h: b };
        taken.push(pin.label);
        break;
      }
    }
    if (player) arrow(c, player, this.player.yaw, 1);
  }

  private draw(keepPin = false) {
    const { ctx, w, h } = fit(this.chart);
    const selected = keepPin ? this.selected?.stop.id : undefined;
    const en = this.lang === "en";
    byId("source").textContent = !this.district
      ? (en ? "Campus sketch" : "校园示意图")
      : this.surround
      ? this.credit.textContent
      : this.loading
      ? (en ? "Loading map…" : "正在加载地图…")
      : (en
        ? "Map unavailable. Tap District to retry."
        : "底图加载失败，点街区重试");
    this.show();
    for (
      const el of byId("tabs").querySelectorAll<HTMLButtonElement>("button")
    ) {
      const active =
        el.dataset.do === (this.district ? "district" : "campus") ||
        (this.view === "locate" && el.dataset.do === "locate");
      el.classList.toggle("on", active);
      el.setAttribute("aria-pressed", String(active));
    }
    const unit = [1000, 500, 250, 100, 50, 25, 10, 5, 2].find((n) =>
      n * this.scale < Math.min(w * .24, 105)
    )!;
    const bar = document.createElement("i");
    bar.style.width = unit * this.scale + "px";
    byId("barScale").replaceChildren(
      bar,
      unit + (this.lang === "en" ? " m" : " 米"),
    );
    this.ground(ctx, w, h, this.x, this.z, this.scale, this.district);
    if (w > 300 && h > 250) {
      ctx.save();
      ctx.translate(w - 34, 38);
      ctx.fillStyle = "rgb(16 73 69)";
      ctx.font = "700 12px system-ui,sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("N", 0, -10);
      const north = new Path2D("M0 -6L7 12L0 8L-7 12Z");
      ctx.strokeStyle = "white";
      ctx.lineWidth = 2;
      ctx.stroke(north);
      ctx.fill(north);
      ctx.restore();
    }
    this.markers(ctx, w, h);
    if (selected) this.show(this.pins.find((p) => p.stop.id === selected));
  }

  mini(pose: Pose, districtMode = false) {
    if (this.outside !== districtMode) {
      this.outside = districtMode;
      void this.syncSurround();
    }
    const last = this.miniPose;
    if (
      last && last.district === districtMode && last.x === pose.x &&
      last.z === pose.z && last.yaw === pose.yaw
    ) return;
    this.miniPose = { ...pose, district: districtMode };
    this.paintMini();
  }
  private paintMini() {
    const pose = this.miniPose;
    if (!pose || !this.compass.clientWidth || !this.compass.clientHeight) {
      return;
    }
    this.credit.hidden = !pose.district || !this.surround;
    const { ctx, w, h } = fit(this.compass);
    const districtMode = pose.district;
    const s = w / (districtMode ? 650 : 205);
    this.ground(ctx, w, h, pose.x, pose.z, s, districtMode);
    const placed: Point[] = [{ x: w / 2, y: h / 2 }];
    for (const { id } of districtMode ? city : this.landmarks) {
      const stop = this.position(id);
      const p = {
        x: w / 2 + (stop.x - pose.x) * s,
        y: h / 2 + (stop.z - pose.z) * s,
      };
      if (
        distance(p, placed[0]) > w / 2 - 3 ||
        placed.some((q) => distance(p, q) < 10)
      ) continue;
      placed.push(p);
      ctx.beginPath();
      ctx.arc(p.x, p.y, routes.includes(id) ? 5 : 3, 0, tau);
      ctx.fillStyle = "rgb(16 79 75)";
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = "white";
      ctx.stroke();
    }
    arrow(ctx, placed[0], pose.yaw, w < 120 ? .65 : .88);
  }

  dispose() {
    this.events.abort();
    this.resize.disconnect();
    this.credit.remove();
    this.plan.dispose();
    this.surround?.close();
  }
}
