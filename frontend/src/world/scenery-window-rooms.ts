import {
  type BufferGeometry,
  DoubleSide,
  Frustum,
  Matrix4,
  Mesh,
  type Object3D,
  type PerspectiveCamera,
  Scene,
  ShaderMaterial,
  type Texture,
  Vector2,
  Vector3,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { teaching } from "./collision-footprints";
import { entrances } from "./scenery-interior";
import { layouts, type RoomKind, roomModel } from "./scenery-room-model";
import type { WeatherUniforms } from "./scenery-light";
import type { Environment } from "./types";

interface Opening {
  center: Vector3;
  yaw: number;
  width: number;
  height: number;
  kind: RoomKind;
  variant: number;
  distance: number;
}
const bays = new WeakMap<BufferGeometry, Map<string, Opening>>();
const close = (x: number, y: number) => Math.abs(x - y) < .045;

// Record only the outer shape of each complete window. Overlapping reflection
// sheets, blinds and tilting transoms share the view of that opening.
export function recordOpening(geometry: BufferGeometry, zone: string, pane: {
  x: number;
  y: number;
  z: number;
  span: number;
  rise: number;
}) {
  const { x, z, span: width } = pane;
  let { y, rise: height } = pane;
  let kind: RoomKind,
    angle: number,
    depth: number,
    variant: number,
    key: string;
  if (zone === "courts") {
    const building = teaching.findIndex(([cx]) => Math.abs(x - cx) < 25);
    const center = teaching[building];
    if (!center) return;
    angle = .075;
    const across = (z - center[1]) * Math.cos(angle) -
      (x - center[0]) * Math.sin(angle);
    const row = Math.round(across / 36.2);
    depth = across - (row === 0 ? 1.2 : 36.2 * row);
    if (Math.abs(row) > 1 || Math.abs(depth) > 5.7 || Math.abs(depth) < 3.6) {
      return;
    }
    // The separate upper leaf (y=2.25) and the lower glass share the
    // stair hall. Never create an opening across the central arcade.
    if (close(width, 1.72) && close(height, 1.37) && close(y, 1.09)) {
      y = 1.52;
      height = 2.25;
      kind = "hall";
    } else if (close(width, 3.95) && close(height, 1.9) && close(y, 1.97)) {
      kind = "study";
    } else if (
      (close(width, 5.92) && close(height, 2.13)) ||
      (close(width, 5.61) && close(height, 2.31))
    ) kind = "class";
    else return;
    // One teaching bay spans all four lights. Project into the wing grid
    // so front glass, gallery glass and split triangles share a design.
    const along = (x - center[0]) * Math.cos(angle) +
      (z - center[1]) * Math.sin(angle);
    const bay = kind === "class"
      ? Math.round(along / 7.22 + 2.5)
      : Math.round((Math.abs(along) - 10.5) / 4.5) + (along < 0 ? 0 : 3);
    const floor = Math.floor(y / 3.66);
    key = [kind, building, row, floor, bay, Math.sign(depth)].join();
    // Walk all eight designs before repeating, with different starting
    // points on neighbouring floors, wings and buildings.
    variant = kind === "hall"
      ? 0
      : (bay + 3 * floor + 5 * (row + 1) + 2 * building) % 8;
  } else if (zone === "plaza") {
    angle = .035;
    depth = (z - 458) * Math.cos(angle) - (x - 291) * Math.sin(angle);
    if (!close(Math.abs(depth), 8.535) && !close(Math.abs(depth), 9.335)) {
      return;
    }
    if (close(width, 11.4)) kind = "studio";
    else if (
      (close(width, 2.68) && close(height, 2.54)) ||
      ((close(width, 2.53) || close(width, 2.1)) &&
        (close(height, 2.76) || close(height, 1.34)))
    ) kind = "office";
    else return;
    const along = (x - 291) * Math.cos(angle) + (z - 458) * Math.sin(angle);
    const floor = Math.round((y - 2.45) / 3.73);
    key = [kind, Math.round(along), floor, Math.sign(depth)].join();
    variant = kind === "studio"
      ? floor % 3
      : (Math.round(Math.abs(along) / 3.37) + floor + (along < 0 ? 2 : 0)) % 4;
  } else return;
  let group = bays.get(geometry);
  if (!group) bays.set(geometry, group = new Map());
  if (!group.has(key)) {
    group.set(key, {
      center: new Vector3(x, y, z),
      width,
      height,
      kind,
      yaw: -angle + (depth < 0 ? Math.PI : 0),
      variant,
      distance: 0,
    });
  }
}

const vertexShader = `
  attribute vec4 pigment;
  varying vec3 local;
  varying vec4 paint;
  flat varying vec3 eye;
  void main(){
    local=position;
    paint=pigment;
    eye=transpose(mat3(modelMatrix))*(cameraPosition-modelMatrix[3].xyz);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`;
const fragmentShader = `
  uniform vec4 opening;
  varying vec3 local;
  varying vec4 paint;
  flat varying vec3 eye;
  void main(){
    // Project the ray back to the real glass plane. This clips the sides,
    // floor and ceiling before the depth test against neighbouring rooms.
    vec2 p=mix(eye.xy,local.xy,eye.z/max(.001,eye.z-local.z));
    p.y-=opening.z;
    if(any(greaterThan(abs(p),opening.xy)))discard;
    float reveal=smoothstep(0.,.12,min(opening.x-abs(p.x),opening.y-abs(p.y)));
    float shade=.71+.29*reveal;
    shade*=.83+.17*smoothstep(.0,.32,local.y);
    shade*=mix(1.07,.73,smoothstep(.7,opening.w,-local.z));
    float pools=.5+.5*cos((local.z+1.)*2.818);
    shade*=.94+.12*pools;
    vec3 albedo=min(vec3(.87),paint.rgb*shade);
    // Pack the normal camera distance in alpha, reserving zero for sky.
    gl_FragColor=vec4(mix(albedo,vec3(1.),paint.a),eye.z/24.);
  }
`;

const limit = 9, range = 18;
type Slot = Mesh<BufferGeometry, ShaderMaterial>;

export class WindowRooms {
  readonly map = { value: null as Texture | null };
  readonly screen = { value: new Vector3() };
  readonly stats = { calls: 0, triangles: 0, rooms: 0, width: 0, height: 0 };
  private readonly zones = new Map<Object3D, Opening[]>();
  private readonly candidates: Opening[] = [];
  private readonly scene = new Scene();
  private readonly size = new Vector2();
  private readonly slots: Slot[] = [];
  private readonly models = new Map<string, BufferGeometry>();
  private readonly frustum = new Frustum();
  private readonly view = new Matrix4();
  private readonly previousView = new Matrix4();
  private valid = false;
  private target?: WebGLRenderTarget;

  prepare(zone: string, root: Object3D) {
    if (zone !== "courts" && zone !== "plaza") return;
    const unique = new Map<string, Opening>();
    root.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      const group = bays.get(node.geometry);
      if (group) {
        for (const [key, opening] of group) unique.set(key, opening);
      }
    });
    const openings = [...unique.values()];
    if (zone === "plaza") {
      for (const door of entrances) {
        if (door.zone !== zone) continue;
        openings.push({
          center: new Vector3(door.x, door.base + door.height * .5, door.z),
          yaw: -door.angle + (door.x < 291 ? Math.PI : 0),
          kind: "hall",
          width: door.width,
          height: door.height,
          variant: 0,
          distance: 0,
        });
      }
    }
    if (!openings.length) return;
    this.valid = false;
    this.zones.set(root, openings);
    root.addEventListener("removed", () => {
      this.zones.delete(root);
      this.suspend();
    });
  }

  private visible(camera: PerspectiveCamera) {
    const list = this.candidates;
    list.length = 0;
    this.frustum.setFromProjectionMatrix(this.view);
    for (const [root, openings] of this.zones) {
      if (!root.visible) continue;
      for (const bay of openings) {
        const { center, yaw, width, height } = bay;
        const d = center.distanceToSquared(camera.position);
        if (d >= range * range) continue;
        const c = Math.cos(yaw), s = Math.sin(yaw);
        const front = (camera.position.x - center.x) * s +
          (camera.position.z - center.z) * c;
        if (front < .17 || front * front < .044 * d) continue;
        // Test the four corners against each frustum plane, not the much
        // larger sphere surrounding the room and the floor above it.
        let outside = false;
        for (const plane of this.frustum.planes) {
          const n = plane.normal;
          const radius = .5 *
            (width * Math.abs(n.x * c - n.z * s) + height * Math.abs(n.y));
          if (plane.distanceToPoint(center) < -radius) {
            outside = true;
            break;
          }
        }
        if (outside) continue;
        bay.distance = d;
        list.push(bay);
      }
    }
    list.sort((a, b) => a.distance - b.distance);
    list.length = Math.min(limit, list.length);
    return list;
  }

  private place(bay: Opening, i: number) {
    const { kind, variant, width, height, center, yaw } = bay;
    const key = kind + variant;
    let model = this.models.get(key);
    if (!model) {
      model = roomModel(kind, variant);
      this.models.set(key, model);
    }
    let mesh = this.slots[i];
    if (!mesh) {
      mesh = new Mesh(
        model,
        new ShaderMaterial({
          uniforms: { opening: { value: new Vector4() } },
          vertexShader,
          fragmentShader,
          side: DoubleSide,
        }),
      );
      this.slots.push(mesh);
      this.scene.add(mesh);
    }
    mesh.visible = true;
    mesh.geometry = model;
    const offset = kind === "hall"
      ? height * .5 + .03
      : kind === "office"
      ? 1.85
      : 1.88;
    mesh.position.copy(center);
    mesh.position.y -= offset;
    mesh.rotation.y = yaw;
    mesh.material.uniforms.opening.value.set(
      width * .5,
      height * .5,
      offset,
      layouts[kind][2],
    );
  }

  update(
    renderer: WebGLRenderer,
    camera: PerspectiveCamera,
    env: Environment,
    state: WeatherUniforms,
  ) {
    const { stats, screen } = this;
    screen.value.z = 0;
    stats.calls = stats.triangles = 0;
    if (
      env.indoors || env.district || env.models !== 2 || env.quality !== 2 ||
      state.surfaces.ready.value < 1 || !this.zones.size
    ) {
      this.suspend();
      return;
    }
    camera.updateMatrixWorld();
    this.view.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    const { x, y } = renderer.getDrawingBufferSize(this.size);
    // Albedo and depth do not change with the clock. Reuse the pass while
    // the eye and projection stay put, including across day/night seeks.
    if (
      this.valid && this.view.equals(this.previousView) &&
      screen.value.x === 1 / x && screen.value.y === 1 / y
    ) {
      screen.value.z = stats.rooms ? 1 : 0;
      return;
    }
    this.valid = false;
    this.previousView.copy(this.view);
    screen.value.set(1 / x, 1 / y, 0);
    const list = this.visible(camera);
    stats.rooms = list.length;
    if (!list.length) {
      this.valid = true;
      return;
    }
    for (let i = 0; i < list.length; i++) this.place(list[i], i);
    for (let i = list.length; i < this.slots.length; i++) {
      this.slots[i].visible = false;
    }
    const scale = Math.min(1, Math.sqrt(1260000 / (x * y)));
    const w = Math.round(x * scale), h = Math.round(y * scale);
    if (!this.target) this.target = new WebGLRenderTarget(w, h);
    else this.target.setSize(w, h);
    const previous = renderer.getRenderTarget(),
      alpha = renderer.getClearAlpha();
    const { shadowMap, info } = renderer;
    const { autoUpdate, needsUpdate } = shadowMap;
    const { autoReset } = info;
    const { calls, triangles } = info.render;
    try {
      shadowMap.autoUpdate = shadowMap.needsUpdate = false;
      info.autoReset = false;
      renderer.setRenderTarget(this.target);
      renderer.setClearAlpha(0);
      renderer.render(this.scene, camera);
      stats.width = w;
      stats.height = h;
      stats.calls = info.render.calls - calls;
      stats.triangles = info.render.triangles - triangles;
      this.map.value = this.target.texture;
      screen.value.z = 1;
      this.valid = true;
    } finally {
      renderer.setRenderTarget(previous);
      renderer.setClearAlpha(alpha);
      shadowMap.autoUpdate = autoUpdate;
      shadowMap.needsUpdate = needsUpdate;
      info.autoReset = autoReset;
      info.render.calls = calls;
      info.render.triangles = triangles;
    }
  }

  suspend() {
    this.valid = false;
    this.screen.value.z = 0;
    if (!this.target) return;
    this.map.value = null;
    this.candidates.length = 0;
    for (const model of this.models.values()) model.dispose();
    this.models.clear();
    for (const mesh of this.slots) mesh.material.dispose();
    this.slots.length = 0;
    this.scene.clear();
    this.target?.dispose();
    this.target = undefined;
    Object.assign(this.stats, {
      calls: 0,
      triangles: 0,
      rooms: 0,
      width: 0,
      height: 0,
    });
  }

  dispose() {
    this.suspend();
    this.zones.clear();
  }
}
