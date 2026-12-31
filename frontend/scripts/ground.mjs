// Four metres of seamless ground. The lawn uses RG for blade tilt, B for
// luminance. A holds independent asphalt aggregate, sharing the same upload.
export function ground(n) {
  if (!Number.isSafeInteger(n) || n < 64 || (n & (n - 1))) {
    throw new RangeError("Expected a power-of-two ground resolution");
  }
  let seed = 63574;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const map = new Uint8ClampedArray(4 * n * n), mask = n - 1;
  const at = (x, y) => 4 * ((x & mask) + n * (y & mask));
  // A few scales of irregular, tightly packed stone chips in dark binder.
  for (let i = 0; i < map.length; i += 4) {
    map[i] = map[i + 1] = 128;
    map[i + 2] = 60 + random() * 32;
    map[i + 3] = 82 + random() * 52;
  }
  for (let i = 0; i < n * n * .13; i++) {
    const x = random() * n,
      y = random() * n,
      r = .58 + 2.45 * random(),
      squash = .58 + .47 * random();
    const value = 98 + random() * 78;
    for (let py = Math.floor(y - r); py <= y + r; py++) {
      for (let px = Math.floor(x - r); px <= x + r; px++) {
        const d = ((px - x) ** 2 + (py - y) ** 2 / squash) / (r * r);
        if (d < 1) {
          map[at(px, py) + 3] = value + 12 * (1 - 2 * d) + 27 * (random() - .5);
        }
      }
    }
  }
  // Clumps grow outwards from a common root. Wrap each stroke across
  // both borders and taper it to a light tip over a darker lower layer.
  for (let i = 0; i < n * n * .010; i++) {
    const x = n * random(), y = n * random();
    const heading = random() * 2 * Math.PI;
    const base = 84 + random() * 68;
    for (let arm = 0; arm < 5; arm++) {
      const a = heading + 1.257 * arm + random() * .8,
        dx = Math.cos(a),
        dy = Math.sin(a);
      const len = 7 + random() * 24,
        curve = random() - .5,
        width = .85 + random() * 1.36;
      const green = base + random() * 28;
      for (let s = 0; s < len; s += .8) {
        const t = s / len, bend = t * s * curve;
        const cx = x + dx * s - dy * bend, cy = y + dy * s + dx * bend;
        const r = width * (1 - t * t);
        for (let k = -r; k <= r; k += .78) {
          const j = at(Math.floor(cx - dy * k), Math.floor(cy + dx * k));
          const fold = k < 0 ? -.72 : .72;
          map[j] = 128 + 72 * (dx * t - dy * fold);
          map[j + 1] = 128 + 72 * (dy * t + dx * fold);
          map[j + 2] = green * (.64 + .55 * t) + fold * 25;
        }
      }
    }
  }
  return new Uint8Array(map.buffer);
}
