import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  RingGeometry,
  Vector3,
} from "three";
import { Figure, type Wardrobe } from "./walker";
import type { Mode, Vec3 } from "./types";

const red = 0xbd2035, gold = 0xffba32, white = 0xf9f8f3, trim = 0x8f1427;
const hair = 0x26212a, skin = 0xf0b18b, ink = 0x232538;
const leg = .414, arm = .302, shoulder = .472;
type Section = [
  y: number,
  rx: number,
  rz: number,
  z?: number,
  x?: number,
  rise?: number,
];

// Build one indexed skin per rigid body segment. Curved sections shape the
// silhouette and coloured seams; a moving elbow costs only one matrix update.
export class Form {
  private positions: number[] = [];
  private colours: number[] = [];
  private triangles: number[] = [];
  private colour = new Color();

  private point(x: number, y: number, z: number) {
    this.positions.push(x, y, z);
    this.colours.push(this.colour.r, this.colour.g, this.colour.b);
  }

  loft(rgb: number, rows: Section[], sides = 12) {
    this.colour.setHex(rgb);
    let hasRing = false;
    for (const [y, rx, rz, z = 0, x = 0, rise = 0] of rows) {
      const start = this.positions.length / 3;
      for (let i = 0; i < sides; i++) {
        const angle = i * 2 * Math.PI / sides;
        const u = Math.sin(angle), v = Math.cos(angle);
        this.point(x + rx * u, y + rise * Math.abs(u), z - rz * v);
        if (!hasRing) continue;
        const a = start + i, b = start + (i + 1) % sides;
        this.triangles.push(a - sides, a, b - sides, b - sides, a, b);
      }
      hasRing = true;
    }
  }

  patch(rgb: number, ...points: Vec3[]) {
    const base = this.positions.length / 3;
    this.colour.setHex(rgb);
    for (const p of points) this.point(...p);
    for (let i = 2; i < points.length; i++) {
      this.triangles.push(base, base + i - 1, base + i);
    }
  }

  oval(
    rgb: number,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    sides = 8,
  ) {
    this.loft(rgb, [
      [y - ry, 0, 0, z, x],
      [y - .58 * ry, .81 * rx, .81 * rz, z, x],
      [y, rx, rz, z, x],
      [y + .58 * ry, .81 * rx, .81 * rz, z, x],
      [y + ry, 0, 0, z, x],
    ], sides);
  }

  // Rounded details (straps, piping, tail) share the parent segment's draw.
  strand(
    rgb: number,
    knots: [number, number, number, number, number?][],
    sides = 6,
  ) {
    const normal = new Vector3(),
      cross = new Vector3(),
      tangent = new Vector3();
    for (let j = 0; j < knots.length; j++) {
      const [x, y, z, r, tint = rgb] = knots[j];
      this.colour.setHex(tint);
      const a = knots[Math.max(j - 1, 0)],
        b = knots[Math.min(j + 1, knots.length - 1)];
      tangent.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      if (j === 0) {
        if (Math.abs(tangent.y) < .86) normal.set(0, 1, 0);
        else normal.set(0, 0, 1);
      }
      cross.crossVectors(tangent, normal).normalize();
      normal.crossVectors(cross, tangent);
      const start = this.positions.length / 3;
      for (let i = 0; i < sides; i++) {
        const angle = Math.PI * 2 * i / sides,
          u = Math.cos(angle) * r,
          v = Math.sin(angle) * r;
        this.point(
          x + u * normal.x + v * cross.x,
          y + u * normal.y + v * cross.y,
          z + u * normal.z + v * cross.z,
        );
        if (j === 0) continue;
        const k = start + i, next = start + (i + 1) % sides;
        this.triangles.push(k - sides, next - sides, k, next - sides, next, k);
      }
    }
  }

  mesh(material: MeshLambertMaterial | MeshBasicMaterial) {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(this.positions), 3),
    );
    geometry.setAttribute(
      "color",
      new BufferAttribute(new Float32Array(this.colours), 3),
    );
    geometry.setIndex(this.triangles);
    geometry.computeVertexNormals();
    const mesh = new Mesh(geometry, material);
    mesh.receiveShadow = true;
    return mesh;
  }
}

