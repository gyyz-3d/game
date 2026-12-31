import { Group, InstancedMesh, MeshLambertMaterial, Object3D } from "three";
import { menu } from "./dining-menu";
import { Form } from "./student-form";

const milk = 0xfffbef, teal = 0x176560, cuff = 0xbedcd7, skin = 0xe4a27d;
const dark = 0x352732, steel = 0x9cb7be;

function jacket() {
  const f = new Form();
  f.loft(milk, [
    [.75, .24, .163],
    [1.1, .22, .172],
    [1.32, .238, .152],
    [1.4, .185, .125],
    [1.44, .08, .07],
    [1.44, 0, 0],
  ]);
  f.loft(teal, [[.74, .252, .172], [.98, .24, .181], [1, .236, .18]]);
  f.loft(skin, [[1.405, .066, .064], [1.57, .065, .063]]);
  f.loft(teal, [[1.39, .152, .134], [1.43, .114, .098], [1.466, .079, .081], [
    1.466,
    0,
    0,
  ]]);
  f.oval(0xe76c39, 0, 1.416, -.118, .034, .033, .028);
  for (const s of [-1, 1]) {
    f.strand(milk, [[s * .16, 1.356, 0, .078], [s * .227, 1.32, -.045, .092], [
      s * .259,
      1.116,
      -.115,
      .075,
    ]], 10);
    for (let i = 0; i < 4; i++) {
      f.oval(
        teal,
        s * .068,
        1.32 - i * .085,
        -.145 - i * .005,
        .012,
        .012,
        .012,
        6,
      );
    }
    f.strand(0x324655, [[s * .113, 0, 0, .088], [s * .113, .81, 0, .115]], 8);
    f.oval(dark, s * .113, .058, -.036, .103, .058, .15);
  }
  // Left arm holds a blue-rimmed rice bowl out over the counter.
  f.strand(milk, [[-.259, 1.116, -.115, .075], [-.24, 1.134, -.165, .072], [
    -.16,
    1.24,
    -.39,
    .052,
  ]]);
  f.strand(cuff, [[-.175, 1.22, -.35, .058], [-.16, 1.24, -.39, .057]]);
  f.oval(skin, -.122, 1.25, -.435, .062, .038, .073);
  f.loft(0xe4eef3, [
    [1.274, .061, .061, -.435, -.108],
    [1.305, .089, .089, -.435, -.108],
    [1.362, .117, .117, -.435, -.108],
    [1.362, .10, .10, -.435, -.108],
    [1.303, 0, 0, -.435, -.108],
  ], 16);
  f.loft(0x285676, [[1.341, .11, .11, -.435, -.108], [
    1.354,
    .116,
    .116,
    -.435,
    -.108,
  ]], 16);
  return f.geometry();
}
function portrait() {
  const f = new Form();
  f.loft(skin, [
    [-.013, .046, .053, -.041],
    [.029, .089, .093, -.015],
    [.091, .114, .112],
    [.16, .115, .113],
    [.23, .096, .094],
    [.243, 0, 0],
  ], 16);
  for (const s of [-1, 1]) {
    f.oval(skin, s * .111, .095, 0, .02, .029, .017);
    f.oval(0xdf876d, s * .068, .068, -.083, .021, .009, .009);
    f.oval(dark, s * .043, .111, -.103, .009, .014, .008);
    f.oval(milk, s * .041, .115, -.11, .003, .004, .002, 5);
    f.strand(dark, [[s * .022, .136, -.112, .003], [
      s * .047,
      .143,
      -.104,
      .006,
    ], [s * .067, .135, -.093, .002]]);
    f.oval(dark, s * .101, .16, -.028, .018, .054, .043);
  }
  f.oval(skin, 0, .078, -.106, .013, .01, .016);
  f.strand(0x96493a, [[-.028, .05, -.104, .003], [0, .042, -.111, .005], [
    .028,
    .05,
    -.104,
    .003,
  ]]);
  // Pleated toque and coloured hatband.
  f.loft(milk, [
    [.163, .122, .125],
    [.224, .127, .13],
    [.249, .155, .15],
    [.31, .15, .147],
    [.337, .115, .109],
    [.34, 0, 0],
  ], 16);
  f.loft(teal, [[.176, .125, .128], [.194, .128, .131]], 16);
  for (let i = 0; i < 11; i++) {
    const a = i * Math.PI * 2 / 11;
    f.oval(
      milk,
      .117 * Math.cos(a),
      .28,
      .117 * Math.sin(a),
      .05,
      .063,
      .05,
      6,
    );
  }
  return f.geometry();
}
function ladleArm() {
  const f = new Form();
  f.oval(milk, 0, 0, 0, .075, .073, .072);
  f.strand(milk, [[0, 0, 0, .074], [-.033, .067, -.14, .067], [
    -.08,
    .126,
    -.296,
    .057,
  ]], 10);
  f.strand(cuff, [[-.066, .105, -.25, .062], [-.081, .13, -.301, .057]]);
  f.oval(skin, -.094, .144, -.34, .054, .047, .066);
  f.strand(steel, [[-.075, .198, -.26, .012], [-.12, .064, -.586, .011], [
    -.13,
    -.009,
    -.694,
    .013,
  ]]);
  f.strand(teal, [[-.073, .206, -.25, .02], [-.107, .102, -.444, .019]]);
  f.loft(steel, [
    [-.033, 0, 0, -.74, -.13],
    [-.012, .062, .065, -.74, -.13],
    [.026, .076, .081, -.74, -.13],
    [.026, .07, .076, -.74, -.13],
    [-.018, 0, 0, -.74, -.13],
  ]);
  return f.geometry();
}

