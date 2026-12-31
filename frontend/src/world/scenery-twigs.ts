import { crownFade, crownRange } from "./scenery-tree-lod";
import { lawnShadow, shadowDrop } from "./scenery-lawns";
import { meadowGrowth } from "./scenery-meadow";
import {
  flowerHeight,
  flowerProfile,
  flowerRange,
  flowerRoot,
  flowerUnit,
} from "./scenery-flowers";

// The second channel of the shared mipmapped grain tile is a cutout like
// the original campus viewer's spray. Zero is open sky. The two sides of a
// blade carry different shades, so overlapping clusters have visible depth.
export function paintSpray(data: Uint8Array) {
  function blade(
    x: number,
    y: number,
    a: number,
    span: number,
    width: number,
    value: number,
  ) {
    const dx = Math.cos(a), dy = Math.sin(a), radius = Math.ceil(span);
    for (
      let j = Math.max(0, Math.floor(y) - radius);
      j <= Math.min(126, y + radius);
      j++
    ) {
      for (
        let i = Math.max(0, Math.floor(x) - radius);
        i <= Math.min(126, x + radius);
        i++
      ) {
        const u = ((i - x) * dx + (j - y) * dy) / span;
        const v = ((i - x) * dy - (j - y) * dx) / width;
        if (u * u + Math.abs(v) > 1) continue;
        data[(j * 128 + i) * 2 + 1] = Math.min(
          255,
          value + 23 * u + (v < 0 ? 17 : -13),
        );
      }
    }
  }
  // Fan the shoots up a bent central stem like the camphor in the
  // campus model. Staggering both sides leaves small gaps between them.
  blade(64, 54, Math.PI * .5, 49, 1.1, 132);
  for (let i = 0; i < 8; i++) {
    const left = i % 2 ? 1 : -1;
    const a = Math.PI * .5 + left * (1.23 - .059 * i + .21 * Math.sin(4.3 * i));
    const reach = 42 + 8 * Math.sin(i * 4.1) - i * .96;
    const x = Math.cos(a), y = Math.sin(a);
    const stem = 18 + i * 9.5;
    blade(64 + x * reach * .5, stem + y * reach * .5, a, reach * .54, .96, 138);
    for (let j = 0; j < 7; j++) {
      const side = j % 2 ? 1 : -1, t = (j + 1.28) / 8;
      const heading = a + side * (1.32 - .62 * t + .26 * Math.sin(i + j * 7));
      const r = 10.7 + 1.71 * Math.sin(4.67 * i + j * 15) - t * .6;
      blade(
        64 + x * reach * t + r * .87 * Math.cos(heading),
        stem + y * reach * t + r * .87 * Math.sin(heading),
        heading,
        r,
        r * .64,
        157 + 26 * Math.cos(i * 7 + j) + 30 * t,
      );
    }
  }
}

// Both representations use the same blend and the current eye, including
// frames between CPU regroupings. Do not apply the HD-only maple fade.
const flowerFade = (center: string) =>
  `smoothstep(10.,${flowerRange}.,distance(cameraPosition,${center}))`;

