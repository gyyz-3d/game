import {
  Box3,
  DataTexture,
  Frustum,
  LinearFilter,
  MathUtils,
  Matrix4,
  type Object3D,
  PerspectiveCamera,
  Plane,
  RedFormat,
  type Scene,
  type Texture,
  Vector3,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import type { Environment } from "./types";

// Plaza paving rises from 0.12 m through the salmon courses to a 0.184 m
// inset. Its highest decorative joint is at 0.211 m. Reflect about the
// walking plane, clipping the ornament too so it cannot cover the image.
const floor = .16;
const plaza = new Box3(new Vector3(265, .11, 468), new Vector3(315, .22, 528));
const cos = Math.cos(.035), sin = Math.sin(.035);
const edge = [256, 448, 768];
const scale = [.28, .4, .56];
const moving = [6, 12, 24];
const still = [3, 6, 12];

// Extra foliage, precipitation and sub-centimetre ornaments are restricted
// to the player's camera. All ordinary 3D actors remain on layer zero.
export const fineLayer = 1;
const skyline = 2;
const proxy = 3;
const facade = 4;
const neighbours = [
  "zone_plaza",
  "zone_courts",
  "zone_spring-fruit",
  "zone_garden",
  "zone_bi-garden",
  "zone_hill",
];

// Sample the same seeded 128² tile as the wet stone. Cache the fixed
// basin pattern at 12–13 cm per texel so thousands of overlapping paving
// triangles need only one lookup, including at a grazing angle.
function poolDepth(tile: DataTexture) {
  const data = tile.image.data!;
  const texel = (x: number, y: number) =>
    data[((x & 127) + ((y & 127) << 7)) * 2] / 255;
  const sample = (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y);
    const fx = x - i, fy = y - j;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return (1 - v) * ((1 - u) * texel(i, j) + u * texel(i + 1, j)) +
      v * ((1 - u) * texel(i, j + 1) + u * texel(i + 1, j + 1));
  };
  const width = 384, height = 448;
  const depth = new Uint8Array(width * height);
  for (let j = 0; j < height; j++) {
    const z = (j + .5) * 60 / height + 10;
    for (let i = 0; i < width; i++) {
      const x = (i + .5) * 48 / width - 24;
      const u = x - 18, v = z + 15;
      const s = u * .8 - v * .6, t = u * .6 + v * .8;
      const dx = sample(s * 1.1, t * 1.1) - .5,
        dz = sample(t * 1.5, s * 1.5) - .5;
      const basin =
        sample((s + .92 * dx) * .403, (t + .92 * dz) * .544) * .518 +
        sample(u * 1.36, v * 1.36) * .286 + sample(s * 3.86, t * 3.86) * .145 +
        sample(u * 10.46, v * 10.46) * .051 +
        .19 * (sample(t * 2.74, s * 2.74) - .5);
      // Raised courses around the 45-degree slate inset shed water.
      const inset = Math.SQRT1_2 * (Math.abs(x) + Math.abs(z - 46.8));
      const border = MathUtils.smoothstep(inset, 5.13, 5.37) *
        (1 - MathUtils.smoothstep(inset, 6.66, 6.98));
      depth[j * width + i] = Math.round(
        255 * MathUtils.clamp(basin - .056 * border, 0, 1),
      );
    }
  }
  const texture = new DataTexture(depth, width, height, RedFormat);
  texture.minFilter = texture.magFilter = LinearFilter;
  return texture;
}

export class PlazaPuddles {
  readonly map = { value: null as Texture | null };
  readonly depth = { value: null as DataTexture | null };
  private basins?: DataTexture;
  readonly projection = { value: new Matrix4() };
  readonly strength = { value: 0 };
  readonly stats = {
    active: false,
    updates: 0,
    width: 0,
    height: 0,
    calls: 0,
    triangles: 0,
  };
  private target?: WebGLRenderTarget;
  private readonly mirror = new PerspectiveCamera();
  private readonly frustum = new Frustum();
  private readonly view = new Matrix4();
  private readonly plane = new Plane();
  private readonly clip = new Vector4();
  private readonly corner = new Vector4();
  private lastHour = -1;
  private lastTime = 0;
  private lastSky?: Environment["sky"];

