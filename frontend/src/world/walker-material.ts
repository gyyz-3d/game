import {
  Color,
  DoubleSide,
  type Matrix4,
  MeshLambertMaterial,
  type Texture,
  type Vector4,
} from "three";

// The four main colours, skin tone and schoolbag colour are sampled from the
// 4.2 wardrobe. The first two rows belong to the playable students. The rest
// are the five casual outfits worn by people in the grounds.
const colours = [
  [0xd52438, 0xfffefa, 0xffc32c, 0xbe1b32, 0xe0a27c, 0x304d69],
  [0xd72b38, 0xfffefa, 0xffc32c, 0xbd2339, 0xf1bd97, 0xb86974],
  [0x6e829f, 0xe6decc, 0x353939, 0x715951, 0xe6ad77, 0x564c41],
  [0x2e4f69, 0xe6decc, 0x353939, 0x967251, 0xe9b78c, 0x885035],
  [0xa5bbd1, 0xf9fbff, 0xeeeeeb, 0xbe1c34, 0xebb99b, 0x325372],
  [0x635d5f, 0xfffefa, 0xc9bcb9, 0xc3182d, 0xd89e7f, 0xb86974],
  [0xe3d7bc, 0xf9f5eb, 0xe6e8e9, 0x8ca9be, 0xf0bf9d, 0xb86974],
].map((row) => row.map((hex) => new Color(hex)));

export function fabric(
  bones: Matrix4[],
  movement: Vector4,
  appearance: Vector4,
  thread: Texture,
) {
  const material = new MeshLambertMaterial({
    vertexColors: true,
    side: DoubleSide,
  });
  const dye = { value: colours[0] };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uBones: { value: bones },
      uMotion: { value: movement },
      uLook: { value: appearance },
      uThread: { value: thread },
      uColours: dye,
    });
    shader.vertexShader = `
    uniform mat4 uBones[14];
    uniform vec4 uMotion, uLook;
    uniform vec3 uColours[6];
    varying vec3 vEmbroidery;
   ` + shader.vertexShader.replace(
      "#include <beginnormal_vertex>",
      `
    #include <beginnormal_vertex>
    int joint=int(uv.x), kind=int(uv.y)/8, layer=int(uv.y)%8;
    mat4 segment=uBones[joint];
    objectNormal=mat3(segment)*objectNormal;
    if(layer>0) {
      float ref=layer==1?.324:layer==2?.997:layer==3?.744:layer==4?.306:layer==5?.68:.299;
      float tone=dot(pow(vColor.rgb,vec3(1./2.2)),vec3(.25,.60,.15));
      vColor.rgb=uColours[layer-1]*pow(clamp(tone/ref,.45,1.24),2.2);
      if(layer==5&&joint==2){
        vec2 cheek=vec2(abs(position.x)-.048,position.y-1.591)*vec2(47.55,59.9);
        vColor.rgb+=vec3(.082,-.031,-.026)*exp(-dot(cheek,cheek));
      }
      if(layer<=4&&position.y>.68&&position.y<1.45){
        float fold=1.-smoothstep(.017,.091,abs(position.y-.92))+.426*(1.-smoothstep(.069,.167,abs(position.y-1.164)));
        vColor.rgb*=1.-.122*fold*(1.+sin(131.*position.y+24.*position.x+2.29*sin(position.y*31.-position.z*27.)));
      }
    }
    vEmbroidery=kind==5?vec3(position.xy,position.z<0.?(uLook.y==3.?4.:2.):1.):vec3(0.);
    if(kind==10)vColor.rgb*=2.6;
    if(kind==11)vColor.rgb*=vec3(.66,1.25,2.56);
   `,
    ).replace(
      "#include <begin_vertex>",
      `
    #include <begin_vertex>
    if(kind==7){
      transformed.y=mix(position.y,1.6144+(abs(position.x)-.0354)*.057,uMotion.z*.94);
      transformed.z-=uMotion.z*.0014;
    }
    if(kind==8)transformed.y+=uMotion.w*(.0018*min(1.,abs(position.x)*45.)-.0037*(1.-smoothstep(1.549,1.556,position.y)));
    if(kind==2&&position.z>.127){
      float end=clamp((1.673-position.y)*3.23,0.,1.)*smoothstep(.127,.217,position.z);
      transformed.x+=end*(.0082*sin(uMotion.x*2.8+position.y*4.2)+uMotion.y*.071);
      transformed.z+=end*end*abs(uMotion.y)*.075;
      transformed.y+=end*abs(uMotion.y)*.031;
    }
    if(kind==11){
      float wave=sin(uMotion.x*58.+sign(position.x)*1.87+position.y*5.);
      float fall=.809-position.y;
      transformed.y=.809-fall*(.69+uLook.z*1.3+.13*wave);
      transformed.z+=fall*(.147+.25*uLook.z);
      transformed.x+=fall*.029*wave;
    }
    transformed=(segment*vec4(transformed,1.)).xyz;
    if((kind==2&&uLook.x<.5)||(kind==3&&uLook.x>.5))transformed=vec3(0.);
   `,
    );
    shader.fragmentShader = `
    uniform sampler2D uThread;
    varying vec3 vEmbroidery;
   ` + shader.fragmentShader.replace(
      "#include <color_fragment>",
      `
    #include <color_fragment>
    if(vEmbroidery.z>.5){
      vec2 p=vEmbroidery.xy;
      if(vEmbroidery.z>3.5) {
        float inset=.146+.042*smoothstep(.91,1.214,p.y);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.60,.009,.025),smoothstep(inset-.002,inset+.003,abs(p.x))*(1.-smoothstep(1.2,1.345,p.y)));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.553,.019),smoothstep(.104,.181,abs(p.x))*smoothstep(1.392,1.435,p.y));
      }
      bool front=vEmbroidery.z>1.5;
      vec2 uv=front ? vec2(-.092-p.x,1.341-p.y)/.067+.5 : vec2(p.x,1.337-p.y)/vec2(.322,.076)+.5;
      if(all(greaterThan(uv,vec2(.015)))&&all(lessThan(uv,vec2(.985)))){
        vec4 stitch=texture2D(uThread,front?uv*vec2(.25,.5)+vec2(0.,.5):uv*vec2(1.,.5));
        diffuseColor.rgb=mix(diffuseColor.rgb,stitch.rgb,stitch.a);
      }
    }
   `,
    );
  };
  return {
    material,
    tint: (outfit: number, girl: boolean) => {
      dye.value = colours[outfit > 3 ? outfit - 2 : Number(girl)];
    },
  };
}