// Packed offsets point to the crown's own centre, even on a slope. Bit 7
// selects 128 mm steps on old trees whose radii exceed the 32 mm range.
export const trim = `
  // Untag before decoding the packed crown sizes or opening indices.
  if(kind==${lawnShadow}. && leaf.y==0.){
    kind=10.;
    if(uModels>0.){
      vec3 patchPosition=(place*vec4(position,1.)).xyz;
      float nearLawn=1.-smoothstep(24.,36.,distance(cameraPosition,patchPosition));
      transformed.y-=${shadowDrop}*nearLawn/length(place[1].xyz);
    }
  }
  bool flowerCore=false;
  vec2 flowerOrigin=vec2(0.);
  if(leaf.y>0.){
    float size=floor(kind/16.);
    kind-=size*16.;
    if(size==${flowerProfile}.){
      flowerCore=true;
      vec3 inward=(leaf.yzw-128.)*${flowerUnit};
      vec3 centre=(place*vec4(position,1.)).xyz+inward;
      flowerOrigin=centre.xz;
      if(uModels>0.){
        float shrink=1.-${flowerFade("centre")};
        transformed+=inward*shrink/vec3(length(place[0].xyz),length(place[1].xyz),length(place[2].xyz));
      }
    }else if(uModels>0.){
      float unit=size>=8. ? .128 : .032;
      size=mod(size,8.);
      vec3 inward=(leaf.yzw-128.)*unit;
      vec3 eye=(modelMatrix*vec4(position,1.)).xyz-cameraPosition;
      float distanceToCrown=length(eye+inward);
      float hd=step(1.5,uModels);
      float large=mix(${crownRange.large[1]}.,${crownRange.large[2]}.,hd);
      float small=mix(${crownRange.small[1]}.,${crownRange.small[2]}.,hd);
      float range=size>2.5 ? large : (size>1.5 ? small : ${crownRange.satellite}.);
      // Recover the authored envelope before the final procedural layer
      // recedes inside it, including tiny satellites without a middle LOD.
      float nearTree=1.-smoothstep(range*.42,range*.81,distanceToCrown);
      float close=hd*(1.-smoothstep(16.,25.,distanceToCrown));
      float shrink=mix(.69,1.,close)*nearTree;
      if(size>3.5) {
        shrink=hd*(1.-smoothstep(6.,10.,distanceToCrown));
      }
      transformed+=inward*shrink/vec3(length(place[0].xyz),length(place[1].xyz),length(place[2].xyz));
    }
  }
`;
export const twigs = `
  if(vCoverage>1.5){
    bool tuft=vLobeUV.y<-.5;
    vec3 paint;
    if(tuft){
      // The top and two side projections meet softly around the crown.
      // Differentiate before wrapping to avoid dark seams at coarse mips.
      vec3 n=normalize(vNormal)*mat3(viewMatrix);
      vec3 q=vCampus*.395;
      vec3 at=vec3(.515625)+fract(q*(512./240.))*.46875;
      vec3 dx=dFdx(q),dy=dFdy(q);
      vec3 x=textureGrad(uSprigs,vec2(q.z,at.y),dx.zy,dy.zy).rgb;
      vec3 y=textureGrad(uSprigs,vec2(q.x,at.z),dx.xz,dy.xz).rgb;
      vec3 z=textureGrad(uSprigs,vec2(q.x,at.y),dx.xy,dy.xy).rgb;
      vec3 strength=n*n;
      vec3 pigment=x*strength.x+y*strength.y+z*strength.z;
      float relief=1.-smoothstep(10.,23.,length(vViewPosition));
      paint=mix(vec3(.57,.43,.37),pigment,.35+relief*.57);
      diffuseColor.a=1.;
    }else{
      float tile=floor(vCoverage-1.5);
      bool blade=vLobeUV.y>1.5;
      vec2 local=vLobeUV-vec2(0.,blade?1.92:0.);
      vec2 sheet=(local+vec2(tile,blade?1.:0.))*.25;
      vec4 spray=texture2D(uSprigs,sheet,-.24);
      float lod=smoothstep(.018,.092,length(fwidth(local)));
      float cover=spray.a+lod*.12;
      if(blade) cover-=smoothstep(8.,16.,length(vViewPosition))*(.65+.47*local.y);
      diffuseColor.a=smoothstep(.24,.58,cover);
      paint=min(vec3(1.),spray.rgb/max(.29,spray.a));
    }
    // Keep the authored seasonal colour. Cool the understory and paint
    // sunlit tips with a pale warm glaze, strongest through thin blades.
    float warm=paint.g;
    vec3 tint=mix(vec3(.36,.87,1.78),vec3(1.49,1.38,.57),warm);
    float value=tuft?.43+1.03*paint.r:.38+1.04*paint.r;
    float green=smoothstep(.01,.14,diffuseColor.g-diffuseColor.b);
    diffuseColor.rgb+=vec3(.003,.022,.028)*green*(1.-warm);
    float back=dot(normalize(vCampus-cameraPosition),uSun);
    float sun=uPhase.z*(1.-uPhase.w)*uLighting.z*smoothstep(-.34,.89,back);
    diffuseColor.rgb*=tint*value*(1.+vec3(.77,.61,.23)*sun*paint.b);
  }else if(vCoverage>1.1){
    // The middle tier has no HD atlas. Keep the same warm and cool
    // separation over the rounded lobes with a single small grain lookup.
    vec2 at=vCampus.xz*.42+vCampus.y*vec2(.27,-.53);
    float leaf=texture2D(uNoise,at).g;
    diffuseColor.rgb*=mix(vec3(.77,.96,1.08),vec3(1.15,1.14,.86),leaf);
  }else if(vCoverage>=0.){
    float leaf=texture2D(uNoise,vLobeUV,-.45).g;
    float lod=smoothstep(.021,.118,length(fwidth(vLobeUV)));
    float body=1.-smoothstep(.33,.44,length(vLobeUV-.5));
    float rim=smoothstep(.18,.48,leaf+.15*lod)*smoothstep(.02,.16,vCoverage);
    diffuseColor.rgb*=vec3(.87,1.09,1.08)*(.76+.57*leaf+.12*lod);
    diffuseColor.a=max(body,rim);
  }else if(vCoverage< -1.5){
    // Tapered brush marks follow the length of a bending branch.
    vec2 uv=(vLobeUV-.02)/.96;
    float bark=step(vCoverage,-2.5);
    float a=6.2831853*uv.x;
    float sway=.72*sin(3.*a+uv.y*5.3)+.91*sin(2.*a-uv.y*3.);
    float band=cos(5.*a+sway);
    float shade=smoothstep(-.91,-.34,band);
    float edge=smoothstep(.73,.99,cos(8.*a+1.43*sway));
    float tip=smoothstep(.16,.69,uv.y);
    vec3 chestnut=mix(vec3(.93,.89,.98),vec3(1.19,1.08,1.04),shade);
    chestnut+=vec3(.29,.21,.12)*edge*tip;
    // Wrap the longitudinal grain over the seam with a whole number
    // of turns. A compressed ring deflects the fibres around a knot.
    float relief=(1.-smoothstep(4.,14.,length(vViewPosition)))*step(.5,uSeason.w);
    if(relief>0.){
      vec2 grainUV=vec2(uv.x,uv.y*.13);
      float bend=texture2D(uNoise,grainUV+vec2(.0,.41),1.7).r-.5;
      vec2 knot=vec2(sin(a-1.37)*.43,(uv.y-.49)*1.74);
      float radius=length(knot);
      float eye=1.-smoothstep(.043,.119,radius);
      grainUV.x+=.064*bend+.056*knot.x/(radius+.04)*(1.-smoothstep(.0,.24,radius));
      grainUV.x+=.011*sin(a*5.+uv.y*9.);
      float fissure=texture2D(uNoise,grainUV).r;
      float shoulder=texture2D(uNoise,grainUV+vec2(.005,0.)).r;
      float chips=texture2D(uNoise,grainUV*vec2(2.,3.)).r;
      float split=smoothstep(.53,.78,fissure+.18*bend+.24*(chips-.5));
      float lip=smoothstep(.56,.8,shoulder)*(1.-split);
      float curl=cos(157.*radius+3.8*bend)*eye;
      float reliefLight=1.+.44*bend-.59*split+.57*lip-.24*eye+.27*curl+.37*(chips-.5);
      vec3 warm=mix(vec3(.72,.76,.89),vec3(1.29,1.15,1.02),shoulder);
      chestnut*=mix(vec3(1.),warm*max(.16,reliefLight),relief);
    }
    diffuseColor.rgb*=mix(vec3(1.),chestnut,.42+.58*bark);
  }
`;
export const bark = `
  if(nearField>0.) {
    vec2 wood=vec2(dot(p.xz,vec2(.87,.64)),p.y);
    float bend=texture2D(uNoise,wood*.047).r;
    float fibre=texture2D(uNoise,wood*vec2(.55,.036)+bend*.05).r;
    diffuseColor.rgb*=mix(vec3(1.),vec3(.88,1.07,1.1)*(.57+bend*.36+fibre*.59),nearField);
  }
`;

