import {
  DoubleSide,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Quaternion,
  RingGeometry,
  Vector3,
  Vector4,
} from "three";
import { followFeet, shadow } from "./foot-contact";
export { shadow } from "./foot-contact";
import { driverSeat, wheelCentre } from "./vehicle-rig";
import { femur, Gait, hipFlex, kneeFlex, tibia } from "./gait";
import { Figure, type Wardrobe } from "./walker";
import type { Classmate } from "./walker-student";
import { expression } from "./walker-face";
import { balanceTray, liftBite, restHands } from "./walker-hands";
import { studentFabric } from "./walker-material";
import { Form, type Section } from "./student-form";
export { Form } from "./student-form";
import type { Mode, Pose } from "./types";

const red = 0xd02239, gold = 0xffba32, white = 0xf9f8f3, trim = 0x8f1427;
const skin = 0xf0b18b, ink = 0x232538;
const xAxis = new Vector3(1, 0, 0);
const arm = .302, shoulder = .472;
function face(ponytail: boolean, student?: Classmate) {
  const hair = student?.warm ? 0x422c2c : 0x26212a;
  const f = new Form();
  f.loft(skin, [
    [0, .034, .044, -.041],
    [.022, .066, .072, -.026],
    [.065, .093, .098, -.009],
    [.108, .102, .111, -.002],
    [.156, .104, .111],
    [.205, .095, .096],
    [.222, 0, 0],
  ], 16);
  f.markFace();
  for (const s of [-1, 1]) {
    f.oval(skin, s * .098, .083, 0, .017, .026, .016);
    f.oval(0xd9816a, s * .101, .082, -.012, .009, .015, .006, 6);
  }
  f.oval(0xe9a17c, 0, .073, -.106, .008, .007, .007);
  f.loft(hair, [
    [.032, .072, .034, .067],
    [.072, .103, .065, .052],
    [.154, .113, .119, .004],
    [.195, .115, .126, -.005],
    [.24, .089, .104, -.001],
    [.269, .042, .057],
    [.275, 0, 0],
  ], 16);
  for (const s of [-1, 1]) {
    f.strand(student?.warm ? 0x523437 : 0x39293a, [
      [s * .075, .206, .006, .006],
      [s * .111, .17, .031, .011],
      [s * .114, .13, .045, .006],
      [s * .092, .086, .05, 0],
    ], 5);
  }
  if (ponytail) {
    for (const s of [-1, 1]) {
      f.strand(0x342638, [
        [s * .01, .252, -.037, .01],
        [s * .038, .209, -.109, .025],
        [s * .067, .172, -.098, .017],
        [s * .091, .146, -.072, .009],
        [s * .096, .089, -.045, 0],
      ]);
    }
    f.strand(0x2a1e30, [[.022, .225, -.10, .012], [.001, .191, -.128, .023], [
      -.022,
      .152,
      -.118,
      0,
    ]]);
    f.strand(gold, [[.058, .182, -.128, .003], [.085, .167, -.103, .003]], 5);
    f.strand(red, [[.06, .174, -.127, .003], [.086, .159, -.101, .003]], 5);
    f.oval(hair, 0, .163, .126, .059, .056, .058);
    f.oval(red, 0, .158, .17, .047, .042, .033);
    if (student?.pinned) {
      f.oval(hair, 0, .184, .197, .066, .063, .054, 12);
      for (const side of [-1, 1]) {
        f.strand(0x46303a, [
          [0, .24, .19, .008],
          [side * .047, .21, .232, .009],
          [side * .043, .167, .236, .008],
          [0, .124, .203, 0],
        ]);
      }
    } else {
      f.strand(0x382938, [
        [.012, .157, .177, .006],
        [.052, .071, .208, .012],
        [.061, .002, .217, .008],
        [.035, -.091, .193, 0],
      ], 5);
      f.loft(hair, [
        [-.113, 0, 0, .179],
        [-.054, .044, .039, .207],
        [.048, .055, .054, .203],
        [.15, .043, .036, .18],
        [.168, 0, 0, .17],
      ]);
    }
  } else {
    const part = student?.face === 7 ? -1 : 1;
    for (let i = -2; i <= 2; i++) {
      const x = i * .035, z = i * i * .007;
      f.strand(i % 2 ? 0x362637 : 0x2e2332, [
        [x - part * .02, .21, -.04 + z, .022],
        [x - part * .012, .229, -.083 + z, .038],
        [x, .189, -.119 + z, .024],
        [x + part * .014, .144 + .007 * Math.sin(i), -.12 + z, 0],
      ]);
    }
    for (const side of [-1, 1]) {
      f.strand(0x342533, [
        [side * .021, .252, .042, .016],
        [side * .055, .21, .091, .03],
        [side * .064, .154, .104, .024],
        [side * .05, .079, .09, 0],
      ]);
    }
    f.strand(0x2e2030, [
      [.041, .251, .055, .009],
      [.007, .211, .112, .026],
      [-.014, .166, .121, .021],
      [-.033, .086, .1, 0],
    ]);
    f.strand(hair, [[-.017, .254, 0, .013], [-.036, .279, 0, .008], [
      -.064,
      .282,
      .01,
      0,
    ]]);
  }
  return f;
}

