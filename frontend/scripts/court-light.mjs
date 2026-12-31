import { courtGrid } from "../src/world/reflection-views.ts";

// Keep voxels aligned to the same world grid across probes. Occupancy is
// sampled outward from the visible face, so the wall itself must be thin.
// Columns and beams closer than a cell still occupy at least one voxel.
export function courtField(blocks, [cx, , cz], grid = courtGrid) {
  const { side: n, height, step, bottom } = grid;
  const ox = Math.round(cx / step) - n / 2, oz = Math.round(cz / step) - n / 2;
  const field = new Uint8Array(n * n * height);
  for (const { vertices: p, tri, left, right, front, back } of blocks) {
    if (
      left >= (ox + n) * step || right < ox * step ||
      front >= (oz + n) * step || back < oz * step
    ) continue;
    for (let i = 0; i < tri.length; i += 3) {
      const a = tri[i], b = tri[i + 1], c = tri[i + 2];
      const x = p[a] / step - ox,
        z = p[a + 2] / step - oz,
        y = (p[a + 1] - bottom) / step;
      const bx = p[b] / step - ox,
        bz = p[b + 2] / step - oz,
        by = (p[b + 1] - bottom) / step;
      const dx = p[c] / step - ox,
        dz = p[c + 2] / step - oz,
        dy = (p[c + 1] - bottom) / step;
      if (
        Math.max(x, bx, dx) < 0 || Math.min(x, bx, dx) >= n ||
        Math.max(z, bz, dz) < 0 || Math.min(z, bz, dz) >= n ||
        Math.max(y, by, dy) < 0 || Math.min(y, by, dy) >= height
      ) continue;
      const ux = bx - x,
        uz = bz - z,
        uy = by - y,
        vx = dx - x,
        vz = dz - z,
        vy = dy - y;
      const rows = Math.max(
        1,
        Math.ceil(1.5 * Math.max(Math.abs(ux), Math.abs(uy), Math.abs(uz))),
      );
      const cols = Math.max(
        1,
        Math.ceil(1.5 * Math.max(Math.abs(vx), Math.abs(vy), Math.abs(vz))),
      );
      for (let r = 0; r <= rows; r++) {
        const u = r / rows, xx = x + u * ux, yy = y + u * uy, zz = z + u * uz;
        for (let j = 0; j <= cols * (1 - u); j++) {
          const t = j / cols;
          const ix = Math.floor(xx + t * vx),
            iz = Math.floor(zz + t * vz),
            iy = Math.floor(yy + t * vy);
          if (
            ix >= 0 && ix < n && iz >= 0 && iz < n && iy >= 0 && iy < height
          ) {
            field[ix + n * (iz + n * iy)] = 255;
          }
        }
      }
    }
  }
  // Separable symmetric filter with explicit row, plane and volume bounds.
  const tmp = new Uint8Array(field.length);
  for (const [stride, length] of [[1, n], [n, n], [n * n, height]]) {
    for (const [src, dst] of [[field, tmp], [tmp, field]]) {
      const pitch = stride * length;
      for (let start = 0; start < src.length; start += pitch) {
        const end = start + pitch - stride;
        // Treat cells beyond the bake bounds as empty on every pass.
        for (let k = 0; k < stride; k++) {
          dst[start + k] = (2 * src[start + k] + src[start + k + stride] + 2) >>
            2;
          dst[end + k] = (2 * src[end + k] + src[end + k - stride] + 2) >> 2;
        }
        for (let i = start + stride; i < end; i++) {
          dst[i] = (src[i - stride] + 2 * src[i] + src[i + stride] + 2) >> 2;
        }
      }
    }
  }
  return field;
}
