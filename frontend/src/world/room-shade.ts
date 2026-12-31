import {
  Data3DTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  RepeatWrapping,
  RGFormat,
  Vector3,
  Vector4,
} from "three";
import {
  roomChannels,
  roomChunk,
  roomGrids,
  roomStride,
  roomSun,
} from "./room-grid";
import { leafColor } from "./scenery-leaf-color";
import { dormFragment } from "./dorm-light";
import { readSurface } from "./surface-maps";
import type { Source } from "./source";

async function localVolume(
  source: Source,
  name: string,
  height: number,
  signal: AbortSignal,
) {
  const pixels = new Uint8Array(
    roomStride * height * roomStride * roomChannels,
  );
  const parts = pixels.length / (roomChunk * roomChannels);
  for (let i = 0; i < parts * roomChannels; i++) {
    const bytes = await readSurface(
      source,
      "ambient-" + name + "-" + i,
      signal,
      roomChunk,
    );
    signal.throwIfAborted();
    let dest = (i % parts) * roomChunk * roomChannels + Math.floor(i / parts);
    for (let k = 0; k < bytes.length; k++, dest += roomChannels) {
      pixels[dest] = bytes[k];
    }
  }
  const surface = await readSurface(
    source,
    "interior-grain",
    signal,
    roomChunk,
  );
  signal.throwIfAborted();
  const grain = new DataTexture(surface, 1024, 1024, RGFormat);
  grain.wrapS = grain.wrapT = RepeatWrapping;
  grain.magFilter = LinearFilter;
  grain.minFilter = LinearMipmapLinearFilter;
  grain.generateMipmaps = true;
  grain.onUpdate = () => {
    grain.image.data = null;
    grain.onUpdate = null;
  };
  grain.needsUpdate = true;
  const texture = new Data3DTexture(pixels, roomStride, height, roomStride);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.onUpdate = () => {
    texture.image.data = null;
    texture.onUpdate = null;
  };
  texture.needsUpdate = true;
  return { texture, grain };
}

