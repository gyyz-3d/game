import type { Pose, TextPair } from "./types";

export interface Sightline extends TextPair {
  id: string;
  pose: Pose;
  pitch: number;
  width: number;
  height: number;
  distance: number;
}

// Same observation points as the two Yiqun close-ups in the campus tour.
// Pin the eye to the pavement. Frame the lintel and the steps, not just the roof.
function view(
  id: string,
  zh: string,
  en: string,
  x: number,
  z: number,
  y: number,
  width: number,
  height: number,
): Sightline {
  const dx = x - 290.7, dz = z - 466.59;
  const distance = Math.hypot(dx, dz);
  return {
    id,
    zh,
    en,
    width,
    height,
    distance,
    pose: { x, y: .18, z, yaw: Math.atan2(dx, dz) },
    pitch: Math.atan2(y - 1.79, distance),
  };
}
export const sightlines = [
  view(
    "spring-fruit",
    "隔桥望方亭",
    "Pavilion beyond the bridge",
    299.59,
    567.07,
    5.18,
    16,
    11.6,
  ),
  view(
    "yiqun-model",
    "楼前望书院",
    "Academy through Yiqun",
    289.39,
    503.97,
    5.8,
    17.6,
    15.2,
  ),
];

export function lens(shot: Sightline, aspect: number, verticalFov: number) {
  const span = Math.max(shot.width / aspect, shot.height);
  return Math.max(
    1,
    2 * shot.distance * Math.tan(verticalFov * Math.PI / 360) / span,
  );
}
