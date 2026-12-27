import {
  $,
  clamp,
  createScene,
  engine,
  frame,
  graphics,
  renderer,
  sound,
  status,
  txt,
  w,
  yields,
} from "./engine";
import { player } from "./model";
import { makePoints, points } from "./map";
import { CampusTour, tourPath } from "./tour";
import { GameUI } from "./ui";
import catalog from "../../../src/game/tour-v1.json";
const canvas = $("game") as HTMLCanvasElement;
let gl: WebGL2RenderingContext, ui: GameUI;
let lastTime = 0, running = false;
const gpuQueue: WebGLSync[] = [];
const campusTour = new CampusTour(catalog.landmarks, location);
function setupGuide(tour: CampusTour) {
  const { origin, lang } = tour.request;
  if (origin) {
    txt(
      "departure",
      tour.en ? "Starting at " + origin.en : "从" + origin.zh + "出发",
    );
  } else {
    txt(
      "departure",
      tour.en ? "Outside Gate 1 · Third person" : "从一号门外出发 · 第三人称",
    );
  }
  if (!tour.web) return;
  const link = $("guideFallback") as HTMLAnchorElement;
  link.href = tourPath(lang, origin);
  link.textContent = tour.en ? "Back to campus tour" : "返回校园导览";
  link.hidden = false;

  txt("mapTourLabel", tour.label);
  txt("guideLabel", tour.label + " ›");
  $("guideLabel").hidden = false;
  $("where").removeAttribute("disabled");
  // A changed address is a new arrival, not a change of the in-game position.
  window.addEventListener("hashchange", () => location.reload());
}

function failed(e: unknown) {
  running = false;
  sound?.pause(true);
  console.error(e);
  $("loading").hidden = false;
  $("step").textContent = "游戏暂时无法运行　" +
    (e instanceof Error ? e.message : e);
  $("progress").hidden = true;
  $("reload").hidden = false;
  $("reload").onclick = () => location.reload();
  document.documentElement.dataset.error = String(e);
}
function setupGL() {
  const context = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: true,
    preserveDrawingBuffer: true,
    stencil: false,
    powerPreference: "high-performance",
  });
  if (!context) throw Error("请在支持 WebGL 2 的浏览器中打开，并启用硬件加速");
  gl = context;
  if (!window.DecompressionStream || !window.WebAssembly) {
    throw Error("请更新 Safari 或 Chrome 后再试");
  }
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    failed(Error("显存不足或图形上下文中断，请关闭占用内存的页面后重试"));
  });
}
function submit() {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (fence) gpuQueue.push(fence);
  gl.flush();
}
function pending() {
  while (gpuQueue.length) {
    const status = gl.clientWaitSync(gpuQueue[0], 0, 0);
    if (status === gl.TIMEOUT_EXPIRED) break;
    gl.deleteSync(gpuQueue.shift()!);
  }
  return gpuQueue.length;
}
function fitBudget(delta: number) {
  if (renderer.fixed || ui.panel || delta > 420) return;
  if (delta < 54) {
    renderer.lag = Math.max(0, (renderer.lag || 0) - 1);
    return;
  }
  renderer.lag = (renderer.lag || 0) + 1;
  if (renderer.lag < 25) return;
  renderer.lag = 0;
  if (renderer.quality === 1 && renderer.resolution <= .85) {
    renderer.quality = 0;
    renderer.resolution = 1;
    ui.text("已切换至流畅画质，可在时间与天气中调整", 3.5);
  } else if (renderer.resolution > .78) renderer.resolution = .78;
  else return;
  renderer.resize(true);
}
async function play(time: number) {
  if (!running) return;
  if (!document.hidden && !ui.panel && pending() < 2) {
    const gap = Math.max(1, time - lastTime);
    lastTime = time;
    const dt = clamp(gap * .001, .001, .16);
    fitBudget(gap);
    renderer.resize();
    ui.simulate(dt);
    w.snapshot(
      Math.max(1, innerWidth) / Math.max(1, innerHeight),
      Math.min(.06, dt),
    );
    const d = frame();
    await graphics.sectors(d);
    if (!running) return;
    renderer.paint(d);
    submit();
    ui.render(player(d), time);
    sound.sync(d);
  }
  requestAnimationFrame(run);
}
function run(time: number) {
  play(time).catch(failed);
}
async function boot() {
  setupGuide(campusTour);
  setupGL();
  status(.04, "加载校园与街区");
  await engine(canvas, gl);
  status(.15, "准备天气与光照");
  await yields();
  const linked = graphics.compilePrograms();
  await Promise.all([graphics.texturePack(), graphics.geography()]);
  await linked();
  status(.94, "进入校园");
  await yields();
  createScene();
  makePoints();
  campusTour.start(w, points);
  w.advance(.016, 0, 0, 0, 0, 0);
  w.snapshot(Math.max(1, innerWidth) / Math.max(1, innerHeight), .016);
  await graphics.sectors(frame());
  renderer.paint(frame());
  submit();
  status(.98, "绘制第一帧");
  while (pending() && !gl.isContextLost()) {
    await new Promise((resolve) => setTimeout(resolve, 12));
  }
  if (gl.isContextLost()) return;
  const error = gl.getError();
  if (error) throw Error("图形初始化失败 (" + error + ")");
  ui = new GameUI(canvas, campusTour, () => {
    lastTime = performance.now();
  });
  // Expose a snapshot, never a mutable engine buffer or controller.
  Object.assign(window, {
    roam: () => ({
      player: player(frame()),
      quality: renderer.quality,
      keys: [...ui.hold],
      steer: [...ui.steer],
      looking: !!ui.look,
      origin: campusTour.request.origin?.id,
      warning: campusTour.warning,
      stops: campusTour.stops.map(({ id, marker }) => {
        const pin = ui.atlas.markers.find((m) => m.p.id === marker.id);
        return {
          id,
          x: marker.x,
          y: marker.y,
          pin: pin && { x: pin.x, y: pin.y },
        };
      }),
    }),
  });
  if (campusTour.warning) ui.text(campusTour.warning, 5);
  ui.render(player(frame()), performance.now());
  lastTime = performance.now();
  running = true;
  $("loading").hidden = true;
  document.documentElement.dataset.ready = "yes";
  requestAnimationFrame(run);
}
boot().catch(failed);
