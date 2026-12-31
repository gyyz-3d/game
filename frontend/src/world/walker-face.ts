import { MathUtils, type Vector4 } from "three";

// One clock across changes of detail, outfit or pose. Faster downstroke,
// a brief hold and a slower release. A greeting lifts the cheeks and brow.
export function expression(out: Vector4, time: number, wave: number) {
  const cycle = time % 11.9;
  const since = cycle - (cycle >= 8.81 ? 8.81 : cycle >= 5.43 ? 5.43 : 2.04);
  const ease = MathUtils.smoothstep;
  const blink = ease(since, 0, .071) * (1 - ease(since, .096, .216));
  const hello = ease(wave, 0, .21) * (1 - ease(wave, 1.18, 1.82));
  const glance = Math.sin(time * 1.21) + .44 * Math.sin(time * 2.2);
  const gaze = 2.1 * MathUtils.clamp(3 * glance, -1, 1) * (1 - hello);
  const smile = .13 + .12 * Math.sin(time * 1.78) + .75 * hello;
  out.set(gaze, smile, blink, hello * (.63 + .37 * Math.sin(wave * 14)));
}

// Curves in millimetres on the undeformed head. The upper lid clips the
// circular iris as it travels, leaving a single tapered line at full blink.
// Share the same portrait between the curved source mesh and the light rig.
export const portrait = `
  uniform vec4 uExpression, uGesture;
  uniform float uReading;
  float inkStroke(float distanceToEdge, float aa) {
    return 1.-smoothstep(-aa,aa,distanceToEdge);
  }
  vec3 portrait(vec3 skin,vec2 q,float aa){
    float smile=uExpression.y;
    float closed=uExpression.z;
    float talk=uExpression.w;
    float up=uGesture.x, alert=uGesture.y;
    float closeUp=1.-smoothstep(1.4,3.7,aa);
    vec2 cheek=vec2(abs(q.x)-56.,q.y+24.-3.*smile)/vec2(18.,10.);
    skin=mix(skin,skin*vec3(1.11,.52,.66),(.58+.32*smile)*exp(-dot(cheek,cheek)));
    vec2 nose=vec2(q.x,q.y+34.)/vec2(8.,4.);
    skin=mix(skin,skin*vec3(.76,.53,.44),.56*exp(-dot(nose,nose)));

    vec2 tip=(nose-vec2(.17,1.65))*vec2(1.65,1.26);
    skin+=closeUp*vec3(.098,.058,.044)*exp(-dot(tip,tip));

    vec3 ink=vec3(.024,.012,.019);
    float u=(abs(q.x)-36.)/21.;
    float arch=max(0.,1.-u*u)*(.98+.43*u*u);
    float base=-1.+1.7*u;
    float low=base+(-11.2+5.6*smile)*arch;
    float high=base+(14.4-2.4*smile-3.1*uReading+.49*up+2.4*alert)*arch;
    float shut=base+(-3.+6.*smile)*arch;
    float lid=mix(high,shut,closed);
    float lower=mix(low,shut,closed);
    float border=(abs(u)-1.)*21.;
    float white=max(border,max(q.y-lid,lower-q.y));
    vec2 eye=vec2(q.x-sign(q.x)*35.-uExpression.x,q.y-1.6+5.2*uReading-up);
    float d=length(eye*vec2(1.04,.91));
    vec3 sclera=mix(vec3(.94,.89,.8),vec3(.54,.45,.41),smoothstep(-8.,0.,q.y-lid));
    vec3 amber=mix(vec3(.42,.159,.045),ink,smoothstep(-11.,5.,eye.y));
    // Warm reflected crescent under the pupil, cool shadow under the lid.
    float crescent=inkStroke(abs(d-10.5)-1.2,aa)*smoothstep(3.,10.,-eye.y);
    amber+=vec3(.32,.21,.076)*crescent*closeUp;
    amber=mix(amber,ink,inkStroke(d-8.4,aa));
    amber=mix(amber,ink,smoothstep(11.1,14.,d));
    vec3 iris=mix(sclera,amber,inkStroke(d-14.7,aa));
    float light=inkStroke(length(eye-vec2(4.7,4.8))-3.8,aa);
    float sparkle=inkStroke(length(eye+vec2(5.6,5.1))-1.75,aa);
    iris=mix(iris,vec3(1.27,1.25,1.18),max(light,.75*sparkle));
    skin=mix(skin,iris,inkStroke(white,aa)*(1.-closed*closed));
    float lash=max(border-.9,abs(q.y-lid)-.94-1.48*arch-.39*u);
    float flick=max(abs(u-1.06)*21.-3.1,abs(q.y-1.3-(u-1.)*17.)-1.17);
    float waterline=max(abs(u-.65)*21.-6.7,abs(q.y-lower)-.79);
    skin=mix(skin,ink,.46*inkStroke(waterline,aa)*closeUp*(1.-closed));
    skin=mix(skin,ink,inkStroke(min(lash,flick),aa));
    float brow=25.+4.8*(1.-u*u)+3.8*smile+1.6*sign(q.x)*smile-1.6*u;
    brow+=4.*alert+up*.33-1.95*closed;
    float browLine=max(border-.4,abs(q.y-brow)-.85-1.83*arch+.45*u);
    skin=mix(skin,vec3(.065,.031,.03),inkStroke(browLine,aa));

    float t=q.x/(17.+4.2*smile);
    float lip=-55.+(4.5+2.5*smile)*t*t+.65*t;
    float open=9.3*talk*max(0.,1.-t*t);
    vec2 chin=vec2(q.x/10.,(q.y-lip+open+5.)*.47);
    skin+=closeUp*vec3(.094,.052,.047)*exp(-dot(chin,chin));
    float mouth=length(vec2(max(0.,(abs(t)-1.)*18.),q.y-lip+.42*open))-1.8-.58*open;
    vec3 colour=mix(vec3(.17,.035,.035),vec3(.62,.15,.13),smoothstep(2.,6.,lip-q.y));
    float tooth=inkStroke(abs(q.y-lip+.5)-1.6,aa)*smoothstep(3.,7.5,open);
    colour=mix(colour,vec3(.95,.87,.8),.87*tooth);
    return mix(skin,colour,inkStroke(mouth,aa));
  }
`;
