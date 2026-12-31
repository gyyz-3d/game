// Outdoor sample positions. Four horizontal 90° views per position. Look
// from an open court rather than the landmark pin inside each building.
export const views = [
  [291, 6, 487],
  [260, 6, 477],
  [327, 6, 478],
  [289, 5, 543],
  [291, 7, 433],
  [226, 6, 471],
  [226, 6, 507],
  [213, 6, 542],
  [182, 6, 495],
  [354, 6, 480],
  [354, 6, 515],
  [355, 6, 554],
  [401, 7, 498],
  [452, 6, 489],
  [452, 6, 524],
  [452, 6, 553],
  [501, 6, 478],
  [260, 6, 265],
  [232, 7, 302],
  [194, 6, 265],
  [231, 6, 230],
  [305, 6, 391],
  [306, 6, 353],
  [393, 6, 364],
  [467, 6, 359],
  [443, 6, 388],
  [475, 6, 432],
  [370, 6, 418],
  [176, 6, 67],
  [211, 6, 53],
  [239, 6, 65],
  [245, 6, 103],
  [249, 6, 24],
  [282, 6, 25],
  [296, 6, 106],
  [352, 6, 113],
  [340, 6, 7],
  [275, 6, 161],
  [208, 5, 191],
  [117, 5, 131],
  [116, 5, 82],
  [146, 5, 166],
  [182, 7, 388],
  [122, 7, 419],
  [114, 6, 349],
  [56, 6, 388],
  [168, 7, 464],
  [637, 6, 474],
  [637, 6, 535],
  [675, 6, 501],
  [638, 6, 318],
  [641, 6, 362],
  [648, 6, 276],
  [593, 6, 352],
  [615, 6, 295],
] as const;

export const faceSize = 1024;
export const probeSize = faceSize / 2;

// Keep the decoded payload of each ordinary strip at 2 MiB (256 rows per 2K map).
export const materials = [
  { name: "brick", side: 2048, strips: 8 },
  { name: "stone", side: 2048, strips: 8 },
  { name: "wood", side: 2048, strips: 8 },
  { name: "ground", side: 2048, strips: 8 },
  { name: "relief", side: 2048, strips: 8 },
] as const;

export const lampAtlas = { width: 3072, height: 2560, strips: 4 } as const;
export const courtGrid = {
  side: 256,
  height: 128,
  step: .375,
  bottom: -7.5,
} as const;
