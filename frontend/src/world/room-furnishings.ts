import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
} from "three";
import { readingTable, schoolDesks } from "./desk-supplies";
import { furnishDorm } from "./dorm-fittings";
import { furnishDining } from "./dining-fittings";
import { canteenSigns } from "./canteen-signs";
import { furnishLessons } from "./lesson-fittings";
import { stockStore } from "./store-fittings";
import { variantSeed } from "./prop-seed";
import { release } from "./stream";

// Millimetres in each 4210 room's Y-up coordinates. Keep the original GLB,
// its interaction anchors and its collision shell independent of this pass.
type Part = [
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  color: number,
  yaw?: number,
  tilt?: number,
];

export class Fittings {
  // Flat artwork shares an atlas per wing. Keep it in the same disposal
  // subtree as the instanced furniture, including during model tier changes.
  readonly panels = new Group();
  private blocks: Part[] = [];
  private rounds: Part[] = [];
  private leaves: Part[] = [];
  box = (...p: Part) => this.blocks.push(p);
  tube = (...p: Part) => this.rounds.push(p);
  plant(x: number, y: number, z: number, scale: number, pot: number) {
    const disc = (h: number, d: number, t: number, color: number) =>
      this.tube(x, y + h * scale, z, d * scale, t * scale, d * scale, color);
    disc(51, 125, 102, pot);
    disc(100, 138, 21, pot);
    disc(111, 116, 6, 0x4e3727);
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4;
      const tilt = .18 + (i % 5) * .24;
      const length = scale * (212 - 21 * (i % 5));
      const reach = Math.sin(tilt) * length / 2;
      this.leaves.push([
        x - reach * Math.cos(a),
        y + 108 * scale + Math.cos(tilt) * length / 2,
        z + reach * Math.sin(a),
        40 * scale,
        length,
        55 * scale,
        [0x347054, 0x80a44f, 0x547e38, 0x4b9363][i % 4],
        a,
        tilt,
      ]);
    }
  }

  bottle(x: number, y: number, z: number, color: number) {
    const band = (h: number, d: number, t: number, c: number) =>
      this.tube(x, y + h, z, d, t, d, c);
    band(103, 76, 206, color);
    band(9, 78, 18, 0x47545a);
    band(202, 77, 13, 0xbfcacc);
    band(225, 70, 33, 0x293840);
    band(244, 60, 6, color);
    this.box(x, y + 251, z, 37, 9, 14, 0x35444b);
  }

  // The shallow joints sit just above the slab. Crossings use separate
  // heights so that the two strips do not share a coplanar face.
  joints(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    step: number,
    color: number,
    thickness = 5,
  ) {
    for (let i = 0; i <= w; i += step) {
      this.box(x + i, y, z + d / 2, thickness, 4, d, color);
    }
    for (let i = 0; i <= d; i += step) {
      this.box(x + w / 2, y, z + i, w, 6, thickness, color);
    }
  }

  build() {
    const root = new Group();
    if (this.panels.children.length) root.add(this.panels);
    const material = new MeshStandardMaterial({ roughness: .68 });
    const transform = new Object3D();
    const color = new Color();
    for (const rows of [this.blocks, this.rounds, this.leaves]) {
      if (!rows.length) continue;
      const geometry = rows === this.blocks
        ? new BoxGeometry()
        : rows === this.rounds
        ? new CylinderGeometry(.5, .5, 1, 12)
        : new CylinderGeometry(0, .5, 1, 6);
      const mesh = new InstancedMesh(geometry, material, rows.length);
      for (
        const [i, [x, y, z, w, h, d, c, yaw = 0, tilt = 0]] of rows.entries()
      ) {
        transform.position.set(x / 1000, y / 1000, z / 1000);
        transform.rotation.set(0, yaw, tilt);
        transform.scale.set(w / 1000, h / 1000, d / 1000);
        transform.updateMatrix();
        mesh.setMatrixAt(i, transform.matrix);
        mesh.setColorAt(i, color.setHex(c));
      }
      mesh.name = "room-fitting";
      root.add(mesh);
    }
    return root;
  }
}

const enamel = [0x598592, 0xc77f54, 0x49655b, 0xe9d7ae];
const brass = 0xc29854;