function face(ponytail: boolean) {
  const f = new Form();
  f.loft(skin, [
    [0, .036, .043, -.041],
    [.023, .067, .070, -.025],
    [.066, .095, .095, -.009],
    [.108, .103, .111, -.001],
    [.155, .102, .108],
    [.201, .094, .092],
    [.22, 0, 0],
  ], 16);
  for (const s of [-1, 1]) {
    f.oval(skin, s * .1, .083, 0, .015, .025, .017);
    f.oval(ink, s * .039, .099, -.104, .008, .012, .005);
    f.oval(white, s * .039 + .002, .103, -.109, .0025, .003, .001);
    f.patch(hair, [s * .017, .125, -.111], [s * .033, .132, -.108], [
      s * .062,
      .126,
      -.093,
    ], [s * .034, .126, -.11]);
    f.patch(0xa95548, [0, .034, -.101], [s * .021, .039, -.097], [
      s * .012,
      .032,
      -.099,
    ], [0, .03, -.101]);
  }
  f.oval(0xe9a984, 0, .073, -.104, .012, .012, .012);
  f.loft(hair, [
    [.032, .072, .034, .067],
    [.074, .104, .062, .052],
    [.146, .116, .121, .003],
    [.195, .115, .126, -.005],
    [.24, .081, .094, -.001],
    [.264, .038, .056],
    [.268, 0, 0],
  ], 16);
  for (let i = -2; i <= 2; i++) {
    const x = i * .038, z = -.124 + i * i * .007;
    f.patch(hair, [x - .024, .169, z - i * .008], [
      x + .026,
      .172,
      z + i * .008,
    ], [x + .014, .132 + .014 * Math.sin(i * 3 + 1), z + .005]);
  }
  if (ponytail) {
    f.oval(hair, 0, .153, .126, .059, .056, .058);
    f.oval(trim, 0, .148, .17, .044, .042, .032);
    f.loft(hair, [
      [-.117, 0, 0, .183],
      [-.064, .046, .039, .208],
      [.048, .061, .054, .207],
      [.15, .044, .036, .18],
      [.168, 0, 0, .17],
    ]);
  } else {
    f.oval(0x312731, -.033, .22, -.02, .087, .05, .093);
  }
  return f;
}

export type Suit = 0 | 1 | 2;

function uniform(suit: Suit) {
  const winter = suit === 1, summer = suit === 2;
  const f = new Form();
  const belt: Section = [.064, .183, .122];
  const chest: Section = [.31, .189, .114, 0, 0, .096];
  const yoke: Section = [.339, .194, .116, 0, 0, .088];
  const edge: Section = [.365, .201, .117, 0, 0, .086];
  f.loft(red, [[-.071, 0, 0], [-.067, .156, .092], [.035, .181, .119]]);
  f.loft(trim, [[.035, .181, .119], belt]);
  if (winter) {
    // Padded winter shell with slightly inset seams between quilted panels.
    const rows: Section[] = [belt];
    for (const y of [.081, .154, .227]) {
      rows.push([y, .188, .121], [y + .037, .204, .136], [y + .07, .188, .122]);
    }
    f.loft(red, [...rows, chest], 16);
  } else {
    f.loft(white, [belt, [.091, .187, .123], [.17, .169, .108], chest]);
  }
  f.loft(summer ? white : gold, [chest, yoke]);
  f.loft(summer ? white : red, [yoke, edge]);
  f.loft(white, [edge, [.474, .217, .109], [.524, .115, .083], [
    .533,
    .06,
    .06,
  ]]);
  f.loft(skin, [[.493, .05, .053], [.597, .055, .056]]);
  f.loft(red, [[.501, .098, .082], [winter ? .562 : .528, .081, .07]]);
  f.oval(trim, -.091, .433, -.106, .018, .018, .005);
  f.oval(white, -.091, .433, -.111, .01, .01, .002);
  if (summer) {
    for (const side of [-1, 1]) {
      f.patch(red, [side * .069, .523, -.075], [side * .105, .493, -.094], [
        side * .04,
        .441,
        -.117,
      ], [0, .477, -.112]);
    }
    f.oval(trim, 0, .452, -.117, .004, .004, .002);
  } else {
    const depth = winter ? -.137 : -.124;
    f.strand(trim, [[0, .065, depth, .004], [0, .331, depth, .004], [
      0,
      .483,
      -.113,
      .004,
    ], [0, .515, -.088, .004]], 4);
    f.oval(0xcbd0d4, 0, .459, -.122, .006, .012, .003);
  }
  return f;
}