  private plaza?: Object3D;
  private readonly previews: { model: Object3D; visible: boolean }[] = [];

  // Stream hides base groups once a detailed zone arrives. The mirror keeps
  // the original compact geometry, with no cloned meshes or extra ownership.
  prepare(zone: string, root: Object3D) {
    root.traverse((item) => item.layers.set(fineLayer));
    if (zone === "plaza") {
      const model = root.getObjectByName("detail_plaza");
      if (!model) return;
      model.traverse((item) => item.layers.enable(facade));
      this.plaza = model;
      root.addEventListener("removed", () => {
        if (this.plaza === model) this.plaza = undefined;
      });
    } else if (zone === "base") {
      for (const name of neighbours) {
        const model = root.getObjectByName(name);
        if (!model) continue;
        const layer = name === "zone_plaza" ? proxy : skyline;
        model.traverse((item) => item.layers.enable(layer));
        this.previews.push({ model, visible: true });
      }
      root.addEventListener("removed", () => {
        this.previews.length = 0;
      });
    }
  }

  update(
    renderer: WebGLRenderer,
    scene: Scene,
    eye: PerspectiveCamera,
    env: Environment,
    tile: DataTexture,
  ) {
    const { stats, mirror } = this;
    stats.calls = stats.triangles = 0;
    const p = eye.position;
    const dx = p.x - 291, dz = p.z - 458;
    const x = Math.abs(dx * cos + dz * sin), z = dz * cos - dx * sin;
    const outside = Math.max(x - 23, 11 - z, z - 69);
    if (
      env.indoors || env.district || env.weather !== "clear" ||
      (env.sky !== "rain" && env.sky !== "after") ||
      outside >= 9 || p.y >= 17 || p.y <= .23
    ) {
      if (this.target) this.releaseTarget();
      return;
    }
    this.view.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
    // A broad box that surrounds the camera in XZ can survive all six
    // frustum tests while the entire field of view points above the paving.
    const m = eye.matrixWorld.elements, lens = eye.projectionMatrix.elements;
    const lowestRay = -m[9] + (m[1] * lens[8] - Math.abs(m[1])) / lens[0] +
      (m[5] * lens[9] - Math.abs(m[5])) / lens[5];
    if (
      lowestRay >= (.22 - p.y) / 48 ||
      !this.frustum.setFromProjectionMatrix(this.view).intersectsBox(plaza)
    ) {
      // Retain the allocation while looking up, but never draw a hidden pass.
      stats.active = false;
      this.strength.value = 0;
      return;
    }
    const strength = (1 - MathUtils.smoothstep(outside, 0, 9)) *
      (1 - MathUtils.smoothstep(p.y, 7, 17));
    const { width, height } = renderer.domElement;
    const quality = env.quality;
    const ratio = Math.min(
      scale[quality],
      edge[quality] / Math.max(width, height),
    );
    const w = Math.max(1, Math.round(width * ratio));
    const h = Math.max(1, Math.round(height * ratio * .76));
    const mx = mirror.position.x - p.x,
      my = mirror.position.y + p.y - 2 * floor,
      mz = mirror.position.z - p.z;
    const distance = mx * mx + my * my + mz * mz;
    const a = eye.quaternion, b = mirror.quaternion;
    const turn = Math.abs(-a.x * b.x + a.y * b.y - a.z * b.z + a.w * b.w);
    const hz = distance > .0001 || turn < .99999
      ? moving[quality]
      : still[quality];
    this.strength.value = strength;
    const elapsed = env.elapsed - this.lastTime;
    if (
      stats.active && stats.width === w && stats.height === h &&
      env.sky === this.lastSky && Math.abs(env.hour - this.lastHour) < .08 &&
      elapsed >= 0 && elapsed < 1 / hz && distance < 1 && turn > .998
    ) return;

    if (!this.target) {
      this.target = new WebGLRenderTarget(w, h);
      this.depth.value = this.basins ??= poolDepth(tile);
      this.depth.value.needsUpdate = true;
    } else this.target.setSize(w, h);
    stats.width = w;
    stats.height = h;
    this.lastTime = env.elapsed;
    this.lastSky = env.sky;
    this.lastHour = env.hour;
    mirror.layers.set(0);
    mirror.layers.enable(skyline);
    mirror.layers.enable(quality === 2 && this.plaza ? facade : proxy);
    this.project(eye);
    // Keep the draw texture out of *every* bound sampler during the pass.
    this.strength.value = 0;
    this.map.value = null;
    this.render(renderer, scene, this.target);
    this.map.value = this.target.texture;
    this.strength.value = strength;
    stats.active = true;
    stats.updates++;
  }