// Coordinates stay in each room's Y-up metres, including both separately
// translated wings of the bridge. The campus uses the same phase uniform.
const roomFragment = `
  vec3 worldN=normal*mat3(viewMatrix);
  vec3 direction=normalize(worldN/(roomExtent*roomCell));
  vec3 q=(roomPoint-roomOrigin)/roomExtent;
  vec3 along=direction*roomCell;
  vec4 nearLight=texture(roomField,q+along*1.15);
  vec4 light=texture(roomField,q+along*2.34);
  float broad=texture(roomField,q+along*4.5).r;
  float up=smoothstep(.1,.9,worldN.y);
  float occlusion=clamp((light.r-.028)*1.06+broad*.55,0.,.66);

  // Two wood scales give wide figure and close grain. Mips soften the
  // narrow fibres as the projected footprint shrinks.
  vec2 plane=abs(worldN.y)>.71 ? roomPoint.xz :
    vec2(abs(worldN.x)>.71 ? roomPoint.z : roomPoint.x,roomPoint.y);
  vec3 pigment=diffuseColor.rgb;
  bool timber=pigment.r>.105 && pigment.r>pigment.g*1.54 &&
      pigment.g>.043 && pigment.g>pigment.b*1.75;
  float closeUp=1.-smoothstep(5.,21.,length(vViewPosition));
  vec2 grain=texture(roomGrain,plane*vec2(.4,.74)).rg-.5;
  vec2 pores=texture(roomGrain,plane*vec2(1.1,2.2)).rg-.5;
  float detail=timber ? grain.r*1.97+pores.r*.83 : grain.g*1.15+pores.g*.65;

  // Stagger narrow boards across the wood gym, reading room and lab
  // floors. Average subpixel joints instead of flickering at a distance.
  vec2 board=roomPoint.xz/vec2(1.42,.122);
  vec2 pixel=max(fwidth(board),vec2(.0001));
  if (timber && up>.9 && abs(roomPoint.y)<.03) {
    board.x+=floor(board.y)*.376;
    vec2 edge=.5-abs(fract(board)-.5);
    vec2 seam=1.-smoothstep(vec2(0.),pixel+vec2(.002,.018),edge);
    seam*=min(vec2(1.),vec2(.005,.046)/pixel);
    float tone=fract(dot(floor(board),vec2(.381,.713)))-.5;
    detail+=tone*.135*(1.-smoothstep(.24,.90,pixel.y))-.26*max(seam.x,seam.y);
  }

  // The contact pass and both indirect fields are soft. The narrower
  // window footprint uses the first sample to keep shadows on the caster.
  float day=roomPhase.z;
  float clearDay=smoothstep(.34,1.,day)*(1.-roomPhase.w);
  float sky=mix(nearLight.g,light.g,.65);
  float lamp=mix(nearLight.b,light.b,.65);
  float spot=nearLight.a*clearDay*max(0.,dot(worldN,roomSun));
  vec3 bounce=mix(vec3(.29,.34,.43),vec3(.60,.64,.69),day);
  bounce+=vec3(.53,.65,.80)*sky*sky*(.18+.82*day)*(1.-.22*roomPhase.w);
  bounce+=vec3(1.14,.84,.53)*lamp*lamp*(1.-.56*day);
  outgoingLight*=bounce;
  outgoingLight+=pigment*vec3(1.49,1.1,.64)*spot;
  outgoingLight*=1.+detail*closeUp;
  outgoingLight*=vec3(1.)-occlusion*(.75+.25*up)*vec3(1.,.97,.88);
  // A grazing sky reflection on polished desk tops and floor finishes.
  float rim=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),4.);
  outgoingLight+=up*rim*(1.-occlusion)*(.8+detail)*(
    vec3(.13,.19,.27)*day*sky+vec3(.18,.12,.065)*lamp);
  // Roll off white tabletops and paper before adding fixture emission.
  vec3 bright=max(outgoingLight-.58,vec3(0.));
  outgoingLight+=bright/(1.+2.38*bright)-bright;
  float panel=smoothstep(.83,.95,nearLight.b)*smoothstep(.50,.72,pigment.g)
    *smoothstep(.48,.72,pigment.b)*max(0.,-worldN.y);
  outgoingLight+=vec3(1.05,.86,.63)*panel;
  #include <opaque_fragment>
`;

