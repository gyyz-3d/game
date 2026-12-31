import { BufferAttribute } from "three";
import { Form } from "./student-form";

// Hair, collar, hands and sneakers share one draw and the bind-space
// joints of the 4.2 wardrobe. All distances here are in millimetres.
type Knot = [number, number, number, number];
export function trimGeometry(style: "sweep" | "crop" | "curls") {
  const f = new Form();
  const tags: number[] = [];
  // uv.y packs the deformation kind (tail, collar) and dye layer (skin).
  const mark = (joint: number, count: number, tail = false) => {
    const tag = tail
      ? 16
      : joint === 1
      ? 96
      : joint === 10 || joint === 12
      ? 5
      : 0;
    for (let i = 0; i < count; i++) tags.push(joint, tag);
  };
  const loft = (
    joint: number,
    colour: number,
    rows: [...Knot, number][],
    sides: number,
  ) => {
    f.loft(
      colour,
      rows.map((
        [y, rx, rz, z, x],
      ) => [y * .001, rx * .001, rz * .001, z * .001, x * .001]),
      sides,
    );
    mark(joint, rows.length * sides);
  };
  const strand = (
    joint: number,
    colour: number,
    knots: Knot[],
    sides = 6,
    tail = false,
  ) => {
    f.strand(
      colour,
      knots.map(([x, y, z, r]) => [x * .001, y * .001, z * .001, r * .001]),
      sides,
    );
    mark(joint, knots.length * sides, tail);
  };
  // Round the turns while preserving the root and the tapered tip.
  const curve = (colour: number, knots: Knot[], tail = false) => {
    const path = [knots[0]];
    for (let i = 1; i < knots.length - 1; i++) {
      const knot = knots[i];
      for (const neighbour of [knots[i - 1], knots[i + 1]]) {
        path.push(knot.map((v, j) => .78 * v + .22 * neighbour[j]) as Knot);
      }
    }
    const tip = knots[knots.length - 1];
    const base = path[path.length - 1];
    path.push(
      base.map((v, j) => j === 3 ? v * .53 : .34 * v + .66 * tip[j]) as Knot,
      tip,
    );
    strand(2, colour, path, 8, tail);
  };
  const lock = (colour: number, ...knots: Knot[]) => curve(colour, knots);
  if (style === "sweep") {
    // Off-centre swept fringe. Keep the brow clear of the glasses.
    lock(
      0x302331,
      [24, 1762, -47, 4],
      [11, 1730, -94, 18],
      [-14, 1703, -112, 22],
      [-36, 1679, -115, 16],
      [-60, 1659, -99, 10],
      [-74, 1631, -82, 0],
    );
    lock(
      0x241e2a,
      [36, 1746, -59, 4],
      [35, 1715, -97, 16],
      [44, 1686, -110, 16],
      [63, 1665, -94, 14],
      [83, 1642, -70, 7],
      [91, 1605, -48, 0],
    );
    lock(0x382532, [15, 1714, -110, 4], [5, 1692, -122, 10], [
      -6,
      1670,
      -119,
      8,
    ], [-19, 1652, -114, 0]);
    lock(
      0x322332,
      [-34, 1742, -63, 6],
      [-57, 1717, -89, 15],
      [-82, 1686, -83, 15],
      [-93, 1646, -58, 11],
      [-92, 1588, -46, 0],
    );
    lock(0x271e28, [-31, 1760, -41, 3], [-45, 1730, -79, 12], [
      -64,
      1692,
      -92,
      10,
    ], [-68, 1657, -95, 0]);
    lock(
      0x362432,
      [36, 1750, -36, 7],
      [20, 1730, -96, 20],
      [-8, 1707, -119, 19],
      [-42, 1683, -109, 14],
      [-70, 1667, -96, 0],
    );
    lock(
      0x271c2b,
      [-23, 1764, 4, 2],
      [-51, 1743, -57, 18],
      [-87, 1715, -68, 20],
      [-104, 1668, -51, 14],
      [-106, 1604, -47, 0],
    );
    lock(
      0x302232,
      [44, 1753, -49, 4],
      [85, 1718, -53, 18],
      [110, 1680, -36, 14],
      [106, 1630, -27, 8],
      [108, 1602, -36, 0],
    );
    // The crown flows towards the tie rather than ending in a flat line
    // across the back of the head. The loose ends use the tail's motion.
    for (const s of [-1, 1]) {
      lock(
        0x302230,
        [12, 1755, -32, 6],
        [42 * s, 1772, -1, 13],
        [54 * s, 1747, 65, 17],
        [52 * s, 1710, 119, 16],
        [15 * s, 1668, 146, 0],
      );
      lock(
        0x2b1e2d,
        [39 * s, 1746, -30, 8],
        [82 * s, 1732, 21, 18],
        [95 * s, 1703, 69, 17],
        [62 * s, 1662, 124, 16],
        [24 * s, 1641, 146, 0],
      );
      lock(0x261c2a, [100 * s, 1655, 10, 6], [100 * s, 1619, 58, 14], [
        72 * s,
        1609,
        95,
        14,
      ], [26 * s, 1628, 141, 0]);
    }
    lock(0x352535, [25, 1754, -66, 4], [14, 1785, 10, 12], [12, 1758, 80, 15], [
      18,
      1716,
      126,
      13,
    ], [0, 1675, 147, 0]);
    const tail = (colour: number, ...knots: Knot[]) =>
      curve(colour, knots, true);
    tail(
      0x362533,
      [10, 1630, 200, 5],
      [16, 1591, 239, 20],
      [38, 1510, 272, 20],
      [35, 1426, 278, 16],
      [8, 1346, 257, 11],
      [-1, 1291, 214, 0],
    );
    tail(
      0x2d2130,
      [-8, 1635, 200, 6],
      [-29, 1587, 228, 15],
      [-48, 1500, 257, 14],
      [-31, 1419, 265, 12],
      [6, 1362, 268, 0],
    );
    tail(
      0x382636,
      [19, 1625, 194, 5],
      [51, 1571, 213, 14],
      [73, 1492, 235, 12],
      [76, 1407, 233, 9],
      [63, 1327, 211, 0],
    );
    // Break the outline with fine escaped strands, from the tie down
    // to the tip. They share the tail deformation and the satchel tuck.
    tail(
      0x412e40,
      [-21, 1630, 196, 2],
      [-54, 1577, 238, 5],
      [-67, 1485, 253, 4],
      [-52, 1425, 263, 3],
      [-27, 1396, 268, 0],
    );
    tail(
      0x3f2d3b,
      [47, 1531, 236, 2],
      [79, 1452, 247, 4],
      [85, 1380, 234, 2.8],
      [64, 1324, 194, 0],
    );
    lock(
      0x382938,
      [12, 1750, -63, 2],
      [-29, 1711, -120, 5],
      [-66, 1676, -108, 4],
      [-79, 1629, -78, 2.8],
      [-73, 1609, -70, 0],
    );
    lock(
      0x3c2a38,
      [76, 1723, -42, 2],
      [109, 1688, -50, 5],
      [117, 1638, -38, 3],
      [109, 1594, -53, 0],
    );
    // Two enamel clips catch the light on the left temple.
    lock(
      0xffbf45,
      [66, 1675, -109, 0],
      [69, 1676, -106, 3],
      [89, 1668, -80, 3],
      [91, 1667, -77, 0],
    );
    lock(
      0xe65352,
      [69, 1665, -104, 0],
      [72, 1666, -102, 3],
      [90, 1659, -76, 3],
      [92, 1658, -73, 0],
    );
  } else if (style === "crop") {
    lock(
      0x352634,
      [50, 1752, -49, 0],
      [42, 1747, -85, 14],
      [24, 1725, -120, 14],
      [16, 1694, -138, 10],
      [26, 1661, -128, 0],
    );
    lock(
      0x2f2331,
      [28, 1756, -62, 0],
      [10, 1738, -103, 13],
      [-14, 1714, -128, 10],
      [-23, 1685, -130, 6],
      [-22, 1655, -119, 0],
    );
    lock(0x302231, [59, 1751, -38, 0], [76, 1734, -77, 13], [
      81,
      1698,
      -100,
      11,
    ], [70, 1664, -103, 0]);
    lock(0x302431, [-8, 1761, -47, 0], [-34, 1753, -82, 14], [
      -58,
      1729,
      -103,
      12,
    ], [-63, 1696, -112, 0]);
    // An offset part sweeps across the front, then breaks into staggered
    // overlapping locks on the nape (the usual third-person view).
    lock(
      0x382737,
      [50, 1767, -46, 5],
      [16, 1750, -98, 21],
      [-19, 1722, -128, 18],
      [-44, 1687, -121, 12],
      [-53, 1648, -107, 0],
    );
    lock(
      0x29202e,
      [23, 1763, -68, 4],
      [-12, 1744, -116, 15],
      [-52, 1717, -110, 18],
      [-80, 1686, -91, 10],
      [-91, 1651, -68, 0],
    );
    lock(0x302132, [75, 1746, -40, 8], [101, 1716, -64, 14], [
      115,
      1678,
      -50,
      15,
    ], [100, 1632, -47, 0]);
    lock(0x302231, [41, 1767, 43, 7], [6, 1752, 91, 21], [-17, 1713, 128, 26], [
      -37,
      1660,
      119,
      22,
    ], [-48, 1567, 68, 0]);
    lock(0x251c2b, [48, 1745, 51, 6], [37, 1718, 105, 24], [4, 1670, 135, 19], [
      -15,
      1572,
      96,
      0,
    ]);
    lock(0x362636, [-18, 1743, 85, 8], [-56, 1713, 108, 21], [
      -81,
      1670,
      91,
      18,
    ], [-94, 1597, 46, 0]);
    lock(0x362533, [71, 1744, 48, 7], [82, 1702, 92, 22], [62, 1656, 108, 23], [
      22,
      1577,
      100,
      0,
    ]);
    lock(0x271d29, [84, 1727, 30, 7], [103, 1689, 67, 19], [95, 1642, 64, 16], [
      85,
      1586,
      34,
      0,
    ]);
    // Follow the part over the crown; break up the rounded edge at the
    // nape with overlapping locks of different lengths.
    lock(0x302331, [31, 1754, -63, 8], [23, 1783, 4, 19], [-3, 1774, 73, 18], [
      -39,
      1734,
      109,
      13,
    ], [-70, 1699, 107, 0]);
    lock(
      0x2a1e2c,
      [27, 1750, -39, 7],
      [-23, 1785, -2, 19],
      [-81, 1743, 36, 22],
      [-116, 1693, 26, 13],
      [-108, 1643, -8, 0],
    );
    lock(
      0x352532,
      [69, 1734, 12, 11],
      [86, 1705, 77, 20],
      [90, 1658, 102, 17],
      [62, 1598, 96, 12],
      [45, 1566, 89, 0],
    );
    lock(0x2a1e2d, [-66, 1708, 55, 12], [-83, 1666, 89, 20], [
      -81,
      1612,
      89,
      14,
    ], [-65, 1569, 76, 0]);
    lock(
      0x271d2c,
      [11, 1675, 104, 6],
      [11, 1641, 127, 18],
      [-4, 1599, 119, 14],
      [-27, 1557, 88, 0],
    );
    lock(0x291d29, [8, 1765, -5, 10], [-14, 1799, -12, 9], [-41, 1809, -6, 6], [
      -65,
      1795,
      13,
      0,
    ]);
    lock(0x392839, [22, 1766, -11, 6], [14, 1794, -8, 6], [-5, 1808, 12, 0]);
    // Staggered flyaways at the part and nape, visible over the collar.
    lock(0x412e40, [22, 1761, -34, 2], [9, 1793, -22, 4], [-22, 1816, 0, 2.8], [
      -55,
      1810,
      18,
      0,
    ]);
    lock(
      0x402e3e,
      [50, 1738, -67, 3],
      [17, 1719, -133, 5],
      [-2, 1684, -143, 3],
      [4, 1661, -125, 0],
    );
    for (const s of [-1, 1]) {
      lock(0x382739, [97 * s, 1700, 16, 3], [112 * s, 1665, 54, 6], [
        113 * s,
        1627,
        59,
        4,
      ], [91 * s, 1598, 59, 0]);
      lock(0x3b2b3a, [42 * s, 1684, 107, 3], [56 * s, 1637, 123, 5], [
        54 * s,
        1594,
        108,
        4,
      ], [33 * s, 1561, 90, 0]);
    }
  }
  for (const side of [-1, 1]) {
    // Raised rolled edge under the collar and a narrow inset welt.
    // Tag 96 is only drawn on the three school outfits.
    strand(1, 0x92192f, [
      [side * 3, 1431, -153, 1],
      [side * 54, 1416, -159, 4],
      [side * 115, 1392, -148, 5],
      [side * 149, 1447, -83, 4],
      [side * 126, 1480, 54, 3],
      [side * 70, 1487, 111, 0],
    ]);
    strand(1, 0xffadb0, [
      [side * 20, 1431, -158, 0],
      [side * 54, 1423, -160, 1.4],
      [side * 111, 1401, -149, 1.5],
      [side * 137, 1443, -98, 0],
    ]);
    const wrist = side < 0 ? 10 : 12;
    const palm = 259 * side;
    // Flatten the palm towards the knuckles. The folded thumb sits on
    // its inner edge, leaving the web and four rounded tips visible.
    loft(wrist, 0xe3a37e, [
      [697, 0, 0, -3, palm],
      [702, 14, 36, -3, palm],
      [711, 19, 44, -3, palm],
      [730, 24, 46, -3, palm],
      [752, 27, 43, -5, palm],
      [775, 29, 36, -3, palm],
      [788, 33, 37, 0, palm],
      [803, 34, 38, 0, palm],
      [817, 0, 0, 0, palm],
    ], 14);
    for (let i = 0; i < 4; i++) {
      const z = (i - 1.5) * 21 - 3;
      const tip = [654, 645, 651, 663][i];
      const curl = (4 + 2 * i) * side;
      const end = z + (i - 1.5) * .6;
      const r = i === 3 ? 9 : 10;
      strand(wrist, 0xdda07b, [
        [palm, 725, z, 9],
        [palm, 705, z, r + 2],
        [palm - curl * .28, 682 + (tip - 645) * .5, end, r + .6],
        [palm - curl * .8, tip + 12, end, r],
        [palm - curl, tip + 5, end, r * .84],
        [palm - curl - 1.4 * side, tip + 1, end, r * .5],
        [palm - curl - 1.8 * side, tip, end, 0],
      ], 8);
    }
    strand(wrist, 0xe3a47d, [
      [palm - 6 * side, 770, -19, 8],
      [palm - 13 * side, 752, -33, 17],
      [palm - 21 * side, 733, -46, 15],
      [palm - 28 * side, 713, -56, 13],
      [palm - 29 * side, 706, -56, 11],
      [palm - 29 * side, 701, -55, 7],
      [palm - 29 * side, 699, -54, 0],
    ], 10);

    const ankle = side < 0 ? 5 : 8;
    const x = 96 * side;
    // Keep both original support rings. The rolled outsole meets the
    // ground at y=5 from z=-180 to +76; the bevel takes over at toe-off.
    const base: Knot = [17, 72, 151, -52];
    const welt: Knot = [46, 72, 150, -52];
    const cuff: Knot = [107, 65, 82, 2];
    const upper: Knot[] = [
      welt,
      [54, 70, 147, -50],
      [67, 69, 141, -45],
      [74, 67, 132, -37],
      [82, 66, 120, -26],
      [89, 65, 105, -12],
      [97, 65, 92, -2],
      cuff,
    ];
    const band = (rgb: number, ...rows: Knot[]) =>
      loft(ankle, rgb, rows.map((row) => [...row, x]), 20);
    band(0x27374b, [5, 0, 0, -52], [5, 61, 128, -52], [13, 71, 150, -52], base);
    band(0xfaf7e9, base, [25, 74, 151, -52], [40, 74, 151, -52], welt);
    band(0xf3f1e9, ...upper);
    band(0xb3233b, cuff, [113, 68, 81, 2], [117, 67, 79, 2], [117, 59, 67, 2]);
    band(0x382938, [117, 59, 67, 2], [105, 0, 0, 2]);

    // Thread the laces along the curved toe box and wrap the contrast
    // patches on the quarters around the same horizontal sections.
    for (let k = 4; k <= 7; k++) {
      const [y, rx, rz, center] = upper[k];
      strand(
        ankle,
        k === 7 ? 0xe34144 : 0xb8c7d3,
        [-.7, -.5, -.23, 0, .23, .5, .7].map((u) => [
          x + rx * u,
          Math.abs(u) > .6 ? y - 9 : y + 2 - 2 * u,
          center - rz * Math.sqrt(1 - u * u),
          Math.abs(u) > .6 ? 0 : 4,
        ]),
      );
    }
    for (const s of [-1, 1]) {
      for (let j = 0; j < 2; j++) {
        const line: Knot[] = upper.map(([y, rx, rz, center], k) => {
          const z = -79 + j * 24 + k * 8;
          const width = rx * Math.sqrt(1 - ((z - center) / rz) ** 2);
          return [
            x + s * (width + 1),
            y,
            z,
            k === 0 || k === 7 ? 0 : j === 0 ? 8 : 5,
          ];
        });
        strand(ankle, j === 0 ? 0xcc293d : 0xffb331, line);
      }
    }
    strand(ankle, 0xc12640, [
      [x - 11, 58, 84, 0],
      [x - 11, 78, 94, 6],
      [x - 11, 115, 82, 6],
      [x - 8, 124, 80, 6],
      [x, 127, 79, 6],
      [x + 8, 124, 80, 6],
      [x + 11, 115, 82, 6],
      [x + 11, 78, 94, 6],
      [x + 11, 58, 84, 0],
    ]);
  }
  const geometry = f.geometry();
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(tags), 2));
  return geometry;
}

