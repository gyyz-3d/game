import { classroomYard } from "./teaching-courts";
import {
  CircleGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type PerspectiveCamera,
  Quaternion,
  Vector3,
} from "three";
import { openConcertDoor } from "./concert-door";
import { Activities } from "./activities";
import { plateOrbiter } from "./orbiter";
import type { Motion } from "./motion";
import { driverSeat, VehicleRig } from "./vehicle-rig";
import { furnishRoom } from "./room-furnishings";
import { RoomLife } from "./room-life";
import { RoomPeople } from "./room-people";
import { rooms } from "./directory";
import { type CampusPhysics, createInteriorPhysics } from "./physics";
import { release, type Stream } from "./stream";
import type { Avatar } from "./avatar";
import {
  clearDoor,
  frontDoor,
  hinges,
  openAngle,
  type Vehicle,
} from "./parking";
import type { Mode, Pose, Vec3 } from "./types";

// Observation points in the nine original local coordinate systems (metres).
const entries = [
  [0, 3.73, 2.63, .07],
  [-9.04, 0, -2.17, -1.03],
  [-2.31, .03, -.52, .08],
  [-.73, 0, 11.98, 0],
  [30.15, .68, 70.56, .07],
  [-.33, 0, 3.77, 0],
  [.13, 0, -3.63, .06],
  [-1.24, 0, -5.64, -.12],
  [-4.63, 2.92, 6.85, -.16],
];

export class Interior {
  readonly activity: Activities;
  readonly life: RoomLife;
  readonly people: RoomPeople;
  private clearShade?: () => void;
  private shadeKey = "";
  private model = "";
  private constructor(
    readonly id: number,
    readonly root: Group,
    readonly body: CampusPhysics,
    backpack: boolean,
  ) {
    const [key] = rooms[id];
    this.activity = new Activities(key, root);
    this.life = new RoomLife(key, root, backpack);
    this.people = new RoomPeople(key, root, body);
  }
  static async enter(id: number, stream: Stream, backpack: boolean) {
    const key = stream.model("room-" + rooms[id][0]);
    const root = await stream.parse(key);
    const print = root.getObjectByName("print") as Mesh | undefined;
    if (print) {
      try {
        const map = await stream.texture("print");
        print.material = new MeshStandardMaterial({
          vertexColors: true,
          map,
          side: 2,
          flatShading: true,
        });
        const label = root.getObjectByName("drinkLabel") as Mesh | undefined;
        if (label) {
          label.material = print.material;
          root.getObjectByName("interactive207")!.add(label);
        }
      } catch (error) {
        release(root);
        throw error;
      }
    }
    if (id === 0) {
      try {
        root.add(classroomYard(await stream.parse("courts")));
      } catch (error) {
        release(root);
        throw error;
      }
    }
    const bounds = root.getObjectByName("collision") as Mesh;
    const { geometry } = bounds;
    if (rooms[id][0] === "concert") {
      openConcertDoor((root.getObjectByName("shell") as Mesh).geometry);
      openConcertDoor(geometry);
    }
    const [x, y, z, yaw] = entries[id];
    const body = await createInteriorPhysics(
      { x, y: y + .03, z, yaw },
      geometry.attributes.position.array as Float32Array,
      geometry.index!.array as Uint32Array,
    );
    release(bounds);
    const light = new DirectionalLight(0xfff2db, 1.7);
    light.position.set(7, 18, -4);
    root.add(new HemisphereLight(0xfff8ed, 0xffe3c4, 1.2), light);
    const floor = body.standing(x, z);
    if (floor !== undefined) body.teleport({ x, y: floor, z, yaw });
    const interior = new Interior(id, root, body, backpack);
    interior.model = key;
    furnishRoom(root, key);
    return interior;
  }
  async refresh(stream: Stream) {
    const asset = "room-" + rooms[this.id][0];
    const key = stream.model(asset);
    if (this.model === key) return;
    const detail = await stream.parse(key);
    // Preserve physics, moving objects, active interactions, and sign textures.
    if (this.root.parent && key === stream.model(asset)) {
      for (const part of [...this.root.children]) {
        if (!part.name.startsWith("shell")) continue;
        const next = detail.getObjectByName(part.name) as Mesh;
        if (!(part instanceof Mesh)) continue;
        if (asset === "room-concert" && part.name === "shell") {
          openConcertDoor(next.geometry);
        }
        const old = part.geometry;
        part.geometry = next.geometry;
        next.geometry = old;
      }
      this.model = key;
      this.releaseShade();
      furnishRoom(this.root, key);
    }
    release(detail);
  }
  updateShade(stream: Stream, active: boolean) {
    // The courtyard still needs exterior light when local HD volumes are off.
    const key = active ? this.model : "room-" + rooms[this.id][0];
    if (this.shadeKey === key) return;
    this.releaseShade();
    this.shadeKey = key;
    this.clearShade = stream.shadeInterior(this.root, key);
  }
  releaseShade() {
    this.clearShade?.();
    this.clearShade = undefined;
    this.shadeKey = "";
  }
  dispose() {
    this.releaseShade();
    this.activity.dispose();
    this.people.dispose();
    this.life.dispose();
    this.body.dispose();
    release(this.root);
  }
}

