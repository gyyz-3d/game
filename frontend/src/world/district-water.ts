import RAPIER from "@dimforge/rapier3d-compat";
import {
  type Camera,
  DoubleSide,
  FogExp2,
  type Group,
  type Mesh,
  Scene,
  ShaderMaterial,
} from "three";
import type { Pose } from "./types";
import type { WaterEntry } from "./lake";

const down = { x: 0, y: -1, z: 0 };

// Guanshan and Jinhua. Other decorative water in the archive is not open.
const lakes = [-7.41, -14.68];

export class DistrictWater {
  private readonly sheets = new Map<
    number,
    { mesh: Mesh; original: Mesh["material"] }
  >();
  private bank?: Pose;
  private original?: { scene: Scene; fog: Scene["fog"] };
  private readonly fog = new FogExp2(0x1b635e, .115);
  private readonly surface = new ShaderMaterial({
    transparent: true,
    forceSinglePass: true,
    side: DoubleSide,
    depthWrite: false,
    uniforms: { clock: { value: 0 }, light: { value: 1 } },
    vertexShader: `
    varying vec3 pos;
    void main() {
      pos=position;
      gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
    }
  `,
    fragmentShader: `
    uniform float clock,light;
    varying vec3 pos;
    void main(){
      vec3 ray=pos-cameraPosition;
      float wave=sin(2.1*pos.x+clock)+sin(pos.z*3.1-clock)+sin(dot(pos.xz,vec2(4.7,1.9))+clock*.57);
      float ripple=pow(max(0.,1.-abs(wave)*.83),5.);
      float cone=smoothstep(.5,.8,normalize(ray).y+.04*wave);
      vec3 water=mix(vec3(.012,.091,.091),vec3(.29,.74,.64),cone);
      gl_FragColor=vec4(light*(water+.18*ripple),1.-.56*cone*exp(-.09*length(ray)));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
  });
  constructor(private world: RAPIER.World, private root: Group) {
    this.surface.userData.shared = true;
  }

  add(collider: RAPIER.Collider, mesh: Mesh) {
    if (
      !lakes.some((y) => Math.abs(mesh.geometry.boundingBox!.max.y - y) < .05)
    ) return;
    this.sheets.set(collider.handle, { mesh, original: mesh.material });
  }

  remove(collider: RAPIER.Collider) {
    const sheet = this.sheets.get(collider.handle);
    if (sheet) sheet.mesh.material = sheet.original;
    this.sheets.delete(collider.handle);
  }

  contains(collider: RAPIER.Collider) {
    return this.sheets.has(collider.handle);
  }

  private cast(x: number, y: number, z: number, range: number) {
    return this.world.castRay(
      new RAPIER.Ray({ x, y, z }, down),
      range,
      true,
      RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC,
    );
  }

  // Probe the top visible sheet first. A bridge, boardwalk or island
  // above it prevents entering, and the next surface gives the real bed.
  private sheet(x: number, y: number, z: number) {
    const hit = this.cast(x, y + .48, z, 2.9);
    if (hit && this.contains(hit.collider)) {
      return y + .48 - hit.timeOfImpact;
    }
  }

  private floor(x: number, z: number, level: number) {
    const y = this.sheet(x, level, z);
    if (y === undefined || Math.abs(y - level) > .08) return;
    // Cast just below the sheet so the submerged lip of the dam is not
    // mistaken for a gap into deeper water.
    const hit = this.cast(x, y - .002, z, 18);
    if (hit && hit.timeOfImpact > 1.9) return y - .002 - hit.timeOfImpact;
  }

  private move(p: Pose, x: number, z: number, level: number) {
    // Slide along a bank without crossing land, steep steps or missing tiles.
    const points = [[x, z], [x, p.z], [p.x, z], [p.x, p.z]];
    for (const [a, b] of points) {
      const bed = this.floor(a, b, level);
      if (bed === undefined || bed > p.y + .25) continue;
      p.x = a;
      p.z = b;
      return bed;
    }
    return p.y - .18;
  }

  reset() {
    this.bank = undefined;
  }

  touch(p: Pose) {
    if (!this.sheets.size) return;
    const y = lakes.some((level) => Math.abs(level - p.y) < 2.5)
      ? this.sheet(p.x, p.y, p.z)
      : undefined;
    if (y === undefined) {
      if (
        !this.bank || Math.hypot(this.bank.x - p.x, this.bank.z - p.z) > .55
      ) this.bank = { ...p };
      return;
    }
    if (this.bank && p.y - y < .2) return this.entry(p, this.bank);
  }

  entry(p: Pose, bank?: Pose): WaterEntry | undefined {
    if (!this.sheets.size || !lakes.some((y) => Math.abs(y - p.y) < 2.5)) {
      return;
    }
    const landing = bank ??
      (this.sheet(p.x, p.y, p.z) === undefined ? p : this.bank);
    if (!landing) return;
    const heading = bank ? Math.atan2(bank.x - p.x, bank.z - p.z) : p.yaw;
    for (const distance of [0, 1.6, 3.3, 5.1]) {
      for (let i = 0; i < (distance === 0 ? 1 : 12); i++) {
        const yaw = heading + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI / 6;
        const x = p.x - Math.sin(yaw) * distance,
          z = p.z - Math.cos(yaw) * distance;
        const level = this.sheet(x, p.y, z);
        if (
          level === undefined || this.floor(x, z, level) === undefined ||
          this.floor(
              x - .35 * Math.sin(yaw),
              z - .35 * Math.cos(yaw),
              level,
            ) === undefined
        ) {
          continue;
        }
        return {
          x,
          z,
          yaw: bank ? p.yaw : yaw,
          level,
          landing: { ...landing },
          move: (p, a, b) => this.move(p, a, b, level),
        };
      }
    }
  }

  // Reuse the imported bottom and overhead geometry without a scene copy.
  update(
    camera: Camera,
    level: number | undefined,
    elapsed: number,
    hour: number,
  ) {
    const scene = this.root.parent;
    if (
      level === undefined || camera.position.y >= level ||
      !(scene instanceof Scene)
    ) {
      this.restore();
      return;
    }
    if (!this.original) {
      this.original = { scene, fog: scene.fog };
      scene.fog = this.fog;
    }
    const light = .2 + .8 * Math.max(0, Math.sin((hour - 6) * Math.PI / 12));
    this.fog.color.set(0x1b635e).multiplyScalar(light);
    this.surface.uniforms.clock.value = elapsed;
    this.surface.uniforms.light.value = light;
    for (const { mesh } of this.sheets.values()) mesh.material = this.surface;
  }

  private restore() {
    if (!this.original) return;
    for (const { mesh, original } of this.sheets.values()) {
      mesh.material = original;
    }
    this.original.scene.fog = this.original.fog;
    this.original = undefined;
  }

  dispose() {
    this.restore();
    this.sheets.clear();
    this.surface.dispose();
  }
}
