import {
  Color,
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
  makeSky,
  paintCampus,
  WeatherUniforms,
} from "./scenery-light";
import { fineLayer, type PlazaPuddles } from "./scenery-puddles";
import { Gilt } from "./scenery-metal";
import { horizon } from "./scenery-horizon";
import { winterGarden } from "./scenery-garden";
import { prepareCampus } from "./scenery-foliage";
import { Atmosphere } from "./scenery-air";
import type { Environment } from "./types";

/** One renderer for all regions. The streamer retains ownership of loaded roots. */
export class Scenery {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(65, 1, .055, 1500);
  readonly renderer: WebGLRenderer;
  private readonly sun = new DirectionalLight();
  private readonly fill = new HemisphereLight();
  private readonly fog = new FogExp2(0xdeedf1);
  private readonly state = new WeatherUniforms();
  readonly reflectionStats: Readonly<PlazaPuddles["stats"]> =
    this.state.puddles.stats;
  private readonly sky = makeSky(this.state);
  private readonly gilt = new Gilt(this.state);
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
    // Bound raster work on high-density phones and large monitors.
    const pixels = [650_000, 1_480_000, 3_400_000][Math.max(0, this.quality)];
    const ratio = Math.min(
      devicePixelRatio,
      Math.sqrt(pixels / (width * height)),
      2,
    );
    this.renderer.setDrawingBufferSize(width, height, ratio);
    this.state.density.value = height * ratio;
  }

  prepare(zone: string, root: Object3D) {
    const paint = paintCampus(this.state);
    const grove = prepareCampus(root, paint, zone, this.state, this.gilt);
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
    if (this.quality !== env.quality) {
      this.quality = env.quality;
      this.resize();
      this.renderer.shadowMap.enabled = this.quality > 0;
      const size = this.quality === 2 ? 2048 : 1024;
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
    daylight(state, env);
    const { day, cloud, dusk } = state;
    fill.color.copy(state.horizon.value).lerp(zenith, .22);
    fill.groundColor.copy(ground).lerp(shadow, 1 - day);
    fill.intensity = 1.5 + .5 * day + .7 * cloud;
    sun.color.copy(midday).lerp(sunset, dusk).lerp(overcast, cloud).lerp(
      moon,
      1 - day,
    );
    sun.intensity = (.51 + 2.33 * day) * (1 - .64 * cloud) * (1 - dusk ** 6);
    if (env.indoors) {
      // Interior rooms include their own fixtures. Leave a cool window fill.
      fill.intensity = 1.16 + .23 * day;
      fill.color.lerp(overcast, .48);
      fill.groundColor.lerp(overcast, .43);
      sun.intensity *= .08;
    }
    if (env.sky === "rain" && !env.indoors) fill.intensity *= .75;
    sun.shadow.intensity = .74 - cloud * .31;
    fog.color.copy(state.horizon.value);
    fog.density = (.0039 + .006 * cloud) /
      (1 + Math.max(0, this.camera.position.y - 40) * .009);
    this.refreshShadows(env.hour);
    this.camera.getWorldDirection(this.forward);
    for (const grove of this.groves) {
      grove(this.camera.position, this.forward, this.viewLimit);
    }
    for (const snow of this.gardenSnow) snow.visible = env.weather !== "clear";
    this.air.update(dt, env, this.camera);
    this.gilt.update(this.renderer, this.scene, this.camera, env);
    this.state.puddles.update(
      this.renderer,
      this.scene,
      this.camera,
      env,
      state.grain.value,
    );
  }

  groundShade(bytes: Uint8Array) {
    this.state.groundShade(bytes);
  }

  dispose() {
    this.state.contact.value?.dispose();
    this.state.puddles.dispose();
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

const zenith = new Color(0x87bef5);
const ground = new Color(0xffe5ca);
const shadow = new Color(0x716d8b);
const midday = new Color(0xfff1d8);
const sunset = new Color(0xff935b);
const overcast = new Color(0xd1e3ff);
const moon = new Color(0xaecfff);
