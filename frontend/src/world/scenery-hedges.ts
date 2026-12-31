import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Matrix4,
  Vector3,
} from "three";
import { teaching } from "./collision-footprints";
import { courtAngle } from "./parking-layout";
import type { Plant } from "./scenery-plants";

// architecture/courts.py puts a pair of clipped hedges on the raised
// lawns in each courtyard. The grass hides the box below y = 0.42.
const width = 1.8, length = 6.53, top = 1.035, height = top - .42;
const edgeX = width / 2 + .09, edgeZ = length / 2 + .09;
export const hedgeTint = new Color(0x617f48);
export const courtHedges: Plant[] = teaching.flatMap(([x, z]) =>
  [-1, 1].map((side) => {
    const matrix = new Matrix4().makeRotationY(-courtAngle);
    const center = new Vector3(side * 11.3, top, 19.57)
      .applyMatrix4(matrix).add(new Vector3(x, 0, z));
    if (side > 0) matrix.makeRotationY(Math.PI - courtAngle);
    return {
      center,
      matrix: matrix.setPosition(center),
      color: hedgeTint,
      kind: 1,
      shape: 0 as const,
    };
  })
);

// Fit overlapping, outward-facing sprays to the top and four exposed
// faces. The original solid remains the dark interior and shadow caster.
export function hedgeGeometry(
  high = true,
  extraVertices = 0,
  extraIndices = 0,
  court = true,
) {
  // One quad per cell. Write directly into the final buffers to avoid
  // temporary JS arrays and per-vertex vectors on each courtyard entry.
  const cells = (span: number) =>
    court ? Math.ceil(span / (high ? .16 : .26)) : 0;
  const x = cells(width), y = cells(height), z = cells(length);
  const quads = x * z + 2 * y * (x + z);
  const vertices = quads * 4 + extraVertices;
  const xyz = new BufferAttribute(new Float32Array(vertices * 3), 3);
  const normals = new BufferAttribute(new Float32Array(vertices * 3), 3);
  const colors = new BufferAttribute(new Float32Array(vertices * 3), 3);
  const uv = new BufferAttribute(new Float32Array(vertices * 2), 2);
  const tiles = new BufferAttribute(new Float32Array(vertices), 1);
  const triangles = new Uint16Array(quads * 6 + extraIndices);
  const p = new Vector3();
  let vertex = 0, index = 0;
  let seed = 715;
  function random() {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0;
    return (seed >>> 0) / 4294967296;
  }
  function face(normal: Vector3, span: number, depth: number) {
    const lid = normal.y === 1;
    const along = lid
      ? new Vector3(0, 0, 1)
      : new Vector3(normal.z, 0, -normal.x);
    const up = normal.clone().cross(along);
    const origin = lid ? new Vector3() : normal.clone()
      .multiplyScalar((normal.x ? width : length) * .5);
    const cols = cells(span), rows = cells(depth);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const x = ((i + .21 + random() * .58) / cols - .5) * span;
        const y = ((j + .26 + random() * .48) / rows - (lid ? .5 : 1)) * depth;
        const a = (random() - .5) * (lid ? 6.28 : 1.31);
        const c = Math.cos(a), s = Math.sin(a);
        // A few upright leaves interrupt the clipped outline. Their
        // petioles grow through the outer sprays, including at corners.
        const blade = high && random() < .093;
        const tip = blade ? .119 : .052 + random() * .059;
        const radius = blade
          ? .047 + random() * .04
          : (high ? .196 : .28) + random() * .068;
        const tone = .90 + random() * .32 + (lid ? .08 : .43 * y) +
          .093 * Math.sin(x * 3.26 + y * 1.53);
        const tile = !high ? 1 : random() < .78 ? 2 : 3;
        const first = vertex;
        for (let v = -1; v <= 1; v += 2) {
          for (let u = -1; u <= 1; u += 2) {
            p.copy(origin)
              .addScaledVector(
                along,
                x + radius * (c * u * (blade ? .51 : 1) - s * v),
              )
              .addScaledVector(
                up,
                y + radius * (s * u * (blade ? .51 : 1) + c * v),
              )
              .addScaledVector(normal, v > 0 ? tip : .005);
            // Keep the fringe on the turf, including the corners.
            xyz.setXYZ(
              vertex,
              Math.max(-edgeX, Math.min(edgeX, p.x)),
              Math.max(-height, Math.min(.12, p.y)),
              Math.max(-edgeZ, Math.min(edgeZ, p.z)),
            );
            normals.setXYZ(
              vertex,
              normal.x + .19 * s,
              normal.y + .25 + v * .16,
              normal.z + .19 * c,
            );
            const light = tone * (1 + .27 * v);
            colors.setXYZ(
              vertex,
              light * (1 + .075 * v),
              light,
              light * (1 - .071 * v),
            );
            uv.setXY(vertex, u, blade ? v + 4 : v);
            tiles.setX(vertex++, tile);
          }
        }
        triangles[index++] = first;
        triangles[index++] = first + 1;
        triangles[index++] = first + 2;
        triangles[index++] = first + 1;
        triangles[index++] = first + 3;
        triangles[index++] = first + 2;
      }
    }
  }
  face(new Vector3(0, 1, 0), length, width);
  for (const side of [-1, 1]) {
    face(new Vector3(side, 0, 0), length, height);
    face(new Vector3(0, 0, side), width, height);
  }
  return new BufferGeometry()
    .setIndex(new BufferAttribute(triangles, 1))
    .setAttribute("position", xyz)
    .setAttribute("normal", normals)
    .setAttribute("color", colors)
    .setAttribute("uv", uv)
    .setAttribute("coverage", tiles);
}
