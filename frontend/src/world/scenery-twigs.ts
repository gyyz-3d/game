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
  for (let i = 0; i < 12; i++) {
    const left = i % 2 ? 1 : -1;
    const a = Math.PI * .5 + left * (1.23 - .059 * i + .21 * Math.sin(4.3 * i));
    const reach = 42 + 8 * Math.sin(i * 4.1) - i * .96;
    const x = Math.cos(a), y = Math.sin(a);
    const stem = 18 + i * 6.48;
    blade(64 + x * reach * .5, stem + y * reach * .5, a, reach * .54, .96, 138);
    for (let j = 0; j < 12; j++) {
      const side = j % 2 ? 1 : -1, t = (j + 1.56) / 13;
      const heading = a + side * (1.32 - .62 * t + .26 * Math.sin(i + j * 7));
      const r = 6.9 + 1.71 * Math.sin(4.67 * i + j * 15) - t * .6;
      blade(
        64 + x * reach * t + r * .87 * Math.cos(heading),
        stem + y * reach * t + r * .87 * Math.sin(heading),
        heading,
        r,
        r * .46,
        151 + 41 * Math.cos(i * 7 + j) + 30 * t,
      );
    }
  }
}

// Packed offsets point inward in 32 mm steps. The high bits of the first
// byte carry the crown size or maple tip flag. Keep the opaque core visible
// where the corresponding instance batch ends.
export const trim = `
  if(leaf.y>0.){
    float size=floor(kind/16.);
    kind-=size*16.;
    if(uModels>0.){
      vec3 inward=(leaf.yzw-128.)*.032;
      vec3 eye=(modelMatrix*vec4(position,1.)).xyz-cameraPosition;
      float distanceToCrown=length(eye+inward);
      float hd=step(1.5,uModels);
      float range=size>2.5?mix(62.,78.,hd):(size>1.5?mix(41.,60.,hd):12.);
      float nearTree=1.-smoothstep(range*.42,range,distanceToCrown);
      float close=hd*(1.-smoothstep(12.,20.,distanceToCrown));
      float shrink=mix(.66,.96,close)*nearTree;
      if(size>3.5) {
        shrink=hd*(1.-smoothstep(10.,13.,distanceToCrown));
      } else if(inward.y>0.) {
        inward.y*=smoothstep(.03,.63,eye.y+cameraPosition.y);
      }
      transformed+=inward*shrink/vec3(length(place[0].xyz),length(place[1].xyz),length(place[2].xyz));
    }
  }
`;
export const twigs = `
  if(vCoverage>1.5){
    float tile=floor(vCoverage-1.5);
    vec2 sheet=(vLobeUV+vec2(mod(tile,2.),floor(tile*.5)))*.5;
    vec2 spray=texture2D(uSprigs,sheet,-.45).rg;
    float lod=smoothstep(.017,.077,length(fwidth(sheet)));
    diffuseColor.a=smoothstep(.25,.59,spray.y+lod*.11);
    diffuseColor.rgb*=vec3(.99,1.02,.91)*(.16+1.26*spray.x+.13*lod);
  }else if(vCoverage>=0.){
    float leaf=texture2D(uNoise,vLobeUV,-.63).g;
    float lod=smoothstep(.021,.118,length(fwidth(vLobeUV)));
    diffuseColor.rgb*=vec3(.97,1.07,.85)*(.29+1.21*leaf+.217*lod);
    diffuseColor.a=smoothstep(.156,.48,leaf+.157*lod)*smoothstep(.015,.18,vCoverage);
  }else if(vCoverage< -1.5){
    vec2 uv=vLobeUV;
    float branch=step(vCoverage,-2.5);
    uv.x*=mix(1.,.54,branch);
    float bend=texture2D(uNoise,uv*vec2(.147,.071)).r;
    uv.x+=bend*.019;
    float scales=texture2D(uNoise,uv*vec2(.54,.27)).r;
    float grain=texture2D(uNoise,uv*vec2(1.69,.32)+scales*.018).r;
    float grooves=smoothstep(.46,.81,grain*.76+scales*.24);
    float moss=smoothstep(.49,.85,bend)*(.81+scales*.34);
    diffuseColor.rgb*=mix(vec3(1.),vec3(.76,.88,.62),moss*.46);
    diffuseColor.rgb*=mix(1.,1.22+grain*.17-scales*.24-.51*grooves,.52+.48*branch);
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
