import { MathUtils, type Object3D, Quaternion, Vector3 } from "three";
import type { Costume } from "./avatar";

// The two rigs share the 4.2 knee and ankle pivots, in metres.
export const femur = .419, tibia = .403;
export const sole = .091;
const lateral = new Vector3(1, 0, 0);
const zAxis = new Vector3(0, 0, 1);
// Mid-stance places the support ankle directly below the hip at rest.
const supportFraction = .55, strikeFraction = .384;
const rest = supportFraction * strikeFraction;
const tau = 2 * Math.PI;
const ease = MathUtils.smoothstep;
const mix = MathUtils.lerp;

export function kneeFlex(length: number) {
  return Math.acos(MathUtils.clamp(
    (length * length - femur * femur - tibia * tibia) / (2 * femur * tibia),
    -1,
    1,
  ));
}

export function hipFlex(bend: number) {
  return Math.atan2(tibia * Math.sin(bend), femur + tibia * Math.cos(bend));
}

interface Stride {
  cycle: number;
  span: number;
  run: number;
  sprint: number;
  moved: number;
  pivot: number;
  amplitude: number;
  settle: number;
  speed: number;
  turn: number;
  strike: number;
}

class Footfall {
  pitch = 0;
  height = 0;
  reach = 0;
  lateral = 0;
  phase = 1;
  starting = true;
  contact = 0;
  off = 0;
  planted = 0;
  span = 0;
  readonly hip = new Vector3();

  advance(phase: number, profile: Stride, recover: number) {
    const {
      speed,
      pivot,
      moved,
      turn,
      cycle,
      span,
      strike,
      run,
      sprint,
      amplitude,
    } = profile;
    // Lock the heel to the ground even when breaking into a run
    // mid-step. Measure toe-off in metres, then finish the swing in phase.
    if (phase < this.phase || !speed || pivot) {
      this.starting = !speed || !!pivot;
      this.planted = strike;
      this.span = span;
      this.contact = phase * cycle;
      this.off = span / cycle;
    } else if (this.contact < this.span) {
      this.contact += moved;
      if (this.contact >= this.span) {
        this.off = phase - (this.contact - this.span) / cycle;
      }
    }
    this.phase = phase;
    const support = this.contact / this.span;
    const swing = support < 1 ? 0 : (phase - this.off) / (1 - this.off);
    const heel = .235 - .175 * run, toe = -.82 - .23 * run;
    let pitch = heel * (1 - ease(support, 0, .23)) +
      toe * ease(support, .57, 1);
    let reach = this.planted - this.contact;
    let lift = 0;
    if (swing > 0) {
      // Match the ground velocity on both ends, with room for a short
      // backswing and a forward reach before accepting weight.
      const u = swing, v = 1 - u;
      reach = mix(this.planted - this.span, strike, ease(u, 0, 1)) -
        cycle * (1 - this.off) * (u * v ** 9 - v * u ** 9);
      pitch = toe - .15 * ease(u, 0, .18) +
        (heel - toe + .15) * ease(u, .18, .83);
      const arc = Math.sin(Math.PI * u) ** 2;
      lift = mix(
        arc * (.055 + .023 * Math.cos(tau * u)),
        (.175 + .083 * sprint) * arc ** .65,
        run,
      );
    }
    const stride = this.starting && phase >= .5 ? ease(speed, 0, .51) : 1;
    const step = Math.max(0, Math.sin(tau * phase));
    const strideWeight = amplitude * (1 - recover) * (1 - turn);
    this.place(
      speed ? reach * stride * (1 - recover) * (1 - turn) : 0,
      pitch * strideWeight,
      lift * strideWeight * (1 - profile.settle) + .065 * turn * step ** 2 +
        .035 * amplitude * (1 - turn) * Math.sin(Math.PI * recover) *
          Math.min(1, Math.abs(reach) * 5),
    );
  }

