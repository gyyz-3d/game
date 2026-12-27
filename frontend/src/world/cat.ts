import {
  DoubleSide,
  Group,
  MathUtils,
  Matrix4,
  MeshLambertMaterial,
  type PerspectiveCamera,
  Quaternion,
  Vector3,
} from "three";
import { Form, shadow } from "./avatar";
import type { Pose } from "./types";

const ginger = 0xe78d3d, honey = 0xffbc68, stripe = 0xaf5227;
const cream = 0xfff3dc, pink = 0xe58977, ink = 0x3e2827;

function tabbyBody() {
  const body = new Form();
  // Seated haunches, a tapered back, a white bib, and four short socks.
  body.loft(ginger, [
    [.009, 0, 0, .062],
    [.022, .079, .103, .067],
    [.094, .088, .124, .05],
    [.15, .087, .121, .033],
    [.24, .076, .085, -.009],
    [.297, .061, .061, -.045],
    [.348, 0, 0, -.057],
  ], 16);
  body.loft(cream, [
    [.067, 0, 0, -.053],
    [.19, .04, .033, -.066],
    [.218, .047, .033, -.073],
    [.239, .044, .034, -.073],
    [.3, .051, .047, -.081],
    [.327, 0, 0, -.071],
  ]);
  for (const side of [-1, 1]) {
    body.oval(honey, .065 * side, .078, .05, .052, .071, .081);
    body.oval(cream, .082 * side, .029, -.008, .034, .023, .066);
    const x = .039 * side;
    body.loft(ginger, [
      [.061, .02, .023, -.104, x],
      [.129, .025, .026, -.087, x],
      [.202, .033, .038, -.065, x],
      [.244, .015, .02, -.041, x],
    ]);
    body.loft(cream, [[.015, .022, .023, -.112, x], [
      .064,
      .021,
      .024,
      -.104,
      x,
    ], [.084, .022, .023, -.099, x, .006]]);
    body.oval(cream, x, .023, -.132, .026, .022, .04);
    for (const toe of [-.008, .008]) {
      body.strand(0xe2c59d, [[x + toe, .013, -.166, 0], [
        x + toe,
        .024,
        -.171,
        .001,
      ], [x + toe, .037, -.159, 0]], 4);
    }
    for (let i = 0; i < 3; i++) {
      const y = .168 + i * .025;
      // Taper the markings into the changing section of the spine.
      body.strand(stripe, [[.061 * side, y + .018, .066 - i * .015, 0], [
        (.083 - i * .003) * side,
        y,
        .024 - i * .012,
        .005,
      ], [.069 * side, y - .02, -.022 - i * .009, 0]]);
    }
  }
  return body;
}

