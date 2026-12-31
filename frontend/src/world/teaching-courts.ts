import { Group, Mesh, Vector3 } from "three";
import { classify } from "./scenery-finishes";
import { teaching } from "./collision-footprints";

// Interior 0 is a local model. Its two doors face +X (north) and -X
// (south), on the line 7 m west of the centre of Dezhong's middle wing.
// Use a separate instance so indoor disposal never frees a streamed mesh.
export function classroomYard(courts: Group) {
  const [cx, cz] = teaching[0];
  const c = Math.cos(.075), s = Math.sin(.075);
  const yard = new Group();
  yard.name = "dezhong-yard";
  yard.rotation.y = .075 - Math.PI / 2;
  yard.position.set(1.47 - s * cx + c * cz, -.27, 7 - c * cx - s * cz);
  yard.add(courts);
  yard.updateMatrixWorld(true);
  const point = new Vector3();
  yard.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    const geometry = mesh.geometry;
    classify(geometry, "courts");
    mesh.material.userData.campusFrame = courts.matrixWorld.clone().invert()
      .multiply(mesh.matrixWorld);
    const index = geometry.index;
    if (!index) return;
    const positions = geometry.attributes.position;
    const keep = [];
    const inside = new Uint8Array(positions.count);
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
      // Cut out only the exterior shell occupied by the playable interior.
      if (Math.abs(point.x - 1.47) < 8.75 && Math.abs(point.z - 7) < 22.95) {
        inside[i] = 1;
      }
    }
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i), b = index.getX(i + 1), d = index.getX(i + 2);
      if (!inside[a] && !inside[b] && !inside[d]) keep.push(a, b, d);
    }
    geometry.setIndex(keep);
  });
  return yard;
}
