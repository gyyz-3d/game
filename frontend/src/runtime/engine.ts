import type { Engine, Frame } from "./model";
export const $ = (id: string) => document.getElementById(id)!;
export const txt = (id: string, s: string) => {
  const node = $(id);
  if (node.textContent !== s) node.textContent = s;
};
export const clamp = (n: number, a: number, b: number) =>
  Math.max(a, Math.min(n, b));
export let w: Engine;
export let meta: { size: number; rooms: [string, string][] };
export interface AudioControl {
  mute: boolean;
  unlock(): void;
  pause(value: boolean): void;
  sync(d: Frame): void;
  play(name: string, volume: number): void;
}
export interface Renderer {
  quality: number;
  fixed?: boolean;
  resolution: number;
  lag?: number;
  resize(force?: boolean): void;
  paint(d: Frame): void;
}
interface Graphics {
  maps: Record<"map" | "surround", ImageBitmap | HTMLImageElement>;
  compilePrograms(): () => Promise<void>;
  texturePack(): Promise<void>;
  geography(): Promise<void>;
  sectors(d: Frame): Promise<void>;
  landscape(): Renderer;
  audio(): AudioControl;
}
// Single boundary to the existing WebGL, texture and audio implementations.
declare function createGraphics(
  canvas: HTMLCanvasElement,
  gl: WebGL2RenderingContext,
  api: {
    w: Engine;
    meta: typeof meta;
    mem: typeof mem;
    readFloats: typeof readFloats;
    bytes: typeof bytes;
    inflate: typeof inflate;
    status: typeof status;
    clamp: typeof clamp;
  },
): Graphics;
export let graphics: Graphics, renderer: Renderer, sound: AudioControl;
export function createScene() {
  renderer = graphics.landscape();
  sound = graphics.audio();
}
const utf = new TextDecoder(), mem = () => w.memory.buffer;
export const status = (fraction: number, label: string) => {
  $("bar").style.width = (100 * fraction).toFixed(1) + "%";
  txt("step", label);
  txt("progress", Math.round(fraction * 100) + "%");
};
export function bytes(id: string, keep = false) {
  const el = $("bin-" + id);
  if (!el) throw Error("缺少数据 " + id);
  const text = el.textContent;
  if (!keep) el.remove();
  if ("fromBase64" in Uint8Array) {
    return (Uint8Array.fromBase64 as (s: string) => Uint8Array<ArrayBuffer>)(
      text,
    );
  }
  const ar = new Uint8Array(
    (text.length >> 2) * 3 - Number(text.endsWith("==")) -
      Number(text.endsWith("=")),
  );
  for (let p = 0, j = 0; p < text.length; p += 262144) {
    const b = atob(text.slice(p, p + 262144));
    for (let i = 0; i < b.length; i++) ar[j++] = b.charCodeAt(i);
  }
  return ar;
}
async function inflate(arr: Uint8Array<ArrayBuffer>, target?: Uint8Array) {
  const reader = new Blob([arr]).stream().pipeThrough(
    new DecompressionStream("deflate"),
  );
  if (!target) return new Uint8Array(await new Response(reader).arrayBuffer());
  const chunks = reader.getReader();
  let i = 0;
  for (;;) {
    const { value, done } = await chunks.read();
    if (done) break;
    target.set(value, i);
    i += value.length;
  }
  if (i !== target.length) {
    throw Error("资源解压不完整 " + i + "/" + target.length);
  }
  return target;
}
export function cstring(i: number) {
  if (!i) return "";
  const b = new Uint8Array(mem(), i, Math.min(2048, mem().byteLength - i)),
    n = b.indexOf(0);
  return utf.decode(b.subarray(0, n === -1 ? b.length : n));
}
export function description(index: number) {
  return cstring(w.titleAt(index));
}
export function readFloats(p: number, n: number) {
  return new Float32Array(mem(), w.framePtr(p), n);
}
export function frame(): Frame {
  return readFloats(0, 160);
}
export async function engine(
  canvas: HTMLCanvasElement,
  gl: WebGL2RenderingContext,
) {
  const imports = {
    wasi_snapshot_preview1: {
      fd_write: () => 0,
      fd_seek: () => 0,
      fd_close: () => 0,
    },
    browser: { sound: (s: number, v: number) => sound?.play(cstring(s), v) },
  };
  const start = WebAssembly.instantiate(bytes("engine"), imports);
  meta = JSON.parse(utf.decode(await inflate(bytes("meta"))));
  w = (await start).instance.exports as Engine;
  w._initialize();
  const p = w.reserve(meta.size);
  await inflate(bytes("nav"), new Uint8Array(mem(), p, meta.size));
  w.start(Math.floor(Math.random() * 0x100000000));
  graphics = createGraphics(canvas, gl, {
    w,
    meta,
    mem,
    readFloats,
    bytes,
    inflate,
    status,
    clamp,
  });
}
export const yields = () => new Promise((resolve) => setTimeout(resolve, 0));
