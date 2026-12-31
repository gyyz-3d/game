import {
  type BufferGeometry,
  Group,
  Matrix4,
  Mesh,
  type Object3D,
  Sphere,
  type Texture,
  Vector3,
  Vector4,
} from "three";
import type { Costume, Suit } from "./avatar";
import { release, type Stream } from "./stream";
import { trimGeometry } from "./walker-trim";
import { stitch } from "./walker-seams";
import type { Classmate } from "./walker-student";
import { fabric } from "./walker-material";

const poseBounds = () => new Sphere(new Vector3(0, .68, 0), 1.86);

// The base meshes are shared by every nearby student. Only a 14-matrix pose
// and the colours of one Lambert material are different per person.
export class Wardrobe {
  private geometry = new Map<string, BufferGeometry>();
  private readonly patterns = new Map<string, number>();
  constructor(private source: Group, readonly thread: Texture) {
    for (const part of source.children) {
      if (!(part instanceof Mesh)) continue;
      if (part.name === "body") stitch(part.geometry, 0);
      if (/^outfit[1-8]$/.test(part.name)) {
        // Most visits only use one season. Stitch other uniforms and
        // visitor sleeves on first wear, then reuse them across the cast.
        this.patterns.set(part.name, Number(part.name[6]));
      }
      // Vertex skinning moves even the smallest face or accessory well
      // outside its rest bounds when sitting, crouching or swimming.
      part.geometry.boundingSphere = poseBounds();
      this.geometry.set(part.name, part.geometry);
    }
  }
  part(name: string) {
    const geometry = this.geometry.get(name)!;
    const pattern = this.patterns.get(name);
    if (pattern !== undefined) {
      stitch(geometry, pattern);
      this.patterns.delete(name);
    }
    return geometry;
  }
  trim(face: number) {
    const style = face === 1 || face === 2 || face === 6
      ? "sweep"
      : face === 3 || face === 4
      ? "curls"
      : "crop";
    let trim = this.geometry.get(style);
    if (!trim) {
      trim = trimGeometry(style);
      trim.boundingSphere = poseBounds();
      this.geometry.set(style, trim);
    }
    return trim;
  }
  dispose() {
    for (const key of ["sweep", "crop", "curls"]) {
      this.geometry.get(key)?.dispose();
    }
    release(this.source);
  }
}

