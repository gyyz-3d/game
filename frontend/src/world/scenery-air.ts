import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  Mesh,
  type Object3D,
  type PerspectiveCamera,
  Points,
  ShaderMaterial,
} from "three";
import type { Environment } from "./types";
import { moonGateX } from "./scenery-garden";
import { shelter, type WeatherUniforms } from "./scenery-light";

// Points travel in a periodic world-space volume. The origin follows the
// camera, but turning or walking does not drag the precipitation with the player.
function precipitation(s: WeatherUniforms) {
  const count = 3900;
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    seeds[3 * i] = (i * .7548776662) % 1;
    seeds[3 * i + 1] = (i * .569840291) % 1;
    seeds[3 * i + 2] = (i * .438579021) % 1;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(seeds, 3));
  const points = new Points(
    geometry,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uPhase: s.phase,
        uDensity: s.density,
        uDrift: s.drift,
        uWet: s.wet,
      },
      vertexShader: `
      uniform vec4 uPhase;
      uniform float uDensity, uDrift;
      uniform vec2 uWet;
      varying vec3 streak;
      ${shelter}
      varying float opacity;
      void main() {
        float t = uPhase.x;
        float size = fract(position.x*53.3+position.y*122.);
        vec3 box=vec3(16.,10.,16.);
        bool rain=uWet.y>0.;
        vec3 drift=rain?vec3(uDrift*2.7,-t*(7.7+3.2*size),.31*t):
          vec3(uDrift+sin(t+position.z*47.)*.26,-t*(.88+1.1*size),.14*sin(t*.7+position.x*92.));
        vec3 delta=mod((position+.5)*box+drift-cameraPosition,box)-box*.5;
        vec4 mv = vec4(mat3(viewMatrix)*delta,1.);
        float d = length(delta);
        opacity=(1.-smoothstep(5.6,8.,d))*smoothstep(.14,.65,d)*(.61+.38*size);
        opacity*=smoothstep(-.2,.1,cameraPosition.y+delta.y);
        if (sheltered(cameraPosition+delta)) opacity=0.;
        gl_Position=projectionMatrix*mv;
        float scale=uDensity/max(.4,-mv.z);
        streak=vec3(0.);
        if(rain){
          // Project the drop velocity. From above the streaks shorten to dots.
          vec3 velocity=mat3(viewMatrix)*vec3(.32+1.97*uPhase.y,-7.7-3.2*size,.31);
          vec2 motion=velocity.xy+mv.xy*velocity.z/max(.4,-mv.z);
          float speed=length(motion);
          gl_PointSize=clamp(speed*.012*scale,2.2,21.);
          vec2 axis=speed>.01?motion*vec2(1.,-1.)/speed:vec2(0.,1.);
          streak=vec3(axis,gl_PointSize/max(1.75,.005*scale));
          opacity*=.34+.18*size;
        }else{
          gl_PointSize=clamp((.015+.032*size)*scale,1.8,20.);
        }
      }`,
      fragmentShader: `
      varying float opacity;
      varying vec3 streak;
      void main(){
        vec2 p=gl_PointCoord-.5;
        if(streak.z>0.){
          p=vec2(dot(p,vec2(-streak.y,streak.x))*streak.z,dot(p,streak.xy));
        }else p.x = p.x*1.42+p.y*.24;
        gl_FragColor = vec4(.93,.97,1.,(1.-smoothstep(.2,.49,length(p)))*opacity);
        #include <colorspace_fragment>
      }`,
    }),
  );
  points.frustumCulled = false;
  return points;
}

function jets(s: WeatherUniforms) {
  // Match the four dandelion heads in guanshanhu/pool.py, each with 36
  // nozzles on a golden spiral. Droplets fall ballistically to y=.729.
  const rays = [];
  for (const head of [-8, -5.55, 5.55, 8]) {
    for (let i = 0; i < 36; i++) {
      for (let j = 0; j < 7; j++) rays.push(head, i, j);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(rays), 3),
  );
  const drops = new Points(
    geometry,
    new ShaderMaterial({
      uniforms: { uPhase: s.phase, uDensity: s.density, uQuality: s.season },
      transparent: true,
      depthWrite: false,
      vertexShader: `
      uniform vec4 uPhase,uQuality;
      uniform float uDensity;
      varying float opacity;
      void main(){
        vec2 origin=vec2(291.,458.);
        mat2 plaza=mat2(cos(.035),sin(.035),-sin(.035),cos(.035));
        float i=position.y;
        float yaw=i*2.39996;
        float r=1.-(i+.5)/19.;
        float h=1.6+r*.48;
        float speed=.23+.21*fract(cos(i+position.x)*34.77);
        float fall=h+speed*r-.729;
        float t=fract((position.z+.5)/7.+i*.077+uPhase.x*sqrt(4.905/fall));
        vec2 axis=vec2(cos(yaw),sin(yaw));
        vec2 xz = origin+plaza*(vec2(position.x,76.45)+axis*(sqrt(1.-r*r)*.48+speed*t));
        float y=h+speed*r*t-fall*t*t;
        vec4 mv=modelViewMatrix*vec4(xz.x,y,xz.y,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(uDensity*.024/max(-mv.z,.1),.8,6.);
        opacity=step(.5,uQuality.w)*(1.-smoothstep(13.,31.,-mv.z))*(.43+.44*uPhase.z);
      }`,
      fragmentShader: `
      varying float opacity;
      void main(){
        gl_FragColor=vec4(.85,.97,1.,(1.-smoothstep(.28,.5,length(gl_PointCoord-.5)))*opacity);
        #include <colorspace_fragment>
      }`,
    }),
  );
  drops.frustumCulled = false;
  return drops;
}