  private project(eye: PerspectiveCamera) {
    const { mirror, plane, clip, corner } = this;
    mirror.position.copy(eye.position);
    mirror.position.y = 2 * floor - eye.position.y;
    // Conjugating rotation by a Y reflection keeps the camera right-handed.
    const q = eye.quaternion;
    mirror.quaternion.set(-q.x, q.y, -q.z, q.w);
    mirror.updateMatrixWorld();
    const projection = mirror.projectionMatrix.copy(eye.projectionMatrix);
    const p = projection.elements;
    p[0] *= .89;
    p[5] *= .89;
    p[9] *= -1;
    // Crop rays below the reflected horizon without resizing on every turn.
    const world = mirror.matrixWorld.elements;
    if (world[5] > .25 && Math.abs(world[1]) < .001) {
      const minY = MathUtils.clamp(
        p[5] * world[9] / world[5] - p[9] - .06,
        -1,
        .43,
      );
      const zoom = 2 / (1 - minY);
      p[5] *= zoom;
      p[9] = (p[9] + 1) * zoom - 1;
    }
    this.projection.value.multiplyMatrices(
      projection,
      mirror.matrixWorldInverse,
    );
    // Oblique near plane, as in Three.js Reflector. Clip in camera space
    // across all materials, including vehicles and animated characters.
    plane.setComponents(0, 1, 0, -.219).applyMatrix4(mirror.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    corner.set(
      (Math.sign(clip.x) + p[8]) / p[0],
      (Math.sign(clip.y) + p[9]) / p[5],
      -1,
      (1 + p[10]) / p[14],
    );
    clip.multiplyScalar(2 / clip.dot(corner));
    p[2] = clip.x;
    p[6] = clip.y;
    p[10] = clip.z + 1;
    p[14] = clip.w;
    mirror.projectionMatrixInverse.copy(projection).invert();
  }

  captureSquare(
    renderer: WebGLRenderer,
    scene: Scene,
    camera: PerspectiveCamera,
    target: WebGLRenderTarget,
  ) {
    camera.layers.enable(skyline);
    camera.layers.enable(proxy);
    this.render(renderer, scene, target, camera);
  }

  private render(
    renderer: WebGLRenderer,
    scene: Scene,
    target: WebGLRenderTarget,
    camera = this.mirror,
  ) {
    const previous = renderer.getRenderTarget();
    const cube = renderer.getActiveCubeFace(),
      mip = renderer.getActiveMipmapLevel();
    const { shadowMap, xr, info } = renderer;
    const { autoUpdate, needsUpdate } = shadowMap;
    const xrEnabled = xr.enabled,
      autoClear = renderer.autoClear,
      autoReset = info.autoReset;
    const { calls, triangles, lines, points } = info.render;
    const { previews } = this;
    for (let i = 0; i < previews.length; i++) {
      const entry = previews[i];
      entry.visible = entry.model.visible;
      entry.model.visible = true;
    }
    try {
      xr.enabled = false;
      shadowMap.autoUpdate = shadowMap.needsUpdate = false;
      renderer.autoClear = true;
      info.autoReset = false;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      if (camera === this.mirror) {
        this.stats.calls = info.render.calls - calls;
        this.stats.triangles = info.render.triangles - triangles;
      }
    } finally {
      for (let i = 0; i < previews.length; i++) {
        previews[i].model.visible = previews[i].visible;
      }
      renderer.setRenderTarget(previous, cube, mip);
      renderer.autoClear = autoClear;
      xr.enabled = xrEnabled;
      shadowMap.autoUpdate = autoUpdate;
      shadowMap.needsUpdate = needsUpdate;
      info.autoReset = autoReset;
      info.render.calls = calls;
      info.render.triangles = triangles;
      info.render.lines = lines;
      info.render.points = points;
    }
  }

  private releaseTarget() {
    this.stats.calls = this.stats.triangles = 0;
    this.map.value = null;
    this.strength.value = 0;
    this.depth.value?.dispose();
    this.depth.value = null;
    this.target?.dispose();
    this.target = undefined;
    this.stats.active = false;
    this.stats.width = this.stats.height = 0;
  }

  dispose() {
    this.releaseTarget();
    this.basins = undefined;
    this.previews.length = 0;
    this.plaza = undefined;
  }
}

// World coordinates and a fixed rain field keep pooling attached to the
// paving when the viewer walks. A lower water line uncovers the same stones.
export const puddleShader = `
  uniform sampler2D uMirror,uPoolDepth;
  uniform mat4 uMirrorProjection;
  uniform float uMirrorStrength;
  vec3 puddleFilm(vec3 color, vec3 p) {
    vec2 local=mat2(cos(.035),-sin(.035),sin(.035),cos(.035))*(p.xz-vec2(291.,458.));
    float edge=min(23.-abs(local.x),min(local.y-11.,69.-local.y));
    vec3 eye=cameraPosition-p;
    float d=length(eye);
    float fade=smoothstep(.0,2.,edge)*(1.-smoothstep(23.,48.,d));
    if(fade<=.001) return color;
    float basin=texture2D(uPoolDepth,(local-vec2(-24.,10.))/vec2(48.,60.)).r;
    float depth=basin+.058*uWet.y;
    float water=smoothstep(.582,.642,depth);
    vec4 clip=uMirrorProjection*vec4(p.x,${floor},p.z,1.);
    if(clip.w<=0.) return color;
    vec2 uv=.5+.5*clip.xy/clip.w;
    vec2 rim=min(uv,1.-uv);
    fade*=smoothstep(.0,.052,min(rim.x,rim.y));
    vec2 field=mat2(.8,.6,-.6,.8)*local;
    vec2 wave=vec2(texture2D(uNoise,field*.119).r,texture2D(uNoise,field.yx*.157).r)-.5;
    float ring=0.;
    if(uWet.y>0. && uSeason.w>0. && d<20.) {
      ring=impact(local);
      wave+=.44*vec2(sin(11.9*field.y+2.9*uPhase.x+3.*basin),cos(18.*field.x+1.8*uPhase.x+basin));
      uv+=ring*.009*vec2(sin(field.x*23.),cos(field.y*21.));
    }
    uv+=wave*mix(.0075,.0019,water)*mix(.32,1.,uWet.y)*(1.-smoothstep(9.,33.,d));
    vec3 sampleColor=texture2D(uMirror,uv).rgb;
    float fresnel=pow(1.-clamp(eye.y/d,0.,1.),3.3);
    float damp=smoothstep(.385,.556,depth);
    float reflectance=mix(.017+.052*damp,.435,water)*(.61+1.55*fresnel);
    float edgeDamp=damp-water;
    vec3 film=mix(color*(1.-.158*water-.101*edgeDamp-.163*water*(1.-water)),sampleColor,reflectance);
    film+=vec3(.154,.179,.2)*water*ring*uPhase.z;
    return mix(color,film,uMirrorStrength*fade*mix(.86,1.,uWet.y));
  }
`;
