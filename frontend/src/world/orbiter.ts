import {
  AdditiveBlending,
  DataTexture,
  DoubleSide,
  type Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  type Texture,
  Vector2,
} from "three";
import { release, type Stream } from "./stream";

// In 4210 the RGB hull bitmap packs normal X/Y and roughness, with metallic
// weight in a separate deflate stream. Repack only when boarding the Orbiter.
async function hullMaps(stream: Stream) {
  const bytes = await window.campus.source.read("hullA");
  const metallic = new Uint8Array(
    await new Response(
      new Blob([bytes]).stream().pipeThrough(
        new DecompressionStream("deflate"),
      ),
    ).arrayBuffer(),
  );
  const hull = await stream.texture("hull");
  const { width, height } = hull.image as ImageBitmap;
  const surface = document.createElement("canvas");
  surface.width = width;
  surface.height = height;
  const ctx = surface.getContext("2d")!;
  ctx.drawImage(hull.image as ImageBitmap, 0, 0);
  hull.dispose();
  const data = ctx.getImageData(0, 0, width, height).data;
  surface.width = surface.height = 1;
  const normals = new Uint8Array(data.buffer);
  const metalRough = new Uint8Array(normals.length);
  for (let i = 0; i < metallic.length; i++) {
    const j = i * 4;
    metalRough[j + 1] = MathUtils.clamp(normals[j + 2], 29, 246);
    metalRough[j + 2] = metallic[i];
    const nx = normals[j] / 127.5 - 1, ny = normals[j + 1] / 127.5 - 1;
    normals[j + 2] = Math.round(
      127.5 * (1 + Math.sqrt(Math.max(0, 1 - (nx * nx + ny * ny) * .77 * .77))),
    );
  }
  const texture = (data: Uint8Array) => {
    const map = new DataTexture(data, width, height);
    map.magFilter = LinearFilter;
    map.minFilter = LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    return map;
  };
  return [texture(normals), texture(metalRough)];
}

export async function plateOrbiter(group: Group, stream: Stream) {
  const maps: Texture[] = [];
  try {
    const map = await stream.texture("orbiter");
    maps.push(map);
    const lights = await stream.texture("orbiterLights");
    maps.push(lights);
    const [normal, surface] = await hullMaps(stream);
    maps.push(normal, surface);
    for (const tex of maps) tex.wrapS = tex.wrapT = RepeatWrapping;
    const plate = new MeshStandardMaterial({
      map,
      color: 0xe9f8ff,
      emissive: 0xffffff,
      emissiveMap: lights,
      normalMap: normal,
      normalScale: new Vector2(.77, .77),
      roughnessMap: surface,
      metalnessMap: surface,
      metalness: .89,
      side: DoubleSide,
    });
    plate.addEventListener("dispose", () => {
      lights.dispose();
      normal.dispose();
      surface.dispose();
    });
    for (const part of group.children) {
      if (!(part instanceof Mesh)) continue;
      if (part.name.startsWith("rotor")) part.material = plate;
      if (part.name.startsWith("thrust")) {
        part.material = new MeshBasicMaterial({
          color: 0x43cdff,
          transparent: true,
          depthWrite: false,
          side: DoubleSide,
          blending: AdditiveBlending,
        });
      }
    }
  } catch (e) {
    for (const tex of maps) tex.dispose();
    release(group);
    throw e;
  }
}

// Joint multipliers, retract distances and exhaust pivot are the original
// ride-rig parameters, transformed from Z-up to Y-up.
const turns = [0, 5, 3, -3, 1, 2, -1, 5];
export class Orbiter {
  private spin = 0;
  private air = 0;
  constructor(private model: Group) {}
  update(dt: number, height: number, speed: number) {
    this.air = MathUtils.damp(
      this.air,
      MathUtils.smoothstep(height, .5, 2.8),
      4,
      dt,
    );
    const power = this.air * (.52 + Math.min(.48, speed * .019));
    this.spin = (this.spin + dt * (.18 + power * 1.34)) % (Math.PI * 2);
    for (const part of this.model.children) {
      if (!(part instanceof Mesh)) continue;
      const joint = Number(part.name.at(-1));
      if (part.name.startsWith("gear")) {
        part.position.y = (joint === 1 ? 2.09 : .834) * this.air;
        part.scale.z = part.scale.x = 1 - .074 * this.air;
        part.rotation.y = this.spin;
      } else {
        part.rotation.y = this.spin * turns[joint];
        if (part.name.startsWith("thrust")) {
          part.visible = power > .01;
          part.scale.y = power;
          part.position.y = -2.972 * (1 - power);
          part.material.opacity = power * (.3 + .04 * Math.sin(this.spin * 27));
        } else part.material.emissiveIntensity = .68 + power * .62;
      }
    }
  }
}
