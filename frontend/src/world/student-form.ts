import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  type MeshBasicMaterial,
  type MeshLambertMaterial,
  Vector3,
} from "three";
import type { Vec3 } from "./types";
export type Section = [
  y: number,
  rx: number,
  rz: number,
  z?: number,
  x?: number,
  rise?: number,
];

// Build one indexed skin per rigid body segment. Curved sections shape the
// silhouette and coloured seams; a moving elbow costs only one matrix update.
export class Form {
  private positions: number[] = [];
  private colours: number[] = [];
  private triangles: number[] = [];
  private colour = new Color();
  private faceCount = 0;

  // Record the curved skin before adding ears and fringe. UVs survive the
  // room crowd's matrix bake, including the different seated head height.
  markFace() {
    this.faceCount = this.positions.length / 3;
  }

  private point(x: number, y: number, z: number) {
    this.positions.push(x, y, z);
    this.colours.push(this.colour.r, this.colour.g, this.colour.b);
  }

  loft(rgb: number, rows: Section[], sides = 12) {
    this.colour.setHex(rgb);
    let hasRing = false;
    for (const [y, rx, rz, z = 0, x = 0, rise = 0] of rows) {
      const start = this.positions.length / 3;
      for (let i = 0; i < sides; i++) {
        const angle = i * 2 * Math.PI / sides;
        const u = Math.sin(angle), v = Math.cos(angle);
        this.point(x + rx * u, y + rise * Math.abs(u), z - rz * v);
        if (!hasRing) continue;
        const a = start + i, b = start + (i + 1) % sides;
        this.triangles.push(a - sides, a, b - sides, b - sides, a, b);
      }
      hasRing = true;
    }
  }

  patch(rgb: number, ...points: Vec3[]) {
    const base = this.positions.length / 3;
    this.colour.setHex(rgb);
    for (const p of points) this.point(...p);
    for (let i = 2; i < points.length; i++) {
      this.triangles.push(base, base + i - 1, base + i);
    }
  }

  oval(
    rgb: number,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    sides = 8,
  ) {
    this.loft(rgb, [
      [y - ry, 0, 0, z, x],
      [y - .58 * ry, .81 * rx, .81 * rz, z, x],
      [y, rx, rz, z, x],
      [y + .58 * ry, .81 * rx, .81 * rz, z, x],
      [y + ry, 0, 0, z, x],
    ], sides);
  }

  // Rounded details (straps, piping, tail) share the parent segment's draw.
  strand(
    rgb: number,
    knots: [number, number, number, number, number?][],
    sides = 6,
  ) {
    const normal = new Vector3(),
      cross = new Vector3(),
      tangent = new Vector3();
    for (let j = 0; j < knots.length; j++) {
      const [x, y, z, r, tint = rgb] = knots[j];
      this.colour.setHex(tint);
      const a = knots[Math.max(j - 1, 0)],
        b = knots[Math.min(j + 1, knots.length - 1)];
      tangent.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      if (j === 0) {
        if (Math.abs(tangent.y) < .86) normal.set(0, 1, 0);
        else normal.set(0, 0, 1);
      }
      cross.crossVectors(tangent, normal).normalize();
      normal.crossVectors(cross, tangent);
      const start = this.positions.length / 3;
      for (let i = 0; i < sides; i++) {
        const angle = Math.PI * 2 * i / sides,
          u = Math.cos(angle) * r,
          v = Math.sin(angle) * r;
        this.point(
          x + u * normal.x + v * cross.x,
          y + u * normal.y + v * cross.y,
          z + u * normal.z + v * cross.z,
        );
        if (j === 0) continue;
        const k = start + i, next = start + (i + 1) % sides;
        this.triangles.push(k - sides, next - sides, k, next - sides, next, k);
      }
    }
  }

  geometry() {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(this.positions), 3),
    );
    geometry.setAttribute(
      "color",
      new BufferAttribute(new Float32Array(this.colours), 3),
    );
    geometry.setIndex(this.triangles);
    geometry.computeVertexNormals();
    return geometry;
  }

  mesh(material: MeshLambertMaterial | MeshBasicMaterial) {
    const geometry = this.geometry();
    const uv = new Int16Array(2 * this.positions.length / 3);
    for (let i = 0; i < this.faceCount; i++) {
      // Only the front hemisphere carries a portrait. Leave the back
      // unmarked, even where the hair ends above the nape.
      if (this.positions[3 * i + 2] >= 0) continue;
      uv[2 * i] = Math.round(this.positions[3 * i] * 100000);
      uv[2 * i + 1] = Math.round(this.positions[3 * i + 1] * 100000);
    }
    geometry.setAttribute("uv", new BufferAttribute(uv, 2));
    const mesh = new Mesh(geometry, material);
    mesh.receiveShadow = true;
    return mesh;
  }
}
