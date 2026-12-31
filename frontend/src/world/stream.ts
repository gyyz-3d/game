import { addGroveSprays } from "./grove-sprays";
import { parkingYards } from "./parking-yard";
import { facadeTrim, setSchoolTime } from "./facade-trim";
import { roomShade } from "./room-shade";
import { yieldStartup } from "./startup";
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
import {
  campusBuildings,
  dorms,
  science,
  teaching,
} from "./collision-footprints";
import { ScaleModel } from "./scale-model";
import type { Scenery } from "./scenery";
import type { Landmark, Pose } from "./types";

// GPU-only surface maps cannot be uploaded again after WebGL restoration.
// One loss ends this launch, including the interval before Game.start().
export function watchContext(canvas: HTMLCanvasElement, fail: Launch["fail"]) {
  const lost = new AbortController();
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    const error = Error("WebGL context lost");
    lost.abort(error);
    fail(error);
  }, { once: true });
  return lost.signal;
}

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

interface DeviceHints {
  deviceMemory?: number;
  connection?: { saveData?: boolean; effectiveType?: string };
}

// At the ends of the galleries the map pin can be over 40 m away even
// when the player is standing against the facade. Use the actual rotated
// bounds of the teaching yards and Yiqun wings from the collision plan.
function facadeDistance(
  pose: Pose,
  x: number,
  z: number,
  yaw: number,
  width: number,
  depth: number,
) {
  const dx = pose.x - x, dz = pose.z - z;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return Math.hypot(
    Math.max(0, Math.abs(dx * c + dz * s) - width / 2),
    Math.max(0, Math.abs(dz * c - dx * s) - depth / 2),
  );
}

// The pin is often at the entrance. A person walking along the rear wall
// can be closer to a garden pin than to the building's own entrance.
type Frontage = [
  zone: string,
  x: number,
  z: number,
  yaw: number,
  width: number,
  depth: number,
];
const frontages: Frontage[] = [
  ["plaza", 291, 458, .035, 66, 18.6],
  ...teaching.map<Frontage>(([x, z]) => ["courts", x, z, .075, 62.53, 86.2]),
  ["centenary", 235, 266, Math.PI / 2 - .04, 51, 41],
  ["sport", 117, 477, .036, 73, 80],
  ...campusBuildings.map<Frontage>((
    [zone, [x, z, w, d, , yaw]],
  ) => [zone, x, z, yaw, w, d]),
  ...science.map<Frontage>(([x, z, w, d, , yaw]) => ["hill", x, z, yaw, w, d]),
  ...dorms.map<Frontage>(([x, z, w, yaw]) => ["residences", x, z, yaw, w, 18]),
];

// Distance and a short look-ahead are evaluated at 4 Hz, never per mesh.
export function nearbyZones(
  markers: Landmark[],
  pose: Pose,
  speed: number,
  quality: number,
  loaded: Set<string>,
  { connection, deviceMemory }: DeviceHints = {},
  viewYaw = pose.yaw,
) {
  if (
    pose.y > 100 || (pose.y > 95 && ![...loaded].some((id) => id !== "base"))
  ) return [];
  // Limit speculative zones, never the requested model tier. File builds
  // have no network cost. Missing browser hints retain the normal policy.
  const limited = connection?.saveData ||
    ["slow-2g", "2g", "3g"].includes(connection?.effectiveType ?? "");
  const slots = limited || pose.y > 52 ? 1 : (deviceMemory ?? 8) <= 4 ? 2 : 3;
  const ahead = limited ? 0 : Math.min(95, Math.max(0, speed) * 2.4);
  const scores = new Map<string, number>();
  // In a vehicle the camera can orbit independently of the heading.
  const forwardX = -Math.sin(viewYaw), forwardZ = -Math.cos(viewYaw);
  const aheadX = -Math.sin(pose.yaw) * ahead;
  const aheadZ = -Math.cos(pose.yaw) * ahead;
  for (const { zone, anchor: [x, , z] } of markers) {
    const dx = x - pose.x, dz = z - pose.z;
    const dot = dx * forwardX + dz * forwardZ;
    const distance = Math.hypot(dx, dz);
    const projected = Math.hypot(dx - aheadX, dz - aheadZ);
    // Beyond the turn buffer keep only the preview behind the camera.
    // Never cull the road ahead when the driver looks over a shoulder.
    const behind = loaded.has(zone) ? 62 : 48;
    if (dot < -behind && projected > behind) continue;
    const score = Math.min(distance, projected + 12) - Math.max(0, dot) * .1 -
      (loaded.has(zone) ? 15 : 0);
    if (score < (scores.get(zone) ?? (68 + quality * 15))) {
      scores.set(zone, score);
    }
  }
  // Don't let a loaded but distant garden displace an adjacent wing.
  // The short residency bias here avoids oscillation between two walls.
  function facade(zone: string, distance: number) {
    if (distance > 32 || !markers.some((marker) => marker.zone === zone)) {
      return;
    }
    const score = distance * 1.5 - 15 - (loaded.has(zone) ? 3 : 0);
    scores.set(zone, Math.min(scores.get(zone) ?? Infinity, score));
  }
  for (const [zone, x, z, yaw, w, d] of frontages) {
    const buffer = zone === "courts" || zone === "plaza" ? 32 : 18;
    const reach = Math.max(w, d) * .71 + buffer;
    if (Math.abs(pose.x - x) > reach || Math.abs(pose.z - z) > reach) continue;
    const gap = facadeDistance(pose, x, z, yaw, w, d);
    if (gap <= buffer) facade(zone, gap);
  }
  // The courtyard is framed by the opening ahead, even while the moon
  // gate on the left and the fountain behind us are closer to the camera.
  const along = pose.x - 291 + (pose.z - 458) * .035;
  if (quality > 0 && pose.y < 14 && forwardZ < -.77 && Math.abs(along) < 11) {
    if (pose.z >= 450 && pose.z <= 483) scores.set("garden", 1);
    else if (pose.z > 483 && pose.z < 525) scores.set("courts", 2);
  }
  return [...scores.keys()].sort((a, b) => scores.get(a)! - scores.get(b)!)
    .slice(0, Math.min(slots, 1 + quality));
}

