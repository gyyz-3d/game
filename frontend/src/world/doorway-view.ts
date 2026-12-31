import {
  Box3,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Sphere,
  Uint8BufferAttribute,
  Vector3,
} from "three";
import { type Portal, portals } from "./portals";

// The room shells are in independent coordinates. Sample the campus on the
// outward side of the door only. Cutting the actual paving triangles at the
// sill keeps the road below the doorway, including on the sloping hillside.
function opening(door: Portal, source: Object3D, zone?: Object3D) {
  const { inside, outside, room } = door;
  const bridge = room === 4;
  const sin = Math.sin(outside.yaw), cos = Math.cos(outside.yaw);
  const sill = room === 7
    ? .31
    : room === 8
    ? 1.50
    : room === 3
    ? 1.27
    : bridge
    ? 1.29
    : 1.34;
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const point = new Vector3();
  const kinds: number[] = [];
  const halfWidth = bridge ? 19 : 120;
  const bounds = new Box3();

  function collect(mesh: Object3D) {
    if (!(mesh instanceof Mesh) || mesh instanceof InstancedMesh) return;
    const geometry: BufferGeometry = mesh.geometry;
    const { position, color, leaf } = geometry.attributes;
    const index = geometry.index;
    if (!index || !color) return;
    if (geometry.boundingBox) {
      bounds.copy(geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
      const dx = (bounds.max.x + bounds.min.x) * .5 - outside.x;
      const dz = (bounds.max.z + bounds.min.z) * .5 - outside.z;
      const w = (bounds.max.x - bounds.min.x) * .5;
      const d = (bounds.max.z - bounds.min.z) * .5;
      if (
        Math.abs(dx * cos - dz * sin) >
          halfWidth + w * Math.abs(cos) + d * Math.abs(sin) ||
        Math.abs(dx * sin + dz * cos - 72.5) >
          72.5 + w * Math.abs(sin) + d * Math.abs(cos)
      ) return;
    }
    const count = position.count;
    const side = new Float32Array(count), depth = new Float32Array(count);
    const height = new Float32Array(count), mapped = new Int32Array(count);
    for (let i = 0; i < count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      const x = point.x - outside.x, z = point.z - outside.z;
      // Local +Z faces the courtyard, +X is to the left of the viewer.
      side[i] = x * cos - z * sin;
      depth[i] = x * sin + z * cos;
      height[i] = point.y - outside.y;
    }
    function vertex(a: number) {
      if (!mapped[a]) {
        positions.push(side[a], height[a], depth[a]);
        colors.push(color.getX(a), color.getY(a), color.getZ(a));
        // Discard outdoor LOD offsets; the cropped yard has no close
        // instances to cover the gaps left by a shrinking base canopy.
        let kind = leaf?.getX(a) ?? 0;
        if (leaf?.itemSize === 4 && leaf.getY(a) > 0) kind %= 16;
        kinds.push(kind <= 5 ? kind : 0);
        mapped[a] = positions.length / 3;
      }
      return mapped[a] - 1;
    }
    // Clip only the boundary triangles. Most of the view keeps its indexed
    // vertices. Coordinates and paint are interpolated on the same edges.
    let polygon: number[] = [], clipped: number[] = [];
    function clip(axis: number, sign: number, limit: number) {
      clipped.length = 0;
      let a = polygon.at(-1)!;
      for (const b of polygon) {
        const da = sign * positions[3 * a + axis] + limit;
        const db = sign * positions[3 * b + axis] + limit;
        if (da * db < 0) {
          const u = da / (da - db);
          clipped.push(positions.length / 3);
          kinds.push(kinds[u < .5 ? a : b]);
          for (let j = 0; j < 3; j++) {
            const i = 3 * a + j, k = 3 * b + j;
            positions.push(positions[i] + (positions[k] - positions[i]) * u);
            colors.push(colors[i] + (colors[k] - colors[i]) * u);
          }
        }
        if (db >= 0) clipped.push(b);
        a = b;
      }
      const temp = polygon;
      polygon = clipped;
      clipped = temp;
    }
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
      const low = Math.min(depth[a], depth[b], depth[c]);
      if (low > 145 || Math.max(depth[a], depth[b], depth[c]) <= 0) continue;
      const left = Math.min(side[a], side[b], side[c]);
      const right = Math.max(side[a], side[b], side[c]);
      if (left > halfWidth || right < -halfWidth) continue;
      // Each end of the skybridge has its own ground level and two exits.
      // Do not extend either yard through the connector or the opposite wing.
      if (low >= 0 && left >= -halfWidth && right <= halfWidth) {
        indices.push(vertex(a), vertex(b), vertex(c));
        continue;
      }
      polygon.length = 0;
      polygon.push(vertex(a), vertex(b), vertex(c));
      if (low < 0) clip(2, 1, 0);
      if (left < -halfWidth) clip(0, 1, halfWidth);
      if (right > halfWidth) clip(0, -1, halfWidth);
      for (let j = 2; j < polygon.length; j++) {
        indices.push(polygon[0], polygon[j - 1], polygon[j]);
      }
    }
  }
  // Reuse resident masonry and trees. Do not clone animated instances,
  // keep the outdoor VAOs alive, or fetch another zone for a room visit.
  const detail = zone?.children.find((child) =>
    child.name.startsWith("detail_")
  );
  for (const node of source.children) {
    if (detail && node.name === "zone_" + detail.name.slice(7)) continue;
    node.traverse(collect);
  }
  detail?.traverse(collect);
  if (bridge && zone) {
    for (const item of zone.children) {
      if (item.name.startsWith("parking_court_")) collect(item);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setAttribute("leaf", new Uint8BufferAttribute(kinds, 1));
  geometry.setIndex(indices);
  // Exclude unused vertices outside the cut from the visibility bounds.
  bounds.makeEmpty();
  for (const i of indices) {
    bounds.expandByPoint(point.fromArray(positions, 3 * i));
  }
  geometry.boundingSphere = bounds.getBoundingSphere(new Sphere());
  const pane = new Mesh(
    geometry,
    new MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      side: DoubleSide,
    }),
  );
  pane.rotation.y = inside.yaw + Math.PI;
  pane.position.set(
    inside.x - sill * Math.sin(inside.yaw),
    inside.y - .015,
    inside.z - sill * Math.cos(inside.yaw),
  );
  pane.material.userData.campusFrame = new Matrix4().makeRotationY(outside.yaw)
    .setPosition(outside.x, outside.y, outside.z);
  return pane;
}

export function doorwayView(door: Portal, base: Object3D, zone?: Object3D) {
  const yard = new Group();
  yard.name = "dezhong-yard";
  const exits = door.room === 4 ? portals.filter((p) => p.room === 4) : [door];
  for (const exit of exits) yard.add(opening(exit, base, zone));
  return yard;
}
