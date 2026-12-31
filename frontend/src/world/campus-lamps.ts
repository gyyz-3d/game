import { dormWalks, teaching } from "./collision-footprints";
import { lampAtlas } from "./reflection-views";
import { academyX } from "./scenery-garden";

// One index per physical fitting. The extra tubes in details-courts replace
// the finish of an existing light. Only the international wing adds new ones.
export type Lamp = {
  zone: string;
  position: [number, number, number];
  ceiling: boolean;
  radius: number;
};
export const fixtures: Lamp[] = [];
function frame(zone: string, ox: number, oz: number, yaw: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return (x: number, y: number, z: number, radius: number, ceiling = false) => {
    fixtures.push({
      zone,
      position: [ox + c * x - s * z, y, oz + s * x + c * z],
      ceiling,
      radius,
    });
  };
}

const plaza = frame("plaza", 291, 458, .035);
const sides = [-1, 1];
export const avenue = fixtures.length;
for (const z of [13, 34, 51, 89, 103, 117, 131]) {
  for (const sign of sides) plaza(sign * (z < 72 ? 22.9 : 14.1), 5.09, z, 1.68);
}
export const passage = fixtures.length;
for (const z of [-8, -4, 0, 4, 8]) {
  for (const sign of sides) plaza(sign * 2.1, 7.245, z, 1.05, true);
}
export const court = fixtures.length;
for (const i of [1, 2]) {
  const add = frame("courts", ...teaching[i], .075);
  for (const x of i === 1 ? [-16, -5.53, 5.53, 16] : [-12.46, 12.46]) {
    add(x, 3.64, -17.5, 1.46);
  }
}
export const gallery = fixtures.length;
for (const [x, z] of teaching) {
  const add = frame("courts", x, z, .075);
  for (const first of [3.96, 5.4]) {
    for (let floor = 1; floor <= 4; floor++) {
      const y = first + (18.3 - first) * floor / 4 - .416;
      for (let i = 0; i < 8; i++) {
        add((i - 3.5) * 5.5625, y, first === 3.96 ? -29.83 : -5.17, 1.08, true);
      }
    }
  }
}
export const dorm = fixtures.length;
for (const { x, z, angle, length } of dormWalks) {
  const add = frame("residences", x, z, angle);
  for (let i = 0; i < 6; i++) {
    add(0, 3.23, (i - 2.5) * (length - 1.88) / 5, .83, true);
  }
  for (const sign of sides) add(sign * 8.4, 3.45, -sign * 2.4, 1.5);
}
export const forecourt = fixtures.length;
const library = frame("centenary", 216, 267, Math.PI / 2 - .04);
for (const z of [10.42, 20.98]) {
  for (const sign of sides) library(sign * 13.74, 4.72, z, 2.);
}
export const garden = fixtures.length;
export const lanterns = [
  [-13.24, .95, 12.38],
  [-7.43, .95, 11.36],
  [1.57, .95, 10.34],
  [8.95, .95, 9.42],
  [10.01, .93, 12.44],
  [12.61, .97, 5.82],
  [6.4, 1.16, 2.67],
] as const;
const academy = frame("garden", academyX, 416, 0);
for (const [x, y, z] of lanterns) academy(x, y, z, .85);
export const international = fixtures.length;
const school = frame("details-intl", 650, 342, .06);
for (const side of sides) {
  const width = side < 0 ? 39 : 44;
  for (const y of [2.816, 6.366, 10.261]) {
    for (let i = 0; i < 8; i++) {
      school(
        (i - 3.5) * width / 8 - (side < 0 ? 9 : 13),
        y,
        side * 9.82,
        1.17,
        true,
      );
    }
  }
}

// Inside each 192×128 tile, XYZ occupy three columns. Positive axes use
// the first row. The depth is measured along the axis in 1/16 metre steps.
export const faceSize = 64;
export const lampColumns = lampAtlas.width / (3 * faceSize);
export const lampRows = lampAtlas.height / (2 * faceSize);
