import {
  BufferAttribute,
  BufferGeometry,
  FrontSide,
  Mesh,
  type MeshLambertMaterial,
  type Object3D,
  Vector3,
} from "three";
import { crownRange, regroup } from "./scenery-tree-lod";
import { treeBatch } from "./scenery-tree-batch";
import { fineLayer } from "./scenery-puddles";
import type { Gilt } from "./scenery-metal";
import { sprigAtlas } from "./scenery-sprigs";
import { boughs } from "./scenery-boughs";
import { canopy } from "./scenery-canopy";
import { varyMerchandise } from "./scenery-merchandise";
import { classify } from "./scenery-finishes";
import { paintCampus, type WeatherUniforms } from "./scenery-light";
import {
  type Crown,
  crownsOf,
  groupFlowers,
  type Plant,
} from "./scenery-plants";
import { trunkGeometry } from "./scenery-trunk";
import { flowerGeometry, flowerRange } from "./scenery-flowers";
import { type Lawn, lawnsOf, meadow } from "./scenery-lawns";
import { meadowGeometry, meadowRange } from "./scenery-meadow";
import { courtHedges } from "./scenery-hedges";

// Only live near batches keep these procedural templates alive. Reuse
// them across zones and short revisits without pinning data after eviction.
type Boughs = ReturnType<typeof boughs>;
let regular: WeakRef<Boughs> | undefined, maple: WeakRef<Boughs> | undefined;

function branchTemplate(hasMaples: boolean) {
  const cached = (hasMaples ? maple : regular)?.deref();
  if (cached) return cached;
  const source = boughs(hasMaples);
  if (hasMaples) maple = new WeakRef(source);
  else regular = new WeakRef(source);
  return source;
}

// Share immutable arrays only. Each zone needs its own GPU attribute
// identities so disposing one grove cannot invalidate a neighbour's VAOs.
function localGeometry(source: BufferGeometry) {
  const geometry = new BufferGeometry().setIndex(
    new BufferAttribute(source.index!.array, 1),
  );
  for (const [name, attr] of Object.entries(source.attributes)) {
    geometry.setAttribute(name, new BufferAttribute(attr.array, attr.itemSize));
  }
  return geometry;
}

function retire({ mesh }: ReturnType<typeof treeBatch>) {
  mesh.removeFromParent();
  mesh.dispose();
  mesh.geometry.dispose();
}

