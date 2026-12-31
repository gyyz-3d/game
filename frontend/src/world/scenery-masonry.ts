import { heightRange, repeat } from "./masonry-scale";

// Trace only nearby relief. Keep the gradients of the unperturbed wall
// throughout the search so a step between bricks never selects a fuzzy mip.
export const masonryShader = `
  uniform sampler2D uRelief;
  vec2 masonryHit(vec2 start, vec2 travel, vec2 dx, vec2 dy) {
    float remaining=1.-textureGrad(uRelief,start,dx,dy).r;
    vec2 stepUV=travel/6.;
    vec2 uv=start;
    for(int i=1;i<=6;i++) {
      uv+=stepUV;
      float height=textureGrad(uRelief,uv,dx,dy).r;
      float next=1.-float(i)/6.-height;
      if(next<=0.) return uv+stepUV*next/max(.0001,remaining-next);
      remaining=next;
    }
    return uv;
  }

  // Dielectric GGX lobe with Schlick Fresnel and Smith masking. Includes
  // projected light area. The main shader applies the campus shadow map.
  float masonryGlint(vec3 n,vec3 eye,float roughness) {
    float nl=max(0.,dot(n,uSun));
    float nv=max(.025,dot(n,eye));
    vec3 h=normalize(eye+uSun);
    float nh=clamp(dot(n,h),0.,1.);
    float f=.038+.962*pow(1.-clamp(dot(eye,h),0.,1.),5.);
    float a=roughness*roughness;
    float a2=a*a;
    float denom=1.-nh*nh*(1.-a2);
    float d=a2/(3.14159265*denom*denom);
    float v=nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2);
    return .5*f*d*nl/max(.001,v);
  }
`;

export const masonryFinish = `
  bool brick=vFinish>6.5&&vFinish<7.5;
  bool wood=vFinish>7.5;
  bool level=abs(face.y)>.71;
  vec3 axis=level||abs(face.x)<=abs(face.z)?vec3(1.,0.,0.):vec3(0.,0.,1.);
  vec3 upAxis=level?vec3(0.,0.,1.):vec3(0.,1.,0.);
  vec2 plane=vec2(dot(axis,p),-dot(upAxis,p));
  vec2 uv=plane/${repeat / 1000};
  vec2 dx=dFdx(uv), dy=dFdy(uv);
  vec3 eye=normalize(cameraPosition-p);
  float facing=clamp(dot(face,eye),0.,1.);
  float closeUp=1.-smoothstep(3.,10.,length(vViewPosition));
  float range=brick?${heightRange.brick}.:(wood?${heightRange.wood}.:${heightRange.stone}.);
  if(uReady>4.5 && closeUp>0.) {
    // Limit displacement at silhouettes. Treat the mesh as the top of the
    // slab, looking down through the glaze into pores and recessed joints.
    vec3 tangent=eye-facing*face;
    vec2 travel=vec2(-dot(axis,tangent),dot(upAxis,tangent));
    travel*=closeUp*range/(${repeat}.*max(.3,facing));
    // Stop when displacement is subpixel. Only brick has deep enough
    // steps to hide parts of the surface behind the neighbouring lip.
    float pixel=max(length(dx),length(dy));
    float shift=smoothstep(.3,1.,length(travel)/max(.000001,pixel));
    if(shift>0.) {
      travel*=shift;
      if(brick) uv=masonryHit(uv,travel,dx,dy);
      else {
        vec2 heights=textureGrad(uRelief,uv,dx,dy).gb;
        uv+=travel*(1.-(wood?heights.y:heights.x));
      }
    }
  }
  vec4 tile;
  if(brick) tile=textureGrad(uBrick,uv,dx,dy);
  else if(wood) tile=textureGrad(uWood,uv,dx,dy);
  else tile=textureGrad(uStone,uv,dx,dy);
  vec2 bump=(tile.rg*255.-128.)/127.;
  float nz=sqrt(max(.05,1.-dot(bump,bump)));
  vec3 tilt=(axis*bump.x+upAxis*bump.y)*nearField;
  vec3 n=normalize(face*nz+tilt-face*dot(face,tilt));
  normal=mat3(viewMatrix)*n;
  float gain=tile.b*255./128.;
  diffuseColor.rgb*=mix(1.,gain,nearField);
  float cavity=0.;
  if(brick) {
    // Once height is available, the mask distinguishes even a dark kiln
    // spot from mortar. A short sample towards the sun tests the raised lip.
    float joint=1.-smoothstep(.69,.94,gain);
    if(uReady>4.5) {
      vec4 relief=textureGrad(uRelief,uv,dx,dy);
      joint=relief.a;
      cavity=1.-smoothstep(.16,.66,relief.r);
      float elevation=dot(face,uSun);
      if(closeUp>0. && elevation>0. && elevation<.95 && cavity>0.) {
        vec3 along=uSun-face*elevation;
        vec2 offset=vec2(dot(axis,along),-dot(upAxis,along));
        float rise=textureGrad(uRelief,uv+offset*(7./${repeat}.),dx,dy).r-relief.r;
        float occluded=smoothstep(.01,.22,rise-elevation*7./${heightRange.brick}.);
        masonrySun-=closeUp*cavity*occluded*.91;
      }
    }
    vec3 grout=vec3(.39,.277,.205)*(.80+.27*gain);
    diffuseColor.rgb=mix(diffuseColor.rgb,grout,joint*nearField*.64);
    diffuseColor.rgb*=1.-.26*cavity*nearField;
    // Long, non-commensurate runoff marks break the tile repeat near the plinth.
    float stain=texture2D(uNoise,plane*vec2(.036,.0047)).r;
    float low=1.-smoothstep(.06,.98+.72*stain,p.y);
    diffuseColor.rgb*=1.-(.13+.23*stain)*low*nearField;
  }
  float moisture=0.;
  if(uWet.x>0. && !sheltered(p)) moisture=uWet.x;
  float roughness=clamp(tile.a-moisture*(.16-.08*cavity),.36,.98);
  float gloss=1.-roughness;
  float rim=pow(1.-facing,4.);
  float exposed=nearField*(1.-.7*cavity);
  vec3 sky=mix(uHorizon,uZenith,smoothstep(-.1,.9,reflect(-eye,n).y));
  totalEmissiveRadiance+=sky*exposed*gloss*(.019+.15*rim);
  float spec=masonryGlint(n,eye,roughness)*smoothstep(0.,.14,dot(face,uSun));
  sunHighlight+=vec3(2.7,2.47,2.14)*min(spec,.18)*masonrySun*
    uPhase.z*(1.-.82*uPhase.w)*nearField;
`;
