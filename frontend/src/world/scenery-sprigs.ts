import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
} from "three";

// One small sheet for the whole grove. The lower half has four species
// of sprig and four isolated leaves. The upper half tiles across the solid
// canopy. RGB holds value, warmth and transmission over black.
export function sprigAtlas() {
  const side = 512;
  const data = new Uint8ClampedArray(side * side * 4);
  let seed = 29371;
  function random() {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0;
    return (seed >>> 0) / 4294967296;
  }

  function brush(
    tile: number,
    x: number,
    y: number,
    a: number,
    length: number,
    width: number,
    light: number,
    warmth: number,
    stem = false,
  ) {
    const dx = Math.cos(a), dy = Math.sin(a);
    const curl = stem ? 0 : .23 * Math.sin(light);
    const pad = width * 1.4 + 1;
    const l = Math.floor(x + Math.min(0, length * dx) - pad);
    const r = Math.ceil(x + Math.max(0, length * dx) + pad);
    const b = Math.floor(y + Math.min(0, length * dy) - pad);
    const t = Math.ceil(y + Math.max(0, length * dy) + pad);
    for (let j = b; j <= t; j++) {
      for (let i = l; i <= r; i++) {
        if (tile >= 0 && (i < 3 || i > 124 || j < 3 || j > 124)) continue;
        const u = ((i - x) * dx + (j - y) * dy) / length;
        if (u < 0 || u > 1) continue;
        const arc = 4 * u * (1 - u);
        const v = ((i - x) * dy - (j - y) * dx) / width - curl * arc;
        const cross = Math.abs(v);
        const shape = stem ? 1 - .52 * u : arc * (1.19 - .36 * u);
        const opacity = Math.min(1, (shape - cross) * width + .45);
        if (opacity <= 0) continue;
        const id = tile < 0
          ? ((i & 511) + (264 + (j + 240) % 240) * side) * 4
          : (i + (tile % 4) * 128 + (j + (tile >> 2) * 128) * side) * 4;
        // Broad strokes, a single pale curved rib and a soft fold.
        const rib = Math.max(0, 1 - cross / (.078 - .04 * u));
        const fold = Math.min(1, Math.max(-1, v * 6));
        const tone = stem
          ? light
          : light + 34 * u + 16 * fold + 46 * rib - 13 * cross;
        const gold = stem ? 80 : warmth + 41 * u + 29 * rib;
        const thin = stem ? 0 : 96 + 52 * u + 81 * cross - 99 * rib;
        const back = 1 - opacity;
        data[id] = tone * opacity + data[id] * back;
        data[id + 1] = gold * opacity + data[id + 1] * back;
        data[id + 2] = thin * opacity + data[id + 2] * back;
        data[id + 3] = 255 * opacity + data[id + 3] * back;
      }
    }
  }
  const up = Math.PI * .5;
  function leaf(
    tile: number,
    x: number,
    y: number,
    a: number,
    size: number,
    tone: number,
    warm: number,
  ) {
    const species = tile % 4;
    if (!species) {
      brush(tile, x, y, a, size, size * .395, tone, warm);
    } else if (species === 1) {
      // Fan leaves have two rounded shoulders, a shallow central cleft
      // and pale veins radiating from the end of the petiole.
      brush(tile, x, y, a, size * .34, size * .025, 88, 96, true);
      for (let k = -2; k <= 2; k++) {
        brush(
          tile,
          x + Math.cos(a) * size * .22,
          y + Math.sin(a) * size * .22,
          a + k * .297,
          size * (k === 0 ? .59 : .785),
          size * .19,
          tone + k * 7,
          warm + 12,
        );
      }
    } else {
      const maple = species === 2;
      for (let k = -2; k <= 2; k++) {
        brush(
          tile,
          x,
          y,
          a + k * (maple ? .55 : .19),
          size * (1 - Math.abs(k) * (maple ? .16 : .09)),
          size * (maple ? .179 : .065),
          tone + 9 * k,
          warm,
        );
      }
    }
  }
  for (let n = 0; n < 4; n++) {
    brush(n, 64, 4, up, 91, 2.9, 85, 96, true);
    for (let j = 0; j < 7; j++) {
      const angle = up + (j % 2 ? 1 : -1) * (1.3 - j * .084 + .09 * random());
      leaf(
        n,
        64,
        13 + j * 10,
        angle,
        50 - j * 1.6,
        111 + random() * 41,
        68 + random() * 78,
      );
    }
    leaf(n, 64, 83, up, 40, 165, 150);
    brush(n + 4, 64, 3, up, 32, 2.6, 85, 96, true);
    leaf(n + 4, 64, 13, up, 109, 148, 138);
  }

  // Overlapping brush groups have a common hue and direction. Wrap each
  // stroke at the tile boundaries, including leaves painted over a seam.
  for (let id = side * 256 * 4; id < data.length; id += 4) {
    data[id] = 96;
    data[id + 1] = 73;
    data[id + 2] = 45;
    data[id + 3] = 255;
  }
  for (let i = 0; i < 188; i++) {
    const x = random() * side, y = random() * 240;
    const size = 15 + random() * 18;
    const heading = up + 1.4 * (random() - .5);
    const light = 91 + random() * 66;
    for (let k = -1; k <= 1; k++) {
      brush(
        -1,
        x,
        y,
        heading + k * .89,
        size * (k ? .81 : 1),
        size * .303,
        light + (k ? 0 : 14),
        light - 29,
      );
    }
  }
  // Wrap the first and last eight rows across the texture's internal
  // border. Keep the smaller cutouts away from every filtered seam.
  const bytes = side * 4;
  data.copyWithin(256 * bytes, 496 * bytes, 504 * bytes);
  data.copyWithin(504 * bytes, 264 * bytes, 272 * bytes);
  const atlas = new DataTexture(new Uint8Array(data.buffer), side, side);
  atlas.wrapS = RepeatWrapping;
  atlas.anisotropy = 2;
  atlas.onUpdate = () => {
    atlas.image.data = null;
    atlas.onUpdate = null;
  };
  atlas.generateMipmaps = true;
  atlas.minFilter = LinearMipmapLinearFilter;
  atlas.magFilter = LinearFilter;
  atlas.needsUpdate = true;
  return atlas;
}
