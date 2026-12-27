import {
  type BufferGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Wardrobe } from "./walker";
import { Avatar, shadow, type Suit } from "./avatar";
import type { CampusPhysics } from "./physics";
import { type Occupant, occupants } from "./room-people-data";
import type { Language, Pose } from "./types";

function avatar(student: Student) {
  const model = new Avatar(!!student.ponytail, student.suit);
  model.posture = student.seat ? "seated" : "standing";
  model.update(0, 0, "walk", true);
  return model;
}

// Freeze the existing articulated rig once per visible outfit and posture.
// A concert hall then needs at most six draws until somebody waves.
function freeze(student: Student) {
  const model = avatar(student);
  const parts: BufferGeometry[] = [];
  model.root.updateMatrixWorld();
  model.root.traverseVisible((part) => {
    if (part instanceof Mesh && part.material instanceof MeshLambertMaterial) {
      parts.push(part.geometry.applyMatrix4(part.matrixWorld));
    }
  });
  const geometry = mergeGeometries(parts);
  model.dispose();
  return geometry;
}

class Student {
  readonly floor: number;
  readonly seat: number;
  readonly suit: Suit;
  readonly ponytail: 0 | 1;
  readonly scale: number;
  readonly pose: Pose;
  readonly matrix: Matrix4;
  readonly look: string;
  readonly path?: {
    x: number;
    z: number;
    dx: number;
    dz: number;
    length: number;
  };
  batched = false;
  private distance = 0;
  private direction = 1;
  private wait = 0;
  private yaw: number;
  constructor(data: Occupant) {
    const [x, floor, z, degrees, uniform, ponytail, scale, seat, destination] =
      data;
    this.floor = floor;
    this.seat = seat;
    this.scale = scale;
    this.suit = uniform === 1 ? 0 : uniform === 2 ? 1 : 2;
    this.ponytail = ponytail;
    this.look = [this.suit, ponytail, !!seat].join("-");
    this.yaw = MathUtils.degToRad(degrees);
    this.pose = { x, y: floor + seat, z, yaw: this.yaw };
    this.matrix = new Matrix4().makeRotationY(this.yaw).scale(
      new Vector3(scale, scale, scale),
    ).setPosition(x, floor + seat, z);
    if (destination) {
      const dx = destination[0] - x, dz = destination[1] - z;
      this.path = { x, z, dx, dz, length: Math.hypot(dx, dz) };
    }
  }
  advance(dt: number, player: Pose, waveTime: number) {
    const p = this.pose;
    let speed = 0;
    if (this.path && !waveTime) {
      const { x, z, dx, dz, length } = this.path;
      this.wait -= dt;
      if (this.wait <= 0 && dt > 0) {
        speed = 1.18;
        this.distance = MathUtils.clamp(
          this.distance + this.direction * speed * dt,
          0,
          length,
        );
        p.x = x + dx * this.distance / length;
        p.z = z + dz * this.distance / length;
        if (this.distance === length || this.distance === 0) {
          this.direction *= -1;
          this.wait = 1.15;
        }
      }
      this.yaw = Math.atan2(-this.direction * dx, -this.direction * dz);
    }
    const facing = waveTime > .55 && !this.seat
      ? Math.atan2(p.x - player.x, p.z - player.z)
      : this.yaw;
    const delta = facing - p.yaw;
    p.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * Math.min(6 * dt, 1);
    return speed;
  }
}

