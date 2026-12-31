import {
  type BufferGeometry,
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
import { type Activity, atBreak, glance } from "./walker-break";
import { attending, clearSpeed, type Period, periodAt } from "./school-day";
import { type Classmate, classmate } from "./walker-student";
import { faceStudent, studentSpeed } from "./walker-step";
import { studentFabric } from "./walker-material";
import { Avatar, shadow, studentHead, type Suit } from "./avatar";
import type { CampusPhysics } from "./physics";
import { type Occupant, occupants } from "./room-people-data";
import type { Language, Pose } from "./types";

function avatar(student: Student) {
  const model = new Avatar(!!student.ponytail, student.suit);
  model.posture = student.seat ? "seated" : "standing";
  model.update(0, 0, "walk", true);
  return model;
}

// Bake only the uniform and posture. The original neck matrix, including
// the head scale and seated lean, places any hairstyle on this body.
function freeze(student: Student) {
  const model = avatar(student);
  const parts: BufferGeometry[] = [];
  const { head } = model.shadowRig;
  head.visible = false;
  model.root.updateMatrixWorld();
  model.root.traverseVisible((part) => {
    if (part instanceof Mesh && part.material instanceof MeshLambertMaterial) {
      parts.push(part.geometry.applyMatrix4(part.matrixWorld));
    }
  });
  const geometry = mergeGeometries(parts);
  model.dispose();
  return { geometry, neck: head.matrixWorld };
}

class Student {
  readonly floor: number;
  readonly seat: number;
  readonly suit: Suit;
  readonly ponytail: 0 | 1;
  readonly scale: number;
  readonly pose: Pose;
  readonly matrix: Matrix4;
  readonly style: Classmate;
  attention = 0;
  readonly look: string;
  readonly haircut: string;
  headMatrix?: Matrix4;
  readonly path?: {
    x: number;
    z: number;
    dx: number;
    dz: number;
    length: number;
  };
  batched = false;
  pivot = 0;
  private speed = 0;
  private distance = 0;
  private direction = 1;
  private wait = 0;
  private yaw: number;
  constructor(data: Occupant, room: string) {
    const [
      sourceX,
      floor,
      sourceZ,
      degrees,
      uniform,
      ponytail,
      scale,
      seat,
      destination,
    ] = data;
    // Keep the original identities, but line up between the serving bays.
    // Leave the whole order radius and space to turn a full tray clear.
    const queue = room === "dining" && !seat && sourceX > 8;
    const x = queue ? sourceX - 2.12 : sourceX;
    const z = queue ? sourceZ + 1.12 : sourceZ;
    this.floor = floor;
    this.style = classmate(
      sourceX,
      sourceZ,
      !!destination,
      !!ponytail,
      Math.round(floor * 100),
    );
    this.seat = seat;
    this.scale = scale;
    this.suit = uniform === 1 ? 0 : uniform === 2 ? 1 : 2;
    this.ponytail = ponytail;
    this.look = [this.suit, !!seat].join("-");
    this.haircut = "head-" + ponytail + "-" + this.style.hair;
    this.yaw = MathUtils.degToRad(queue && sourceX > 9 ? -54 : degrees);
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
        speed = studentSpeed(
          this.speed,
          Math.min(
            this.style.speed,
            clearSpeed(
              p,
              player,
              this.direction * dx / length,
              this.direction * dz / length,
              dt,
            ),
          ),
          this.direction > 0 ? length - this.distance : this.distance,
          this.yaw - p.yaw,
          dt,
        );
        this.distance = MathUtils.clamp(
          this.distance + this.direction * speed * dt,
          0,
          length,
        );
        p.x = x + dx * this.distance / length;
        p.z = z + dz * this.distance / length;
        if (speed && (this.distance === length || this.distance === 0)) {
          this.direction *= -1;
          this.wait = 1.15;
        }
      }
      this.yaw = Math.atan2(-this.direction * dx, -this.direction * dz);
    }
    const facing = waveTime > .55 && !this.seat
      ? Math.atan2(p.x - player.x, p.z - player.z)
      : this.yaw;
    this.pivot = faceStudent(p, facing, dt);
    this.speed = speed;
    return speed;
  }
}