function applyShade(
  root: Object3D,
  grid: number[],
  maps: { texture: Data3DTexture; grain: DataTexture } | undefined,
  phase: { value: Vector4 },
  name: string,
  schedule?: { value: Vector3 },
  season?: { value: Vector4 },
) {
  const reading = name === "dorm" && schedule;
  const surfaces: Mesh[] = [];
  const [x, y, z, w, h, d, ny] = grid;
  const changes = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  // The classroom looks out onto a separate campus model. The interior
  // lights also illuminate that model, so restore its night colour here.
  const yard = new Set<Object3D>();
  root.getObjectByName("dezhong-yard")?.traverse((item) => yard.add(item));
  root.traverse((item) => {
    const outside = yard.has(item);
    if (
      !(item instanceof Mesh) ||
      !(outside || item.name.startsWith("shell") || item.name === "print" ||
        item.name === "room-fitting") ||
      !(item.material instanceof MeshStandardMaterial)
    ) return;
    const original = item.material;
    const frame = outside && season && original.userData.campusFrame;
    let mat = changes.get(original);
    if (!mat) {
      mat = original.clone();
      mat.customProgramCacheKey = () =>
        outside
          ? (frame ? "room-yard-foliage" : "room-yard-v1")
          : reading
          ? (maps ? "dorm-hd" : "dorm")
          : "room-light-v2";
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.roomPhase = phase;
        if (outside) {
          if (frame && season) {
            shader.uniforms.uSeason = season;
            shader.uniforms.campusFrame = { value: frame };
            shader.vertexShader =
              "attribute float leaf; uniform vec4 uSeason,roomPhase; uniform mat4 campusFrame;\n" +
              shader.vertexShader.replace(
                "#include <begin_vertex>",
                `
              #include <begin_vertex>
              if (leaf>.5 && leaf<5.5) {
                vec3 vCampus = (campusFrame*vec4(position,1.)).xyz;
                float kind=leaf, vLeaf=0.;
                vec3 c=vColor.rgb;
                ${leafColor}
                float gust=sin(1.31*roomPhase.x-dot(vCampus.xz,vec2(.32,.14))+.13*vCampus.y);
                vec3 wave = vec3(.89,.063,.42)*gust*(.014+.062*roomPhase.y)*vLeaf;
                transformed += inverse(mat3(campusFrame))*wave*step(.5,uSeason.w);
              }`,
              );
          }
          shader.fragmentShader = "uniform vec4 roomPhase;\n" +
            shader.fragmentShader.replace(
              "#include <opaque_fragment>",
              `
              vec3 daylight=mix(vec3(1.),vec3(.69,.75,.83),roomPhase.w);
              outgoingLight*=mix(vec3(.115,.175,.28),daylight,roomPhase.z);
              #include <opaque_fragment>
            `,
            );
          return;
        }
        shader.vertexShader = "varying vec3 roomPoint;\n" +
          shader.vertexShader.replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
             vec4 point = vec4(position,1.);
             #ifdef USE_INSTANCING
               point = instanceMatrix*point;
             #endif
             roomPoint=(modelMatrix*point).xyz;`,
          );
        let head = "varying vec3 roomPoint;\nuniform vec4 roomPhase;\n";
        let body = "#include <opaque_fragment>";
        if (maps) {
          shader.uniforms.roomSun = {
            value: new Vector3(...roomSun(name)).normalize(),
          };
          shader.uniforms.roomGrain = { value: maps.grain };
          shader.uniforms.roomField = { value: maps.texture };
          shader.uniforms.roomOrigin = { value: new Vector3(x, y, z) };
          shader.uniforms.roomExtent = { value: new Vector3(w, h, d) };
          shader.uniforms.roomCell = {
            value: new Vector3(1 / roomStride, 1 / ny, 1 / roomStride),
          };
          head += `
          uniform highp sampler3D roomField;
          uniform sampler2D roomGrain;
          uniform vec3 roomOrigin, roomExtent, roomCell, roomSun;
          `;
          body = roomFragment;
        }
        if (reading) {
          shader.uniforms.roomSchedule = reading;
          head += "uniform vec3 roomSchedule;\n";
          body = body.replace(
            "#include <opaque_fragment>",
            dormFragment + "\n#include <opaque_fragment>",
          );
        }
        shader.fragmentShader = head +
          shader.fragmentShader.replace("#include <opaque_fragment>", body);
      };
      changes.set(original, mat);
    }
    item.material = mat;
    surfaces.push(item);
  });
  return () => {
    for (const [original, mat] of changes) {
      for (const part of surfaces) {
        if (part.material === mat) part.material = original;
      }
      mat.dispose();
    }
    maps?.grain.dispose();
    maps?.texture.dispose();
  };
}

// Keep the original material available through a model downgrade. The
// optional local light volume must not delay entry, movement or collision.
export function roomShade(
  root: Object3D,
  key: string,
  source: Source,
  warn: () => void,
  phase = { value: new Vector4(0, 0, 1, 0) },
  schedule?: { value: Vector3 },
  season?: { value: Vector4 },
) {
  const hd = key.startsWith("hd-room-");
  const name = key.slice(hd ? 8 : 5);
  const grid = roomGrids[name];
  if (!grid) return;
  // Window views and reading lamps also work without a light volume.
  // Shade just the yard during loading so the shell keeps its own material.
  const immediate = name === "dorm"
    ? schedule && root
    : root.getObjectByName("dezhong-yard");
  let remove = immediate &&
    applyShade(immediate, grid, undefined, phase, name, schedule, season);
  if (!hd) return remove;
  const controller = new AbortController();
  localVolume(source, name, grid[6], controller.signal).then(
    ({ texture, grain }) => {
      if (controller.signal.aborted) {
        texture.dispose();
        grain.dispose();
      } else {
        remove?.();
        remove = applyShade(
          root,
          grid,
          { texture, grain },
          phase,
          name,
          schedule,
          season,
        );
      }
    },
  ).catch(() => {
    if (!controller.signal.aborted) warn();
  });
  return () => {
    controller.abort();
    remove?.();
    remove = undefined;
  };
}