function legs(material: MeshLambertMaterial, side: number) {
  const upper = new Form(), lower = new Form(), shoe = new Form();
  upper.loft(red, [
    [-leg - .034, .072, .072],
    [-leg + .033, .08, .081],
    [-.12, .092, .102],
    [0, .095, .1],
    [.063, .065, .066],
    [.065, 0, 0],
  ]);
  lower.loft(red, [
    [-leg, .05, .05],
    [-leg + .072, .062, .068],
    [-.16, .083, .09, .009],
    [-.014, .078, .083],
    [.047, .067, .072],
  ]);
  for (
    const [part, top, bottom] of [[upper, .095, .075], [
      lower,
      .081,
      .052,
    ]] as const
  ) {
    // White side tape follows the front seam of the red track pants.
    const x = side * (top + .003);
    const y = side * (bottom + .004);
    const mid = side * (top + .006);
    part.patch(white, [x, 0, -.023], [x, 0, .013], [mid, -.152, .013], [
      mid,
      -.152,
      -.023,
    ]);
    part.patch(
      white,
      [mid, -.152, -.023],
      [mid, -.152, .013],
      [y, -leg, .013],
      [y, -leg, -.023],
    );
  }
  shoe.loft(ink, [[-.087, 0, 0, -.055], [-.087, .065, .126, -.055], [
    -.07,
    .067,
    .128,
    -.054,
  ]]);
  shoe.loft(white, [
    [-.07, .067, .128, -.054],
    [-.042, .064, .128, -.054],
    [-.018, .06, .085, -.021],
    [.025, .055, .055],
    [.029, 0, 0],
  ]);
  shoe.patch(red, [side * .066, -.061, -.071], [side * .064, -.029, -.019], [
    side * .059,
    -.03,
    .012,
  ], [side * .066, -.058, -.037]);
  const thigh = upper.mesh(material),
    shin = lower.mesh(material),
    foot = shoe.mesh(material);
  thigh.position.x = side * .098;
  shin.position.y = foot.position.y = -leg;
  thigh.add(shin);
  shin.add(foot);
  return { thigh, shin, foot, side };
}

function sleeves(material: MeshLambertMaterial, suit: Suit, side: number) {
  const upper = new Form(), lower = new Form();
  const summer = suit === 2, winter = suit === 1;
  const colour = summer ? white : red;
  const radius = winter ? .078 : .065;
  const cuff = summer ? -.177 : -arm;
  if (summer) {
    upper.loft(skin, [[-arm - .027, .042, .042], [cuff, .056, .056]]);
    lower.loft(skin, [[-.252, .029, .029], [-.099, .043, .043], [
      -.023,
      .044,
      .044,
    ], [.034, .031, .032]]);
  } else {
    lower.loft(red, [
      [-.244, .044, .044],
      [-.18, radius * .83, radius * .85],
      [-.054, radius, radius],
      [.006, radius * .97, radius * .92],
      [.04, .045, .043],
      [.045, 0, 0],
    ]);
    lower.loft(trim, [[-.258, .04, .04], [-.229, .047, .047]]);
    lower.strand(white, [
      [side * .047, -.221, 0, .004],
      [side * radius * .822, -.18, 0, .005],
      [side * radius * .996, -.06, 0, .006],
      [side * radius * .986, -.01, 0, .005],
    ], 5);
  }
  upper.loft(colour, [
    [cuff, radius, radius],
    [cuff + .044, radius + .002, radius + .003],
    [-.051, radius + .009, radius + .008],
    [-.019, radius + .009, radius + .007],
  ]);
  upper.loft(white, [
    [-.019, radius + .009, radius + .007],
    [.023, .062, .066],
    [.052, .035, .043],
    [.059, 0, 0],
  ]);
  if (summer) {
    upper.loft(red, [[cuff - .003, .067, .068], [cuff + .016, .069, .07]]);
  } else {
    upper.patch(gold, [side * (radius + .011), -.05, -.02], [
      side * (radius + .012),
      -.032,
      .022,
    ], [side * (radius + .004), -.26, .014]);
  }
  lower.oval(skin, 0, -arm, 0, .037, .068, .041);
  lower.oval(skin, -side * .017, -arm + .008, -.032, .021, .036, .022);
  const shoulderJoint = upper.mesh(material), elbow = lower.mesh(material);
  shoulderJoint.position.set(.207 * side, shoulder, 0);
  shoulderJoint.rotation.order = "YXZ";
  elbow.position.y = -arm;
  shoulderJoint.add(elbow);
  return { shoulderJoint, elbow, side };
}