export class RoomPeople {
  readonly contacts: Pose[] = [];
  private readonly group = new Group();
  private readonly material = studentFabric();
  private contact?: ReturnType<typeof shadow>;
  private readonly batches = new Map<string, InstancedMesh>();
  private readonly necks = new Map<string, Matrix4>();
  private readonly rigs = new Map<Student | string, Avatar>();
  private readonly students: Student[];
  private readonly greeting = new Greeting();
  private peer?: Student;
  private waving?: Student;
  private remaining = 0;
  private period?: Period;
  private elapsed = 0;
  count = 0;
  get total() {
    return this.students.length;
  }
  get nearby() {
    return !!this.peer;
  }
  constructor(
    private readonly roomKey: string,
    root: Group,
    private readonly body: CampusPhysics,
  ) {
    this.students = occupants[roomKey].map((row) => new Student(row, roomKey));
    root.add(this.group);
  }
  private instance(key: string, geometry: BufferGeometry) {
    const mesh = new InstancedMesh(geometry, this.material, this.total);
    mesh.count = 0;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this.batches.set(key, mesh);
    return mesh;
  }
  private batch(student: Student) {
    // At most six bodies plus eight heads, independent of the number of
    // students. Combining every suit, hairstyle and tint could take 48.
    let body = this.batches.get(student.look);
    if (!body) {
      const { geometry, neck } = freeze(student);
      body = this.instance(student.look, geometry);
      this.necks.set(student.look, neck);
    }
    body.setMatrixAt(body.count++, student.matrix);
    const head = this.batches.get(student.haircut) ??
      this.instance(student.haircut, studentHead(student.style, this.material));
    student.headMatrix ??= new Matrix4().multiplyMatrices(
      student.matrix,
      this.necks.get(student.look)!,
    );
    head.setMatrixAt(head.count++, student.headMatrix);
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
    model.dress(student.style);
    return model;
  }
  update(
    dt: number,
    player: Pose,
    models?: Wardrobe,
    eye = player.y + 1.61,
    hour?: number,
  ) {
    this.period = hour === undefined ? undefined : periodAt(hour);
    // Spread arrivals and departures over two game minutes. The result
    // depends on the dial, not on how quickly the scene was streamed.
    const previous = hour === undefined ? undefined : periodAt(hour - 2 / 60);
    const middle = hour === undefined ? undefined : periodAt(hour - 1 / 60);
    this.elapsed += dt;
    this.greeting.update(dt);
    if (this.waving && (this.remaining -= dt) <= 0) this.waving = undefined;
    // Only the student in conversation range leaves the instanced crowd.
    const warmup = this.roomKey === "gym" && this.period === "sports";
    const featured = (models || warmup) && (this.waving ?? this.peer);
    this.peer = undefined;
    this.count = 0;
    this.contacts.length = 0;
    let radius = 5;
    let changed = false;
    for (const model of this.rigs.values()) model.root.visible = false;
    for (let index = 0; index < this.students.length; index++) {
      const s = this.students[index];
      const waving = s === this.waving;
      const group = index % 3;
      const period = group === 0
        ? this.period
        : group === 1
        ? middle
        : previous;
      if (
        period && !waving && !attending(this.roomKey, period, index, !!s.seat)
      ) {
        if (s.batched) changed = true;
        s.batched = false;
        s.attention = 0;
        continue;
      }
      const speed = s.path || waving || s === featured
        ? s.advance(dt, player, waving ? this.remaining : 0)
        : 0;
      const { x, y, z, yaw } = s.pose;
      const dx = x - player.x, dz = z - player.z;
      // Keep the original short indoor draw radius and skip other storeys.
      const horizontal = dx * dx + dz * dz;
      const visible = Math.abs(player.y - s.floor) < 3.25 &&
        horizontal <= 24 * 24;
      const batched = visible && !s.path && !waving && s !== featured;
      if (s.batched !== batched) {
        s.batched = batched;
        changed = true;
      }
      if (!visible || batched) s.attention = 0;
      if (!visible) continue;
      this.count++;
      if (horizontal < 3 * 3) this.contacts.push(s.pose);
      if (!batched) {
        const model = this.rig(s);
        model.root.visible = true;
        model.root.scale.setScalar(s.scale);
        model.root.position.set(x, y, z);
        model.root.rotation.y = yaw;
        model.update(dt, speed, "walk", true, speed ? 0 : s.pivot);
        if (!waving && !s.path && warmup) {
          atBreak(model, "stretch", this.elapsed + s.style.phase, 0, !!models);
        }
        const focus = waving ? 1 : s === featured ? .6 : 0;
        s.attention = MathUtils.damp(s.attention, focus, 5, dt);
        glance(model, s.pose, player, s.attention, eye);
        model.detail(s === featured ? models : undefined, s.path ? 2 : 1);
      }
      const head = y + (s.seat ? .78 : 1.56) * s.scale;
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
    // A student returning to a batch must not pin an old shared wardrobe.
    for (const model of this.rigs.values()) {
      if (!model.root.visible) model.detail();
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
    const activity = this.period === "meal" && this.roomKey === "dining"
      ? "meal"
      : this.period === "sports" && this.roomKey === "gym"
      ? "stretch"
      : this.period === "study" && this.peer?.seat
      ? "study"
      : undefined;
    this.greeting.greet(volume, this.nearby, activity);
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
    this.necks.clear();
    for (const model of this.rigs.values()) model.dispose();
    this.rigs.clear();
    this.group.clear();
  }
}

const breakReplies = {
  arrival: { zh: "早！一起去上课吧。", en: "Morning! Walk to class with us?" },
  break: {
    zh: "下课啦，出去走走吧。",
    en: "Class is out. Want to take a walk?",
  },
  return: { zh: "快上课了，一起回教室吧！", en: "Time to head back to class!" },
  meal: { zh: "一起去吃饭吗？", en: "Want to grab a bite together?" },
  study: { zh: "晚上好！一起自习吗？", en: "Evening! Want to study together?" },
  home: { zh: "晚安，明天见！", en: "Good night, see you tomorrow!" },
  sports: {
    zh: "放学啦，一起去操场吧！",
    en: "School’s out! Let’s go to the field.",
  },
  chat: { zh: "嗨，要一起走吗？", en: "Hey, want to walk with us?" },
  listen: {
    zh: "你好！我们刚聊到下节课呢。",
    en: "Hi! We were just talking about our next class.",
  },
  read: {
    zh: "你好！我再看两页就回去。",
    en: "Hi! Two more pages and I’ll head back.",
  },
  stretch: { zh: "嗨，来热热身吧！", en: "Hey, come warm up with me!" },
  jog: { zh: "你好呀！一起跑一圈？", en: "Hi! Want to run a lap?" },
};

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
  greet(volume: number, nearby: boolean, activity?: Activity | Period) {
    Greeting.active?.pause();
    Greeting.active = this;
    const zh = this.lang === "zh";
    const turn = nearby ? this.reply++ : 0;
    const line = nearby
      ? activity && activity !== "quiet" && activity !== "lesson" &&
          turn % 2 === 0
        ? breakReplies[activity][this.lang]
        : replies[this.lang][turn % replies[this.lang].length]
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
