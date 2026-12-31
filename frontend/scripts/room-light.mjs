import { MeshoptDecoder } from "meshoptimizer/decoder";
import {
  roomChunk,
  roomGrids,
  roomStride,
  roomSun,
} from "../src/world/room-grid.ts";

// Rasterise shell surfaces into the local room volume. The long edge is
// sampled at sub-voxel intervals. Smaller triangles still leave a trace.
export function markShell(
  volume,
  grid,
  xyz,
  indices,
  { lamps, colors, name, glass } = {},
) {
  const n = roomStride, ny = grid[6], nz = n * ny;
  for (let i = 0; i < xyz.length; i++) {
    const axis = i % 3;
    xyz[i] = (xyz[i] - grid[axis]) * (axis === 1 ? ny : n) / grid[axis + 3];
    if (xyz[i] < 1 || xyz[i] >= (axis === 1 ? ny : n) - 1) {
      throw Error("Room extends outside the light volume");
    }
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const x = xyz[a], y = xyz[a + 1], z = xyz[a + 2];
    // Horizontal luminous faces in the GLB also seed the night lighting.
    const lamp = lamps && xyz[b + 1] === y && xyz[c + 1] === y &&
      fixture(name, colors, a / 3 * 4, y * grid[4] / ny + grid[1]);
    // Only vertical, architectural glazing emits daylight. Skip the
    // counter guards, refrigerator doors and basketball backboards.
    if (
      glass &&
      ((Math.max(y, xyz[b + 1], xyz[c + 1]) -
                Math.min(y, xyz[b + 1], xyz[c + 1])) * grid[4] / ny < .35 ||
        (name === "dining" && z * grid[5] / n + grid[2] < -1.1) ||
        (name === "store" && z * grid[5] / n + grid[2] < -2) ||
        (name === "gym" && Math.abs(z * grid[5] / n + grid[2]) < 15 &&
          Math.abs(x * grid[3] / n + grid[0]) < 2))
    ) continue;
    const dx = xyz[b] - x, dy = xyz[b + 1] - y, dz = xyz[b + 2] - z;
    const ex = xyz[c] - x, ey = xyz[c + 1] - y, ez = xyz[c + 2] - z;
    const steps = Math.max(
      1,
      Math.ceil(
        Math.max(
          Math.abs(dx),
          Math.abs(dy),
          Math.abs(dz),
          Math.abs(ex),
          Math.abs(ey),
          Math.abs(ez),
        ) * 1.6,
      ),
    );
    for (let u = 0; u <= steps; u++) {
      const px = x + dx * u / steps,
        py = y + dy * u / steps,
        pz = z + dz * u / steps;
      for (let v = 0; v <= steps - u; v++) {
        const k = Math.floor(px + ex * v / steps) +
          n * Math.floor(py + ey * v / steps) +
          nz * Math.floor(pz + ez * v / steps);
        volume[k] = 255;
        if (lamp) lamps[k] = 255;
      }
    }
  }
}

// Two separable tent filters soften contact at the floor and joints.
// Exclude glass, collision, animation and text from the static volume.
export function soften(field, height) {
  const scratch = new Uint8Array(field.length);
  const n = roomStride;
  for (const stride of [1, n, n * height]) {
    for (const [src, dst] of [[field, scratch], [scratch, field]]) {
      const limit = field.length - stride;
      for (let i = stride; i < limit; i++) {
        dst[i] = (src[i - stride] + 2 * src[i] + src[i + stride] + 2) >> 2;
      }
    }
  }
}

// Shoot parallel rays from the visible panes through the unsmoothed shell.
// A mullion can cover its own glass cell. Desks, partitions and the floor
// intercept the beam, including when a room contains multiple storeys.
export function sunbeams(grid, windows, solid, sun) {
  const n = roomStride, ny = grid[6], slice = n * ny;
  const rays = new Uint8Array(solid.length);
  const direction = sun.map((v, i) => -v * (i === 1 ? ny : n) / grid[i + 3]);
  const step = Math.max(...direction.map(Math.abs));
  const [dx, dy, dz] = direction.map((v) => v / step);
  for (let i = 0; i < windows.length; i++) {
    if (!windows[i] || solid[i]) continue;
    const x = i % n, y = Math.floor(i / n) % ny, z = Math.floor(i / slice);
    for (let t = 0; t < n; t++) {
      const a = Math.round(x + t * dx),
        b = Math.round(y + t * dy),
        c = Math.round(z + t * dz);
      if (a < 0 || a >= n || b < 0 || b >= ny || c < 0 || c >= n) break;
      const k = a + b * n + c * slice;
      rays[k] = 255;
      if (solid[k]) break;
    }
  }
  soften(rays, ny);
  return rays;
}

// Propagate light around obstructions in two opposite sweeps. Attenuate
// in metres, including diagonal travel across the long bridge cells.
// Lamps throw further downwards than upwards through a suspended ceiling.
export function bounce(grid, field, solid, reach, down = reach) {
  const n = roomStride, ny = grid[6], slice = n * ny;
  const x = grid[3] / n, y = grid[4] / ny, z = grid[5] / n;
  for (const sign of [1, -1]) {
    const dx = Math.ceil(255 * x / reach);
    const dy = Math.ceil(255 * y / (sign > 0 ? reach : down));
    const dz = Math.ceil(255 * z / reach);
    const dxz = Math.round(Math.hypot(dx, dz));
    for (let k = 1; k < n - 1; k++) {
      const layer = sign > 0 ? k : n - 1 - k;
      for (let j = 1; j < ny - 1; j++) {
        const row = sign > 0 ? j : ny - 1 - j;
        let i = layer * slice + row * n + (sign > 0 ? 1 : n - 2);
        for (let a = 1; a < n - 1; a++, i += sign) {
          const back = i - sign * slice;
          const travel = Math.max(
            field[i - sign] - dx,
            field[i - sign * n] - dy,
            field[back] - dz,
            field[back - 1] - dxz,
            field[back + 1] - dxz,
          );
          field[i] = Math.max(field[i], travel - (solid[i] ? 53 : 0));
        }
      }
    }
  }
  soften(field, ny);
}

