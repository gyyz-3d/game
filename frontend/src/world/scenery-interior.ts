// The doors, sidelights and transoms in these openings belong to different
// GLBs. Use one local frame across each opening. The bounds are from
// yiqun.passage, sports.entrances, sports.daxia, science.portal and high_public.
const yiqunGlass = [0x243644, 0x274055, 0x2b4759, 0x67989b, 0x4a737e];
const sportsHead = [0x254657, 0x274158, 0x78a2ae, 0x668794];

export const entrances = [
  ...[-1, 1].map((side) => ({
    zone: "plaza",
    x: 291 + side * 5.97 * Math.cos(.035) - 6.025 * Math.sin(.035),
    z: 458 + side * 5.97 * Math.sin(.035) + 6.025 * Math.cos(.035),
    angle: .035 + Math.PI / 2,
    base: 1.61,
    width: 2.6,
    height: 2.86,
    tones: yiqunGlass,
  })),
  {
    zone: "sport",
    x: 117 - 38.59 * Math.sin(.036),
    z: 477 + 38.59 * Math.cos(.036),
    angle: .036,
    base: .925,
    width: 15,
    recess: 2.22,
    height: 4.05,
    tones: [0x365669, ...sportsHead],
  },
  {
    zone: "sport",
    x: 122 + 23.65 * Math.sin(.028),
    z: 384 + 23.65 * Math.cos(.028),
    angle: -.028,
    base: .97,
    width: 12.5,
    recess: .30,
    height: 3.42,
    tones: [0x3e5e70, 0x192f40, 0x264451, 0x516f7d, 0x628896, ...sportsHead],
  },
  {
    zone: "hill",
    x: 382.67,
    z: 402.83,
    angle: -.2171,
    base: 3.76,
    width: 13.2,
    height: 3.48,
    tones: [
      0x25444b,
      0x16242c,
      0x253943,
      0x344955,
      0x7896a0,
      0x6c8d9d,
      0x435b66,
      0x3d5460,
      0x547078,
    ],
  },
].map((door, i) => ({
  recess: .24,
  ...door,
  id: 17 + 2 * i,
  c: Math.cos(door.angle),
  s: Math.sin(door.angle),
}));

// Reuse the two spare bytes on a glazed opening (lightPane in scenery-finishes).
// Keep UVs interpolated, but never interpolate dimensions or room identity.
export const interiorVarying = `
  flat varying float vFinish, vRoom, vPaneAxis;
  varying vec2 vPane;
  flat varying vec3 vOpening;
`;

export const interiorVertex = `
  vPaneAxis=kind>=12. && leaf.z>.5 ? (leaf.z>=128.?2.:1.) : 0.;
  vPane=step(vec2(64.,128.),vec2(mod(leaf.z,128.),leaf.w));
  vOpening=vec3(mod(leaf.z,64.)*.1875,mod(leaf.w,32.)*.15,
                floor(mod(leaf.w,128.)/32.));
  // Tags above 16 are static after tree trim. Preserve the original finish
  // (matte or glass) when high models or high effects are switched off.
  if(kind>16.5) {
    float entry=floor((kind-17.)*.5);
    kind=mod(kind-17.,2.)*6.;
    if(uModels>1.5 && uSeason.w>1.5) {
      vec3 pos=(place*vec4(transformed,1.)).xyz;
      ${
  entrances.map(({ x, z, c, s, width, height, base }, i) => `
        if(entry==${i}.) {
          float along=dot(pos.xz-vec2(${x},${z}),vec2(${c},${s}));
          vOpening=vec3(${width},${height},4.+entry);
          vPane=vec2(.5+along/vOpening.x,(pos.y-${base})/vOpening.y);
          vPaneAxis=${Math.abs(c) > Math.abs(s) ? "1." : "2."};
        }`).join("")
}
      kind=14.;
    }
  }
`;

