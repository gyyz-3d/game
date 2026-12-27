import {
  type BufferGeometry,
  FrontSide,
  Mesh,
  type MeshLambertMaterial,
  type Object3D,
  Vector3,
} from "three";
import { treeBatch } from "./scenery-tree-batch";
import type { Gilt } from "./scenery-metal";
import { sprigAtlas } from "./scenery-sprigs";
import { boughs } from "./scenery-boughs";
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
    if (object.name.startsWith("bronze_")) {
      object.material = gilt.bronze();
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
  // Instance batches share each branch template. Only matrix/colour/trait streams
  // change, and only when the observer moves or changes winter/detail mode.
  const material = paintCampus(state, true);
  // Outward winding on the curved fans avoids shading hidden back layers.
  material.side = FrontSide;
  const { template, distant, medium } = canopy();

  const batch = (source = template, size = crowns.length) =>
    treeBatch(root, material, source, size, distant);
  const close = batch(), outer = batch();
  const maples = zone === "garden"
    ? crowns.filter((c) => c.mapleTip && c.shape === 1)
    : [];
  function nearby() {
    state.sprigs.value ??= sprigAtlas();
    const { geometry, full, short, tiny, stem } = boughs(maples.length > 0);
    const shoots = stem ? batch(stem, maples.length) : null;
    if (shoots) shoots.mesh.castShadow = false;
    const detail = batch(geometry),
      small = batch(geometry),
      tips = batch(geometry);
    return { detail, small, tips, shoots, full, short, tiny };
  }
  let hd: ReturnType<typeof nearby> | undefined;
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
    if (
      models === 2 && maples.length && !hd &&
      maples.some((t) => t.center.distanceToSquared(eye) < 23 * 23)
    ) hd = nearby();
    if (hd?.shoots) {
      hd.shoots.mesh.count = 0;
      if (models === 2) {
        for (const bud of maples) {
          if (bud.center.distanceToSquared(eye) < 23 * 23) hd.shoots.add(bud);
        }
      }
      hd.shoots.finish(Infinity);
    }
    if (hd) {
      hd.detail.mesh.count = hd.small.mesh.count = hd.tips.mesh.count = 0;
    }
    close.mesh.count = outer.mesh.count = 0;
    if (!models) {
      if (hd) {
        hd.detail.mesh.visible =
          hd.small.mesh.visible =
          hd.tips.mesh.visible =
            false;
      }
      close.mesh.visible = outer.mesh.visible = false;
      return;
    }
    const radius = 81;
    const forest = models === 2 ? 169 : 125;
    const near = models === 2 ? 32 : 19;
    for (const tree of crowns) {
      if ((winter && tree.kind >= 3) || (tree.mapleTip && models !== 2)) {
        continue;
      }
      const d2 = relative.subVectors(tree.center, eye).lengthSq();
      if (d2 > (tree.ridge ? forest * forest : radius * radius)) continue;
      if (tree.size === 1 && d2 >= (models === 2 ? 65 * 65 : 45 * 45)) continue;
      if (!tree.size && d2 >= 16 * 16) continue;
      // Append off-screen crowns to the shadow pass only. The 3 m movement
      // and 10° turn thresholds fit inside the conservative view margin.
      const padding = tree.ridge ? 21 : 9;
      if (relative.dot(forward) + padding < Math.sqrt(d2) * clip) {
        behind.push(tree);
      } else if (models === 2 && d2 < 23 * 23) {
        hd ??= nearby();
        if (tree.size === 2 && d2 < 16 * 16) hd.detail.add(tree);
        else if (tree.size && d2 < 19 * 19) hd.small.add(tree);
        else hd.tips.add(tree);
      } else if (
        d2 < near * near &&
        (tree.size === 2 || tree.size === 1 && (models === 2 || d2 < 11 * 11))
      ) {
        close.add(tree);
      } else outer.add(tree);
    }
    if (hd) {
      hd.detail.finish(hd.full);
      hd.small.finish(hd.short);
      hd.tips.finish(hd.tiny);
    }
    close.finish(medium);
    outer.finish(distant, behind);
  };
}
