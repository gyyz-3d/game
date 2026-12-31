import { Group, MathUtils, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { instruments } from "./cabin";
import { Orbiter } from "./orbiter";

const forkAxis = new Vector3(0, 1, .262).normalize();
export const wheelCentre = new Vector3(-.403, .941, -.263);
export const driverSeat = new Vector3(-.403, .50, .12);
const column = new Vector3(0, -.357, -.934).normalize();

// Attach the original 4210 joints to local model coordinates only once.
// Wheel spin is nested under steering, so brake calipers turn without spinning.
export class VehicleRig {
  private wheels: Group[] = [];
  private axles: Group[] = [];
  private pedals: Group[] = [];
  private handlebars?: Group;
  private column?: Group;
  private engine?: Orbiter;
  private cockpit?: ReturnType<typeof instruments>;
  private headlights?: MeshStandardMaterial;
  private taillights?: MeshStandardMaterial;
  private steering = 0;
  get wheelRotation() {
    return this.column?.quaternion;
  }
  private distance = 0;
  constructor(model: Group, private bike: boolean, craft: boolean) {
    if (craft) {
      this.engine = new Orbiter(model);
      return;
    }
    const get = (name: string) => model.getObjectByName(name) as Mesh;
    const pivot = (point: Vector3, parent: Group = model) => {
      const group = new Group();
      group.position.copy(point).sub(parent.position);
      parent.add(group);
      return group;
    };
    const attach = (name: string, group: Group, centre = group.position) => {
      const mesh = get(name);
      mesh.position.sub(centre);
      group.add(mesh);
    };
    if (bike) {
      const stem = new Vector3(0, .876, -.409);
      this.handlebars = pivot(stem);
      attach("fork", this.handlebars);
      for (const tag of [1, 3]) {
        const centre = new Vector3(0, .343, tag === 1 ? .534 : -.534);
        const joint = pivot(centre, tag === 3 ? this.handlebars : model);
        attach("wheel" + tag, joint, centre);
        this.wheels.push(joint);
      }
      for (const tag of [4, 5, 6]) {
        const joint = pivot(new Vector3(0, .316, .094));
        attach("pedal" + tag, joint);
        this.pedals.push(joint);
      }
      const stand = pivot(new Vector3(0, .328, .31));
      attach("stand", stand);
      stand.rotation.x = -1.32;
      return;
    }
    for (let i = 0; i < 4; i++) {
      const front = i < 2;
      const centre = new Vector3(
        (i % 2 === 0 ? -1 : 1) * (front ? .848 : .851),
        .377,
        front ? -1.5 : 1.5,
      );
      const wheel = pivot(centre);
      this.wheels.push(wheel);
      attach("wheel" + (i + 1), wheel);
      if (front) {
        const axle = pivot(centre);
        this.axles.push(axle);
        attach("brake" + (i + 5), axle);
        wheel.position.set(0, 0, 0);
        axle.add(wheel);
      }
    }
    this.column = pivot(wheelCentre.clone());
    attach("steering", this.column);
    const lights = (name: string, color: number) => {
      const mesh = get(name);
      const material = mesh.material = new MeshStandardMaterial({
        color,
        emissive: color,
        roughness: .31,
      });
      return material;
    };
    this.headlights = lights("headlights", 0xe2f2ff);
    this.taillights = lights("taillights", 0xce1823);
    if (get("monitor")) {
      this.cockpit = instruments(get("monitor"), get("dashboard"));
    }
  }
  update(
    dt: number,
    metres: number,
    crank: number,
    input: number,
    speed: number,
    height: number,
    hour: number,
  ) {
    if (this.engine) {
      this.engine.update(dt, height, speed);
      return;
    }
    this.steering = MathUtils.damp(
      this.steering,
      MathUtils.clamp(-input, -1, 1) * .43,
      10,
      dt,
    );
    for (const axle of this.axles) axle.rotation.y = this.steering;
    this.column?.setRotationFromAxisAngle(column, -this.steering * 1.82);
    this.handlebars?.setRotationFromAxisAngle(forkAxis, this.steering);
    const distance = metres - this.distance;
    this.distance = metres;
    for (const wheel of this.wheels) {
      wheel.rotation.x -= (speed < 0 ? -1 : 1) * distance /
        (this.bike ? .343 : .377);
    }
    if (this.bike) {
      const a = Math.PI / 2 - crank;
      this.pedals[0].rotation.x = a;
      for (let i = 1; i < 3; i++) {
        const d = i === 1 ? .164 : -.164;
        this.pedals[i].position.y = .316 + d * Math.sin(a);
        this.pedals[i].position.z = .094 - d * (Math.cos(a) - 1);
      }
    }
    if (this.headlights) {
      this.headlights.emissiveIntensity = hour < 7 || hour > 18 ? 1.35 : .29;
    }
    if (this.taillights) {
      this.taillights.emissiveIntensity = Math.abs(speed) < .4 ? 1.25 : .42;
    }
    this.cockpit?.(dt, speed, hour);
  }
}
