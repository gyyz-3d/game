import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Mesh,
  type Object3D,
  Uint8BufferAttribute,
} from "three";
import { arcade, schoolGallery } from "./court-arcade";
import { galleryRail, sash } from "./court-windows";
import { dorms, teaching } from "./collision-footprints";

// Dimensions in the local facade frames from architecture/classrooms.py,
// offices.py and residences.py. The additional profiles are illustrative.
// A narrow dark return and a pale rolled edge read even across the court.
const ivory = 0xffe8bf, zinc = 0xbacbd1, slate = 0x40566b;
const gold = 0xe4ac64, bronze = 0x93553f, pearl = 0xf5f3db;
const sides = [-1, 1];

// The same handful of finishes recur on every floor.
const swatches = new Map<number, [number, number, number]>();

// The three clocks are already part of the opaque facade batches.
// Only their eight vertices move, once per displayed minute. References
// have the lifetime of the streamed detail group, including tier swaps.
interface Origin {
  first: number;
  y: number;
  z: number;
}
interface Dial extends Origin {
  buffer: Float32BufferAttribute;
  minute: number;
}
const dials = new WeakMap<Object3D, Dial[]>();
export function setSchoolTime(root: Object3D, hour: number) {
  const list = dials.get(root);
  const minute = Math.floor(hour * 60) % 720;
  if (!list || minute === list[0].minute) return;
  for (const dial of list) {
    const { buffer, first, y, z } = dial;
    dial.minute = minute;
    // Both hands lie on the east wall. Its horizontal axis is local +Z.
    for (let h = 0; h < 2; h++) {
      const angle = minute * 2 * Math.PI / (h ? 60 : 720);
      const sn = Math.sin(angle), cs = Math.cos(angle);
      const width = h ? .013 : .019, length = h ? .262 : .202;
      for (let j = 0; j < 4; j++) {
        const r = j < 2 ? -.021 : length;
        const side = j === 1 || j === 2 ? width : -width;
        const i = first + h * 4 + j;
        buffer.setY(i, y + r * cs - side * sn);
        buffer.setZ(i, z + r * sn + side * cs);
      }
    }
    buffer.clearUpdateRanges();
    buffer.addUpdateRange(first * 3, 24);
    buffer.needsUpdate = true;
  }
}

// Indexed, flat-shaded extrusions. +Z is outward. Open backs meet an
// existing GLB face without drawing over it.
export class Trim {
  private pos: number[] = [];
  private colors: number[] = [];
  private index: number[] = [];
  private dial: { origin?: Origin } = {};
  private facing = 1;
  private crosswise = false;
  private depth = 0;

  // Medium fits all three wings in one draw per court. Write directly to
  // that court's buffers, rotating the north wing and galleries by 180°.
  wing(depth: number, facing: number, crosswise = false) {
    const t = new Trim();
    t.pos = this.pos;
    t.colors = this.colors;
    t.index = this.index;
    t.dial = this.dial;
    t.facing = this.facing * facing;
    t.depth = this.depth + this.facing * depth;
    t.crosswise = crosswise;
    return t;
  }

