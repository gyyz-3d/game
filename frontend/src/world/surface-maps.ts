import {
  Data3DTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  RedFormat,
  RepeatWrapping,
  Vector2,
  Vector4,
  type WebGLRenderer,
} from "three";
import type { Source } from "./source";
import type { Pose } from "./types";
import {
  courtGrid,
  lampAtlas,
  materials,
  probeSize,
  views,
} from "./reflection-views";

function slot() {
  return { value: null as DataTexture | null };
}
function texture(
  bytes: Uint8Array<ArrayBuffer> | null,
  w: number,
  h: number,
  tile: boolean,
) {
  const t = new DataTexture(bytes, w, h);
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  if (tile) {
    t.wrapS = t.wrapT = RepeatWrapping;
    if (w >= 2048) t.anisotropy = 4;
  }
  t.generateMipmaps = true;
  // These immutable maps are uploaded exactly once. The renderer treats
  // context loss as a fresh launch. Keep the dimensions, release the
  // staging buffer as soon as WebGL has consumed it.
  t.onUpdate = () => {
    t.image.data = null;
    t.onUpdate = null;
  };
  t.needsUpdate = true;
  return t;
}

async function inflateSurface(
  source: Source,
  id: string,
  signal: AbortSignal,
) {
  const bytes = await source.read("hd-" + id, signal);
  signal.throwIfAborted();
  const stream = new Blob([bytes]).stream().pipeThrough(
    new DecompressionStream("deflate"),
    { signal },
  );
  const raw = await new Response(stream).arrayBuffer();
  signal.throwIfAborted();
  return raw;
}

export async function readSurface(
  source: Source,
  id: string,
  signal: AbortSignal,
  size: number,
) {
  const raw = await inflateSurface(source, id, signal);
  if (raw.byteLength !== size) throw Error("Invalid surface size: " + id);
  return new Uint8Array(raw);
}

export function nearestView({ x, z }: Pick<Pose, "x" | "z">, current: number) {
  // Keep the current view through a four-metre turning band.
  let best = 54, choice = -1;
  for (let i = 0; i < views.length; i++) {
    const [cx, , cz] = views[i];
    const distance = Math.hypot(x - cx, z - cz) - (current === i ? 4 : 0);
    if (distance < best) {
      best = distance;
      choice = i;
    }
  }
  return choice;
}

// Load the reflection first, then the matching shade volume. Publish them
// together, so a delayed response can never shadow the wrong courtyard.
async function readView(source: Source, index: number, signal: AbortSignal) {
  const bytes = await readSurface(
    source,
    "probe-" + index,
    signal,
    16 * probeSize * probeSize,
  );
  const { side, height } = courtGrid;
  const occupancy = await readSurface(
    source,
    "court-" + index,
    signal,
    side * side * height,
  );
  signal.throwIfAborted();
  const court = new Data3DTexture(occupancy, side, side, height);
  court.format = RedFormat;
  court.minFilter = court.magFilter = LinearFilter;
  court.onUpdate = () => {
    court.image.data = null;
    court.onUpdate = null;
  };
  court.needsUpdate = true;
  const probe = texture(bytes, 4 * probeSize, probeSize, false);
  return {
    probe,
    court,
    dispose() {
      probe.dispose();
      court.dispose();
    },
  };
}

async function readStrips(
  source: Source,
  name: string,
  size: number,
  strips: number,
  signal: AbortSignal,
) {
  const bytes = new Uint8Array(size);
  for (let i = 0; i < strips; i++) {
    const part = await readSurface(
      source,
      name + "-" + i,
      signal,
      size / strips,
    );
    signal.throwIfAborted();
    bytes.set(part, i * size / strips);
  }
  return bytes;
}

function nextStrip(
  worker: Worker,
  signal: AbortSignal,
  first: number,
  lane: number,
  count: number,
) {
  return new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    signal.throwIfAborted();
    const cancel = () => reject(signal.reason);
    signal.addEventListener("abort", cancel, { once: true });
    worker.onmessage = ({ data }) => {
      signal.removeEventListener("abort", cancel);
      resolve(data);
    };
    worker.onerror = worker.onmessageerror = () => {
      signal.removeEventListener("abort", cancel);
      reject(Error("Material generation failed"));
    };
    worker.postMessage({ first, lane, count });
  });
}

