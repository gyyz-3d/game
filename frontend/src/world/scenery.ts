import {
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  MathUtils,
  type Mesh,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import {
  daylight,
  illuminate,
  makeSky,
  paintCampus,
  WeatherUniforms,
} from "./scenery-light";
import { fineLayer, type PlazaPuddles } from "./scenery-puddles";
import { CampusHalos } from "./scenery-halos";
import { CampusView } from "./campus-view";
import { Gilt } from "./scenery-metal";
import { horizon } from "./scenery-horizon";
import { winterGarden } from "./scenery-garden";
import { prepareFlags } from "./scenery-flags";
import { prepareCampus } from "./scenery-foliage";
import { Atmosphere } from "./scenery-air";
import type { Environment } from "./types";

/** One renderer for all regions. The streamer retains ownership of loaded roots. */
export class Scenery {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(65, 1, .055, 1500);
  readonly renderer: WebGLRenderer;
  private readonly view = new CampusView();
  private readonly sun = new DirectionalLight();
  private readonly fill = new HemisphereLight();
  private readonly fog = new FogExp2(0xdeedf1);
  private readonly state = new WeatherUniforms();
  readonly windowRooms = this.state.windowRooms;
  readonly lampCasters = this.state.lampCasters;
  readonly roomPhase = this.state.phase;
  readonly roomSeason = this.state.season;
  readonly roomSchedule = this.state.lighting;
  private readonly halos = new CampusHalos(this.state);
  readonly surfaces = this.state.surfaces;
  readonly reflectionStats: Readonly<PlazaPuddles["stats"]> =
    this.state.puddles.stats;
  private readonly sky = makeSky(this.state);
  private readonly gilt = new Gilt(this.state, this.view);
  private readonly hills = horizon(this.state);
  private readonly air = new Atmosphere(this.state);
  private readonly groves = new Set<
    NonNullable<ReturnType<typeof prepareCampus>>
  >();
  private readonly forward = new Vector3();
  private viewLimit = 0;
  private readonly gardenSnow = new Set<Mesh>();
  private quality = -1;
  private lastSun = -1;
  private readonly lastShadow = new Vector3(Infinity, Infinity, Infinity);

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.shadowMap.type = PCFShadowMap;
    this.sun.castShadow = true;
    this.sun.shadow.autoUpdate = false;
    this.sun.shadow.radius = 1.4;
    this.camera.layers.enable(fineLayer);
    this.air.root.traverse((item) => item.layers.set(fineLayer));
    this.hills.layers.set(fineLayer);
    this.scene.fog = this.fog;
    this.scene.add(
      this.fill,
      this.sun,
      this.sun.target,
      this.sky,
      this.hills,
      this.air.root,
    );
    this.resize();
  }

  resize() {
    const canvas = this.renderer.domElement;
    const width = canvas.clientWidth || innerWidth;
    const height = canvas.clientHeight || innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    // Include the diagonal of the viewport and a twelve-degree turning margin.
    const spread = Math.hypot(1, this.camera.aspect) *
      Math.tan(MathUtils.degToRad(this.camera.fov / 2));
    this.viewLimit = Math.cos(Math.atan(spread) + MathUtils.degToRad(12));
    // The first update sets the actual quality before the first draw.
    if (this.quality < 0) return;
    // Bound raster work on high-density phones and large monitors.
    const pixels = [650_000, 1_480_000, 3_400_000][this.quality];
    const ratio = Math.min(
      devicePixelRatio,
      Math.sqrt(pixels / (width * height)),
      2,
    );
    this.renderer.setDrawingBufferSize(width, height, ratio);
    this.state.density.value = height * ratio;
  }

  prepare(zone: string, root: Object3D) {
    // Register the authored meshes before animated instances are appended.
    root.updateMatrixWorld(true);
    this.view.register(root);
    const flags = prepareFlags(zone, root, this.state.phase);
    const paint = paintCampus(this.state);
    const grove = prepareCampus(root, paint, zone, this.state, this.gilt);
    flags?.();
    this.halos.prepare(zone, root);
    this.windowRooms.prepare(zone, root);
    if (grove) {
      this.groves.add(grove);
      root.addEventListener("removed", () => this.groves.delete(grove));
    }
    this.sun.shadow.needsUpdate = true;
    root.addEventListener("removed", this.dirtyShadow);
    if (zone === "spring-fruit") this.air.addSprays(root);
    if (zone === "plaza" || zone === "bi-garden" || zone === "zhuguang") {
      this.air.addLeaves(root, zone);
    }
    if (zone === "bi-garden" || zone === "garden") {
      const snow = winterGarden(zone, paint);
      root.add(snow);
      this.gardenSnow.add(snow);
      root.addEventListener("removed", () => this.gardenSnow.delete(snow));
    }
    this.state.puddles.prepare(zone, root);
  }

  private readonly dirtyShadow = () => {
    this.sun.shadow.needsUpdate = true;
  };

  private refreshShadows(hour: number) {
    const { sun, camera, state } = this;
    const shadow = sun.shadow;
    // Both the terrain and the buildings are static between zone changes.
    // Re-use the depth map between snapped centres and quantised sun angles.
    if (
      this.quality && !shadow.needsUpdate &&
      Math.abs(this.lastSun - hour) < .05 &&
      camera.position.distanceToSquared(this.lastShadow) < 36
    ) return;
    this.lastShadow.copy(camera.position);
    this.lastSun = hour;
    const target = sun.target.position.copy(camera.position);
    target.y = Math.min(target.y, 7);
    sun.position.copy(state.sun.value).multiplyScalar(210).add(target);
    if (!this.quality) return;
    const radius = MathUtils.clamp(camera.position.y * 1.5, 54, 210);
    const texel = 2 * radius / shadow.mapSize.x;
    shadow.bias = -texel * (.004 + .0025 / state.sun.value.y);
    shadow.normalBias = texel * .6;
    Object.assign(shadow.camera, {
      left: -radius,
      right: radius,
      bottom: -radius,
      top: radius,
      near: 1,
      far: 440,
    });
    shadow.camera.updateProjectionMatrix();
    shadow.needsUpdate = true;
  }

  update(dt: number, env: Environment) {
    const { state, sun, fill, fog } = this;
    const hd = env.models === 2 &&
      this.renderer.capabilities.maxTextureSize >= 4096;
    const size = env.quality === 2 ? (hd ? 4096 : 2048) : 1024;
    if (this.quality !== env.quality || sun.shadow.mapSize.x !== size) {
      this.quality = env.quality;
      this.resize();
      this.renderer.shadowMap.enabled = this.quality > 0;
      sun.shadow.radius = size === 4096 ? 1.9 : 1.4;
      sun.shadow.mapSize.set(size, size);
      sun.shadow.map?.depthTexture?.dispose();
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.needsUpdate = true;
    }
    if (
      state.season.value.z !== +(env.season === "winter") ||
      state.models !== env.models
    ) {
      sun.shadow.needsUpdate = true;
    }
    this.hills.visible = !env.indoors && !env.district;
    daylight(state, env, dt);
    this.halos.update(env);
    this.surfaces.advance(dt);
    illuminate(state, fill, sun, fog, this.camera.position.y, env.indoors);
    this.refreshShadows(env.hour);
    this.camera.getWorldDirection(this.forward);
    const outdoor = !env.indoors && !env.district;
    for (const grove of this.groves) {
      grove(this.camera.position, this.forward, this.viewLimit, outdoor);
    }
    // Only high-detail boughs sample this atlas. Retire the shared texture
    // after every grove has retired its instances on a tier change.
    if (env.models !== 2 && state.sprigs.value) {
      state.sprigs.value.dispose();
      state.sprigs.value = null;
    }
    for (const snow of this.gardenSnow) snow.visible = env.weather !== "clear";
    this.air.update(dt, env, this.camera);
    this.windowRooms.screen.value.z = 0;
    this.gilt.update(this.renderer, this.scene, this.camera, env);
    this.state.puddles.update(
      this.renderer,
      this.scene,
      this.camera,
      env,
      state.grain.value,
    );
    this.windowRooms.update(this.renderer, this.camera, env, state);
  }

  render() {
    // Reflections have already rendered. On shadow refresh frames allow
    // off-camera buildings to cast shadows into the main view as well.
    if (this.renderer.shadowMap.enabled && this.sun.shadow.needsUpdate) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.view.clip(this.camera);
    try {
      this.renderer.render(this.scene, this.camera);
    } finally {
      this.view.restore();
    }
  }

  groundShade(bytes: Uint8Array) {
    this.state.groundShade(bytes);
  }

  dispose() {
    this.state.contact.value?.dispose();
    this.state.puddles.dispose();
    this.surfaces.dispose();
    this.windowRooms.dispose();
    this.halos.dispose();
    this.gilt.dispose();
    this.hills.geometry.dispose();
    this.hills.material.dispose();
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.air.dispose();
    this.groves.clear();
    this.gardenSnow.clear();
    this.state.grain.value.dispose();
    this.state.sprigs.value?.dispose();
    this.sun.shadow.map?.depthTexture?.dispose();
    this.sun.shadow.dispose();
    this.renderer.dispose();
    this.scene.clear();
  }
}
