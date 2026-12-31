import {
  Group,
  MathUtils,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Vector3,
} from "three";
import type { Avatar } from "./avatar";
import { ingredient, menu } from "./dining-menu";
import { release } from "./stream";
import { chopstickTip } from "./walker-hands";
import { Form } from "./student-form";
import type { Pose, Vec3 } from "./types";

const porcelain = 0xfdf6e7, blue = 0x2c6d86;
const forward = new Vector3(0, 0, 1);
const ease = MathUtils.smoothstep;
function tableware() {
  const f = new Form();
  // Bevelled steel tray. Keep both the dropped and empty dish in this mesh.
  const corners = (y: number, w: number, d: number): Vec3[] => [
    [-w + .02, y, -d],
    [-w, y, -d + .02],
    [-w, y, d - .02],
    [-w + .02, y, d],
    [w - .02, y, d],
    [w, y, d - .02],
    [w, y, -d + .02],
    [w - .02, y, -d],
  ];
  let ring = corners(0, .205, .12);
  f.patch(0x4c6569, ...ring.slice().reverse());
  for (
    const [y, w, d, c] of [[.022, .22, .135, 0x628590], [
      .022,
      .212,
      .127,
      0xd1e3e1,
    ], [.009, .201, .116, 0x819d9f]]
  ) {
    const next = corners(y, w, d);
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      f.patch(c, ring[i], ring[j], next[j], next[i]);
    }
    ring = next;
  }
  f.patch(0xb2c8c7, ...ring);
  const bowl = (x: number, z: number, r: number, h: number, rim: number) => {
    f.loft(rim, [[.009, r * .53, r * .53, z, x], [
      .019,
      r * .53,
      r * .53,
      z,
      x,
    ]], 20);
    f.loft(porcelain, [
      [.018, r * .53, r * .53, z, x],
      [h * .56, r * .83, r * .83, z, x],
      [h - .012, r * .98, r * .98, z, x],
    ], 20);
    f.loft(porcelain, [
      [h - .005, r * .9, r * .9, z, x],
      [h * .57, r * .74, r * .74, z, x],
      [.026, r * .45, r * .45, z, x],
      [.026, 0, 0, z, x],
    ], 20);
    f.loft(rim, [
      [h - .012, r * .98, r * .98, z, x],
      [
        h,
        r * 1.015,
        r * 1.015,
        z,
        x,
      ],
      [h, r * .9, r * .9, z, x],
      [h - .005, r * .9, r * .9, z, x],
    ], 20);
  };
  bowl(-.085, 0, .1, .092, blue);
  bowl(.083, -.045, .068, .075, 0x237569);
  bowl(.07, .073, .044, .046, 0xa55232);
  // The porcelain rest props the sticks above the rim, forward of the pinch.
  f.loft(blue, [
    [.009, .018, .012, -.035, .187],
    [.024, .015, .009, -.035, .187],
    [.027, .019, .01, -.035, .187],
    [.027, 0, 0, -.035, .187],
  ]);
  // Porcelain soup spoon.
  f.oval(porcelain, -.184, .035, -.066, .018, .009, .028);
  f.strand(porcelain, [[-.184, .035, -.058, .01], [-.196, .022, .089, .011], [
    -.196,
    .022,
    .097,
    0,
  ]]);
  return f.geometry();
}

function portions(index: number) {
  const [sauce, , , spice] = menu[index].recipe;
  const f = new Form();
  f.oval(sauce, -.085, .08, 0, .091, .012, .091, 20);
  f.oval(0xfffbeb, .083, .073, -.045, .061, .028, .061, 16);
  f.oval(0x992814, .07, .04, .073, .038, .005, .038, 16);
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4, r = Math.sqrt(i) * .018;
    const { x, z, cube, color, depth } = ingredient(index, i);
    const y = .099 + .006 * Math.cos(3 * a);
    if (cube) {
      f.loft(color, [
        [y - .012, .023, .022, z, x],
        [y + .01, .023, .022, z, x],
        [y + .012, 0, 0, z, x],
      ], 4);
    } else {
      f.oval(
        color,
        x,
        y,
        z,
        .018,
        index === 3 ? .006 : .011,
        depth,
        7,
      );
    }
    if (i % 2) {
      f.oval(spice, x, y + (index === 3 ? .007 : .011), z, .008, .004, .005, 5);
    }
    f.oval(
      i % 3 ? 0xffedd1 : 0xfffbeb,
      .083 + Math.sin(a) * r * .66,
      .097 - r * .133,
      -.045 + Math.cos(a) * r * .66,
      .006,
      .005,
      .004,
      5,
    );
    f.oval(
      i % 2 ? 0xffcc76 : 0x7fb330,
      .07 + .023 * Math.sin(a),
      .046,
      .073 + .023 * Math.cos(a),
      .004,
      .002,
      .003,
      5,
    );
  }
  return f.geometry();
}