// A shallow fold catches the light as each petal spins in the air. Its
// clock continues off screen, including the resting and gust phases.
const windfallRange = { "bi-garden": 21, plaza: 44, zhuguang: 30 };
type Grove = keyof typeof windfallRange;
function windfall(s: WeatherUniforms, zone: Grove) {
  const blossom = zone !== "plaza";
  const positions: number[] = [], seeds: number[] = [];
  const count = zone === "bi-garden" ? 140 : 460;
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? 1 : -1;
    const a = i * .75487766 % 1, b = i * .56984029 % 1;
    let x = moonGateX + side * (.6 + 1.84 * a), z = 432.03 + 1.91 * b;
    if (zone === "zhuguang") {
      x = 554.9 + 3.47 * a;
      z = 392 + 20.4 * b;
    } else if (!blossom) {
      const path = 23 + 44 * b;
      x = 291 + side * (20 + 3 * a) - path * Math.sin(.035);
      z = 458 + path + side * .72;
    }
    for (const sign of [-1, 1]) {
      positions.push(-.94, 0, 0, .08, .18, .61 * sign, 1, 0, 0);
      for (let j = 0; j < 3; j++) {
        seeds.push(
          x,
          zone === "bi-garden" ? .608 : blossom ? .207 : .159,
          z,
          i * .438579 % 1,
        );
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(positions), 3),
  );
  const origins = new BufferAttribute(new Float32Array(seeds), 4);
  geometry.setAttribute("seed", origins);
  const leaves = new Mesh(
    geometry,
    new ShaderMaterial({
      side: DoubleSide,
      uniforms: {
        uPhase: s.phase,
        uBloom: { value: +blossom },
        uReach: { value: windfallRange[zone] },
      },
      vertexShader: `
      attribute vec4 seed;
      uniform vec4 uPhase;
      uniform float uBloom,uReach;
      varying vec3 tint;
      void main(){
        float t=fract(seed.w+uPhase.x*(.031+.016*fract(seed.w*71.)));
        float fall=min(1.,t*4.8);
        float gust=smoothstep(.72,.99,t);
        float lift=1.-fall+sin(gust*3.14159)*(.07+.19*uPhase.y);
        vec3 p=seed.xyz;
        p.y+=lift*(2.4+2.*seed.w);
        p.x+=(sin(t*35.+seed.w*45.)*.54-uPhase.y)*lift+gust*uPhase.y*.78;
        p.z+=cos(t*48.+seed.w*90.)*lift*.41;
        float angle=seed.w*54.+t*19.*(1.-fall+gust);
        float size=(.095-.043*uBloom)*(.66+.5*seed.w)*(1.-smoothstep(.94,1.,t))*smoothstep(0.,.03,t);
        // Fade each fold about its own centre. Distance to its resting
        // point is stable even as gusts lift the leaf past the cutoff.
        float reach=uReach*(1.-.14*seed.w);
        float d=distance(cameraPosition,seed.xyz);
        size*=1.-smoothstep(.63*reach,reach,d);
        vec3 q=position*size;
        q.y+=q.z*lift*cos(angle)*1.6;
        q.xz=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*q.xz;
        tint=mix(vec3(.84,.15+.43*seed.w,.028),vec3(1.,.37+.36*seed.w,.56+.24*seed.w),uBloom)*(.12+.87*uPhase.z);
        gl_Position=projectionMatrix*viewMatrix*vec4(p+q,1.);
      }`,
      fragmentShader: `
      varying vec3 tint;
      void main(){
        gl_FragColor=vec4(tint,1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  leaves.frustumCulled = false;
  // Only cull a whole strip once every leaf has collapsed. The plaza
  // has two long rows with resting points far from the zone centre.
  return { leaves, bounds: new Box3().setFromBufferAttribute(origins) };
}

export class Atmosphere {
  readonly root = new Group();
  private readonly drops;
  private readonly litter = new Map<Mesh, { zone: Grove; bounds: Box3 }>();
  private sprays?: ReturnType<typeof jets>;
  constructor(private readonly state: WeatherUniforms) {
    this.drops = precipitation(state);
    this.root.add(this.drops);
  }
  addSprays(root: Object3D) {
    const sprays = jets(this.state);
    this.sprays = sprays;
    root.add(sprays);
    root.addEventListener("removed", () => {
      if (this.sprays === sprays) this.sprays = undefined;
    });
  }
  addLeaves(root: Object3D, zone: Grove) {
    const { leaves, bounds } = windfall(this.state, zone);
    this.litter.set(leaves, { zone, bounds });
    root.add(leaves);
    root.addEventListener("removed", () => this.litter.delete(leaves));
  }
  update(dt: number, env: Environment, camera: PerspectiveCamera) {
    this.state.drift.value += dt * (.12 + .73 * env.wind);
    for (const [leaves, { zone, bounds }] of this.litter) {
      const blossom = zone !== "plaza";
      const visible = blossom
        ? env.season === "spring"
        : env.season === "autumn";
      leaves.visible = visible && !env.indoors && !!env.quality &&
        bounds.distanceToPoint(camera.position) < windfallRange[zone];
    }
    const raining = env.sky === "rain";
    this.drops.visible = !env.indoors &&
      (raining || env.weather === "heavy" || env.weather === "light");
    const density = raining ? .82 : env.weather === "heavy" ? 1 : .32;
    this.drops.geometry.setDrawRange(
      0,
      Math.floor(density * [800, 2000, 3900][env.quality]),
    );
    if (this.sprays) {
      this.sprays.visible = !!env.quality && !env.indoors &&
        Math.hypot(
            camera.position.x - 288.33,
            camera.position.y,
            camera.position.z - 534.4,
          ) < 34;
    }
  }
  dispose() {
    this.litter.clear();
    this.drops.geometry.dispose();
    this.drops.material.dispose();
  }
}
