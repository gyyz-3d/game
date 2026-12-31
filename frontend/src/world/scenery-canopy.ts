import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";
import { coreTag } from "./scenery-tree-lod";

// Mid-distance billows follow the same rising leader and low, spreading
// skirt as the close model. The core doubles as a shadow caster.
export function canopy() {
  const pos: number[] = [],
    norm: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    coverage: number[] = [],
    indices: number[] = [];
  function point(
    p: Vector3,
    shade: number,
    cover: number,
    n = p,
    u = 0,
    v = 0,
  ) {
    uv.push(u, v);
    pos.push(p.x, p.y * .5, p.z);
    // Faces within a spray share a canopy normal. A slight upward bias
    // keeps the lower leaves readable from the foot of the tree.
    norm.push(n.x, n.y * 1.2 + .24, n.z);
    colors.push(shade, shade, shade);
    coverage.push(cover);
  }
  // Staggered rings make a closed clump with a
  // soft normal at every corner and two offset peaks. Branches overlap in
  // the shaded heart, but leave gaps between the sunlit tips.
  let core = true;
  function cluster(
    angle: number,
    elevation: number,
    distance: number,
    radius: number,
    sides: number,
  ) {
    const center = new Vector3(
      Math.cos(angle) * distance,
      elevation,
      Math.sin(angle) * distance,
    );
    const start = coverage.length;
    const light = .99 + elevation * .23 + .105 * Math.sin(3 * angle);
    function bud(x: number, y: number, z: number, shade: number) {
      const n = new Vector3(x, y, z);
      const p = center.clone().addScaledVector(n, radius);
      point(
        p,
        light * shade,
        core ? coreTag : 1.25,
        n.addScaledVector(center, .87).normalize(),
      );
    }
    bud(.13, -.81, .09, .68);
    bud(-.21, .96, -.15, 1.34);
    for (let i = 0; i < sides; i++) {
      const a = angle + 2 * Math.PI * i / sides;
      const y = .117 * Math.sin(angle + 3.71 * i);
      const width = .94 + .075 * Math.cos(a * 3.4);
      const b = a + 2.8 / sides;
      bud(Math.cos(a) * width, y - .39, Math.sin(a) * width, .87 + .56 * y);
      bud(Math.cos(b) * width, .34 - y, Math.sin(b) * width, 1.08 - .61 * y);
      const p = start + 2 + i * 2, q = start + 2 + (i + 1) % sides * 2;
      indices.push(
        start,
        p,
        q,
        p + 1,
        start + 1,
        q + 1,
        p,
        p + 1,
        q,
        q,
        p + 1,
        q + 1,
      );
    }
  }
  cluster(.41, .085, .039, .863, 6);
  const distant = indices.length;
  core = false;
  cluster(3.11, .466, .248, .475, 4);
  cluster(1.38, -.091, .544, .451, 4);
  cluster(3.61, -.12, .571, .464, 4);
  cluster(5.82, -.18, .537, .473, 4);

  // Five small fans soften the rim at walking distance. Faces point
  // outwards, with the shared noise cutout breaking their outer edges.
  for (let i = 0; i < 5; i++) {
    const a = i * 2.39996 + .44;
    const n = new Vector3(Math.cos(a), 0, Math.sin(a));
    const side = new Vector3(-n.z, 0, n.x);
    const center = n.clone().multiplyScalar(.78);
    center.y = .36 * Math.cos(a * 2);
    const h = coverage.length;
    for (const y of [1, -1]) {
      for (const x of [-1, 1]) {
        const p = center.clone().addScaledVector(side, x * .33).addScaledVector(
          n,
          -y * .17,
        );
        p.y += y * .33;
        point(p, 1 + y * .12, 1, n, x, -y);
      }
    }
    indices.push(h, h + 1, h + 2, h + 2, h + 1, h + 3);
  }
  // Only a central crown gets a fork. Satellite sprays sit on the existing
  // branches of the source model, retaining their authored clearances.
  for (let i = 0; i < 3; i++) {
    const x = Math.cos(i * 2.4), z = Math.sin(i * 2.4), h = coverage.length;
    for (let k = 0; k < 3; k++) {
      const a = k * 2 * Math.PI / 3, c = Math.cos(a), s = Math.sin(a);
      point(new Vector3(.055 * c, -1.04, .055 * s), 1, -1);
      point(
        new Vector3(.64 * x + .018 * c, -.35 + i * .058, .64 * z + .018 * s),
        1,
        -1,
      );
      const p = h + k * 2, q = h + (k + 1) % 3 * 2;
      indices.push(p, p + 1, q, q, p + 1, q + 1);
    }
  }
  const medium = indices.length;

  const template = new BufferGeometry();
  template.setIndex(indices);
  template.setAttribute("position", new Float32BufferAttribute(pos, 3));
  template.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  template.setAttribute("normal", new Float32BufferAttribute(norm, 3));
  template.setAttribute("color", new Float32BufferAttribute(colors, 3));
  template.setAttribute("coverage", new Float32BufferAttribute(coverage, 1));
  return { template, distant, medium };
}
