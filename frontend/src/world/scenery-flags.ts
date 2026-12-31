import {
  BufferAttribute,
  type BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  type Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
  type Vector4,
} from "three";

// Local origin at the upper hoist corner of each taller centre flag.
// The track masts face the opposite way, towards the field.
const platforms = {
  plaza: {
    x: 288.614,
    y: 17.88,
    z: 527.569,
    yaw: .035,
    gap: 2.15,
    lower: 1.27,
    centre: 1.97,
    side: 1.79,
  },
  sport: {
    x: 118.65,
    y: 17.34,
    z: 339.962,
    yaw: Math.PI - .033,
    gap: 3.1,
    lower: 1.13,
    centre: 2.73,
    side: 2.29,
  },
};
type Platform = typeof platforms.plaza;

function rgba(rgb: number) {
  return new Uint32Array(
    new Uint8Array([rgb >> 16, rgb >> 8, rgb, 255]).buffer,
  )[0];
}

const ink = rgba(0x982036), gold = rgba(0xffde00);

// One mipmapped atlas per platform. Bake the exported school print into
// the cloth once, so the two ink layers cannot shimmer or separate in wind.
function prints(overview: boolean) {
  const scale = overview ? .25 : 1;
  const w = 600 * scale, h = 400 * scale;
  const data = new Uint32Array(w * h * 2);
  const red = rgba(0xb62b40), white = rgba(0xfffdf7);
  data.fill(rgba(0xee1c25));
  for (let y = 0; y < h; y++) {
    data.fill(
      y < 68 * scale || y >= 342 * scale ? red : white,
      y * 2 * w,
      y * 2 * w + w,
    );
  }
  // Scan-convert at texel centres. Adjacent triangles share the same
  // half-open edge rule, including the holes in the traced seal.
  function triangle(a: Vector3, b: Vector3, c: Vector3, color: number) {
    if (a.y > b.y) [a, b] = [b, a];
    if (b.y > c.y) [b, c] = [c, b];
    if (a.y > b.y) [a, b] = [b, a];
    for (let row = Math.ceil(a.y * scale - .5); row + .5 < c.y * scale; row++) {
      const y = (row + .5) / scale;
      const start = y < b.y ? a : b, end = y < b.y ? b : c;
      const left = a.x + (c.x - a.x) * (y - a.y) / (c.y - a.y);
      const right = start.x +
        (end.x - start.x) * (y - start.y) / (end.y - start.y);
      const offset = row * 2 * w;
      data.fill(
        color,
        offset + Math.ceil(Math.min(left, right) * scale - .5),
        offset + Math.ceil(Math.max(left, right) * scale - .5),
      );
    }
  }

  // 国旗制法说明: 30 × 20 grid, one tip of each small star towards (5, 5).
  const inner = Math.cos(2 * Math.PI / 5) / Math.cos(Math.PI / 5);
  for (const [x, y] of [[5, 5], [10, 2], [12, 4], [12, 7], [10, 9]]) {
    const centre = new Vector3(600 + x * 20, y * 20);
    const radius = x === 5 ? 60 : 20;
    const angle = x === 5 ? -Math.PI / 2 : Math.atan2(5 - y, 5 - x);
    const edge = Array.from({ length: 10 }, (_, i) => {
      const t = angle + i * Math.PI / 5, r = i % 2 ? radius * inner : radius;
      return new Vector3(
        centre.x + r * Math.cos(t),
        centre.y + r * Math.sin(t),
      );
    });
    for (let i = 0; i < 10; i++) {
      triangle(centre, edge[i], edge[(i + 1) % 10], gold);
    }
  }
  const map = new DataTexture(new Uint8Array(data.buffer), w * 2, h);
  map.colorSpace = SRGBColorSpace;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.flipY = true;
  map.needsUpdate = true;
  return { map, triangle };
}

const linear = (rgb: number) => new Color(rgb).getHex(LinearSRGBColorSpace);
const border = linear(0xb62b40),
  paper = linear(0xfffdf7),
  lettering = linear(0x982036);