function tabbyFace() {
  const head = new Form(), eyes = new Form();
  head.loft(ginger, [
    [-.074, 0, 0, -.027],
    [-.053, .054, .051, -.019],
    [-.032, .084, .067, -.009],
    [.009, .088, .079],
    [.043, .077, .073, .007],
    [.063, .056, .051, .01],
    [.074, 0, 0, .006],
  ], 20);
  for (const s of [-1, 1]) {
    head.loft(ginger, [
      [.009, .041, .034, .008, .048 * s],
      [.055, .037, .027, .009, .056 * s],
      [.105, .012, .01, .017, .077 * s],
      [.114, 0, 0, .018, .08 * s],
    ], 8);
    head.patch(pink, [.035 * s, .054, -.025], [.076 * s, .098, -.003], [
      .082 * s,
      .042,
      -.023,
    ]);
    // White chin and whisker pads under the triangular nose.
    head.oval(cream, .021 * s, -.032, -.07, .035, .027, .026, 12);
    head.patch(cream, [0, .015, -.081], [.028 * s, -.032, -.09], [
      0,
      -.045,
      -.095,
    ]);
    for (let i = 0; i < 3; i++) {
      const y = -.024 - i * .004;
      head.strand(cream, [[s * .039, y, -.091, .0009], [
        s * .078,
        y - i * .004,
        -.104,
        .00065,
      ], [s * (.133 - .008 * i), y + .014 - i * .016, -.115, .00015]], 4);
      head.oval(stripe, .029 * s, y + .002, -.095, .0015, .001, .001);
    }
    // The cheek stripes follow the curve of the muzzle.
    for (let i = 0; i < 2; i++) {
      const y = -.009 - i * .015;
      head.strand(stripe, [[.084 * s, y + .009, -.017, .003], [
        .073 * s,
        y,
        -.042,
        .005,
      ], [.055 * s, y - .006, -.062, .0007]]);
    }
    head.strand(stripe, [[.021 * s, .064, -.038, .005], [
      .019 * s,
      .049,
      -.061,
      .004,
    ], [.016 * s, .026, -.075, .001]]);
    head.strand(stripe, [[.056 * s, .051, -.043, .003], [
      .042 * s,
      .042,
      -.059,
      .004,
    ], [.031 * s, .037, -.07, .0002]]);
    const x = .039 * s;
    eyes.oval(ink, x, 0, -.069, .018, .016, .011, 16);
    eyes.oval(0xa1ac57, x, -.0006, -.072, .015, .014, .01, 16);
    eyes.oval(0x211c1c, x, -.0005, -.079, .009, .013, .005, 12);
    eyes.oval(0xfffef7, x - .003, .006, -.084, .0035, .0035, .002, 12);
    head.strand(ink, [[0, -.03, -.097, .001], [.006 * s, -.034, -.097, .0015], [
      .014 * s,
      -.035,
      -.097,
      .0006,
    ]], 4);
  }
  head.oval(cream, 0, -.05, -.067, .03, .018, .023);
  head.strand(stripe, [[0, .068, -.032, .005], [0, .045, -.067, .006], [
    0,
    .018,
    -.08,
    .001,
  ]]);
  head.patch(ink, [-.013, -.016, -.098], [.013, -.016, -.098], [
    0,
    -.031,
    -.098,
  ]);
  head.patch(pink, [-.011, -.016, -.099], [.011, -.016, -.099], [
    0,
    -.027,
    -.099,
  ]);
  return { head, eyes };
}

function kitten() {
  const fur = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  const contact = shadow();
  contact.scale.set(.52, 1, .86);
  contact.position.y = .002;
  const body = tabbyBody().mesh(fur);
  const face = tabbyFace();
  const head = face.head.mesh(fur), eyes = face.eyes.mesh(fur);
  eyes.position.y = .009;
  head.position.set(0, .328, -.074);
  head.add(eyes);
  body.add(head);

  const curl = new Form();
  curl.strand(ginger, [
    [0, .067, 0, .024],
    [-.031, .045, .061, .023],
    [-.086, .027, .07, .023],
    [-.101, .026, .067, .023, stripe],
    [-.116, .025, .062, .023, stripe],
    [-.13, .024, .055, .023],
    [-.155, .024, .035, .022],
    [-.177, .024, .011, .022],
    [-.184, .023, 0, .022, stripe],
    [-.19, .023, -.014, .022, stripe],
    [-.195, .023, -.025, .021],
    [-.207, .022, -.067, .021],
    [-.215, .022, -.094, .021],
    [-.22, .023, -.105, .021, stripe],
    [-.228, .024, -.118, .021, stripe],
    [-.235, .025, -.127, .021],
    [-.255, .033, -.143, .019],
    [-.277, .045, -.151, .016],
    [-.294, .055, -.151, .012, honey],
    [-.301, .06, -.148, 0, cream],
  ], 12);
  const tail = curl.mesh(fur);
  tail.position.z = .107;
  return { body, head, eyes, tail, contact, fur };
}

/** The 4210 cat encounter belongs to the residence-area viewpoint, separate
 * from the dorm-room entrance. Its framing never writes to the player's pose. */
