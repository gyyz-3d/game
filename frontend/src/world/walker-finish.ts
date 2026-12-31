// Surface IDs in the actor's unposed coordinates. The same material handles
// the eight faces and outfits as well as the animated flying pack.
export const tailoring = `
  vFinish=vec4(position,0.);
  vFold=0.;
  if(joint==2){
    if(layer==5) {
      vFinish.w=1.;
      vColor.rgb=mix(vColor.rgb,uColours[4],.68);
    } else if(kind==2 || kind==3 || (kind==0 && vColor.r<.066)){
      vFinish.w=2.;
      vColor.rgb*=vec3(1.55,1.31,1.4);
      if(uLook.w>0.) vColor.rgb*=vec3(1.72,1.19,.99);
      if(uLook.w<0.) vColor.rgb*=vec3(.82,.95,1.19);
    }
  } else if(kind==0 || kind==5){
    if(joint==5 || joint==8) vFinish.w=9.;
    else if(layer==5) vFinish.w=8.;
    else if(layer>0 && layer<5) vFinish.w=joint<=1?5.:joint<9?7.:6.;
  }
`;

export const silhouette = `
  if(joint==2){
    // Soften the nose bridge. Keep the eye plane clear of glasses.
    if(layer==5) transformed.z+=.42*max(0.,-position.z-.117);
    if(kind==3){
      float wave=smoothstep(1.59,1.73,position.y);
      float fringe=smoothstep(.03,.11,-position.z);
      transformed.z+=.018*fringe;
      transformed.x+=.018*wave;
      transformed.y+=.014*fringe;
      transformed.y+=wave*(.013*sin(39.*position.x-7.*position.z)+.007);
    }
    // A second short cut lifts the fringe and sweeps it to the other side.
    if(abs(uLook.w)>2.5 && vFinish.w==2.) {
      float lift=smoothstep(1.626,1.72,position.y);
      transformed.x-=.026*lift;
      transformed.y+=lift*(.011+.008*sin(67.*position.x+14.*position.z));
    }
    // Round the jaw and keep the tip of the ponytail at backpack height.
    float crown=smoothstep(1.42,1.53,position.y);
    transformed.x*=1.+crown*(.244+.058*exp(-pow(abs(position.y-1.576)*23.,2.)));
    transformed.y+=.136*(position.y-1.50)*crown;
    transformed.z*=1.+.116*crown;
  } else if(joint==1 && (kind==0 || kind==5 || kind==12) && layer!=5) {
    if(kind==12 && uLook.y>3.) transformed=vec3(0.);
    float waist=1.-smoothstep(.03,.25,abs(position.y-1.073));
    float ease=1.-smoothstep(.902,1.016,position.y);
    vec2 width=vec2(1.)-vec2(.064,.038)*waist+vec2(.070,.049)*ease;
    transformed.xz*=width;
    objectNormal.xz/=width;
    if(uLook.y<=3.){
      // Compress the fabric against the elastic, leaving the zip straight.
      float gather=smoothstep(.01,.11,abs(position.x))*
        (1.-smoothstep(.028,.17,abs(position.y-.948)));
      float corner=sin(position.x*53.+position.z*35.+position.y*18.);
      transformed.z+=.007*gather*corner;
      transformed.x+=.006*gather*corner;
      transformed.y+=.009*gather*sin(25.*position.x-12.*position.z);
      // Dip the collar near the throat and roll the tabs over the shoulders.
      if(position.y>1.39 && (kind==12 || (kind==0 && layer>0))){
        float roll=smoothstep(.09,.13,-position.z);
        transformed.y-=.009*roll*(1.-smoothstep(.012,.1,abs(position.x)));
      }
    }
    // The quilted jacket is thicker than the shared red collar tabs.
    if(uLook.y==2. && kind==5 && layer==2 && position.z<0.){
      transformed.z+=.012*smoothstep(1.38,1.426,position.y);
    }
  } else if(joint>=9 && joint<=12 && kind==0) {
    if(layer!=5 && uLook.y<=3.){
      float elbow=1.-smoothstep(.01,.142,abs(position.y-1.075));
      int arm=joint<11?9:11;
      vFold=jointFold(arm)*elbow*smoothstep(-.045,.055,-position.z);
      float tuck=sin((position.y-1.079)*114.+abs(position.x)*23.);
      transformed.z+=.0055*vFold*tuck;
      objectNormal.y-=.26*vFold*cos((position.y-1.079)*114.+abs(position.x)*23.);
      transformed.x+=elbow*.005*sin(position.y*67.+position.z*29.);
      transformed.z*=1.+elbow*.057*sin(position.y*89.+position.x*34.);
      // Ease the top edge of the sleeve into the shoulder line.
      float cap=smoothstep(1.388,1.449,position.y);
      transformed.y-=cap*(.014+.26*(abs(position.x)-.19));
    }
    float palm=1.-smoothstep(.75,.83,position.y);
    float axis=sign(position.x)*.259;
    float width=mix(mix(.918,1.,1.-smoothstep(.82,.94,position.y)),1.085,palm);
    transformed.x=mix(axis,transformed.x,width);
    transformed.z*=width;
  }
`;

