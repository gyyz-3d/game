import {
  type Box3,
  type Camera,
  Frustum,
  Matrix4,
  Mesh,
  type Object3D,
} from "three";

// A quantised campus node can span 300 m on one axis and 20 m on another.
// A sphere scaled by the longest axis includes whole buildings behind the
// viewer. Cache each static primitive's actual bounds once at attachment.
export class CampusView {
  private readonly frustum = new Frustum();
  private readonly projection = new Matrix4();
  private readonly blocks = new Set<{ mesh: Mesh; bounds: Box3 }[]>();
  private readonly hidden: Mesh[] = [];
  private readonly brass = new Map<Mesh, Box3>();

  register(root: Object3D) {
    const parts: { mesh: Mesh; bounds: Box3 }[] = [];
    root.traverse((mesh) => {
      if (!(mesh instanceof Mesh) || !mesh.geometry.boundingBox) return;
      const bounds: Box3 = mesh.geometry.boundingBox.clone();
      // Leave room for the wind displacement of embedded leaves.
      bounds.applyMatrix4(mesh.matrixWorld).expandByScalar(.25);
      parts.push({ mesh, bounds });
      if (mesh.name.startsWith("brass_")) this.brass.set(mesh, bounds);
    });
    this.blocks.add(parts);
    root.addEventListener("removed", () => {
      this.blocks.delete(parts);
      for (const { mesh } of parts) this.brass.delete(mesh);
    });
  }

  private project(camera: Camera) {
    this.projection.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    this.frustum.setFromProjectionMatrix(this.projection);
  }

  // A camera beside the teaching wings can enter the square's distance
  // threshold without seeing any gilded surfaces, or even loading the plaza.
  seesBrass(camera: Camera) {
    if (!this.brass.size) return false;
    this.project(camera);
    for (const [mesh, bounds] of this.brass) {
      if (!mesh.visible || !this.frustum.intersectsBox(bounds)) continue;
      if (mesh.name.startsWith("brass_motto")) {
        // The square capture has a 64° half-angle. Even the nearer pier
        // reflects outside it when seen along the wall. Allow 4° for
        // facade rotation and brushed normals. Other signs face elsewhere.
        const { x, z } = camera.position;
        const side = Math.max(0, bounds.min.x - x, x - bounds.max.x);
        if (z - bounds.min.z < side * .40) continue;
      }
      return true;
    }
    return false;
  }

  clip(camera: Camera) {
    this.project(camera);
    for (const parts of this.blocks) {
      for (const { mesh, bounds } of parts) {
        if (!mesh.visible || this.frustum.intersectsBox(bounds)) continue;
        mesh.visible = false;
        this.hidden.push(mesh);
      }
    }
    return this.hidden.length;
  }

  restore() {
    for (const mesh of this.hidden) mesh.visible = true;
    this.hidden.length = 0;
  }
}
