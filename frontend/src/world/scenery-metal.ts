import {
  DoubleSide,
  LinearMipmapLinearFilter,
  Matrix4,
  MeshStandardMaterial,
  PerspectiveCamera,
  type Scene,
  type Texture,
  type WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import type { CampusView } from "./campus-view";
import type { WeatherUniforms } from "./scenery-light";
import type { Environment } from "./types";

// Both columns face the same square. One wide-angle image is enough to
// reflect the flag platform, trees and skyline on the rounded brass lips.
// The image is static between lighting changes. The reflection is not.
export class Gilt {
  private readonly lens = new PerspectiveCamera(128, 1, .3, 380);
  private readonly target = new WebGLRenderTarget(192, 192, {
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
  });
  private readonly projection = { value: new Matrix4() };
  private readonly square: { value: Texture | null } = { value: null };
  private readonly strength = { value: 0 };
  private hour = -1;
  private sky?: Environment["sky"];
  private snow?: Environment["weather"];
  private season?: Environment["season"];

  constructor(private state: WeatherUniforms, private view: CampusView) {
    this.lens.position.set(290.64, 10.5, 468.48);
    this.lens.lookAt(289, 9, 515);
    this.lens.updateMatrixWorld();
    this.projection.value.multiplyMatrices(
      this.lens.projectionMatrix,
      this.lens.matrixWorldInverse,
    );
  }

  update(
    renderer: WebGLRenderer,
    scene: Scene,
    eye: PerspectiveCamera,
    env: Environment,
  ) {
    const p = eye.position;
    this.strength.value = 0;
    if (
      env.indoors || env.district || env.quality === 0 || p.z < 464 ||
      p.distanceToSquared(this.lens.position) > 100 * 100
    ) return;
    if (
      Math.abs(this.hour - env.hour) > .32 || this.sky !== env.sky ||
      this.snow !== env.weather || this.season !== env.season
    ) {
      if (this.state.changingWeather && this.square.value) {
        this.strength.value = 1;
        return;
      }
      if (!this.view.seesBrass(eye)) return;
      this.square.value = null;
      this.state.puddles.captureSquare(renderer, scene, this.lens, this.target);
      this.square.value = this.target.texture;
      this.hour = env.hour;
      // Capture once more after clouds and accumulated snow settle.
      this.sky = this.state.changingWeather ? undefined : env.sky;
      this.snow = env.weather;
      this.season = env.season;
    }
    this.strength.value = 1;
  }

  // The cast wall faces away from the sun for much of the day.
  // A soft sky catches its sloped faces, with a small warm return
  // from paving below and mottling at the millimetre scale.
  bronze() {
    const mat = new MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      side: DoubleSide,
      roughness: .56,
      metalness: .29,
    });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        uNoise: this.state.grain,
        uPhase: this.state.phase,
      });
      shader.fragmentShader = `
        uniform sampler2D uNoise;
        uniform vec4 uPhase;
      ` + shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
        vec3 p=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
        vec3 n=inverseTransformDirection(normal,viewMatrix);
        vec3 ray=reflect(-normalize(cameraPosition-p),n);
        float shine=smoothstep(-.18,.46,ray.y);
        float edge=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.);
        float grit=texture2D(uNoise,p.xy*2.6).r-.5;
        float oxide=texture2D(uNoise,p.xy*vec2(.13,.052)).r;
        float day=uPhase.z;
        vec3 patina=mix(vec3(.96,.86,.88),vec3(1.12,1.19,1.14),oxide);
        vec3 band=mix(vec3(.13,.072,.045),vec3(.94,.81,.62),shine);
        outgoingLight=outgoingLight*patina*(1.09+grit*.22)
          + (diffuseColor.rgb*band*(.72+.37*edge)+edge*vec3(.045,.022,.013))*(.09+.91*day);
        #include <opaque_fragment>
        `,
      );
    };
    return mat;
  }

  material() {
    const mat = new MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      side: DoubleSide,
      roughness: .29,
      metalness: .62,
    });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        uGiltImage: this.square,
        uGiltPower: this.strength,
        uGiltProjection: this.projection,
        uZenith: this.state.top,
        uHorizon: this.state.horizon,
        uPhase: this.state.phase,
        uSun: this.state.sun,
        uLighting: this.state.lighting,
        uNoise: this.state.grain,
      });
      shader.vertexShader = "varying vec3 vMetal;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\n vMetal=(modelMatrix*vec4(transformed,1.)).xyz;",
        );
      shader.fragmentShader = `
        varying vec3 vMetal;
        uniform sampler2D uGiltImage, uNoise;
        uniform mat4 uGiltProjection;
        uniform vec3 uZenith, uHorizon, uSun, uLighting;
        uniform vec4 uPhase;
        uniform float uGiltPower;
      ` + shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
        vec3 n=inverseTransformDirection(normal,viewMatrix);
        vec3 v=normalize(cameraPosition-vMetal);
        // Slight rolling in the metal face breaks up an otherwise perfectly
        // flat sky band. Brushing is fine enough to disappear at a distance.
        vec2 plate=vec2(vMetal.x+vMetal.z*.035,vMetal.y);
        vec2 waves=sin(plate*vec2(9.,16.) + 3.*sin(plate.yx*4.1));
        float brush=texture2D(uNoise,plate*vec2(.26,3.9)).r-.5;
        n=normalize(n+vec3(waves*.027+vec2(.004,.024)*brush,0.));
        vec3 ray=reflect(-v,n);
        float edge=pow(1.-max(0.,dot(n,v)),4.);
        float day=uPhase.z;
        float clear=1.-uPhase.w;
        float light=dot(ray,uSun);
        vec3 sky=mix(uHorizon,uZenith,smoothstep(0.,.74,ray.y));
        vec3 ground=vec3(.48,.40,.31)*(.06+.82*day);
        vec3 seen=mix(ground,sky,smoothstep(-.08,.1,ray.y));
        if(uGiltPower>.5) {
          vec4 q=uGiltProjection*vec4(vMetal+ray*52.,1.);
          vec2 uv=q.xy/max(.01,q.w)*.5+.5;
          float band=max(abs(uv.x-.5),abs(uv.y-.5));
          float w=(1.-smoothstep(.38,.49,band))*smoothstep(0.,8.,q.w);
          seen=mix(seen,texture2D(uGiltImage,uv,1.4).rgb,w*.94);
        }
        float glint=pow(max(0.,light),82.)*day*clear*uLighting.z;
        vec3 film=mix(diffuseColor.rgb,vec3(1.,.9,.68),edge*.44);
        outgoingLight=outgoingLight*.64 + film*seen*(1.17+.48*edge)
          + vec3(1.,.83,.41)*glint*1.4;
        // Roll off the solar glare together across channels to preserve gold.
        float peak=max(max(outgoingLight.r,outgoingLight.g),outgoingLight.b);
        if(peak>.72) outgoingLight*=(1.-.28*exp(-3.57*(peak-.72)))/peak;
        #include <opaque_fragment>
      `,
      );
    };
    return mat;
  }

  dispose() {
    this.target.dispose();
  }
}