function schoolbag(material: MeshLambertMaterial) {
  const bag = new Form(), denim = 0x263a50, pocket = 0x405975, seam = 0x8293a3;
  bag.loft(denim, [
    [.044, 0, 0, .199],
    [.048, .126, .073, .196],
    [.082, .164, .104, .201],
    [.318, .166, .101, .187],
    [.417, .153, .085, .184],
    [.465, .097, .064, .172],
    [.482, 0, 0, .16],
  ], 16);
  bag.loft(pocket, [
    [.08, 0, 0, .242],
    [.1, .133, .064, .263],
    [.218, .129, .057, .257],
    [.265, .098, .054, .255],
    [.278, 0, 0, .245],
  ]);
  bag.strand(seam, [
    [-.123, .223, .278, .003],
    [-.083, .232, .301, .003],
    [0, .236, .318, .003],
    [.083, .232, .301, .003],
    [.123, .223, .278, .003],
  ]);
  bag.oval(0xe9b566, .081, .222, .307, .007, .019, .003);
  bag.patch(
    white,
    [-.039, .351, .286],
    [.039, .351, .286],
    [.039, .316, .294],
    [-.039, .316, .294],
  );
  bag.patch(trim, [-.026, .346, .289], [.026, .346, .289], [.026, .324, .294], [
    -.026,
    .324,
    .294,
  ]);
  bag.strand(denim, [
    [-.049, .438, .18, .009],
    [-.039, .491, .18, .009],
    [0, .504, .18, .009],
    [.039, .491, .18, .009],
    [.049, .438, .18, .009],
  ]);
  for (const side of [-1, 1]) {
    const x = side * .133;
    bag.strand(denim, [
      [x, .077, .186, .014],
      [side * .177, .117, .023, .013],
      [side * .161, .236, -.08, .017],
      [x, .414, -.092, .019],
      [x, .49, -.066, .02],
      [x, .521, .008, .021],
      [x, .485, .113, .019],
      [x, .39, .184, .02],
    ]);
    bag.oval(pocket, side * .141, .149, .163, .039, .091, .053);
  }
  return bag.mesh(material);
}

function thrusters(material: MeshLambertMaterial, glow: MeshBasicMaterial) {
  const pack = new Form(), jet = new Form();
  pack.loft(ink, [[.114, .138, .047, .151], [.18, .147, .062, .151], [
    .412,
    .14,
    .067,
    .151,
  ], [.45, 0, 0, .154]]);
  for (const side of [-1, 1]) {
    const x = .125 * side, z = .201;
    pack.loft(0x506177, [
      [.094, .069, .069, z, x],
      [.16, .054, .055, z, x],
      [.235, .072, .071, z, x],
      [.405, .072, .072, z, x],
      [.47, .031, .031, z, x],
      [.472, 0, 0, z, x],
    ]);
    for (const h of [.107, .342]) {
      pack.loft(0x87eafa, [[h, .073, .073, z, x], [
        h + .023,
        .073,
        .073,
        z,
        x,
      ]]);
    }
    jet.loft(0x6ae6ff, [[-.238, 0, 0, z + .042, x], [-.086, .049, .049, z, x], [
      0,
      .046,
      .046,
      z,
      x,
    ]]);
  }
  const shell = pack.mesh(material), flame = jet.mesh(glow);
  flame.position.y = .1;
  shell.add(flame);
  return { shell, flame };
}

