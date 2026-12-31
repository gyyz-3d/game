import RAPIER from "@dimforge/rapier3d-compat";
import {
  Box3,
  BufferAttribute,
  type Camera,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from "three";
import { DistrictWater } from "./district-water";
import { CampusPhysics } from "./physics";
import { release, type Stream } from "./stream";
import type { Pose } from "./types";
import { districtStops } from "./district-stops";

const tileKey = (x: number, z: number) =>
  "city_" + Math.round(x / 512) + "_" + Math.round(z / 512);
export function tilesNear({ x, z }: Pose, radius: number) {
  const tiles = [];
  for (
    let i = Math.max(-3, Math.round((x - radius) / 512));
    i <= Math.min(5, Math.round((x + radius) / 512));
    i++
  ) {
    for (
      let j = Math.max(-8, Math.round((z - radius) / 512));
      j <= Math.min(2, Math.round((z + radius) / 512));
      j++
    ) {
      tiles.push({
        key: tileKey(i * 512, j * 512),
        distance: Math.hypot(x - i * 512, z - j * 512),
      });
    }
  }
  return tiles.sort((a, b) => a.distance - b.distance).map((t) => t.key);
}

// Retain roads, terrain and substantial wall sections. Omit panes, trim and
// tree canopies. Geometry uses the local coordinates of the original city map.
function surfaces(mesh: Mesh) {
  const vertices = mesh.geometry.attributes.position.array as Float32Array;
  const indices = mesh.geometry.index!.array as Uint32Array;
  if (/^(ground|arteries)/.test(mesh.name)) return { vertices, indices };
  const faces = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const u = vertices[b] - vertices[a],
      v = vertices[b + 1] - vertices[a + 1],
      w = vertices[b + 2] - vertices[a + 2];
    const x = vertices[c] - vertices[a],
      y = vertices[c + 1] - vertices[a + 1],
      z = vertices[c + 2] - vertices[a + 2];
    if (
      (v * z - w * y) ** 2 + (w * x - u * z) ** 2 + (u * y - v * x) ** 2 > .07
    ) faces.push(a / 3, b / 3, c / 3);
  }
  return { vertices, indices: new Uint32Array(faces) };
}

interface Block {
  mesh: Mesh;
  bounds: Box3;
  far?: Mesh;
  detail?: string;
  full?: Mesh;
  sign?: string;
  collider?: RAPIER.Collider;
  solid: boolean;
  range: number;
}
interface Tile {
  scene: Group;
  blocks: Block[];
  groves: Grove[];
  labels: string[];
}

function distance(box: Box3, { x, z }: Pose) {
  return Math.hypot(
    Math.max(0, box.min.x - x, x - box.max.x),
    Math.max(0, box.min.z - z, z - box.max.z),
  );
}

// One GLB instance list per tree variety serves both levels. Compact
// just the transforms when moving; no per-tree Object3Ds or draw calls.
class Grove {
  private readonly matrices: Float32Array;
  private last?: Pose;
  constructor(private low: InstancedMesh, private high: InstancedMesh) {
    this.matrices = new Float32Array(low.instanceMatrix.array);
  }
  update(p: Pose) {
    if (
      this.last &&
      Math.hypot(this.last.x - p.x, this.last.y - p.y, this.last.z - p.z) < 4
    ) return;
    this.last = { ...p };
    const a = this.matrices;
    this.low.count = this.high.count = 0;
    for (let j = 0; j < a.length; j += 16) {
      const r2 = (a[j + 12] - p.x) ** 2 + (a[j + 13] - p.y) ** 2 +
        (a[j + 14] - p.z) ** 2;
      if (r2 > 345 ** 2) continue;
      const mesh = r2 < 39 ** 2 ? this.high : this.low;
      const out = mesh.instanceMatrix.array, k = mesh.count++ * 16;
      for (let n = 0; n < 16; n++) out[k + n] = a[j + n];
    }
    for (const mesh of [this.low, this.high]) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }
}

// Ground and map use the original two-metre atlas. Deriving these
// coordinates also keeps every simplified mesh aligned at tile edges.
function terrainUV(mesh: Mesh) {
  const p = mesh.geometry.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = (p.getX(i) + 1430.5) / 3968;
    uv[i * 2 + 1] = (932.5 - p.getZ(i)) / 5120;
  }
  mesh.geometry.setAttribute("uv", new BufferAttribute(uv, 2));
}

const fence = 285.35;