// Three original workers stand behind windows 1, 2 and 4. Leave them in the
// shell and use the free side of those bays for the foreground servers.
const offsets = [.63, .63, 0, -.61, 0];
export class Kitchen {
  readonly root = new Group();
  private readonly arm: InstancedMesh;
  private readonly head: InstancedMesh;
  private readonly pivot = new Object3D();
  private elapsed = 0;
  private serving = -1;
  private remaining = 0;
  constructor() {
    const cloth = new MeshLambertMaterial({ vertexColors: true });
    const batch = (geometry: ReturnType<Form["geometry"]>) => {
      const mesh = new InstancedMesh(geometry, cloth, menu.length);
      this.root.add(mesh);
      return mesh;
    };
    const body = batch(jacket());
    this.head = batch(portrait());
    this.arm = batch(ladleArm());
    this.root.name = "dining-chefs";
    this.pivot.rotation.y = Math.PI / 2;
    for (const [i, { z }] of menu.entries()) {
      this.pivot.position.set(11.29, 0, z + offsets[i]);
      this.pivot.updateMatrix();
      body.setMatrixAt(i, this.pivot.matrix);
    }
    this.update(0);
    this.arm.computeBoundingSphere();
    this.arm.boundingSphere!.radius += .72;
  }
  order(index: number) {
    this.serving = index;
    this.remaining = 1.6;
  }
  update(dt: number) {
    this.elapsed += dt;
    this.remaining = Math.max(0, this.remaining - dt);
    for (let i = 0; i < menu.length; i++) {
      const z = menu[i].z + offsets[i], t = this.elapsed * 1.62 + i * 1.9;
      const pulse = this.serving === i
        ? Math.sin(Math.PI * this.remaining / 1.6) ** 2
        : 0;
      const lift = Math.max(pulse, (.5 + .5 * Math.sin(t)) ** 2 * .67);
      this.pivot.position.set(11.29, 1.478, z);
      this.pivot.rotation.set(
        -.21 + .17 * lift - .13 * pulse,
        Math.PI / 2 + .12 * Math.cos(t),
        0,
        "YXZ",
      );
      this.pivot.updateMatrix();
      this.head.setMatrixAt(i, this.pivot.matrix);
      this.pivot.position.set(11.175, 1.116, z - .259);
      this.pivot.rotation.set(
        .046 + .48 * lift,
        Math.PI / 2 + .42 * lift + .08 * Math.cos(t),
        0,
        "YXZ",
      );
      this.pivot.updateMatrix();
      this.arm.setMatrixAt(i, this.pivot.matrix);
    }
    this.head.instanceMatrix.needsUpdate =
      this.arm.instanceMatrix.needsUpdate =
        true;
  }
}
