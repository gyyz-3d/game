import {
  MathUtils,
  PerspectiveCamera,
  Raycaster,
  Vector2,
  Vector3,
} from "three";
import type { CampusPhysics } from "./physics";
import { clamp, type Controls } from "./controls";
import type { Mode, Pose, Vec3 } from "./types";

export function turn(angle: number) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
export const distance = (a: Pose, b: Pose) => Math.hypot(a.x - b.x, a.z - b.z);

export function destinationAt(
  camera: PerspectiveCamera,
  physics: CampusPhysics,
  x: number,
  y: number,
) {
  const ray = new Raycaster();
  ray.setFromCamera(
    new Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2),
    camera,
  );
  const start = ray.ray.origin, along = ray.ray.direction;
  const far = start.clone().addScaledVector(along, 90);
  const length = physics.cameraDistance(start.toArray(), far.toArray());
  if (length > 89) return;
  const point = start.clone().addScaledVector(along, length + .2);
  const floor = physics.standing(point.x, point.z, "walk", 0, point.y);
  if (floor === undefined || Math.abs(floor - point.y) > .4) return;
  return { x: point.x, y: floor, z: point.z, yaw: physics.pose.yaw };
}

export class Motion {
  speed = 0;
  odometer = 0;
  steering = 0;
  drive = 0;
  landing = false;
  altitude = 0;
  mode: Mode = "walk";
  first = false;
  private eye = NaN;
  private readonly forward = new Vector3();
  reset() {
    this.steering =
      this.drive =
      this.speed =
      this.altitude =
        0;
    this.landing = false;
    this.eye = NaN;
    this.mode = "walk";
  }
  advance(physics: CampusPhysics, input: Controls, dt: number, goal?: Pose) {
    const held = (key: string) => input.held(key);
    const fast = held("ShiftLeft") || held("ShiftRight");
    const forward = held("KeyW") - held("KeyS") + input.steer[1];
    const side = held("KeyD") - held("KeyA") + input.steer[0];
    const size = Math.max(1, Math.hypot(side, forward));
    const { x, z, yaw, y } = physics.pose;
    const riding = this.mode === "car" || this.mode === "bike";
    const flight = this.mode === "fly";
    input.pitch = clamp(
      input.pitch + (held("ArrowUp") - held("ArrowDown")) * dt * 1.35,
      -1.35,
      1.25,
    );
    let bearing = yaw +
      dt *
        (held("ArrowLeft") - held("ArrowRight") + held("KeyQ") - held("KeyE")) *
        1.85;
    const jump = input.takeJump();
    let velocity: Vec3;
    if (goal) {
      const toward = Math.atan2(x - goal.x, z - goal.z);
      const speed = Math.min(3.6, distance(goal, physics.pose) / dt);
      bearing += turn(toward - bearing) * Math.min(1, dt * 6);
      velocity = [-Math.sin(toward) * speed, 0, -Math.cos(toward) * speed];
    } else if (riding) {
      const car = this.mode === "car";
      this.steering = clamp(side, -1, 1);
      const throttle = clamp(forward, -1, 1);
      const max = car ? (fast ? 31 : 18) : (fast ? 9 : 5.6);
      const target = held("Space")
        ? 0
        : throttle * (throttle < 0 ? max * .3 : max);
      const rate = held("Space")
        ? 16
        : this.drive * target < 0
        ? 10
        : car
        ? 6
        : 4;
      this.drive += clamp(target - this.drive, -rate * dt, rate * dt);
      bearing -= clamp(this.drive, -1, 1) * this.steering * dt *
        (car ? 1.2 : 1.85);
      velocity = [
        -Math.sin(bearing) * this.drive,
        0,
        -Math.cos(bearing) * this.drive,
      ];
    } else {
      bearing += input.orbit;
      input.orbit = 0;
      const scale = (physics.swimming
        ? 1.8
        : flight
        ? (fast ? 52 : 14)
        : (fast ? 6.3 : 3.1)) / size;
      const vertical = held("Space") - held("KeyC");
      if (flight) {
        // The camera query already subtracts .2 m of clearance. Cast from
        // slightly above the feet so the last centimetres remain measurable.
        this.altitude = Math.max(
          0,
          physics.cameraDistance([x, y + .4, z], [x, y - 250, z]) - .2,
        );
        if (vertical) {
          this.landing = false;
        }
      }
      const rise = this.landing
        ? -clamp(this.altitude * 1.7, 1.45, 14)
        : physics.swimming
        ? vertical
        : flight
        ? vertical * (fast ? 17 : 7)
        : 0;
      velocity = [
        (side * Math.cos(bearing) - forward * Math.sin(bearing)) * scale,
        y > 160 ? Math.min(-1, rise) : rise,
        (-forward * Math.cos(bearing) - side * Math.sin(bearing)) * scale,
      ];
    }
    if (physics.grounded && !jump && !velocity.some(Boolean) && !flight) {
      physics.pose.yaw = turn(bearing);
    } else physics.advance(dt, velocity, turn(bearing), this.mode, jump);
    const moved = Math.hypot(physics.pose.x - x, physics.pose.z - z);
    if (riding && moved < .01 * dt && Math.abs(this.drive) > 1) this.drive = 0;
    this.odometer += moved;
    this.speed = MathUtils.damp(this.speed, moved / dt, 8, dt);
    return moved;
  }
  view(
    camera: PerspectiveCamera,
    physics: CampusPhysics,
    input: Controls,
    dt: number,
    seat?: Pose,
  ) {
    const { x, y, z, yaw } = seat ?? physics.pose;
    const bearing = yaw + input.orbit;
    const pitch = input.pitch - (this.first ? 0 : .19);
    const height = y +
      (seat ? .76 : this.first ? (this.mode === "car" ? 1.18 : 1.61) : 1.46);
    this.eye = Number.isNaN(this.eye) || !dt
      ? height
      : MathUtils.damp(this.eye, height, 20, dt);
    camera.rotation.set(pitch, bearing, 0, "YXZ");
    camera.position.set(x, this.eye, z);
    if (this.first) {
      if (this.mode === "car") {
        camera.position.x += -.37 * Math.cos(yaw) - .065 * Math.sin(yaw);
        camera.position.z += .37 * Math.sin(yaw) - .065 * Math.cos(yaw);
      }
      return false;
    }
    const max = input.zoom *
      (this.mode === "car" ? 1.7 : this.mode === "fly" ? 1.8 : 1);
    camera.getWorldDirection(this.forward);
    const from: Vec3 = [x, this.eye, z];
    const gap = physics.cameraDistance(from, [
      x - this.forward.x * max,
      this.eye - this.forward.y * max,
      z - this.forward.z * max,
    ]);
    camera.position.addScaledVector(this.forward, -gap);
    return gap > .75;
  }
}