// All pattern coordinates travel with the bone. Filter the small stitches
// and the diagonal weave by their projected size to keep distant NPCs quiet.
export const finish = `
  vec3 p=vFinish.xyz;
  int zone=int(vFinish.w+.5);
  float facing=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
  float edge=pow(1.-facing,2.6);
  float closeDetail=1.-smoothstep(.8,4.4,length(vViewPosition));
  vec2 footprint=fwidth(p.xy);
  if(zone==1 || zone==8){
    // Warm reflected light on the shadowed side, with a cooler sky edge.
    outgoingLight=mix(outgoingLight,diffuseColor.rgb,.28);
    outgoingLight+=edge*vec3(.125,.052,.028);
    if(zone==1 && p.z<-.05){
      vec2 q=(p.xy-vec2(0.,1.615))*1000.;
      float aa=clamp(550.*max(footprint.x,footprint.y),.55,4.);
      outgoingLight=portrait(outgoingLight,q,aa);
    }
    if(zone==8){
      float fingers=(1.-smoothstep(.705,.744,p.y))*smoothstep(.206,.235,abs(p.x));
      outgoingLight*=1.-.17*fingers*(1.-facing);
    }
  } else if(zone==2){
    float arc=p.y+.32*abs(p.x)+.22*p.z+.009*sin(53.*p.x-21.*p.z);
    float gloss=exp(-pow(abs(arc-1.745)*46.,2.));
    // Sweep the sheen with the fringe, then curve it down at the temples.
    float flow=p.x+.19*p.z+.038*sin(11.*(p.y-1.61)+4.*p.z);
    float lock=.5+.5*sin(307.*flow+8.*sin(flow*48.));
    float glint=exp(-pow(abs(arc-1.755-.004*lock)*163.,2.));
    outgoingLight+=vec3(.072,.051,.055)*gloss*(.68+.32*lock*closeDetail);
    outgoingLight+=vec3(.069,.043,.049)*glint*lock*closeDetail;
    outgoingLight+=edge*vec3(.041,.031,.046);
  } else if(zone>=5 && zone<=7) {
    float y=p.y;
    float crease=zone==5 ? 1.-smoothstep(.02,.20,abs(y-.981)) :
      zone==6 ? 1.-smoothstep(.04,.158,abs(y-1.066)) :
      1.-smoothstep(.012,.13,min(abs(y-.489),abs(y-.187)));
    float crossSeam=abs(p.x)+.5*p.z;
    // Directional tucks originate at the pocket or the bend of a joint.
    // Each crease has a shaded valley and a small lit edge.
    float warp=1.-smoothstep(.0008,.0035,max(footprint.x,footprint.y));
    float folds;
    if(zone==5){
      float side=abs(p.x);
      float rake=side-.14+.16*p.z;
      float a=y-.984-.5*rake-1.74*rake*rake-.1*p.x;
      float b=y-1.057+.43*rake+.09*p.x;
      folds=(exp(-abs(a-.011)*71.)*.19-exp(-abs(a)*108.)*.39)
        *smoothstep(.014,.104,side);
      folds+=(exp(-abs(b+.01)*84.)*.12-exp(-abs(b)*125.)*.25)
        *(1.-smoothstep(.018,.086,abs(rake)));
      if(uLook.y==2.){
        // Inset quilting across the winter shell.
        float seam=abs(fract((y-.967+.06*side)/.074+.5)-.5);
        folds=0.;
        outgoingLight*=1.-.23*(1.-smoothstep(.004,.085,seam))*
          smoothstep(.894,.927,y)*(1.-smoothstep(1.233,1.262,y));
      }
      if(uLook.y<=3.){
        float raglan=abs(side-.115-.46*(1.46-y));
        float panel=smoothstep(1.258,1.318,y)*(1.-smoothstep(1.412,1.47,y));
        outgoingLight*=1.-.22*panel*(1.-smoothstep(.001,.005,raglan));
        float welt=abs(raglan-.007);
        outgoingLight+=vec3(.075,.063,.052)*panel*closeDetail*(1.-smoothstep(.001,.003,welt));
        float roll=smoothstep(1.37,1.418,y)*smoothstep(.066,.124,-p.z);
        outgoingLight*=1.-.23*roll;
        if(uLook.y<3. && p.z<-.115){
          float zipper=(1.-smoothstep(.003,.009,side))*smoothstep(.884,.91,y);
          outgoingLight*=1.-.28*zipper;
          outgoingLight+=vec3(.092,.066,.056)*zipper*warp*(.5+.5*sin(y*746.));
        }
      }
    }else{
      float t=zone==6 ? y-1.064 : (y>.33?y-.49:y-.179);
      float a=t+.38*p.z-.16*(abs(p.x)-(zone==6?.259:.098));
      float b=t-.54*p.z+.07*p.x-.027;
      folds=.13*exp(-abs(a-.012)*71.)-.32*exp(-abs(a)*95.)-.23*exp(-abs(b)*112.);
    }
    float weave=sin(1870.*(p.x+p.z*.66)+1075.*y)*sin(1280.*y);
    // Folds bunch on the inside of a bent limb. The shadow rolls from
    // a broad valley to a narrow highlight as the joint closes.
    float pleat=sin(113.*y+28.*abs(p.x)+13.*p.z);
    float rolled=pleat*(.14+.065*pleat)*vFold*closeDetail;
    outgoingLight*=1.+crease*folds*(.83+.94*vFold)+rolled+.031*weave*warp;
    // Narrow ribbing on the jacket hem and cuffs.
    float band=zone==5 ? abs(y-.885) : zone==6 ? abs(y-.804) : abs(y-.128);
    float rib=1.-smoothstep(.008,.015,band);
    outgoingLight*=1.-.14*rib*(.6+.4*sin(770.*crossSeam)*closeDetail);
    outgoingLight+=edge*(.068*diffuseColor.rgb+vec3(.048,.032,.04));
  } else if(zone==9){
    float rubber=1.-smoothstep(.037,.045,p.y);
    float sole=1.-smoothstep(.01,.023,p.y);
    outgoingLight*=1.-rubber*.22-sole*.44;
    outgoingLight+=edge*vec3(.065,.056,.045);
  }
  // Preserve colour separation in white panels in direct campus light.
  vec3 excess=max(outgoingLight-.7,vec3(0.));
  outgoingLight+=excess/(1.+3.25*excess)-excess;
`;

