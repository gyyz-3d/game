import {
  BackSide,
  BoxGeometry,
  Color,
  DataTexture,
  DoubleSide,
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
import type { Environment } from "./types";
import { bark, paintSpray, trim, twigs } from "./scenery-twigs";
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
  readonly phase = { value: new Vector4() };
  readonly season = { value: new Vector4() };
  readonly snow = { value: 0 };
  readonly wet = { value: new Vector2() }; // wetness, rainfall
  models: Environment["models"] = 0;
  day = 0;
  cloud = 0;
  dusk = 0;
}

const daySky = new Color(0x70b5eb);
const nightSky = new Color(0x111d40);
const dayHaze = new Color(0xdeeef2);
const nightHaze = new Color(0x465376);
const sunset = new Color(0xffb982);
const winterSky = new Color(0xb5c6d2);
const winterHaze = new Color(0xf3f3eb);
const overcast = new Color(0x8097b0);
const greyHaze = new Color(0xc2d0da);
const cover = { clear: 0, light: .49, heavy: .87, settled: .21 };
const clouds = { clear: 0, after: .27, cloudy: .68, rain: .93 };
const wet = { clear: 0, after: .72, cloudy: 0, rain: 1 };
const snow = { clear: 0, light: .5, heavy: .97, settled: .88 };

