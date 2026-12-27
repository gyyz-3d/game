import {
  type BufferGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  type Object3D,
  type Texture,
  Vector4,
} from "three";
import type { Costume, Suit } from "./avatar";
import { release, type Stream } from "./stream";
import { fabric } from "./walker-material";

// The base meshes are shared by every nearby student. Only a 14-matrix pose
// and the colours of one Lambert material are different per person.
export class Wardrobe {
  private geometry = new Map<string, BufferGeometry>();
  constructor(private source: Group, readonly thread: Texture) {
    for (const part of source.children) {
      if (part instanceof Mesh) this.geometry.set(part.name, part.geometry);
    }
  }
  part(name: string) {
    return this.geometry.get(name)!;
  }
  lunch() {
    const result = new Group();
    const meal = this.part("tray").clone().translate(0, -1.096, .362);
    result.add(new Mesh(meal, new MeshLambertMaterial({ vertexColors: true })));
    return result;
  }
  dispose() {
    release(this.source);
  }
}

// Start after the first interactive frame. A slow download or a failed detail
// request leaves the procedural characters in place.
export class Cast {
  current?: Wardrobe;
  private key = "";
  private thread?: Texture;
  private pending = false;
  private closed = false;
  constructor(private stream: Stream, private unavailable: () => void) {}
  models(enabled: boolean) {
    if (!enabled) return;
    const name = this.stream.model("walker");
    if (!this.pending && this.key !== name) {
      this.key = name;
      this.pending = true;
      void this.load(name).catch(this.unavailable).finally(() =>
        this.pending = false
      );
    }
    return this.current;
  }
  private async load(name: string) {
    if (!this.thread) {
      const image = await this.stream.texture("thread");
      if (this.closed) {
        image.dispose();
        return;
      }
      this.thread = image;
    }
    const source = await this.stream.parse(name);
    if (this.closed) {
      release(source);
      return;
    }
    this.current?.dispose();
    this.current = new Wardrobe(source, this.thread);
  }
  dispose() {
    this.closed = true;
    this.current?.dispose();
    this.thread?.dispose();
  }
}

// Pivots recovered from adjacent 4.2 pose matrices, in metres, Y up.
// Elbows stay on the shoulder axis. Aligning the visible centre of each
// forearm instead makes a gap where it meets the short sleeve.
const pivot = [
  [0, .918],
  [0, .928],
  [0, 1.487],
  [-.098, .918],
  [-.098, .499],
  [-.098, .096],
  [.098, .918],
  [.098, .499],
  [.098, .096],
  [-.22, 1.368],
  [-.22, 1.079],
  [.22, 1.368],
  [.22, 1.079],
  [0, .918],
];
const inverse = pivot.map(([x, y]) => new Matrix4().makeTranslation(-x, -y, 0));
const guestFaces = [1, 1, 3, 5, 4];

export class Figure {
  readonly root = new Group();
  private joints = inverse.map(() => new Matrix4());
  private motion = new Vector4();
  private look = new Vector4();
  private fabric;
  private head;
  private jacket;
  private bag;
  private jet;
  private meal;
  constructor(readonly models: Wardrobe) {
    this.fabric = fabric(this.joints, this.motion, this.look, models.thread);
    const part = (name: string) => {
      const mesh = new Mesh(models.part(name), this.fabric.material);
      this.root.add(mesh);
      return mesh;
    };
    part("body");
    this.head = part("face0");
    this.jacket = part("outfit1");
    this.bag = part("backpack");
    this.jet = part("jetpack");
    this.meal = part("tray");
  }
  private bind(index: number, node: Object3D, parent: number, lateral = 0) {
    const [x, y] = pivot[index];
    this.joints[index].makeRotationFromQuaternion(node.quaternion)
      .setPosition(x + lateral, y, 0)
      .multiply(inverse[index]).premultiply(this.joints[parent]);
  }
  sync(
    rig: Costume,
    time: number,
    step: number,
    wave: number,
    girl: boolean,
    suit: Suit,
    bag: boolean,
    meal: boolean,
    visitor: number,
  ) {
    const { pelvis, torso, head, limbs, shell } = rig;
    this.root.visible = pelvis.visible;
    pelvis.visible = false;
    if (!this.root.visible) return;
    pelvis.updateMatrix();
    this.joints[0].multiplyMatrices(pelvis.matrix, inverse[0]);
    this.bind(1, torso, 0);
    this.bind(2, head, 1);
    for (let i = 0; i < 2; i++) {
      const k = i * 3 + 3, a = i * 2 + 9;
      const { thigh, shin, foot, shoulderJoint, elbow } = limbs[i];
      if (meal) {
        shoulderJoint.rotation.set(.21, 0, .08 * (2 * i - 1));
        elbow.rotation.set(1.5, 0, 0);
      }
      this.bind(k, thigh, 0, thigh.position.x - pivot[k][0]);
      this.bind(k + 1, shin, k);
      this.bind(k + 2, foot, k + 1);
      this.bind(a, shoulderJoint, 1);
      this.bind(a + 1, elbow, a);
    }
    this.joints[13].copy(this.joints[1]);
    const outfit = visitor >= 4 ? visitor : suit + 1;
    const face = visitor >= 4
      ? guestFaces[visitor - 4]
      : visitor === 1
      ? (girl ? 2 : 7)
      : visitor === 2
      ? (girl ? 6 : 0)
      : Number(girl);
    this.jacket.geometry = this.models.part("outfit" + outfit);
    this.head.geometry = this.models.part("face" + face);
    this.jet.visible = shell.visible;
    this.bag.visible = bag;
    this.meal.visible = meal;
    this.fabric.tint(outfit, girl);
    this.look.set(
      Number(face === 1 || face === 2 || face === 6),
      outfit,
      Math.abs(step),
      0,
    );
    const blink = Math.max(
      0,
      1 - Math.abs((time + .113 * face) % 3.7 - 1.57) / .088,
    );
    this.motion.set(
      time,
      step,
      blink,
      wave < 1.9 ? .55 + .45 * Math.sin(time * 17) : 0,
    );
  }
  dispose() {
    this.root.removeFromParent();
    this.fabric.material.dispose();
  }
}