function removeStaticFlags(
  host: Object3D,
  platform: Platform,
  frame: Matrix4,
  atlas: ReturnType<typeof prints>,
) {
  const { gap, lower, centre, side } = platform;
  const shade = new Color(), p = new Vector3();
  let removed = 0;
  host.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    const geometry: BufferGeometry = mesh.geometry;
    const { position, color } = geometry.attributes;
    if (!color || !geometry.index) return;
    const local = frame.clone().invert().multiply(mesh.matrixWorld);
    const cloth = new Uint8Array(position.count);
    const marks = new Map<number, Vector3>();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(local);
      if (
        Math.abs(p.z) > .32 || p.x < -gap - .01 || p.x > gap + side + .01 ||
        p.y > .01 || p.y < -lower - side * .76
      ) continue;
      const rgb = shade.fromBufferAttribute(color, i).getHex(
        LinearSRGBColorSpace,
      );
      if (rgb !== border && rgb !== paper && rgb !== lettering) continue;
      cloth[i] = 1;
      if (rgb !== lettering || p.x < 0 || p.x > centre) continue;
      // Undo the centre panel's authored horizontal fold and vertical
      // sag (school_flag.py). Retain only its front, before replacing it.
      const u = p.x * 600 / centre;
      const fold = Math.max(0, Math.min(1, (u - 202) / 196));
      const depth = .05 * p.x +
        centre / 600 * 23 * Math.sin(Math.PI * fold) ** 2;
      if (p.z > depth) {
        marks.set(
          i,
          new Vector3(u, -p.y * 600 / centre - 31 * u / 600 - 10 * fold),
        );
      }
    }
    const indices = geometry.index.array;
    let end = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      if (cloth[a] && cloth[b] && cloth[c]) {
        const v = marks.get(a), w = marks.get(b), t = marks.get(c);
        if (v && w && t) atlas.triangle(v, w, t, ink);
        continue;
      }
      if (end !== i) {
        indices[end] = a;
        indices[end + 1] = b;
        indices[end + 2] = c;
      }
      end += 3;
    }
    if (end < indices.length) {
      geometry.setIndex(new BufferAttribute(indices.subarray(0, end), 1));
      removed += indices.length - end;
    }
  });
  return removed;
}

type Phase = { value: Vector4 };
function fabric(map: DataTexture, phase: Phase) {
  const material = new MeshLambertMaterial({ map, side: DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPhase = phase;
    shader.vertexShader = `
      uniform vec4 uPhase;
      vec3 cloth(vec2 p) {
        float u=p.x, t=uPhase.x, wind=uPhase.y;
        float gust=sin(.87*t+modelMatrix[3].x*.12);
        float wave=8.8*u-4.4*t + modelMatrix[3].x*.65 + .46*gust + p.y*1.8;
        float ripple=sin(wave*1.82-1.6*t-p.y*3.);
        float curl=.055+.04*wind;
        return vec3(
          u*(.976-.036*u + .013*sin(wave+.7)),
          p.y+u*(-.11+.06*wind+.02*gust+.021*sin(wave)+.009*u*ripple),
          u*(.052*gust+curl*sin(wave)+.021*u*ripple)
        );
      }
    ` + shader.vertexShader.replace(
      "#include <beginnormal_vertex>",
      `
        vec3 point = cloth(position.xy);
        vec3 du = cloth(position.xy + vec2(.001,0.)) - point;
        vec3 dv = cloth(position.xy + vec2(0.,.001)) - point;
        vec3 objectNormal = normalize(cross(du,dv));
      `,
    ).replace("#include <begin_vertex>", "vec3 transformed = point;");
    // The school print reads on both sides. National stars stay against
    // the pole on both sides, so only the school half reverses its UV.
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
      vec2 printUV = vMapUv;
      float inset = min(.04, .65*fwidth(printUV.x));
      if (printUV.x < .5) {
        if (!gl_FrontFacing) printUV.x = .5-printUV.x;
        printUV.x = min(printUV.x, .5-inset);
      } else printUV.x = max(printUV.x, .5+inset);
      diffuseColor *= texture2D(map,printUV);
    `,
    );
  };
  return material;
}

export function prepareFlags(zone: string, root: Object3D, phase: Phase) {
  if (zone !== "base" && zone !== "sport" && zone !== "plaza") return;
  const overview = zone === "base";
  const pending: [Object3D, Group][] = [];
  for (const area of ["plaza", "sport"] as const) {
    if (!overview && area !== zone) continue;
    const host = root.getObjectByName((overview ? "zone_" : "detail_") + area);
    if (!host) continue;
    const platform = platforms[area];
    const { x, y, z, yaw, gap, lower, centre, side } = platform;
    const frame = new Matrix4().makeRotationY(-yaw).setPosition(x, y, z);
    const atlas = prints(overview);
    if (!removeStaticFlags(host, platform, frame, atlas)) continue;
    const group = new Group();
    group.name = "flags_" + area;
    group.matrixAutoUpdate = false;
    // Cancel the non-uniform quantisation scale without decomposing it.
    group.matrix.copy(host.matrixWorld).invert().multiply(frame);
    const material = fabric(atlas.map, phase);
    for (const i of [-1, 0, 1]) {
      const geometry = new PlaneGeometry(
        1,
        2 / 3,
        overview ? 12 : 28,
        overview ? 4 : 10,
      ).translate(.5, -1 / 3, 0);
      const uv = geometry.attributes.uv;
      for (let j = 0; j < uv.count; j++) {
        uv.setX(j, (uv.getX(j) + (i ? 0 : 1)) * .5);
      }
      geometry.computeBoundingSphere();
      geometry.boundingSphere!.radius += .22;
      const flag = new Mesh(geometry, material);
      flag.name = i ? "school_flag" : "national_flag";
      flag.position.set(gap * i, i ? -lower : 0, 0);
      flag.scale.setScalar(i ? side : centre);
      group.add(flag);
    }
    pending.push([host, group]);
  }
  // Attach after prepareCampus classifies the static meshes. The streamer
  // then swaps, hides and releases cloth with the exact host it replaced.
  return () => {
    for (const [host, group] of pending) host.add(group);
  };
}
