import { Color, LinearSRGBColorSpace, Matrix4, Vector3 } from "three";
import { variantSeed } from "./prop-seed";
import { hedgeGeometry, hedgeTint } from "./scenery-hedges";
import type { Plant } from "./scenery-plants";

// Tag both sides of the replacement. The original gets a dedicated
// packed size, the matching near instance gets the same habit number.
// Two millimetre signed offsets cover both beds' heads (r <= 202 mm).
export const flowerProfile = 5, flowerUnit = .002, flowerRange = 13;
export const flowerRoot = -.78, flowerHeight = 1.23;

// Only the upper rings of the small graded flower heads at these sites.
// The lakeside border already has native blossoms in both detail packs.
// Do not treat pink walls or the larger flowering tree crowns as bedding.
const sites = new Map([
  ["services", {
    radius: .107,
    height: .14,
    tones: [0xd92144, 0xfd749e, 0xffedde, 0xed3051],
  }],
  ["plaza", {
    radius: .202,
    height: .208,
    tones: [0xb32f4d, 0xbb2848, 0xdd4c54],
  }],
]);
for (const site of sites.values()) {
  site.tones = site.tones.map((hex) =>
    new Color(hex).getHex(LinearSRGBColorSpace)
  );
}

export function flowerHead(
  zone: string,
  center: Vector3,
  radius: number,
  height: number,
  color: Color,
): Plant | undefined {
  const site = sites.get(zone);
  // Radius is inferred from a 0.16 r tip offset in a quantised model.
  if (
    !site || Math.abs(height - site.height) > .006 ||
    Math.abs(radius - site.radius) > .031
  ) return;
  const tone = site.tones.indexOf(color.getHex(LinearSRGBColorSpace));
  if (tone < 0) return;
  const random = variantSeed(
    Math.round(center.x * 100),
    Math.round(center.z * 100),
    tone,
  );
  const r = site.radius * (.91 + .15 * random());
  const matrix = new Matrix4().makeRotationY(random() * Math.PI * 2)
    .scale(new Vector3(r, height, r)).setPosition(center);
  return {
    center,
    matrix,
    kind: 1,
    shape: 0,
    habit: flowerProfile,
    color: hedgeTint,
  };
}

// A court border shares its draw with the clipped hedge. Elsewhere the
// same flower is instanced individually at the original GLB flower heads.
// Keep petals in a suffix so winter leaves a tawny seed head on each stem.
export function flowerGeometry(high: boolean, court: boolean) {
  const count = court ? 54 : 1;
  const leaves = high ? 7 : 4, petals = high ? 8 : 6;
  const ring = high ? 4 : 2;
  const vertices = count * (6 + 4 * leaves + 7 + 1 + ring * petals);
  const perennial = count * (6 + 2 * leaves + 6) * 3;
  const bloom = count * ring * petals * 3;
  const geometry = hedgeGeometry(high, vertices, perennial + bloom, court);
  const { position, normal, color, uv, coverage } = geometry.attributes;
  const indices = geometry.index!.array;
  let vertex = position.count - vertices;
  let index = indices.length - perennial - bloom;
  const winter = indices.length - bloom;
  let flower = winter;
  for (let i = 0; i < count; i++) {
    const random = variantSeed(173, i);
    const row = i % 3;
    // Local +X always faces the driveway. End the bed before the bench
    // on the west and keep the opposite strip a matching length.
    const x = court ? 1.265 + .306 * row + .09 * (random() - .5) : 0;
    const z = court
      ? (Math.floor(i / 3) - 8.5) * .238 + .13 * (random() - .5)
      : 0;
    const y = court ? -.62 : flowerRoot;
    const width = court ? .082 + .045 * random() : .98;
    const height = court ? .427 - row * .072 + .18 * random() : flowerHeight;
    const angle = random() * Math.PI * 2;
    const tilt = .24 + random() * .37;
    const lean = .31 * width * Math.sin(angle);
    const rise = court ? width / height : .43;
    const warmth = .5 + .31 * Math.sin(2.6 * z + row) + .18 * Math.cos(angle);
    // Curved blades below the head. Each folded pair shares a central rib.
    const point = (
      dx: number,
      t: number,
      dz: number,
      light: number,
      tag = 1.25,
    ) => {
      position.setXYZ(vertex, x + dx + t * lean, y + t * height, z + dz);
      normal.setXYZ(vertex, dx / width + tilt, 1, dz / width);
      color.setXYZ(
        vertex,
        light * (.72 + .37 * t),
        light,
        light * (1.18 - .54 * t),
      );
      coverage.setX(vertex, tag);
      uv.setXY(vertex, warmth, light);
      return vertex++;
    };
    const base = vertex;
    for (let j = 0; j < 3; j++) {
      const a = angle + j * Math.PI * 2 / 3;
      const dx = width * .078 * Math.cos(a), dz = width * .078 * Math.sin(a);
      point(dx, 0, dz, .38);
      // Bury the end in the domed head, including when petals are gone.
      point(dx, 1 + rise * .31, dz, 1.12);
      const u = base + 2 * j, v = base + 2 * ((j + 1) % 3);
      indices.set([u, u + 1, v, v, u + 1, v + 1], index);
      index += 6;
    }
    for (let j = 0; j < leaves; j++) {
      const a = angle + j * 2.4;
      const length = (court ? .174 - .009 * j : width) *
        (.97 + .16 * Math.sin(a));
      const dx = length * Math.cos(a), dz = length * Math.sin(a);
      const t = .012 + .012 * j * j;
      const spread = j < 3 ? .39 : .26;
      const k = point(0, t, 0, .31);
      point(dx * .54 - dz * spread, t + .19, dz * .54 + dx * spread, .97);
      point(dx, t + .296 + .108 * Math.sin(a), dz, 1.74);
      point(dx * .54 + dz * spread, t + .24, dz * .54 - dx * spread, 1.23);
      indices.set([k, k + 1, k + 2, k, k + 2, k + 3], index);
      index += 6;
    }
    // A cupped rim with darker notches between the petals. Faces wind
    // upwards and tilt towards the path. Seed heads use their own tint.
    const rimPoint = (
      a: number,
      r: number,
      lift: number,
      light: number,
      tag: number,
    ) => {
      const dx = r * Math.cos(a);
      return point(
        width * dx,
        1 + (lift - dx * tilt) * rise,
        -width * r * Math.sin(a),
        light,
        tag,
      );
    };
    const heart = rimPoint(0, 0, .35, 1.19, 6);
    for (let j = 0; j < 6; j++) {
      const k = rimPoint(angle + j * Math.PI / 3, .32, .084, .64, 6);
      indices.set([heart, k, heart + 1 + (j + 1) % 6], index);
      index += 3;
    }
    const center = rimPoint(0, 0, .09, .47, 7);
    for (let j = 0; j < petals * ring; j++) {
      const a = angle + j * Math.PI * 2 / (petals * ring);
      const notch = j % ring === 0, tip = j % ring === ring / 2;
      const wave = Math.cos(a * 3);
      const r = notch ? .41 : (tip ? 1.04 : .833) + .085 * wave;
      const lift = notch ? .118 : (tip ? .317 : .41) + .118 * Math.sin(3 * a);
      const light = notch ? .59 : (tip ? 1.34 : .95) + .17 * wave;
      const k = rimPoint(a, r, lift, light, 7);
      indices.set([center, k, center + 1 + (j + 1) % (petals * ring)], flower);
      flower += 3;
    }
  }
  return { geometry, winter };
}
