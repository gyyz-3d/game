import { BufferGeometry, Float32BufferAttribute } from "three";

// The same template carries one grass rosette, a wildflower, and folded
// litter. Coverage 8–12 are opaque. UV.x selects the tint, UV.y is the
// bend weight. Every point on a flower head moves with its stem tip.
export function meadowGeometry(high: boolean) {
  const positions: number[] = [],
    normals: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    tags: number[] = [],
    indices: number[] = [];
  function point(
    x: number,
    y: number,
    z: number,
    tag: number,
    tint: number,
    light: number,
    bend = 0,
    nx = 0,
    nz = 0,
  ) {
    positions.push(x, y, z);
    normals.push(nx, 1, nz);
    colors.push(light, light, light);
    uv.push(tint, bend);
    tags.push(tag);
    return tags.length - 1;
  }
  // Bent blades fan away from a dark crown, with a pale upper edge.
  // Stagger the heights and cant the folds to break up the silhouette.
  for (let i = 0; i < (high ? 14 : 8); i++) {
    const a = i * 2.39996, c = Math.cos(a), s = Math.sin(a);
    const reach = .166 + .061 * Math.sin(4.1 * i);
    const h = .157 + .071 * Math.cos(1.77 * i),
      w = .018 + .007 * Math.sin(3.29 * i);
    const blade = (
      r: number,
      y: number,
      side: number,
      light: number,
      wind: number,
    ) =>
      point(
        c * r - s * side,
        y,
        s * r + c * side,
        8,
        .5 + .5 * c,
        light,
        wind,
        c * .57 - s * side * 18,
        s * .57 + c * side * 18,
      );
    const root = blade(.014, -.006, 0, .28, 0);
    const left = blade(reach * .42, h * .74, w, .91, .18);
    const right = blade(reach * .42, h * .68, -w, .66, .18);
    const tip = blade(reach, h, 0, 1.64, .52);
    if (high) {
      const rib = blade(reach * .44, h * .8, 0, 1.06, .18);
      indices.push(
        root,
        left,
        rib,
        root,
        rib,
        right,
        left,
        tip,
        rib,
        rib,
        tip,
        right,
      );
    } else indices.push(root, left, tip, root, tip, right);
  }
  // An upright triangular stem and an ochre cone remain after petal fall.
  const tau = 2 * Math.PI;
  const height = .276;
  const stem = .006, radius = .025, tip = .027, rim = .006, tilt = .32;
  // The three stem columns meet alternate ribs of the six-sided cone.
  // Follow its slope so removal of the petals never exposes a gap.
  const joint = height + tip - (tip - rim) * stem / radius;
  const start = tags.length;
  for (let i = 0; i < 3; i++) {
    const a = i * tau / 3, x = stem * Math.cos(a), z = stem * Math.sin(a);
    const k = point(x, -.004, z, 12, 0, .41);
    point(x + .045, joint - x * tilt, z, 12, 0, 1, 1);
    const next = start + 2 * ((i + 1) % 3);
    indices.push(k, k + 1, next, next, k + 1, next + 1);
  }
  function cup(n: number, tag: number) {
    const seed = tag === 10;
    const hub = point(
      .045,
      height + (seed ? tip : 0),
      0,
      tag,
      0,
      seed ? 1.14 : .51,
      1,
    );
    for (let j = 0; j < n; j++) {
      const a = j * tau / n, c = Math.cos(a), s = Math.sin(a);
      const r = seed ? radius : j % 2 ? .093 + .009 * c : .049;
      const lift = seed ? rim : j % 2 ? .034 + .008 * Math.cos(a * 3) : .013;
      const k = point(
        .045 + r * c,
        height + lift - r * c * tilt,
        -r * s,
        tag,
        0,
        seed ? .78 : j % 2 ? 1.31 : .81,
        1,
        c * .35 + .28,
        -s * .35,
      );
      indices.push(hub, k, hub + 1 + (j + 1) % n);
    }
  }
  cup(6, 10);
  for (let i = 0; i < (high ? 5 : 3); i++) {
    const a = 2.4 * i + .81, x = .163 * Math.cos(a), z = .163 * Math.sin(a);
    const c = Math.cos(a * 3), s = Math.sin(a * 3);
    const leaf = (r: number, w: number, lift: number, light: number) =>
      point(
        x + c * r - s * w,
        .007 + lift,
        z + s * r + c * w,
        11,
        i * .23,
        light,
      );
    const base = leaf(-.061, 0, 0, .63), left = leaf(.002, .036, .009, 1.17);
    const tip = leaf(.074, 0, .013, .87), right = leaf(.003, -.04, .005, .62);
    const rib = leaf(0, 0, .019, 1.31);
    indices.push(
      base,
      left,
      rib,
      left,
      tip,
      rib,
      tip,
      right,
      rib,
      right,
      base,
      rib,
    );
  }
  const winter = indices.length;
  cup(high ? 16 : 10, 9);
  const geometry = new BufferGeometry().setIndex(indices);
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setAttribute("coverage", new Float32BufferAttribute(tags, 1));
  return { geometry, winter };
}

