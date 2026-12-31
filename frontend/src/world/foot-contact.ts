import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  Sphere,
  Vector3,
} from "three";
import { type Gait, sole } from "./gait";

// One draw for the body penumbra and both soles. Each shoe has a heel and
// forefoot patch. Keep the diffuse centre while the toe leaves the paving.
const segments = 14;
const circle = Array.from({ length: segments }, (_, i) => {
  const angle = 2 * Math.PI * i / segments;
  return [Math.cos(angle), Math.sin(angle)];
});

export function shadow(animated = false) {
  const geometry = new BufferGeometry();
  const positions: number[] = [],
    colours: number[] = [],
    triangles: number[] = [];
  function patch(
    x: number,
    z: number,
    width: number,
    depth: number,
    alpha: number,
  ) {
    const centre = positions.length / 3;
    positions.push(x, 0, z);
    colours.push(.025, .02, .035, alpha);
    for (let i = 0; i < segments; i++) {
      const [dx, dz] = circle[i];
      positions.push(x + dx * width, 0, z + dz * depth);
      colours.push(.025, .02, .035, 0);
      triangles.push(centre, centre + (i + 1) % segments + 1, centre + i + 1);
    }
  }
  patch(0, -.028, .39, .395, .32);
  for (const x of [-.098, .098]) {
    patch(x, .025, .109, .148, .41);
    patch(x, -.111, .116, .178, .42);
  }
  const pos = new BufferAttribute(new Float32Array(positions), 3);
  const color = new BufferAttribute(new Float32Array(colours), 4);
  if (animated) {
    pos.setUsage(DynamicDrawUsage);
    color.setUsage(DynamicDrawUsage);
    geometry.boundingSphere = new Sphere(new Vector3(), 1.05);
  }
  geometry.setAttribute("position", pos);
  geometry.setAttribute("color", color);
  geometry.setIndex(triangles);
  const mesh = new Mesh(
    geometry,
    new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    }),
  );
  mesh.position.y = .013;
  return mesh;
}

export function followFeet(mesh: ReturnType<typeof shadow>, gait: Gait) {
  const { position, color } = mesh.geometry.attributes;
  let changed = false;
  for (let i = 0; i < 2; i++) {
    const foot = gait.feet[i];
    const s = Math.sin(foot.pitch), c = Math.cos(foot.pitch);
    const x = foot.hip.x + foot.lateral;
    for (let half = 0; half < 2; half++) {
      const local = half ? -.111 : .025;
      const z = foot.hip.z - foot.reach - sole * s + local * c;
      const lift = Math.max(0, foot.height - sole * c - local * s);
      const fade = 1 - MathUtils.smoothstep(lift, 0, .14);
      const alpha = (half ? .42 : .41) * fade * fade;
      const centre = (1 + 2 * i + half) * (segments + 1);
      if (
        Math.abs(position.getX(centre) - x) < .0003 &&
        Math.abs(position.getZ(centre) - z) < .0003 &&
        Math.abs(color.getW(centre) - alpha) < .001
      ) continue;
      changed = true;
      position.setXYZ(centre, x, 0, z);
      color.setW(centre, alpha);
      const spread = 1 + (1 - fade) * .45;
      const width = (half ? .116 : .109) * spread;
      const depth = (half ? .178 : .148) * spread;
      for (let j = 0; j < segments; j++) {
        const [dx, dz] = circle[j];
        position.setXYZ(centre + j + 1, x + dx * width, 0, z + dz * depth);
      }
    }
  }
  if (changed) position.needsUpdate = color.needsUpdate = true;
}
