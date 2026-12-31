import { BufferAttribute, type BufferGeometry } from "three";

// The concert shell and collision primitive each have an uninterrupted
// back wall and skirting behind the open south doors. Measured clear edges
// of the existing jambs and lintel, in the room's local metres.
const jamb = Math.fround(1.354), lintel = Math.fround(6.765);

export function openConcertDoor(geometry: BufferGeometry) {
  const { position, color } = geometry.attributes;
  const indices = geometry.index!.array;
  const targets: number[] = [];
  // Only the wall (17.810 / 18.030) and its skirting (17.797 /
  // 18.043) use these planes. Include their horizontal caps but
  // leave the floor ending at 17.972 and the frame at 17.821 intact.
  const plane = (v: number) => {
    const z = Math.round(position.getZ(v) * 1000);
    return (z === 17810 || z === 18030 || z === 17797 || z === 18043) &&
      position.getY(v) >= 4.289;
  };
  let kept = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    if (
      plane(a) && plane(b) && plane(c) &&
      Math.min(position.getY(a), position.getY(b), position.getY(c)) < lintel &&
      Math.min(position.getX(a), position.getX(b), position.getX(c)) < jamb &&
      Math.max(position.getX(a), position.getX(b), position.getX(c)) > -jamb
    ) {
      targets.push(a, b, c);
    } else {
      if (kept !== i) {
        indices[kept] = a;
        indices[kept + 1] = b;
        indices[kept + 2] = c;
      }
      kept += 3;
    }
  }
  if (!targets.length) return;

  // Each of the three planes intersects the remaining convex polygon
  // at most twice. Both GLB tiers use float positions and byte RGBA.
  const capacity = position.count + 2 * targets.length;
  const xyz = new Float32Array(capacity * 3);
  xyz.set(position.array);
  const rgb = color && new Uint8Array(capacity * 4);
  if (rgb) rgb.set(color.array);
  let count = position.count;
  const fragments: number[] = [];
  function split(polygon: number[], axis: number, sign: number, bound: number) {
    const keep: number[] = [], rest: number[] = [];
    let a = polygon.at(-1)!;
    for (const b of polygon) {
      const da = sign * xyz[a * 3 + axis] - bound;
      const db = sign * xyz[b * 3 + axis] - bound;
      if (da * db < 0) {
        const t = da / (da - db);
        const v = count++;
        for (let j = 0; j < 3; j++) {
          const from = xyz[3 * a + j];
          xyz[3 * v + j] = from + (xyz[3 * b + j] - from) * t;
        }
        if (rgb) {
          for (let j = 0; j < 4; j++) {
            const from = rgb[4 * a + j];
            rgb[4 * v + j] = Math.round(from + (rgb[4 * b + j] - from) * t);
          }
        }
        keep.push(v);
        rest.push(v);
      }
      if (db >= 0) keep.push(b);
      if (db <= 0) rest.push(b);
      a = b;
    }
    for (let i = 2; i < keep.length; i++) {
      fragments.push(keep[0], keep[i - 1], keep[i]);
    }
    return rest;
  }
  for (let i = 0; i < targets.length; i += 3) {
    const right = split(targets.slice(i, i + 3), 0, -1, jamb);
    const middle = split(right, 0, 1, jamb);
    split(middle, 1, 1, lintel);
  }
  const next = new Uint32Array(kept + fragments.length);
  next.set(indices.subarray(0, kept));
  next.set(fragments, kept);
  geometry.setIndex(new BufferAttribute(next, 1));
  geometry.setAttribute(
    "position",
    new BufferAttribute(xyz.subarray(0, 3 * count), 3),
  );
  if (rgb) {
    geometry.setAttribute(
      "color",
      new BufferAttribute(rgb.subarray(0, 4 * count), 4, true),
    );
  }
}