  private point(x: number, y: number, z: number, tone: number) {
    // Side walls face into the passage. Local +Z points out of the wall.
    if (this.crosswise) {
      this.pos.push(-this.facing * z, y, this.depth + this.facing * x);
    } else this.pos.push(this.facing * x, y, this.depth + this.facing * z);
    let rgb = swatches.get(tone);
    if (!rgb) {
      const { r, g, b } = new Color(tone);
      rgb = [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
      swatches.set(tone, rgb);
    }
    this.colors.push(rgb[0], rgb[1], rgb[2]);
  }

  // Convex artwork, clock faces and trim on an upright surface.
  panel(z: number, tone: number, ...corners: [number, number][]) {
    const base = this.pos.length / 3;
    for (const [x, y] of corners) this.point(x, y, z, tone);
    for (let i = 2; i < corners.length; i++) {
      this.index.push(base, base + i - 1, base + i);
    }
  }

  // Extrude a sheet along X, sharing both vertices across every bend.
  fold(
    x: number,
    y: number,
    width: number,
    profile: [number, number, number][],
  ) {
    const start = this.pos.length / 3;
    for (const [h, z, tone] of profile) {
      const i = this.pos.length / 3;
      this.point(x - width / 2, y + h, z, tone);
      this.point(x + width / 2, y + h, z, tone);
      if (i > start) this.index.push(i - 2, i - 1, i + 1, i - 2, i + 1, i);
    }
  }

  hands(y: number, z: number, tone: number) {
    this.dial.origin = { first: this.pos.length / 3, y, z: this.depth };
    for (const [d, w, length] of [[z, .019, .202], [z + .006, .013, .262]]) {
      this.panel(d, tone, [-w, y - .021], [w, y - .021], [w, y + length], [
        -w,
        y + length,
      ]);
    }
  }

  // A vertical web with a constant depth, optionally sloped in elevation.
  web(
    x: number,
    y: number,
    z: number,
    h: number,
    depth: number,
    tone: number,
    shift = 0,
  ) {
    const i = this.pos.length / 3;
    this.point(x, y, z, tone);
    this.point(x, y, z + depth, tone);
    this.point(x, y + h, z + depth + shift, tone);
    this.point(x, y + h, z + shift, tone);
    this.index.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  private bridge(start: number, count: number) {
    for (let i = 0; i < count; i++) {
      const a = start + i, b = start + (i + 1) % count;
      this.index.push(a, b, b + count, a, b + count, a + count);
    }
  }
  beam(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tone: number,
    inset = 0,
    back = tone,
  ) {
    const start = this.pos.length / 3;
    for (let i = 0; i <= 1; i++) {
      const a = w / 2 - i * inset,
        b = h / 2 - i * inset,
        front = z + i * d,
        c = i ? tone : back;
      this.point(x - a, y - b, front, c);
      this.point(x + a, y - b, front, c);
      this.point(x + a, y + b, front, c);
      this.point(x - a, y + b, front, c);
    }
    this.bridge(start, 4);
    const f = start + 4;
    this.index.push(f, f + 1, f + 2, f, f + 2, f + 3);
  }
  // Two corbels per study window. The flared shoe spreads the load
  // from a narrow aluminium jamb to the existing shade at y=2.922.
  // The bottom runs against the original upright with no matching back.
  studyPost(x: number, z: number) {
    this.beam(x, 1.853, z + .14, .063, 1.42, .128, pearl, 0, slate);
    const start = this.pos.length / 3;
    const band = (y: number, w: number, front: number, tone: number) => {
      this.point(x - w / 2, y, z + front, tone);
      this.point(x + w / 2, y, z + front, tone);
      this.point(x + w / 2, y, z + .147, tone);
      this.point(x - w / 2, y, z + .147, tone);
    };
    band(2.563, .063, .268, bronze);
    band(2.74, .094, .287, bronze);
    band(2.868, .224, .382, gold);
    band(2.922, .224, .382, ivory);
    for (let i = 0; i < 3; i++) this.bridge(start + 4 * i, 4);
  }
  // Open ends meet the parapet tile and underside of the handrail. Keep
  // the back closed because the gallery is visible through the balusters.
  picket(x: number, floor: number) {
    const base = this.pos.length / 3;
    for (const y of [floor + 1.02, floor + 1.2715]) {
      this.point(x - .0335, y, 2.738, slate);
      this.point(x + .0335, y, 2.738, slate);
      this.point(x + .0335, y, 2.676, slate);
      this.point(x - .0335, y, 2.676, slate);
    }
    this.bridge(base, 4);
    this.beam(x, floor + 1.147, 2.738, .04, .171, .024, gold, .005);
  }
  // Octagonal pipe, rolled socket rings and splayed collector share their
  // edges. The head touches the soffit. The toe opens out over the plinth.
  pipe(x: number) {
    const z = 6.19;
    let first = true;
    const ring = (y: number, r: number, tone: number, offset = 0) => {
      const n = this.pos.length / 3;
      for (let k = 0; k < 8; k++) {
        const a = (k + .5) * Math.PI / 4;
        this.point(x + r * Math.cos(a), y, z + offset - r * Math.sin(a), tone);
      }
      if (!first) this.bridge(n - 8, 8);
      first = false;
    };
    ring(.91, .066, slate, .185);
    ring(.91, .087, zinc, .185);
    ring(1.16, .075, zinc);
    const collars = [1.39, 4.04, 7.7, 11.36, 15.02, 17.62];
    for (const y of collars) {
      ring(y - .075, .075, zinc);
      ring(y - .054, .104, slate);
      ring(y + .054, .104, slate);
      ring(y + .075, .075, zinc);
    }
    ring(17.88, .075, zinc);
    ring(18.061, .156, slate);
    ring(18.101, .156, gold);
    ring(18.2, .156, zinc);
    for (const y of collars) {
      this.beam(
        x,
        y,
        6.02,
        .073,
        .088,
        z - .104 * Math.cos(Math.PI / 8) - 6.02,
        bronze,
      );
    }
  }
  add(root: Object3D, name: string, x: number, z: number, yaw: number) {
    const g = new BufferGeometry();
    const buffer = new Float32BufferAttribute(this.pos, 3);
    g.setAttribute("position", buffer);
    if (this.dial.origin) {
      const list = dials.get(root) ?? [];
      list.push({ buffer, ...this.dial.origin, minute: -1 });
      dials.set(root, list);
    }
    g.setAttribute("color", new Uint8BufferAttribute(this.colors, 3, true));
    g.setIndex(this.index);
    g.computeBoundingBox();
    const mesh = new Mesh(g);
    mesh.name = "trim_" + name;
    mesh.rotation.y = -yaw;
    mesh.position.set(x, 0, z);
    root.add(mesh);
  }
}

// Folded gutter in front of the roof's existing 108 mm fascia.
function gutter(t: Trim, x: number, y: number, z: number, w: number) {
  t.beam(x, y - .048, z, w, .092, .16, slate, .016, bronze);
  t.beam(x, y - .048, z + .16, w - .04, .035, .046, gold, .006);
}

function classroom(t: Trim, x: number, y: number) {
  // The raised ventilators reach 5.89. Keep the overline on the existing
  // hood and the two side beads outside the furthest vent edge.
  t.beam(x, y + 1.086, 5.99, 6.125, .064, .112, ivory, .009, bronze);
  t.beam(x, y - 1.095, 5.87, 6.07, .06, .074, slate, .008);
  for (const sign of sides) {
    t.beam(
      x + sign * 2.974,
      y - .012,
      5.71,
      .054,
      1.93,
      .083,
      pearl,
      .009,
      slate,
    );
  }
}

// The exposed upright and the narrow cap sit in the two clear sections
// between the three trailing planters on each side of the gallery.
function parapet(t: Trim, y: number) {
  for (const s of sides) {
    for (const [centre, width] of [[7.22, 6.8], [19.9, 3.46]]) {
      const x = s * centre;
      t.beam(x, y + 1.31, 2.65, width, .077, .095, pearl, 0, slate);
      t.beam(x, y + .942, 2.86, width, .088, .095, ivory, .012, bronze);
      for (const u of (centre < 10 ? [5.95, 8.45] : [19.85])) {
        t.picket(s * u, y);
      }
    }
  }
}

// The ground-floor window cases flank a 9.6 m walk-through. The two
// coloured corner blocks rest on the existing jambs, clear of the pulls.
function study(t: Trim, z: number) {
  for (const s of sides) {
    for (const centre of [10.5, 15, 19.5]) {
      const x = s * centre;
      t.beam(x, 3.001, z + .425, 4.14, .133, .136, ivory, .02, bronze);
      t.beam(x, .975, z + .214, 4.07, .106, .091, slate, .013);
      for (const side of sides) {
        t.studyPost(x + side * 1.935, z);
      }
    }
    const door = 7 * s;
    t.beam(door, 2.731, z + .247, 2.07, .123, .216, ivory, .017, bronze);
    for (const sign of sides) {
      const x = door + sign * .914;
      t.beam(x, 1.505, z + .178, .096, 2.295, .133, zinc, .014, slate);
      t.beam(x, 2.464, z + .311, .066, .235, .041, gold, .009);
    }
  }
}

function courts(root: Object3D, high: boolean) {
  const yaw = .075, c = Math.cos(yaw), s = Math.sin(yaw);
  for (const [k, [cx, cz]] of teaching.entries()) {
    const batch = high ? null : new Trim();
    for (const [row, depth] of [-36.2, 1.2, 36.2].entries()) {
      const facing = row === 0 ? -1 : 1;
      const angle = yaw + (row === 0 ? Math.PI : 0);
      const x = cx - depth * s, z = cz + depth * c;
      const t = batch?.wing(depth, facing) ?? new Trim();
      if (high) gutter(t, 0, 18.54, 6.445, 44.54);
      const first = [3.96, 5.4, 0][row];
      const levels = row === 2 ? 5 : 4;
      const pitch = (18.3 - first) / levels;
      for (let i = 0; i < levels; i++) {
        const y = first + i * pitch + (row === 2 ? 2.04 : 1.78);
        // classroom_bays starts at level 1 above either arcade, 0 in the south.
        const level = row === 2 ? i : i + 1;
        for (let j = 0; j < 6; j++) {
          const u = (j - 2.5) * 7.22;
          sash(t, u, y, level * 7 + j + row, high);
          if (high) classroom(t, u, y);
        }
      }
      if (row === 2) {
        // Only the third wing has unbroken brick piers to ground level.
        if (high) {
          for (const sign of sides) t.pipe(sign * 14.44);
        }
      } else {
        arcade(t, k, row, high);
        const rail = batch?.wing(depth - 6.37 * facing, -facing) ?? new Trim();
        for (let i = 0; i < 4; i++) {
          const floor = first + i * pitch;
          galleryRail(rail, floor, high);
          schoolGallery(rail, k, row, i + 1, floor, high);
          if (high) parapet(rail, floor);
        }
        if (high && row === 1) {
          study(t, 5.53);
          study(rail, 3.69 - 6.37);
        }
        if (high) {
          rail.add(
            root,
            "gallery_" + k + "_" + row,
            x + 6.37 * Math.sin(angle),
            z - 6.37 * Math.cos(angle),
            angle + Math.PI,
          );
        }
      }
      if (high) t.add(root, "classrooms_" + k + "_" + row, x, z, angle);
    }
    batch?.add(root, "courts_" + k, cx, cz, yaw);
  }
}

function plaza(root: Object3D) {
  // Yiqun already has pipes at the front corners and a sign over the
  // passage. Restrict new jambs to the two matching five-bay wings.
  for (const s of sides) {
    const t = new Trim();
    for (const wing of sides) {
      gutter(t, wing * 25.35, 19.56, 9.35, 16.76);
      for (let i = 0; i < 5; i++) {
        const x = wing * (17.73 + 3.37 * i);
        for (let level = 0; level < 5; level++) {
          const y = 2.45 + level * 3.73;
          t.beam(x, y + 1.316, 8.84, 2.92, .057, .155, ivory, .009, bronze);
          for (const sign of sides) {
            // The two front corner jambs already carry a downpipe.
            if (s > 0 && i === 4 && sign === wing) continue;
            t.beam(
              x + sign * 1.395,
              y,
              8.73,
              .117,
              2.4,
              .135,
              ivory,
              .019,
              bronze,
            );
          }
        }
      }
    }
    t.add(root, "yiqun_" + s, 291, 458, .035 + (s < 0 ? Math.PI : 0));
  }
}

function residences(root: Object3D) {
  for (const [k, [cx, cz, width, yaw]] of dorms.entries()) {
    const pitch = (width - 1.6) / 8;
    for (const s of sides) {
      const t = new Trim();
      for (let level = 0; level < 6; level++) {
        for (let j = 0; j < 8; j++) {
          if (level === 0 && (j === 3 || j === 4)) continue;
          const x = (j - 3.5) * pitch, y = level * 3.35 + 2.13;
          t.beam(
            x,
            y - 1.064,
            9.334,
            pitch - 1.23,
            .113,
            .127,
            ivory,
            .014,
            bronze,
          );
        }
      }
      t.add(
        root,
        "residence_" + k + "_" + s,
        cx,
        cz,
        yaw + (s < 0 ? Math.PI : 0),
      );
    }
  }
}

// Attach before prepareCampus assigns the shared campus material and
// registers the static bounds. Only the courtyards need medium fittings.
export function facadeTrim(zone: string, root: Object3D, high = true) {
  if (zone === "courts") courts(root, high);
  if (!high) return;
  if (zone === "plaza") plaza(root);
  if (zone === "residences") residences(root);
}