// Everything behind a pane is evaluated in metres. The actual window frame
// clips the view. No extra polygons, alpha sorting or changes to collision.
export const interiorShader = `
  uniform sampler2D uRoomView;
  uniform vec3 uRoomScreen;
  float insidePanel(vec2 p,vec2 halfSize,float aa) {
    vec2 d=abs(p)-halfSize;
    return 1.-smoothstep(-aa,aa,max(d.x,d.y));
  }

  // Recessed shelves with timber uprights and uneven groups of book spines.
  vec3 shelving(vec2 p,float seed,float aa) {
    vec2 bay=mod(p,vec2(.81,.38));
    float shelf=insidePanel(bay-vec2(.405,.19),vec2(.38,.165),aa);
    float column=floor(bay.x*12.);
    float group=fract(seed+.381*column+.734*floor(p.y/.38)+.47*floor(p.x/.81));
    float book=insidePanel(vec2(fract(bay.x*12.)-.5,bay.y-.14),
                           vec2(.435,.067+.12*group),aa*2.)*smoothstep(.19,.26,group);
    vec3 colour=mix(vec3(.17,.45,.49),vec3(.91,.59,.24),group);
    colour=mix(colour,vec3(.79,.3,.18),step(.75,fract(4.3*group)));
    vec3 row=mix(vec3(.12,.12,.105),colour,book*(1.-smoothstep(.02,.07,aa)));
    return mix(vec3(.57,.34,.17),row,shelf);
  }

  vec3 interiorView(vec3 eye,vec3 face,vec3 lamps,float distanceToPane) {
    // Choose the same horizontal direction as the packed U corners, even
    // on the two rotated lakeside wings and on reversed double-sided faces.
    vec2 along=normalize(vec2(face.z,-face.x));
    along*=sign(vPaneAxis>1.5?along.y:along.x);
    vec2 slope=-vec2(dot(eye.xz,along),eye.y)/max(.12,dot(eye,face));
    float aa=clamp((distanceToPane+1.)*.00085,.003,.06);
    float seed=fract(vOpening.z*.237+vRoom*.413+.043);
    float width=vOpening.x;
    float height=vOpening.y;
    bool entry=vOpening.z>=4.;
    bool lobby=entry || width<2.05 || (height>2.23 && vCampus.y-height*vPane.y<.64);
    bool study=!lobby && width>3.6 && height<2.45;
    float sill=lobby?.1:clamp(2.97-height,.38,1.06);
    float roof=max(3.26,sill+height+.29);
    float halfRoom=max(1.76,.5*width+.62);
    float depth=(entry?8.4:(study?6.2:4.35))+1.1*seed;
    vec2 start=vec2((vPane.x-.5)*width,vPane.y*height+sill);
    vec2 bound=vec2(slope.x>=0.?halfRoom:-halfRoom,slope.y>0.?roof:0.);
    vec2 travel=abs(bound-start)/max(abs(slope),vec2(.0001));
    float t=min(depth,min(travel.x,travel.y));
    vec2 hit=start+t*slope;
    float lamp=0.;
    vec3 material;
    if(t==travel.y) {
      // Grouted floor and suspended ceiling on the same perspective grid.
      vec2 cell=vec2(hit.x,t);
      vec2 seam=abs(mod(cell,.62)-.31);
      float pixel=aa*(1.+.37*t);
      float tile=mix(insidePanel(seam,vec2(.302),pixel),.95,smoothstep(.018,.088,pixel));
      if(slope.y>0.) {
        vec2 fixture=mod(cell+vec2(1.16,.21),vec2(2.32,1.88))-vec2(1.16,.94);
        lamp=insidePanel(fixture,vec2(.57,.116),pixel);
        float rim=insidePanel(fixture,vec2(.61,.15),pixel);
        float glow=1.-smoothstep(.05,.88,length(fixture*vec2(.58,1.)));
        material=vec3(.84,.87,.82)*(.65+.27*tile+.47*glow);
        material=mix(material,vec3(.26,.28,.27),rim);
        material=mix(material,vec3(1.53,1.54,1.47),lamp);
      } else {
        material=vec3(.59,.56,.485)*(.53+.24*tile);
        material*=.57+.43*smoothstep(.04,.75,min(halfRoom-abs(hit.x),depth-t));
      }
    } else {
      bool back=t==depth;
      float u=back?hit.x:t-.5*depth;
      float span=back?halfRoom:.5*depth;
      float y=hit.y;
      float edge=min(span-abs(u),min(y,roof-y));
      float wash=.46+.26*smoothstep(.1,2.4,y)+.22*smoothstep(.1,.68,edge);
      material=mix(vec3(.31,.45,.43),vec3(.94,.89,.76),smoothstep(.93,.98,y))*wash;
      material*=.58+.42*smoothstep(.08,.13,y);
      if(back && study) {
        vec2 board=vec2(u+.44*(seed-.5),y-1.68);
        float w=min(2.14,span-.48);
        material=mix(material,vec3(.46,.32,.2),insidePanel(board,vec2(w,.68),aa));
        material=mix(material,vec3(.064,.205,.165),insidePanel(board,vec2(w-.055,.625),aa));
        float rail=insidePanel(board+vec2(0.,.64),vec2(w+.05,.03),aa);
        material=mix(material,vec3(.87,.83,.63),rail);
      } else if(back || lobby) {
        float x=back?u:mod(u+1.48,2.96)-1.48;
        vec2 door=vec2(x,y-1.14);
        material=mix(material,vec3(.27,.18,.105),insidePanel(door,vec2(.71,1.19),aa));
        material=mix(material,vec3(.57,.36,.2),insidePanel(door,vec2(.652,1.13),aa));
        float pane=insidePanel(vec2(abs(x)-.32,y-1.67),vec2(.242,.43),aa);
        material=mix(material,vec3(.52,.87,.94),pane);
        material*=.78+.22*smoothstep(.01,.035,abs(x));
        if(entry) {
          // Glazed rear exit with a bright courtyard and a small lintel lamp.
          float sunlit=insidePanel(vec2(abs(x)-.32,y-1.28),vec2(.255,.86),aa);
          vec3 outside=mix(vec3(.32,.68,.43),vec3(1.53,1.93,2.12),
                           smoothstep(.97,1.83,y+.17*sin(8.*x)));
          material=mix(material,outside,sunlit);
          material=mix(material,vec3(.17,1.16,.58),
                       insidePanel(vec2(x,y-2.51),vec2(.23,.077),aa));
        }
      } else {
        vec2 caseUV=vec2(u,y-1.23);
        float cabinet=insidePanel(caseUV,vec2(min(1.59,span-.54),1.14),aa);
        material=mix(material,shelving(caseUV,seed,aa),cabinet);
      }
      material*=.62+.38*smoothstep(.01,.46,edge);
    }
    // Falloff from the opening by day and a softer pool under lit fixtures.
    material*=mix(1.14,.64,t/depth);
    if(entry) {
      // Intersect each row of square piers in plan. At oblique angles
      // the side faces occlude the wall and stand on a shaded tile joint.
      float aisle=min(halfRoom-.39,3.86);
      for(int i=1;i>=0;i--) {
        float z=2.1+3.6*float(i);
        if(t==travel.y) {
          vec2 d=max(abs(vec2(abs(hit.x)-aisle,t-z))-.19,vec2(0.));
          material*=.52+.48*smoothstep(.01,.46,length(d));
        }
        if(z-.19>=t) continue;
        float side=start.x+slope.x*z>=0.?1.:-1.;
        float dx=side*aisle-start.x;
        float speed=max(.0001,abs(slope.x));
        float nearX=(dx*sign(slope.x)-.19)/speed;
        float farX=(dx*sign(slope.x)+.19)/speed;
        if(abs(slope.x)<.0001 && abs(dx)>.19) continue;
        float nearPost=max(z-.19,nearX);
        float farPost=min(min(z+.19,farX),t);
        float post=smoothstep(0.,aa*1.5,farPost-nearPost);
        float y=start.y+nearPost*slope.y;
        vec3 stone=mix(vec3(.43,.40,.36),vec3(1.12,1.02,.89),smoothstep(.26,.30,y));
        stone*=nearX>z-.19?.61:1.;
        stone*=.64+.36*smoothstep(.01,.43,min(y,roof-y));
        material=mix(material,stone,post);
        lamp*=1.-post;
      }
    } else if(!lobby) {
      // Two rows at different depths. Each row has a horizontal writing
      // surface, a timber apron, legs, chair backs and small piles of books.
      for(int row=1;row>=0;row--) {
        float z=(row==0?1.09:depth*.6)+.28*seed;
        if(z>t) continue;
        float pitch=study?1.24:1.63;
        float offset=seed*.71+.26*float(row);
        vec2 q=start+slope*z;
        float x=mod(q.x+offset,pitch)-.5*pitch;
        float w=study?.49:.71;
        float inset=halfRoom-.15;
        vec2 back=start+slope*(z+.69);
        if(z+.69<t && abs(back.x)<inset) {
          float bx=mod(back.x+offset,pitch)-.5*pitch;
          float chair=insidePanel(vec2(bx,back.y-1.012),vec2(.245,.137),aa);
          material=mix(material,vec3(.32,.195,.108),chair);
        }
        float top=(start.y-.82)/max(.0001,-slope.y);
        if(top>=z && top<min(z+.61,t) && slope.y<0.) {
          float point=start.x+top*slope.x;
          float dx=mod(point+offset,pitch)-.5*pitch;
          if(abs(point)<inset) material=mix(material,vec3(.94,.68,.38),
            1.-smoothstep(w-aa,w+aa,abs(dx)));
        }
        if(abs(q.x)<inset) {
          float post=insidePanel(vec2(abs(x)-w+.075,q.y-.37),vec2(.028,.37),aa);
          float apron=insidePanel(vec2(x,q.y-.716),vec2(w,.098),aa);
          material=mix(material,vec3(.16,.19,.185),post);
          material=mix(material,vec3(.61,.325,.14),apron);
        }
        vec2 books=start+slope*(z+.103);
        float group=floor((books.x+offset)/pitch);
        float r=fract(group*.637+seed+.41*float(row));
        // The ray hits a row, not a screen-space pattern. Leave some
        // desks empty. Stack height, bindings and flask vary per seat.
        if(abs(books.x)<inset && z+.103<t) {
          float dx=mod(books.x+offset,pitch)-.5*pitch;
          float dy=books.y-.82;
          float layers=floor(4.9*r);
          float h=layers*.021;
          vec2 book=vec2(dx+.27-.11*r,dy-h);
          float cover=insidePanel(book,vec2(.12+.043*r,h),aa)*step(1.,layers);
          float bands=fract(23.81*dy);
          float stripe=1.-smoothstep(.08,.24,abs(bands-.5));
          float tone=fract(r*4.7+floor(23.81*dy)*.39);
          vec3 binding=mix(vec3(.05,.29,.36),vec3(.85,.24,.087),tone);
          vec3 paper=mix(binding,vec3(.96,.88,.73),stripe*(1.-smoothstep(.006,.024,aa)));
          material=mix(material,paper,cover);
          if(fract(5.71*r)>.58) {
            float size=.16+.10*r;
            vec2 flask=vec2(dx-.26,dy-.5*size);
            vec3 enamel=mix(vec3(.18,.48,.41),vec3(.97,.66,.23),r);
            vec3 body=mix(enamel,vec3(.12,.16,.21),smoothstep(size-.054,size-.03,dy));
            material=mix(material,body,insidePanel(flask,vec2(.044,.5*size),aa));
          }
        }
      }
      // Curtains hang just inside the jamb. Keep their folds in the
      // plane of the cloth instead of sliding them across the far wall.
      float clothX=start.x+slope.x*.14;
      float gathered=fract(seed*3.41+step(0.,clothX)*.381);
      float border=width*(.47-.179*gathered);
      float cloth=smoothstep(border-aa,border+aa,abs(clothX));
      float fold=.68+.206*cos(clothX*34.)+.087*cos(clothX*68.+.58);
      vec3 fabric=mix(vec3(.43,.69,.72),vec3(.93,.8,.57),seed);
      material=mix(material,fabric*fold,cloth);
      lamp*=1.-cloth;
    }
    vec2 jamb=min(vPane,1.-vPane)*vOpening.xy;
    float reveal=.57+.43*smoothstep(.0,.104,min(jamb.x,jamb.y));
    vec3 day=vec3(.214,.253,.285)*uPhase.z*(1.-.39*uPhase.w);
    vec3 ambient=day+vec3(.008,.014,.024);
    return reveal*(material*(ambient+lamps)+lamps*lamp*2.65);
  }
`;

