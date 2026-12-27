import {
  BufferGeometry,
  type Camera,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  Plane,
  Points,
  type Scene,
  ShaderMaterial,
  Vector3,
  type WebGLRenderer,
} from "three";
import { lakeBed, shore, waterLevel } from "./lake";

// One lazy, closed lake volume. Keep the original campus, banks and sky
// above the water. The ground slab below the visible waterline is clipped.
function basin() {
  const columns = 36;
  const vertices: number[] = [], indices: number[] = [], bubbles: number[] = [];
  const light = { value: 1 }, time = { value: 0 };
  const uniforms = { light, time };
  const rows = shore.length / 2;
  for (let i = 0; i <= rows; i++) {
    const [a, b] = shore[i], [c, d] = shore[(shore.length - i) % shore.length];
    for (let j = 0; j <= columns; j++) {
      const u = j / columns, x = a + (c - a) * u, z = b + (d - b) * u;
      const edge = !i || i === rows || !j || j === columns;
      const bed = edge ? waterLevel + .35 : lakeBed(x, z) - .08;
      const k = vertices.length / 3;
      vertices.push(x, bed, z);
      if (i && j) {
        const high = k - columns - 1;
        indices.push(k, k - 1, high, high, high - 1, k - 1);
      }
      if (!edge && k % 3 === 0) bubbles.push(x, bed, z);
    }
  }
  const n = vertices.length / 3, length = indices.length;
  // A few submerged reed beds, placed along the same bank transects. Each
  // three-vertex blade bends at its tip, sharing the bed's draw call.
  for (let i = 1; i < n; i++) {
    const j = i % (columns + 1);
    if (
      !j || j === columns || i % 5 || i < columns + 1 ||
      i >= rows * (columns + 1)
    ) continue;
    const x = vertices[3 * i], y = vertices[3 * i + 1], z = vertices[3 * i + 2];
    if (y < -4.7 && i % 4) continue;
    const size = .27 + .44 * (1 + Math.sin(x * 2.371 + z));
    for (let k = 0; k < 10; k++) {
      const a = k * 2.4 + i, c = Math.cos(a), d = Math.sin(a);
      const radius = .3 + .13 * Math.sin(a * 4), rise = size * (1 - .07 * k);
      const u = x + c * radius * .53,
        v = z + d * radius * .53,
        t = vertices.length / 3;
      vertices.push(
        u - d * .047,
        y - .1,
        v + c * .047,
        u + d * .047,
        y - .1,
        v - c * .047,
        u + radius * c,
        y + rise,
        v + radius * d,
      );
      indices.push(t, t + 1, t + 2);
    }
  }
  const top = vertices.length / 3;
  for (let i = 0; i < n; i++) {
    vertices.push(vertices[i * 3], waterLevel + .08, vertices[i * 3 + 2]);
  }
  for (let i = 0; i < length; i++) indices.push(indices[i] + top);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  const lake = new Mesh(
    geometry,
    new ShaderMaterial({
      uniforms,
      side: DoubleSide,
      transparent: true,
      forceSinglePass: true,
      vertexShader: `
      uniform float time;
      varying vec3 pos;
      flat varying int surface;
      varying float blade;
      void main() {
        pos=position;
        surface=gl_VertexID>=${top}?1:gl_VertexID>=${n}?2:0;
        blade=surface==2 && (gl_VertexID-${n})%3==2 ? 1. : 0.;
        pos.x+=blade*.113*sin(time*1.36+pos.x+pos.z*.84);
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
      }
    `,
      fragmentShader: `
      uniform float time,light;
      varying vec3 pos;
      flat varying int surface;
      varying float blade;
      float hash(vec2 p) {
        vec3 a=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
        a+=dot(a,a.yzx+33.33);
        return fract((a.x+a.y)*a.z);
      }
      float noise2d(vec2 p) {
        vec2 tile=floor(p), a=fract(p);
        a=a*a*(3.-2.*a);
        return mix(mix(hash(tile),hash(tile+vec2(1,0)),a.x),
          mix(hash(tile+vec2(0,1)),hash(tile+1.),a.x),a.y);
      }
      void main() {
        vec3 ray=pos-cameraPosition;
        float range=length(ray);
        vec2 uv=pos.xz;
        float t=time*.73;
        vec2 warp=vec2(sin(uv.x*4.8+t)+sin(uv.y*8.-t),sin(uv.y*10.1+t));
        uv+=.064*warp;
        float v=sin(uv.x*2.6+t)+sin(dot(uv,vec2(.9,3.3))-t)
          +sin(dot(uv,vec2(4.2,-1.7))+.42*sin(t));
        float ripple=pow(max(0.,1.-abs(v)*.69),6.);
        vec3 fog=vec3(.017,.177,.163);
        vec3 color;
        float opacity=1.;
        if(surface==1) {
          // Leave the campus visible in the cone directly overhead.
          float cone=smoothstep(.56,.78,ray.y/range+.03*v);
          color=mix(vec3(.012,.109,.112),vec3(.39,.81,.7),cone);
          color+=vec3(.105,.23,.18)*ripple;
          opacity=mix(.99,.48,cone*exp(-.11*range));
        } else if(surface==2) {
          color=mix(vec3(.012,.045,.022),vec3(.21,.34,.05),blade);
          color*=.74+.31*ripple;
        } else {
          vec2 rockUV=pos.xz+pos.y*vec2(.57,.31);
          float sand=hash(floor(rockUV*93.));
          float rock=noise2d(rockUV*4.6+sin(rockUV*11.)*.19);
          float mixBed=noise2d(rockUV*.73)*.48+rock*.4+sand*.12;
          vec3 bed=mix(vec3(.039,.066,.028),vec3(.45,.41,.22),mixBed);
          color=bed*(.86+.58*ripple)*exp(.15*pos.y);
        }
        color=mix(fog,color,exp(-.125*range))*light;
        gl_FragColor=vec4(color,opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    }),
  );
  const dust = new BufferGeometry();
  dust.setAttribute("position", new Float32BufferAttribute(bubbles, 3));
  const motes = new Points(
    dust,
    new ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
      uniform float time,light;
      varying float alpha;
      void main() {
        float seed=position.x*.373+position.z*.917;
        vec3 p=position+vec3(.56*sin(seed*9.+time*.43),0.,.41*cos(seed+time*.57));
        p.y=mix(p.y,.19,fract(seed+time*(.04+.063*fract(seed*8.))));
        float r=length(p-cameraPosition);
        alpha=light*exp(-r*.18);
        gl_PointSize=clamp(11./r,1.,6.);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }
    `,
      fragmentShader: `
      varying float alpha;
      void main() {
        float r=length(gl_PointCoord-.5);
        gl_FragColor=vec4(.6,.94,.93,alpha*(1.-smoothstep(.12,.49,r)));
        #include <colorspace_fragment>
      }
    `,
    }),
  );
  motes.renderOrder = 1;
  const root = new Group();
  root.add(lake, motes);
  return {
    root,
    light,
    time,
    dispose() {
      root.removeFromParent();
      for (const item of [lake, motes]) {
        item.geometry.dispose();
        item.material.dispose();
      }
    },
  };
}

export class Underwater {
  private model?: ReturnType<typeof basin>;
  private original?: Plane[];
  private readonly clip = [new Plane(new Vector3(0, 1, 0), -waterLevel - .04)];
  constructor(private scene: Scene, private renderer: WebGLRenderer) {}

  update(swimming: boolean, camera: Camera, elapsed: number, hour: number) {
    if (!swimming || camera.position.y >= waterLevel) {
      this.surface();
      return;
    }
    if (!this.model) {
      this.model = basin();
      this.scene.add(this.model.root);
    }
    if (!this.original) {
      this.original = this.renderer.clippingPlanes;
      this.renderer.clippingPlanes = this.clip;
      this.model.root.visible = true;
    }
    this.model.time.value = elapsed;
    this.model.light.value = .22 +
      .78 * Math.max(0, Math.sin((hour - 6) * Math.PI / 12));
  }

  private surface() {
    if (!this.original) return;
    this.renderer.clippingPlanes = this.original;
    this.original = undefined;
    this.model!.root.visible = false;
  }

  dispose() {
    this.surface();
    this.model?.dispose();
    this.model = undefined;
  }
}
