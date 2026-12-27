import {
  Group,
  InstancedMesh,
  Material,
  Mesh,
  Object3D,
  Points,
  SRGBColorSpace,
  Texture,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { Launch } from "./boot";
import { ScaleModel } from "./scale-model";
import type { Scenery } from "./scenery";
import type { Landmark, Pose } from "./types";

export function release(root: Object3D) {
  root.removeFromParent();
  const unique = new Set<Material | Texture>();
  root.traverse((node) => {
    if (!(node instanceof Mesh || node instanceof Points)) return;
    if (node instanceof InstancedMesh) node.dispose();
    node.geometry.dispose();
    for (const material of [node.material].flat()) {
      if (material.userData.shared) continue;
      unique.add(material);
      if (material.map) unique.add(material.map);
    }
  });
  for (const item of unique) item.dispose();
}

// Distance and a short look-ahead are evaluated at 4 Hz, never per mesh.
export function nearbyZones(
  markers: Landmark[],
  pose: Pose,
  speed: number,
  quality: number,
  loaded: Set<string>,
) {
  if (pose.y > 95) return [];
  const ahead = Math.min(95, Math.max(0, speed) * 2.4);
  const scores = new Map<string, number>();
  const forwardX = -Math.sin(pose.yaw), forwardZ = -Math.cos(pose.yaw);
  for (const { zone, anchor: [x, , z] } of markers) {
    const dx = x - pose.x, dz = z - pose.z;
    const dot = dx * forwardX + dz * forwardZ;
    const distance = Math.hypot(dx, dz);
    const projected = Math.hypot(dx - forwardX * ahead, dz - forwardZ * ahead);
    const score = Math.min(distance, projected + 12) - Math.max(0, dot) * .1 -
      (loaded.has(zone) ? 15 : 0);
    if (score < (scores.get(zone) ?? (68 + quality * 15))) {
      scores.set(zone, score);
    }
  }
  // The courtyard is framed by the opening ahead, even while the moon
  // gate on the left and the fountain behind us are closer to the camera.
  const along = pose.x - 291 + (pose.z - 458) * .035;
  if (quality > 0 && pose.y < 14 && forwardZ < -.77 && Math.abs(along) < 11) {
    if (pose.z >= 450 && pose.z <= 483) scores.set("garden", 1);
    else if (pose.z > 483 && pose.z < 525) scores.set("courts", 2);
  }
  return [...scores.keys()].sort((a, b) => scores.get(a)! - scores.get(b)!)
    .slice(0, pose.y > 52 ? 1 : 1 + quality);
}

export class Stream {
  readonly outdoor = new Group();
  readonly loaded = new Map<string, Group>();
  private readonly loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private readonly pending = new Map<
    string,
    { controller: AbortController; task: Promise<void> }
  >();
  private readonly retries = new Map<string, number>();
  private disposed = false;
  private focus?: string;
  private recheck = 0;
  private tier = 1;
  private modelTable?: ScaleModel;
  private lawn?: Uint8Array;
  private shade?: AbortController;

  grass(x: number, z: number) {
    const i = Math.floor(x * 1024 / 704), j = Math.floor((z + 48) * 1024 / 704);
    return i >= 0 && i < 1024 && this.lawn?.[j * 1024 + i] === 1;
  }
  private async ground() {
    this.shade = new AbortController();
    const { signal } = this.shade;
    try {
      const bytes = await this.launch.source.read("shade", signal);
      const raw = new Blob([bytes]).stream().pipeThrough(
        new DecompressionStream("deflate"),
      );
      const map = await new Response(raw).arrayBuffer();
      if (this.disposed) return;
      this.scene.groundShade(new Uint8Array(map, 0, 2048 * 2048));
      this.lawn = new Uint8Array(map, 2048 * 2048);
    } catch {
      if (signal.aborted) return;
      this.shade = undefined;
      this.retries.set("shade", performance.now() + 30000);
      this.warn();
    }
  }
  set models(level: number) {
    if (this.tier === level) return;
    this.tier = level;
    this.recheck = 0;
  }
  model(id: string) {
    if (this.tier === 2 && this.launch.catalog.assets["hd-" + id]) {
      return "hd-" + id;
    }
    return id;
  }

  constructor(
    private launch: Launch,
    private scene: Scenery,
    private warn: () => void,
  ) {
    scene.scene.add(this.outdoor);
  }
  async parse(id: string, signal?: AbortSignal) {
    const { initial, source } = this.launch;
    const bytes = initial.get(id) ?? await source.read(id, signal);
    initial.delete(id);
    signal?.throwIfAborted();
    const gltf = await this.loader.parseAsync(bytes, "");
    return gltf.scene;
  }
  async texture(id: string) {
    const bytes = await this.launch.source.read(id);
    const image = await createImageBitmap(new Blob([bytes]), {
      colorSpaceConversion: "none",
    });
    const texture = new Texture(image);
    texture.colorSpace = SRGBColorSpace;
    texture.flipY = false;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    texture.addEventListener("dispose", () => image.close());
    return texture;
  }
  async start() {
    const { zone } = this.launch;
    await Promise.all([this.attach("base"), this.attach(zone)]);
    this.focus = zone;
    this.recheck = 1.5;
  }
  private preview(zone: string, visible: boolean) {
    const object = this.loaded.get("base")?.getObjectByName("zone_" + zone);
    if (object) object.visible = visible;
  }
  private async attach(zone: string, signal?: AbortSignal) {
    const root = await this.parse(zone, signal);
    if (this.disposed || signal?.aborted) {
      release(root);
      return;
    }
    // The tour displays parked bicycles. In the game they can be ridden.
    const parked = root.getObjectByName("tour_bikes");
    if (parked) release(parked);
    this.scene.prepare(zone.replace(/^hd-/, ""), root);
    this.outdoor.add(root);
    this.loaded.set(zone, root);
    if (zone.includes("details-")) {
      const low = this.loaded.get(zone.replace(/^(hd-)?details-/, ""));
      // A separately finished part replaces its lightweight counterpart
      // only once the new mesh is usable. The rest of the facade stays put.
      for (const piece of root.children) {
        if (!/^(brass|fittings)_/.test(piece.name)) continue;
        const base = low?.getObjectByName(piece.name);
        if (!base) continue;
        base.visible = false;
        root.addEventListener("removed", () => {
          base.visible = true;
        });
      }
      return;
    }
    if (zone === "base") {
      for (const key of this.loaded.keys()) this.preview(key, false);
    } else this.preview(zone, false);
  }
  private load(zone: string): Promise<void> {
    if (this.loaded.has(zone)) return Promise.resolve();
    const current = this.pending.get(zone);
    if (current) {
      return current.controller.signal.aborted
        ? current.task.catch(() => {}).then(() => this.load(zone))
        : current.task;
    }
    const controller = new AbortController();
    const task = this.attach(zone, controller.signal).finally(() =>
      this.pending.delete(zone)
    );
    this.pending.set(zone, { controller, task });
    return task;
  }
  private trim(keep: string[]) {
    for (const [zone, req] of this.pending) {
      if (!keep.includes(zone)) req.controller.abort();
    }
    for (const [zone, root] of this.loaded) {
      if (zone === "base" || keep.includes(zone)) continue;
      this.preview(zone, true);
      release(root);
      this.loaded.delete(zone);
    }
  }
  async destination(zone: string) {
    await this.load(zone);
    this.focus = zone;
    this.recheck = 1;
    this.trim([zone]);
  }
  indoors(active: boolean) {
    this.outdoor.visible = !active;
    if (active) this.trim([]);
    this.recheck = 0;
  }
  update(
    dt: number,
    pose: Pose,
    speed: number,
    quality: number,
    framing?: string,
  ) {
    if (!this.outdoor.visible || (this.recheck -= dt) > 0) return;
    this.recheck = .25;
    const plaza = this.loaded.get("plaza");
    if (quality > 0 && plaza && !this.modelTable) {
      this.modelTable = new ScaleModel(this.loaded.get("base")!, this.outdoor);
    }
    this.modelTable?.update(pose, plaza, quality);
    if (!this.shade && (this.retries.get("shade") ?? 0) < performance.now()) {
      void this.ground();
    }
    const keep = framing ? ["plaza"] : nearbyZones(
      this.launch.catalog.landmarks,
      pose,
      speed,
      quality,
      new Set(this.loaded.keys()),
    );
    if (framing && quality > 0) {
      if (framing === "spring-fruit") keep.push("spring-fruit");
      keep.push("garden");
    }
    if (quality > 0 && pose.y < 52) {
      for (const zone of [...keep]) {
        const layer = this.model("details-" + zone);
        if (!this.loaded.has(zone) || !this.launch.catalog.assets[layer]) {
          continue;
        }
        const reach = this.loaded.has(layer) ? 95 : 80;
        const close = this.launch.catalog.landmarks.some((m) =>
          m.zone === zone &&
          Math.hypot(pose.x - m.anchor[0], pose.z - m.anchor[2]) < reach
        );
        if (close) keep.push(layer);
      }
    }
    // Fill at most one missing detail per tick. Keep the previous mesh until
    // the next one is ready, and always retain the complete low-detail campus.
    const next = keep.find((key) =>
      !this.loaded.has(key) &&
      (this.retries.get(key) ?? 0) < performance.now()
    );
    if (next && !this.pending.size) {
      this.load(next).catch((error) => {
        if (error.name === "AbortError") return;
        this.retries.set(next, performance.now() + 30000);
        this.warn();
      });
    }
    if (this.focus && next && !this.loaded.has(keep[0])) keep.push(this.focus);
    else this.focus = keep[0];
    this.trim(keep);
  }
  dispose() {
    this.disposed = true;
    this.shade?.abort();
    this.lawn = undefined;
    this.trim([]);
    this.modelTable?.dispose();
    release(this.outdoor);
    this.loaded.clear();
  }
}