export function daylight(s: WeatherUniforms, e: Environment) {
  const angle = Math.PI * (e.hour - 6.5) / 12;
  const above = Math.sin(angle);
  s.day = MathUtils.smoothstep(above, -.24, .37);
  s.dusk = 1 - MathUtils.smoothstep(Math.abs(above), 0, .53);
  const snowy = e.weather !== "clear";
  s.cloud = snowy ? cover[e.weather] : clouds[e.sky];
  s.wet.value.set(wet[e.sky], +(e.sky === "rain"));
  s.models = e.models;
  const sunSide = above > 0 ? 1 : -1;
  s.sun.value.set(
    Math.cos(angle) * sunSide,
    Math.abs(above) * .96 + .16,
    .46 + Math.abs(above) * .12,
  ).normalize();
  s.horizon.value.copy(dayHaze).lerp(sunset, s.dusk)
    .lerp(snowy ? winterHaze : greyHaze, s.cloud).lerp(nightHaze, 1 - s.day);
  s.top.value.copy(daySky).lerp(snowy ? winterSky : overcast, s.cloud)
    .lerp(nightSky, 1 - s.day);
  s.phase.value.set(e.elapsed, e.wind, s.day, s.cloud);
  s.season.value.set(
    +(e.season === "spring"),
    +(e.season === "autumn"),
    +(e.season === "winter"),
    e.quality,
  );
  s.snow.value = snow[e.weather];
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
        uniform vec3 uSun, uZenith, uHorizon;
        uniform vec4 uPhase;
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
          vec3 light = mix(vec3(.68,.8,1.),vec3(1.,.81,.58),day);
          rgb += light * (.21*pow(sun,14.) + .41*pow(sun,90.) + smoothstep(.99965,.99989,sun)) * (1.-uPhase.w);
          vec2 p=d.xz/(y+.12)*vec2(.021,.029)+vec2(uPhase.x*.00034,0.);
          float grey=(1.-step(.01,uSnow))*smoothstep(.31,.82,uPhase.w);
          float mist=smoothstep(.47-uPhase.w*.13,.74,cloud(p)+.066*grey);
          vec3 bank=mix(vec3(1.,.995,.97),vec3(.47,.54,.62),grey);
          bank=mix(bank,vec3(.19,.244,.309),uWet.y);
          rgb=mix(rgb,mix(uHorizon,bank,day*.79),mist*smoothstep(.02,.17,y)*.93);
          if(day < .98){
            float star = texture2D(uNoise,d.xz*2.2).r;
            rgb += (1.-day)*(1.-uPhase.w)*smoothstep(.90,1.,star)*smoothstep(.19,.6,y)*.58;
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
  bool sheltered(vec3 p) {
    vec2 yiqun=mat2(cos(.035),-sin(.035),sin(.035),cos(.035))*(p.xz-vec2(291.,458.));
    vec2 span=abs(p.xz-vec2(${academyX - 7.62},414.94));
    float eave=max(span.x,span.y)/3.56;
    return (p.y<7.4 && abs(yiqun.x)<6.03 && abs(yiqun.y)<9.62)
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
      uSnow: s.snow,
      uWet: s.wet,
      uModels: {
        get value() {
          return s.models;
        },
      },
      uContact: s.contact,
      uSprigs: s.sprigs,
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
        : "varying float vFinish;"
    }
    `;
    shader.vertexShader = common +
      (crown
        ? "attribute float coverage; attribute vec2 trait;\n"
        : "attribute vec4 leaf; uniform float uModels;\n") +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      mat4 place = modelMatrix;
      #ifdef USE_INSTANCING
        float kind=trait.x;
        place = modelMatrix*instanceMatrix;
        if(trait.y>1.5){
          // Taper upper boughs so each tier fits the hillside's conical pines.
          transformed.xz*=clamp(.91-1.29*position.y,.18,1.09);
          transformed.y=position.y*1.18+.109;
        }
        vCoverage = coverage;
        if(coverage>=2.){
          if(trait.y>1.5)vCoverage=5.;
          else if(kind==3.)vCoverage=4.;
        }
        vLobeUV=uv*.48+.5;
      #else
        float kind=leaf.x;
        ${trim}
        vFinish=kind>5.5?kind:0.;
      #endif
      vCampus = (place*vec4(transformed,1.)).xyz;
      vec3 c = vColor.rgb;
      vLeaf=0.;
      if (kind>.5&&kind<5.5) {
        vLeaf=smoothstep(.42,1.7,vCampus.y);
        vec2 p = vCampus.xz;
        float canopy = .5+.25*sin(p.x*.53+p.y*.24)+.25*cos(p.y*.86-p.x*.08);
        float light = dot(c,vec3(.26,.6,.14));
        vec3 cold = mix(vec3(.57,.82,.74),vec3(.72,.89,.67),canopy);
        if(kind<1.5) {
          vec3 autumn=mix(vec3(1.3,.86,.28),vec3(2.21,.61,.17),canopy)*light;
          vec3 green=mix(c,light*vec3(.66,1.09,.57),.22);
          green=mix(green,autumn,uSeason.y*mix(.19,.78,canopy*vLeaf));
          green=mix(green,cold*light,uSeason.z*.84);
          vColor.rgb = mix(green,green*vec3(1.24,1.09,1.08),uSeason.x);
        }else if(kind<3.5) {
          vec3 fresh = mix(vec3(.37,.81,.38),vec3(.77,1.06,.29),canopy);
          if(kind>2.5) fresh=mix(fresh,vec3(.97,1.36,.57),.69)*1.3;
          vec3 summer=fresh*light*mix(.72,1.09,uSeason.x);
          vec3 winter=cold*light*(kind>2.5?.88:.54);
          vColor.rgb = mix(mix(summer,c,uSeason.y),winter,uSeason.z);
        }else {
          vec3 foliage=mix(vec3(.104,.25,.08),vec3(.86,.27,.036),uSeason.y);
          vColor.rgb=mix(foliage*(.46+.69*light),c,uSeason.x);
          vColor.rgb=mix(vColor.rgb,vec3(.53,.61,.63),uSeason.z);
        }
        #ifdef USE_INSTANCING
          if (coverage<0.) {
            vColor.rgb=vec3(.105,.062,.039);
            transformed*=float(trait.y==1.);
            vLeaf=0.;
          }
        #endif
        if(vLeaf>0. && uSeason.w>0.) {
          float weight = 1.-smoothstep(13.,70.,distance(cameraPosition,vCampus));
          float move=sin(uPhase.x*1.6+p.x*.8+p.y*.22)+.35*sin(uPhase.x*3.3+p.y*1.4);
          vec3 wave = vec3(move,.12*move,.4*move)*weight*vLeaf*(.008+uPhase.y*.033);
          transformed += wave / vec3(length(place[0].xyz),length(place[1].xyz),length(place[2].xyz));
        }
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
      ${crown ? "" : puddleShader}
    ` + shader.fragmentShader.replace(
      "#include <normal_fragment_maps>",
      `
      #include <normal_fragment_maps>
      vec3 p = vCampus;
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
          vec3 reflected=sky*sheen*(.06+.21*bank)+vec3(1.,.87,.7)*sun*.69*uPhase.z;
          if (uWet.y>0.) flash+=impact(p.xz)*.84;
          totalEmissiveRadiance+=nearField*(reflected+vec3(.19,.35,.38)*flash*uPhase.z);
        }
      } else {
        diffuseColor.rgb *= 1.+ (grain-.5)*nearField*mix(.11,.52,vLeaf);
        if(vLeaf>.25) {
          float clumps=texture2D(uNoise,uvGrain*.033).r;
          diffuseColor.rgb *= .7+.56*smoothstep(.29,.68,clumps);
        }
      #ifndef CROWN
        vec2 wall=vec2(abs(face.x)>abs(face.z)?p.z:p.x,p.y);
        if(vFinish>5.5 && vFinish<6.5 && abs(face.y)<.71) {
          // A Fresnel-weighted sky reflection has no auxiliary camera, cube
          // map, screen grab or render target. Blue window frames stay matte.
          vec3 toEye=normalize(cameraPosition-p);
          vec3 ray=reflect(-toEye,face);
          float fresnel=pow(1.-clamp(dot(face,toEye),0.,1.),3.);
          vec3 radiance=mix(uHorizon,uZenith,smoothstep(.04,.85,ray.y));
          vec2 projected=p.xz*.002+vec2(ray.x+ray.z*.42,ray.y)*.22;
          float bank=texture2D(uNoise,projected+vec2(uPhase.x*.0007,0.)).r;
          float light=smoothstep(-.13,.31,ray.y+(bank-.5)*.18);
          radiance=mix(vec3(.078,.133,.11)*uPhase.z,radiance,light);
          float reflectance=.065+.13*light+.24*fresnel;
          float glimmer=smoothstep(.983,.999,dot(ray,uSun))*(1.-uPhase.w)*uPhase.z;
          diffuseColor.rgb=c*(.6-.19*fresnel);
          totalEmissiveRadiance+=radiance*reflectance*(.83+.27*bank)+vec3(.75,.55,.32)*glimmer;
          if(uPhase.z<1.){
            float windowLight=texture2D(uNoise,(floor(wall/vec2(3.55,3.68))+.5)/128.).r;
            totalEmissiveRadiance+=vec3(1.,.63,.28)*(1.-uPhase.z)*smoothstep(.47,.75,windowLight)*.75;
          }
        } else if(vFinish>6.5&&vFinish<7.5&&nearField>0.&&abs(face.y)<.19) {
          // Stagger courses. Their joints fade before they become subpixel.
          vec2 cell=wall*vec2(3.86,10.15);
          vec2 fringe=fwidth(cell);
          cell.x+=mod(floor(cell.y),2.)*.5;
          vec2 edge=.5-abs(fract(cell)-.5);
          vec2 mortar=smoothstep(vec2(.02,.042)-fringe*.57,vec2(.042,.074)+fringe*.57,edge);
          float relief=1.-smoothstep(.23,.66,fringe.y);
          float clay=texture2D(uNoise,(floor(cell)+.5)/128.).r;
          vec3 fired=c*vec3(.91+.17*clay,.89+.2*clay,.91+.14*clay);
          vec3 joints=mix(fired,vec3(.47,.28,.2),.52*(1.-mortar.x*mortar.y));
          diffuseColor.rgb=mix(diffuseColor.rgb,joints,relief)*mix(.76,1.,smoothstep(.06,1.31,p.y));
        } else if(vFinish>7.5&&vFinish<8.5&&nearField>0.) {
          vec2 timber=wall*vec2(.014,.32);
          float knot=texture2D(uNoise,timber*vec2(.21,.11)).r;
          float fibre=texture2D(uNoise,timber+vec2(0.,knot*.032)).r;
          diffuseColor.rgb*=.82+.20*fibre+.16*knot;
        } else if(vFinish>8.5&&vFinish<9.5&&nearField>0.) {
          diffuseColor.rgb*=1.+nearField*.38*(texture2D(uNoise,p.xz*.56).r-.5);
        } else if (vFinish>10.5) {
          ${bark}
        } else if(vFinish>9.5) {
          float lawn=texture2D(uNoise,uvGrain*.011).r;
          diffuseColor.rgb*=mix(vec3(.69,.82,.61),vec3(1.13,1.03,.8),lawn);
          diffuseColor.rgb*=mix(vec3(1.),vec3(.91,.78,.9),uSeason.z);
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
              gloss+=puddle*(.058+.18*edge)+flare*(.12+.45*puddle);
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
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.85,.91,.99)*(.93+.1*grain),accumulation*.95);
        }
        #ifndef CROWN
        // Contact under eaves and foliage persists as detail zones stream out.
        // Fade up the wall, leaving glass, water, sun shadows and lamps alone.
        if(p.y<2.5 && vLeaf<.05 && p.x>0. && p.x<704. && p.z>-48. && p.z<656.){
          float ambient=texture2D(uContact,(p.xz+vec2(0.,48.))/704.).r;
          float low=1.-smoothstep(.18,2.5,p.y);
          float shade=ambient*low*(.46+.54*max(0.,face.y));
          diffuseColor.rgb*=1.-vec3(.44,.39,.32)*shade;
        }
        #endif
        if (uPhase.z<1. && p.y<1.4 && p.z>465. && p.z<595. && abs(p.x-291.)<34.) {
          // Inverse plaza frame, nearest pole on each of the two walks.
          vec2 road=mat2(cos(.035),-sin(.035),sin(.035),cos(.035))*(p.xz-vec2(291.,458.));
          float offset=road.y>72.?clamp(round((road.y-89.)/14.),0.,3.)*14.+89.:
            (road.y<23.5?13.:(road.y<42.5?34.:51.));
          vec2 delta=vec2(abs(road.x),road.y)-vec2(road.y>72.?14.1:22.9,offset);
          float light=max(0.,1.-dot(delta,delta)/51.);
          totalEmissiveRadiance+=c*vec3(.71,.44,.19)*light*light*(1.-uPhase.z);
        }
        if (uPhase.z<1. && face.y<.3 && p.y>1.1) {
          // Warm globes above the paths.
          float lamp = 1.-smoothstep(.016,.03,length(c-vec3(1.,.889,.578)));
          totalEmissiveRadiance += vec3(1.,.74,.42)*(1.-uPhase.z)*lamp*1.8;
        }
      }
    `,
    );
    if (!crown) {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
        if(uMirrorStrength>0. && p.y>.11 && p.y<.22 && face.y>.97 && vFinish<9.5)
          outgoingLight=puddleFilm(outgoingLight,p);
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
