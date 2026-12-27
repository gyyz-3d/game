import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Mesh,
  MeshLambertMaterial,
} from "three";
import type { WeatherUniforms } from "./scenery-light";

// A continuous, non-colliding backdrop beneath the rectangular GLB. The
// silhouette suggests distant wooded hills, not navigable survey data.
export function horizon(state: WeatherUniforms) {
  const positions: number[] = [],
    colours: number[] = [],
    indices: number[] = [];
  const rings = [
    [.82, -13, 0],
    [.88, -1.6, 0],
    [1.12, -1.42, 0],
    [1.14, 5, 4],
    [1.23, 3, 5],
    [1.36, 39, 25],
    [1.52, 10, 12],
    [1.73, 61, 27],
    [1.84, 36, 19],
    [1.94, 77, 33],
  ];
  const steps = 196;
  for (let i = 0; i <= steps; i++) {
    const a = 2 * Math.PI * i / steps, x = Math.cos(a), z = Math.sin(a);
    for (let k = 0; k < rings.length; k++) {
      const [r, h, spread] = rings[k];
      const wave = Math.sin(a * 7 + k) * .38 + Math.cos(a * 15 - k) * .31 +
        Math.sin(a * 31 + k * 1.3) * .22 + .09 * Math.cos(a * 79);
      const y = h + spread * wave;
      const scale = r / Math.max(Math.abs(x), Math.abs(z));
      positions.push(349.5 + 330.5 * x * scale, y, 302.5 + 344.5 * z * scale);
      const shade = .77 + wave * .13 + k * .05;
      colours.push(.122 * shade, .228 * shade, .176 * shade + .008 * k);
      if (!i || !k) continue;
      const n = i * rings.length + k, m = n - rings.length;
      indices.push(n, n - 1, m - 1, n, m - 1, m);
    }
  }
  // Distant context follows the west road and south edge of landscape.slab.
  // Merge every face into the same depth-tested draw as the mountain rings.
  const walls = Array(positions.length / 3).fill(0);
  type Vertex = [number, number, number];
  type Colour = [number, number, number];
  function quad(
    a: Vertex,
    b: Vertex,
    c: Vertex,
    d: Vertex,
    rgb: Colour,
    facade = 0,
  ) {
    const i = walls.length;
    positions.push(...a, ...b, ...c, ...d);
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    for (let k = 0; k < 4; k++) {
      colours.push(...rgb);
      walls.push(facade);
    }
  }
  function boulevard(
    x: number,
    z: number,
    length: number,
    dx: number,
    dz: number,
  ) {
    function strip(start: number, end: number, y: number, rgb: Colour) {
      const p = (
        t: number,
        l: number,
      ): Vertex => [x + dx * l - dz * t, y, z + dz * l + dx * t];
      quad(p(start, 0), p(end, 0), p(end, length), p(start, length), rgb);
    }
    strip(-13, 13, -.72, [.139, .162, .18]);
    strip(-2, 2, -.67, [.089, .159, .086]);
    for (const s of [-1, 1]) strip(11 * s, 11.37 * s, -.66, [.61, .62, .52]);
  }
  boulevard(-1, -148, 767, 0, 1);
  boulevard(-9, 625, 755, 1, 43 / 661);
  let seed = 494;
  function random() {
    seed = Math.imul(1664525, seed) + 1013904223;
    return (seed >>> 0) / 4294967296;
  }
  function tower(
    x: number,
    z: number,
    y: number,
    rx: number,
    rz: number,
    value: number,
  ) {
    const p = (
      s: number,
      t: number,
      h: number,
    ): Vertex => [x + rx * s, h, z + rz * t];
    const a = p(-1, -1, y), b = p(1, -1, y), c = p(1, 1, y), d = p(-1, 1, y);
    const wall: Colour = [.48 * value, .51 * value, .51 * value];
    const side: Colour = [.29 * value, .36 * value, .41 * value];
    quad(p(-1, -1, -4), p(1, -1, -4), b, a, wall, 1);
    quad(p(1, 1, -4), p(-1, 1, -4), d, c, wall, 1);
    quad(p(1, -1, -4), p(1, 1, -4), c, b, side, 1);
    quad(p(-1, 1, -4), p(-1, -1, -4), a, d, side, 1);
    quad(a, d, c, b, [.43, .48, .51]);
  }
  // Variable-height groups, with gaps to keep the ridgeline visible.
  for (
    const [x, z, dx, dz, count, height] of [
      [-75, -145, 0, 35, 8, 101],
      [-140, -85, 0, 43, 6, 126],
      [-60, 166, 0, 41, 5, 58],
      [-139, 351, 0, 42, 4, 92],
      [-61, 480, 0, 39, 4, 52],
      [-49, 738, 45, 0, 11, 96],
      [237, 727, 52, 0, 5, 42],
      [412, 790, 47, 0, 6, 122],
      [134, -166, 40, 0, 8, 81],
      [705, -179, 33, 0, 6, 88],
      [820, 246, 0, 44, 6, 56],
    ]
  ) {
    for (let i = 0; i < count; i++) {
      const cx = x + i * dx + random() * 13;
      const cz = z + i * dz + random() * 12;
      const h = height * (.66 + .37 * random());
      const value = .78 + .34 * random();
      tower(cx, cz, h, 9 + random() * 5, 9 + random() * 5, value);
      tower(cx, cz, h * .21, 16, 17, .67);
      tower(cx + 2, cz - 2, h + 4, 5, 6, .87);
    }
  }
  // Low residential frontage and a wooded verge tie the towers to the road.
  for (let i = 0; i < 22; i++) {
    if (i % 6 === 0) continue;
    tower(-40, -32 + i * 29, 10 + random() * 8, 9, 11, .9);
    tower(-22 + i * 35, 679 + i * 2, 13 + random() * 9, 14, 10, .81);
  }
  function grove(x: number, z: number, r: number) {
    const base = walls.length;
    for (let k = 0; k < 6; k++) {
      const a = k * 1.0472;
      const scale = r * (.8 + .27 * random());
      const light = .73 + random() * .34;
      positions.push(
        x + Math.cos(a) * scale,
        1.7 + r * random() * .31,
        z + Math.sin(a) * scale,
      );
      colours.push(.076 * light, .145 * light, .123 * light);
      walls.push(0);
      const i = base + k, j = base + (k + 1) % 6;
      indices.push(i, base + 6, j, i, j, base + 7);
    }
    positions.push(x + .26 * r, r * 1.36, z - .26 * r, x, -5, z);
    colours.push(.157, .254, .179, .046, .093, .056);
    walls.push(0, 0);
  }
  for (let i = 0; i < 98; i++) {
    const side = i % 2;
    grove(-23 - random() * 5, -57 + 6.81 * i, 5 + random() * 4);
    grove(-98 - random() * 26, -49 + 6.7 * i, 10 + random() * 8);
    grove(-42 + i * 8, 646 + i * .52 + side * 4, 6 + random() * 3);
    grove(-15 + i * 8, 709 + i * .52 + random() * 24, 9 + random() * 9);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(positions), 3),
  );
  geometry.setAttribute(
    "color",
    new BufferAttribute(new Float32Array(colours), 3),
  );
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.setAttribute(
    "wall",
    new BufferAttribute(new Float32Array(walls), 1),
  );
  const material = new MeshLambertMaterial({
    vertexColors: true,
    side: DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPhase = state.phase;
    shader.uniforms.uNoise = state.grain;
    shader.vertexShader = "attribute float wall; varying vec3 district;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
        #include <begin_vertex>
        district=vec3((position.x+position.z)*.32,position.y*.31,wall);`,
      );
    shader.fragmentShader =
      "uniform vec4 uPhase; uniform sampler2D uNoise; varying vec3 district;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `
      #include <color_fragment>
      if(district.z>.5){
        vec2 edge=abs(fract(district.xy)-.5);
        float blur=clamp(length(fwidth(district.xy)),.03,.85);
        float glass=1.-smoothstep(.25-blur*.5,.25+blur*.5,max(edge.x*.78,edge.y));
        diffuseColor.rgb*=(1.-.57*glass)*mix(.61,1.,smoothstep(0.,8.,district.y));
        diffuseColor.rgb*=.93+.12*smoothstep(.2,.5,fract(district.x*.25));
        float lamp=texture2D(uNoise,(floor(district.xy)+.5)/128.).r;
        totalEmissiveRadiance+=vec3(.92,.65,.34)*(1.-uPhase.z)*glass*smoothstep(.57,.81,lamp);
      }`,
      );
  };
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 3;
  return mesh;
}