// Match the authored gate centre (-57,275.6) to plaza-local (0,94.35).
// The overview contains part of the road too. Trim only those meshes
// crossing the fence and keep the original campus buffers intact.
function campusBackground(base: Group) {
  const copy = new Group();
  const angle = .035, c = Math.cos(angle), s = Math.sin(angle);
  copy.rotation.y = angle;
  copy.position.set(-57 - 291 * c - 458 * s, 5.39, 181.25 + 291 * s - 458 * c);
  for (const source of base.children) {
    if (!(source instanceof Mesh) || source instanceof InstancedMesh) continue;
    const mesh = source.clone(false);
    mesh.visible = true;
    mesh.castShadow = false;
    copy.add(mesh);
    mesh.updateWorldMatrix(true, false);
    if (new Box3().setFromObject(mesh).max.z <= fence) continue;
    const geometry = mesh.geometry = source.geometry.clone();
    const pos = geometry.attributes.position;
    const back = mesh.matrixWorld.clone().invert();
    const v = new Vector3();
    const outside = new Uint8Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (v.z <= fence) continue;
      outside[i] = 1;
      v.z = fence;
      v.applyMatrix4(back);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    const orig = geometry.index!.array;
    const keep = [];
    for (let i = 0; i < orig.length; i += 3) {
      const a = orig[i], b = orig[i + 1], d = orig[i + 2];
      if (!outside[a] || !outside[b] || !outside[d]) keep.push(a, b, d);
    }
    geometry.setIndex(keep);
    copy.addEventListener("removed", () => geometry.dispose());
  }
  return copy;
}
export class District {
  readonly root = new Group();
  private world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  private readonly water = new DistrictWater(this.world, this.root);
  readonly body: CampusPhysics;
  private tiles = new Map<string, Tile>();
  private signs = new Map<
    string,
    { material: MeshStandardMaterial; uses: number }
  >();
  private loading = false;
  private delay = 0;
  private closed = false;
  private readonly controller = new AbortController();
  private readonly retries = new Map<string, number>();
  private showCampus = false;
  private readonly paint = new MeshStandardMaterial({
    vertexColors: true,
    side: DoubleSide,
    flatShading: true,
  });
  private readonly terrain = new MeshStandardMaterial({
    side: DoubleSide,
    flatShading: true,
    vertexColors: true,
    color: 0x6d8b57,
  });
  private background?: Group;
  private constructor(
    private stream: Stream,
    start: Pose,
    private warn: () => void,
  ) {
    const { x, y, z, yaw } = start;
    this.paint.userData.shared = this.terrain.userData.shared = true;
    this.stream.texture("land").then((map) => {
      if (this.closed) {
        map.dispose();
        return;
      }
      this.terrain.map = map;
      this.terrain.color.set(0xffffff);
      this.terrain.needsUpdate = true;
    }).catch(() => {
      if (!this.closed) this.warn();
    });
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(276, 2, .1).setTranslation(-12, 7, fence),
    );
    this.body = new CampusPhysics(
      this.world,
      { x, y, z, yaw },
      true,
      this.water,
    );
  }
  underwater(camera: Camera, elapsed: number, hour: number) {
    this.water.update(camera, this.body.swimLevel, elapsed, hour);
  }
  backdrop() {
    this.showCampus = true;
    this.updateBackground();
  }
  private updateBackground() {
    const { x, z } = this.body.pose;
    const distance = Math.hypot(
      Math.max(0, Math.abs(x) - 355),
      Math.max(0, z - fence, -395 - z),
    );
    if (this.background) {
      this.background.visible = distance < 545;
      return;
    }
    if (this.showCampus && distance < 545) {
      this.background = campusBackground(this.stream.loaded.get("base")!);
      this.root.add(this.background);
    }
  }
  get keys() {
    return [...this.tiles.keys()];
  }
  get nearest() {
    const { x, z } = this.body.pose;
    const d = (p: Pose) => Math.hypot(x - p.x, z - p.z);
    return districtStops.reduce((a, b) => d(a) < d(b) ? a : b);
  }
  // Adjacent blocks often use the same large sign atlas. Resolve it in
  // the background so texturing never delays creation of the street floor.
  private label(id: string) {
    const entry = this.signs.get(id);
    if (entry) {
      entry.uses++;
      return entry.material;
    }
    const material = new MeshStandardMaterial({
      side: DoubleSide,
      flatShading: true,
      alphaTest: .35,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    material.userData.shared = true;
    material.visible = false;
    this.signs.set(id, { material, uses: 1 });
    this.stream.texture(id).then((map) => {
      if (this.signs.get(id)?.material !== material) {
        map.dispose();
        return;
      }
      material.map = map;
      material.visible = true;
      material.needsUpdate = true;
    }).catch(() => {
      if (!this.closed) this.warn();
    });
    return material;
  }
  private remove(key: string) {
    const tile = this.tiles.get(key)!;
    for (const b of tile.blocks) {
      if (b.collider) {
        this.water.remove(b.collider);
        this.world.removeCollider(b.collider, false);
      }
    }
    for (const id of tile.labels) {
      const label = this.signs.get(id)!;
      if (--label.uses === 0) {
        label.material.map?.dispose();
        label.material.dispose();
        this.signs.delete(id);
      }
    }
    release(tile.scene);
    this.tiles.delete(key);
  }
  private async load(key: string) {
    const scene = await this.stream.parse(key, this.controller.signal);
    if (this.closed) {
      release(scene);
      return;
    }
    const tile: Tile = { scene, blocks: [], labels: [], groves: [] };
    for (const mesh of scene.children) {
      if (!(mesh instanceof Mesh)) continue;
      mesh.visible = false;
      const name = mesh.name;
      if (mesh instanceof InstancedMesh) {
        mesh.material = this.paint;
        if (name.startsWith("forest-")) {
          const high = scene.getObjectByName(
            name.replace("forest-", "grove-"),
          ) as InstancedMesh;
          tile.groves.push(new Grove(mesh, high));
        }
        continue;
      }
      const glass = name.endsWith("-glass");
      const terrain = /^(far-)?ground/.test(name) && !name.endsWith("-water");
      if (terrain) {
        terrainUV(mesh);
        mesh.material = this.terrain;
      }
      if (!glass && !mesh.geometry.attributes.uv) mesh.material = this.paint;
      if (name.startsWith("far-")) continue;
      mesh.geometry.computeBoundingBox();
      const sign = !terrain && mesh.geometry.attributes.uv
        ? name.split("_")[1]
        : undefined;
      tile.blocks.push({
        mesh,
        bounds: mesh.geometry.boundingBox!,
        far: scene.getObjectByName("far-" + name) as Mesh | undefined,
        detail: name.startsWith("detail-")
          ? key + "-" + name.slice(7)
          : undefined,
        sign,
        range: name.endsWith("-lod2") ? 27 : name.endsWith("-lod1") ? 72 : 485,
        solid: !sign && !glass && name !== "campus-skirt",
      });
    }
    this.tiles.set(key, tile);
    this.root.add(scene);
  }
  private async loadDetail(block: Block) {
    const scene = await this.stream.parse(
      block.detail!,
      this.controller.signal,
    );
    const tile = block.mesh.parent;
    if (this.closed || !tile?.parent) {
      release(scene);
      return;
    }
    const full = scene.children[0] as Mesh;
    full.material = this.paint;
    full.visible = false;
    tile.add(full);
    block.full = full;
  }
  // Swap display geometry independently from collision. Always use the
  // original triangles for road levels, kerbs, steps and storefront walls.
  private refresh() {
    this.updateBackground();
    const p = this.body.pose;
    const pending = [];
    for (const tile of this.tiles.values()) {
      for (const grove of tile.groves) grove.update(p);
      for (const b of tile.blocks) {
        const d = distance(b.bounds, p);
        if (b.sign && d < 165) {
          b.mesh.material = this.label(b.sign);
          tile.labels.push(b.sign);
          b.sign = undefined;
        }
        if (b.detail && !b.full && d < Math.min(60, b.range + 8)) {
          pending.push({ block: b, d });
        }
        if (b.full && d > Math.min(110, b.range + 22)) {
          release(b.full);
          b.full = undefined;
        }
        const far = !!b.far && (d > Math.min(92, b.range * .66) || p.y > 140);
        const visible = d < b.range && !b.sign;
        if (b.far) b.far.visible = visible && far;
        const fine = !!b.full && d < Math.min(40, b.range * .8);
        b.mesh.visible = visible && !far && !fine;
        if (b.full) b.full.visible = visible && fine;
        if (
          b.collider && d > 103 &&
          (!this.body.swimReturn ||
            distance(b.bounds, this.body.swimReturn) > 8)
        ) {
          this.water.remove(b.collider);
          this.world.removeCollider(b.collider, false);
          b.collider = undefined;
        }
        if (!b.solid || b.collider || d > 68 || (b.detail && !b.full)) continue;
        const { vertices, indices } = surfaces(b.full ?? b.mesh);
        if (!indices.length) {
          b.solid = false;
          continue;
        }
        b.collider = this.world.createCollider(RAPIER.ColliderDesc.trimesh(
          vertices,
          indices,
          RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED,
        ));
        if (b.mesh.name.endsWith("-water")) this.water.add(b.collider, b.mesh);
      }
    }
    // The dry-land controller stops stepping during a swim. Refresh the
    // Rapier query index so rays see newly streamed lake tiles.
    if (this.body.swimming) this.world.step();
    return pending.sort((a, b) => a.d - b.d || b.block.range - a.block.range);
  }
  static async visit(start: Pose, stream: Stream, warn: () => void) {
    const city = new District(stream, start, warn);
    try {
      const keys = tilesNear(start, 108);
      await Promise.all(keys.map((id) => city.load(id)));
      // Only an immediate structural floor or wall may block entry.
      // Ornament, glass and sign atlases arrive while the user walks.
      const nearby = city.refresh().filter(({ block, d }) =>
        block.range === 485 && d < 20
      );
      if (nearby.length) {
        await Promise.all(nearby.map(({ block }) => city.loadDetail(block)));
        city.refresh();
      }
      city.body.teleport(city.body.pose);
      const y = city.body.standing(start.x, start.z);
      if (y !== undefined) city.body.teleport({ ...city.body.pose, y });
      return city;
    } catch (error) {
      city.dispose();
      throw error;
    }
  }
  update(dt: number, speed: number) {
    if ((this.delay -= dt) > 0) return;
    this.delay = .25;
    const p = this.body.pose;
    const keep = tilesNear(p, 360);
    // Retain the return point and the few colliders beneath it during long swims.
    if (this.body.swimReturn) keep.push(...tilesNear(this.body.swimReturn, 8));
    for (const key of this.tiles.keys()) {
      if (!keep.includes(key)) this.remove(key);
    }
    const allowed = (id: string) =>
      (this.retries.get(id) ?? 0) <= performance.now();
    const next = this.refresh().find(({ block }) => allowed(block.detail!));
    if (this.loading) return;
    const missing = tilesNear(p, Math.min(330, 210 + speed * 3)).find((id) =>
      !this.tiles.has(id) && allowed(id)
    );
    const detail = next && (!missing || next.d < 38) ? next.block : undefined;
    const id = detail?.detail ?? missing;
    if (!id) return;
    this.loading = true;
    const task = detail ? this.loadDetail(detail) : this.load(id);
    task.then(() => {
      if (!this.closed) this.refresh();
    }).catch(() => {
      if (this.closed) return;
      this.retries.set(id, performance.now() + 10000);
      this.warn();
    }).finally(() => this.loading = false);
  }
  // The district ends at a safety barrier. Both approaches beside the
  // gate stone must hand off to campus before the capsule hits it.
  get atGate() {
    const { x, y, z } = this.body.pose;
    return Math.abs(x + 57) <= 16 && z >= fence && z < fence + 12 &&
      Math.abs(y - 5.58) < 1.5;
  }
  get crossingGate() {
    return this.atGate && this.body.pose.z <= fence + 1.1;
  }
  canEnter(x: number, z: number) {
    if (
      x <= -1420 || x >= 2510 || z <= -4170 || z >= 915 ||
      !this.tiles.has(tileKey(x, z))
    ) return false;
    // The district archive leaves out all campus land. Switch worlds at
    // the portal instead of stepping into that cut-out from a side street.
    if (z < fence && z > -400 && Math.abs(x) < 375 && this.body.pose.y < 35) {
      return !!this.world.castRay(
        new RAPIER.Ray({ x, y: this.body.pose.y + 1, z }, {
          x: 0,
          y: -1,
          z: 0,
        }),
        45,
        true,
        RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC,
      );
    }
    return true;
  }
  dispose() {
    this.closed = true;
    this.controller.abort();
    this.background?.removeFromParent();
    for (const key of this.tiles.keys()) this.remove(key);
    this.water.dispose();
    this.terrain.map?.dispose();
    this.terrain.dispose();
    this.paint.dispose();
    this.body.dispose();
    release(this.root);
  }
}
