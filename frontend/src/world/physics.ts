import RAPIER from "@dimforge/rapier3d-compat";
import { buildCampus, groundMask, wallMask } from "./collision";
import { lakeEntry, Swim, type WaterEntry } from "./lake";
import type { DistrictWater } from "./district-water";
import type { Mode, Pose, Vec3 } from "./types";

// World space is the GLB's, not its plan drawing or the old engine's 2D map.
// Poses are measured at the soles. Yaw zero faces -Z, positive yaw turns left.
export const spawns = {
  default: { x: 297.3, y: 0.18, z: 570, yaw: 0.4 },
  entrance: { x: 289, y: 0.18, z: 516, yaw: -0.035 },
  nanming: { x: 300, y: 0.18, z: 557, yaw: 0.42 },
  library: { x: 187, y: 0.13, z: 276, yaw: -1.2 },
  lake: { x: 308, y: 0.08, z: 68, yaw: -0.58 },
} satisfies Record<string, Pose>;

const dt = 1 / 60;
const clearance = 0.02;
const maxIncline = 0.88;
export const probeInterval = .22;
const gravity = 9.81;
const halfHeight = 0.875;
const identity = { x: 0, y: 0, z: 0, w: 1 };
const down = { x: 0, y: -1, z: 0 };

function rotation(mode: Mode, yaw: number) {
  return mode === "car" || mode === "bike"
    ? { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }
    : identity;
}

export class CampusPhysics {
  readonly pose: Pose;
  grounded = false;
  private readonly body: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  private readonly controller: RAPIER.KinematicCharacterController;
  private readonly shapes = {
    walk: new RAPIER.Capsule(halfHeight - 0.31, 0.31),
    fly: new RAPIER.Capsule(halfHeight - 0.31, 0.31),
    bike: new RAPIER.RoundCuboid(0.15, halfHeight - 0.2, 0.69, 0.2),
    car: new RAPIER.RoundCuboid(0.72, halfHeight - 0.23, 1.96, 0.23),
  };
  private mode: Mode = "walk";
  private swim?: Swim;
  private vertical = 0;
  private accumulated = 0;
  private jumpRequested = false;