interface Transfer {
  car: Pose;
  foot: Pose;
  enter: boolean;
  vehicle?: Vehicle;
}

type CarCue = "sopenCar" | "scloseCar" | "signite";

export class Fleet {
  readonly root = new Group();
  private rig?: VehicleRig;
  private doors: Group[] = [];
  private mask = 0;
  private readonly swings = new Float32Array(4);
  private transfer?: Transfer & { time: number; door: number };
  private readonly eye = new Vector3();
  private readonly aim = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly basis = new Matrix4();
  private readonly from: Vec3 = [0, 0, 0];
  private readonly to: Vec3 = [0, 0, 0];
  parked?: Vehicle;
  craft = false;
  private key = "";
  private model = "";
  private paint = 0;
  private readonly colors = [0xc4b498, 0x63707c, 0xf5f1e9];

  get open() {
    return this.mask !== 0;
  }
  doorOpen(index: number) {
    return !!(this.mask & (1 << index));
  }
  get name() {
    return this.key;
  }
  get transitioning() {
    return !!this.transfer;
  }

  private detach() {
    for (const group of [...this.root.children]) release(group);
    this.rig = undefined;
    this.doors = [];
    this.key = this.model = "";
  }
  clear() {
    this.detach();
    this.mask = 0;
    this.swings.fill(0);
    this.parked = this.transfer = undefined;
    this.craft = false;
  }
  toggleDoor(door: number, body: CampusPhysics) {
    const bit = 1 << door;
    if (
      !(this.mask & bit) &&
      !clearDoor(body, this.parked?.pose ?? body.pose, door)
    ) return;
    this.mask ^= bit;
    return !!(this.mask & bit);
  }
  async switchView(stream: Stream, first: boolean) {
    const name = first ? "cabin" : "YU7";
    const key = stream.model(name);
    const model = await stream.parse(key);
    // Glass, paint and panel all resume at the exact same angle after V.
    this.detach();
    this.attach(model, name, key);
  }
  async inspect(stream: Stream, v: Vehicle) {
    await this.change(stream, "car", false, v.paint);
    this.parked = v;
    this.root.position.set(v.pose.x, v.pose.y, v.pose.z);
  }
  async change(
    stream: Stream,
    mode: Mode,
    craft: boolean,
    paint = 0,
    transfer?: Transfer,
  ) {
    if (transfer) {
      const { car, foot, enter, vehicle } = transfer;
      if (enter && (!this.parked || this.parked !== vehicle)) {
        await this.change(stream, "car", false, paint);
      }
      this.parked = enter ? undefined : vehicle;
      const door = frontDoor(car, foot);
      this.mask &= 1 << door;
      this.transfer = { ...transfer, time: 0, door };
      return;
    }
    const name = craft
      ? "Orbiter"
      : mode === "car"
      ? "YU7"
      : mode === "bike"
      ? "Bicycle"
      : "";
    if (!name) {
      this.clear();
      return;
    }
    const key = stream.model(name);
    const root = await stream.parse(key);
    if (craft) await plateOrbiter(root, stream);
    this.clear();
    this.craft = craft;
    this.paint = paint;
    this.attach(root, name, key);
  }
  async refresh(stream: Stream) {
    const name = this.name;
    if (!name) return;
    const key = stream.model(name);
    if (key === this.model) return;
    const previous = this.root.children[0];
    const model = await stream.parse(key);
    if (name === "Orbiter") await plateOrbiter(model, stream);
    if (previous !== this.root.children[0] || key !== stream.model(name)) {
      release(model);
      return;
    }
    this.detach();
    this.attach(model, name, key);
  }
  private attach(model: Group, name: string, key: string) {
    this.key = name;
    this.model = key;
    const car = name === "YU7" || name === "cabin";
    const bike = name === "Bicycle";
    const pivot = (point: Vector3, groups: Group[]) => {
      const joint = new Group();
      joint.position.copy(point);
      model.add(joint);
      groups.push(joint);
      return joint;
    };
    if (car) {
      for (const [x, z] of hinges) pivot(new Vector3(x, 0, z), this.doors);
    }
    let paint: MeshStandardMaterial | undefined;
    for (const mesh of [...model.children]) {
      if (!(mesh instanceof Mesh)) continue;
      if (mesh.name.endsWith("_paint")) {
        paint ??= new MeshStandardMaterial({
          color: this.colors[this.paint],
          roughness: .37,
          metalness: .18,
        });
        mesh.material = paint;
      }
      const tag = Number(mesh.name.match(/\d+/)?.[0]);
      let joint: Group | undefined;
      if (mesh.name.startsWith("door") || mesh.name.startsWith("pane")) {
        joint = this.doors[tag - 10];
      }
      if (joint) {
        mesh.position.sub(joint.position);
        joint.add(mesh);
      }
    }
    if (this.craft || model.getObjectByName("wheel1")) {
      this.rig = new VehicleRig(model, bike, this.craft);
    }
    if (car || bike) {
      const shade = new Mesh(
        new CircleGeometry(1, 28),
        new MeshBasicMaterial({
          color: 0x102333,
          transparent: true,
          opacity: .25,
          depthWrite: false,
        }),
      );
      shade.rotation.x = -Math.PI / 2;
      shade.scale.set(car ? 1.1 : .24, car ? 2.4 : .91, 1);
      shade.position.y = .014;
      model.add(shade);
    }
    if (this.craft) model.scale.setScalar(.34);
    this.root.add(model);
  }

