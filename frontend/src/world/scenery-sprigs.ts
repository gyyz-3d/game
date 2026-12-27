import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGFormat,
} from "three";

// For the close boughs only. The old Blender pine spray has a bare central
// stem, bent shoots and lanceolate leaves. Keep that structure and generate
// four masks with different spacing rather than tinting a photograph.
export function sprigAtlas() {
  const unit = 256;
  const stride = unit * 2;
  const data = new Uint8Array(stride * stride * 2);
  let seed = 29371;
  function random() {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0;
    return (seed >>> 0) / 4294967296;
  }
  for (let tile = 0; tile < 4; tile++) {
    const offset = ((tile & 1) * unit + (tile >> 1) * unit * stride) * 2;
    // The light and dark sides of the midrib give a blade a slight fold.
    // Coverage and brightness use separate channels so dark twigs survive
    // the alpha test. Leave a small gutter around all four atlas tiles.
    const blade = (
      x: number,
      y: number,
      a: number,
      len: number,
      w: number,
      tone: number,
      stem = false,
    ) => {
      const dx = Math.cos(a), dy = Math.sin(a);
      const l = Math.max(5, Math.floor(Math.min(x, x + len * dx) - w - 1)),
        r = Math.min(250, Math.ceil(Math.max(x, x + len * dx) + w + 1));
      const b = Math.max(5, Math.floor(Math.min(y, y + len * dy) - w - 1)),
        t = Math.min(250, Math.ceil(Math.max(y, y + len * dy) + w + 1));
      for (let j = b; j <= t; j++) {
        for (let i = l; i <= r; i++) {
          const u = ((i - x) * dx + (j - y) * dy) / len;
          if (u < 0 || u > 1) continue;
          const v = (i - x) * dy - (j - y) * dx;
          const radius = w *
            (stem ? 1 - .55 * u : 4 * u * (1 - u) * (1.16 - .39 * u));
          const edge = radius - Math.abs(v) + .5;
          if (edge <= 0) continue;
          const id = offset + 2 * (j * stride + i);
          const value = stem
            ? tone
            : tone + 39 * u + (v > 0 ? 13 : -19) + (Math.abs(v) < .59 ? 33 : 0);
          const alpha = Math.min(1, edge);
          data[id] = Math.max(
            4,
            Math.min(255, value * alpha + data[id] * (1 - alpha)),
          );
          data[id + 1] = Math.max(data[id + 1], 255 * alpha);
        }
      }
    };
    const pine = tile === 3, maple = tile === 2;
    const total = tile === 1 ? 9 : 13;
    const axis = (t: number) =>
      125 + 12 * Math.sin(t * 3.6 + tile * .8) - 4 * t;
    const top = 209;
    for (let i = 1; i <= total + 1; i++) {
      const t = i / (total + 1);
      const y = 10 + top * t;
      const h = top / (total + 1);
      const last = axis(t - 1 / (total + 1)), x = axis(t);
      blade(
        last,
        y - h,
        Math.atan2(h, x - last),
        Math.hypot(h, x - last) + 1,
        2.7 - 1.65 * t,
        58,
        true,
      );
      const sign = i % 2 ? 1 : -1;
      const a = Math.PI * .5 + sign * (1.42 - .91 * t + .31 * (random() - .5));
      const length = 15 + (87 + random() * 18) * (1 - t * t);
      const dx = length * Math.cos(a), dy = length * Math.sin(a);
      blade(x, y, a, length, 1.77, 75, true);
      const leaves = pine ? 34 : Math.ceil(length / (maple ? 21 : 10)) + 1;
      for (let j = 0; j < leaves; j++) {
        const s = (j + .29 + random() * .67) / leaves;
        const angle = a +
          (j % 2 ? 1 : -1) * (1.33 - .57 * s + .76 * (random() - .5));
        const px = x + dx * s, py = y + dy * s;
        const tone = 83 + random() * 94 + 19 * s;
        const size = (pine ? 19 : maple ? 25 : 28) * (.63 + random() * .61);
        if (maple) {
          for (let k = -2; k <= 2; k++) {
            blade(
              px,
              py,
              angle + k * .43,
              size * (1 - .163 * Math.abs(k)),
              size * .136,
              tone + 7 * k,
            );
          }
        } else {blade(
            px,
            py,
            angle,
            size,
            pine ? 1.55 : size * (.12 + random() * .119),
            tone,
          );}
      }
    }
  }
  const atlas = new DataTexture(data, stride, stride, RGFormat);
  atlas.generateMipmaps = true;
  atlas.minFilter = LinearMipmapLinearFilter;
  atlas.magFilter = LinearFilter;
  atlas.needsUpdate = true;
  return atlas;
}