function costume(
  girl: boolean,
  suit: Suit,
  material: MeshLambertMaterial,
  glow: MeshBasicMaterial,
) {
  const pelvis = new Group();
  const torso = uniform(suit).mesh(material);
  const head = face(girl).mesh(material);
  const limbs = [-1, 1].map((side) => ({
    ...legs(material, side),
    ...sleeves(material, suit, side),
  }));
  const { shell, flame } = thrusters(material, glow);
  head.position.y = .568;
  torso.add(head, shell);
  pelvis.add(torso);
  for (const limb of limbs) {
    torso.add(limb.shoulderJoint);
    pelvis.add(limb.thigh);
  }
  return { pelvis, torso, head, limbs, shell, flame };
}

export function shadow() {
  const geometry = new BufferGeometry();
  const points = [0, 0, 0],
    colours = [.025, .02, .035, .47],
    triangles: number[] = [];
  for (let i = 0; i < 24; i++) {
    const a = i * Math.PI / 12;
    points.push(.42 * Math.cos(a), 0, .31 * Math.sin(a));
    colours.push(.025, .02, .035, 0);
    triangles.push(0, (i + 1) % 24 + 1, i + 1);
  }
  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(points), 3),
  );
  geometry.setAttribute(
    "color",
    new BufferAttribute(new Float32Array(colours), 4),
  );
  geometry.setIndex(triangles);
  const mesh = new Mesh(
    geometry,
    new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    }),
  );
  mesh.position.y = .013;
  return mesh;
}

function free(pelvis: Group) {
  pelvis.removeFromParent();
  pelvis.traverse((o) => {
    if (o instanceof Mesh) o.geometry.dispose();
  });
}

export type Costume = ReturnType<typeof costume>;

/** Feet are the origin. The controller owns heading, location and visibility. */
export class Avatar {
  private figure?: Figure;
  private roll = 0;
  readonly root = new Group();
  posture: "standing" | "swimming" | "seated" = "standing";
  private readonly material = new MeshLambertMaterial({
    vertexColors: true,
    side: DoubleSide,
  });
  private readonly glow = new MeshBasicMaterial({
    vertexColors: true,
    side: DoubleSide,
  });
  private readonly contact = shadow();
  private bag?: ReturnType<typeof schoolbag>;
  backpack = false;
  crouch = 0;
  get suitIndex() {
    return this.suit;
  }
  private rig: ReturnType<typeof costume>;
  private time = 0;
  private stride = 0;
  private stroke = 0;
  private wake?: Mesh<RingGeometry, MeshBasicMaterial>;
  private wave = 2;
  crank = 0;

