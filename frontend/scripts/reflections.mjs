// Bake a depth-tested view of the surrounding campus for the desktop glass.
// Input is the same snapshot that ships in the game. No browser or GPU needed.
import { MeshoptDecoder } from "meshoptimizer/decoder";

export async function readBlocks(dir, high = false) {
  await MeshoptDecoder.ready;
  const blocks = [];
  const names = [];
  for await (const file of Deno.readDir(dir)) {
    if ((high ? /^details-.*\.glb$/ : /^guiyang-.*\.glb$/).test(file.name)) {
      names.push(file.name);
    }
  }
  for (const file of names.sort()) {
    const data = await Deno.readFile(dir + "/" + file);
    const end = 20 + new DataView(data.buffer).getUint32(12, true);
    const gltf = JSON.parse(new TextDecoder().decode(data.subarray(20, end)));
    const bin = data.subarray(end + 8);
    const decode = (id) => {
      const view = gltf.bufferViews[gltf.accessors[id].bufferView];
      const e = view.extensions.EXT_meshopt_compression;
      const target = new Uint8Array(e.byteStride * e.count);
      MeshoptDecoder.decodeGltfBuffer(
        target,
        e.count,
        e.byteStride,
        bin.subarray(e.byteOffset, e.byteOffset + e.byteLength),
        e.mode,
      );
      return target;
    };
    for (const node of gltf.nodes) {
      if (
        high
          ? !node.name?.startsWith("high_")
          : node.name !== "base" && !node.name?.startsWith("detail_")
      ) continue;
      for (const { attributes, indices } of gltf.meshes[node.mesh].primitives) {
        const xyz = new Int16Array(decode(attributes.POSITION).buffer);
        const rgba = decode(attributes.COLOR_0);
        if (gltf.accessors[attributes.COLOR_0].type === "VEC3") {
          for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
        }
        const faces = new Uint16Array(decode(indices).buffer);
        const vertices = new Float32Array(xyz.length);
        for (let i = 0; i < xyz.length; i += 4) {
          for (let d = 0; d < 3; d++) {
            vertices[i + d] = xyz[i + d] * node.scale[d] / 32767 +
              node.translation[d];
          }
        }
        // Cull spatial cells before transforming individual triangles.
        const cells = new Map();
        for (let j = 0; j < faces.length; j += 3) {
          const a = 4 * faces[j], b = 4 * faces[j + 1], c = 4 * faces[j + 2];
          const key = Math.floor(vertices[a] / 32) * 64 +
            Math.floor(vertices[a + 2] / 32);
          let block = cells.get(key);
          if (!block) {
            block = {
              vertices,
              rgba,
              tri: [],
              left: Infinity,
              right: -Infinity,
              front: Infinity,
              back: -Infinity,
            };
            cells.set(key, block);
          }
          block.left = Math.min(
            block.left,
            vertices[a],
            vertices[b],
            vertices[c],
          );
          block.right = Math.max(
            block.right,
            vertices[a],
            vertices[b],
            vertices[c],
          );
          block.front = Math.min(
            block.front,
            vertices[a + 2],
            vertices[b + 2],
            vertices[c + 2],
          );
          block.back = Math.max(
            block.back,
            vertices[a + 2],
            vertices[b + 2],
            vertices[c + 2],
          );
          block.tri.push(a, b, c);
        }
        blocks.push(...cells.values());
      }
    }
  }
  return blocks;
}

// Four faces laid side-by-side, in order +Z +X -Z -X. Inverse depth
// interpolates linearly on a perspective projection.
function triangle(n, depth, image, offset, a, b, c, color) {
  const ax = a[0],
    ay = a[1],
    x = b[0] - ax,
    y = b[1] - ay,
    u = c[0] - ax,
    v = c[1] - ay;
  const det = x * v - y * u;
  if (Math.abs(det) < .03) return;
  const minX = Math.max(0, Math.ceil(Math.min(ax, b[0], c[0]))),
    maxX = Math.min(n - 1, Math.floor(Math.max(ax, b[0], c[0]))),
    minY = Math.max(0, Math.ceil(Math.min(ay, b[1], c[1]))),
    maxY = Math.min(n - 1, Math.floor(Math.max(ay, b[1], c[1])));
  const stride = 4 * n;
  const dz = b[2] - a[2], dw = c[2] - a[2];
  for (let row = minY; row <= maxY; row++) {
    let i = row * stride + offset + minX;
    let s = ((minX - ax) * v - (row - ay) * u) / det,
      t = ((row - ay) * x - (minX - ax) * y) / det;
    for (let col = minX; col <= maxX; col++, i++, s += v / det, t -= y / det) {
      if (s < 0 || t < 0 || s + t > 1) continue;
      const z = a[2] + s * dz + t * dw;
      if (z <= depth[i]) continue;
      depth[i] = z;
      image[i] = color;
    }
  }
}

// Clip the few large triangles that cross the eye plane before division.
function clip(points) {
  const result = [];
  let a = points[points.length - 1];
  for (const b of points) {
    if ((a[2] < 1) !== (b[2] < 1)) {
      const t = (1 - a[2]) / (b[2] - a[2]);
      result.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 1]);
    }
    if (b[2] >= 1) result.push(b);
    a = b;
  }
  return result;
}

