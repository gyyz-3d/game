// Tileable linear material maps. Heights and the repeat distance are in mm.
// Sampling each texel at its centre avoids duplicating the border at wrap.
import { heightRange, repeat } from "../src/world/masonry-scale.ts";
const tau = 2 * Math.PI;

function hash(x, y, seed) {
  let i = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ seed;
  i = Math.imul(i ^ (i >>> 16), 0x7feb352d);
  i = Math.imul(i ^ (i >>> 15), 0x846ca68b);
  return ((i ^ (i >>> 16)) >>> 0) / 2147483648 - 1;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function ramp(x) {
  return smooth(Math.max(0, Math.min(1, x)));
}

// Wrap the four lattice corners independently. Integer frequencies keep
// the repeat exact even after warping the sample position.
function noise(u, v, nx, ny, seed) {
  const x = u * nx, y = v * ny;
  const i = Math.floor(x), j = Math.floor(y);
  const s = smooth(x - i), t = smooth(y - j);
  const l = (i % nx + nx) % nx, r = (l + 1) % nx;
  const a = (j % ny + ny) % ny, b = (a + 1) % ny;
  const top = hash(l, a, seed) * (1 - s) + hash(r, a, seed) * s;
  const bottom = hash(l, b, seed) * (1 - s) + hash(r, b, seed) * s;
  return top + (bottom - top) * t;
}

function brick(u, v, coarse, grain, grit, out) {
  const y = (v + 0.00046 * noise(u, v, 15, 30, 1)) * 42;
  const row = Math.floor(y);
  const x = u * 16 + 0.5 * (row & 1) + 0.009 * noise(u, v, 36, 42, 2);
  const column = Math.floor(x);
  const fired = hash(column & 15, (row + 42) % 42, 3);
  const dx = (0.5 - Math.abs(x - column - 0.5)) * repeat / 16;
  const dy = (0.5 - Math.abs(y - row - 0.5)) * repeat / 42;
  // Rounded corners, locally chipped arrises and a recessed mortar bed.
  const corner = Math.max(0, 10 - dx) * Math.max(0, 10 - dy) / 10;
  const wear = ramp((grain + 0.37 * grit - 0.27) * 2);
  const edge = Math.min(dx, dy) - corner - 3.3 * wear + 0.85 * grit;
  const face = ramp((edge - 2.3) / 6.7);
  const lip = 4 * face * (1 - face);
  // Wire-cut marks run across the fired face, breaking up at voids and
  // at the head joints. The mortar has a different aggregate and finish.
  const clay = noise(u, v, 42, 127, 4);
  const fleck = noise(u, v, 82, 121, 5);
  const cut = noise(u, v + 0.00065 * clay, 24, 355, 21);
  const salt = noise(u, v, 328, 330, 22);
  const pit = ramp((-salt - 0.35 * fleck - 0.25 * clay - 0.61) * 4);
  const body = face * (5.6 + 0.83 * fired + 0.7 * clay + 0.26 * cut);
  out[0] = body + 0.41 * grain + 0.23 * grit + 0.25 * fleck +
    0.19 * salt - 0.83 * pit;
  out[1] = 92 + 42 * face + 11 * lip + 6 * coarse + 7 * grain + 6 * grit +
    5 * salt - 19 * pit + face * (22 * fired + 12 * clay + 6 * cut +
        9 * fleck - 6 * wear);
  out[2] = 232 - face * (49 + 13 * fired + 12 * clay + 9 * cut) +
    12 * grain + 11 * grit + 10 * wear + 27 * pit;
  out[3] = 1 - ramp((edge - 3.9) / 2.8);
}

function stone(u, v, coarse, grain, grit, out) {
  // Float marks bend around patches of aggregate. Scattered sand grains
  // stand proud of the binder while air pockets hold a darker, matte rim.
  const plaster = noise(u + 0.012 * coarse, v, 19, 26, 6);
  const streak = noise(u, v + 0.004 * plaster, 22, 166, 7);
  const sand = noise(u, v, 135, 135, 8);
  const speck = noise(u, v, 361, 361, 23);
  const pore = ramp((0.23 * grain + 0.12 * plaster - sand - 0.43) * 3);
  const float = noise(u, v + 0.002 * plaster + 0.00025 * grain, 21, 111, 24);
  const pebble = ramp((speck + 0.26 * grain - 0.44) * 3);
  out[0] = 1.1 * plaster + 0.52 * streak + 0.75 * grain + 0.41 * sand +
    0.32 * grit - 0.91 * pore + 0.34 * pebble + 0.2 * float;
  out[1] = 129 + 9 * coarse + 10 * plaster + 6 * streak + 9 * grain +
    7 * sand + 6 * grit - 21 * pore + 9 * pebble + 6 * float;
  out[2] = 199 + 14 * plaster + 10 * streak + 11 * grit +
    24 * pore - 24 * pebble + 8 * float;
}

function wood(u, v, coarse, grain, grit, out) {
  // Offset knots inside a periodic grid. The tapered influence reaches
  // zero before each cell boundary so the fibres remain continuous.
  const i = Math.floor(u * 3), j = Math.floor(v * 5);
  const dx = (u * 3 - i - 0.5 - hash(i, j, 9) * 0.18) * 3.5;
  const dy = (v * 5 - j - 0.5 - hash(i, j, 10) * 0.21) * 4.3;
  const d = dx * dx + dy * dy;
  const knot = ramp(1 - d) * ramp(0.56 + hash(i, j, 11));
  const core = knot * ramp(1 - d * 26);
  const w = v + 0.012 * noise(u, v, 3, 7, 12) + 0.002 * noise(u, v, 8, 23, 13) +
    0.033 * dy * knot + 0.00046 * grain;
  const phase = 98 * w + 1.25 * noise(u, w, 4, 17, 14);
  const late = ramp((Math.cos(tau * phase) - 0.12) * 1.14);
  const fibre = noise(u, w, 17, 490, 15);
  const band = noise(u, w, 5, 77, 16);
  const vessel = ramp((noise(u, w, 59, 655, 17) - 0.4) * 3);
  const split = ramp((noise(u, w, 26, 597, 25) + 0.37 * fibre - 0.58) * 4);
  out[0] = 0.57 * band + 0.24 * fibre - 0.38 * late - 0.38 * vessel -
    0.82 * core + 0.1 * grit - 0.46 * split;
  out[1] = 135 + 7 * coarse + 13 * band + 12 * fibre - 16 * late -
    14 * vessel - 32 * core + 4 * grit - 22 * split;
  out[2] = 152 + 12 * fibre + 8 * grit + 21 * vessel - 15 * late + 16 * core +
    23 * split;
}

function byte(x) {
  return Math.round(Math.max(0, Math.min(255, x)));
}

/**
 * RG = tangent normal XY (+right, +up), B = gain × 128, A = roughness.
 * If supplied, accumulate the heights in a shared relief map. The alpha
 * channel keeps mortar independent of albedo, even on deeply fired bricks.
 */
export function surface(kind, n = 2048, relief, start = 0, rows = n) {
  const materials = { brick, stone, wood };
  const material = materials[kind];
  if (!Object.hasOwn(materials, kind)) throw new RangeError("Unknown surface");
  if (
    !Number.isSafeInteger(n) || n < 1 ||
    !Number.isSafeInteger(start) || start < 0 ||
    !Number.isSafeInteger(rows) || rows < 1 || start + rows > n
  ) {
    throw new RangeError("Invalid resolution");
  }
  if (
    relief &&
    (!(relief instanceof Uint8Array) || relief.length !== 4 * n * rows)
  ) {
    throw new RangeError("Invalid relief map");
  }
  const channel = { brick: 0, stone: 1, wood: 2 }[kind];
  const base = { brick: 1.7, stone: 4, wood: 2.45 }[kind];
  const pixels = new Uint8Array(rows * n * 4);
  // Sample a one-row halo at either edge in global coordinates. Adjacent
  // workers get identical central differences, including at the wrap.
  const height = new Float32Array((rows + 2) * n);
  const sample = [0, 0, 0, 0];
  for (let y = -1; y <= rows; y++) {
    const v = ((start + y + n) % n + 0.5) / n;
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n, i = y * n + x;
      material(
        u,
        v,
        noise(u, v, 7, 7, 18),
        0.7 * noise(u, v, 80, 80, 19),
        0.46 * noise(u, v, 270, 270, 20),
        sample,
      );
      height[i + n] = sample[0];
      if (y < 0 || y === rows) continue;
      if (relief) {
        relief[4 * i + channel] = byte(
          255 * (sample[0] + base) / heightRange[kind],
        );
        if (kind === "brick") relief[4 * i + 3] = byte(255 * sample[3]);
      }
      pixels[4 * i + 2] = byte(sample[1]);
      pixels[4 * i + 3] = byte(sample[2]);
    }
  }
  // Wrapped central differences. Image rows increase downward, opposite
  // the tangent-space Y direction. Derive slopes in physical units.
  const scale = n / (2 * repeat);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const left = x ? i - 1 : i + n - 1;
      const right = x + 1 < n ? i + 1 : i + 1 - n;
      const nx = (height[left + n] - height[right + n]) * scale;
      const ny = (height[i + 2 * n] - height[i]) * scale;
      const k = 127 / Math.sqrt(1 + nx * nx + ny * ny);
      pixels[4 * i] = byte(128 + k * nx);
      pixels[4 * i + 1] = byte(128 + k * ny);
    }
  }
  return pixels;
}