// The room's instanced heads and a live rig use exactly the same geometry.
export function studentHead(student: Classmate, material: MeshLambertMaterial) {
  return face(student.ponytail, student).mesh(material).geometry;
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
    f.loft(summer ? white : red, [
      belt,
      [.09, .19, .126],
      [.105, .179, .113],
      [.135, .18, .119],
      [.17, .169, .108],
      chest,
    ]);
    if (!summer) {
      for (const side of [-1, 1]) {
        f.strand(trim, [
          [side * .097, .075, -.106, .004],
          [side * .139, .16, -.069, .005],
          [side * .149, .188, -.052, .003],
        ], 5);
      }
    }
  }
  f.loft(summer ? white : winter ? red : gold, [chest, yoke]);
  f.loft(white, [yoke, edge]);
  f.loft(white, [edge, [.474, .217, .109], [.524, .115, .083], [
    .533,
    .06,
    .06,
  ]]);
  // Extend the nape under the lifted chin while reading or eating.
  f.loft(skin, [[.493, .05, .053], [.597, .055, .056], [
    .635,
    .046,
    .047,
    -.008,
  ]]);
  f.loft(red, [[.501, .098, .082], [winter ? .562 : .528, .081, .07]]);
  if (!summer) {
    for (const s of [-1, 1]) {
      f.patch(red, [s * .069, .529, -.079], [s * .129, .489, -.096], [
        s * .093,
        .441,
        -.114,
      ], [0, .473, -.117]);
    }
  }
  for (const side of [-1, 1]) {
    const x = side * (summer ? .04 : .093);
    f.strand(trim, [
      [0, summer ? .477 : .473, -.119, .002],
      [x, .441, -.116, .004],
      [
        side * (summer ? .105 : .129),
        summer ? .493 : .489,
        summer ? -.105 : -.096,
        .003,
      ],
      [side * .069, .526, -.083, .001],
    ]);
    f.strand(0xffece1, [
      [x, .45, -.118, .0015],
      [side * (summer ? .094 : .117), .492, summer ? -.11 : -.102, .002],
      [side * .066, .52, -.091, .001],
    ]);
  }
  // A small globe and open book suggest the embroidered crest even
  // before the original high-resolution school thread is available.
  f.oval(red, -.091, .407, -.108, .029, .029, .005, 16);
  f.oval(white, -.091, .411, -.113, .008, .008, .002, 10);
  for (const side of [-1, 1]) {
    f.patch(white, [-.091, .39, -.114], [-.091 + side * .023, .401, -.112], [
      -.091 + side * .013,
      .389,
      -.112,
    ], [-.091, .381, -.113]);
  }
  if (summer) {
    for (const side of [-1, 1]) {
      f.patch(red, [side * .069, .523, -.088], [side * .105, .493, -.105], [
        side * .04,
        .441,
        -.117,
      ], [0, .477, -.121]);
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
  // Closed, rounded knees keep the cut ends hidden on a deep recovery kick.
  upper.loft(red, [
    [-femur - .081, 0, 0],
    [-femur - .065, .046, .048],
    [-femur - .034, .072, .072],
    [-femur + .033, .08, .081],
    [-femur + .053, .077, .079],
    [-femur + .081, .087, .09],
    [-.12, .092, .102],
    [0, .095, .1],
    [.063, .065, .066],
    [.065, 0, 0],
  ]);
  lower.loft(red, [
    [-tibia, .05, .05],
    [-tibia + .038, .062, .066],
    [-tibia + .055, .057, .059],
    [-tibia + .072, .062, .068],
    [-.16, .083, .09, .009],
    [-.014, .078, .083],
    [.047, .067, .072],
    [.079, 0, 0],
  ]);
  for (
    const [part, top, bottom, length] of [[upper, .095, .075, femur], [
      lower,
      .081,
      .052,
      tibia,
    ]] as const
  ) {
    // White side tape follows the front seam of the red track pants.
    const x = side * (top + .003);
    const y = side * (bottom + .009);
    const mid = side * (top + .006);
    part.patch(white, [x, 0, -.023], [x, 0, .013], [mid, -.152, .013], [
      mid,
      -.152,
      -.023,
    ]);
    const fold = side * (bottom + .014);
    part.patch(white, [mid, -.152, -.023], [mid, -.152, .013], [
      fold,
      -length + .078,
      .013,
    ], [fold, -length + .078, -.023]);
    part.patch(white, [fold, -length + .078, -.023], [
      fold,
      -length + .078,
      .013,
    ], [
      y,
      -length,
      .013,
    ], [y, -length, -.023]);
  }
  shoe.loft(ink, [[-.091, 0, 0, -.052], [-.091, .065, .128, -.052], [
    -.083,
    .067,
    .15,
    -.052,
  ], [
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
  for (let i = 0; i < 3; i++) {
    const y = -.023 + i * .01, z = -.118 + i * .017;
    shoe.strand(0xc9d2d6, [[-.035, y - .008, z, .003], [0, y, z, .004], [
      .035,
      y - .008,
      z,
      .003,
    ]], 5);
  }
  shoe.oval(red, 0, -.047, .067, .034, .016, .011);
  const thigh = upper.mesh(material),
    shin = lower.mesh(material),
    foot = shoe.mesh(material);
  thigh.position.x = side * .098;
  shin.position.y = -femur;
  foot.position.y = -tibia;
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
    if (!winter) {
      upper.loft(gold, [[-.133, radius + .009, radius + .009], [
        -.09,
        radius + .01,
        radius + .01,
      ]]);
    }
    upper.patch(gold, [side * (radius + .011), -.05, -.02], [
      side * (radius + .012),
      -.032,
      .022,
    ], [side * (radius + .004), -.26, .014]);
  }
  lower.loft(skin, [[-.335, .023, .033], [-.304, .032, .044], [
    -.277,
    .031,
    .039,
  ], [-.244, .027, .028]], 8);
  for (let i = 0; i < 4; i++) {
    const z = (i - 1.5) * .017;
    lower.strand(i % 2 ? skin : 0xeaa582, [
      [0, -.309, z, .012],
      [0, -.338, z, .011],
      [-side * .007, -.365 + .004 * Math.abs(i - 1), z - .003, .009],
      [-side * .014, -.371 + .004 * Math.abs(i - 1), z - .006, 0],
    ], 5);
  }
  lower.strand(skin, [
    [-side * .009, -.279, -.018, .014],
    [-side * .024, -.301, -.039, .015],
    [-side * .031, -.329, -.047, .009],
    [-side * .031, -.336, -.044, 0],
  ], 6);
  const shoulderJoint = upper.mesh(material), elbow = lower.mesh(material);
  // Negative UVs identify just the waving hand on the light rig. Baked
  // seated instances use the same geometry with a zero gesture uniform.
  if (side > 0) {
    const { position, uv } = elbow.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      if (position.getY(i) < -.259) uv.setY(i, -1);
    }
  }
  shoulderJoint.position.set(.207 * side, shoulder, 0);
  shoulderJoint.rotation.order = "YXZ";
  elbow.position.y = -arm;
  shoulderJoint.add(elbow);
  return { shoulderJoint, elbow, side };
}

function schoolbag(material: MeshLambertMaterial, colours?: Classmate["bag"]) {
  const bag = new Form(),
    denim = colours?.cloth ?? 0x263a50,
    pocket = colours?.pocket ?? 0x405975,
    seam = 0x8293a3;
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
  student?: Classmate,
) {
  const pelvis = new Group();
  const torso = uniform(suit).mesh(material);
  const head = face(girl, student).mesh(material);
  const limbs = [-1, 1].map((side) => ({
    ...legs(material, side),
    ...sleeves(material, suit, side),
  }));
  const { shell, flame } = thrusters(material, glow);
  head.scale.set(1.22, 1.16, 1.11);
  head.position.y = .568;
  torso.add(head, shell);
  pelvis.add(torso);
  for (const limb of limbs) {
    torso.add(limb.shoulderJoint);
    pelvis.add(limb.thigh);
  }
  return { pelvis, torso, head, neckY: head.position.y, limbs, shell, flame };
}

function free(pelvis: Group) {
  pelvis.removeFromParent();
  pelvis.traverse((o) => {
    if (o instanceof Mesh) o.geometry.dispose();
  });
}

export type Costume = ReturnType<typeof costume>;

// The five dining-fittings trays sit on the glass pass, above the waist
// collision used for walking. Leave a full arm's reach plus the tray edge
// clear, even when turning or approaching in the middle of a greeting.
export function waveReach(room: string | undefined, pose: Pose) {
  if (room !== "dining" || pose.y > 2) return 1;
  const along = MathUtils.clamp(pose.z, -16.865, -4.737);
  return MathUtils.smoothstep(
    Math.hypot(pose.x - 9.88, pose.z - along),
    1.31,
    1.72,
  );
}

/** Feet are the origin. The controller owns heading, location and visibility. */
export class Avatar {
  private figure?: Figure;
  private student?: Classmate;
  private roll = 0;
  private readonly grip = new Vector3();
  readonly root = new Group();
  posture: "standing" | "swimming" | "seated" = "standing";
  readonly faceMotion = new Vector4();
  // Vertical gaze in mm, brow lift, right-hand wave and grip strength.
  private readonly gesture = new Vector4();
  private readonly contactPoint = new Vector3();
  private handsOnLap = false;
  readonly reading = { value: 0 };
  private readonly material = studentFabric(
    this.faceMotion,
    this.reading,
    this.gesture,
  );
  private readonly glow = new MeshBasicMaterial({
    vertexColors: true,
    side: DoubleSide,
  });
  private readonly contact = shadow(true);
  private bag?: ReturnType<typeof schoolbag>;
  backpack = false;
  waveReach = 1;
  crouch = 0;
  get suitIndex() {
    return this.suit;
  }
  private rig: ReturnType<typeof costume>;
  get shadowRig() {
    return this.rig;
  }
  private time = 0;
  private gait = new Gait();
  private stroke = 0;
  private wake?: Mesh<RingGeometry, MeshBasicMaterial>;
  private wave = 2;
  crank = 0;

  constructor(
    private girl = false,
    private suit: Suit = 0,
    private phase = 0,
  ) {
    this.rig = costume(girl, suit, this.material, this.glow);
    this.root.add(this.contact, this.rig.pelvis);
    this.update(0, 0, "walk", true);
  }
  // Reusing a pedestrian slot only replaces the head and satchel. Keep
  // the other rigid segments, foot shadows and materials across routes.
  dress(student: Classmate, newRoute = false) {
    if (!newRoute && this.student === student) return;
    // A recycled runner must drop both foot contacts and its old speed
    // immediately. Waiting for a natural stop moves a reader off the book.
    this.gait = new Gait();
    this.time = 0;
    this.detail();
    const previous = this.student;
    this.student = student;
    this.phase = student.phase;
    this.wave = 2;
    this.girl = student.ponytail;
    if (
      previous?.face !== student.face || previous.warm !== student.warm ||
      previous.pinned !== student.pinned
    ) {
      const head = this.rig.head;
      head.geometry.dispose();
      head.geometry = studentHead(student, this.material);
    }
    if (previous?.bag !== student.bag) {
      this.bag?.removeFromParent();
      this.bag?.geometry.dispose();
      this.bag = undefined;
    }
    this.backpack = !!student.bag;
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
    this.rig = costume(
      this.girl,
      this.suit,
      this.material,
      this.glow,
      this.student,
    );
    if (this.bag) this.rig.torso.add(this.bag);
    this.root.add(this.rig.pelvis);
  }
  greet() {
    this.wave = 0;
  }
  focus(turn: number, pitch: number, weight: number) {
    // A positive yaw looks towards -X. Let the eyes lead the neck,
    // stopping short of the edge of the sclera even at grazing angles.
    const mix = MathUtils.lerp;
    this.faceMotion.x = mix(this.faceMotion.x, -5.3 * Math.sin(turn), weight);
    this.gesture.x = mix(this.gesture.x, 4.6 * Math.sin(2 * pitch), weight);
    this.gesture.y = Math.max(this.gesture.y, weight * .72);
    this.faceMotion.y += .16 * weight * (1 - this.faceMotion.y);
  }
  // Call after update and before detail. Both targets are in root space
  // and stay valid until the next pose, including without a wardrobe.
  carry(detailed: boolean, distance = .362, drop = 0) {
    this.gesture.z = 0;
    this.gesture.w = -1;
    this.handsOnLap = false;
    balanceTray(this.rig, detailed, this.contactPoint, distance, drop);
    return this.contactPoint;
  }
  dine(elapsed: number, detailed: boolean, amount = 1) {
    this.handsOnLap = false;
    const t = elapsed % 6, ease = MathUtils.smoothstep;
    const lift = ease(t, .65, 2.05) * (1 - ease(t, 2.55, 4.05));
    const bite = ease(t, 1.76, 2.13) * (1 - ease(t, 2.33, 2.57));
    const chew = ease(t, 2.52, 2.73) * (1 - ease(t, 3.85, 4.5));
    const { head, torso, neckY } = this.rig;
    torso.rotation.x -= amount * ((detailed ? .039 : .06) + .025 * lift);
    head.rotation.x -= amount * (.32 - .14 * lift);
    head.position.y = neckY + amount * (detailed ? .024 : .043);
    const rest = 1 - amount;
    this.gesture.set(
      MathUtils.lerp(this.gesture.x, -4.4, amount),
      this.gesture.y * rest,
      // Stop shader palm rotation when the arm leaves the lap to grip.
      this.gesture.z * (1 - ease(amount, 0, .22)),
      MathUtils.lerp(this.gesture.w, 1, amount),
    );
    this.faceMotion.x = MathUtils.lerp(
      this.faceMotion.x,
      -2 + 3 * lift,
      amount,
    );
    this.faceMotion.y *= 1 - .68 * amount;
    this.faceMotion.w = MathUtils.lerp(
      this.faceMotion.w,
      bite + .18 * chew * (1 + Math.sin(t * 13)),
      amount,
    );
    liftBite(this.rig, detailed, lift, amount, this.contactPoint);
    return this.contactPoint;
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
  update(
    dt: number,
    speed: number,
    mode: Mode,
    grounded: boolean,
    pivot = 0,
    wheel?: Quaternion,
  ) {
    const { pelvis, torso, head, limbs, shell, flame } = this.rig;
    const driving = mode === "car";
    const seated = driving || (mode === "walk" && this.posture === "seated");
    this.handsOnLap = seated && !driving;
    const bike = mode === "bike",
      flight = mode === "fly",
      jumping = !grounded && !seated && mode === "walk";
    this.time += dt;
    this.wave += dt;
    this.reading.value = 0;
    head.position.y = this.rig.neckY;
    const clock = this.time + this.phase;
    expression(this.faceMotion, clock, this.wave);
    this.gesture.set(
      seated && !driving ? -1.8 + .9 * Math.sin(clock * 1.13) : 0,
      .88 * MathUtils.smoothstep(this.wave, 0, .13) *
        (1 - MathUtils.smoothstep(this.wave, .37, .83)),
      0,
      seated && !driving ? -1 : bike || driving ? 1 : 0,
    );
    const moving = seated ? 0 : MathUtils.smoothstep(speed, 0, 1.15);
    pelvis.visible = true;
    shell.visible = flight;
    if (this.backpack && !this.bag) {
      this.bag = schoolbag(this.material, this.student?.bag);
      torso.add(this.bag);
    }
    if (this.bag) {
      this.bag.visible = this.backpack && !flight && !driving &&
        this.posture !== "swimming";
    }
    this.contact.visible = grounded && mode === "walk" &&
      this.posture === "standing";
    const walking = this.contact.visible;
    const crouch = walking ? this.crouch : 0;
    const step = this.gait.update(
      this.root,
      this.rig,
      dt,
      speed,
      pivot,
      crouch,
      walking,
    );
    if (step) followFeet(this.contact, this.gait);
    else {
      pelvis.rotation.set(0, 0, 0);
      for (const { foot } of limbs) foot.rotation.set(0, 0, 0);
    }
    if (mode === "walk" && this.posture === "swimming") {
      return this.swim(dt, moving);
    }
    if (this.wake) this.wake.visible = false;
    if (bike) this.crank += dt * speed * 1.34;
    this.roll = step?.sway ?? 0;
    const run = step?.run ?? MathUtils.smoothstep(speed, 2.1, 4.8);
    const lean = driving
      ? .075
      : seated
      ? -.075
      : bike
      ? -.49
      : flight
      ? -.21 - moving * .57
      : -.048 * (step?.weight ?? moving) - .182 * run - .57 * crouch;
    const hip = seated
      ? .095
      : bike
      ? 1.004
      : flight
      ? .966 + .026 * Math.sin(this.time * 3)
      : step
      ? pelvis.position.y
      : .9;
    if (!step) pelvis.position.set(0, hip, bike ? .14 : 0);
    // Look into a corner before the stride lines up with it. Bank the
    // shoulders under load only, leaving stationary hand poses anchored.
    const steer = step?.steering ?? 0;
    const bank = steer * (step?.weight ?? 0) * (.035 + .065 * run);
    torso.rotation.set(
      lean,
      step ? -(.18 + .10 * run) * step.twist : 0,
      step ? -.057 * step.sway + bank : 0,
    );
    head.rotation.set(
      -lean * .74 - .192 * crouch + .017 * Math.sin(this.time * 1.77),
      -(pelvis.rotation.y + torso.rotation.y) * .78 + .21 * steer,
      mode === "walk" && grounded
        ? .011 * Math.sin(this.time * 1.9) - .62 * bank +
          .073 * Math.sin(Math.min(1, this.wave / 1.7) * Math.PI)
        : 0,
    );
    // Near the serving pass, acknowledge with a small nod and the same
    // smile. The arms keep their normal walking or carrying pose.
    if (this.wave < .6 && this.waveReach < 1) {
      const nod = MathUtils.smoothstep(this.wave, 0, .24) -
        MathUtils.smoothstep(this.wave, .24, .6);
      head.rotation.x -= .22 * nod * (1 - this.waveReach);
    }
    flame.scale.y = .81 + Math.sin(this.time * 31) * .13 + speed * .014;

    for (
      const { side, thigh, shin, foot, shoulderJoint: upper, elbow } of limbs
    ) {
      if (!step) {
        let forward = 0, down = 0, pitch = 0;
        if (driving) {
          forward = .61;
          down = .30;
          pitch = .43;
        } else if (seated) {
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
        const bend = kneeFlex(Math.hypot(forward, down));
        thigh.rotation.set(Math.atan2(forward, down) + hipFlex(bend), 0, 0);
        shin.rotation.x = -bend;
        foot.rotation.x = pitch - thigh.rotation.x - shin.rotation.x;
        thigh.position.x = side * (bike ? .12 : .098);
      }

      // Counter-swing while walking. When riding, solve from the tipped
      // shoulders to the actual handlebar grips in the bike's local frame.
      if (driving) {
        // Resolve each grip in torso space, then bend the elbow toward the rim.
        const grip = this.grip.set(side * .17, 0, 0);
        if (wheel) {
          grip.applyQuaternion(wheel);
        }
        grip.add(wheelCentre).sub(driverSeat);
        grip.y -= hip;
        grip.applyAxisAngle(xAxis, -lean);
        grip.x -= side * .207;
        grip.y -= shoulder;
        const flex = Math.acos(Math.min(1, grip.length() / (2 * arm)));
        upper.rotation.set(
          Math.atan2(Math.hypot(grip.x, grip.z), -grip.y) - flex,
          Math.atan2(-grip.x, -grip.z),
          0,
        );
        elbow.rotation.set(2 * flex, 0, 0);
      } else if (bike) {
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
          ? this.waveReach *
            MathUtils.smoothstep(this.wave, 0, seated ? .45 : .31) *
            (1 - MathUtils.smoothstep(this.wave, 1.34, 1.74))
          : 0;
        if (side > 0) this.gesture.z = wave;
        const spread = seated ? .06 : flight ? .49 : jumping ? .71 : .096;
        let swing = seated
          ? .42
          : flight
          ? .02
          : step
          ? -.16 - .11 * run - side * step.weight * (.36 + .44 * run) *
              Math.cos(step.swing - .18)
          : -.16 - .134 * run;
        let flex = step
          ? .24 + .52 * crouch + .09 * step.weight + 1.06 * run -
            side * step.weight * (.10 + .13 * run) * Math.cos(step.swing - .58)
          : seated
          ? .84
          : .24 + .86 * run;
        // Keep a smaller counter-swing while approaching the serving
        // pans. Both hands must stay close through the last braking step.
        if (step && this.waveReach < 1) {
          const tuck = .74 * (1 - this.waveReach);
          swing += (-.16 - swing) * tuck;
          flex += (.24 + .52 * crouch - flex) * tuck;
        }
        upper.rotation.set(
          (swing + 1.02 * crouch) * (1 - wave),
          0,
          side * spread + wave * ((seated ? 1.39 : 1.51) - spread),
        );
        elbow.rotation.set(
          flex * (1 - wave),
          0,
          wave *
            ((seated ? 1.81 : 1.4) +
              (seated ? .26 : .39) * Math.sin(this.wave * 14)),
        );
      }
    }
    if (this.handsOnLap) restHands(this.rig, !!this.figure, this.gesture.z);
  }
  detail(models?: Wardrobe, visitor = 0) {
    if (this.figure?.models !== models) {
      this.figure?.dispose();
      this.figure = models && this.root.visible
        ? new Figure(
          models,
          this.faceMotion,
          this.girl,
          this.suit,
          visitor,
          this.student,
          this.reading,
          this.gesture,
        )
        : undefined;
      if (this.figure) this.root.add(this.figure.root);
      // Refit on the very first frame of a detail switch, before the
      // longer forearm would move the fingers through the trousers.
      if (this.handsOnLap && !this.gesture.z) {
        restHands(this.rig, !!this.figure, 0);
      }
    }
    if (!this.root.visible) return;
    this.figure?.sync(
      this.rig,
      this.time,
      this.roll,
      this.girl,
      this.suit,
      !!this.bag?.visible,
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
