import {
  type DataTexture,
  type Material,
  Mesh,
  MeshLambertMaterial,
  MeshStandardMaterial,
  type Object3D,
  Vector4,
} from "three";
import {
  court,
  fixtures,
  forecourt,
  gallery,
  garden,
  international,
  passage,
} from "./campus-lamps";
import { lampShadow } from "./scenery-halos";

// Sample the same six-sided depth bake that clips the light on the
// pavement. Express the source in world space after skinning and steering.
// The cool edge belongs to the shaded side of the silhouette.
const lighting = `
  ${lampShadow}
  uniform vec4 uActorSources[2];
  uniform float uActorGain;
  vec3 actorLamplight(vec3 p,vec3 n,vec3 eye,vec3 albedo) {
    vec3 light=vec3(0.);
    if(uActorGain<=0.)return light;
    for(int i=0;i<2;i++){
      vec4 source=uActorSources[i];
      if(source.w<0.)continue;
      vec3 delta=source.xyz-p;
      float d2=max(.01,dot(delta,delta));
      float radius=source.w<${passage}.?9.7:(source.w<${court}.?8.8:
        (source.w<${gallery}.?6.9:(source.w<${forecourt}.?5.5:
        (source.w<${garden}.?8.65:(source.w<${international}.?2.16:5.2)))));
      float r2=d2/(radius*radius);
      if(r2>=1.)continue;
      float sight=lampVisible(source.w,-delta,.035);
      vec3 L=delta*inversesqrt(d2);
      float face=dot(n,L);
      float wrap=smoothstep(-.23,.85,face);
      float edge=pow(1.-clamp(dot(n,eye),0.,1.),3.);
      float fade=sight*(1.-smoothstep(.16,1.,r2))/(.67+2.85*r2);
      vec3 amber=vec3(1.,.648,.352);
      vec3 key=amber*(albedo*(.058+.79*wrap)+edge*.144*wrap);
      vec3 rim=vec3(.027,.058,.101)*edge*(1.-wrap);
      #ifdef STANDARD
        float shine=pow(max(0.,dot(n,normalize(eye+L))),48.);
        key+=amber*(.23*shine);
      #endif
      light=max(light,(key+rim)*fade);
    }
    return light*uActorGain;
  }
`;

class Sources {
  readonly pair = { value: [new Vector4(), new Vector4()] };
  private readonly attached = new WeakSet<Object3D>();
  constructor(
    private readonly gain: { value: number },
    private readonly map: { value: DataTexture | null },
  ) {}

  private install = (node: Object3D) => {
    if (!(node instanceof Mesh)) return;
    const list = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of list) {
      if (
        material instanceof MeshLambertMaterial ||
        material instanceof MeshStandardMaterial
      ) this.attach(material);
    }
  };
  private readonly materials = new WeakSet<Material>();
  private attach(material: Material) {
    if (this.materials.has(material)) return;
    this.materials.add(material);
    const previous = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => key + "-actor-lamps";
    material.onBeforeCompile = (shader, renderer) => {
      previous.call(material, shader, renderer);
      shader.uniforms.uActorSources = this.pair;
      shader.uniforms.uActorGain = this.gain;
      shader.uniforms.uLamps = this.map;
      shader.fragmentShader = lighting + shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `if(uActorGain>0.) {
          vec3 worldEye=vViewPosition*mat3(viewMatrix);
          outgoingLight+=actorLamplight(cameraPosition-worldEye,normal*mat3(viewMatrix),
            normalize(worldEye),diffuseColor.rgb);
        }
        #include <opaque_fragment>`,
      );
    };
    material.needsUpdate = true;
  }

  update(root: Object3D) {
    const { x, y, z } = root.position;
    const [first, second] = this.pair.value;
    first.w = second.w = -1;
    let close = 11 * 11, next = close;
    for (let i = 0; i < fixtures.length; i++) {
      const { position, ceiling } = fixtures[i];
      const dx = position[0] - x;
      if (Math.abs(dx) > 11) continue;
      const dz = position[2] - z;
      const dy = position[1] - y;
      if (ceiling && dy < .24) continue;
      const d = dx * dx + dz * dz + (dy - 1) ** 2;
      if (d >= next) continue;
      if (d < close) {
        next = close;
        close = d;
        second.copy(first);
        first.set(position[0], position[1], position[2], i);
      } else {
        next = d;
        second.set(position[0], position[1], position[2], i);
      }
    }
    if (first.w < 0) return;
    // Costumes and streamed vehicles replace whole children. Scan
    // them once, without retaining the retired meshes or materials.
    for (const child of root.children) {
      if (this.attached.has(child)) continue;
      child.traverse(this.install);
      this.attached.add(child);
    }
  }
}

export class ActorLamps {
  private readonly gain = { value: 0 };
  private readonly map: { value: DataTexture | null } = { value: null };
  private readonly tracked = new WeakMap<Object3D, Sources>();
  // Game collects the poses before Scenery advances the clock. Resolve
  // lights afterwards, so a room transition never reuses a previous frame.
  private readonly pending: Object3D[] = [];
  begin() {
    this.pending.length = 0;
  }
  track(root: Object3D) {
    if (root.visible) this.pending.push(root);
  }
  set(map: DataTexture | null, gain: number) {
    this.map.value = map;
    this.gain.value = map ? gain : 0;
    if (this.gain.value) {
      for (const root of this.pending) {
        let lights = this.tracked.get(root);
        if (!lights) {
          lights = new Sources(this.gain, this.map);
          this.tracked.set(root, lights);
        }
        lights.update(root);
      }
    }
    this.pending.length = 0;
  }
}