export function prepareCampus(
  root: Object3D,
  paint: MeshLambertMaterial,
  zone: string,
  state: WeatherUniforms,
  gilt: Gilt,
) {
  const crowns: Crown[] = [], trunks: Plant[] = [], branches: Plant[] = [];
  const flowers: Plant[] = [];
  const lawns: Lawn[] = [];
  const pending = new Map<string, Crown | Vector3>();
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
    const surface = zone === "base"
      ? object.name.replace(/^zone_/, "")
      : zone.replace(/^details-/, "");
    // Generated leaves already carry their original seasonal family.
    if (object.name === "grove_sprays") return;
    const tags = classify(geometry, zone, surface, object.matrixWorld);
    const { leaf } = tags;
    varyMerchandise(zone, geometry, object.matrixWorld, leaf);
    if (zone === "details-north") groupFlowers(object, leaf, state);
    if (
      (zone === "base" && object.name !== "base") || !geometry.index ||
      zone.startsWith("details-")
    ) return;
    lawnsOf(object, zone, leaf, lawns);
    const before = flowers.length;
    crownsOf(object, tags, crowns, trunks, branches, zone, pending, flowers);
    if ((zone === "services" || zone === "plaza") && flowers.length > before) {
      groupFlowers(object, leaf, state, true);
    }
    if (
      zone === "garden" || zone === "bi-garden" || zone === "zhuguang" ||
      zone === "sport" || zone === "north"
    ) groupFlowers(object, leaf, state);
  });
  if (!crowns.length && !flowers.length) return;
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
    const source = branchTemplate(maples.length > 0);
    const geometry = localGeometry(source.geometry);
    const shoots = source.stem
      ? batch(localGeometry(source.stem), maples.length)
      : null;
    if (shoots) shoots.mesh.castShadow = false;
    const detail = batch(geometry),
      small = batch(geometry),
      tips = batch(geometry);
    // These instances are created after puddles.prepare has assigned layers.
    // Keep them out of the mirror and brass passes like the regular crowns.
    const batches = [detail, small, tips];
    if (shoots) batches.push(shoots);
    for (const { mesh } of batches) mesh.layers.set(fineLayer);
    function dispose() {
      // Geometry wrappers have their own traits, but all three share the
      // branch vertex buffers. Retire them together. Keep the grove material.
      for (const batch of batches) retire(batch);
    }
    return { detail, small, tips, shoots, source, dispose };
  }
  let hd: ReturnType<typeof nearby> | undefined;
  const court = zone === "courts";
  const beds = court ? courtHedges : flowers;
  let border: ReturnType<typeof treeBatch> | undefined;
  let winterIndices = 0;
  // The history walk has bespoke bark on high only. Delay the meshes
  // until a trunk is in view range and retire them on the same wider
  // band as the nearby sprays, including an immediate tier downgrade.
  function wood(parts: Plant[], branch: boolean) {
    let current: ReturnType<typeof treeBatch> | undefined;
    return (eye: Vector3, radius: number) => {
      let retain = false;
      if (current) current.mesh.count = 0;
      if (radius) {
        for (const part of parts) {
          const distance = (part.lodCenter ?? part.center).distanceToSquared(
            eye,
          );
          if (distance < 38 * 38) retain = true;
          if (distance >= radius * radius) continue;
          if (!current) {
            current = batch(trunkGeometry(branch), parts.length);
            current.mesh.castShadow = false;
            current.mesh.layers.set(fineLayer);
          }
          current.add(part);
        }
      }
      if (current && !retain) {
        retire(current);
        current = undefined;
      }
      current?.finish(Infinity);
    };
  }
  const bases = wood(trunks, false), limbs = wood(branches, true);
  const roots = zone === "base"
    ? branches
    : zone === "intl"
    ? [...branches, ...trunks]
    : trunks;
  const patches = new Map<Lawn, Plant[]>();
  const samples: Plant[] = [];
  let turf: ReturnType<typeof treeBatch> | undefined;
  let dormant = 0;
  function groundCover(eye: Vector3, models: number, winter: number) {
    const range = meadowRange[models] + regroup;
    const sine = Math.sqrt(1 - view * view);
    const pad = regroup + .7;
    samples.length = 0;
    for (const lawn of lawns) {
      const { low, high } = lawn;
      const distance = Math.max(low.x - eye.x, eye.x - high.x, 0) ** 2 +
        Math.max(low.z - eye.z, eye.z - high.z, 0) ** 2 + (low.y - eye.y) ** 2;
      if (!models || distance > 29 ** 2) patches.delete(lawn);
      if (!models || distance >= range * range) continue;
      let plants = patches.get(lawn);
      if (!plants) {
        plants = meadow(lawn, zone, roots);
        patches.set(lawn, plants);
      }
      // The medium tier keeps every second tuft at exactly its HD root.
      for (let i = 0; i < plants.length; i += models === 2 ? 1 : 2) {
        const p = plants[i];
        const d2 = relative.subVectors(p.center, eye).lengthSq();
        if (d2 >= range * range) continue;
        // Project onto the cone's side normal. A sphere around each
        // tuft covers the full regroup step plus the flower envelope,
        // even when walking backwards over a tuft behind the camera.
        const axial = relative.dot(facing);
        if (view > 0 && axial < -pad) continue;
        const lateral = Math.sqrt(Math.max(0, d2 - axial * axial));
        if (view <= 0 || axial * sine + pad >= lateral * view) samples.push(p);
      }
    }
    if (
      turf &&
      (tier !== models || !patches.size ||
        samples.length > turf.mesh.instanceMatrix.count)
    ) {
      retire(turf);
      turf = undefined;
    }
    if (samples.length && !turf) {
      const source = meadowGeometry(models === 2);
      dormant = source.winter;
      turf = batch(
        source.geometry,
        Math.max(256, 2 ** Math.ceil(Math.log2(samples.length))),
      );
      turf.mesh.name = "meadow";
      turf.mesh.castShadow = false;
      turf.mesh.layers.set(fineLayer);
    }
    if (turf) {
      turf.mesh.count = 0;
      for (const plant of samples) turf.add(plant);
      turf.finish(winter ? dormant : Infinity);
    }
  }
  const last = new Vector3(Infinity, Infinity, Infinity);
  const facing = new Vector3(), relative = new Vector3();
  const behind: Crown[] = [];
  let season = -1, tier = -1, view = 0;
  return function update(
    eye: Vector3,
    forward: Vector3,
    clip: number,
    outdoor = true,
  ) {
    const winter = state.season.value.z;
    const models = outdoor ? state.models : 0;
    if (!models && tier === 0) return;
    if (
      last.distanceToSquared(eye) < regroup * regroup && tier === models &&
      season === winter &&
      view === clip && facing.dot(forward) > .986
    ) return;
    last.copy(eye);
    facing.copy(forward);
    view = clip;
    behind.length = 0;
    if (border && tier !== models) {
      retire(border);
      border = undefined;
    }
    if (lawns.length) groundCover(eye, models, winter);
    tier = models;
    season = winter;
    const bark = models === 2 || (models === 1 && zone !== "history");
    bases(eye, bark ? crownRange.trunk[models] + regroup : 0);
    limbs(eye, models === 2 ? crownRange.limb + regroup : 0);
    if (hd && models !== 2) {
      hd.dispose();
      hd = undefined;
    }
    const hdRadius = crownRange.tuft + regroup;
    if (
      models === 2 && maples.length && !hd &&
      maples.some((t) => t.center.distanceToSquared(eye) < hdRadius * hdRadius)
    ) hd = nearby();
    if (hd?.shoots) {
      hd.shoots.mesh.count = 0;
      if (models === 2) {
        for (const bud of maples) {
          if (bud.center.distanceToSquared(eye) < hdRadius * hdRadius) {
            hd.shoots.add(bud);
          }
        }
      }
      hd.shoots.finish(Infinity);
    }
    if (hd) {
      hd.detail.mesh.count = hd.small.mesh.count = hd.tips.mesh.count = 0;
    }
    close.mesh.count = outer.mesh.count = 0;
    if (!models) {
      close.mesh.visible = outer.mesh.visible = false;
      return;
    }
    let retain = false;
    const radius = crownRange.large[models] + regroup;
    const forest = crownRange.ridge[models] + regroup;
    const small = crownRange.small[models] + regroup;
    const satellite = crownRange.satellite + regroup;
    const near = crownRange.lobe[models] + regroup;
    const leader = crownRange.leader + regroup;
    const full = crownRange.fork + regroup;
    const skirt = crownRange.skirt + regroup;
    const overlap = crownRange.overlap - regroup;
    for (const tree of crowns) {
      const d2 = relative.subVectors(tree.center, eye).lengthSq();
      // A wider retention radius avoids rebuilding on turns or when
      // walking back and forth across the 23 m high-detail boundary.
      if (d2 < 38 * 38) retain = true;
      if ((winter && tree.kind >= 3) || (tree.mapleTip && models !== 2)) {
        continue;
      }
      if (d2 > (tree.ridge ? forest * forest : radius * radius)) continue;
      if (tree.size === 1 && d2 >= small * small) continue;
      if (!tree.size && d2 >= satellite * satellite) continue;
      // Append off-screen crowns to the shadow pass only. The 3 m movement
      // and 10° turn thresholds fit inside the conservative view margin.
      const padding = tree.ridge ? 21 : 9;
      if (relative.dot(forward) + padding < Math.sqrt(d2) * clip) {
        behind.push(tree);
        continue;
      }
      if (models === 2 && d2 < hdRadius * hdRadius) {
        hd ??= nearby();
        if (
          tree.size === 2 &&
          d2 < (tree.shape === 1 ? leader * leader : full * full)
        ) {
          hd.detail.add(tree);
        } else if (tree.size && d2 < skirt * skirt) hd.small.add(tree);
        else hd.tips.add(tree);
        // Small satellite sprays return directly to the original GLB.
        // Larger crowns overlap the mid-distance canopy while walking.
        if (!tree.size || d2 < overlap * overlap) continue;
      }
      if (
        d2 < near * near &&
        (models === 2 || tree.size === 2 ||
          tree.size === 1 && d2 < (crownRange.shrub + regroup) ** 2 ||
          tree.habit === 1 && d2 < (crownRange.cushion + regroup) ** 2)
      ) {
        close.add(tree);
      } else outer.add(tree);
    }
    if (beds.length && (court || !winter)) {
      const high = models === 2;
      // Keep the next three metres ready between CPU updates. The shader
      // retracts the flowers and hedge leaves every frame.
      const range = (court ? crownRange.hedge[models] : flowerRange) + regroup;
      let nearbyBed = false;
      if (border) border.mesh.count = 0;
      for (const plant of beds) {
        const distance = plant.center.distanceToSquared(eye);
        if (distance < 38 * 38) nearbyBed = true;
        if (distance >= range * range) continue;
        if (!border) {
          if (court && high) state.sprigs.value ??= sprigAtlas();
          const source = flowerGeometry(high, court);
          winterIndices = source.winter;
          border = batch(source.geometry, beds.length);
          border.mesh.castShadow = false;
          border.mesh.layers.set(fineLayer);
        }
        border.add(plant);
      }
      if (border && !nearbyBed) {
        retire(border);
        border = undefined;
      }
      border?.finish(winter ? winterIndices : Infinity);
    } else if (border) {
      retire(border);
      border = undefined;
    }
    if (hd && !retain) {
      hd.dispose();
      hd = undefined;
    }
    if (hd) {
      hd.detail.finish(hd.source.full);
      hd.small.finish(hd.source.short);
      hd.tips.finish(hd.source.tiny);
    }
    close.finish(medium);
    outer.finish(distant, behind);
  };
}