export const meadowRange = [0, 10, 16];

export const meadowGrowth = `
  if(habit==6.){
    vCoverage=-1.;
    vLeaf=0.;
    vec3 anchor=place[3].xyz;
    float reach=uModels>1.5 ? ${meadowRange[2]}. : ${meadowRange[1]}.;
    float fade=1.-smoothstep(reach*.69,reach,distance(cameraPosition,anchor));
    float seed=dot(anchor.xz,vec2(4.61,2.17));
    float accent=.5+.5*sin(seed);
    vec3 paint;
    if(coverage==11.){
      float hue=fract(accent+uv.x);
      // Fallen petals in spring, a deep copper carpet in autumn. Just
      // a few dry leaves survive winter. Summer clears the ground.
      float scatter=uSeason.x*step(.41,hue)*.58+uSeason.y+uSeason.z*step(.72,hue)*.78;
      transformed.xz*=scatter*step(1.5,shape)*(.67+.57*hue);
      paint=mix(vec3(.44,.068,.016),vec3(.96,.56,.054),hue);
      paint=mix(paint,vec3(.92,.52,.54),uSeason.x);
      paint=mix(paint,vec3(.31,.15,.053),uSeason.z);
    }else{
      float present=coverage==8. ? 1. : mod(shape,2.);
      transformed*=present;
      float growth=(1.-.41*uSeason.z-.11*uSeason.y-.08*uSeason.x)*(.79+.42*accent);
      transformed.y*=growth;
      vLeaf=uv.y*present*growth*fade*length(place[1].xyz);
      if(coverage==9.){
        vec3 spring=mix(vec3(.96,.21,.39),vec3(1.,.87,.74),accent);
        vec3 summer=mix(vec3(.38,.21,.84),vec3(.96,.84,.68),accent);
        paint=mix(mix(summer,spring,uSeason.x),vec3(.95,.26,.016),uSeason.y);
      }else if(coverage==10.){
        paint=mix(vec3(.98,.54,.043),vec3(.31,.16,.051),uSeason.z);
      }else{
        float tone=.53*accent+.47*uv.x;
        paint=mix(vec3(.027,.129,.053),vec3(.21,.384,.047),tone);
        paint=mix(paint,vec3(.25,.43,.081),uSeason.x*.49);
        paint=mix(paint,vec3(.47,.29,.046),uSeason.y*(.41+.49*tone));
        paint=mix(paint,vec3(.29,.24,.13),uSeason.z*.83);
      }
    }
    vColor.rgb=c*paint;
    // Litter shrinks in plan only. Keep the folded edge above the
    // shadow surface until the last triangle collapses at the cutoff.
    transformed.xz*=fade;
    if(coverage!=11.) transformed.y*=fade;
  }
`;