function classroom(wing: number, detailed: boolean) {
  const f = new Fittings();
  schoolDesks(f, wing, detailed);
  furnishLessons(f, wing, detailed);
  if (detailed) {
    f.joints(-4100, 3730, -5370, 8200, 10800, 600, 0xbbad96);
    // Three window bays between the original pleated curtains. Brackets
    // extend the 61 mm sill at 4.613 m without adding a floor obstacle.
    for (const z of [-3790, 0, 3790]) {
      f.box(-4060, 4595, z, 210, 36, 1750, 0xaf8050);
      for (const s of [-1, 1]) {
        f.box(-4140, 4490, z + s * 635, 50, 180, 31, 0x455656);
        f.box(-4060, 4560, z + s * 635, 195, 34, 31, 0x455656);
        f.plant(-4060, 4613, z + s * 555, 1.23, 0xa4573f);
      }
      f.plant(-4060, 4613, z, 1.5, 0xebe2c8);
    }
  }
  // Blank corners clear of books, students' arms and the playable seat.
  for (
    const [i, [x, z]] of [
      [-655, -3411],
      [2865, -3411],
      [3525, -1227],
      [-1315, -135],
      [3525, -135],
      [2865, 957],
      [-655, 2049],
      [-655, 3141],
    ].entries()
  ) f.bottle(x, 4503, z, enamel[(i + wing) % 4]);
  if (!detailed) return f.build();
  for (const side of [-1, 1]) {
    // Front speaker grilles, screw caps and the blackboard's sliding tracks.
    for (const y of [6572, 6755]) {
      for (let i = -4; i <= 4; i++) {
        f.box(side * 3367, y + i * 13, -5264, 137, 5, 10, 0x162126);
      }
      for (const dx of [-85, 85]) {
        f.box(side * 3367 + dx, y, -5290, 10, 10, 18, 0x97a2a2);
      }
    }
    f.box(side * 2170, 6074, -5398, 1640, 15, 50, 0x97a6a4);
    f.box(side * 1355, 5352, -5290, 12, 1400, 26, 0x566466);
    f.box(side * 2920, 5352, -5390, 12, 240, 22, 0xb6c1bc);
  }
  return f.build();
}

function library(detailed: boolean) {
  const f = new Fittings();
  if (detailed) {
    // Main aisle and wood floor edging, respecting the 24 mm raised platforms.
    f.joints(-1500, 0, -5000, 3000, 20100, 750, 0xb5ae9b);
    for (const side of [-1, 1]) {
      for (const x of [3215, 3260, 11670]) {
        f.box(side * x, 24, 7704, 16, 6, 13474, 0x845432);
      }
      for (const x of [3749, 6616, 9482]) {
        f.box(side * x, 2375, -3042, 915, 25, 4850, 0x77462c);
        f.box(side * x, 2347, -616, 846, 13, 24, brass);
        for (const z of [-5060, -1100]) {
          f.plant(side * x, 2387, z, 1.56, 0xe2d6b8);
        }
      }
    }
  }
  for (const z of [3249, 7789, 12328]) {
    readingTable(f, z, detailed);
    if (detailed) {
      for (const x of [6057, 7426, 8795]) {
        // Brass rolled rims, end caps and pull chain on the existing green shades.
        f.box(x, 1642, z, 349, 10, 176, 0x194c40);
        for (const side of [-1, 1]) {
          f.box(x + side * 172, 1594, z, 10, 95, 180, brass);
          f.box(x, 1552, z + side * 87, 348, 10, 7, brass);
        }
        f.tube(x + 134, 1464, z + 57, 4, 152, 4, brass);
        f.tube(x + 134, 1380, z + 57, 12, 19, 12, brass);
      }
    }
    f.plant(5580, 782, z - 150, 1.1, 0xe8d2ad);
    f.plant(9270, 782, z + 150, .95, 0x568680);
    // Bookends on the clear spaces between the three study places.
    for (const [x, s] of [[6700, 1], [8100, -1]]) {
      const center = z + s * 163;
      f.box(x, 787, center, 212, 10, 180, 0x526061);
      for (const dx of [-103, 103]) {
        f.box(x + dx, 858, center, 7, 142, 180, 0x526061);
      }
      const random = variantSeed(x, z);
      for (let i = 0; i < 6; i++) {
        const h = 194 + random() * 76;
        const bx = x + (i - 2.5) * 32;
        f.box(
          bx,
          792 + h / 2,
          center,
          29,
          h,
          170,
          enamel[Math.floor(random() * 4)],
        );
        f.box(bx, 793 + h, center, 23, 4, 158, 0xeee4cd);
        f.box(bx, 834, center + s * 86, 22, 28, 4, 0xf8efda);
        f.box(bx, 761 + h, center + s * 86, 24, 5, 4, brass);
      }
    }
  }
  return f.build();
}

const name = "hd-furnishings";

export function furnishRoom(root: Group, key: string) {
  const current = root.getObjectByName(name);
  if (current) release(current);
  let details: Group;
  const detailed = key.startsWith("hd-");
  const room = detailed ? key.slice(3) : key;
  switch (room) {
    case "room-class":
      details = classroom(0, detailed);
      break;
    case "room-bridge":
      details = new Group();
      // Keep both wings separately cullable from the 105 m connector.
      details.add(classroom(1, detailed), classroom(2, detailed));
      details.children[1].position.set(-.98, -3.05, 105.38);
      break;
    case "room-dorm":
    case "room-dining":
    case "room-store": {
      const f = new Fittings();
      if (room === "room-dorm") furnishDorm(f, detailed, root);
      else if (room === "room-dining") {
        furnishDining(f, detailed, root);
        if (typeof document !== "undefined") {
          const signs = canteenSigns(
            document.createElement("canvas"),
            detailed,
          );
          if (signs) f.panels.add(signs);
        }
      } else stockStore(f, detailed, root);
      details = f.build();
      break;
    }
    case "room-library":
      details = library(detailed);
      break;
    default:
      return;
  }
  details.name = name;
  root.add(details);
}
