import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  type Object3D,
  Points,
  ShaderMaterial,
} from "three";
import { faceSize, fixtures, lampColumns } from "./campus-lamps";
import type { WeatherUniforms } from "./scenery-light";
import type { Environment } from "./types";

// Shared by light-to-surface and light-to-eye rays. Compare depths before
// bilinear filtering to avoid inventing surfaces at wall edges. Keep all
// taps on the same cube face even on a diagonal ray.
export const lampShadow = `
  uniform sampler2D uLamps;

  float lampVisible(float id, vec3 ray, float bias) {
    vec3 a=abs(ray);
    vec3 local;
    float axis;
    if(a.x>=max(a.y,a.z)){local=ray.yzx;axis=0.;}
    else if(a.y>=a.z){local=ray.zxy;axis=1.;}
    else {local=ray;axis=2.;}
    const float side=${faceSize}.;
    const float cols=${lampColumns}.;
    vec2 tile=vec2(mod(id,cols)*3.+axis,floor(id/cols)*2.+step(local.z,0.));
    float d=max(abs(local.z),.001);
    vec2 uv=clamp((local.xy/d+1.)*(side*.5)-.5,vec2(0.),vec2(side-1.001));
    ivec2 texel=ivec2(tile*side+floor(uv));
    vec2 f=fract(uv);
    vec4 z=vec4(texelFetch(uLamps,texel,0).r,
      texelFetch(uLamps,texel+ivec2(1,0),0).r,
      texelFetch(uLamps,texel+ivec2(0,1),0).r,
      texelFetch(uLamps,texel+ivec2(1,1),0).r)*(255./16.);
    // Code 255 means clear out to the end of the bake. The camera
    // depth buffer handles the rest of the sightline, including actors.
    float r=min(d,15.9375)-bias;
    vec4 visible=smoothstep(vec4(r-.08),vec4(r),z);
    return mix(mix(visible.x,visible.y,f.x),mix(visible.z,visible.w,f.x),f.y);
  }
`;

// One transparent point batch per streamed zone. The centre must have an
// open sightline, then the scene depth test clips each halo around pillars,
// railings, leaves and the player. No full-screen blur or draw per fixture.
export class CampusHalos {
  private readonly material: ShaderMaterial;
  constructor(private readonly state: WeatherUniforms) {
    this.material = new ShaderMaterial({
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: AdditiveBlending,
      visible: false,
      uniforms: {
        uLamps: state.surfaces.maps.lamps,
        uDensity: state.density,
        uLighting: state.lighting,
        uPhase: state.phase,
      },
      vertexShader: `
        ${lampShadow}
        attribute vec3 lamp;
        uniform float uDensity;
        uniform vec3 uLighting;
        uniform vec4 uPhase;
        varying float energy;
        void main(){
          vec4 mv=modelViewMatrix*vec4(position-vec3(0.,lamp.z*.052,0.),1.);
          gl_Position=projectionMatrix*mv;
          gl_PointSize=1.;
          energy=0.;
          if(mv.z>-.18 || mv.z< -100.)return;
          vec3 eye=cameraPosition-position;
          float d=length(eye);
          float strength=1.-smoothstep(48.,100.,d);
          if(lamp.z>.5)strength*=.68*smoothstep(.025,.28,-eye.y/d);
          if(strength<=0.)return;
          // Increase atmospheric scattering under clouds, but attenuate
          // the far lamps faster in mist and precipitation.
          energy=lampVisible(lamp.x,eye,.055)*strength*uLighting.x*
            (1.+.42*uPhase.w)*(1.-uPhase.w*smoothstep(18.,88.,d));
          gl_PointSize=clamp(lamp.y*projectionMatrix[1][1]*uDensity/(-mv.z),2.,245.);
        }
      `,
      fragmentShader: `
        varying float energy;
        void main(){
          vec2 q=gl_PointCoord*2.-1.;
          float r2=dot(q,q);
          float haze=(exp(-4.6*r2)*.212+exp(-18.*r2)*.264)*(1.-smoothstep(.58,1.,r2));
          gl_FragColor=vec4(1.,.715,.374,haze*energy);
        }
      `,
    });
    this.material.userData.shared = true;
  }

  prepare(zone: string, root: Object3D) {
    const pos: number[] = [], values: number[] = [];
    for (const [id, fixture] of fixtures.entries()) {
      if (fixture.zone !== zone) continue;
      pos.push(...fixture.position);
      values.push(id, fixture.radius, Number(fixture.ceiling));
    }
    if (!pos.length) return;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(pos, 3));
    geometry.setAttribute("lamp", new Float32BufferAttribute(values, 3));
    root.add(new Points(geometry, this.material));
  }

  update(env: Environment) {
    this.material.visible = env.models === 2 && env.quality === 2 &&
      !env.indoors && !env.district &&
      this.state.lighting.value.x > 0 &&
      this.state.surfaces.maps.lamps.value !== null;
    this.state.lampCasters.actors.set(
      this.material.visible ? this.state.surfaces.maps.lamps.value : null,
      this.state.lighting.value.x,
    );
  }

  dispose() {
    // Stream.release owns the geometry of each batch.
    this.state.lampCasters.actors.set(null, 0);
    this.material.dispose();
  }
}
