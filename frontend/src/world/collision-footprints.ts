// Shared plan outlines for the atlas and Rapier. Dimensions are in the
// campus GLB coordinate system. A positive angle rotates +X towards +Z.
type Block = [
  x: number,
  z: number,
  width: number,
  depth: number,
  height: number,
  angle: number,
];
export const campusBuildings: [zone: string, plan: Block][] = [
  ["sport", [122, 384, 100, 44.15, 17.6, -.028]],
  ["services", [205, 176, 26, 11, 8, -.43]],
  ["services", [89, 79, 41, 36, 8, 1.53]],
  ["services", [92, 132, 41, 36, 8, 1.53]],
  ["east-sport", [660, 465, 66, 18, 20, Math.PI / 2]],
  ["east-sport", [660, 535, 56, 18, 20, Math.PI / 2]],
  ["intl", [641.5, 333, 39, 8, 16, .06]],
  ["intl", [636.5, 350, 44, 8, 16, .06]],
  ["intl", [653, 256, 43, 16, 17.5, .08]],
  ["intl", [643, 298, 42, 20, 17.5, .06]],
  ["intl", [567, 354, 28, 20.5, 10.5, .06]],
  ["intl", [664, 371, 32, 9, 10.5, 1.62]],
  ["hill", [469, 408, 36, 38, 17, -.593]],
  ["north", [340, -16, 40, 18, 20, -.023]],
  ["intl", [624, 379, 47, 9, 10, .06]],
  ["intl", [568.4, 372.7, 20.8, 14.9, 8.45, .06]],
  ["intl", [600, 307, 30, 13, 21, -.94]],
];
export const blocks = campusBuildings.map(([, plan]) => plan);
export const dorms: [number, number, number, number][] = [
  [177, 88, 40, -.06],
  [174, 47, 40, -.045],
  [240, 43, 41, -.05],
  [243, 84, 40, -.06],
  [247, 122, 39, -.06],
  [297, 136, 40, .72],
  [353, 145, 40, -.82],
  [229, 0, 40, -.075],
  [283, -7, 40, -.075],
];
// Facing door centres from residences.covered_walk. Use the same slanted
// centre line for camera occlusion, walking clearance and precipitation.
export const dormWalks = [[0, 1], [3, 2]].map(([south, north]) => {
  const [sx, sz, , a] = dorms[south], [nx, nz, , b] = dorms[north];
  const x = sx + 9 * Math.sin(a), z = sz - 9 * Math.cos(a);
  const dx = nx - 9 * Math.sin(b) - x, dz = nz + 9 * Math.cos(b) - z;
  return {
    x: x + dx / 2,
    z: z + dz / 2,
    angle: Math.atan2(-dx, dz),
    length: Math.hypot(dx, dz),
    halfWidth: 4.73 / 2,
    roof: 3.75,
  };
});

export const teaching: [number, number][] = [[226, 489], [354, 498], [
  452,
  506,
]];

// Each chord follows the same arc as guanshanhu/science.py, site(i, offset=2.3).
export const science = Array.from({ length: 10 }, (_, i): Block => {
  const a = -.029 + .023 * (i + .5) * 2.5;
  return [
    328 + 246.3 * Math.sin(a),
    155 + 246.3 * Math.cos(a),
    14.9,
    20.6,
    17.2,
    -a,
  ];
});
