import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";
import { forkLayer, skirtLayer } from "./scenery-tree-lod";

// Several trees can share this layout. Their authored position, scale,
// palette and rotation still come from the original GLB crown.
export function boughs(hasMaples: boolean) {
  const pos: number[] = [],
    norm: number[] = [],
    uv: number[] = [],
    colors: number[] = [],
    cover: number[] = [],
    indices: number[] = [];
  let layer = 0;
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
    // Cool shaded growth and warmer tips share the tree's seasonal tint.
    const warmth = tag >= 2 ? .128 * (v < -2 ? v + 4 : v) : 0;
    colors.push(weight * (1 + warmth), weight, weight * (1 - warmth));
    cover.push(tag < 0 ? tag : tag + layer);
    uv.push(u, v);
  }
  const vertical = new Vector3(0, 1, 0);
  const across = new Vector3(1, 0, 0);
  function arm(a: Vector3, b: Vector3, r: number, sides = 5, startRadius = r) {
    const d = b.clone().sub(a).normalize();
    const u = d.clone().cross(Math.abs(d.y) > .99 ? across : vertical)
      .normalize();
    const v = d.clone().cross(u);
    const k = cover.length;
    // Duplicate the seam at U = +1. Reusing U = -1 stretches the entire
    // bark pattern backwards across the last face of each branch.
    for (let i = 0; i <= sides; i++) {
      const t = (i % sides) * Math.PI * 2 / sides;
      const n = u.clone().multiplyScalar(Math.cos(t)).addScaledVector(
        v,
        Math.sin(t),
      );
      const arc = 2 * i / sides - 1;
      point(a.clone().addScaledVector(n, startRadius), n, 1, -3, arc, -1);
      point(b.clone().addScaledVector(n, r * .68), n, 1, -3, arc, 1);
      if (i === sides) break;
      const p = k + 2 * i, q = p + 2;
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
    blade = false,
  ) {
    const u = dir.clone().cross(vertical).normalize().applyAxisAngle(
      dir,
      twist,
    );
    const v = u.clone().cross(dir);
    const k = cover.length;
    const lum = .99 + .31 * dir.y + .17 * Math.cos(2.74 * twist);
    for (let i = 0; i <= 2; i++) {
      const t = i / 2;
      const mid = start.clone().addScaledVector(dir, t * len);
      mid.y += len * (.30 * t - .41 * t * t);
      for (let j = -1; j <= 1; j++) {
        const p = mid.clone().addScaledVector(u, width * j).addScaledVector(
          v,
          -Math.abs(j) * width * (blade ? .47 : .32),
        );
        const n = mid.clone().addScaledVector(u, j * (blade ? .43 : .22))
          .addScaledVector(v, (blade ? .68 : .17) * (t - .5)).normalize();
        point(p, n, lum * (.59 + .68 * t + .11 * j), tile, j, 2 * t - 1);
        // Keep the seasonal tint independent of the atlas row selector.
        if (blade) uv[uv.length - 1] += 4;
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

  // Build the crown from closed, asymmetric tufts. Their lower surfaces
  // curve back into the canopy, so the view up through the branches never
  // sees the back of a large card. The lowest UV row selects the painted
  // surface. Other rows select small edge sprigs and individual leaves.
  function tuft(
    center: Vector3,
    r: number,
    phase: number,
    shade: number,
    sides = 7,
    rings = 3,
  ) {
    const h = r * (.816 + .126 * Math.sin(phase));
    const start = cover.length;
    function surface(n: Vector3) {
      const span = 1 + .118 * Math.cos(phase + 4 * n.x - 2 * n.z) +
        .061 * Math.sin(7 * n.z + phase);
      const p = center.clone().add(
        new Vector3(
          r * span * (n.x + .19 * n.y),
          h * (n.y + .115 * n.x - .08 * n.z),
          r * span * (.92 * n.z + .13 * n.x),
        ),
      );
      const normal = n.clone().addScaledVector(center, .82).normalize();
      const tint = shade * (.98 + .29 * n.y + .17 * p.y + .121 * n.x);
      point(p, normal, tint, 2, 0, -4 + n.y);
    }
    surface(new Vector3(0, -1, 0));
    for (let j = 0; j < rings; j++) {
      const lat = Math.PI * ((j + 1) / (rings + 1) - .5);
      for (let i = 0; i < sides; i++) {
        const a = 2 * Math.PI * (i + (j % 2) * .32) / sides + phase;
        surface(
          new Vector3(
            Math.cos(a) * Math.cos(lat),
            Math.sin(lat),
            Math.sin(a) * Math.cos(lat),
          ),
        );
        const v = start + 1 + j * sides + i,
          w = start + 1 + j * sides + (i + 1) % sides;
        if (!j) indices.push(start, v, w);
        else indices.push(v - sides, v, w, w, w - sides, v - sides);
        if (j === rings - 1) indices.push(v, start + 1 + rings * sides, w);
      }
    }
    surface(new Vector3(0, 1, 0));
  }
  function radial(angle: number, y: number) {
    const r = Math.sqrt(1 - y * y);
    return new Vector3(r * Math.cos(angle), y, r * Math.sin(angle));
  }

  // A small central tuft, its lit summit and the low skirt are enough
  // for a shrub. Keep the shadow prefix on the central volume alone.
  tuft(new Vector3(0, .028, 0), .553, 1.77, .79, 6, 2);
  tuft(new Vector3(-.07, .47, -.11), .485, 3.56, 1.18, 6, 2);
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * .4 + .184 * Math.cos(4.3 * i);
    const axis = radial(a, -.17 + .24 * Math.sin(a * 2));
    const center = axis.clone().multiplyScalar(.515);
    tuft(
      center,
      .37 + .071 * Math.cos(3 * a),
      a,
      .97 + .129 * Math.cos(a),
      6,
      2,
    );
    const tail = center.clone().addScaledVector(axis, .126);
    tail.y -= .146;
    const drop = axis.clone();
    drop.y -= .76;
    shoot(tail, drop.normalize(), .161, .39, a + .42, 2);
  }
  const tiny = indices.length;
  layer = skirtLayer;
  for (let i = 0; i < 7; i++) {
    const a = i * 2.399963 + .43;
    const axis = radial(a, (i % 2 ? .49 : -.4) + .106 * Math.sin(a));
    const center = axis.clone().multiplyScalar(.656);
    tuft(
      center,
      .294 + .053 * Math.cos(2 * a),
      a,
      1.11 + .145 * Math.sin(3 * a),
      7,
      2,
    );
    const tail = center.clone().addScaledVector(axis, .136);
    shoot(tail, axis, .143, .345, 2.3 * a, 3);
  }
  const short = indices.length;
  layer = forkLayer;

  // Deep forks grow outward before turning back up into the foliage.
  // Only main trees have a leader. Satellite tufts keep their GLB joints.
  const foot = new Vector3(0, -1.03, 0);
  const knee = new Vector3(.046, -.57, -.028);
  const leader = new Vector3(-.064, .17, .049);
  // Start inside the tapered shaft. A full-width ring here leaves a
  // horizontal ledge where the narrower forest trunk enters the fork.
  arm(foot, knee, .094, 8, .041);
  arm(knee, leader, .068, 7);
  for (let i = 0; i < 8; i++) {
    const a = i * 2.399963 + .18;
    const base = i < 4
      ? foot.clone().lerp(knee, .29 + i * .19)
      : knee.clone().lerp(leader, (i - 4) * .22);
    const y = -.444 + .149 * i + .071 * Math.cos(3.1 * a);
    const joint = radial(a, y).multiplyScalar(.37);
    joint.y -= .225 + .038 * Math.sin(a);
    arm(base, joint, .054, 6);
    for (const side of [-1, 1]) {
      const phase = a + side * (.36 + .09 * Math.sin(a * 4));
      const axis = radial(phase, y + .096 * side);
      const tip = axis.clone().multiplyScalar(
        .735 + .059 * Math.cos(phase * 7),
      );
      // A short elbow grows out from the fork, then turns up into
      // the light. Unequal bends prevent paired mirror-image branches.
      const elbow = joint.clone().lerp(tip, .52);
      elbow.y -= .105 + .052 * Math.sin(phase);
      elbow.x += .027 * side;
      arm(joint, elbow, .034);
      arm(elbow, tip, .024, 4);
      const radius = .233 + .055 * Math.sin(phase * 5);
      tuft(tip, radius, phase, 1.09 + .15 * Math.sin(phase * 3));
      const low = tip.clone().addScaledVector(axis, .047);
      low.y -= radius * .51;
      const drop = axis.clone().addScaledVector(vertical, -1.38).normalize();
      shoot(low, drop, .147, .31, phase, 2);
      const across = axis.clone().cross(vertical).normalize();
      for (let j = -1; j <= 1; j++) {
        const dir = axis.clone().addScaledVector(across, j * .69);
        dir.y += .24 * Math.sin(phase + j * 2.3);
        dir.normalize();
        const length = radius * (1.36 + .132 * Math.sin(phase * 4 + j));
        const roll = phase + j * 1.67;
        const bud = tip.clone().addScaledVector(dir, radius * .55);
        shoot(bud, dir, length * .405, length, roll, 2 + (i & 1));
        // Distinct blades break the backlit edge without projecting
        // a broad fan through the neighbouring branch.
        if (j !== 0) continue;
        const tail = bud.clone().addScaledVector(dir, .61 * length);
        tail.y += .011 * length;
        const out = dir.clone().addScaledVector(across, side * .84);
        out.y -= .29;
        const size = .114 + .023 * Math.sin(roll * 1.43);
        shoot(
          tail,
          out.normalize(),
          size * .395,
          size,
          roll + .86,
          2 + (i & 1),
          true,
        );
      }
    }
  }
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
