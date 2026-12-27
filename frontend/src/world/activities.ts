import {
  BufferAttribute,
  type Group,
  MathUtils,
  type Mesh,
  Vector3,
} from "three";
import type { Pose } from "./types";

// The old room shader animates groups 201–208. The exported vertices are
// already in Y-up space, so the original +Y displacements now point down -Z.
const { smoothstep } = MathUtils;

function robot(get: (id: number) => Mesh) {
  // Bake the four linear terms once. Only the four weights and the common
  // translation change as the robot walks, even on the detailed leg meshes.
  const parts = [201, 202, 203, 204, 205].map((id) => {
    const mesh = get(id);
    const geometry = mesh.geometry;
    const p = geometry.attributes.position;
    const targets = Array.from(
      { length: id === 201 ? 2 : 4 },
      () => new BufferAttribute(new Float32Array(p.count * 3), 3),
    );
    for (let i = 0; i < p.count; i++) {
      const lift = MathUtils.clamp(p.getY(i) / .38, 0, 1);
      targets[0].setX(i, .038 * lift);
      targets[1].setY(i, .017 * lift);
      if (id !== 201) {
        targets[2].setY(i, .091 * (1 - lift));
        targets[3].setZ(i, -.16 * (1 - lift));
      }
    }
    geometry.morphTargetsRelative = true;
    geometry.morphAttributes.position = targets;
    mesh.updateMorphTargets();
    geometry.computeBoundingSphere();
    return { mesh, diagonal: id === 202 || id === 205 ? 1 : -1 };
  });
  return (t: number) => {
    const amplitude = smoothstep(t, 0, .5) * smoothstep(6 - t, 0, .65);
    const phase = t * 3 * Math.PI;
    const swing = Math.sin(phase) * amplitude;
    const stride = Math.cos(phase) * amplitude;
    const bob = Math.sin(2 * phase) * amplitude;
    for (const { mesh, diagonal } of parts) {
      const weights = mesh.morphTargetInfluences!;
      weights[0] = swing;
      weights[1] = bob;
      if (weights.length === 4) {
        weights[2] = Math.max(0, diagonal * swing);
        weights[3] = diagonal * stride;
      }
      mesh.position.z = .07 * amplitude * (1 - Math.cos(t * 2.2));
    }
  };
}

function cabinet(door: Mesh, drink: Mesh) {
  const hinge = new Vector3(.41, 0, -8.366);
  return (t: number) => {
    door.rotation.y = 1.43 * smoothstep(t, 0, .82) * smoothstep(4 - t, 0, .73);
    door.position.copy(hinge).applyQuaternion(door.quaternion).negate().add(
      hinge,
    );
    const reach = smoothstep(t, .791, 1.44) * smoothstep(4 - t, .9, 1.41);
    drink.position.set(-.036, .05, .478).multiplyScalar(reach);
  };
}

function shot(ball: Mesh) {
  const centre = new Vector3(0, .131, -7.147);
  return (t: number) => {
    const flight = Math.max(0, t - .38);
    ball.rotation.x = flight * 9.75;
    const p = ball.position.copy(centre).applyQuaternion(ball.quaternion)
      .negate().add(centre);
    if (t < .38) {
      p.y += 1.714 * smoothstep(t, 0, .38);
    } else if (flight < 1.578) {
      p.y += Math.max(0, 1.714 + 6.64882 * flight - 4.905 * flight ** 2);
      p.z -= Math.min(1.14, flight) * 4.629825 +
        Math.min(.243, Math.max(0, flight - 1.14) * .566);
    } else {
      const bounce = flight - 1.578;
      const time = bounce < .684 ? bounce : bounce - .684;
      p.y += Math.max(0, 4.905 * time * ((bounce < .684 ? .684 : .358) - time));
      p.z -= 5.521 * (1 - smoothstep(bounce, 0, 1.042));
    }
  };
}

export class Activities {
  private readonly clip?: {
    key: "science" | "store" | "gym";
    z: number;
    duration: number;
    sample: (t: number) => void;
  };
  private elapsed = 0;
  active = false;

  constructor(key: string, root: Group) {
    const get = (id: number) =>
      root.getObjectByName("interactive" + id) as Mesh;
    if (key === "science") {
      this.clip = { key, z: 0, duration: 6, sample: robot(get) };
    }
    if (key === "store") {
      this.clip = {
        key,
        z: -8.366,
        duration: 4,
        sample: cabinet(get(206), get(207)),
      };
    }
    if (key === "gym") {
      this.clip = { key, z: -7.147, duration: 3, sample: shot(get(208)) };
    }
  }

  near({ x, y, z }: Pose) {
    if (this.clip && Math.hypot(x, y, z - this.clip.z) <= 2.25) {
      return this.clip.key;
    }
  }

  interact(pose: Pose) {
    if (this.active || !this.near(pose)) return false;
    this.active = true;
    this.elapsed = 0;
    return true;
  }

  update(dt: number) {
    if (!this.active || !this.clip) return;
    const previous = this.elapsed;
    this.elapsed += dt;
    if (this.elapsed >= this.clip.duration) this.dispose();
    else this.clip.sample(this.elapsed);
    // The ball crosses the rim 1.14 seconds after the release.
    return this.clip.key === "gym" && previous < 1.52 && this.elapsed >= 1.52;
  }

  dispose() {
    if (this.active) this.clip!.sample(0);
    this.active = false;
  }
}
