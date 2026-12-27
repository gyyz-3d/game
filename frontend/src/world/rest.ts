import type { Pose } from "./types";

// Seat tops and viewing directions in the detailed campus GLBs. The entry
// space at the centre of the Boya walkway and Yiqi's western bay stays open.
const seats: Pose[] = [];

function ring(x: number, y: number, z: number, angle: number, radius: number) {
  seats.push({
    x: x - radius * Math.sin(angle),
    y,
    z: z + radius * Math.cos(angle),
    yaw: -angle,
  });
}

for (let i = 1; i < 6; i++) {
  ring(
    205,
    1.0395,
    318,
    Math.PI / 2 + i * Math.PI / 3,
    1.08 * Math.sqrt(3) - .139,
  );
}
for (let i = 0; i < 4; i++) {
  ring(
    199.71,
    .55,
    311.87,
    Math.PI / 2 - .195 + i * Math.PI / 2,
    i % 2 ? 1.19 : .963,
  );
}
for (const side of [-1, 1]) {
  for (const bay of [-3, -2, -1, 1, 2, 3]) {
    const angle = bay * 3.36 / 39, radius = 39 - side * 1.17;
    seats.push({
      x: 181 + radius * Math.sin(angle),
      y: .652,
      z: 159.2 - radius * Math.cos(angle),
      yaw: (side < 0 ? Math.PI : 0) - angle,
    });
  }
}
for (const z of [453, 462, 486, 496, 509, 519, 548, 558]) {
  // Sit half a metre off centre, to look past the lamp post.
  seats.push({
    x: (z === 548 ? 645 : z === 558 ? 648 : 640) - 1.83,
    y: .65,
    z: z + .5,
    yaw: Math.PI / 2,
  });
}

export function seatNear(pose: Pose): Pose | undefined {
  let nearest: Pose | undefined;
  let range = 1.8;
  for (const seat of seats) {
    const distance = Math.hypot(seat.x - pose.x, seat.z - pose.z);
    if (distance < range && Math.abs(seat.y - pose.y) < 1.2) {
      nearest = seat;
      range = distance;
    }
  }
  return nearest && { ...nearest };
}
