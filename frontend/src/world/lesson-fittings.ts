import { lessonPanels } from "./lesson-panels";
import { variantSeed } from "./prop-seed";
import type { Fittings } from "./room-furnishings";

const ink = 0x24333e, metal = 0x9baeb8, shell = 0xeeeada;
const enamel = [0x327a78, 0x466787, 0xac5233];

// Local offsets from the centre of the free patch between two places.
function bench(f: Fittings, x: number, y: number, z: number) {
  return {
    box: (
      u: number,
      h: number,
      v: number,
      w: number,
      t: number,
      d: number,
      c: number,
      tilt = 0,
    ) => f.box(x + u, y + h, z + v, w, t, d, c, 0, tilt),
    tube: (
      u: number,
      h: number,
      v: number,
      d: number,
      t: number,
      c: number,
      yaw = 0,
      tilt = 0,
    ) => f.tube(x + u, y + h, z + v, d, t, d, c, yaw, tilt),
  };
}
type Bench = ReturnType<typeof bench>;

function scope(
  { box, tube }: Bench,
  color: number,
  detailed: boolean,
  phase: number,
) {
  for (const u of [-150, 150]) box(u, 9, 0, 34, 18, 182, ink);
  box(0, 138, 0, 390, 240, 236, shell);
  box(0, 138, 119, 375, 226, 2, metal);
  box(-58, 138, 124, 238, 192, 8, ink);
  box(-58, 138, 129, 216, 170, 2, 0x092d39);
  // Two input channels and the timebase control face the student's seat.
  for (const u of [95, 152]) {
    for (const h of [64, 134, 204]) {
      const d = h === 204 ? 43 : 30;
      tube(
        u,
        h,
        133,
        d,
        26,
        h === 204 ? color : ink,
        -Math.PI / 2,
        -Math.PI / 2,
      );
      if (detailed) box(u, h + 7, 147, 4, 9, 2, shell);
    }
  }
  if (detailed) {
    for (let i = -4; i <= 4; i++) {
      box(-58 + i * 21, 138, 131, 2, 165, 2, 0x336560);
    }
    for (let i = -3; i <= 3; i++) {
      box(-58, 138 + i * 21, 132, 210, 2, 4, 0x336560);
    }
    for (let i = -6; i <= 6; i++) box(132, 259, i * 12, 82, 2, 5, ink);
  }
  const count = detailed ? 36 : 20;
  const wave = (i: number) =>
    138 + 45 * Math.sin(phase + 4 * Math.PI * i / count);
  for (let i = 0; i < count; i++) {
    const dx = 204 / count, dy = wave(i + 1) - wave(i);
    box(
      -160 + (i + .5) * dx,
      (wave(i) + wave(i + 1)) / 2,
      135,
      Math.hypot(dx, dy) + 1,
      5,
      10,
      0x80ffc3,
      Math.atan2(dy, dx),
    );
  }
}

function microscope({ box, tube }: Bench, color: number, detailed: boolean) {
  box(-75, 14, 0, 205, 28, 292, ink);
  box(-75, 39, 0, 193, 22, 278, shell);
  tube(-75, 62, 35, 73, 24, metal);
  tube(-75, 76, 35, 56, 4, 0xe2faf1);
  box(-75, 206, -100, 57, 312, 55, shell);
  box(-75, 159, 0, 184, 16, 191, ink);
  box(-75, 169, 35, 104, 4, 50, 0x91c3c0);
  box(-75, 172, 35, 24, 2, 22, color);
  tube(-75, 230, -100, 57, 99, ink, 0, Math.PI / 2);
  box(-75, 342, -30, 74, 65, 182, shell);
  tube(-75, 310, 35, 71, 75, shell);
  tube(-75, 263, 35, 87, 19, ink);
  for (const u of [-1, 0, 1]) {
    const h = u === 0 ? 58 : 38;
    tube(-75 + u * 29, 253.5 - h / 2, 35, 22, h, metal);
    if (detailed) tube(-75 + u * 29, 263 - h, 35, 24, 8, u === 0 ? color : ink);
  }
  // The eyepiece tilts towards the seated reader. These axial offsets
  // follow the same rotation as the barrel, including its rubber eye cup.
  const angle = Math.PI / 7;
  for (
    const [t, length, d, c] of [[51, 102, 46, ink], [94, 10, 49, color], [
      111,
      18,
      56,
      ink,
    ]]
  ) {
    tube(
      -75,
      368 + t * Math.cos(angle),
      35 + t * Math.sin(angle),
      d,
      length,
      c,
      -Math.PI / 2,
      -angle,
    );
  }
  if (detailed) {
    for (const u of [-1, 1]) {
      tube(-75 + u * 57, 230, -100, 38, 15, metal, 0, Math.PI / 2);
      box(-75 + u * 43, 174, 22, 7, 6, 80, metal);
    }
  }
  // Sample rack next to the stage, with caps matching the slide stain.
  box(128, 10, 10, 168, 20, 70, color);
  for (const u of [50, 206]) box(u, 55, 10, 12, 70, 70, color);
  box(128, 98, 10, 168, 16, 70, color);
  for (const [i, c] of [color, 0xda943f, 0x769bb8, 0x5d9973].entries()) {
    const u = 74 + i * 36;
    tube(u, 55, 10, 24, 70, c);
    tube(u, 126, 10, 24, 40, 0xc3dbd6);
    tube(u, 154, 10, 30, 16, c);
  }
}