// Only greetings turn the palm outward. Lifting chopsticks, reaching for
// a handlebar and holding a book can all raise the same forearm.
export const presentPalm = `
  if((joint==10 || joint==12) && layer==5 && position.y<.795){
    float hello=joint==12?uGesture.z:0.;
    float side=sign(position.x);
    // Outside fingers fold farther in towards the heel of the palm.
    // Uncurl them and fan the fingertips apart during the greeting.
    if(position.y<.705) {
      float reach=1.-smoothstep(.65,.705,position.y);
      float outer=smoothstep(-.038,.034,position.z);
      float grip=uGesture.w;
      float settle=mix(.38+.42*outer,.03,clamp(-grip,0.,1.));
      float flex=(settle+max(0.,grip)*(.17+.45*outer))*side*(1.-hello)*reach;
      // Stagger the release of the knuckles, then spread the fingers.
      flex+=.17*side*hello*reach*sin(uMotion.x*13.+3.1*outer);
      mat2 curl=mat2(cos(flex),-sin(flex),sin(flex),cos(flex));
      vec2 knuckle=vec2(.259*side,.705);
      transformed.xy=knuckle+curl*(transformed.xy-knuckle);
      transformed.z+=.46*hello*reach*position.z;
      transformed.x+=.011*hello*outer*reach;
      objectNormal.xy=curl*objectNormal.xy;
    }
    if(hello>0.) {
      float thumb=smoothstep(.041,.06,-position.z)*smoothstep(.008,.025,.259-position.x);
      transformed.z-=.017*thumb*hello;
      transformed.x+=.009*thumb*hello;
      float angle=1.48*hello*(1.-smoothstep(.734,.795,position.y));
      mat2 turn=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
      transformed.xz=vec2(.259,0.)+turn*(transformed.xz-vec2(.259,0.));
      objectNormal.xz=turn*objectNormal.xz;
    }
  }
`;
