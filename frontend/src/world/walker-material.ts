import { portrait } from "./walker-face";
import { presentPalm } from "./walker-trim";
import {
  bends,
  finish,
  silhouette,
  skinning,
  tailoring,
  tape,
} from "./walker-finish";
import {
  Color,
  DoubleSide,
  type Matrix4,
  MeshLambertMaterial,
  type Texture,
  Vector4,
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
  expression: Vector4,
  satchel?: number,
  reading = { value: 0 },
  gesture = new Vector4(0, 0, 0, 0),
) {
  const material = new MeshLambertMaterial({
    vertexColors: true,
    side: DoubleSide,
  });
  const bag = satchel === undefined ? undefined : new Color(satchel);
  const palettes = bag
    ? colours.map((row, index) => index < 2 ? [...row.slice(0, 5), bag] : row)
    : colours;
  const dye = { value: palettes[0] };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uBones: { value: bones },
      uMotion: { value: movement },
      uExpression: { value: expression },
      uReading: reading,
      uGesture: { value: gesture },
      uLook: { value: appearance },
      uThread: { value: thread },
      uColours: dye,
    });
    shader.vertexShader = `
    uniform mat4 uBones[14];
    uniform float uReading;
    uniform vec4 uMotion, uLook, uGesture;
    uniform vec3 uColours[6];
    varying vec3 vEmbroidery;
    varying vec4 vFinish;
    varying float vFold;
    ${bends}
   ` + shader.vertexShader.replace(
      "#include <beginnormal_vertex>",
      `
    #include <beginnormal_vertex>
    int joint=int(uv.x), kind=int(uv.y)/8, layer=int(uv.y)%8;
    mat4 segment=uBones[joint];
    vec3 transformed=position;
    if(layer>0) {
      float ref=layer==1?.324:layer==2?.997:layer==3?.744:layer==4?.306:layer==5?.68:.299;
      float tone=dot(pow(vColor.rgb,vec3(1./2.2)),vec3(.25,.60,.15));
      vColor.rgb=uColours[layer-1]*pow(clamp(tone/ref,.45,1.24),2.2);
    }
    ${tailoring}
    ${silhouette}
    ${presentPalm}
    ${skinning}
    vEmbroidery=kind==5?vec3(position.xy,position.z<0.?(uLook.y==3.?4.:2.):1.):vec3(0.);
    if(kind==10)vColor.rgb*=2.6;
    if(kind==11)vColor.rgb*=vec3(.66,1.25,2.56);
   `,
    ).replace(
      "#include <begin_vertex>",
      `
    if(kind==2&&position.z>.127){
      float end=clamp((1.673-position.y)*3.23,0.,1.)*smoothstep(.127,.217,position.z);
      transformed.x+=end*(.0082*sin(uMotion.x*2.8+position.y*4.2)+uMotion.y*.071);
      transformed.z+=end*end*abs(uMotion.y)*.075;
      transformed.y+=end*abs(uMotion.y)*.031;
      // Clip the loose length up to the tie on students carrying a bag.
      // Both the imported hair and the extra strands use this same joint.
      if(abs(uLook.w)==2.) {
        float tuck=max(0.,1.64-transformed.y);
        transformed.y+=.79*tuck;
        transformed.z-=.12*tuck;
      }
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
    ${portrait}
    uniform vec4 uLook;
    uniform sampler2D uThread;
    uniform vec3 uColours[6];
    varying vec3 vEmbroidery;
    varying vec4 vFinish;
    varying float vFold;
   ` + shader.fragmentShader.replace(
      "#include <color_fragment>",
      `
    #include <color_fragment>
    ${tape}
    if(vEmbroidery.z>.5){
      vec2 p=vEmbroidery.xy;
      // The side panel spans both sides of the front/back texture seam.
      // Interpolating the embroidery flag clips it along a triangle edge.
      if(uLook.y==3.) {
        float inset=.146+.042*smoothstep(.91,1.214,p.y);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.60,.009,.025),smoothstep(inset-.002,inset+.003,abs(p.x))*(1.-smoothstep(1.2,1.345,p.y)));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.553,.019),smoothstep(.104,.181,abs(p.x))*smoothstep(1.392,1.435,p.y)*step(1.5,vEmbroidery.z));
      }
      bool front=vEmbroidery.z>1.5;
      vec2 uv=front ? vec2(-.092-p.x,1.341-p.y)/.067+.5 : vec2(p.x,1.337-p.y)/vec2(.322,.076)+.5;
      if(all(greaterThan(uv,vec2(.015)))&&all(lessThan(uv,vec2(.985)))){
        vec4 stitch=texture2D(uThread,front?uv*vec2(.25,.5)+vec2(0.,.5):uv*vec2(1.,.5));
        // Avoid sampling the neighbouring embroidery across mip levels.
        vec2 margin=min(uv,1.-uv);
        float mask=front ? 1.-smoothstep(.477,.493,length(uv-.5)) :
          smoothstep(.021,.07,min(margin.x,margin.y));
        diffuseColor.rgb=mix(diffuseColor.rgb,stitch.rgb,stitch.a*mask);
      }
    }
   `,
    ).replace(
      "#include <opaque_fragment>",
      finish + "\n#include <opaque_fragment>",
    );
  };
  return {
    material,
    tint: (outfit: number, girl: boolean) => {
      dye.value = palettes[outfit > 3 ? outfit - 2 : Number(girl)];
    },
  };
}

// The distant rig is also baked into room instances. Use one cheap
// silhouette highlight across the crowd, with no per-person uniforms.
export function studentFabric(
  expression = new Vector4(0, 0, 0, 0),
  reading = { value: 0 },
  gesture = new Vector4(0, 0, 0, 0),
) {
  const material = new MeshLambertMaterial({
    vertexColors: true,
    side: DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uExpression = { value: expression };
    shader.uniforms.uReading = reading;
    shader.uniforms.uGesture = { value: gesture };
    shader.vertexShader = "varying vec2 vPortrait;\n uniform vec4 uGesture;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vPortrait=uv;
        if (uv.y < -.5 && uGesture.z > 0.) {
          float wave=uGesture.z;
          float turn=1.48*wave*smoothstep(.259,.32,-position.y);
          float spread=wave*smoothstep(.33,.37,-position.y);
          transformed.x+=.014*spread;
          transformed.z*=1.+.33*spread;
          transformed.xz=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*transformed.xz;
        }`,
      );
    shader.fragmentShader = portrait + "\nvarying vec2 vPortrait;\n" +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
      vec2 footprint=fwidth(vPortrait);
      if(vPortrait.y>3000.){
        vec2 q=vPortrait*.01-vec2(0.,103.);
        outgoingLight=portrait(mix(outgoingLight,diffuseColor.rgb,.26),q,
          clamp(.0055*max(footprint.x,footprint.y),.55,4.));
      }
      float rim=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
      outgoingLight+=rim*rim*(vec3(.028,.022,.028)+diffuseColor.rgb*.085);
      vec3 excess=max(outgoingLight-.7,vec3(0.));
      outgoingLight+=excess/(1.+3.25*excess)-excess;
      #include <opaque_fragment>
    `,
      );
  };
  return material;
}
