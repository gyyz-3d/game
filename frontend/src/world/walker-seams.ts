import { BufferAttribute, type BufferGeometry } from "three";

// The two LODs contain overlapping, individually capped solids. Join the
// moving sections once at wardrobe load. All poses then share one surface,
// including the inside of the elbow and the inseam of the trousers.
export function stitch(geometry: BufferGeometry, outfit: number) {
  const { position, color, uv, normal } = geometry.attributes;
  const index = geometry.index;
  if (!index || !uv) return;
  const positions: number[] = [], normals: number[] = [], tags: number[] = [];
  const colours: number[] = [], triangles: number[] = [];
  const retained = new Map<number, number>();
  const copy = (i: number) => {
    const old = retained.get(i);
    if (old !== undefined) return old;
    const next = tags.length / 2;
    retained.set(i, next);
    positions.push(position.getX(i), position.getY(i), position.getZ(i));
    normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
    tags.push(uv.getX(i), uv.getY(i));
    for (let c = 0; c < 4; c++) {
      colours.push(Math.round(255 * color.getComponent(i, c)));
    }
    return next;
  };
  const skin = outfit === 3 || outfit >= 7;
  // Boundary loops in the 4.2 pattern, millimetres from the ground.
  const upper = outfit === 8 ? 1203 : skin ? 1114 : outfit === 6 ? 1138 : 1131;
  const lower = outfit === 3
    ? 996
    : outfit === 6
    ? 959
    : outfit >= 7
    ? 979
    : 977;
  const height = (i: number) => Math.round(position.getY(i) * 1000);
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    const joint = uv.getX(a);
    // A solid cap spanning the entire waistband cuts straight through
    // the legs when only one knee is raised. Keep the bands, open the hem.
    if (
      joint === 1 && outfit && Math.max(height(a), height(b), height(c)) < 950
    ) {
      const cap = normal.getY(a) < -.95 && normal.getY(b) < -.95 &&
        normal.getY(c) < -.95;
      const rib = height(a) === height(b) && height(a) === height(c) &&
        Math.abs(normal.getY(a)) > .5 && Math.abs(normal.getY(b)) > .5 &&
        Math.abs(normal.getY(c)) > .5;
      if (cap || rib) continue;
    }
    if (joint !== 1) {
      // Trim supplies shoes and hands. The detached leg stripes are
      // woven directly into the trouser surface in walker-finish.
      if (!outfit || joint < 9) continue;
      if (
        joint % 2
          ? Math.min(height(a), height(b), height(c)) < upper
          : Math.max(height(a), height(b), height(c)) > lower
      ) continue;
    }
    triangles.push(copy(a), copy(b), copy(c));
  }

  const start = triangles.length;
  const vertex = (joint: number, x: number, y: number, z: number) => {
    const id = tags.length / 2;
    positions.push(x * .001, y * .001, z * .001);
    tags.push(joint, !outfit ? 4 : skin ? 5 : 1);
    normals.push(0, 0, 0);
    if (!outfit) colours.push(132, 3, 9, 255);
    else if (skin) colours.push(188, 91, 49, 255);
    else colours.push(166, 2, 10, 255);
    return id;
  };
  // Both loops run counterclockwise in XZ. March along the closer
  // subdivision first (the original forearm has 18 sides, the sleeve 20).
  const join = (a: number[], b: number[], side: number) => {
    let i = 0, j = 0;
    while (i < a.length || j < b.length) {
      const x = a[i % a.length], y = b[j % b.length];
      const z = (i + 1) * b.length <= (j + 1) * a.length
        ? a[++i % a.length]
        : b[++j % b.length];
      if (side > 0) triangles.push(x, y, z);
      else triangles.push(x, z, y);
    }
  };
  const sides = 20;
  const ring = (
    joint: number,
    side: number,
    y: number,
    x: number,
    w: number,
    r: number,
    z = 0,
  ) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i - 7) * 2 * Math.PI / sides;
      return vertex(
        joint,
        side * (x + w * Math.cos(angle)),
        y,
        z + r * Math.sin(angle),
      );
    });
  const centres = new Map<number, number>();
  for (const side of [-1, 1]) {
    if (outfit) {
      const arm = side < 0 ? 9 : 11;
      const boundary = (bone: number, y: number) => {
        const loop: number[] = [];
        for (const [i, j] of retained) {
          if (uv.getX(i) === bone && height(i) === y) loop.push(j);
        }
        const angle = (i: number) =>
          (Math.atan2(positions[3 * i + 2], side * positions[3 * i] - .259) +
            2.75 * Math.PI) % (2 * Math.PI);
        return loop.sort((a, b) => angle(a) - angle(b));
      };
      let prev = boundary(arm + 1, lower);
      const top = boundary(arm, upper);
      // A replacement asset may use a different sleeve pattern. Keep its
      // original index if the expected endpoints are missing.
      if (prev.length < 3 || top.length < 3) return;
      for (const y of [1013, 1043, 1063, 1079, 1097]) {
        const r = skin ? 56 : 74;
        const next = ring(
          y < 1079 ? arm + 1 : arm,
          side,
          y,
          259,
          r,
          r + (y === 1079 ? 2 : 0),
        );
        join(prev, next, side);
        prev = next;
      }
      join(prev, top, side);
      continue;
    }

    // From sock through the gathered cuff and calf to the hip. Extra
    // divisions across the knee let the cloth roll over a bent patella.
    const thigh = side < 0 ? 3 : 6;
    let prev: number[] = [];
    for (
      const [y, w, r, z] of [
        [82, 48, 48],
        [110, 49, 49],
        [111, 62, 65],
        [118, 63, 66],
        [135, 63, 66],
        [146, 65, 68],
        [172, 79, 78],
        [191, 81, 75],
        [221, 73, 80],
        [355, 80, 88, 9],
        [405, 80, 88, 3],
        [439, 82, 90],
        [466, 84, 91],
        [484, 85, 93, -2],
        [499, 86, 95, -4],
        [514, 87, 96, -4],
        [535, 87, 97, -2],
        [569, 88, 100],
        [662, 90, 106],
        [728, 92, 110],
        [767, 94, 111],
      ]
    ) {
      const next = ring(y < 499 ? thigh + 1 : thigh, side, y, 98, w, r, z);
      if (prev.length) join(prev, next, side);
      prev = next;
    }
    // Close the two inner arcs on one shared, curved saddle. From there
    // each leg continues into one half of a single waistband.
    const waist = [
      [806, 188, 116],
      [843, 184, 120],
      [882, 180, 120],
      [926, 174, 117],
      [978, 166, 112],
      [1036, 151, 107],
      [1096, 135, 91],
    ];
    for (const [y, w, r] of waist) {
      const next: number[] = [];
      for (let i = 0; i <= 14; i++) {
        const a = (i - 7) * Math.PI / 14;
        const x = side * w * Math.cos(a), z = r * Math.sin(a);
        const key = 100 * y + i;
        if (i !== 0 && i !== 14) next.push(vertex(thigh, x, y, z));
        else {
          if (!centres.has(key)) centres.set(key, vertex(thigh, 0, y, z));
          next.push(centres.get(key)!);
        }
      }
      if (y === 806) {
        for (let i = 1; i < 6; i++) {
          if (!centres.has(i)) {
            centres.set(
              i,
              vertex(thigh, 0, 787 + 2 * (i - 3) ** 2, (3 - i) * r / 3),
            );
          }
          next.push(centres.get(i)!);
        }
      }
      if (y === 806) join(prev, next, side);
      else {
        for (let i = 0; i < 14; i++) {
          const a = prev[i], b = next[i], c = prev[i + 1], d = next[i + 1];
          if (side > 0) triangles.push(a, b, c, c, b, d);
          else triangles.push(a, c, b, c, d, b);
        }
      }
      prev = next;
    }
  }
  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(positions), 3),
  );
  geometry.setAttribute(
    "color",
    new BufferAttribute(new Uint8Array(colours), 4, true),
  );
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(tags), 2));
  geometry.setAttribute(
    "normal",
    new BufferAttribute(new Float32Array(normals), 3),
  );
  // Average the new surfaces across their shared boundaries, retaining the
  // original split normals on the rest of the garment and the neck.
  geometry.setIndex(triangles.slice(start));
  geometry.computeVertexNormals();
  const n = geometry.getAttribute("normal");
  for (let j = 0; j < retained.size; j++) {
    if (n.getX(j) === 0 && n.getY(j) === 0 && n.getZ(j) === 0) {
      n.setXYZ(j, normals[3 * j], normals[3 * j + 1], normals[3 * j + 2]);
    }
  }
  geometry.setIndex(triangles);
}