// The original fluorescent strips and ceiling panels have a slight cyan
// or ivory tint even after per-vertex shading. Gym lamps use wall paint,
// so restrict that case to the banks hanging above the court.
function fixture(name, color, offset, y) {
  const r = color[offset], g = color[offset + 1], b = color[offset + 2];
  if (name === "gym") return y > 11.8 && g > 175 && r === g && g - b >= 10;
  if (g < 173 || (name !== "bridge" && y < 2.6)) return false;
  return (g === b && g - r >= 7 && g - r <= 12) ||
    (r === g && g - b >= 7 && g - b <= 11) ||
    (name === "bridge" && r === g && g - b >= 24 && g - b <= 34);
}

// Local fittings use a confined cone, bounded at the work surface. The
// stage floods reach the grand piano and backdrop without lighting seats.
// Dorm reading lamps switch independently in dorm-light.ts at runtime.
function taskLights(grid, name, lamps) {
  const [ox, oy, oz, w, h, d, ny] = grid;
  const n = roomStride;
  function pool(cx, cy, cz, bottom, radius, depth, intensity) {
    const x0 = Math.max(0, Math.floor((cx - radius - ox) * n / w));
    const x1 = Math.min(n, Math.ceil((cx + radius - ox) * n / w));
    const z0 = Math.max(0, Math.floor((cz - depth - oz) * n / d));
    const z1 = Math.min(n, Math.ceil((cz + depth - oz) * n / d));
    for (let z = z0; z < z1; z++) {
      for (let y = Math.floor((bottom - oy) * ny / h); y < ny; y++) {
        const height = oy + (y + .5) * h / ny;
        if (height > cy) {
          break;
        }
        const drop = (cy - height) / (cy - bottom);
        for (let x = x0; x < x1; x++) {
          const dx = (ox + (x + .5) * w / n - cx) / radius;
          const dz = (oz + (z + .5) * d / n - cz) / depth;
          const u = Math.max(0, 1 - (dx * dx + dz * dz) / (.3 + drop));
          const i = x + n * (y + ny * z);
          lamps[i] = Math.max(lamps[i], intensity * u * u * (3 - 2 * u));
        }
      }
    }
  }
  if (name === "library") {
    for (const z of [3.249, 7.789, 12.328]) {
      for (const x of [6.057, 7.426, 8.795]) {
        pool(x, 1.56, z, .77, .86, .74, 230);
      }
    }
  } else if (name === "concert") {
    for (const x of [-5, 0, 5]) {
      pool(x, 9.8, -17.8, .96, 5, 5.3, x === 0 ? 245 : 194);
    }
  }
}

export async function bakeRooms(folder, emit) {
  await MeshoptDecoder.ready;
  for (const [name, grid] of Object.entries(roomGrids)) {
    const data = await Deno.readFile(folder + "/room-" + name + ".glb");
    const end = 20 + new DataView(data.buffer).getUint32(12, true);
    const model = JSON.parse(new TextDecoder().decode(data.subarray(20, end)));
    const bin = data.subarray(end + 8);
    const buffer = (index, Type) => {
      const a = model.accessors[index];
      const e =
        model.bufferViews[a.bufferView].extensions.EXT_meshopt_compression;
      const bytes = new Uint8Array(e.byteStride * e.count);
      MeshoptDecoder.decodeGltfBuffer(
        bytes,
        e.count,
        e.byteStride,
        bin.subarray(e.byteOffset, e.byteOffset + e.byteLength),
        e.mode,
        e.filter,
      );
      return new Type(bytes.buffer);
    };
    const shell = new Uint8Array(roomStride * roomStride * grid[6]);
    const sky = new Uint8Array(shell.length),
      lamps = new Uint8Array(shell.length);
    for (const node of model.nodes) {
      const glass = node.name === "glass";
      if (!node.name.startsWith("shell") && !glass) continue;
      for (const p of model.meshes[node.mesh].primitives) {
        markShell(
          glass ? sky : shell,
          grid,
          buffer(p.attributes.POSITION, Float32Array),
          buffer(p.indices, Uint32Array),
          glass
            ? { name, glass }
            : { lamps, colors: buffer(p.attributes.COLOR_0, Uint8Array), name },
        );
      }
    }
    if (![shell, sky, lamps].every((channel) => channel.some(Boolean))) {
      throw Error("Missing room lighting in " + name);
    }
    const sun = sunbeams(grid, sky, shell, roomSun(name));
    const hall = name === "gym" || name === "concert";
    bounce(grid, sky, shell, hall ? 18 : 8);
    bounce(grid, lamps, shell, hall ? 6 : 3.5, hall ? 23 : 8);
    taskLights(grid, name, lamps);
    soften(shell, grid[6]);
    // Store one contiguous plane per channel for deflate. Interleaving
    // the unrelated gradients here triples the desktop payload.
    let part = 0;
    for (const field of [shell, sky, lamps, sun]) {
      for (let i = 0; i < field.length; i += roomChunk) {
        await emit(
          "ambient-" + name + "-" + part++,
          field.subarray(i, i + roomChunk),
        );
      }
    }
  }
}
