// R retains the campus grain. The other byte of the same mipmapped tile
// carries alternating leaflets. All cones and leafy domes share this page.
export function paintSpray(data: Uint8Array) {
  function leaf(
    x: number,
    y: number,
    a: number,
    span: number,
    width: number,
    light: number,
  ) {
    const dx = Math.cos(a), dy = Math.sin(a), radius = Math.ceil(span);
    for (
      let j = Math.max(0, Math.floor(y) - radius);
      j <= Math.min(127, y + radius);
      j++
    ) {
      for (
        let i = Math.max(0, Math.floor(x) - radius);
        i <= Math.min(127, x + radius);
        i++
      ) {
        const u = ((i - x) * dx + (j - y) * dy) / span;
        const v = ((i - x) * dy - (j - y) * dx) / width;
        if (u * u + Math.abs(v) > 1) continue;
        data[(j * 128 + i) * 2 + 1] = light + 23 * u + 20 * v;
      }
    }
  }
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, reach = 41 + 6 * Math.cos(i * 17);
    const dx = Math.cos(a), dy = Math.sin(a);
    leaf(
      64 + dx * reach * .49,
      64 + dy * reach * .49,
      a,
      reach * .51,
      1.2,
      127,
    );
    for (let j = 0; j < 10; j++) {
      const sign = j % 2 ? 1 : -1, t = (j + .7) / 10;
      const heading = a + sign * (.95 + .38 * Math.sin(i + j * 7));
      const len = 7.2 + 1.3 * Math.sin(i * 31 + j * 17);
      leaf(
        64 + dx * reach * t + len * .86 * Math.cos(heading),
        64 + dy * reach * t + len * .86 * Math.sin(heading),
        heading,
        len,
        len * .42,
        166 + 53 * Math.cos(i * 7 + j),
      );
    }
  }
}

// Compact the original opaque GLB core near the observer. The CPU encodes
// offsets towards the centre in 32 mm units, so quantised node scales stay untouched.
export const trim = `
  if(leaf.y>0.&&uModels>0.){
    vec3 inward=(leaf.yzw-128.)*.032;
    vec3 eye=(modelMatrix*vec4(position,1.)).xyz-cameraPosition;
    float nearTree=1.-smoothstep(8.,13.,length(eye+inward));
    // Leave low hedges in contact with the ground.
    if(inward.y>0.) inward.y*=smoothstep(.03,.63,eye.y+cameraPosition.y);
    transformed+=inward*nearTree*.55/vec3(length(place[0].xyz),length(place[1].xyz),length(place[2].xyz));
  }
`;

export const twigs = `
  if(vCoverage>=0.&&vCoverage<1.5){
    float leaf=texture2D(uNoise,vLobeUV,-.32).g;
    diffuseColor.rgb*=.16+1.8*leaf;
    diffuseColor.a=smoothstep(.08,.44,leaf)*smoothstep(.013,.17,vCoverage);
  }else if(vCoverage< -1.5){
    float knots=texture2D(uNoise,vLobeUV*vec2(.38,.77)).r;
    float bark=texture2D(uNoise,vLobeUV*vec2(2.,.19)+knots*.062).r;
    diffuseColor.rgb*=vec3(.91,.92,.97)*(1.+knots*.21+bark*.33-.285);
  }
`;

export const bark = `
  if(nearField>0.) {
    vec2 wood=vec2(dot(p.xz,vec2(.87,.64)),p.y);
    float bend=texture2D(uNoise,wood*.047).r;
    float fibre=texture2D(uNoise,wood*vec2(.55,.036)+bend*.05).r;
    diffuseColor.rgb*=1.+nearField*(bend*.19+fibre*.82-.45);
  }
`;
