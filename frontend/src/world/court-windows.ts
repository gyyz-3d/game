// Local dimensions follow architecture/classrooms.py and yard_gallery.py.
// The base GLB owns glazing, painted faces and the outline of each opening.
import type { Trim } from "./facade-trim";

// Keep the aluminium highlights neutral. A dominant green channel
// would classify a vertex as wind-animated foliage.
const alloy = 0xc4cfd3, steel = 0x536972, seal = 0x243b49;
const sides = [-1, 1];

function sill(t: Trim, x: number, y: number, high: boolean) {
  // Terminate inside the stone cheek at each end. On high the rolled
  // nose carries the dark bead of the outer trim at z = 5.87.
  t.fold(
    x,
    y,
    6.126,
    high
      ? [
        [-1.129, 5.839, steel],
        [-1.129, 5.87, 0xb8977e],
        [-1.055, 5.87, 0xd9cbb6],
        [-1.021, 5.85, 0xf2e1c7],
        [-.989, 5.574, 0xb49f84],
      ]
      : [
        [-1.129, 5.87, 0xb8977e],
        [-1.021, 5.87, 0xf2e1c7],
        [-.989, 5.574, 0xb49f84],
      ],
  );
  if (!high) return;
  // Sliding track, with a dark drain slot in front of each pane.
  t.fold(x, y, 5.89, [
    [-1.008, 5.717, steel],
    [-.926, 5.717, alloy],
    [-.926, 5.56, steel],
  ]);
  for (let j = 0; j < 4; j++) {
    const u = x + (j - 1.5) * 1.48;
    t.fold(u + .47, y, .121, [[-.979, 5.727, seal], [-.951, 5.727, seal]]);
    t.fold(u, y, 1.375, [[-.926, 5.641, seal], [-.9, 5.641, seal]]);
    t.fold(u, y, 1.377, [[.467, 5.652, seal], [.501, 5.652, seal]]);
    for (const sign of sides) {
      t.fold(u + sign * .68, y, .022, [
        [-.9, 5.636, 0x345161],
        [.467, 5.636, 0x345161],
      ]);
    }
  }
}

export function sash(
  t: Trim,
  x: number,
  y: number,
  key: number,
  high: boolean,
) {
  sill(t, x, y, high);
  for (const dx of [-1.48, 0, 1.48]) {
    t.web(
      x + dx,
      y - (high ? .926 : 1.035),
      5.56,
      high ? 1.946 : 2.055,
      .12,
      steel,
    );
    if (high) {
      t.beam(x + dx, y - .195, 5.68, .031, 1.45, .025, 0xf3f0e4, .005, steel);
    }
  }
  // Keep the tilt and key of the open upper pane. Its two support arms
  // are inset from the cheek faces so the joints never lie in their plane.
  if (key % 3) {
    const u = x + (key % 4 - 1.5) * 1.48;
    t.fold(u, y, 1.37, [[.533, 5.89, alloy], [.533, 5.839, steel]]);
    for (const sign of sides) {
      const v = u + sign * .685;
      t.web(v, y + .56, 5.84, .42, .04, steel, -.18);
      if (high) {
        t.fold(v - sign * .019, y, .024, [
          [.63, 5.851, alloy],
          [.77, 5.56, steel],
        ]);
        t.beam(v - sign * .11, y + .99, 5.71, .135, .053, .041, steel, .006);
      }
    }
  }
  // Leave one opening in four clear. A folded blade sits in front of
  // the existing roller shade (5.586), below the fixed transom. Medium
  // keeps alternate blades while preserving the varying blind heights.
  if (!(key % 4)) return;
  const rows = Math.floor((.15 + (key % 5) * .095) / .065);
  for (let k = 1; k < rows; k += high ? 1 : 2) {
    for (let j = 0; j < 4; j++) {
      t.fold(x + (j - 1.5) * 1.48, y + .52 - .065 * k, 1.4, [
        [-.023, 5.622, 0xb9cdcf],
        [0, 5.595, 0x678589],
      ]);
    }
  }
}

export function galleryRail(t: Trim, y: number, high: boolean) {
  // Close the underside and inner edge of the existing handrail. Keep
  // the sightline through the gap above the parapet tile at y + 1.02.
  t.fold(
    0,
    y,
    44.48,
    high
      ? [
        [1.35, 2.57, alloy],
        [1.338, 2.543, 0xeaedf1],
        [1.31, 2.533, alloy],
        [1.282, 2.543, steel],
        [1.27, 2.57, steel],
        [1.27, 2.65, steel],
      ]
      : [[1.35, 2.57, alloy], [1.27, 2.54, steel], [1.27, 2.65, steel]],
  );
  for (const sign of sides) {
    for (const u of [4.7, 7.2, 9.7, 18.6, 21.1]) {
      const x = sign * u;
      t.fold(x, y, .059, [
        [high ? 1.068 : 1.02, 2.557, steel],
        [high ? 1.274 : 1.27, 2.557, alloy],
      ]);
      if (!high) continue;
      for (const s of sides) {
        t.web(x + s * .0295, y + 1.068, 2.557, .202, .053, steel);
      }
      t.fold(x, y, .157, [
        [1.02, 2.515, steel],
        [1.068, 2.526, 0x758889],
        [1.068, 2.666, alloy],
      ]);
    }
  }
}
