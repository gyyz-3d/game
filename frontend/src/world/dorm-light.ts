// Mirror each side of the aisle into desk-local metres. Only the nearest
// luminaire can reach a fragment. Cut off against the shelf back, end panels
// and bunk, so neither the next desk nor the hall catches the light.
export const dormFragment = `
  float evening = roomSchedule.x;
  float studyTime = roomSchedule.y;
  outgoingLight *= mix(vec3(1.), mix(vec3(.32,.44,.68),vec3(.67,.71,.86),studyTime),evening);
  float bay = abs(roomPoint.x)-2.309;
  float row = clamp(floor((-roomPoint.z-.376)/2.098),0.,2.);
  float side = sign(roomPoint.x*bay);
  vec3 desk = vec3(1.779-abs(bay), roomPoint.y, (roomPoint.z+1.425+row*2.098)*side);
  if (desk.x>-.388 && desk.x<.88 && desk.y>.38 && desk.y<1.795 && desk.z>-.95 && desk.z<.4) {
    vec3 delta = desk-vec3(.07,1.253,.010);
    float enabled = fract(.27*row+.31*side+.42*sign(bay));
    float power = evening*smoothstep(.18*enabled,.64+.35*enabled,studyTime);
    vec3 n = normal*mat3(viewMatrix)*vec3(-side,1.,side);
    float r = length(delta.xz);
    float edge = max(.02,-delta.y*.89);
    float cone = 1.-smoothstep(.071+edge*.42,.18+edge,r);
    float incidence = max(0.,dot(-delta,n)/max(.01,length(delta)));
    float glow = 1./(1.+6.*dot(delta,delta));
    float falloff = (.22+2.6*incidence*cone*step(delta.y,.0))*glow;
    float led = (1.-smoothstep(.071,.08,r))*(1.-smoothstep(.007,.011,abs(delta.y)));
    outgoingLight += power*mix(vec3(1.15,.62,.25),vec3(1.,.84,.56),enabled)*
      (diffuseColor.rgb*falloff+vec3(1.65*led));
  }
`;
