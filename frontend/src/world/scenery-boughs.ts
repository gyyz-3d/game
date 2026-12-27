import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";

// Several trees can share this layout. Their authored position, scale,
// palette and rotation still come from the original GLB crown.
export function boughs(hasMaples: boolean) {
  const pos: number[] = [],
    norm: number[] = [],
    uv: number[] = [],
    colors: number[] = [],
    cover: number[] = [],
    indices: number[] = [];
  function point(
    p: Vector3,
    normal: Vector3,
    weight: number,
    tag: number,
    u = 0,
    v = 0,
  ) {
    pos.push(p.x, p.y * .5, p.z);
    norm.push(normal.x, normal.y * 1.19 + .18, normal.z);
    colors.push(weight, weight, weight);
    cover.push(tag);
    uv.push(u, v);
  }
  const vertical = new Vector3(0, 1, 0);
  function arm(a: Vector3, b: Vector3, r: number) {
    const d = b.clone().sub(a).normalize();
    const u = d.clone().cross(vertical).normalize();
    const v = d.clone().cross(u);
    const k = cover.length;
    for (let i = 0; i < 3; i++) {
      const t = i * Math.PI * 2 / 3;
      const n = u.clone().multiplyScalar(Math.cos(t)).addScaledVector(
        v,
        Math.sin(t),
      );
      point(a.clone().addScaledVector(n, r), n, 1, -1);
      point(b.clone().addScaledVector(n, r * .54), n, 1, -1);
      const p = k + 2 * i, q = k + 2 * ((i + 1) % 3);
      indices.push(p, q, p + 1, q, q + 1, p + 1);
    }
  }
  // A twig follows a bent stem with splayed leaf pairs on both sides.
  // Split at the midrib and droop the tips. No camera-facing rotation.
  function shoot(
    start: Vector3,
    dir: Vector3,
    width: number,
    len: number,
    twist: number,
    tile: number,
  ) {
    const u = dir.clone().cross(vertical).normalize().applyAxisAngle(
      dir,
      twist,
    );
    const v = u.clone().cross(dir);
    const k = cover.length;
    const lum = .96 + .41 * dir.y + .19 * Math.cos(2.74 * twist);
    for (let i = 0; i <= 2; i++) {
      const t = i / 2;
      const mid = start.clone().addScaledVector(dir, t * len);
      mid.y += len * (.33 * t - .54 * t * t);
      for (let j = -1; j <= 1; j++) {
        const p = mid.clone().addScaledVector(u, width * j).addScaledVector(
          v,
          -Math.abs(j) * width * .32,
        );
        const n = mid.clone().addScaledVector(u, j * .17).normalize();
        point(p, n, lum * (.68 + .54 * t + .123 * j), tile, j, 2 * t - 1);
        if (i && j !== -1) {
          const d = k + i * 3 + j + 1;
          // The same bent twig is visible looking up and looking down.
          indices.push(
            d - 4,
            d - 3,
            d,
            d - 4,
            d,
            d - 1,
            d - 4,
            d,
            d - 3,
            d - 4,
            d - 1,
            d,
          );
        }
      }
    }
  }
  let sequence = 0;
  function cluster(
    count: number,
    radius: number,
    width: number,
    length: number,
  ) {
    for (let i = 0; i < count; i++) {
      const phase = i * 2.399963 + sequence * 1.538;
      const y = 1 - (i + .5) * 2 / count;
      const root = Math.sqrt(1 - y * y);
      const d = new Vector3(Math.cos(phase) * root, y, Math.sin(phase) * root);
      const r = radius + .076 * Math.sin(phase * 4.51);
      const start = d.clone().multiplyScalar(r);
      const side = d.clone().cross(vertical).normalize();
      start.addScaledVector(side, .117 * Math.cos(phase * 2.46));
      const bend = d.clone().addScaledVector(side, .43 * Math.sin(i * 7.91))
        .normalize();
      const l = length * (1 + .186 * Math.sin(i * 5.8));
      shoot(
        start,
        bend,
        width * (1 + .15 * Math.sin(phase * 2)),
        l,
        phase * 2.41,
        sequence === 0 ? 2 : 2 + i % 2,
      );
    }
    sequence++;
  }

  // The first short section is enough for a clipped shrub or satellite
  // crown. Only full trees carry a fork and an outer layer of finer sprays.
  cluster(11, .18, .462, .785);
  const tiny = indices.length;
  cluster(14, .341, .385, .66);
  const short = indices.length;
  for (let i = 0; i < 6; i++) {
    const a = i * 2.39;
    const base = new Vector3(0, -.917 + .131 * i, 0);
    const fork = new Vector3(
      Math.cos(a) * .285,
      -.337 + .104 * i,
      Math.sin(a) * .285,
    );
    arm(base, fork, .047);
    for (const s of [-1, 1]) {
      const tip = new Vector3(
        Math.cos(a + s * .416) * .59,
        -.161 + .139 * i,
        Math.sin(a + s * .416) * .59,
      );
      arm(fork, tip, .026);
    }
  }
  cluster(64, .556, .208, .456);
  function assemble() {
    const geometry = new BufferGeometry();
    geometry.setIndex(indices);
    geometry.setAttribute("position", new Float32BufferAttribute(pos, 3));
    geometry.setAttribute("normal", new Float32BufferAttribute(norm, 3));
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    geometry.setAttribute("coverage", new Float32BufferAttribute(cover, 1));
    return geometry;
  }
  const geometry = assemble(), full = indices.length;
  let stem: BufferGeometry | undefined;
  if (hasMaples) {
    // The six leaf fans shed in winter. Retain their tapered, bifurcating
    // shoots. The stem origin is the true joint of each authored crown.
    for (const array of [pos, norm, uv, cover, colors, indices]) {
      array.length = 0;
    }
    for (let i = 0; i < 6; i++) {
      const angle = i * 2.39996;
      const mid = new Vector3(
        Math.cos(angle) * .38,
        .14 + .43 * Math.cos(i * 5.7),
        Math.sin(angle) * .38,
      );
      const tip = new Vector3(
        Math.cos(angle + .25) * .77,
        .49 + .68 * Math.cos(i * 5.5),
        Math.sin(angle + .25) * .77,
      );
      arm(new Vector3(), mid, .025);
      arm(mid, tip, .016);
      for (const side of [-1, 1]) {
        const a = angle + side * .74;
        const bud = new Vector3(
          .29 * Math.cos(a),
          .42 + .13 * Math.sin(a * 3),
          .29 * Math.sin(a),
        );
        const start = side > 0 ? mid : tip;
        arm(start, bud.add(start), .008);
      }
    }
    stem = assemble();
  }
  return { geometry, short, tiny, full, stem };
}
