import { Color, Matrix4, type Mesh, Vector3 } from "three";
import type { Crown } from "./scenery-plants";

// Garden maples have six four-point sprays around each crown. Their
// serrations are separate triangles. Preserve the authored tip positions
// and autumn palette. Winter sheds only the leaves, retaining the wood.
export function mapleFan(
  mesh: Mesh,
  verts: number[],
  crowns: Crown[],
  pack: (verts: number[], middle: Vector3, size: number, kind: number) => void,
) {
  const { position, color } = mesh.geometry.attributes;
  const center = new Vector3(), point = new Vector3();
  let bright = verts[0];
  for (const i of verts) {
    center.add(point.fromBufferAttribute(position, i));
    if (color.getX(i) > color.getX(bright)) bright = i;
  }
  center.divideScalar(verts.length);
  pack(verts, center, 4, 3);
  if (verts.length < 4) return;
  const spray = verts.length === 4;
  center.applyMatrix4(mesh.matrixWorld);
  if (!spray) {
    // Mesh.crown's upper tip sits 16% of the radius left of the joint.
    const apex = verts.reduce((a, b) =>
      position.getY(a) > position.getY(b) ? a : b
    );
    center.fromBufferAttribute(position, apex).applyMatrix4(
      mesh.matrixWorld,
    );
    center.x += .72 * .16;
    center.y -= .76 * .5;
  }
  const matrix = new Matrix4().makeRotationY(center.x * 15 + center.z * 17)
    .scale(spray ? new Vector3(.55, .58, .48) : new Vector3(.84, .85, .85))
    .setPosition(center);
  crowns.push({
    center,
    matrix,
    kind: 3,
    size: 0,
    shape: spray ? 0 : 1,
    ridge: false,
    mapleTip: true,
    color: new Color().fromBufferAttribute(color, bright),
  });
}

// A central fan in the authored model is deliberately offset from its arm
// by up to 33 cm. Find the actual five-sided tip so bare shoots never float
// when the leaves have fallen. Side fans already sit on their branch ends.
export function mapleJoint(mesh: Mesh, ring: number[], buds: Crown[]) {
  const { position } = mesh.geometry.attributes;
  const tip = new Vector3(), v = new Vector3();
  ring.sort((a, b) => position.getY(b) - position.getY(a));
  for (let i = 0; i < 5; i++) tip.add(v.fromBufferAttribute(position, ring[i]));
  tip.divideScalar(5).applyMatrix4(mesh.matrixWorld);
  for (const bud of buds) {
    if (
      !bud.mapleTip || !bud.shape || Math.abs(bud.center.y - tip.y) > .01 ||
      bud.center.distanceToSquared(tip) > .34 * .34
    ) continue;
    bud.matrix.setPosition(tip);
    break;
  }
}
