import {
  BoxGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  MeshPhongMaterial,
  type Object3D,
} from "three";
import type { Pose } from "./types";

/** Yiqun's glazed scale model borrows the base GLB's GPU buffers. Its own
 * visibility and lighting must be independent of streaming and snowfall. */
export class ScaleModel {
  private readonly frame = new Group();
  private readonly replica = new Group();
  private readonly enamel = new MeshPhongMaterial({
    flatShading: true,
    vertexColors: true,
    side: DoubleSide,
    emissive: 0x15100b,
    specular: 0x111110,
    shininess: 11,
  });
  private readonly cover = new Mesh(
    new BoxGeometry(4.5, .355, 5.112),
    new MeshPhongMaterial({
      color: 0xace9ee,
      specular: 0xbce5fc,
      shininess: 67,
      transparent: true,
      opacity: .085,
      depthWrite: false,
    }),
  );

  constructor(base: Group, outdoor: Group) {
    // The site spans x=19..680, z=-42..647. Compress only the mountain
    // above the roofs so the summit remains below the glass return.
    const scale = 1 / 156;
    const threshold = 2.684, compression = .72;
    this.enamel.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        "#include <project_vertex>",
        `
        vec4 world=modelMatrix*vec4(transformed,1.);
        world.y-=max(0.,world.y-${threshold})*${compression};
        vec4 mvPosition=viewMatrix*world;
        gl_Position=projectionMatrix*mvPosition;`,
      );
    };
    this.frame.position.set(291, 1.58, 458);
    this.frame.rotation.y = -.035;
    this.cover.position.y = 1.094;
    this.cover.renderOrder = 3;
    this.replica.scale.setScalar(scale);
    this.replica.position.set(-350 * scale, 1.01, -302 * scale);
    const limit =
      (threshold - this.frame.position.y - this.replica.position.y) /
      scale;
    base.updateMatrixWorld(true);
    base.traverse((part) => {
      if (!(part instanceof Mesh) || part instanceof InstancedMesh) return;
      const flag = part.name === "national_flag" || part.name === "school_flag";
      const copy = new Mesh(part.geometry, flag ? part.material : this.enamel);
      copy.matrixAutoUpdate = false;
      copy.matrix.copy(part.matrixWorld);
      // Borrow the print and wind from the base. Lower the hoist with
      // the compressed mast without squashing the flag's proportions.
      if (flag) {
        const m = copy.matrix.elements;
        m[13] -= Math.max(0, m[13] - limit) * compression;
      }
      this.replica.add(copy);
    });
    this.frame.add(this.replica, this.cover);
    this.frame.visible = false;
    outdoor.add(this.frame);
  }

  update(pose: Pose, shell: Object3D | undefined, tier: number) {
    const blocks = shell?.getObjectByName("tabletop");
    const near = Math.hypot(pose.x - 291, pose.z - 458, pose.y - 1.57) <
      (this.frame.visible ? 14 : 11);
    this.frame.visible = !!blocks && tier > 0 && near;
    if (blocks) blocks.visible = !this.frame.visible;
  }

  dispose() {
    this.frame.removeFromParent();
    this.replica.clear();
    this.cover.geometry.dispose();
    this.cover.material.dispose();
    this.enamel.dispose();
  }
}
