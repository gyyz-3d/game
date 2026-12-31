import { tourPath, tourRequest } from "../runtime/tour";
import { createSource, type Source } from "./source";
import type { Catalog } from "./types";

export interface Launch {
  source: Source;
  catalog: Catalog;
  zone: string;
  request: ReturnType<typeof tourRequest>;
  initial: Map<string, ArrayBuffer>;
  fail(error: unknown): void;
  progress(percent: number, label: string): void;
}
declare global {
  interface Window {
    campus: Launch;
  }
}

const get = (id: string) => document.getElementById(id)!;
const catalog: Catalog = JSON.parse(get("catalog").textContent!);
const request = tourRequest(location, catalog.stops);
const { origin, lang } = request;
const en = lang === "en";
const source = createSource(catalog);
const sharedId = new URLSearchParams(location.search).get("place");
const place = !origin && !request.invalid
  ? catalog.landmarks.find((p) => p.id === sharedId)
  : undefined;
const zone = place?.zone ?? catalog.initial[origin?.id ?? "default"];
document.documentElement.lang = en ? "en" : "zh-Hans";
const heading = document.querySelector("#loading h1")!;
if (en) {
  document.title = heading.textContent = "Explore Guiyang No. 1";
  document.querySelector("#loading small")!.textContent =
    "GUIYANG   /   GUANSHANHU";
}
get("departure").textContent = origin
  ? origin[lang] + (en ? " · First person" : " · 第一人称")
  : place
  ? place[lang]
  : sharedId && !request.invalid
  ? (en ? "Shared view" : "分享视角")
  : en
  ? "Outside Gate 1 · Third person"
  : "从一号门外出发 · 第三人称";
function progress(percent: number, label: string) {
  get("step").textContent = label;
  get("progress").textContent = percent + "%";
  get("bar").style.width = percent + "%";
}
function fail(error: unknown) {
  console.error(error);
  document.documentElement.dataset.error = "load";
  delete document.documentElement.dataset.ready;
  get("loading").hidden = false;
  get("progress").textContent = "";
  get("step").textContent = en
    ? "Could not open the scene. Check your connection and WebGL 2, then retry."
    : "未能打开场景，请检查网络和 WebGL 2 支持后重试。";
  const reload = get("reload");
  reload.hidden = false;
  reload.textContent = en ? "Retry" : "重试";
  reload.onclick = () => location.reload();
  if (!source.offline) {
    const guide = get("guideFallback") as HTMLAnchorElement;
    guide.hidden = false;
    guide.href = tourPath(lang, origin);
    guide.textContent = en ? "Back to the tour" : "返回导览";
  }
  reload.focus();
}
async function start() {
  const initial = new Map<string, ArrayBuffer>();
  const label = en ? "Preparing campus" : "正在准备校园";
  progress(4, label);
  const keys = ["runtime", "base", zone];
  const bytes = keys.reduce((n, key) => n + catalog.assets[key].bytes, 0);
  let done = 0;
  let runtime: Blob | undefined;
  await Promise.all(keys.map(async (id) => {
    const data = await source.read(id);
    if (id === "runtime") {
      runtime = new Blob([data], { type: "text/javascript" });
    } else initial.set(id, data);
    done += catalog.assets[id].bytes;
    progress(4 + Math.floor(done * 60 / bytes), label);
  }));
  window.campus = { source, catalog, request, initial, zone, fail, progress };
  const url = URL.createObjectURL(runtime!);
  const script = document.createElement("script");
  script.src = url;
  script.onerror = () => {
    URL.revokeObjectURL(url);
    fail(Error("Unable to run game script"));
  };
  script.onload = () => URL.revokeObjectURL(url);
  document.body.append(script);
}
start().catch(fail);