function utensils() {
  const f = new Form();
  for (const s of [-1, 1]) {
    f.strand(0x774122, [
      [s * .004, 0, 0, .0023],
      [s * .01, 0, .207, .004],
      [s * .01, 0, .212, .004, 0xeeb74f],
      [s * .01, 0, .221, .004, 0x9b2419],
      [s * .01, 0, .234, .004, 0x9b2419],
      [s * .01, 0, .236, 0],
    ]);
  }
  return f.geometry();
}

export class Tray {
  readonly root = new Group();
  private readonly food: Mesh;
  private readonly sticks: Mesh;
  private readonly bite: Mesh;
  private readonly direction = new Vector3();
  private readonly hands = new Group();
  private readonly inverse = new Matrix4();
  private readonly tip = new Vector3();
  constructor(readonly index: number) {
    const material = new MeshLambertMaterial({ vertexColors: true });
    this.root.name = "dining-tray";
    this.food = new Mesh(portions(index), material);
    this.sticks = new Mesh(utensils(), material);
    const piece = new Form();
    piece.oval(menu[index].recipe[1], 0, 0, 0, .014, .011, .012);
    piece.oval(menu[index].recipe[3], 0, .01, 0, .006, .003, .004);
    this.bite = piece.mesh(material);
    this.root.add(
      new Mesh(tableware(), material),
      this.food,
      this.sticks,
      this.bite,
    );
    this.rest();
  }
  private rest() {
    this.sticks.position.set(.187, .0115, -.114);
    this.sticks.rotation.set(-Math.atan2(.0445, .183), 0, 0);
    this.bite.visible = false;
  }
  // Reuse the current uniform's sleeves and animated grip. The full avatar
  // stays hidden in first person. Its geometry/material remain avatar-owned.
  private sleeves(avatar: Avatar, lift = 0) {
    if (avatar.root.visible) {
      this.hands.removeFromParent();
      return;
    }
    if (!this.hands.parent) this.root.add(this.hands);
    this.hands.position.y = lift;
    this.root.updateWorldMatrix(true, false);
    this.inverse.copy(this.root.matrixWorld).invert();
    for (const [i, { elbow }] of avatar.shadowRig.limbs.entries()) {
      const hand = this.hands.children[i] as Mesh | undefined ??
        elbow.clone(false);
      if (!hand.parent) this.hands.add(hand);
      hand.geometry = elbow.geometry;
      hand.material = elbow.material;
      hand.matrixAutoUpdate = false;
      elbow.updateWorldMatrix(true, false);
      hand.matrix.multiplyMatrices(this.inverse, elbow.matrixWorld);
      hand.matrixWorldNeedsUpdate = true;
    }
  }
  dispose() {
    this.hands.removeFromParent();
    release(this.root);
  }
  carry(avatar: Avatar, detailed: boolean) {
    const { root } = avatar;
    // A sibling of the player so looking down still reveals the tray in
    // first person, when the player mesh and its descendants are hidden.
    this.root.quaternion.copy(root.quaternion);
    // Lower the leading rim under the 1.256 m glass shelf at full reach.
    const tuck = ease(root.position.x, 9.01, 9.13);
    this.root.position.copy(
      avatar.carry(detailed && root.visible, .362 - .056 * tuck, .03 * tuck),
    );
    const lift = !root.visible ? .055 * (1 - tuck) : 0;
    this.root.position.y += lift;
    this.root.position.applyQuaternion(root.quaternion).add(root.position);
    this.sleeves(avatar, lift);
  }
  place(seat: Pose) {
    this.root.quaternion.identity();
    this.root.position.set(seat.x, .938, seat.z - .427);
  }
  finish() {
    this.hands.removeFromParent();
    this.food.visible = false;
    this.rest();
  }
  eat(t: number, avatar?: Avatar, detailed = false) {
    this.root.position.y = Math.max(.793, .938 - t * .45);
    if (t >= 4.65) {
      this.finish();
      return;
    }
    const remaining = 1 - ease(t, 1.91, 3.97);
    this.food.scale.y = remaining;
    this.food.position.y = .025 * (1 - remaining);
    if (!avatar) return;
    const amount = MathUtils.clamp(
      Math.min((t - .05) / .60, (4.65 - t) / .60),
      0,
      1,
    );
    const hd = detailed && avatar.root.visible;
    const hand = avatar.dine(t, hd, amount);
    this.sleeves(avatar);
    if (amount <= .5) {
      this.rest();
      return;
    }
    const lift = ease(t, .65, 2.05) * (1 - ease(t, 2.55, 4.05));
    chopstickTip(this.tip, amount, lift, hd);
    this.direction.subVectors(hand, this.tip).normalize();
    this.tip.y -= .328;
    this.tip.z += .427;
    this.sticks.position.copy(this.tip);
    this.sticks.quaternion.setFromUnitVectors(forward, this.direction);
    this.bite.visible = t > .61 && t < 2.35;
    this.bite.position.copy(this.tip);
    this.bite.scale.setScalar(1 - ease(t, 2.08, 2.35));
  }
}