// The original joints and palette determine the habit. Apply one smooth
// deformation to both leaves and wood so their attachment points agree.
export const crownGrowth = `
  float shape=mod(trait.y,4.);
  float habit=floor(trait.y/32.);
  float size=mod(floor(trait.y*.25),4.);
  vCoverage=coverage;
  vLobeUV=uv*.48+.5;
  float bloomScale=1.;
  float canopyScale=1.;
  if(habit==${flowerProfile}.){
    bloomScale=1.-${flowerFade("place[3].xyz")};
    transformed*=bloomScale;
  }else if(kind==0.){
    // Taper the extra bark into the original trunk without shortening
    // the shaft or moving its endpoints.
    float edge=coverage< -2.5 ? ${crownRange.limb}. :
      (uModels>1.5 ? ${crownRange.trunk[2]}. : ${crownRange.trunk[1]}.);
    transformed.xz*=1.-smoothstep(edge-4.,edge,distance(cameraPosition,instanceColor));
    vColor.rgb=color.rgb;
  }else if(size==0. && kind==1. && habit==0.){
    // The court bed and its clipped hedge use a single origin. Recess
    // the leaves into the hedge and lower the flowers into the turf.
    float edge=uModels>1.5 ? ${crownRange.hedge[2]}. : ${crownRange.hedge[1]}.;
    canopyScale=1.-smoothstep(edge-5.,edge,distance(cameraPosition,place[3].xyz));
    if(position.x>1.) transformed.y=mix(-.67,position.y,canopyScale);
    else transformed=mix(position*vec3(.84,.72,.94)-vec3(0.,.13,0.),position,canopyScale);
  }else if(size>0. && kind>0.) {
    vec3 centre=place[3].xyz;
    float seed=dot(centre.xz,vec2(.712,.357));
    float bias=sin(seed);
    float reach=dot(position.xz,position.xz);
    float tip=smoothstep(-.41,.41,position.y);
    float span=1.+.07*bias*position.x-.056*cos(seed)*position.z;
    // The hillside conifers form pointed, overlapping skirts. The pines
    // around the pavilion have low upswept fans on horizontal branches.
    if(shape==2.) {
      span*=clamp(.87-1.42*position.y,.13,1.07);
      transformed.y=position.y*1.18+.109-reach*.044;
    }else if(shape==3.) {
      transformed.y=.69*position.y+reach*(.108+.048*bias);
      span*=1.04;
    }else if(kind==2.) {
      // Fan-shaped crowns open upwards. Draw their edges in after leaf fall.
      span*=(.68+.49*tip)*(1.-.23*uSeason.z);
      transformed.y+=reach*.116;
    }else if(kind>=3.) {
      span*=1.04;
      transformed.y-=reach*(kind==3. ? .047 : .093);
    }else if(habit==1. || habit==4.) {
      // Rounded cushions have a dense skirt and a shallow clipped dome.
      span*=1.03-.17*tip*tip;
      transformed.y=position.y*.88+.042*reach;
    }else if(habit==2.) {
      span*=1.-.31*tip*tip;
      transformed.y+=.048*tip*(1.-reach);
    }else if(habit==3.) {
      span*=.92+.17*tip;
      transformed.y+=reach*(.126-.158*tip+.043*bias);
    }else {
      transformed.y+=.068*reach*bias;
    }
    transformed.xz*=span;
    transformed.x+=tip*.107*bias;
    if(coverage>=2.){
      if(shape>=2.)vCoverage=5.;
      else if(kind==3.)vCoverage=4.;
      else if(kind==2.)vCoverage=3.;
      else if(kind>=4. || habit==1. || habit==4.)vCoverage=2.;
    }
    ${crownFade}
  }
`;