// Start after the first interactive frame. A slow download or a failed detail
// request leaves the procedural characters in place.
export class Cast {
  current?: Wardrobe;
  private key = "";
  private thread?: Texture;
  private pending?: { name: string; controller: AbortController };
  constructor(private stream: Stream, private unavailable: () => void) {}
  models(requestDetail: boolean) {
    const name = this.stream.model("walker");
    if (this.pending && this.pending.name !== name) {
      this.pending.controller.abort();
      this.pending = undefined;
    }
    // A paused preview or a brief first-person view shouldn't replace an
    // already fitted outfit. Switching to low models explicitly disposes it.
    if (!requestDetail) return this.current;
    if (!this.pending && this.key !== name) {
      const controller = new AbortController();
      this.pending = { name, controller };
      void this.load(name, controller.signal).catch(() => {
        if (!controller.signal.aborted) this.unavailable();
      }).finally(() => {
        if (this.pending?.controller === controller) {
          this.pending = undefined;
          this.key = name;
        }
      });
    }
    return this.current;
  }
  private async load(name: string, signal: AbortSignal) {
    if (!this.thread) {
      const image = await this.stream.texture("thread");
      if (signal.aborted) {
        image.dispose();
        return;
      }
      this.thread = image;
    }
    const source = await this.stream.parse(name, signal);
    if (signal.aborted) {
      release(source);
      return;
    }
    let next: Wardrobe;
    try {
      next = new Wardrobe(source, this.thread);
    } catch (error) {
      release(source);
      throw error;
    }
    this.current?.dispose();
    this.current = next;
  }
  dispose() {
    this.pending?.controller.abort();
    this.pending = undefined;
    this.key = "";
    this.current?.dispose();
    this.current = undefined;
    this.thread?.dispose();
    this.thread = undefined;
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

function faceIndex(girl: boolean, visitor: number, student?: Classmate) {
  if (visitor >= 4) return guestFaces[visitor - 4];
  if (student) return student.face;
  if (visitor === 1) return girl ? 2 : 7;
  if (visitor === 2) return girl ? 6 : 0;
  return Number(girl);
}

export class Figure {
  readonly root = new Group();
  private joints = inverse.map(() => new Matrix4());
  private motion = new Vector4();
  private look = new Vector4();
  private lastFace: number;
  private lastOutfit: number;
  private fabric;
  private head;
  private jacket;
  private accents;
  private bag;
  private jet;
  constructor(
    readonly models: Wardrobe,
    expression: Vector4,
    girl: boolean,
    suit: Suit,
    visitor: number,
    private readonly student?: Classmate,
    reading?: { value: number },
    gesture?: Vector4,
  ) {
    this.lastFace = faceIndex(girl, visitor, student);
    this.lastOutfit = visitor >= 4 ? visitor : suit + 1;
    this.fabric = fabric(
      this.joints,
      this.motion,
      this.look,
      models.thread,
      expression,
      student?.bag?.cloth,
      reading,
      gesture,
    );
    const part = (name: string) => {
      const mesh = new Mesh(models.part(name), this.fabric.material);
      this.root.add(mesh);
      return mesh;
    };
    part("body");
    this.head = part("face" + this.lastFace);
    this.accents = new Mesh(models.trim(this.lastFace), this.fabric.material);
    this.root.add(this.accents);
    this.jacket = part("outfit" + this.lastOutfit);
    this.bag = part("backpack");
    this.jet = part("jetpack");
  }
  private bind(
    index: number,
    node: Object3D,
    parent: number,
    lateral = 0,
    lift = 0,
  ) {
    const [x, y] = pivot[index];
    this.joints[index].makeRotationFromQuaternion(node.quaternion)
      .setPosition(x + lateral, y + lift, 0)
      .multiply(inverse[index]).premultiply(this.joints[parent]);
  }
  sync(
    rig: Costume,
    time: number,
    step: number,
    girl: boolean,
    suit: Suit,
    bag: boolean,
    visitor: number,
  ) {
    const { pelvis, torso, head, limbs, shell } = rig;
    this.root.visible = pelvis.visible;
    pelvis.visible = false;
    if (!this.root.visible) return;
    pelvis.updateMatrix();
    this.joints[0].multiplyMatrices(pelvis.matrix, inverse[0]);
    this.bind(1, torso, 0);
    this.bind(2, head, 1, 0, head.position.y - rig.neckY);
    for (let i = 0; i < 2; i++) {
      const k = i * 3 + 3, a = i * 2 + 9;
      const { thigh, shin, foot, shoulderJoint, elbow } = limbs[i];
      this.bind(k, thigh, 0, thigh.position.x - pivot[k][0]);
      this.bind(k + 1, shin, k);
      this.bind(k + 2, foot, k + 1);
      this.bind(a, shoulderJoint, 1);
      this.bind(a + 1, elbow, a);
    }
    this.joints[13].copy(this.joints[1]);
    const outfit = visitor >= 4 ? visitor : suit + 1;
    const face = faceIndex(girl, visitor, this.student);
    if (outfit !== this.lastOutfit) {
      this.jacket.geometry = this.models.part("outfit" + outfit);
      this.lastOutfit = outfit;
    }
    if (face !== this.lastFace) {
      this.head.geometry = this.models.part("face" + face);
      this.accents.geometry = this.models.trim(face);
      this.lastFace = face;
    }
    this.jet.visible = shell.visible;
    this.bag.visible = bag;
    this.fabric.tint(outfit, girl);
    this.look.set(
      Number(face === 1 || face === 2 || face === 6),
      outfit,
      Math.abs(step),
      this.student && visitor < 4 ? this.student.hair : 0,
    );
    this.motion.set(time, step, 0, 0);
  }
  dispose() {
    this.root.removeFromParent();
    this.fabric.material.dispose();
  }
}