  constructor(private girl = false, private suit: Suit = 0) {
    this.rig = costume(girl, suit, this.material, this.glow);
    this.root.add(this.contact, this.rig.pelvis);
    this.update(0, 0, "walk", true);
  }
  changePerson() {
    this.girl = !this.girl;
    this.change();
  }
  changeSuit(next?: Suit) {
    if (next === this.suit) return;
    this.suit = next ?? (this.suit === 0 ? 1 : this.suit === 1 ? 2 : 0);
    this.change();
  }
  private change() {
    this.bag?.removeFromParent();
    free(this.rig.pelvis);
    this.rig = costume(this.girl, this.suit, this.material, this.glow);
    if (this.bag) this.rig.torso.add(this.bag);
    this.root.add(this.rig.pelvis);
  }
  greet() {
    this.wave = 0;
  }
  // The water or seat surface is the origin for these two postures. The
  // breaststroke's recovery kick lags the arm sweep; the head stays above water.
  private swim(dt: number, moving: number) {
    const { pelvis, torso, head, limbs } = this.rig;
    this.stroke += dt * (2.19 + 2.18 * moving);
    const sweep = .5 - .5 * Math.cos(this.stroke);
    const recovery = .5 - .5 * Math.cos(this.stroke - .87);
    const kick = Math.max(0, Math.sin(this.stroke - 2.33)) ** 2;
    const pitch = -1.31 + .18 * recovery;
    pelvis.position.set(0, -.192 + .026 * recovery, 0);
    pelvis.rotation.x = pitch;
    torso.rotation.set(0, 0, 0);
    head.rotation.set(.97 - .12 * recovery, 0, 0);
    for (const { side, thigh, shin, foot, shoulderJoint, elbow } of limbs) {
      thigh.position.x = side * .098;
      thigh.rotation.set(.52 * kick, 0, side * .41 * kick);
      shin.rotation.x = -.15 - 1.32 * kick;
      foot.rotation.x = -1.23 + .71 * kick;
      shoulderJoint.rotation.set(
        2.86 - .2 * recovery,
        0,
        side * (1.39 * sweep - .18),
      );
      elbow.rotation.set(
        .09 + .14 * recovery,
        0,
        -side * (.14 + 1.68 * recovery * Math.min(1, sweep * 2.7)),
      );
    }
    if (!this.wake) {
      this.wake = new Mesh(
        new RingGeometry(.365, .388, 36),
        new MeshBasicMaterial({
          color: 0xc8edff,
          transparent: true,
          depthWrite: false,
        }),
      );
      this.wake.rotation.x = -Math.PI / 2;
      this.root.add(this.wake);
    }
    const phase = this.stroke / (2 * Math.PI) % 1;
    this.wake.visible = true;
    this.wake.position.set(0, .019, -.43 + phase * .35);
    this.wake.scale.set(.74 + phase, 1.12 + phase * 1.56, 1);
    this.wake.material.opacity = .34 * Math.sin(phase * Math.PI);
  }
  update(dt: number, speed: number, mode: Mode, grounded: boolean) {
    const { pelvis, torso, head, limbs, shell, flame } = this.rig;
    const seated = mode === "walk" && this.posture === "seated";
    const bike = mode === "bike",
      flight = mode === "fly",
      jumping = !grounded && !seated && mode === "walk";
    this.time += dt;
    this.wave += dt;
    const moving = seated ? 0 : MathUtils.smoothstep(speed, 0, 1.15);
    pelvis.visible = mode !== "car";
    shell.visible = flight;
    if (this.backpack && !this.bag) {
      this.bag = schoolbag(this.material);
      torso.add(this.bag);
    }
    if (this.bag) {
      this.bag.visible = this.backpack && !flight &&
        this.posture !== "swimming";
    }
    this.contact.visible = grounded && mode === "walk" &&
      this.posture === "standing";
    if (mode === "walk" && this.posture === "swimming") {
      return this.swim(dt, moving);
    }
    if (this.wake) this.wake.visible = false;
    pelvis.rotation.x = 0;
    const run = MathUtils.smoothstep(speed, 3.4, 6.3);
    const reach = .312 + .105 * run;
    const stance = .5 - .177 * run;
    if (bike) this.crank += dt * speed * 1.34;
    else if (!seated) {
      this.stride =
        (this.stride + dt * Math.min(speed * stance / (2 * reach), 2.65)) % 1;
    }
    const roll = this.roll = Math.sin(this.stride * 2 * Math.PI) * moving;
    const crouch = mode === "walk" && !seated && grounded ? this.crouch : 0;
    const lean = seated
      ? -.075
      : bike
      ? -.49
      : flight
      ? -.21 - moving * .57
      : -.11 * moving - .12 * run - .57 * crouch;
    const hip = seated
      ? .095
      : bike
      ? 1.004
      : flight
      ? .966 + .026 * Math.sin(this.time * 3)
      : .9 - .47 * crouch - (.058 + .035 * run) * moving * (1 - roll * roll);
    pelvis.position.set(0, hip, bike ? .14 : .164 * crouch);
    torso.rotation.set(lean, mode === "walk" ? .094 * roll : 0, 0);
    head.rotation.set(
      -lean * .74 - .192 * crouch + .017 * Math.sin(this.time * 1.77),
      -torso.rotation.y * .67,
      0,
    );
    flame.scale.y = .81 + Math.sin(this.time * 31) * .13 + speed * .014;

    for (
      const { side, thigh, shin, foot, shoulderJoint: upper, elbow } of limbs
    ) {
      // Two-link inverse kinematics keeps shoes on the paving or pedal arc.
      const phase = (this.stride + (side < 0 ? .5 : 0)) % 1;
      // A linear stance cancels root movement while the shoe is planted.
      const step = (phase < stance
        ? 1 - 2 * phase / stance
        : 2 * MathUtils.smoothstep(phase, stance, 1) - 1) * moving;
      const lift = Math.sin(
        Math.PI * MathUtils.inverseLerp(stance, 1, Math.max(stance, phase)),
      ) * moving;
      let forward = step * reach + .164 * crouch;
      let down = hip - .087 - lift * (.193 + .147 * run);
      let pitch = -.42 * lift;
      if (seated) {
        forward = .418;
        down = .445;
      } else if (bike) {
        forward = .14 - (.094 - side * .164 * Math.sin(this.crank) + .053);
        down = hip - (.316 + side * .164 * Math.cos(this.crank) + .087);
        pitch = 0;
      } else if (flight || jumping) {
        forward = jumping ? .174 * side : -.21 + .073 * side;
        down = jumping ? .603 + .075 * side : .708 + .065 * side;
        pitch = -.46;
      }
      const bend = Math.acos(
        Math.min(1, Math.hypot(forward, down) / (2 * leg)),
      );
      thigh.rotation.set(Math.atan2(forward, down) + bend, 0, 0);
      shin.rotation.x = -2 * bend;
      foot.rotation.x = pitch - thigh.rotation.x - shin.rotation.x;
      thigh.position.x = side * (bike ? .12 : .098 + .019 * crouch);

      // Counter-swing while walking. When riding, solve from the tipped
      // shoulders to the actual handlebar grips in the bike's local frame.
      if (bike) {
        const h = 1.08 - hip, z = -.48 - .14, x = .28 - .207;
        const dy = h * Math.cos(lean) + z * Math.sin(lean) - shoulder;
        const dz = z * Math.cos(lean) - h * Math.sin(lean);
        const flex = Math.acos(Math.hypot(x, dy, dz) / (2 * arm));
        upper.rotation.set(
          Math.atan2(Math.hypot(x, dz), -dy) - flex,
          -side * Math.atan2(x, -dz),
          0,
        );
        elbow.rotation.set(flex * 2, 0, 0);
      } else {
        const wave = side > 0
          ? MathUtils.smoothstep(this.wave, 0, .31) *
            (1 - MathUtils.smoothstep(this.wave, 1.34, 1.74))
          : 0;
        const spread = seated ? .06 : flight ? .49 : jumping ? .71 : .096;
        const swing = seated
          ? .42
          : flight
          ? .02
          : -.16 - step * (.46 + .16 * run) - .134 * run;
        upper.rotation.set(
          (swing + 1.02 * crouch) * (1 - wave),
          0,
          side * spread + wave * (1.51 - spread),
        );
        elbow.rotation.set(
          (seated ? .84 : .24 + .52 * crouch + .86 * run + .14 * step) *
            (1 - wave),
          0,
          wave * (1.4 + .39 * Math.sin(this.wave * 14)),
        );
      }
    }
  }
  detail(models?: Wardrobe, visitor = 0, meal = false) {
    if (this.figure?.models !== models) {
      this.figure?.dispose();
      this.figure = models ? new Figure(models) : undefined;
      if (this.figure) this.root.add(this.figure.root);
    }
    this.figure?.sync(
      this.rig,
      this.time,
      this.roll,
      this.wave,
      this.girl,
      this.suit,
      !!this.bag?.visible,
      meal,
      visitor,
    );
  }
  dispose() {
    this.figure?.dispose();
    free(this.rig.pelvis);
    this.material.dispose();
    this.glow.dispose();
    this.contact.geometry.dispose();
    this.contact.material.dispose();
    this.wake?.material.dispose();
    this.wake?.geometry.dispose();
    this.root.clear();
  }
}