  constructor(
    private readonly world: RAPIER.World,
    start: Pose,
    readonly interior: boolean,
    private readonly water?: DistrictWater,
  ) {
    this.pose = { ...start };
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased(),
    );
    this.collider = world.createCollider(
      new RAPIER.ColliderDesc(this.shapes.walk),
      this.body,
    );
    this.controller = world.createCharacterController(clearance);
    this.controller.enableAutostep(0.28, 0.16, false);
    this.controller.enableSnapToGround(0.32);
    this.controller.setMaxSlopeClimbAngle(maxIncline);
    this.controller.setMinSlopeSlideAngle(maxIncline);
    world.timestep = dt;
    this.teleport(start);
  }

  get swimming() {
    return !!this.swim;
  }
  get depth() {
    return this.swim?.depth ?? 0;
  }

  get swimReturn() {
    return this.swim?.entry.landing;
  }
  get swimLevel() {
    return this.swim?.entry.level;
  }

  private waterEntry() {
    if (this.swim || this.mode !== "walk" || !this.grounded) return;
    if (this.water) return this.water.entry(this.pose);
    if (!this.interior) return lakeEntry(this.pose);
  }

  canSwim() {
    return !!this.waterEntry();
  }

  enterWater() {
    const entry = this.waterEntry();
    if (!entry) return false;
    this.startSwimming(entry);
    return true;
  }

  private startSwimming(entry: WaterEntry) {
    this.swim = new Swim(this.pose, entry);
    this.grounded = false;
    this.jumpRequested = false;
  }

  exitWater() {
    if (!this.swim) return false;
    this.teleport(this.swim.entry.landing);
    return true;
  }

  private setMode(mode: Mode) {
    if (this.mode !== mode) {
      this.mode = mode;
      this.collider.setShape(this.shapes[mode]);
      this.vertical = 0;
      if (mode === "fly") {
        this.controller.disableSnapToGround();
        this.controller.disableAutostep();
      } else {
        this.controller.enableSnapToGround(0.32);
        this.controller.enableAutostep(
          mode === "car" ? 0.1 : 0.28,
          0.16,
          false,
        );
      }
    }
  }

  teleport(target: Pose, mode: Mode = "walk") {
    this.setMode(mode);
    this.swim = undefined;
    this.water?.reset();
    Object.assign(this.pose, target);
    const { x, y, z } = this.pose;
    this.body.setTranslation({ x, y: y + halfHeight, z }, true);
    this.body.setRotation(rotation(this.mode, target.yaw), true);
    this.vertical = this.accumulated = 0;
    this.jumpRequested = false;
    this.world.step();
    const floor = this.standing(x, z);
    this.grounded = floor !== undefined && Math.abs(y - floor) < 0.05;
    if (this.grounded && mode === "walk") this.water?.touch(this.pose);
  }

  // A roof, lake or wall is not a landing point. Under an overpass the
  // headroom test still permits the path through the ground floor.
  standing(
    x: number,
    z: number,
    mode: Mode = "walk",
    yaw = 0,
    level = this.pose.y,
  ) {
    if (
      !this.interior &&
      (x < 25 || x > 675 || z < -35 || z > 602 + .065 * (x - 19))
    ) return;
    const top = this.interior ? level + 1.4 : 100;
    const hit = this.world.castRayAndGetNormal(
      new RAPIER.Ray({ x, y: top, z }, down),
      this.interior ? 4 : 112,
      false,
      undefined,
      this.interior ? undefined : groundMask(level),
      this.collider,
    );
    if (
      !hit || hit.normal.y < Math.cos(maxIncline) ||
      this.water?.contains(hit.collider)
    ) return;
    const y = top - hit.timeOfImpact + clearance;
    if (
      this.world.intersectionWithShape(
        { x, y: y + halfHeight, z },
        rotation(mode, yaw),
        this.shapes[mode],
        undefined,
        this.interior ? undefined : wallMask,
        this.collider,
      )
    ) {
      // A single foot ray can miss the next stair tread or the uphill end
      // of a long car. Sweep the entire shape down at most one legal step.
      if (!this.interior) return;
      const lift = .28;
      const contact = this.world.castShape(
        { x, y: y + halfHeight + lift, z },
        rotation(mode, yaw),
        down,
        this.shapes[mode],
        clearance,
        lift,
        true,
        undefined,
        undefined,
        this.collider,
      );
      if (!contact || contact.time_of_impact <= 0) return;
      return y + lift - contact.time_of_impact;
    }
    return y;
  }

  // Sweep the walking capsule, including thin railings between height
  // samples. Then check for drops and steps too deep for the controller.
  passable(from: Pose, to: Pose) {
    const { x, y, z } = from;
    const dx = to.x - x, dz = to.z - z, dy = to.y - y;
    // Indoor walls and treads share a mesh. A diagonal sweep through a
    // landing clips the stairs; instead the interior tests below sample
    // the full capsule at intervals shorter than its radius.
    if (
      !this.interior && this.world.castShape(
        { x, y: y + halfHeight, z },
        identity,
        { x: dx, y: dy, z: dz },
        this.shapes.walk,
        clearance,
        1,
        true,
        undefined,
        wallMask,
        this.collider,
      )
    ) return false;
    const steps = Math.ceil(Math.hypot(dx, dz) / probeInterval);
    let level = y;
    for (let i = 1; i < steps; i++) {
      const next = this.standing(
        x + dx * i / steps,
        z + dz * i / steps,
        "walk",
        0,
        level,
      );
      if (next === undefined || Math.abs(next - level) > .28) return false;
      level = next;
    }
    return Math.abs(level - to.y) <= .28;
  }

  cameraDistance(from: Vec3, to: Vec3) {
    const [x, y, z] = from;
    const dx = to[0] - x, dy = to[1] - y, dz = to[2] - z;
    const length = Math.hypot(dx, dy, dz);
    if (!length) return 0;
    const hit = this.world.castRay(
      new RAPIER.Ray({ x, y, z }, {
        x: dx / length,
        y: dy / length,
        z: dz / length,
      }),
      length,
      true,
      undefined,
      undefined,
      this.collider,
    );
    return hit ? Math.max(0, hit.timeOfImpact - 0.2) : length;
  }

  // World-space velocities. Keep a short jump press across render frames
  // shorter than a fixed tick, without retriggering it during catch-up.
  advance(
    seconds: number,
    velocity: Vec3,
    yaw: number,
    mode: Mode,
    jump = false,
  ) {
    this.pose.yaw = yaw;
    this.setMode(mode);
    this.jumpRequested ||= jump && this.grounded && mode === "walk";
    this.accumulated += seconds;
    while (this.accumulated >= dt) {
      // Hold the dry-land collider at the entry point. The swimmer moves
      // inside the water volume, below the visual model's base terrain.
      if (this.swim) this.swim.advance(this.pose, velocity, dt);
      else this.tick(velocity);
      this.accumulated -= dt;
    }
  }

  private tick([vx, vy, vz]: Vec3) {
    const flight = this.mode === "fly";
    if (this.jumpRequested) this.vertical = 4.5;
    this.jumpRequested = false;
    this.vertical = flight ? vy : this.vertical - gravity * dt;
    this.body.setRotation(rotation(this.mode, this.pose.yaw), true);
    this.world.propagateModifiedBodyPositionsToColliders();
    this.controller.computeColliderMovement(this.collider, {
      x: vx * dt,
      y: this.vertical * dt,
      z: vz * dt,
    });
    const movement = this.controller.computedMovement();
    this.grounded = !flight && this.controller.computedGrounded();
    if (this.grounded && this.vertical < 0) this.vertical = 0;
    const { x, y, z } = this.body.translation();
    this.body.setNextKinematicTranslation({
      x: x + movement.x,
      y: y + movement.y,
      z: z + movement.z,
    });
    this.world.step();
    const position = this.body.translation();
    this.pose.x = position.x;
    this.pose.y = position.y - halfHeight;
    this.pose.z = position.z;
    if (this.grounded && this.mode === "walk" && this.water) {
      const entry = this.water.touch(this.pose);
      if (entry) this.startSwimming(entry);
    }
  }

  dispose() {
    this.world.free();
  }
}

export async function createPhysics(start: Pose) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -gravity, z: 0 });
  buildCampus(world);
  return new CampusPhysics(world, start, false);
}

export async function createInteriorPhysics(
  start: Pose,
  positions: Float32Array,
  indices: Uint32Array,
) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -gravity, z: 0 });
  world.createCollider(RAPIER.ColliderDesc.trimesh(
    positions,
    indices,
    RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED,
  ));
  return new CampusPhysics(world, start, true);
}
