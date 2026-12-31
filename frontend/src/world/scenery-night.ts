import { dormWalks } from "./collision-footprints";
import { academyX } from "./scenery-garden";
import {
  avenue,
  court,
  dorm,
  forecourt,
  gallery,
  garden,
  international,
  lanterns,
  passage,
} from "./campus-lamps";
import { casterShader } from "./lamp-casters";
import { lampShadow } from "./scenery-halos";

// Resolve the nearest fitting in the authored frame of each run. Each
// lookup indexes the same physical lamp as the halo and offline depth bake.
export const campusLights = `
  uniform vec3 uLighting;

  ${lampShadow}
  ${casterShader}

  // Four stable states per room. Late at night the study lights fade first,
  // leaving scattered warm windows and the wayfinding lights switched on.
  vec3 roomLight(float level, float recess, float fresnel) {
    float study=smoothstep(.47,.7,level)*(1.-smoothstep(.77,.97,level));
    vec3 tone=mix(vec3(1.,.55,.24),vec3(.93,.87,.68),study);
    float occupied=mix(.16+.52*smoothstep(.82,.98,level),1.,uLighting.y);
    float energy=level*(.22+.46*level)*occupied;
    return tone*energy*recess*(1.-.64*fresnel);
  }
  vec3 spill(float id,vec3 delta, vec3 n, vec3 albedo, float radius, float wet) {
    float d2=dot(delta,delta);
    float r2=d2/(radius*radius);
    if (r2>=1.) return vec3(0.);
    vec3 L=delta*inversesqrt(max(d2,.01));
    float incidence=max(dot(n,L),0.);
    float fade=1.-smoothstep(.12,1.,r2);
    float gain=(.12+.88*incidence)*fade/(.25+2.6*r2);
    vec3 result=albedo*gain;
    float visibility=1.;
    if(uReady>5.5){
      // A little slope bias covers the projected texel footprint. Warm
      // light returning from the paving grazes the foot of nearby walls.
      visibility=lampVisible(id,-delta,.045+(.012+.028*(1.-incidence))*sqrt(d2));
      float floorBounce=smoothstep(.2,2.,delta.y)*(1.-abs(n.y));
      // Ceiling on the same side of the floor slab as the lamp. Near
      // grazing angles soften the beam shadow with reflected floor light.
      float soffit=smoothstep(.72,.96,-n.y)*(1.-smoothstep(.22,.32,abs(delta.y)))*
        (1.-smoothstep(1.7,3.1,sqrt(d2)));
      visibility=mix(visibility,1.,soffit*.68);
      // The blocker interrupts the direct source and its glint. Reflected
      // amber light from the paving still reaches the wall in penumbra.
      float block=visibility>.01?movingShadow(vCampus,delta):0.;
      vec3 bounce=albedo*vec3(1.,.76,.47)*(floorBounce*.217+soffit*.156);
      bounce*=visibility*fade*(1.-.29*block);
      visibility*=1.-.96*block;
      float direct=(.04+.96*incidence)*fade/(.25+2.6*r2);
      result=albedo*vec3(1.09,.995,.91)*direct*visibility+bounce;
    }
    if(n.y>.82 && delta.y>0. && (wet>0. || uReady>5.5)) {
      vec3 eye=normalize(cameraPosition-vCampus);
      float gloss=max(dot(reflect(-eye,n),L),0.);
      float spec=pow(gloss,38.)*wet*.42;
      if(uReady>5.5)spec+=pow(gloss,11.)*(.027+.085*wet);
      result+=vec3(.74,.86,1.)*spec*fade*visibility;
    }
    return result;
  }

  // Reproduce the quantised room seed of scenery-finishes.ts. The wash
  // belongs to the recess and sill of this bay, with no glow on dark bays.
  vec3 officeBounce(vec2 q,float y,vec3 n,vec3 albedo) {
    float a=abs(q.x);
    float bay=a<5.8 ? 0. : (a<9.12 ? 1. : (a<12.48 ? 2. :
      (a<16.?3.:4.+round((a-17.73)/3.37))));
    float row=clamp(round((y-2.45)/3.73),0.,4.);
    if((bay==0. && row<2.) || (bay==3. && row<4.))return vec3(0.);
    uint u=uint(291.+sign(q.x)*bay);
    uint w=uint(458.+sign(q.y));
    uint seed=((u*73856093u ^ uint(row)*19349663u ^ w*83492791u)*2654435761u)>>29u;
    float level=seed<3u?0.:(seed<5u?1./3.:(seed<7u?2./3.:1.));
    float center=bay==0.?0.:(bay==1.?7.44:(bay==2.?10.91:(bay==3.?14.06:17.73+(bay-4.)*3.37)));
    float edge=abs(a-center)-(bay==0.?5.7:(bay==1.?1.05:1.34));
    float dy=y-(2.45+row*3.73);
    float dz=abs(q.y)-(bay<4.?9.3:8.5);
    float frame=(1.-smoothstep(-.08,.53,edge))*(1.-smoothstep(1.21,1.84,abs(dy)));
    frame*=smoothstep(-.065,.04,dz)*(1.-smoothstep(.14,.85,dz));
    return roomLight(level,1.,0.)*albedo*frame*(.49+.46*max(0.,n.y));
  }

  // Diffuse exitance from the wide passage opening. Only the two outdoor
  // landings can see it. The piers narrow the footprint near either jamb.
  vec3 landingBounce(vec2 q,vec3 p,vec3 n,vec3 albedo) {
    float distanceOut=abs(q.y)-9.1;
    if(distanceOut<0. || distanceOut>27. || p.y>2.4 || n.y<.35)return vec3(0.);
    float side=max(0.,abs(q.x)-4.8);
    float width=1.6+.43*min(15.,distanceOut);
    float mask=1.-smoothstep(0.,width,side);
    // The south ramp descends directly to the open plaza. The north
    // side meets garden planting, cutting off the light much sooner.
    float reach=q.y>0.?27.:18.;
    float fade=smoothstep(0.,1.65,distanceOut)*(1.-smoothstep(reach*.46,reach,distanceOut));
    float pool=mask*fade/(1.+.012*distanceOut*distanceOut);
    vec3 eye=normalize(cameraPosition-p);
    float sheen=pow(1.-clamp(dot(eye,n),0.,1.),3.);
    // On smooth stone the broad reflected aperture follows the eye,
    // with more visible grazing highlights on the rain-soaked slope.
    vec3 ray=reflect(-eye,n);
    float lateral=dot(ray.xz,vec2(cos(.035),sin(.035)));
    float streak=1.-smoothstep(2.,6.2,abs(q.x+lateral*distanceOut));
    float gloss=(.038+.082*streak+.23*uWet.x)*sheen;
    // The opening acts as a broad secondary source on the steps. A
    // passer-by interrupts only the directional component of this wash.
    vec2 aperture=mat2(cos(.035),sin(.035),-sin(.035),cos(.035))*
      vec2(-clamp(q.x,-2.5,2.5),sign(q.y)*8.-q.y);
    float block=pool>.012?movingShadow(p,vec3(aperture.x,5.9-p.y,aperture.y)):0.;
    return vec3(1.,.585,.286)*pool*(albedo*.39+gloss)*(1.-.63*block);
  }

  // Local +Z leads from Yiqun across the plaza to Nanming Gate.
  float avenueBay(float z) {
    return z>72.?3.+clamp(round((z-89.)/14.),0.,3.):
      (z<23.5?0.:(z<42.5?1.:2.));
  }
  vec2 plazaLamp(vec2 q) {
    float bay=avenueBay(q.y);
    float z=bay>=3.?89.+14.*(bay-3.):(bay<.5?13.:(bay<1.5?34.:51.));
    float x=q.y>72.?14.1:22.9;
    return vec2(q.x<0.?-x:x,z)-q;
  }

  vec3 campusSpill(vec3 p, vec3 n, vec3 albedo) {
    const vec3 amber=vec3(1.,.61,.26);
    const vec3 ivory=vec3(.94,.83,.62);
    if(abs(p.x-291.)<35. && p.z>429. && p.z<600.) {
      mat2 rot=mat2(cos(.035),-sin(.035),sin(.035),cos(.035));
      vec2 q=rot*(p.xz-vec2(291.,458.));
      vec3 bounce=vec3(0.);
      if(uReady>5.5){
        if(abs(q.y)>8.4 && abs(q.y)<10.2 && abs(q.x)<33. && vFinish!=6.)
          bounce+=officeBounce(q,p.y,n,albedo);
        if(abs(q.x)<14.)bounce+=landingBounce(q,p,n,albedo);
      }
      if(p.y<7.46 && abs(q.x)<6.4 && abs(q.y)<12.) {
        // Yiqun passage, two lights on each of its five crossbeams.
        float bay=clamp(round(q.y*.25),-2.,2.);
        float side=step(0.,q.x);
        vec2 lamp=vec2(mix(-2.1,2.1,side),4.*bay);
        vec2 d=(lamp-q)*rot;
        float edge=(1.-smoothstep(5.5,6.4,abs(q.x)))*(1.-smoothstep(9.,12.,abs(q.y)));
        return bounce+spill(${passage}.+2.*(bay+2.)+side,vec3(d.x,7.245-p.y,d.y),n,albedo,8.8,0.)*edge*
          vec3(.91,.71,.46);
      }
      if (p.y<5.4) {
        // Plaza walks and the avenue to Nanming Gate.
        vec2 d=plazaLamp(q)*rot;
        float bay=avenueBay(q.y);
        return bounce+spill(${avenue}.+2.*bay+step(0.,q.x),vec3(d.x,5.09-p.y,d.y),n,albedo,9.7,uWet.x)*amber*1.23;
      }
      return bounce;
    }
    if(p.z>443. && p.z<508. && p.y<18.1) {
      vec2 q=teachingFrame(p);
      // Qiyi has four court lamps, Senxun two. Dezhong has trees here.
      if(p.x>320. && p.y<4. && abs(q.y+17.5)<7.) {
        float x=p.x>403.?12.46:(abs(q.x)>10.765?16.:5.53);
        vec2 d=mat2(cos(.075),sin(.075),-sin(.075),cos(.075))*
          (vec2(q.x<0.?-x:x,-17.5)-q);
        float index=p.x>403.?4.+step(0.,q.x):
          step(-10.765,q.x)+step(0.,q.x)+step(10.765,q.x);
        return spill(${court}.+index,vec3(d.x,3.64-p.y,d.y),n,albedo,6.9,uWet.x)*ivory;
      }
      bool north=q.y< -17.5;
      float dz=(north?-29.83:-5.17)-q.y;
      if(abs(q.x)<22.25 && abs(dz)<3.8) {
        // Gallery decks have four lit storeys above the open arcade.
        float first=north?3.96:5.4;
        float pitch=(18.3-first)*.25;
        float storey=clamp(floor((p.y-first+.09)/pitch),0.,3.);
        float y=first+(storey+1.)*pitch-.416;
        float dx=2.78125-mod(q.x,5.5625);
        vec2 d=mat2(cos(.075),sin(.075),-sin(.075),cos(.075))*vec2(dx,dz);
        float edge=1.-smoothstep(2.45,3.8,abs(dz));
        edge*=smoothstep(first-.12,first+.02,p.y)*(1.-smoothstep(21.2,22.25,abs(q.x)));
        float wing=p.x<290.?0.:(p.x<403.?1.:2.);
        float id=${gallery}.+64.*wing+(north?0.:32.)+8.*storey+floor(q.x/5.5625)+4.;
        return spill(id,vec3(d.x,y-p.y,d.y),n,albedo,5.5,0.)*ivory*.68*edge;
      }
    }
    if(p.z>44. && p.z<89. && p.y<3.65) {
      // Six downlights between the two rows of columns, plus the two
      // conical garden lights beside each crossing.
      ${
  dormWalks.map(({ x, z, angle, length }, i) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    return `if(abs(p.x-${x})<16.) {
        mat2 rot=mat2(${c},${-s},${s},${c});
        vec2 q=rot*(p.xz-vec2(${x},${z}));
        float bay=${(length - 1.88) / 5};
        float index=clamp(round(q.y/bay+2.5),0.,5.);
        float z=bay*(index-2.5);
        vec2 d=(vec2(0.,z)-q)*rot;
        float cover=(1.-smoothstep(2.,4.5,abs(q.x)))*(1.-smoothstep(${
      length / 2
    },${length / 2 + .6},abs(q.y)));
        vec3 light=spill(${
      dorm + i * 8
    }.+index,vec3(d.x,3.23-p.y,d.y),n,albedo,5.4,0.)*cover*.83;
        d=(vec2(8.4,-2.4)*(q.x<0.?-1.:1.)-q)*rot;
        light+=spill(${
      dorm + i * 8 + 6
    }.+step(0.,q.x),vec3(d.x,3.45-p.y,d.y),n,albedo,6.5,uWet.x)*.92;
        return light*amber;
      }`;
  }).join("\n")
}
    }
    if(abs(p.x-200.)<16. && abs(p.z-267.)<24. && p.y<4.9) {
      // Library forecourt. The model's +Z axis faces west.
      mat2 rot=mat2(sin(.04),-cos(.04),cos(.04),sin(.04));
      vec2 q=rot*(p.xz-vec2(216.,267.));
      vec2 d=(vec2(q.x<0.?-13.74:13.74,q.y<15.7?10.42:20.98)-q)*rot;
      return spill(${forecourt}.+2.*step(15.7,q.y)+step(0.,q.x),vec3(d.x,4.72-p.y,d.y),n,albedo,8.65,uWet.x)*amber;
    }
    if(uReady>5.5 && p.x>612. && p.x<662. && p.z>325. && p.z<358. && p.y<10.7) {
      mat2 rot=mat2(cos(.06),-sin(.06),sin(.06),cos(.06));
      vec2 q=rot*(p.xz-vec2(650.,342.));
      float row=step(0.,q.y);
      float pitch=mix(39.,44.,row)/8.;
      float x=q.x+mix(9.,13.,row);
      float bay=clamp(floor(x/pitch)+4.,0.,7.);
      vec2 d=vec2((bay-3.5)*pitch-x,mix(-9.82,9.82,row)-q.y)*rot;
      float storey=clamp(floor((p.y+.12)/3.55),0.,2.);
      float y=2.816+storey*3.55+(storey>1.5?.345:0.);
      return spill(${international}.+row*24.+storey*8.+bay,vec3(d.x,y-p.y,d.y),n,albedo,5.2,0.)*ivory*.69;
    }
    // Low lanterns along the south path and up the academy steps.
    if(p.y<1.5 && abs(p.x-${academyX}.)<16. && p.z>416. && p.z<431.) {
      vec3 q=p-vec3(${academyX}.,0.,416.);
      vec3 light=vec3(0.);
      ${
  lanterns.map(([x, y, z], i) =>
    `light+=spill(${garden + i}., vec3(${x},${y},${z})-q,n,albedo,2.16,uWet.x);`
  ).join("\n")
}
      return light*amber*.63;
    }
    return vec3(0.);
  }
`;