export function panorama(blocks, [ox, oy, oz], n) {
  const image = new Uint32Array(n * n * 4),
    depth = new Float32Array(image.length);
  for (const block of blocks) {
    const { left, right, front, back, vertices: p, rgba, tri } = block;
    if (
      left > ox + 136 || right < ox - 136 || front > oz + 136 || back < oz - 136
    ) continue;
    for (let i = 0; i < tri.length; i += 3) {
      const a = tri[i], b = tri[i + 1], c = tri[i + 2];
      const ax = p[a] - ox, ay = p[a + 1] - oy, az = p[a + 2] - oz;
      const bx = p[b] - ox, by = p[b + 1] - oy, bz = p[b + 2] - oz;
      const cx = p[c] - ox, cy = p[c + 1] - oy, cz = p[c + 2] - oz;
      if (
        Math.abs(ax) + Math.abs(az) > 198 &&
        Math.abs(bx) + Math.abs(bz) > 198 && Math.abs(cx) + Math.abs(cz) > 198
      ) continue;
      const ambient = (rgba[a + 3] + rgba[b + 3] + rgba[c + 3]) / (255 * 9);
      const channel = (d) =>
        Math.round(ambient * (rgba[a + d] + rgba[b + d] + rgba[c + d]));
      const color = channel(0) | (channel(1) << 8) | (channel(2) << 16) |
        (255 << 24);
      for (let side = 0; side < 4; side++) {
        const sign = side < 2 ? 1 : -1, yaw = side % 2;
        const dx = sign * (yaw ? ax : az),
          dy = sign * (yaw ? bx : bz),
          dz = sign * (yaw ? cx : cz);
        if (Math.max(dx, dy, dz) < 1) continue;
        const u = sign * (yaw ? -az : ax),
          v = sign * (yaw ? -bz : bx),
          w = sign * (yaw ? -cz : cx);
        if (
          (u > dx && v > dy && w > dz) || (u < -dx && v < -dy && w < -dz) ||
          (ay > dx && by > dy && cy > dz) || (ay < -dx && by < -dy && cy < -dz)
        ) continue;
        const points = [[u, ay, dx], [v, by, dy], [w, cy, dz]];
        const polygon = Math.min(dx, dy, dz) < 1 ? clip(points) : points;
        for (const q of polygon) {
          q[0] = (1 + q[0] / q[2]) * n * .5 - .5;
          q[1] = (1 + q[1] / q[2]) * n * .5 - .5;
          q[2] = 1 / q[2];
        }
        for (let j = 2; j < polygon.length; j++) {
          triangle(
            n,
            depth,
            image,
            side * n,
            polygon[0],
            polygon[j - 1],
            polygon[j],
            color,
          );
        }
      }
    }
  }
  return new Uint8Array(image.buffer);
}

// Glass samples LOD 1.25–2.25 of the four-face atlas. Bake its first used
// level here so moving between views never inflates or uploads level zero.
// Average coverage and RGB independently, including transparent sky pixels.
export function reflectionMip(pixels, side) {
  if (side % 2 || pixels.length !== 16 * side * side) {
    throw Error("Invalid reflection atlas");
  }
  const row = side * 16;
  const out = new Uint8Array(pixels.length / 4);
  let dst = 0;
  for (let y = 0; y < side; y += 2) {
    for (let x = 0; x < row; x += 8) {
      for (let k = 0; k < 4; k++) {
        const i = y * row + x + k;
        out[dst++] =
          (pixels[i] + pixels[i + 4] + pixels[i + row] + pixels[i + row + 4] +
            2) >> 2;
      }
    }
  }
  return out;
}

// The exported tree hulls are intentionally coarse. Break up their edges
// in reflections with clustered, sub-branch sized offsets. Only perturb
// foliage against foliage or sky. Window frames and masonry stay straight.
export function canopyReflection(pixels, n) {
  const source = new Uint32Array(
    pixels.buffer,
    pixels.byteOffset,
    pixels.byteLength / 4,
  );
  const output = source.slice();
  function leaf(c) {
    const g = (c >> 8) & 255;
    return g > (c & 255) + 3 && g > ((c >> 16) & 255) + 2;
  }
  function noise(x, y, key) {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ key;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296 - .5;
  }
  function clump(x, y, k) {
    const i = Math.floor(x), j = Math.floor(y);
    x -= i;
    y -= j;
    return (noise(i, j, k) * (1 - x) + noise(i + 1, j, k) * x) * (1 - y) +
      (noise(i, j + 1, k) * (1 - x) + noise(i + 1, j + 1, k) * x) * y;
  }
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c && !leaf(c)) continue;
    const y = Math.floor(i / (4 * n)), x = i % n;
    const k = 399 + Math.floor(i / n) % 4;
    const u = x +
      Math.round(20 * clump(x * .085, y * .085, k) + 6 * noise(x, y, k));
    const v = y +
      Math.round(24 * clump(x * .09, y * .09, k + 9) + 7 * noise(x, y, k + 9));
    if (u < 0 || u >= n || v < 0 || v >= n) continue;
    const sample = source[i + (v - y) * 4 * n + u - x];
    if (!sample) {
      output[i] = 0;
      continue;
    }
    if (!leaf(sample)) continue;
    const gain = 1.13 + clump(x * .26, y * .26, k + 33) * .95 +
      noise(x, y, k + 73) * .6;
    const channel = (shift) =>
      Math.min(255, Math.round(((sample >> shift) & 255) * gain));
    output[i] = channel(0) | (channel(8) << 8) | (channel(16) << 16) |
      (sample & 0xff000000);
  }
  return new Uint8Array(output.buffer);
}