const otherTier = (key: string) =>
  key.startsWith("hd-") ? key.slice(3) : "hd-" + key;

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
  private candidates: string[] = [];
  private recheck = 0;
  private tier = 1;
  private effectsTier = 2;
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
  private retireSurfaces() {
    this.scene.surfaces?.dispose();
    this.scene.windowRooms?.suspend();
  }
  set models(level: number) {
    if (this.tier === level) return;
    this.tier = level;
    this.recheck = 0;
    if (level !== 2) this.retireSurfaces();
  }
  // Settings previews run with the streaming loop paused. Release maps
  // immediately instead of waiting for the next outdoor update.
  set effects(level: number) {
    if (this.effectsTier === level) return;
    this.effectsTier = level;
    if (level !== 2) this.retireSurfaces();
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
  shadeInterior(root: Group, key: string) {
    return roomShade(
      root,
      key,
      this.launch.source,
      this.warn,
      this.scene.roomPhase,
      this.scene.roomSchedule,
      this.scene.roomSeason,
    );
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
    this.recheck = 1.5;
  }
  schoolTime(hour: number) {
    const courts = this.loaded.get("hd-details-courts") ??
      this.loaded.get("details-courts");
    if (courts) setSchoolTime(courts, hour);
  }
  private preview(zone: string, visible: boolean) {
    const object = this.loaded.get("base")?.getObjectByName("zone_" + zone);
    if (object) object.visible = visible;
  }
  private async attach(zone: string, signal?: AbortSignal) {
    const root = await this.parse(zone, signal);
    // Separate GLB decoding from foliage preparation even while driving.
    // A turn or teleport can cancel the second pass before it starts.
    if (!this.disposed && !signal?.aborted) await yieldStartup();
    if (this.disposed || signal?.aborted) {
      release(root);
      return;
    }
    // The tour displays parked bicycles. In the game they can be ridden.
    const parked = root.getObjectByName("tour_bikes");
    if (parked) release(parked);
    if (zone === "courts") parkingYards(root);
    if (zone.startsWith("hd-details-")) facadeTrim(zone.slice(11), root);
    if (zone === "details-courts") facadeTrim("courts", root, false);
    addGroveSprays(root);
    this.scene.prepare(zone.replace(/^hd-/, ""), root);
    // Restore hidden fittings before the replacement hides them again.
    if (zone.includes("details-")) {
      const old = this.loaded.get(otherTier(zone));
      if (old) {
        release(old);
        this.loaded.delete(otherTier(zone));
      }
    }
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
    if (this.disposed || this.loaded.has(zone)) return Promise.resolve();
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
      if ((!this.disposed && zone === "base") || keep.includes(zone)) continue;
      this.preview(zone, true);
      release(root);
      this.loaded.delete(zone);
    }
  }
  private layers(zone: string) {
    return ["details-" + zone, "hd-details-" + zone];
  }
  private prioritize(zone: string) {
    for (const [key, req] of this.pending) {
      if (key !== zone && !this.layers(zone).includes(key)) {
        req.controller.abort();
      }
    }
  }
  async destination(zone: string) {
    this.prioritize(zone);
    await this.load(zone);
    this.candidates = [];
    this.recheck = .25;
    // A second stop within one zone shares the same facade and fittings.
    this.trim([zone, ...this.layers(zone)]);
  }
  // Keep only the entry frontage while crossing, then release it once
  // clear of the threshold. Approach from inside primes the shell without
  // reactivating outdoor materials, rendering or streaming neighbours.
  private frontage = false;
  threshold(zone: string, near: boolean) {
    if (this.disposed || this.outdoor.visible) return;
    if (!near) {
      if (this.frontage) this.trim([]);
      this.frontage = false;
      return;
    }
    this.frontage = true;
    if (
      this.loaded.has(zone) || this.pending.size ||
      (this.retries.get(zone) ?? 0) > performance.now()
    ) return;
    this.load(zone).catch((error) => {
      if (error.name !== "AbortError" && !this.disposed) {
        this.retries.set(zone, performance.now() + 30000);
        this.warn();
      }
    });
  }
  indoors(active: boolean, keep?: string) {
    this.frontage = active && !!keep;
    this.outdoor.visible = !active;
    if (active) {
      this.retireSurfaces();
      this.candidates = [];
      this.trim(keep ? [keep, ...this.layers(keep)] : []);
    }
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
    if (this.launch.catalog.assets["hd-material-worker"]) {
      this.scene.surfaces.update(
        this.launch.source,
        pose,
        this.tier === 2 && this.effectsTier === 2 && quality === 2,
        this.warn,
        this.scene.renderer,
      );
    }
    const plaza = this.loaded.get("plaza");
    if (quality > 0 && plaza && !this.modelTable) {
      this.modelTable = new ScaleModel(this.loaded.get("base")!, this.outdoor);
    }
    this.modelTable?.update(pose, plaza, quality);
    if (!this.shade && (this.retries.get("shade") ?? 0) < performance.now()) {
      void this.ground();
    }
    const device = navigator as Navigator & DeviceHints;
    const zones = framing ? ["plaza"] : nearbyZones(
      this.launch.catalog.landmarks,
      pose,
      speed,
      quality,
      new Set(this.loaded.keys()),
      this.launch.source.offline
        ? { deviceMemory: device.deviceMemory }
        : device,
      this.scene.camera?.rotation.y,
    );
    if (framing && quality > 0) {
      if (framing === "spring-fruit") zones.push("spring-fruit");
      zones.push("garden");
    }

    // Confirm neighbours for two ticks before spending bandwidth on a turn.
    // Explicit sight lines and the primary zone never wait for confirmation.
    const keep: string[] = [];
    for (const zone of zones) {
      if (
        !framing && zone !== zones[0] && !this.candidates.includes(zone) &&
        !this.loaded.has(zone)
      ) continue;
      keep.push(zone);
      if (!quality || !this.loaded.has(zone)) continue;
      const layer = this.model("details-" + zone);
      if (!this.launch.catalog.assets[layer]) continue;
      const previous = otherTier(layer);
      const resident = this.loaded.has(layer) || this.loaded.has(previous);
      if (pose.y >= (resident ? 56 : 52)) continue;
      const reach = resident ? 95 : 80;
      if (
        this.launch.catalog.landmarks.some((m) =>
          m.zone === zone &&
          Math.hypot(pose.x - m.anchor[0], pose.z - m.anchor[2]) < reach
        ) ||
        // A far wing may have no pin. Only consider already selected zones
        // and give their detail the same 15 m exit buffer as the pin test.
        frontages.some(([id, x, z, yaw, w, d]) =>
          id === zone &&
          facadeDistance(pose, x, z, yaw, w, d) <= (resident ? 47 : 32)
        )
      ) {
        keep.push(layer);
        // Keep showing the old detail through fetch, decode and retry.
        if (this.loaded.has(previous)) keep.push(previous);
      }
    }
    const now = performance.now();
    const missing = (key: string) =>
      !this.loaded.has(key) && (this.retries.get(key) ?? 0) < now;
    const next = keep.find(missing);
    // Keep one outgoing shell and its installed fittings in a vacant slot
    // through neighbour confirmation and decode. Don't reload either.
    if (zones.some(missing)) {
      const outgoing = [...this.loaded.keys()].find((key) =>
        key !== "base" && !key.includes("details-") && !zones.includes(key)
      );
      if (outgoing) {
        keep.push(outgoing);
        if (quality && pose.y < 56) {
          for (const layer of this.layers(outgoing)) {
            if (this.loaded.has(layer)) keep.push(layer);
          }
        }
      }
    }
    this.candidates = zones;
    this.trim(keep);
    // A newly entered zone takes precedence over an in-flight neighbour.
    if (next && next === zones[0]) this.prioritize(next);
    if (next && !this.pending.size) {
      this.load(next).catch((error) => {
        if (error.name === "AbortError") return;
        this.retries.set(next, performance.now() + 30000);
        this.warn();
      });
    }
  }
  dispose() {
    this.disposed = true;
    this.shade?.abort();
    this.retireSurfaces();
    this.lawn = undefined;
    this.modelTable?.dispose();
    // Detach the base itself so its view, foliage and mirror listeners run.
    this.trim([]);
    this.outdoor.removeFromParent();
  }
}
