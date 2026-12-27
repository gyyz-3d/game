import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";

// Branch clusters share a single index buffer. Shortening the draw range
// drops the folded terminal sprays first, then the side shoots and fork.
export function canopy() {
  const pos: number[] = [],
    norm: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    coverage: number[] = [],
    indices: number[] = [];
  function point(p: Vector3, shade: number, cover: number, u = 0, v = 0) {
    uv.push(u, v);
    pos.push(p.x, p.y * .5, p.z);
    // Faces within a spray share a canopy normal. A slight upward bias
    // keeps the lower leaves readable from the foot of the tree.
    norm.push(p.x, p.y * 1.35 + .23, p.z);
    colors.push(shade, shade, shade);
    coverage.push(cover);
  }
  const axis = new Vector3(0, 1, 0);
  function frame(i: number, count: number) {
    const a = i * 2.399963 + count;
    const y = 1 - 2 * (i + .5) / count;
    const r = Math.sqrt(1 - y * y);
    const n = new Vector3(r * Math.cos(a), y, r * Math.sin(a));
    const u = axis.clone().cross(n).normalize().applyAxisAngle(n, a * 2.6);
    return { n, u, v: n.clone().cross(u) };
  }

  // The broad sprays overlap around a dark inner mass. Separate pitches,
  // widths and shades avoid facets meeting along the original polygon edges.
  function whorl(count: number, radius: number, width: number) {
    for (let i = 0; i < count; i++) {
      const { n, u, v } = frame(i, count);
      const h = coverage.length, a = i * 3.8 + count;
      const shade = .98 + .26 * n.y + .15 * Math.sin(a);
      const axis = n.clone().multiplyScalar(radius + .083 * Math.cos(i * 7));
      point(axis.clone().addScaledVector(n, .26), shade * 1.12, 1);
      for (let k = 0; k < 4; k++) {
        const angle = Math.PI * .5 * k;
        const x = Math.cos(angle), y = Math.sin(angle);
        const size = width * (1 + .155 * Math.cos(k * 2.6 + a));
        const tip = axis.clone().addScaledVector(u, x * size).addScaledVector(
          v,
          y * size,
        )
          .addScaledVector(n, -.164 + .095 * Math.sin(i * 7 + k * 4.1));
        // A full UV square on the four corners keeps every cutout edge
        // in the transparent part of the tile, even on the underside.
        point(
          tip,
          shade * (.88 + .19 * Math.cos(i * 3 + k)),
          .025,
          x - y,
          x + y,
        );
        indices.push(h, h + k + 1, h + (k + 1) % 4 + 1);
      }
    }
  }
  whorl(6, .55, .95);
  const distant = indices.length;
  whorl(10, .69, .695);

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

  // Short leafy shoots sweep up and fold over their midribs. Every spray
  // grows from inside the crown and can be seen edge-on or from below.
  const tips = 57;
  for (let i = 0; i < tips; i++) {
    const { n, u, v } = frame(i, tips);
    const h = coverage.length, a = i * 4.21;
    const shade = 1.01 + .27 * n.y + .26 * Math.cos(i * 5);
    const anchor = n.clone().multiplyScalar(.703 + .127 * Math.sin(a));
    const width = .325 + .08 * Math.cos(i * 7);
    const length = .437 + .128 * Math.sin(i * 11);
    const curl = .77 + .21 * Math.sin(a * .53);
    const slope = .255 * Math.cos(i * 3.2);
    for (let k = 0; k < 3; k++) {
      const t = k * .5;
      const mid = anchor.clone().addScaledVector(n, length * t).addScaledVector(
        v,
        .47 * (t - .5),
      )
        .addScaledVector(u, slope * t);
      mid.y -= t * t * .165;
      for (const side of [-1, 1]) {
        const p = mid.clone().addScaledVector(u, side * width)
          .addScaledVector(n, .085 * Math.sin(side * curl + k));
        point(p, shade * (.66 + .47 * t + .091 * side), 1, side, 2 * t - 1);
      }
      if (k) {
        const j = h + 2 * k;
        indices.push(j - 2, j - 1, j, j, j - 1, j + 1);
      }
    }
  }
  const template = new BufferGeometry();
  template.setIndex(indices);
  template.setAttribute("position", new Float32BufferAttribute(pos, 3));
  template.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  template.setAttribute("normal", new Float32BufferAttribute(norm, 3));
  template.setAttribute("color", new Float32BufferAttribute(colors, 3));
  template.setAttribute("coverage", new Float32BufferAttribute(coverage, 1));
  return { template, distant, medium, full: indices.length };
}