// Share existing sky and panorama reflections. The local material loader
// sets uReady only on the HD offline tier and clears it on a downgrade.
export const interiorLight = `
  float recessed=1.;
  float transmission=0.;
  vec3 lamps=vec3(0.);
  if(uLighting.x>0.){
    float level=vRoom;
    if(level<0.) {
      float windowLight=textureLod(uNoise,(floor(wall/vec2(3.55,3.68))+.5)/128.,0.).r;
      level=smoothstep(.47,.75,windowLight);
    }
    lamps=roomLight(level,1.,fresnel)*uLighting.x;
  }
  // The short returns on a shared glass box are perpendicular to its
  // entrance. Keep their reflections, never stretch the hall around a corner.
  bool frontPane=vOpening.z<4. || abs(vPaneAxis>1.5?face.x:face.z)>.94;
  if(vPaneAxis>.5 && frontPane && nearField>0.) {
    // Packed spans (0.1875 m steps) and heights (0.15 m steps) of the
    // teaching blocks. Medium reuses the analytic room. No extra pass
    // or texture allocation, and the far facade fades back to glass.
    float distanceToPane=length(vViewPosition);
    bool teachingPane=vOpening.x>=3.9 && vOpening.x<=6.01 &&
      vOpening.y>1.89 && vOpening.y<2.33 && vCampus.y<18.4 &&
      vCampus.x>198. && vCampus.x<480. && vCampus.z>443. && vCampus.z<551.;
    bool hd=uSeason.w>1.5 && uReady>.5;
    if(hd || (teachingPane && distanceToPane<23.)) {
      float detail=hd?nearField:1.-smoothstep(12.,23.,distanceToPane);
      transmission=detail*(1.-fresnel)*.92;
      diffuseColor.rgb*=1.-transmission;
      vec3 inside=vec3(0.);
      float coverage=0.;
      if(hd && uRoomScreen.z>.5 && distanceToPane<16.){
        vec4 room=textureLod(uRoomView,gl_FragCoord.xy*uRoomScreen.xy,0.);
        float planeDistance=dot(toEye,face)*distanceToPane;
        if(room.a>0. && abs(24.*room.a-planeDistance)<.46){
          coverage=1.-smoothstep(11.,16.,distanceToPane);
          vec3 sun=vec3(.454,.467,.511)*uPhase.z*(1.-.32*uPhase.w);
          float bulb=smoothstep(.90,.995,room.r);
          inside=room.rgb*(sun+vec3(.011,.019,.034)+1.82*lamps)+lamps*bulb*3.1;
        }
      }
      if(coverage<1.)inside=mix(interiorView(toEye,face,lamps,distanceToPane),inside,coverage);
      totalEmissiveRadiance+=transmission*inside;
    } else if(uSeason.w>1.5) {
      recessed=mix(1.,windowDepth(toEye,face),nearField*(1.-fresnel));
      diffuseColor.rgb*=mix(1.,recessed,.56);
    }
  }
  totalEmissiveRadiance+=lamps*(recessed-transmission);
`;