  private placeDriver(avatar: Avatar, car: Pose) {
    const c = Math.cos(car.yaw), s = Math.sin(car.yaw);
    avatar.root.position.set(
      car.x + driverSeat.x * c + driverSeat.z * s,
      car.y + driverSeat.y,
      car.z - driverSeat.x * s + driverSeat.z * c,
    );
    avatar.root.rotation.y = car.yaw;
  }

  // Hold the simulation at the validated destination. Only the visible actor,
  // door and camera travel between the two poses, in simulation time.
  private animate(
    dt: number,
    camera: PerspectiveCamera,
    avatar: Avatar,
    body: CampusPhysics,
  ): CarCue | undefined {
    const step = this.transfer!;
    const { car, foot, enter, door } = step;
    const previous = step.time;
    const t = step.time += dt;
    // Timings measured from 4210 mode 6 and its openCar / closeCar events.
    const close = enter ? 1.58 : 1.52;
    const duration = enter ? 2.14 : 2.08;
    const side = door ? 1 : -1;
    let cue: CarCue | undefined;
    if (previous < .13 && t >= .13 && !this.mask) {
      this.mask = 1 << door;
      cue = "sopenCar";
    }
    if (previous < close && t >= close) {
      this.mask = 0;
      cue = "scloseCar";
    }
    const slide = MathUtils.smoothstep(t, .78, 1.42);
    const inside = enter ? slide : 1 - slide;
    const c = Math.cos(car.yaw), s = Math.sin(car.yaw);
    const seated = inside > .72;
    avatar.root.visible = true;
    avatar.posture = seated ? "seated" : "standing";
    avatar.crouch = MathUtils.smoothstep(enter ? t : duration - t, .54, 1.02);
    this.placeDriver(avatar, car);
    avatar.root.position.lerp(foot, 1 - inside);
    if (!seated) avatar.root.position.y = foot.y;
    avatar.root.rotation.y += side * .58 * Math.sin(inside * Math.PI);
    avatar.update(
      0,
      0,
      seated ? "car" : "walk",
      true,
      0,
      this.rig?.wheelRotation,
    );

    // Blend around the car, not through the roof. Clip against the same
    // campus walls as the normal chase camera at both ends of the shot.
    const weight = MathUtils.smoothstep(t, 0, .59) *
      MathUtils.smoothstep(duration - t, 0, .48);
    const dx = camera.position.x - car.x, dz = camera.position.z - car.z;
    const start = Math.atan2(dx, dz);
    const delta = car.yaw + side * (1.1 - .16 * t / duration) - start;
    const angle = start + weight * Math.atan2(Math.sin(delta), Math.cos(delta));
    const radius = MathUtils.lerp(Math.hypot(dx, dz), 5.1, weight);
    this.eye.set(
      car.x + radius * Math.sin(angle),
      MathUtils.lerp(camera.position.y, car.y + 2.06, weight),
      car.z + radius * Math.cos(angle),
    );
    this.aim.set(car.x + side * .35 * c, car.y + 1.02, car.z - side * .35 * s);
    this.aim.toArray(this.from);
    this.eye.toArray(this.to);
    const limit = body.cameraDistance(this.from, this.to, car);
    const gap = this.eye.distanceTo(this.aim);
    if (limit < gap) this.eye.lerp(this.aim, 1 - limit / gap);
    this.basis.lookAt(this.eye, this.aim, camera.up);
    this.rotation.setFromRotationMatrix(this.basis);
    camera.position.copy(this.eye);
    camera.quaternion.slerp(this.rotation, weight);

    if (t >= duration) {
      this.transfer = undefined;
      if (enter) cue = "signite";
    }
    return cue;
  }