// Project a common world-space breeze into each scaled, rotated grove
// instance. Applying the same local offset to every tree makes adjacent
// crowns drift in opposite directions when their planting angles differ.
export const leafWind = `
  #ifdef USE_INSTANCING
    bool flowerCore=coverage>5.5 && coverage<7.5;
    ${meadowGrowth}
    vec2 flowerOrigin=place[3].xz;
    if(habit==${flowerProfile}.){
      // Local growth, not campus elevation. Scale the breeze with the
      // actual stalk height and collapse it with the LOD, roots fixed.
      float growth=clamp((position.y-(${flowerRoot}))/${flowerHeight},0.,1.);
      vLeaf=growth*growth*bloomScale*length(place[1].xyz);
    }
  #endif
  if(flowerCore){
      // Match the GLB flower and its replacement by their common centre.
      // Only courtyard strips have multiple blooms sharing an instance.
      float phase=dot(flowerOrigin,vec2(1.7,2.3));
      #ifdef USE_INSTANCING
        if(habit==0.)phase+=uv.x*6.28;
      #endif
      float accent=smoothstep(-.4,.4,sin(phase));
      vec3 spring=mix(vec3(.96,.126,.29),vec3(1.,.78,.58),accent);
      vec3 summer=mix(vec3(.80,.047,.073),vec3(.49,.16,.81),accent);
      vec3 autumn=mix(vec3(.86,.105,.018),vec3(1.,.61,.055),accent);
      vec3 petals=mix(mix(summer,spring,uSeason.x),autumn,uSeason.y);
      #ifdef USE_INSTANCING
        vec3 seeds=mix(vec3(1.,.56,.059),vec3(.23,.099,.038),uSeason.z);
        petals+=vec3(.17,.098,.067)*smoothstep(1.,1.5,uv.y);
        vColor.rgb=(coverage>6.5 ? petals : seeds)*uv.y;
        vCoverage=-1.;
      #else
        vColor.rgb=petals*(.72+.52*light);
        vLeaf=0.;
      #endif
  }
  #ifdef USE_INSTANCING
    else if(habit==4.){
      vColor.rgb=c*mix(vec3(1.29,.93,.91),vec3(.71,.87,1.06),uSeason.z);
    }else if(habit==1.){
      vColor.rgb*=mix(vec3(.89,1.,1.07),vec3(1.22,1.21,.89),uSeason.x*smoothstep(-.41,.41,position.y));
    }
  #endif
  if(vLeaf>0. && uSeason.w>0.) {
    float weight=1.-smoothstep(13.,70.,distance(cameraPosition,vCampus));
    float t=uPhase.x;
    vec3 samplePoint=vCampus;
    #ifdef USE_INSTANCING
      // Keep flower petals and pollen on the stalk at peak gust.
      if(habit==6.) samplePoint=place[3].xyz;
    #endif
    float gust=sin(1.31*t-dot(samplePoint.xz,vec2(.32,.14))+.13*samplePoint.y);
    float branch=sin(2.29*t-dot(samplePoint.xz,vec2(.67,.93))+.81*samplePoint.y);
    float flutter=0.;
    #ifdef USE_INSTANCING
      weight*=canopyScale;
      if(size>0.){
        weight*=.43+.71*smoothstep(-.43,.29,position.y);
        if(shape>=2.)weight*=.72;
      }
      if(coverage>=2. && coverage<5.5 && uv.y>=-1.){
        float end=clamp((uv.y-(uv.y>2.?3.:-1.))*.5,0.,1.);
        flutter=end*end*sin(6.7*t+dot(vCampus,vec3(3.8,4.1,-3.1)));
      }
    #endif
    vec3 wave=vec3(.89,.063,.42)*gust+vec3(.26,.15,-.22)*branch+
      vec3(.19,.34,.08)*flutter;
    wave*=weight*vLeaf*(.014+uPhase.y*.062);
    vec3 axisX=place[0].xyz,axisY=place[1].xyz,axisZ=place[2].xyz;
    transformed+=vec3(dot(wave,axisX),dot(wave,axisY),dot(wave,axisZ))/
      vec3(dot(axisX,axisX),dot(axisY,axisY),dot(axisZ,axisZ));
  }
`;
