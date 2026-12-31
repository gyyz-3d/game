import { teaching } from "./collision-footprints";

// The courtyard, curb furniture, tyres and vehicle spawns use one frame.
// Local +Z follows the nose of a car parked tail-first against its stops.
export const courtAngle = .075;
const c = Math.cos(courtAngle), s = Math.sin(courtAngle);
export const parkingCourts = teaching.map(([x, z], i) => {
  const depth = i === 2 ? 20 : 19;
  const lateral = 4 * c + depth * s;
  const along = depth * c - 4 * s;
  return {
    x,
    z,
    lateral,
    along,
    car: { x: x + 4, y: .12, z: z + depth, yaw: Math.PI - courtAngle },
  };
});

export const stopLength = .65;
export const stopDepth = .18;
export const stopHeight = .148;
export const stopSetback = 1.835;
export function bayCentres(lateral: number) {
  return [-lateral, -2.05, 2.05, lateral];
}
export function wheelStops(
  lateral: number,
  along: number,
  visit: (x: number, z: number) => void,
) {
  for (const x of bayCentres(lateral)) {
    for (const tyre of [-.85, .85]) visit(x + tyre, along - stopSetback);
  }
}

// The western kerb starts at -8.66, the raised turf at -9.065.
// Face the seats and the club board towards the walkway (+U).
export const clubBench = { u: -8.98, v: 15.98 };
export const clubBoard = {
  u: clubBench.u,
  v: 12.68,
  width: 1.98,
  height: 2.12,
  depth: .267,
};
export const parkingSign = { u: 9.07, v: 14.26, width: .681, height: 2.275 };