  // Roll about the heel, then the forefoot. At the bevel the pivot moves to
  // the outer tread. Carry the travelled arc across that change of pivot.
  private place(distance: number, pitch: number, lift: number) {
    const s = Math.sin(pitch), c = Math.cos(pitch);
    const end = pitch > 0 ? .076 : -.180;
    this.pitch = pitch;
    this.height = sole * c + end * s + lift;
    this.reach = distance - sole * s + end * (c - 1);
    if (pitch < -Math.atan2(.008, .022)) {
      this.height += -.008 * c - .022 * s;
      this.reach += .008 * s - .022 * c + Math.hypot(.008, .022);
    }
  }
}

/** One cycle is two steps. Phase zero is the right heel's first contact. */
export class Gait {
  private x = 0;
  private z = 0;
  private heading?: number;
  private steering = 0;
  private phase = rest;
  private speed = 0;
  private still = 0;
  private firstToSettle = 0;
  private unsampled = 0;
  private turn = 0;
  readonly feet = [new Footfall(), new Footfall()];
  private readonly tilt = new Quaternion();
  private readonly inverse = new Quaternion();
  private readonly pitch = new Quaternion();

  update(
    root: Object3D,
    rig: Costume,
    dt: number,
    speed: number,
    pivot: number,
    crouch: number,
    walking: boolean,
  ) {
    const scale = root.scale.x;
    const travel =
      Math.hypot(root.position.x - this.x, root.position.z - this.z) / scale;
    this.x = root.position.x;
    this.z = root.position.z;
    if (!walking) {
      this.heading = undefined;
      this.steering = 0;
      this.speed = this.turn = 0;
      this.still = this.unsampled = 0;
      for (const foot of this.feet) foot.phase = 1;
      return;
    }
    // Camera motion, blocked frames and the gaps between physics ticks do
    // not advance a stride. Ignore teleports and room changes.
    const moved = dt && travel <= (dt + 1 / 60) * 6.5 / scale ? travel : 0;
    // Read the actual turn, including a sidestep along a wall or another
    // walker. Ignore instantaneous spawn rotations and unwrap the yaw seam.
    const yaw = root.rotation.y;
    const delta = yaw - (this.heading ?? yaw);
    this.heading = yaw;
    const yawChange = Math.atan2(Math.sin(delta), Math.cos(delta));
    const steer = dt && Math.abs(yawChange) <= 9 * dt
      ? MathUtils.clamp(yawChange / (5 * dt), -1, 1)
      : 0;
    this.steering = dt && moved === travel
      ? MathUtils.damp(this.steering, steer, 12, dt)
      : 0;
    // Choose the recovery order once. A pivot (or a quick restart) can
    // carry a foot through half a cycle while it is still coming down.
    if (!this.still) this.firstToSettle = this.phase < .5 ? 0 : 1;
    // A render frame between 60 Hz physics ticks is not a stop. Consume
    // that interval with the next sample, including when resuming a stride.
    this.unsampled += dt;
    if (moved || !speed || pivot || this.unsampled >= 1 / 60) {
      this.still = moved || speed > .2 && !this.speed
        ? this.still >= .35 ? 0 : Math.max(0, this.still - this.unsampled)
        : Math.min(.35, this.still + this.unsampled);
      this.unsampled = 0;
    }
    const settle = ease(this.still, .025, .35);
    if (this.still < .025 || this.speed === 0 || moved) {
      this.speed = MathUtils.damp(this.speed, speed / scale, 15, dt);
    }
    if (settle === 1) this.speed = 0;
    this.turn = MathUtils.damp(this.turn, pivot, 10, dt);
    const amplitude = ease(this.speed, 0, 1.03);
    const weight = amplitude * (1 - settle);
    const run = ease(this.speed, 1.85, 3.62);
    const sprint = ease(this.speed, 3.6, 5.4);
    // Stride in metres gives ~126/168/187 steps per minute at the three
    // travel speeds. Cap the contact span so faster gaits include flight.
    const cycle = Math.min(
      .77 + .50 * this.speed,
      Math.max(.72, 1.4 * this.speed),
    );
    const span = Math.min(supportFraction * cycle, .875 - .065 * run);

    if (!this.speed && this.turn < .01) this.phase = rest;
    const advance = Math.max(moved / cycle, dt * pivot * 1.45);
    this.phase = (this.phase + advance) % 1;

    const angle = tau * this.phase;
    const sway = Math.sin(angle) * weight;
    // The thigh reaches its forward limit earlier in flight. Counter it
    // with the opposite shoulder, then let the elbow follow a beat later.
    const swing = angle + .42 + .72 * run + .23 * sprint;
    const twist = Math.cos(swing - .12) * weight;
    const { pelvis, limbs } = rig;
    const bounce = mix(
      .866 - .029 * Math.cos(2 * angle - .14),
      .835 - .052 * Math.cos(2 * angle - 1.63),
      run,
    );
    let height = mix(.905, bounce, weight) - .47 * crouch;
    pelvis.position.set((.034 - .017 * run) * sway, 0, .164 * crouch);
    pelvis.rotation.set(0, (.092 + .048 * run) * twist, .036 * sway);
    this.inverse.copy(pelvis.quaternion).invert();
    const stride = {
      cycle,
      span,
      run,
      sprint,
      moved,
      pivot,
      amplitude,
      settle,
      speed: this.speed,
      turn: this.turn,
      strike: strikeFraction * span - .066 * run,
    };

    for (let i = 0; i < 2; i++) {
      const foot = this.feet[i], { thigh, side } = limbs[i];
      const phase = (this.phase + (i ? 0 : .5)) % 1;
      // Recover the trailing foot first so both feet do not leave the
      // floor together when stopping on a normal walking step.
      const recover = i === this.firstToSettle
        ? ease(this.still, .025, .19)
        : ease(this.still, .19, .35);
      foot.advance(phase, stride, recover);
      thigh.position.x = side * (.098 + .019 * crouch);
      foot.hip.copy(thigh.position).applyQuaternion(pelvis.quaternion).add(
        pelvis.position,
      );
      foot.lateral = side * (.098 + .019 * crouch - .016 * weight) - foot.hip.x;
      foot.reach += foot.hip.z;
      // Lower the pelvis before either knee can lock. A soft minimum keeps
      // the weight transfer continuous when the limiting leg changes.
      const limit = foot.height - foot.hip.y +
        Math.sqrt(Math.max(0, .819 ** 2 - foot.lateral ** 2 - foot.reach ** 2));
      const blend = Math.max(0, .015 - Math.abs(limit - height));
      height = Math.min(height, limit) - blend * blend / .06;
    }
    pelvis.position.y = height;

    for (let i = 0; i < 2; i++) {
      const { thigh, shin, foot } = limbs[i];
      const target = this.feet[i];
      const down = height + target.hip.y - target.height;
      const vertical = Math.hypot(down, target.lateral);
      const bend = kneeFlex(Math.hypot(vertical, target.reach));
      const flex = Math.atan2(target.reach, vertical) + hipFlex(bend);
      // Solve in the body frame, then remove pelvis twist and bank from
      // the thigh and the accumulated leg rotation from the sole.
      this.tilt.setFromAxisAngle(zAxis, Math.atan2(target.lateral, down));
      thigh.quaternion.multiplyQuaternions(this.inverse, this.tilt)
        .multiply(this.pitch.setFromAxisAngle(lateral, flex));
      shin.rotation.x = -bend;
      foot.quaternion.setFromAxisAngle(lateral, bend - flex)
        .multiply(this.tilt.invert())
        .multiply(this.pitch.setFromAxisAngle(lateral, target.pitch));
    }
    return {
      swing,
      run: run * (1 - settle),
      weight,
      sway,
      twist,
      steering: this.steering,
    };
  }
}
