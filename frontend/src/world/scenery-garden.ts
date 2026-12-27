import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  type MeshLambertMaterial,
} from "three";

// World X coordinates of the two independent model frames. Keep the
// eaves, petal emitters, roof shelter and water in those same frames.
export const moonGateX = 276;
export const academyX = 297;

// Each overlay attaches to (and expires with) its corresponding streamed GLB.
export function winterGarden(zone: string, paint: MeshLambertMaterial) {
  const vertices: number[] = [],
    colours: number[] = [],
    triangles: number[] = [];
  const white = new Color(0xe4eef8);

  // Join successive cross sections. A longitudinal strip for a roof,
  // closed circular cross sections for the small lanterns.
  function strip(steps: number, width: number, draw: (t: number) => void) {
    for (let i = 0; i <= steps; i++) {
      const start = vertices.length / 3;
      draw(i / steps);
      if (!i) continue;
      for (let j = start + 1; j < start + width; j++) {
        triangles.push(j - 1 - width, j - width, j - 1, j - 1, j - width, j);
      }
    }
  }
  function point(x: number, y: number, z: number, colour = white) {
    vertices.push(x, y, z);
    colours.push(colour.r, colour.g, colour.b);
  }

  if (zone === "bi-garden") {
    // The 38 dark round tile ends remain exposed between scallops of snow.
    strip(38 * 8, 4, (t) => {
      const x = moonGateX + (t - .5) * 13.68;
      const crest = .5 - .5 * Math.cos(2 * Math.PI * 38 * t);
      const y = 5.48 + .15 * crest + .018 * Math.sin(77 * t);
      point(x, y + .297, 431.11);
      point(x, y + .079, 431.64);
      point(x, y + .032, 431.73);
      point(x, y - .044, 431.68);
    });
  } else {
    for (const side of [-1, 1]) {
      strip(64, 4, (t) => {
        const x = academyX + 5.86 + side * t * 5.94;
        const h = 11.38 - t * 5.94 * .56 + .016 * Math.cos(91 * t);
        point(x, h + .13, 410.77);
        point(x, h + .15, 411.16);
        point(x, h + .094, 411.24);
        point(x, h - .03, 411.19);
      });
    }

    // The actual red lanterns now sit on the bare tree at the stepping
    // stones. Heights and reach match the seven forks of lantern_tree
    // in garden_planting.py (Random(1724)), in the frame of west.academy.
    const branches = [
      [2.6684, 1.2445],
      [2.5454, 1.4371],
      [2.8926, 1.5283],
      [3.0377, 1.2367],
      [2.5528, 1.2541],
      [2.5557, 1.4120],
      [3.9078, 1.3633],
    ];
    for (const [i, [height, reach]] of branches.entries()) {
      const angle = i * 2.4, c = Math.cos(angle), s = Math.sin(angle);
      const local = (x: number, y: number, z: number) => {
        point(academyX - 9.07 + c * x - s * z, .10 + y, 426.97 + s * x + c * z);
      };
      for (const sign of [-1, 1]) {
        const x = reach * .9, y = height - .31, z = sign * .42;
        // Dust the upper side of each twig, thinning to its tip.
        strip(5, 3, (t) => {
          const w = .026 - .015 * t;
          const h = y + .31 * t;
          const u = x + .36 * t, v = z * (1 + .1 * t);
          local(u, h + w, v - w);
          local(u, h + w * 1.7, v);
          local(u, h + w, v + w);
        });
        if (i % 2 && sign < 0) continue;
        strip(14, 5, (t) => {
          const a = Math.PI * 2 * t;
          const cos = Math.cos(a), sin = Math.sin(a);
          const cap = (r: number, height: number) =>
            local(x + r * cos, y - .303 + height, z + r * sin);
          cap(0, .186);
          cap(.103, .158);
          cap(.159, .108);
          cap(.182, .062 + .013 * Math.sin(3 * a + i));
          cap(.17, .036 + .011 * Math.sin(3 * a + i));
        });
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(vertices), 3),
  );
  geometry.setAttribute(
    "color",
    new BufferAttribute(new Float32Array(colours), 3),
  );
  geometry.setAttribute(
    "leaf",
    new BufferAttribute(new Uint8Array(vertices.length / 3), 1),
  );
  geometry.setIndex(triangles);
  const overlay = new Mesh(geometry, paint);
  overlay.receiveShadow = true;
  return overlay;
}
