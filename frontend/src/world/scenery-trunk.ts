import { BufferGeometry, Color, Float32BufferAttribute } from "three";

// Sculpt just the limewashed trunk below each tree's first branch.
// Instancing scales this template to the radius and height found in the GLB.
export function trunkGeometry() {
  const pos: number[] = [],
    shades: number[] = [],
    uv: number[] = [],
    indices: number[] = [],
    tags: number[] = [];
  const steps = 15;
  const bark = new Color(0x604135),
    base = new Color(0x937962),
    lime = new Color(0xede9db);
  let row = 0;
  function ring(y: number, r: number, color: Color) {
    for (let i = 0; i <= steps; i++) {
      const u = i / steps,
        a = Math.PI * 2 * u,
        root = .5 + .5 * Math.cos(5 * a + .38 * Math.sin(3 * a));
      const ridge = r + .064 * Math.cos(5 * a + .47 * y) +
        .026 * Math.sin(3 * a - 6 * y) +
        (1. - Math.min(1, 4 * y)) * .84 * root * root;
      const height = y +
        (y > .91 ? .024 * Math.sin(4 * a) + .013 * Math.sin(7 * a) : 0);
      pos.push(
        ridge * Math.cos(a) + .031 * Math.sin(y * 5),
        height,
        ridge * Math.sin(a),
      );
      uv.push(2 * u, y);
      const tint = .82 + .23 * root + .12 * Math.sin(9 * a + 3 * y);
      shades.push(color.r * tint, color.g * tint, color.b * tint);
      tags.push(-2);
      if (row && i) {
        const h = row * (steps + 1) + i, j = h - steps - 1;
        indices.push(j - 1, h - 1, h, j - 1, h, j);
      }
    }
    row++;
  }
  ring(-.015, 1.32, bark);
  ring(.042, 1.21, base);
  ring(.105, 1.14, lime);
  ring(.24, 1.135, lime);
  ring(.56, 1.15, lime);
  ring(.951, 1.126, lime);
  ring(.952, 1.127, bark);
  ring(1.013, 1.148, bark);
  ring(1.094, .756, bark);
  const mesh = new BufferGeometry();
  mesh.setIndex(indices);
  mesh.setAttribute("position", new Float32BufferAttribute(pos, 3));
  mesh.setAttribute("color", new Float32BufferAttribute(shades, 3));
  mesh.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  mesh.setAttribute("coverage", new Float32BufferAttribute(tags, 1));
  mesh.computeVertexNormals();
  return mesh;
}
