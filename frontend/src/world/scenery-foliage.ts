import {
  BufferGeometry,
  DynamicDrawUsage,
  FrontSide,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  type MeshLambertMaterial,
  type Object3D,
  Vector3,
} from "three";
import type { Gilt } from "./scenery-metal";
import { canopy } from "./scenery-canopy";
import { classify } from "./scenery-finishes";
import { paintCampus, type WeatherUniforms } from "./scenery-light";
import {
  type Crown,
  crownsOf,
  groupFlowers,
  type Plant,
} from "./scenery-plants";
import { trunkGeometry } from "./scenery-trunk";

export function prepareCampus(
  root: Object3D,
  paint: MeshLambertMaterial,
  zone: string,
  state: WeatherUniforms,
  gilt: Gilt,
) {
  const crowns: Crown[] = [], trunks: Plant[] = [], branches: Plant[] = [];
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    if (object.name.startsWith("archive_")) return;
    object.castShadow = object.receiveShadow = true;
    if (object.name.startsWith("brass_")) {
      object.material = gilt.material();
      return;
    }
    object.material = paint;
    if (object.name === "base") object.renderOrder = 1;
    const geometry: BufferGeometry = object.geometry;
    const tags = classify(geometry, zone);
    const { leaf } = tags;
    if (zone === "details-north") groupFlowers(object, leaf, state);
    if (
      (zone === "base" && object.name !== "base") || !geometry.index ||
      zone.startsWith("details-")
    ) return;
    crownsOf(object, tags, crowns, trunks, branches, zone);
    if (
      zone === "garden" || zone === "bi-garden" || zone === "zhuguang" ||
      zone === "sport" || zone === "north"
    ) groupFlowers(object, leaf, state);
  });
  if (!crowns.length) return;
  // Three canopy batches share the branch template. Only matrix/colour/trait streams
  // change, and only when the observer moves or changes winter/detail mode.
  const material = paintCampus(state, true);
  // Outward winding on the curved fans avoids shading hidden back layers.
  material.side = FrontSide;
  const { template, distant, medium, full } = canopy();

  function batch(source = template, size = crowns.length) {
    const geometry = new BufferGeometry().setIndex(source.index);
    for (const [key, attr] of Object.entries(source.attributes)) {
      geometry.setAttribute(key, attr);
    }
    const traits = new InstancedBufferAttribute(new Uint8Array(size * 2), 2)
      .setUsage(DynamicDrawUsage);
    geometry.setAttribute("trait", traits);
    const mesh = new InstancedMesh(geometry, material, size);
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
      add(tree: Plant) {
        const i = mesh.count++;
        mesh.setMatrixAt(i, tree.matrix);
        mesh.setColorAt(i, tree.color);
        traits.setXY(i, tree.kind, tree.shape);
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
  const close = batch(), outer = batch(), detail = batch();
  detail.mesh.visible = false;
  const bases = trunks.length ? batch(trunkGeometry(), trunks.length) : null;
  if (bases) {
    bases.mesh.castShadow = false;
    bases.mesh.visible = false;
  }
  const limbs = branches.length
    ? batch(trunkGeometry(true), branches.length)
    : null;
  if (limbs) {
    limbs.mesh.castShadow = false;
    limbs.mesh.visible = false;
  }
  const last = new Vector3(Infinity, Infinity, Infinity);
  const facing = new Vector3(), relative = new Vector3();
  const behind: Crown[] = [];
  let season = -1, tier = -1, view = 0;
  return function update(eye: Vector3, forward: Vector3, clip: number) {
    const winter = state.season.value.z;
    const { models } = state;
    if (
      last.distanceToSquared(eye) < 9 && tier === models && season === winter &&
      view === clip && facing.dot(forward) > .986
    ) return;
    last.copy(eye);
    facing.copy(forward);
    view = clip;
    behind.length = 0;
    tier = models;
    season = winter;
    if (bases) {
      bases.mesh.count = 0;
      if (models) {
        for (const stem of trunks) {
          if (
            stem.center.distanceToSquared(eye) <
              (models === 2 ? 21 * 21 : 10 * 10)
          ) bases.add(stem);
        }
      }
      bases.finish(Infinity);
    }
    if (limbs) {
      limbs.mesh.count = 0;
      if (models === 2) {
        for (const limb of branches) {
          if (limb.center.distanceToSquared(eye) < 15 * 15) limbs.add(limb);
        }
      }
      limbs.finish(Infinity);
    }
    close.mesh.count = outer.mesh.count = detail.mesh.count = 0;
    if (!models) {
      close.mesh.visible = outer.mesh.visible = detail.mesh.visible = false;
      return;
    }
    const radius = 81;
    const forest = models === 2 ? 169 : 125;
    const near = models === 2 ? 32 : 19;
    for (const tree of crowns) {
      if (winter && tree.kind >= 3) continue;
      const d2 = relative.subVectors(tree.center, eye).lengthSq();
      if (d2 > (tree.ridge ? forest * forest : radius * radius)) continue;
      if (tree.size === 1 && d2 >= (models === 2 ? 65 * 65 : 45 * 45)) continue;
      if (!tree.size && d2 >= 16 * 16) continue;
      // Append off-screen crowns to the shadow pass only. The 3 m movement
      // and 10° turn thresholds fit inside the conservative view margin.
      const padding = tree.ridge ? 21 : 9;
      if (relative.dot(forward) + padding < Math.sqrt(d2) * clip) {
        behind.push(tree);
      } else if (models === 2 && d2 < 16 * 16 && tree.size) {
        detail.add(tree);
      } else if (
        d2 < near * near &&
        (tree.size === 2 || tree.size === 1 && (models === 2 || d2 < 11 * 11) ||
          !tree.size && d2 < 6 * 6 && tree.kind !== 4 && models === 2)
      ) {
        close.add(tree);
      } else outer.add(tree);
    }
    detail.finish(full);
    close.finish(medium);
    outer.finish(distant, behind);
  };
}
