import {
  BufferGeometry,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  type MeshLambertMaterial,
  type Object3D,
} from "three";
import type { Crown, Plant } from "./scenery-plants";

// Share vertex buffers within a zone. Shadow draws use only a few triangles
// per tree and include nearby objects behind the player. The main camera
// reads just the visible prefix, with a separate index limit for each tier.
export function treeBatch(
  root: Object3D,
  material: MeshLambertMaterial,
  source: BufferGeometry,
  size: number,
  distant: number,
) {
  const geometry = new BufferGeometry().setIndex(source.index);
  for (const [key, attr] of Object.entries(source.attributes)) {
    geometry.setAttribute(key, attr);
  }
  const traits = new InstancedBufferAttribute(new Uint8Array(size * 2), 2)
    .setUsage(DynamicDrawUsage);
  geometry.setAttribute("trait", traits);
  const mesh = new InstancedMesh(geometry, material, size);
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  const colors = new InstancedBufferAttribute(new Float32Array(size * 3), 3)
    .setUsage(DynamicDrawUsage);
  mesh.instanceColor = colors;
  mesh.receiveShadow = mesh.castShadow = true;
  mesh.frustumCulled = false;
  let limit = Infinity, visible = 0, total = 0;
  mesh.onBeforeShadow = () => {
    mesh.count = total;
    geometry.setDrawRange(0, distant);
  };
  mesh.onBeforeRender = () => {
    mesh.count = visible;
    geometry.setDrawRange(0, limit);
  };
  root.add(mesh);
  return {
    mesh,
    add(tree: Plant | Crown) {
      const i = mesh.count++;
      mesh.setMatrixAt(i, tree.matrix);
      // Wood already has its final vertex pigment. Reuse its otherwise
      // white instance colour to taper all parts at the same junction.
      if (tree.kind === 0) {
        const joint = tree.lodCenter ?? tree.center;
        colors.setXYZ(i, joint.x, joint.y, joint.z);
      } else mesh.setColorAt(i, tree.color);
      // Size zero is reserved for wood and borders. The upper three
      // bits select growth habit, including the flower-only LOD fade.
      const group = "size" in tree ? tree.size + 1 + (tree.ridge ? 4 : 0) : 0;
      const habit = tree.habit ?? 0;
      traits.setXY(i, tree.kind, tree.shape + 4 * group + 32 * habit);
    },
    finish(indices: number, back?: Crown[]) {
      visible = mesh.count;
      if (back) { for (const tree of back) this.add(tree); }
      total = mesh.count;
      limit = indices;
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) return;
      for (const attr of [mesh.instanceMatrix, colors, traits]) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, mesh.count * attr.itemSize);
        attr.needsUpdate = true;
      }
    },
  };
}