// Material tiles are shared by all campus zones. Reflection maps are local:
// fade the previous sample back to sky before replacing it, keeping at most
// one GPU panorama and one pending upload. Cancel on room and tier changes.
export class SurfaceMaps {
  readonly maps = {
    brick: slot(),
    stone: slot(),
    wood: slot(),
    ground: slot(),
    relief: slot(),
    lamps: slot(),
  };
  readonly probe = slot();
  readonly court = { value: null as Data3DTexture | null };
  readonly origin = { value: new Vector4(0, 0, 0, 0) };
  readonly ready = { value: 0 };
  private tiles?: AbortController;
  private request?: AbortController;
  private pending?: Awaited<ReturnType<typeof readView>>;
  private target = -1;
  private current = -1;
  private retry = 0;
  private failed = new Map<number, number>();
  private on = false;
  get stats() {
    return {
      tiles: this.ready.value,
      view: this.current,
      requested: this.target,
      failed: this.failed.size,
    };
  }
  update(
    source: Source,
    pose: Pose,
    active: boolean,
    warn: () => void,
    renderer: WebGLRenderer,
  ) {
    if (!active) {
      if (this.on) this.dispose();
      return;
    }
    this.on = true;
    // Smaller GPUs retain the procedural surfaces, the 2K reflections
    // and their courtyard volumes. The lamp atlas is the largest tile.
    const maxSide = renderer?.capabilities.maxTextureSize ?? lampAtlas.width;
    if (
      maxSide >= lampAtlas.width && !this.tiles &&
      performance.now() >= this.retry
    ) {
      const ctl = this.tiles = new AbortController();
      this.loadTiles(source, ctl.signal, renderer).catch(() => {
        if (ctl.signal.aborted) return;
        this.tiles = undefined;
        this.retry = performance.now() + 30000;
        warn();
      });
    }
    const next = pose.y > 56 ? -1 : nearestView(pose, this.target);
    const retry = this.failed.get(next);
    if (next === this.target && (!retry || performance.now() < retry)) return;
    if (retry && performance.now() >= retry) this.failed.delete(next);
    this.request?.abort();
    this.pending?.dispose();
    this.pending = undefined;
    this.target = next;
    if (next < 0 || next === this.current || this.failed.has(next)) return;
    const ctl = this.request = new AbortController();
    readView(source, next, ctl.signal).then(
      (view) => {
        if (ctl.signal.aborted) view.dispose();
        else this.pending = view;
      },
    ).catch(() => {
      if (ctl.signal.aborted) return;
      this.failed.set(next, performance.now() + 30000);
      warn();
    });
  }
  private async loadTiles(
    source: Source,
    signal: AbortSignal,
    renderer: WebGLRenderer,
  ) {
    if (this.ready.value < materials.length) {
      const script = await inflateSurface(source, "material-worker", signal);
      signal.throwIfAborted();
      const url = URL.createObjectURL(
        new Blob([script], { type: "text/javascript" }),
      );
      const workers: Worker[] = [];
      const cores = navigator.hardwareConcurrency;
      const count = cores >= 8 ? 4 : cores >= 4 ? 2 : 1;
      const pool = new AbortController();
      try {
        // The self-contained classic script also works on Chromium file:
        // pages, where module workers can fail before the first message.
        for (let i = 0; i < count; i++) workers.push(new Worker(url));
        await this.generateTiles(
          workers,
          AbortSignal.any([signal, pool.signal]),
          renderer,
        );
      } finally {
        // Settle all peers if any one worker or upload fails.
        pool.abort();
        for (const worker of workers) worker.terminate();
        URL.revokeObjectURL(url);
      }
    }
    const { width, height, strips } = lampAtlas;
    const depths = await readStrips(
      source,
      "lamps",
      width * height,
      strips,
      signal,
    );
    signal.throwIfAborted();
    const lamps = new DataTexture(depths, width, height, RedFormat);
    lamps.minFilter = lamps.magFilter = NearestFilter;
    lamps.onUpdate = () => {
      lamps.image.data = null;
      lamps.onUpdate = null;
    };
    lamps.needsUpdate = true;
    this.maps.lamps.value = lamps;
    this.ready.value++;
  }
  private async generateTiles(
    workers: Worker[],
    signal: AbortSignal,
    renderer: WebGLRenderer,
  ) {
    // Allocate immutable storage without a full JS staging buffer. Copy
    // each verified strip directly and filter only when the final row is in.
    for (const { name, side, strips } of materials) {
      if (this.maps[name].value) continue;
      const tile = texture(null, side, side, true);
      tile.source.dataReady = false;
      tile.mipmapsAutoUpdate = false;
      const rows = side / strips;
      try {
        // Keep at most one 2 MiB strip per worker in flight. The GL
        // uploads remain in row order irrespective of completion order.
        const group = name === "ground" ? workers.slice(0, 1) : workers;
        for (let row = 0; row < strips; row += group.length) {
          const batch = await Promise.all(
            group.map((worker, lane) =>
              nextStrip(worker, signal, this.ready.value, lane, workers.length)
            ),
          );
          signal.throwIfAborted();
          for (const [offset, part] of batch.entries()) {
            if (
              !(part instanceof Uint8Array) || part.length !== 4 * rows * side
            ) {
              throw Error("Invalid material strip: " + name);
            }
            const strip = new DataTexture(part, side, rows);
            const i = row + offset;
            tile.mipmapsAutoUpdate = i === strips - 1;
            renderer.copyTextureToTexture(
              strip,
              tile,
              null,
              new Vector2(0, i * rows),
            );
          }
        }
        this.maps[name].value = tile;
        this.ready.value++;
      } catch (error) {
        tile.dispose();
        throw error;
      }
    }
  }
  advance(dt: number) {
    if (!this.on) return;
    const center = this.origin.value;
    if (this.current !== this.target) {
      center.w = Math.max(0, center.w - 5 * dt);
      if (center.w > 0) return;
      this.probe.value?.dispose();
      this.probe.value = null;
      this.court.value?.dispose();
      this.court.value = null;
      this.current = -1;
      if (this.pending) {
        this.current = this.target;
        this.probe.value = this.pending.probe;
        this.court.value = this.pending.court;
        this.pending = undefined;
        const [x, y, z] = views[this.current];
        center.set(x, y, z, 0);
      }
    }
    if (this.current >= 0) center.w = Math.min(1, center.w + 4 * dt);
  }
  dispose() {
    this.on = false;
    this.tiles?.abort();
    this.request?.abort();
    this.tiles = this.request = undefined;
    this.current = this.target = -1;
    this.pending?.dispose();
    this.pending = undefined;
    this.ready.value = this.origin.value.w = 0;
    for (const map of [...Object.values(this.maps), this.probe, this.court]) {
      map.value?.dispose();
      map.value = null;
    }
  }
}
