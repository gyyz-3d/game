// Bounds in the nine local GLB coordinate systems. Leave empty cells
// outside the walls, so clamping never repeats a wall on the next floor.
export const roomGrids: Record<
  string,
  [number, number, number, number, number, number, number]
> = {
  class: [-8, -1, -18, 16, 21, 32, 256],
  bridge: [-10, -5, -19, 45, 26, 139, 128],
  dorm: [-9, -.5, -10, 18, 4, 14, 64],
  dining: [-16, -1, -21, 31, 6, 22, 64],
  library: [-13, -1, -9, 26, 7, 26, 64],
  concert: [-14, -1, -23, 28, 16, 43, 128],
  gym: [-22, -1, -21, 44, 18, 42, 128],
  store: [-6, -.5, -10, 12, 4.5, 11, 64],
  science: [-8, -1, -15, 16, 10, 23, 128],
};
export const roomStride = 256;
export const roomChunk = 2 * 1024 * 1024;

// Sun vectors point towards the main glazed facade in the local coordinates
// of each interior. Day and cloud cover modulate the baked beam at runtime.
export function roomSun(name: string): [number, number, number] {
  switch (name) {
    case "dorm":
    case "library":
      return [.28, .49, -1];
    case "store":
    case "concert":
    case "dining":
      return [-.32, .53, 1];
    case "gym":
      return [-1, .44, .3];
    default:
      return [-1, .61, .34];
  }
}

// R contact density, G daylight spill, B fixtures, A direct window light.
export const roomChannels = 4;
