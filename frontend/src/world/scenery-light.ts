import { leafColor } from "./scenery-leaf-color";
import {
  BackSide,
  BoxGeometry,
  Color,
  DataTexture,
  type DirectionalLight,
  DoubleSide,
  type FogExp2,
  type HemisphereLight,
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  Mesh,
  MeshLambertMaterial,
  RedFormat,
  RepeatWrapping,
  RGFormat,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
} from "three";
import {
  interiorLight,
  interiorShader,
  interiorVarying,
  interiorVertex,
} from "./scenery-interior";
import { masonryFinish, masonryShader } from "./scenery-masonry";
import { courtGrid } from "./reflection-views";
import { WindowRooms } from "./scenery-window-rooms";
import { LampCasters } from "./lamp-casters";
import { campusLights } from "./scenery-night";
import { SurfaceMaps } from "./surface-maps";
import { dormWalks, teaching } from "./collision-footprints";
import type { Environment } from "./types";
import {
  bark,
  crownGrowth,
  leafWind,
  paintSpray,
  trim,
  twigs,
} from "./scenery-twigs";
import { academyX } from "./scenery-garden";
import { PlazaPuddles, puddleShader } from "./scenery-puddles";

// A seeded tile supplies fine stone grain, cloud banks and uneven snow lines.
// Mips keep the detail from sparkling when the player turns or rides away.
function noiseTile() {
  // R holds neutral grain. G is a radial spray of tapered, alternating
  // leaves. They share filtering, mips and the same texture allocation.
  const data = new Uint8Array(128 * 128 * 2);
  let seed = 719;
  for (let i = 0; i < data.length; i += 2) {
    seed = Math.imul(seed, 1664525) + 1013904223;
    data[i] = seed >>> 24;
  }
  paintSpray(data);
  const texture = new DataTexture(data, 128, 128, RGFormat);
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

export class WeatherUniforms {
  readonly windowRooms = new WindowRooms();
  readonly lampCasters = new LampCasters();
  readonly surfaces = new SurfaceMaps();
  readonly puddles = new PlazaPuddles();
  readonly sun = { value: new Vector3() };
  readonly horizon = { value: new Color() };
  readonly top = { value: new Color() };
  readonly grain = { value: noiseTile() };
  readonly sprigs: { value: DataTexture | null } = { value: null };
  readonly contact: { value: DataTexture | null } = { value: null };
  groundShade(data: Uint8Array) {
    const texture = new DataTexture(data, 2048, 2048, RedFormat);
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.needsUpdate = true;
    this.contact.value = texture;
  }
  readonly drift = { value: 0 };
  readonly density = { value: 0 };
  // Street lighting, occupied rooms and visibility of the solar/lunar disc.
  readonly lighting = { value: new Vector3() };
  readonly phase = { value: new Vector4() };
  readonly season = { value: new Vector4() };
  readonly snow = { value: 0 };
  readonly wet = { value: new Vector2() }; // wetness, rainfall
  models: Environment["models"] = 0;
  day = 0;
  cloud = 0;
  hasWeather = false;
  changingWeather = false;
  dusk = 0;
}

const daySky = new Color(0x5ba6e5);
const twilightSky = new Color(0x677bb1);
const nightSky = new Color(0x111d3c);
const dayHaze = new Color(0xd9e7eb);
const nightHaze = new Color(0x475675);
const sunrise = new Color(0xffc6a2);
const sunset = new Color(0xffae80);
const winterSky = new Color(0xb5c6d2);
const winterHaze = new Color(0xf3f3eb);
const overcast = new Color(0x8097b0);
const greyHaze = new Color(0xbecbd7);
const stormHaze = new Color(0x9eadbb);
const cover = { clear: 0, light: .49, heavy: .87, settled: .21 };
const clouds = { clear: 0, after: .27, cloudy: .68, rain: .93 };
const wet = { clear: 0, after: .72, cloudy: 0, rain: 1 };
const snow = { clear: 0, light: .5, heavy: .97, settled: .88 };

export function daylight(s: WeatherUniforms, e: Environment, dt = 0) {
  const angle = Math.PI * (e.hour - 6.5) / 12;
  const above = Math.sin(angle);
  s.day = MathUtils.smoothstep(above, -.24, .37);
  s.dusk = 1 - MathUtils.smoothstep(Math.abs(above), 0, .53);
  // A gradual lights-out after evening study, with a shorter dawn ramp.
  // Unlike elapsed time, the local clock is stable across reloads and seeks.
  const active = MathUtils.smoothstep(e.hour, 5.2, 6.6) *
    (1 - MathUtils.smoothstep(e.hour, 21.5, 23.9));
  s.lighting.value.set(
    1 - MathUtils.smoothstep(s.day, .04, .86),
    active,
    MathUtils.smoothstep(Math.abs(above), 0, .18),
  );
  const snowy = e.weather !== "clear";
  // Settings previews (zero step) and the first frame are exact snapshots.
  // While running, ease changes in cloud cover and surface accumulation.
  const step = dt > 0 && s.hasWeather ? Math.min(1, dt * 1.5) : 1;
  s.hasWeather = true;
  s.changingWeather = false;
  function approach(current: number, target: number) {
    if (Math.abs(target - current) <= step) return target;
    s.changingWeather = true;
    return current + Math.sign(target - current) * step;
  }
  s.cloud = approach(s.cloud, snowy ? cover[e.weather] : clouds[e.sky]);
  s.snow.value = approach(s.snow.value, snow[e.weather]);
  s.wet.value.set(approach(s.wet.value.x, wet[e.sky]), +(e.sky === "rain"));
  s.models = e.models;
  const sunSide = above > 0 ? 1 : -1;
  s.sun.value.set(
    Math.cos(angle) * sunSide,
    Math.abs(above) * .96 + .16,
    .46 + Math.abs(above) * .12,
  ).normalize();
  const storm = MathUtils.smoothstep(s.cloud, .68, .93) * s.wet.value.x;
  const frost = s.cloud * s.snow.value;
  s.horizon.value.copy(dayHaze).lerp(e.hour < 12 ? sunrise : sunset, s.dusk)
    .lerp(greyHaze, s.cloud).lerp(stormHaze, storm).lerp(winterHaze, frost)
    .lerp(nightHaze, 1 - s.day);
  s.top.value.copy(daySky).lerp(twilightSky, s.dusk)
    .lerp(overcast, s.cloud).lerp(winterSky, frost).lerp(nightSky, 1 - s.day);
  s.phase.value.set(e.elapsed, e.wind, s.day, s.cloud);
  s.season.value.set(
    +(e.season === "spring"),
    +(e.season === "autumn"),
    +(e.season === "winter"),
    e.quality,
  );
}

const windowFill = new Color(0xd1e3ff);
const indoorBounce = new Color(0xffce94);

export function indoorFill(
  fill: HemisphereLight,
  sun: DirectionalLight,
  state: WeatherUniforms,
) {
  // The local room already has warm fixtures. Preserve the window-side
  // blue fill and warm the lower hemisphere as daylight retreats.
  const lamps = state.lighting.value.x;
  fill.intensity = 1.16 + .23 * state.day + .16 * lamps;
  fill.color.lerp(windowFill, .48 - .15 * lamps);
  fill.groundColor.lerp(windowFill, .43).lerp(indoorBounce, .47 * lamps);
  sun.intensity *= .08;
}

// Sky irradiance covers the whole hemisphere. Sampling the warm horizon
// alone would dye unlit walls orange at sunset and crush them after dark.
const skylight = new Color(0xd3e5ff);
const evening = new Color(0xbcc7e6);
const diffuseSky = new Color(0xe0e7ef);
const nightFill = new Color(0x7486a1);
const pavement = new Color(0xd8c7b7);
const shadedGround = new Color(0xc4c4c5);
const nightGround = new Color(0x706f7b);
const midday = new Color(0xfff0d8);
const lowSun = new Color(0xffae72);
const moon = new Color(0xbcd6ff);

export function illuminate(
  state: WeatherUniforms,
  fill: HemisphereLight,
  sun: DirectionalLight,
  fog: FogExp2,
  height: number,
  indoors = false,
) {
  const { day, cloud, dusk } = state;
  const snow = state.snow.value;
  fill.color.copy(skylight).lerp(evening, dusk).lerp(diffuseSky, cloud)
    .lerp(nightFill, 1 - day);
  fill.groundColor.copy(pavement).lerp(shadedGround, cloud)
    .lerp(diffuseSky, .65 * snow).lerp(nightGround, 1 - day);
  fill.intensity = 1.36 + .58 * day + .39 * cloud;
  // Cloud banks scatter the key into diffuse light. Keep the moon faint,
  // and extinguish the key when the solar and lunar directions exchange.
  const solar = MathUtils.smoothstep(day, .11, .63);
  sun.color.copy(midday).lerp(lowSun, dusk).lerp(diffuseSky, cloud)
    .lerp(moon, 1 - solar);
  sun.intensity = (.39 + 2.33 * solar * day) * (1 - .85 * cloud) *
    state.lighting.value.z;
  sun.shadow.intensity = (.51 + .31 * day) * (1 - .68 * cloud);
  if (indoors) indoorFill(fill, sun, state);
  fog.color.copy(state.horizon.value);
  fog.density = (.0033 + .0054 * cloud + .0008 * dusk) /
    (1 + Math.max(0, height - 40) * .009);
}

export function makeSky(s: WeatherUniforms) {
  const sky = new Mesh(
    new BoxGeometry(2, 2, 2),
    new ShaderMaterial({
      uniforms: {
        uSun: s.sun,
        uZenith: s.top,
        uHorizon: s.horizon,
        uPhase: s.phase,
        uLighting: s.lighting,
        uHD: {
          get value() {
            return s.models === 2 && s.season.value.w === 2;
          },
        },
        uNoise: s.grain,
        uWet: s.wet,
        uSnow: s.snow,
      },
      side: BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 ray;
        void main() {
          ray = position;
          gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * ray, 1.)).xyww;
        }`,
      fragmentShader: `
        varying vec3 ray;
        uniform vec3 uSun, uZenith, uHorizon, uLighting;
        uniform vec4 uPhase;
        uniform bool uHD;
        uniform vec2 uWet;
        uniform float uSnow;
        uniform sampler2D uNoise;
        float cloud(vec2 p) {
          return texture2D(uNoise,p).r * .52 + texture2D(uNoise,p*2.2).r*.28
             + texture2D(uNoise,p*5.1).r*.14 + texture2D(uNoise,p*11.).r*.06;
        }
        void main(){
          vec3 d = normalize(ray);
          float y = max(0.,d.y);
          float sun = max(0.,dot(d,uSun));
          float day = uPhase.z;
          vec3 rgb = mix(uHorizon,uZenith,smoothstep(0.,.73,pow(y,.79)));
          vec3 light = mix(vec3(.68,.8,1.),vec3(1.,.81,.58),smoothstep(.11,.63,day));
          rgb += light * (.21*pow(sun,14.) + .41*pow(sun,90.) + smoothstep(.99965,.99989,sun)) * (1.-uPhase.w) * uLighting.z;
          vec2 p=d.xz/(y+.12)*vec2(.021,.029)+vec2(uPhase.x*.00034,0.);
          float grey=(1.-smoothstep(0.,.5,uSnow))*smoothstep(.31,.82,uPhase.w);
          float mist=smoothstep(.47-uPhase.w*.13,.74,cloud(p)+.066*grey);
          vec3 bank=mix(vec3(1.,.995,.97),vec3(.47,.54,.62),grey);
          bank=mix(bank,vec3(.19,.244,.309),uWet.x*smoothstep(.68,.93,uPhase.w));
          // A sun-facing rim picks up the same low, warm light as the
          // buildings. Held below the cloud core to keep its silhouette.
          float rim=mist*(1.-mist)*sun*sun*(1.-uPhase.w)*uLighting.z;
          bank+=vec3(.83,.51,.28)*rim*(1.-smoothstep(.18,.65,uSun.y));
          vec3 cover=mix(uHorizon,uZenith,y*.62);
          rgb=mix(rgb,mix(cover,bank,day*.79),mist*smoothstep(.02,.17,y)*.93);
          if(day < .98){
            // Stereographic projection keeps star discs round near the
            // horizon. Sample cell centres, independent of screen motion.
            vec2 grid=151.*d.xz/(1.+y);
            vec2 id=(floor(grid)+.5)/128.;
            float star=textureLod(uNoise,id,0.).r;
            if(uHD) {
              float clear=(1.-uPhase.w)*(1.-mist);
              vec2 offset=vec2(textureLod(uNoise,id+.23,0.).r,
                               textureLod(uNoise,id+.54,0.).r)-.5;
              float radius=length(fract(grid)-.5-.58*offset)*(1.+y);
              float power=1.-smoothstep(.025,.21,radius);
              float veil=smoothstep(.072,.45,y)*clear*(1.-day);
              rgb+=vec3(.79,.91,1.)*power*veil*smoothstep(.953,1.,star)*.68;
              rgb+=vec3(.096,.058,.029)*(1.-day)*(1.-smoothstep(.0,.32,y))*smoothstep(.0,.08,y)*.39;
            }else{
              star=texture2D(uNoise,d.xz*2.2).r;
              rgb += (1.-day)*(1.-uPhase.w)*smoothstep(.90,1.,star)*smoothstep(.19,.6,y)*.58;
            }
          }
          gl_FragColor=vec4(rgb,1.);
          #include <colorspace_fragment>
        }`,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = 10;
  return sky;
}

// The campus meshes have quantised local positions, linear vertex colours and
// no normals. Preserve the node transforms and derive normals per visible face.
export const shelter = `
  // Lighting and precipitation share the three teaching yards’ local frames.
  vec2 teachingFrame(vec3 p) {
    vec2 origin = p.x < 290. ? vec2(${teaching[0].join(",")}) :
      p.x < 403. ? vec2(${teaching[1].join(",")}) : vec2(${
  teaching[2].join(",")
});
    return mat2(cos(.075),-sin(.075),sin(.075),cos(.075))*(p.xz-origin);
  }
  bool galleryRoof(vec3 p) {
    if (p.y >= 18. || p.z < 440. || p.z > 525.) return false;
    vec2 q=teachingFrame(p);
    return (abs(q.x)<22.3 && (abs(q.y+34.4)<7.7 || abs(q.y+.6)<7.35))
      || (abs(abs(q.x)-26.)<2.85 && abs(q.y+17.5)<11.);
  }
  bool dormRoof(vec3 p) {
    ${
  dormWalks.map(({ x, z, angle, length, halfWidth, roof }) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    return `if (p.y < ${roof}) {
        vec2 q = mat2(${c}, ${-s}, ${s}, ${c}) * (p.xz - vec2(${x}, ${z}));
        if (abs(q.x)<${halfWidth} && abs(q.y)<${length / 2 + .085}) return true;
      }`;
  }).join("\n")
}
    return false;
  }
  bool sheltered(vec3 p) {
    vec2 yiqun=mat2(cos(.035),-sin(.035),sin(.035),cos(.035))*(p.xz-vec2(291.,458.));
    vec2 span=abs(p.xz-vec2(${academyX - 7.62},414.94));
    float eave=max(span.x,span.y)/3.56;
    return galleryRoof(p) || dormRoof(p) || (p.y<7.4 && abs(yiqun.x)<6.03 && abs(yiqun.y)<9.62)
      || (eave<1. && p.y<mix(7.83,5.78,eave));
  }
`;

export function paintCampus(s: WeatherUniforms, crown = false) {
  const mat = new MeshLambertMaterial({
    vertexColors: true,
    flatShading: !crown,
    alphaTest: crown ? .44 : 0,
    side: DoubleSide,
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uPhase: s.phase,
      uSeason: s.season,
      uLighting: s.lighting,
      uSnow: s.snow,
      uWet: s.wet,
      uModels: {
        get value() {
          return s.models;
        },
      },
      uContact: s.contact,
      uSprigs: s.sprigs,
      uBrick: s.surfaces.maps.brick,
      uRelief: s.surfaces.maps.relief,
      uRoomView: s.windowRooms.map,
      uRoomScreen: s.windowRooms.screen,
      uLamps: s.surfaces.maps.lamps,
      ...s.lampCasters.uniforms,
      uCourt: s.surfaces.court,
      uStone: s.surfaces.maps.stone,
      uGround: s.surfaces.maps.ground,
      uWood: s.surfaces.maps.wood,
      uReady: s.surfaces.ready,
      uProbe: s.surfaces.probe,
      uOrigin: s.surfaces.origin,
      uMirror: s.puddles.map,
      uPoolDepth: s.puddles.depth,
      uMirrorProjection: s.puddles.projection,
      uMirrorStrength: s.puddles.strength,
      uSun: s.sun,
      uZenith: s.top,
      uHorizon: s.horizon,
      uNoise: s.grain,
    });
    const common = `
      uniform vec4 uPhase, uSeason;
      varying vec3 vCampus;
      varying float vLeaf;
      ${
      crown
        ? "#define CROWN\nvarying float vCoverage; varying vec2 vLobeUV;"
        // Material identifiers are categorical. An interpolated transition
        // from brick (7) to plain paint (0) must never cross glass (6).
        : interiorVarying
    }
    `;
    shader.vertexShader = common +
      (crown
        ? "attribute float coverage; attribute vec2 trait; uniform float uModels;\n"
        : "attribute vec4 leaf; uniform float uModels;\n") +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      mat4 place = modelMatrix;
      #ifdef USE_INSTANCING
        float kind=trait.x;
        place = modelMatrix*instanceMatrix;
        ${crownGrowth}
      #else
        float kind=leaf.x;
        ${trim}
        ${interiorVertex}
        // The offset in a packed crown was removed by trim above.
        vRoom=kind==16. ? -2. : (kind>=12. ? (kind-12.)/3. : -1.);
        vFinish=kind==16. ? 0. : (kind>=12. ? 6. : (kind>5.5?kind:0.));
      #endif
      vCampus = (place*vec4(transformed,1.)).xyz;
      vec3 c = vColor.rgb;
      vLeaf=0.;
      if (kind>.5&&kind<5.5) {
        ${leafColor}
        #ifdef USE_INSTANCING
          if (coverage<0.) {
            vColor.rgb=vec3(.105,.062,.039);
            transformed*=float(shape==1.);
            vLeaf=0.;
          }
        #endif
        ${leafWind}
      }`,
      );
    shader.fragmentShader = common + `
      uniform float uSnow;
      uniform vec3 uSun,uZenith,uHorizon;
      ${shelter}
      uniform sampler2D uNoise,uContact,uSprigs;
      uniform vec2 uWet;
      float impact(vec2 q) {
        // One short-lived ring per offset cell. Fade below pixel scale.
        q=mat2(.8,.6,-.6,.8)*q*1.6;
        float seed=texture2D(uNoise,(floor(q)+.5)/128.,-8.).r;
        float mass=fract(23.153*seed);
        float age=fract((1.24+.83*mass)*uPhase.x+10.37*seed);
        vec2 center=.5+.23*vec2(cos(seed*43.),sin(seed*29.));
        float d=abs(length(fract(q)-center)-age*(.104+.154*mass));
        float pixel=length(fwidth(q));
        float ring=1.-smoothstep(.004,.015+pixel*.47,d);
        return ring*(.45+.55*mass)*(1.-age)*(1.-smoothstep(.02,.14,pixel));
      }
      #ifdef CROWN
        uniform vec3 uLighting;
      #else
        uniform sampler2D uBrick,uStone,uWood,uGround,uProbe;
        uniform float uReady;
        uniform vec4 uOrigin;
        uniform highp sampler3D uCourt;
        ${campusLights}
        ${masonryShader}
        // Occupancy is in X,Z,Y order. Start outside the current face and
        // fade before the volume edge so swapping probes never clips a wall.
        float courtContact(vec3 p,vec3 n) {
          const vec3 cells=vec3(${courtGrid.side}.,${courtGrid.side}.,${courtGrid.height}.);
          vec3 q=vec3(p.xz,p.y-(${courtGrid.bottom}))/${courtGrid.step};
          q.xy+=cells.xy*.5-floor(uOrigin.xz/${courtGrid.step}+.5);
          vec3 edge=min(q,cells-q);
          float weight=smoothstep(6.,26.,min(edge.x,edge.y))*smoothstep(3.,8.,edge.z);
          if(weight<=0.) return 0.;
          float tight=texture(uCourt,(q+n.xzy*2.2)/cells).r;
          float broad=texture(uCourt,(q+n.xzy*4.1+vec3(0.,0.,.42))/cells).r;
          return weight*min(.52,1.04*max(0.,tight-.049)+.63*broad);
        }
        // Intersect the sight line behind the glass with a shallow room.
        // Window edges and curtain folds stay anchored to the opening.
        float windowDepth(vec3 eye,vec3 face) {
          vec2 slope=-vec2(vPaneAxis>1.5?eye.z:eye.x,eye.y)/max(.16,dot(face,eye));
          vec2 origin=(vPane-.5)*vec2(.82,.69);
          vec2 reach=(.5-sign(slope)*origin)/max(abs(slope),vec2(.001));
          float t=min(.82,min(reach.x,reach.y));
          vec2 hit=origin+slope*t;
          float ceiling=smoothstep(.486,.5,hit.y);
          float floorShade=smoothstep(-.5,-.27,hit.y);
          float edge=smoothstep(.38,.5,abs(hit.x));
          vec2 strip=abs(vec2(hit.x,abs(t-.43)-.17));
          float lamp=ceiling*(1.-smoothstep(.145,.18,strip.x))*(1.-smoothstep(.021,.045,strip.y));
          float pool=1.-smoothstep(.05,.54,length(vec2(hit.x,.5-hit.y)));
          float cloth=smoothstep(.34,.41,abs(vPane.x-.5+slope.x*.037));
          float curtain=.68+.13*cos(vPane.x*118.);
          float inside=.48+.3*floorShade+.46*pool+.23*ceiling+1.62*lamp-.21*edge;
          // At night the ceiling washes the wall behind the glass. A
          // receding sill, blind and shadow line stay fixed to the room.
          if(uLighting.x>0. && vRoom>0.) {
            float lower=1.-smoothstep(-.31,-.22,hit.y);
            float sill=1.-smoothstep(.006,.026,abs(hit.y+.23));
            float blind=1.-smoothstep(.01,.055,.5-vPane.y-.13*vRoom);
            float wallWash=.35*pool+.15*ceiling-.32*lower+.18*sill;
            inside+=uLighting.x*(wallWash-.29*blind);
            cloth=mix(cloth,smoothstep(.28,.37,abs(vPane.x-.5+slope.x*.037+.075*(vRoom-.5))),uLighting.x);
            curtain*=1.-.23*uLighting.x;
          }
          return mix(max(.08,inside),curtain,cloth);
        }
        ${interiorShader}
        // The four horizontal views share one strip. Clamp inside each
        // face including the footprint of the prefiltered lookup.
        vec4 campusReflection(vec3 p,vec3 ray) {
          vec3 d=ray+(p-uOrigin.xyz)/44.;
          bool lateral=abs(d.x)>abs(d.z);
          float depth=lateral?d.x:d.z;
          float side=(lateral?1.:0.)+(depth<0.?2.:0.);
          vec2 q=vec2((lateral?-d.z:d.x)*sign(depth),d.y)/max(.001,abs(depth));
          vec2 uv=clamp(q*.5+.5,.006,.994);
          vec4 sampleColor=textureLod(uProbe,vec2((side+uv.x)*.25,uv.y),.25+smoothstep(5.,36.,distance(cameraPosition,p)));
          float fade=(1.-smoothstep(.78,.97,abs(q.y)))*
            (1.-smoothstep(25.,64.,distance(p,uOrigin.xyz)));
          return sampleColor*(uOrigin.w*fade);
        }
      #endif
      ${crown ? "" : puddleShader}
    ` + shader.fragmentShader.replace(
      "#include <normal_fragment_maps>",
      `
      #include <normal_fragment_maps>
      vec3 p = vCampus;
      vec3 sunHighlight = vec3(0.);
      float masonrySun=1.;
      vec3 face = normal * mat3(viewMatrix);
      vec2 uvGrain = p.xz+p.y*(abs(face.y)>.41?vec2(.16,-.21):vec2(.4,.9));
      float grain = texture2D(uNoise, uvGrain*.18).r;
      float nearField = (1.-smoothstep(20.,62.,length(vViewPosition)))*step(.5,uSeason.w);
      vec3 c = diffuseColor.rgb;
      if(p.y>.126&&p.y<.15&&abs(p.x-291.)<28.&&p.z>467.&&p.z<560.&&face.y>.82) {
        c=mix(c,vec3(.73,.69,.62),smoothstep(8.,24.,length(vViewPosition)));
        diffuseColor.rgb=c;
      }
      bool pool = p.x>275. && p.x<302. && p.z>530.6 && p.z<538. && abs(p.y-.729)<.022;
      bool lake = p.x>300. && p.x<351. && p.z>21. && p.z<110. && abs(p.y-.23)<.043 && c.g>c.r*1.5;
      vec2 bankXZ = p.xz-vec2(${academyX}.,416.);
      bool pond = bankXZ.x>-13.2 && bankXZ.x<9. && bankXZ.y>2.8 && bankXZ.y<9.
        && abs(p.y-.32)<.009 && c.g>c.r*1.15;
      if ((lake || pool || pond) && face.y>.72) {
        if (pond) {
          // Keep the koi, lily pads and glints above the water in their own colours.
          c=mix(c,vec3(.052,.213,.175),.28);
          diffuseColor.rgb=mix(c,vec3(.037,.083,.066),uSnow*.8);
        }
        // Two crossing wave trains perturb the reflection; the underlying
        // water strip provides the shore gradient without a second camera.
        totalEmissiveRadiance += c*.28*(.22+.78*uPhase.z);
        if (nearField>0.) {
          float t = uPhase.x;
          float bank = texture2D(uNoise,p.xz*.009+vec2(t*.0008,t*.0004)).r;
          vec2 gust = vec2(texture2D(uNoise,p.xz*vec2(.011,.051)+t*.009).r,
                           texture2D(uNoise,p.zx*vec2(.018,.064)-t*.006).r)-.5;
          vec2 slope=sin(vec2(dot(p.xz,vec2(2.9,9.1)),dot(p.xz,vec2(-4.7,7.1)))
                + vec2(2.7,1.8)*t + 4.*bank + gust*4.1);
          if(pond){
            // The lower lips of the two modelled cascades set the wave centres.
            vec2 drop=bankXZ.x< -2.95 ? vec2(-8.38,5.19) : vec2(2.48,4.48);
            vec2 r=(bankXZ-drop)*vec2(.78,1.);
            float d=length(r);
            float ripple=sin(21.*d-7.1*t+1.6*bank);
            float zone=(1.-smoothstep(.32,2.4,d))*smoothstep(-.21,.01,r.y);
            slope+=r/max(d,.12)*ripple*zone*1.7;
            float crest=smoothstep(.75,1.,ripple)*zone;
            totalEmissiveRadiance+=vec3(.13,.21,.2)*crest*uPhase.z*nearField;
          }
          vec3 ripple=normalize(face+vec3(slope.x,0.,slope.y)*(.013+.035*uPhase.y)*nearField);
          vec3 eye=normalize(cameraPosition-p);
          vec3 ray=reflect(-eye,ripple);
          float sheen=pow(1.-clamp(dot(eye,ripple),0.,1.),4.);
          float sun=smoothstep(.974,.999,dot(ray,uSun))*(1.-uPhase.w);
          float flash=smoothstep(1.64,2.,slope.x+slope.y)*grain*smoothstep(-.1,.36,gust.y);
          vec3 sky=mix(uHorizon,uZenith,smoothstep(.07,.87,ray.y));
          vec3 reflected=sky*sheen*(.06+.21*bank);
          sunHighlight=vec3(1.,.87,.7)*sun*.69*uPhase.z*nearField;
          if (uWet.y>0.) flash+=impact(p.xz)*.84;
          totalEmissiveRadiance+=nearField*(reflected+vec3(.19,.35,.38)*flash*uPhase.z);
        }
      } else {
        diffuseColor.rgb *= 1.+ (grain-.5)*nearField*mix(.049,.095,vLeaf);
        if(vLeaf>.25) {
          float clumps=texture2D(uNoise,uvGrain*.012).r;
          diffuseColor.rgb *= .92+.15*smoothstep(.21,.77,clumps);
        }
      #ifndef CROWN
        vec2 wall=vec2(abs(face.x)>abs(face.z)?p.z:p.x,p.y);
        if(vFinish>5.5 && vFinish<6.5 && abs(face.y)<.71) {
          // Live sky and a local, offline view of neighbouring buildings.
          vec3 toEye=normalize(cameraPosition-p);
          vec3 ray=reflect(-toEye,face);
          float fresnel=pow(1.-clamp(dot(face,toEye),0.,1.),3.);
          vec3 radiance=mix(uHorizon,uZenith,smoothstep(.04,.85,ray.y));
          vec2 projected=p.xz*.002+vec2(ray.x+ray.z*.42,ray.y)*.22;
          float bank=texture2D(uNoise,projected+vec2(uPhase.x*.0007,0.)).r;
          float light=smoothstep(-.13,.31,ray.y+(bank-.5)*.18);
          radiance=mix(vec3(.078,.133,.11)*uPhase.z,radiance,light);
          if(uOrigin.w>0. && nearField>0.){
            vec4 local=campusReflection(p,ray)*nearField;
            vec3 reflected=local.rgb*(.08+uPhase.z*(.89-.28*uPhase.w));
            radiance=radiance*(1.-.85*local.a)+reflected*.85;
          }
          float reflectance=.065+.13*light+.24*fresnel;
          float glimmer=smoothstep(.983,.999,dot(ray,uSun))*(1.-uPhase.w)*uPhase.z;
          diffuseColor.rgb=c*(.6-.19*fresnel);
          totalEmissiveRadiance+=radiance*reflectance*(.83+.27*bank);
          sunHighlight=vec3(.75,.55,.32)*glimmer*smoothstep(0.,.1,dot(face,uSun));
          ${interiorLight}
        } else if(uReady>.5 && nearField>0. && vLeaf<.05 &&
                  ((vFinish>6.5&&vFinish<7.5&&abs(face.y)<.19) ||
                  (vFinish>7.5&&vFinish<8.5&&uReady>2.5) ||
                  (vFinish<.5&&uReady>1.5&&c.r>.19&&abs(c.r-c.g)<.26&&abs(c.g-c.b)<.21))) {
          ${masonryFinish}
        } else if(vFinish>6.5&&vFinish<7.5&&nearField>0.&&abs(face.y)<.19) {
          // Stagger courses. Their joints fade before they become subpixel.
          vec2 cell=wall*vec2(3.86,10.15);
          vec2 fringe=fwidth(cell);
          cell.x+=mod(floor(cell.y),2.)*.5;
          vec2 edge=.5-abs(fract(cell)-.5);
          vec2 joint=vec2(.031,.058);
          // Integrate the thin mortar strip over the pixel footprint, including
          // end joints on walls seen nearly edge-on.
          vec2 width=max(fringe,vec2(.022,.032));
          vec2 mortar=1.-clamp((joint+.5*width-edge)/width,vec2(0.),min(vec2(1.),2.*joint/width));
          float footprint=max(fringe.x,fringe.y);
          float relief=nearField*(1.-smoothstep(.23,.66,footprint));
          float clay=textureLod(uNoise,(floor(cell)+.5)/128.,0.).r;
          vec3 fired=c*vec3(.91+.17*clay,.89+.2*clay,.91+.14*clay);
          vec3 joints=mix(fired,vec3(.47,.28,.2),.52*(1.-mortar.x*mortar.y));
          diffuseColor.rgb=mix(diffuseColor.rgb,joints,relief)*(1.-.24*nearField*(1.-smoothstep(.06,1.31,p.y)));
          if(uSeason.w>1.5 && footprint<.18) {
            // A narrow bevel on the brick side of each joint. Perturb only
            // Lambert lighting, keeping the geometric face for rain and snow.
            vec2 bevel=1.-smoothstep(vec2(0.),vec2(.026,.066),abs(edge-joint));
            bevel*=sign(fract(cell)-.5)*(.16*nearField*(1.-smoothstep(.04,.18,footprint)));
            vec3 axis=abs(face.x)>abs(face.z)?vec3(0.,0.,1.):vec3(1.,0.,0.);
            vec3 tilt=axis*bevel.x+vec3(0.,bevel.y,0.);
            normal=normalize(mat3(viewMatrix)*(face+tilt-face*dot(face,tilt)));
          }
        } else if(vFinish>7.5&&vFinish<8.5&&nearField>0.) {
          vec2 timber=wall*vec2(.014,.32);
          float knot=texture2D(uNoise,timber*vec2(.21,.11)).r;
          float fibre=texture2D(uNoise,timber+vec2(0.,knot*.032)).r;
          diffuseColor.rgb*=1.+nearField*(.20*fibre+.16*knot-.18);
        } else if(vFinish>8.5&&vFinish<9.5&&nearField>0.) {
          float macadam=texture2D(uNoise,p.xz*.56).r-.5;
          if(uReady>3.5 && face.y>.8) {
            float grit=texture2D(uGround,p.xz/4.).a;
            float aggregate=texture2D(uGround,p.zx/11.).a;
            diffuseColor.rgb*=1.+nearField*(1.04*(grit-.50)+.4*(aggregate-.50)+.11*macadam);
          } else diffuseColor.rgb*=1.+nearField*.38*macadam;
        } else if (vFinish>10.5) {
          ${bark}
        } else if(vFinish>9.5) {
          float lawn=texture2D(uNoise,uvGrain*.011).r;
          diffuseColor.rgb*=mix(vec3(.69,.82,.61),vec3(1.13,1.03,.8),lawn);
          diffuseColor.rgb*=vec3(1.)+uSeason.x*vec3(.09,.08,.03)
            +uSeason.y*vec3(.19,-.12,-.24)+uSeason.z*vec3(.03,-.21,-.11);
          if(uReady>3.5 && nearField>0. && face.y>.55) {
            vec3 grass=texture2D(uGround,p.xz/4.).rgb;
            float growth=texture2D(uNoise,p.xz*.029).r;
            float blades=grass.b*2.08-1.;
            vec3 tint=mix(vec3(.69,.84,.78),vec3(1.12,1.07,.89),growth);
            diffuseColor.rgb*=mix(vec3(1.),tint*(1.+blades*.96),nearField);
            vec2 tilt=(grass.rg*2.-1.)*nearField*.54;
            normal=normalize(mat3(viewMatrix)*(face+vec3(tilt.x,0.,tilt.y)));
          }
        }
      #endif
        if(uWet.x>0. && !sheltered(p)) {
          float up=smoothstep(.26,.92,face.y);
          diffuseColor.rgb*=1.-uWet.x*(.08+.28*up);
          #ifndef CROWN
          // Broad wet sheen remains in low effects. Puddles and drops use
          // the existing sky and grain only on near, level hard surfaces.
          if (up>.9 && vLeaf<.05 && vFinish<9.5 && p.y<4.) {
            vec3 eye=normalize(cameraPosition-p);
            vec3 ray=reflect(-eye,face);
            float edge=pow(1.-clamp(dot(face,eye),0.,1.),3.);
            vec3 sky=mix(uHorizon,uZenith,smoothstep(.06,.75,ray.y));
            float gloss=.049*edge;
            if(nearField>0.) {
              float wetGrain=texture2D(uNoise,p.xz*.006).r*.81+grain*.19;
              float puddle=smoothstep(.5,.74,wetGrain)*nearField;
              float flare=smoothstep(.989,1.,dot(ray,uSun))*(1.-uPhase.w);
              gloss+=puddle*(.058+.18*edge);
              sunHighlight=sky*flare*(.12+.45*puddle)*uWet.x*nearField;
              if(uWet.y>0.) gloss+=impact(p.xz)*puddle*.135;
            }
            totalEmissiveRadiance+=sky*gloss*uWet.x;
          }
          #endif
        }
        if (uSnow > .0 && !sheltered(p)) {
          float edge = texture2D(uNoise,p.xz*.022+p.yy*.008).r;
          float snowLine = 1.07-.95*uSnow+(edge-.5)*.63+(grain-.5)*.28;
          float accumulation = smoothstep(snowLine,snowLine+.2,face.y+.2*vLeaf)*smoothstep(.1,.33,face.y+.12*vLeaf);
          // Even low-noise patches start bare as snowfall begins.
          accumulation *= smoothstep(0.,.22,uSnow);
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.85,.91,.99)*(.93+.1*grain),accumulation*.95);
        }
        #ifndef CROWN
        // Contact under eaves and foliage persists as detail zones stream out.
        // Fade up the wall, leaving glass, water, sun shadows and lamps alone.
        if(p.y<2.5 && vLeaf<.05 && abs(vFinish-6.)>.5 && p.x>0. && p.x<704. && p.z>-48. && p.z<656.){
          float ambient=texture2D(uContact,(p.xz+vec2(0.,48.))/704.).r;
          float low=1.-smoothstep(.18,2.5,p.y);
          float shade=ambient*low*(.46+.54*max(0.,face.y));
          diffuseColor.rgb*=1.-vec3(.44,.39,.32)*shade;
        }
        if(uLighting.x>0.) {
          if(vRoom< -1.5) {
            // All faces of the modelled shades are luminous, including
            // the undersides visible when walking beneath a fixture.
            totalEmissiveRadiance+=vec3(1.55,1.16,.65)*uLighting.x;
          } else if(uSeason.w>1.5 && vLeaf<.05 && p.y<18.1) {
            float fade=1.-smoothstep(78.,128.,length(vViewPosition));
            if(fade>0.) totalEmissiveRadiance+=campusSpill(p,normal * mat3(viewMatrix),diffuseColor.rgb)*uLighting.x*fade;
          } else if(uSeason.w<1.5 && p.y<1.4 && p.z>465. && p.z<595. && abs(p.x-291.)<34.) {
            // Retain the inexpensive plaza pool on low and medium.
            vec2 road=mat2(cos(.035),-sin(.035),sin(.035),cos(.035))*(p.xz-vec2(291.,458.));
            vec2 delta=plazaLamp(road);
            float light=max(0.,1.-dot(delta,delta)/51.);
            totalEmissiveRadiance+=c*vec3(.71,.44,.19)*light*light*uLighting.x;
          }
        }
        #endif
      }
    `,
    );
    if (!crown) {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <aomap_fragment>",
        `
        #include <aomap_fragment>
        reflectedLight.directDiffuse*=masonrySun;
        if (uOrigin.w>0. && nearField>0. && vLeaf<.05 && vRoom> -1.5) {
          float contact=courtContact(p,face)*nearField*uOrigin.w;
          reflectedLight.indirectDiffuse*=1.-vec3(.76,.87,.98)*contact;
        }
        #ifdef USE_COLOR_ALPHA
          // Only opaque detail meshes have a fourth colour byte.
          // Sky visibility affects indirect light, never a lit room.
          vec3 bounce=vec3(.08,.13,.2)+uLighting.x*vec3(.10,.085,.067);
          reflectedLight.indirectDiffuse*=mix(vec3(1.),bounce,1.-vColor.a);
          diffuseColor.a=1.;
        #endif
        `,
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
        // The campus has one directional light. Lambert already filtered
        // its shadow map. Reuse that visibility for direct glints only.
        #if NUM_DIR_LIGHTS == 1
          sunHighlight*=directLight.color.r/max(.5,directionalLights[0].color.r);
        #endif
        // Compress bright plaster, paving and snow together across channels.
        // Keep the original hue and the independent emission of lit windows.
        vec3 surface=reflectedLight.directDiffuse+reflectedLight.indirectDiffuse
          +sunHighlight*uLighting.z;
        float peak=max(surface.r,max(surface.g,surface.b));
        float excess=max(0.,peak-.74);
        surface*=1.-excess*excess/((excess+.26)*max(.74,peak));
        outgoingLight=surface+totalEmissiveRadiance;
        if(uMirrorStrength>0. && p.y>.11 && p.y<.22 && face.y>.97 && vFinish<9.5)
          outgoingLight=puddleFilm(outgoingLight,p);
        if(uCasterCount.z>0. && face.y>.82)
          outgoingLight*=1.-carContact(p)*vec3(1.,.96,.88);
        #include <opaque_fragment>
        `,
      );
    }
    if (crown) {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <alphatest_fragment>",
        `
      ${twigs}
      #include <alphatest_fragment>
    `,
      );
    }
  };
  mat.customProgramCacheKey = () => crown ? "branch-lobes" : "campus-seasons";
  return mat;
}