  update(
    pose: Pose,
    first: boolean,
    metres: number,
    crank: number,
    dt: number,
    camera: PerspectiveCamera,
    avatar: Avatar,
    body: CampusPhysics,
    motion: Motion,
    hour: number,
  ) {
    if (!this.key) return;
    const car = this.transfer?.car ?? this.parked?.pose ?? pose;
    if (
      this.parked &&
      Math.hypot(car.x - pose.x, car.y - pose.y, car.z - pose.z) > 15
    ) {
      this.clear();
      return;
    }
    if (
      !this.transfer && this.mask &&
      Math.hypot(this.root.position.x - car.x, this.root.position.z - car.z) >
        .001
    ) this.mask = 0;
    this.root.visible = !first || !!this.parked || this.key === "cabin" ||
      this.key === "Bicycle";
    this.root.position.set(car.x, car.y, car.z);
    this.root.rotation.y = car.yaw;
    const cue = this.transfer
      ? this.animate(dt, camera, avatar, body)
      : undefined;
    if (!this.parked) {
      this.rig?.update(
        dt,
        metres,
        crank,
        motion.steering,
        motion.drive < 0 ? -motion.speed : motion.speed,
        motion.altitude,
        hour,
      );
    }
    if (
      !this.transfer && !this.parked &&
      (this.key === "YU7" || this.key === "cabin")
    ) {
      avatar.root.visible = !first;
      avatar.posture = "seated";
      this.placeDriver(avatar, car);
      avatar.update(dt, 0, "car", true, 0, this.rig?.wheelRotation);
    }
    for (let i = 0; i < this.doors.length; i++) {
      const door = this.doors[i];
      const open = !!(this.mask & (1 << i));
      const amount = MathUtils.clamp(
        this.swings[i] + dt * (open ? 2.36 : -2.56),
        0,
        1,
      );
      this.swings[i] = amount;
      door.rotation.y = Math.sign(door.position.x) * openAngle *
        MathUtils.smoothstep(amount, 0, 1);
    }
    return cue;
  }
}