export class CampusCat {
  readonly root = new Group();
  watching = false;
  private model?: ReturnType<typeof kitten>;
  private readonly aim = new Vector3();
  private readonly lens = new Vector3();
  private readonly look = new Quaternion();
  private readonly basis = new Matrix4();
  private readonly start = new Vector3();
  private elapsed = 0;
  private progress = 0;
  constructor(residences: Pose) {
    // The lawn in this part of the GLB is y=0; the walking surface is y=.08.
    this.root.position.set(residences.x + 2.2, .002, residences.z - 2.32);
    this.root.rotation.y = 2.06;
    this.root.visible = false;
  }
  nearby(p: Pose) {
    const { x, z } = this.root.position;
    return p.y < .82 && Math.hypot(p.x - x, p.z - z) < 3.65;
  }
  toggle() {
    this.watching = !this.watching;
    return this.watching;
  }
  update(dt: number, camera: PerspectiveCamera, p: Pose, active: boolean) {
    const { x, z } = this.root.position;
    const dx = p.x - x, dz = p.z - z;
    this.root.visible = active && dx * dx + dz * dz < 32 * 32;
    if (!this.root.visible) {
      this.watching = false;
      this.progress = 0;
      return 0;
    }
    if (!this.model) {
      this.model = kitten();
      const { body, tail, contact } = this.model;
      this.root.add(body, tail, contact);
    }
    if (this.watching) {
      if (this.progress === 0) this.start.set(p.x, p.y, p.z);
      const distance = Math.hypot(
        p.x - this.start.x,
        p.y - this.start.y,
        p.z - this.start.z,
      );
      if (distance > .14 || !this.nearby(p)) this.watching = false;
    }
    this.elapsed += dt;
    this.progress = MathUtils.clamp(
      this.progress + dt * (this.watching ? 1.64 : -2.4),
      0,
      1,
    );
    const t = this.elapsed, k = MathUtils.smoothstep(this.progress, 0, 1);
    const { body, head, eyes, tail } = this.model;
    const gaze = Math.atan2(-dx, -dz) - this.root.rotation.y;
    const bearing = Math.atan2(Math.sin(gaze), Math.cos(gaze));
    let turn = MathUtils.clamp(bearing, -.96, .96);
    // At arm's length look around the crouching player's shoulder.
    if (k > 0 && Math.hypot(this.start.x - x, this.start.z - z) < 1.38) {
      turn = MathUtils.lerp(turn, turn > 0 ? -.86 : .86, k);
    }
    body.scale.y = 1 + .009 * Math.sin(t * 3.8);
    head.rotation.y = MathUtils.damp(head.rotation.y, turn, 7, dt);
    head.rotation.x = .23 - .035 * k + .039 * Math.sin(t * 2.1);
    head.rotation.z = .034 * Math.sin(t * 1.9) + .145 * k;
    eyes.scale.y = .04 +
      .96 * MathUtils.smoothstep(Math.abs((t + 1.12) % 4.2 - 2.1), .013, .114);
    tail.rotation.y = .16 * Math.sin(t * 2.83) + .052 * Math.sin(t * 4.1);
    if (k === 0) return 0;

    // Arc past the shoulder instead of dollying through the third-person head.
    const yaw = this.root.rotation.y + turn;
    const radius = Math.max(.66, .439 / camera.aspect);
    // Leave room for the curled tail at the edge of a portrait view.
    const offset = camera.aspect < .7 ? .045 : 0;
    this.aim.set(
      x - .039 - offset * Math.cos(yaw),
      .239,
      z + .051 + offset * Math.sin(yaw),
    );
    this.lens.set(
      this.aim.x - radius * Math.sin(yaw),
      .53,
      this.aim.z - radius * Math.cos(yaw),
    );
    const arc = Math.sin(k * Math.PI) * .74;
    camera.position.lerp(this.lens, k);
    camera.position.x += arc * Math.cos(yaw);
    camera.position.z -= arc * Math.sin(yaw);
    this.basis.lookAt(camera.position, this.aim, camera.up);
    this.look.setFromRotationMatrix(this.basis);
    camera.quaternion.slerp(this.look, k);
    return k;
  }
  dispose() {
    this.root.removeFromParent();
    if (this.model) {
      const { body, eyes, head, tail, contact, fur } = this.model;
      for (const part of [body, eyes, head, tail, contact]) {
        part.geometry.dispose();
      }
      fur.dispose();
      contact.material.dispose();
    }
  }
}