export class RoomPeople {
  private readonly group = new Group();
  private readonly material = new MeshLambertMaterial({
    vertexColors: true,
    side: DoubleSide,
  });
  private contact?: ReturnType<typeof shadow>;
  private readonly batches = new Map<string, InstancedMesh>();
  private readonly rigs = new Map<Student | string, Avatar>();
  private readonly students: Student[];
  private readonly greeting = new Greeting();
  private peer?: Student;
  private waving?: Student;
  private remaining = 0;
  count = 0;
  get total() {
    return this.students.length;
  }
  get nearby() {
    return !!this.peer;
  }
  constructor(
    roomKey: string,
    root: Group,
    private readonly body: CampusPhysics,
  ) {
    this.students = occupants[roomKey].map((row) => new Student(row));
    root.add(this.group);
  }
  private batch(student: Student) {
    let mesh = this.batches.get(student.look);
    if (!mesh) {
      mesh = new InstancedMesh(
        freeze(student),
        this.material,
        this.students.length,
      );
      mesh.count = 0;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.batches.set(student.look, mesh);
    }
    mesh.setMatrixAt(mesh.count++, student.matrix);
    if (student.seat) return;
    let ground = this.batches.get("shadow");
    if (!ground) {
      this.contact = shadow();
      ground = new InstancedMesh(
        this.contact.geometry,
        this.contact.material,
        this.total,
      );
      ground.count = 0;
      ground.position.copy(this.contact.position);
      this.group.add(ground);
      this.batches.set("shadow", ground);
    }
    ground.setMatrixAt(ground.count++, student.matrix);
  }
  private rig(student: Student) {
    const key = student.path ? student : student.look;
    let model = this.rigs.get(key);
    if (!model) {
      model = avatar(student);
      model.root.visible = false;
      this.group.add(model.root);
      this.rigs.set(key, model);
    }
    return model;
  }
  update(dt: number, player: Pose, models?: Wardrobe) {
    this.greeting.update(dt);
    if (this.waving && (this.remaining -= dt) <= 0) this.waving = undefined;
    // Only the student in conversation range leaves the instanced crowd.
    const featured = models && (this.waving ?? this.peer);
    this.peer = undefined;
    this.count = 0;
    let radius = 5;
    let changed = false;
    for (const model of this.rigs.values()) model.root.visible = false;
    for (const s of this.students) {
      const waving = s === this.waving;
      const speed = s.path || waving
        ? s.advance(dt, player, waving ? this.remaining : 0)
        : 0;
      const { x, y, z, yaw } = s.pose;
      const dx = x - player.x, dz = z - player.z;
      // Keep the original short indoor draw radius and skip other storeys.
      const horizontal = dx * dx + dz * dz;
      const visible = Math.abs(player.y - s.floor) < 3.25 &&
        horizontal <= 24 * 24 && horizontal >= .48 * .48;
      const batched = visible && !s.path && !waving && s !== featured;
      if (s.batched !== batched) {
        s.batched = batched;
        changed = true;
      }
      if (!visible) continue;
      this.count++;
      if (!batched) {
        const model = this.rig(s);
        model.root.visible = true;
        model.root.scale.setScalar(s.scale);
        model.root.position.set(x, y, z);
        model.root.rotation.y = yaw;
        model.update(dt, speed, "walk", true);
        model.detail(s === featured ? models : undefined, s.path ? 2 : 1);
      }
      const eye = player.y + 1.5, head = y + (s.seat ? .78 : 1.56) * s.scale;
      const d = Math.hypot(dx, head - eye, dz);
      if (
        d < radius &&
        this.body.cameraDistance([player.x, eye, player.z], [x, head, z]) >=
          d - .01
      ) {
        radius = d;
        this.peer = s;
      }
    }
    // Re-upload static transforms only on a change of visibility or gesture.
    if (!changed) return;
    for (const batch of this.batches.values()) batch.count = 0;
    for (const student of this.students) {
      if (student.batched) this.batch(student);
    }
    for (const batch of this.batches.values()) {
      batch.visible = batch.count > 0;
      if (!batch.visible) continue;
      batch.instanceMatrix.needsUpdate = true;
      batch.computeBoundingSphere();
    }
  }
  greet(volume = 0) {
    this.greeting.greet(volume, this.nearby);
    this.waving = this.peer;
    if (this.waving) {
      this.remaining = 1.8;
      this.rig(this.waving).greet();
    }
  }
  pause() {
    this.greeting.pause();
  }
  dispose() {
    this.pause();
    this.group.removeFromParent();
    for (const mesh of this.batches.values()) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.material.dispose();
    this.contact?.material.dispose();
    this.batches.clear();
    for (const model of this.rigs.values()) model.dispose();
    this.rigs.clear();
    this.group.clear();
  }
}

const replies = {
  zh: ["你好呀！", "你好，同学！", "嗨，你好！", "你好！"],
  en: ["Hi there!", "Hello, classmate!", "Hey, hello!", "Hi!"],
};

// The indoor and outdoor scenes share a single status line and local voice.
export class Greeting {
  private static active?: Greeting;
  private readonly chat = document.getElementById("chat")!;
  constructor(
    private readonly lang: Language =
      document.documentElement.lang.startsWith("en") ? "en" : "zh",
  ) {
    this.chat.setAttribute("role", "status");
  }
  private remaining = 0;
  private reply = 0;
  private voice?: SpeechSynthesisUtterance;
  update(dt: number) {
    if (this.remaining > 0 && (this.remaining -= dt) <= 0) this.pause();
  }
  greet(volume: number, nearby: boolean) {
    Greeting.active?.pause();
    Greeting.active = this;
    const zh = this.lang === "zh";
    const line = nearby
      ? replies[this.lang][this.reply++ % 4]
      : zh
      ? "你好！"
      : "Hello!";
    this.chat.textContent = zh
      ? (nearby ? "同学" : "我") + "「" + line + "」"
      : (nearby ? "Classmate" : "You") + " “" + line + "”";
    this.chat.hidden = false;
    this.remaining = 2.5;
    if (!volume || !("speechSynthesis" in window)) return;
    const voice = speechSynthesis.getVoices().find((v) =>
      v.localService && v.lang.startsWith(this.lang)
    );
    if (!voice) return;
    const message = new SpeechSynthesisUtterance(line);
    message.voice = voice;
    message.lang = voice.lang;
    message.volume = volume;
    message.pitch = nearby ? 1.12 : 1;
    message.onend = message.onerror = () => {
      if (this.voice === message) this.voice = undefined;
    };
    this.voice = message;
    speechSynthesis.speak(message);
  }
  pause() {
    if (Greeting.active !== this) return;
    Greeting.active = undefined;
    this.remaining = 0;
    this.chat.hidden = true;
    this.chat.textContent = "";
    if (this.voice) {
      speechSynthesis.cancel();
      this.voice = undefined;
    }
  }
}
