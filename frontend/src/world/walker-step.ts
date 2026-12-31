import { MathUtils } from "three";
import type { Pose } from "./types";

// Both the corridor and plaza walkers turn on the spot before pushing off.
// Limit the first part of a half-turn and ease out as the feet line up.
export function faceStudent(pose: Pose, yaw: number, dt: number) {
  const delta = yaw - pose.yaw;
  const angle = Math.atan2(Math.sin(delta), Math.cos(delta));
  pose.yaw += MathUtils.clamp(
    MathUtils.damp(0, angle, 7, dt),
    -5.5 * dt,
    5.5 * dt,
  );
  return MathUtils.smoothstep(Math.abs(angle), .16, .86);
}

// Start gently after yielding. Slow down before a route end, but cover the
// last few centimetres in finite time so paired walkers can turn together.
export function studentSpeed(
  speed: number,
  wanted: number,
  remaining: number,
  heading: number,
  dt: number,
) {
  const aligned = MathUtils.smoothstep(Math.cos(heading), .72, 1);
  return Math.min(
    wanted * aligned,
    speed + 5 * dt,
    Math.sqrt(10 * remaining),
    dt ? remaining / dt : Infinity,
  );
}
