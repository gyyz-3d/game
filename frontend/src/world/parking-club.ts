import { clubBench, clubBoard } from "./parking-layout";
import type { Vec3 } from "./types";

type Face = (tone: number, ...points: Vec3[]) => void;
type Box = (
  u: number,
  v: number,
  y: number,
  w: number,
  h: number,
  d: number,
  tint: number,
) => void;
const ink = 0x243646,
  teal = 0x236877,
  honey = 0xffb835,
  scarlet = 0xdf5040,
  paper = 0xfff1ce,
  mint = 0x8aceb8,
  pine = 0x175254,
  sky = 0x56b3cf;
const sides = [-1, 1];

// Local X runs along the seat from left to right, Z towards the viewer.
// Emit straight into the courtyard's opaque colour / shadow batch.
export function clubCorner(id: number, face: Face, box: Box) {
  const accent = [scarlet, teal, honey][id];
  function block(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: number,
  ) {
    box(clubBench.u + z, clubBench.v - x, y, d, h, w, tint);
  }
  const p = (
    x: number,
    y: number,
    z: number,
  ): Vec3 => [clubBench.u + z, y, clubBench.v - x];

  // Dark iron trestles and narrow highlights on the cedar slats.
  for (const x of [-.91, .91]) {
    block(x, .304, .129, .204, .020, .312, 0x82705c);
    block(x, .324, .129, .148, .163, .237, ink);
    block(x, .424, 0, .1, .065, .551, ink);
    block(x, .445, -.262, .066, .552, .053, ink);
    block(x, .483, .187, .057, .271, .054, ink);
    block(x, .744, 0, .071, .049, .468, ink);
    block(x, .788, 0, .078, .02, .477, 0xcc854f);
  }
  for (let i = 0; i < 5; i++) {
    const z = .231 - i * .112;
    block(0, .489, z, 2.26, .071, .101, i % 2 ? 0xbc6d42 : 0xce7f4c);
    block(0, .552, z + .051, 2.258, .007, .003, 0xe8a363);
  }
  for (let i = 0; i < 3; i++) {
    const y = .63 + i * .128;
    block(0, y, -.202, 2.26, .111, .068, i % 2 ? 0xb8653b : 0xce7845);
    block(0, y + .099, -.166, 2.26, .011, .005, 0xe59a57);
    for (const x of [-.91, .91]) block(x, y + .04, -.161, .024, .024, .01, ink);
  }

  // A chamfered school bag with a gusset, pocket, strap tabs and a loop.
  const bag = id === 1 ? .55 : -.57;
  const cloth = id === 2 ? teal : accent;
  function panel(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
  ) {
    const r = Math.min(.054, h * .23);
    const section = (t: number) =>
      [
        [-w + r, 0],
        [w - r, 0],
        [w, r],
        [w, h - r],
        [w - r, h],
        [-w + r, h],
        [-w, h - r],
        [-w, r],
      ].map(([a, b]) => p(x + a, y + b, t));
    const a = section(z), b = section(z + d);
    face(color, ...b);
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      face(color, a[i], a[j], b[j], b[i]);
    }
    face(ink, ...a.reverse());
  }
  block(bag, .561, -.036, .388, .005, .274, 0x714532);
  panel(bag, .566, -.152, .167, .368, .192, ink);
  panel(bag, .571, .04, .161, .347, .036, cloth);
  panel(bag, .587, .076, .138, .145, .05, ink);
  block(bag, .687, .127, .253, .012, .005, paper);
  block(bag + .091, .649, .132, .015, .05, .006, honey);
  block(bag, .798, .077, .084, .047, .008, paper);
  block(bag, .812, .082, .054, .011, .004, cloth);
  for (const sign of sides) {
    block(bag + sign * .049, .928, -.04, .021, .061, .029, ink);
    block(bag + sign * .162, .627, -.055, .033, .159, .103, cloth);
  }
  block(bag, .982, -.04, .119, .018, .029, ink);
  // Stepped neck, metal collar and a screw cap.
  const bottle = bag > 0 ? .235 : -.255;
  function round(
    x: number,
    z: number,
    y: number,
    h: number,
    r: number,
    tint: number,
  ) {
    const rim = (height: number) =>
      Array.from(
        { length: 10 },
        (_, i) =>
          p(
            x + r * Math.cos(i * Math.PI / 5),
            height,
            z - r * Math.sin(i * Math.PI / 5),
          ),
      );
    const a = rim(y), b = rim(y + h);
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      face(tint, a[i], a[j], b[j], b[i]);
    }
    face(tint, ...b);
  }
  round(bottle, .103, .561, .005, .074, 0x774530);
  round(bottle, .103, .566, .189, .053, id === 1 ? scarlet : sky);
  round(bottle, .103, .755, .035, .048, paper);
  round(bottle, .103, .79, .045, .037, ink);
  round(bottle, .103, .835, .01, .036, honey);

  if (id === 0) {
    // Elliptical racquet frame and string bed.
    const hoop = (i: number, r: number, y: number) =>
      p(
        .538 + .152 * r * Math.cos(i * Math.PI / 10),
        y,
        .056 - .121 * r * Math.sin(i * Math.PI / 10),
      );
    for (let i = 0; i < 20; i++) {
      face(
        i < 10 ? scarlet : ink,
        hoop(i, 1, .586),
        hoop(i + 1, 1, .586),
        hoop(i + 1, .88, .586),
        hoop(i, .88, .586),
      );
      face(
        ink,
        hoop(i, 1, .562),
        hoop(i + 1, 1, .562),
        hoop(i + 1, 1, .586),
        hoop(i, 1, .586),
      );
      face(
        ink,
        hoop(i, .88, .562),
        hoop(i, .88, .586),
        hoop(i + 1, .88, .586),
        hoop(i + 1, .88, .562),
      );
    }
    for (let i = -5; i <= 5; i++) {
      const t = i / 6, extent = Math.sqrt(1 - t * t);
      const x = .538 + .134 * t, z = .056 + .107 * t;
      const w = .136 * extent, d = .109 * extent;
      face(
        paper,
        p(x - .002, .574, .056 + d),
        p(x + .002, .574, .056 + d),
        p(x + .002, .574, .056 - d),
        p(x - .002, .574, .056 - d),
      );
      face(
        paper,
        p(.538 - w, .577, z + .002),
        p(.538 + w, .577, z + .002),
        p(.538 + w, .577, z - .002),
        p(.538 - w, .577, z - .002),
      );
    }
    block(.264, .566, .056, .26, .015, .015, ink);
    block(.048, .56, .056, .183, .032, .032, scarlet);
    block(-.044, .56, .056, .023, .037, .037, ink);
    block(.134, .56, .056, .018, .034, .034, honey);
  } else {
    // Book exchange, or a field sketchbook with a row of paint pans.
    const x = id === 1 ? -.314 : .358;
    block(x, .561, .04, .545, .008, .334, 0x714532);
    block(x, .569, .04, .525, .012, .322, id === 1 ? scarlet : ink);
    for (const sign of sides) {
      const leaf = x + sign * .125;
      block(leaf, .581, .04, .246, .028, .30, paper);
      if (id === 1) {
        block(leaf, .61, -.066, .177, .003, .026, teal);
        for (let i = 0; i < 7; i++) {
          block(
            leaf,
            .61,
            -.031 + i * .027,
            i === 6 ? .124 : .198,
            .003,
            .006,
            0x95857a,
          );
        }
      } else {
        for (let i = 0; i < 3; i++) {
          round(
            leaf,
            .04 + (i - 1) * .089,
            .609,
            .005,
            .04,
            [sky, pine, scarlet, honey, mint, ink][i + (sign === 1 ? 3 : 0)],
          );
        }
      }
    }
    if (id === 1) block(x + .065, .611, .141, .023, .006, .178, scarlet);
    else {
      block(.69, .561, .048, .018, .018, .312, scarlet);
      block(.69, .561, -.064, .02, .02, .065, paper);
      block(.69, .561, -.116, .026, .023, .043, ink);
    }
  }

  // Weather hood and corkboard. The left print illustrates the activity
  // on the bench, with a pin-up calendar and postcards alongside.
  const centre = clubBench.v - clubBoard.v;
  const width = clubBoard.width;
  for (const sign of sides) {
    const x = centre + sign * .805;
    block(x, .304, .015, .211, .037, .193, 0x80715f);
    block(x, .341, 0, .166, .145, .166, ink);
    block(x, .486, 0, .089, .694, .089, teal);
  }
  block(centre, 1, 0, width - .095, 1.035, .114, ink);
  block(centre, 1.048, .06, width - .187, .935, .012, 0x996648);
  block(centre, 2.035, 0, width, .063, .258, teal);
  block(
    centre,
    2.098,
    0,
    width,
    clubBoard.height - 2.098,
    clubBoard.depth,
    honey,
  );
  function print(tint: number, layer: number, ...points: number[][]) {
    face(
      tint,
      ...points.map(([x, y]) => p(centre + x, y, .068 + layer * .004)),
    );
  }
  function rect(
    tint: number,
    layer: number,
    x: number,
    y: number,
    w: number,
    h: number,
  ) {
    print(tint, layer, [x, y], [x + w, y], [x + w, y + h], [x, y + h]);
  }
  function disc(tint: number, layer: number, x: number, y: number, r: number) {
    print(
      tint,
      layer,
      ...Array.from(
        { length: 16 },
        (
          _,
          i,
        ) => [
          x + r * Math.cos(i * Math.PI / 8),
          y + r * Math.sin(i * Math.PI / 8),
        ],
      ),
    );
  }
  rect(paper, 0, -.84, 1.09, .63, .84);
  rect(accent, 1, -.808, 1.22, .566, .678);
  if (id === 0) {
    disc(honey, 2, -.526, 1.556, .206);
    print(paper, 3, [-.656, 1.498], [-.589, 1.824], [-.299, 1.612], [
      -.595,
      1.427,
    ]);
    disc(ink, 4, -.626, 1.46, .059);
    print(scarlet, 5, [-.678, 1.502], [-.651, 1.517], [-.569, 1.441], [
      -.594,
      1.427,
    ]);
  } else if (id === 1) {
    disc(honey, 2, -.52, 1.655, .162);
    for (const s of sides) {
      const edge = -.52 + s * .216;
      print(ink, 3, [-.52, 1.302], [edge, 1.376], [edge, 1.613], [-.52, 1.531]);
      print(paper, 4, [-.52, 1.349], [edge, 1.431], [edge, 1.668], [
        -.52,
        1.586,
      ]);
    }
    rect(scarlet, 5, -.427, 1.481, .034, .141);
  } else {
    disc(scarlet, 2, -.391, 1.721, .083);
    print(teal, 3, [-.808, 1.22], [-.808, 1.529], [-.623, 1.736], [
      -.242,
      1.22,
    ]);
    print(pine, 4, [-.809, 1.22], [-.416, 1.597], [-.242, 1.426], [
      -.242,
      1.22,
    ]);
    rect(sky, 5, -.808, 1.22, .566, .112);
  }
  rect(ink, 1, -.79, 1.137, .302, .036);
  rect(accent, 1, -.413, 1.137, .152, .036);
  rect(paper, 0, -.15, 1.31, .585, .61);
  rect(teal, 1, -.15, 1.807, .585, .113);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5; col++) {
      const x = -.093 + col * .117, y = 1.39 + row * .113;
      if (row === id && col === 3) disc(scarlet, 1, x, y, .052);
      rect(
        row === id && col === 3 ? paper : ink,
        2,
        x - .024,
        y - .012,
        .048,
        .024,
      );
    }
  }
  for (let i = 0; i < 2; i++) {
    const y = 1.112 + i * .417;
    rect(paper, 0, .491, y, .336, .376);
    rect(i ? mint : sky, 1, .514, y + .075, .29, .273);
    disc(i ? paper : honey, 2, .604, y + .26, .05);
    print(i ? teal : pine, 3, [.514, y + .075], [.722, y + .257], [
      .804,
      y + .151,
    ], [.804, y + .075]);
    disc(scarlet, 4, .665, y + .348, .025);
  }
  disc(honey, 6, -.52, 1.906, .026);
  disc(scarlet, 6, .14, 1.895, .026);
  rect(mint, 0, -.117, 1.091, .236, .176);
  rect(honey, 0, .162, 1.113, .217, .146);
}