// The elbow and knee axes are common to both sides of each joint. Interpolate
// the centreline, but transport the section in an orthonormal frame. Plain
// matrix blending loses more than half the knee thickness during a sprint.
export const bends = `
  float jointFold(int parentIndex){
    float aligned=dot(uBones[parentIndex][1].xyz,uBones[parentIndex+1][1].xyz);
    return 1.-smoothstep(-.42,.96,aligned);
  }
  mat4 bend(mat4 upper,mat4 lower,vec3 axis,float amount){
    vec3 along=normalize(mix(upper[1].xyz,lower[1].xyz,amount));
    vec3 across=mix(upper[0].xyz,lower[0].xyz,amount);
    vec3 depth=normalize(cross(across,along));
    mat3 frame=mat3(cross(along,depth),along,depth);
    vec3 centre=mix((upper*vec4(axis,1.)).xyz,(lower*vec4(axis,1.)).xyz,amount);
    mat4 pose=mat4(frame);
    pose[3]=vec4(centre-frame*axis,1.);
    return pose;
  }
  mat4 blendPose(mat4 a,mat4 b,float weight) {
    return a*(1.-weight)+b*weight;
  }
`;

export const skinning = `
  float y=position.y;
  if(joint>=9 && joint<=12 && y>.91){
    int arm=joint<11?9:11;
    if(y<1.22){
      segment=bend(uBones[arm],uBones[arm+1],vec3(sign(position.x)*.256,y,0.),
        1.-smoothstep(.956,1.202,y));
    }else{
      // Anchor the inner sleeve cap to the yoke when waving or steering.
      float anchor=smoothstep(1.28,1.45,y)*(1.-.68*smoothstep(.167,.309,abs(position.x)));
      segment=blendPose(uBones[arm],uBones[1],anchor);
    }
  }
  bool trouser=joint==3||joint==4||joint==6||joint==7;
  if(trouser && y<.655){
    int leg=joint<6?3:6;
    if(y>.34){
      vFold=jointFold(leg)*smoothstep(-.05,.077,position.z)*
        (1.-smoothstep(.015,.135,abs(y-.499)));
      float ridge=(y-.499)*97.+17.*abs(position.x);
      transformed.z+=.006*vFold*sin(ridge);
      objectNormal.y-=.29*vFold*cos(ridge);
      segment=bend(uBones[leg],uBones[leg+1],vec3(sign(position.x)*.098,y,0.),
        1.-smoothstep(.349,.649,y));
    }else if(y<.19){
      segment=blendPose(segment,uBones[leg+2],.66*(1.-smoothstep(.082,.184,y)));
    }
  }
  bool jacket=joint==1 && (kind==5 || kind==0) && y<1.18;
  if((trouser && y>=.655) || jacket){
    // The shared inseam takes the mean of the thigh poses. Both halves of
    // the jacket follow the same field, with extra ease at a raised knee.
    float side=jacket?smoothstep(-.148,.148,position.x):smoothstep(-.081,.081,position.x);
    mat4 leg=blendPose(uBones[3],uBones[6],side);
    mat4 waist=blendPose(uBones[0],uBones[1],smoothstep(.919,1.15,y));
    float weight=1.-smoothstep(.733,1.002,y);
    if(jacket) weight*=.41;
    segment=blendPose(waist,leg,weight);
    if(jacket){
      float lift=dot(leg[1].xyz,uBones[0][2].xyz);
      float front=smoothstep(-.09,.152,-position.z);
      float tuck=smoothstep(.19,1.,lift)*front*(1.-smoothstep(.763,1.175,y));
      vFold=tuck;
      transformed.y+=tuck*(uLook.y==6.?.193:.118);
      transformed.z-=tuck*.013;
    }
  }
  mat3 frame=mat3(segment);
  if(jacket || trouser || (joint>=9 && joint<=12 && y>1.22)){
    // Cofactors are proportional to the inverse transpose, including when
    // the hip or shoulder weights introduce nonuniform scale.
    frame=mat3(cross(frame[1],frame[2]),cross(frame[2],frame[0]),cross(frame[0],frame[1]));
  }
  objectNormal=normalize(frame*objectNormal);
`;

// A single antialiased tape pattern in bind space follows the entire
// leg, even when the cuff or the knee rotates through a right angle.
export const tape = `
  if(abs(vFinish.w-7.)<.5 && uLook.y<=3.){
    vec3 leg=vFinish.xyz;
    float side=abs(leg.x);
    float h=leg.y;
    float z=abs(leg.z-.009*max(0.,1.-abs(h-.355)/.114)+.004*max(0.,1.-abs(h-.503)/.063));
    float aa=clamp(fwidth(z),.0007,.011);
    float gold=.038*smoothstep(.715,.90,h);
    float stripe=uLook.y==2.?abs(z-.013):abs(z-gold-.0005);
    float line=1.-smoothstep(.004-aa,.004+aa,stripe);
    float panel=uLook.y==2.?0.:1.-smoothstep(gold-aa,gold+aa,z);
    float band=1.-smoothstep(.004,.006,abs(h-.127));
    float edge=smoothstep(.12,.15,side)*smoothstep(.136,.146,h)*(1.-smoothstep(.875,.902,h));
    diffuseColor.rgb=mix(diffuseColor.rgb,uColours[2],edge*panel);
    diffuseColor.rgb=mix(diffuseColor.rgb,uColours[1],max(edge*line,band));
  }
`;