function weather(
  f: Fittings,
  x: number,
  y: number,
  z: number,
  color: number,
  detailed: boolean,
  phase: number,
) {
  const { tube, box } = bench(f, x, y, z);
  tube(0, 10, 0, 234, 20, ink);
  tube(0, 28, 0, 213, 16, shell);
  tube(0, 57, 0, 68, 42, color);
  tube(0, 251, 0, 19, 346, metal);
  tube(0, 402, 0, 43, 51, color);
  // A tabletop three-cup anemometer and a louvred sensor shield.
  for (let i = 0; i < 3; i++) {
    const a = phase + i * 2 * Math.PI / 3, c = Math.cos(a), s = Math.sin(a);
    f.box(x + 77 * c, y + 399, z - 77 * s, 124, 11, 11, metal, a);
    const u = 155 * c, v = -155 * s;
    tube(u, 399, v, 74, 48, color, a + Math.PI / 2, -Math.PI / 2);
    if (detailed) {
      tube(
        u - 24 * s,
        399,
        v - 24 * c,
        77,
        6,
        shell,
        a + Math.PI / 2,
        -Math.PI / 2,
      );
      tube(
        u - 28 * s,
        399,
        v - 28 * c,
        66,
        3,
        ink,
        a + Math.PI / 2,
        -Math.PI / 2,
      );
    }
  }
  tube(0, 202, 0, 67, 131, metal);
  for (let i = 0; i < 7; i++) tube(0, 142 + 20 * i, 0, 114, 11, shell);
  box(0, 58, 78, 86, 44, 26, color);
  box(0, 58, 93, 68, 28, 4, ink);
  if (detailed) {
    for (const u of [-22, 0, 22]) box(u, 58, 96, 12, 15, 2, 0xa2e4cf);
  }
}

export function furnishLessons(f: Fittings, wing: number, detailed: boolean) {
  if (
    typeof HTMLCanvasElement !== "undefined" && typeof document !== "undefined"
  ) {
    const panels = lessonPanels(
      document.createElement("canvas"),
      wing,
      detailed,
    );
    if (panels) f.panels.add(panels);
  }
  // Original top faces differ by less than 1 mm between the two wings.
  // The fourth-floor seminar room hosts two demonstrations. The fifth-floor
  // geography room has globes. Leave the reading and computer rooms clear.
  const lower = wing === 2 ? 11965.039 : 11964.844;
  const upper = wing === 2 ? 15695.508 : 15695.313;
  for (const x of [-2163, 2163]) {
    for (const z of [-13282, -10669, -8092]) {
      const random = variantSeed(wing, x, z, 4210);
      const color = () => enamel[Math.floor(random() * enamel.length)];
      const place = bench(f, x, lower, z);
      if (x < 0) microscope(place, color(), detailed);
      else scope(place, color(), detailed, random() * Math.PI * 2);
      weather(
        f,
        x,
        upper,
        z + 11348,
        color(),
        detailed,
        random() * Math.PI * 2,
      );
    }
  }
}
