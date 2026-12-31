import { type Group, Mesh, MeshStandardMaterial, type Scene } from "three";
import { plateOrbiter } from "./orbiter";
import type { Vehicle } from "./parking";
import { release, type Stream } from "./stream";
import type { Pose } from "./types";

// One parked hero asset at a time. Keep the proxy until it is ready and do
// not reload the bike when the nearest rack changes.
export class ParkedDetail {
  private key = "";
  private model?: Group;
  private wanted?: Vehicle;
  private generation = 0;
  private paint?: MeshStandardMaterial;

  constructor(
    private scene: Scene,
    private stream: Stream,
    private paints: number[],
  ) {}

  private async load(key: string, craft: boolean) {
    const generation = ++this.generation;
    const model = await this.stream.parse(key);
    if (generation !== this.generation) {
      release(model);
      return;
    }
    if (craft) {
      await plateOrbiter(model, this.stream);
      model.scale.setScalar(.34);
      model.getObjectByName("thrust2")!.visible = false;
    }
    if (generation !== this.generation) {
      release(model);
      return;
    }
    this.model = model;
    this.scene.add(model);
    this.place(this.wanted!);
  }

  private place(vehicle: Vehicle) {
    const model = this.model!;
    const { x, y, z, yaw } = vehicle.pose;
    model.position.set(x, y + (vehicle.craft ? 3.86 * .34 : 0), z);
    model.rotation.y = yaw;
    if (vehicle.mode === "car") {
      const paint = this.paint ??= new MeshStandardMaterial({
        roughness: .37,
        metalness: .18,
      });
      paint.color.setHex(this.paints[vehicle.paint]);
      for (const part of model.children) {
        if (part instanceof Mesh && part.name.endsWith("_paint")) {
          part.material = paint;
        }
      }
    }
  }

  update(
    fixed: Vehicle[],
    viewer: Pose,
    city: boolean,
    enabled: boolean,
    occupied?: Vehicle,
  ) {
    let next: Vehicle | undefined;
    let best = Infinity;
    if (enabled) {
      // The opposite undercroft is 16–20 m from the bays. Keep a loaded
      // car a little longer so a step across the boundary won't reload it.
      const carRange = !city && this.stream.model("YU7") === "hd-YU7" ? 22 : 14;
      for (const v of fixed) {
        if (v === occupied || v.city !== city) continue;
        const { x, y, z } = v.pose;
        const d = (x - viewer.x) ** 2 + (y - viewer.y) ** 2 +
          (z - viewer.z) ** 2;
        const limit = v.craft
          ? 38
          : v.mode === "car"
          ? carRange + (v === this.wanted ? 3 : 0)
          : 7;
        if (d < limit * limit && d < best) {
          next = v;
          best = d;
        }
      }
    }
    if (!next) {
      if (this.key) this.clear();
      return;
    }
    const key = this.stream.model(
      next.craft ? "Orbiter" : next.mode === "car" ? "YU7" : "Bicycle",
    );
    if (key !== this.key) {
      this.clear();
      this.key = key;
      this.wanted = next;
      // Keep the proxy usable. Reapproaching the vehicle retries the detail.
      void this.load(key, next.craft).catch((error) =>
        console.warn(key, error)
      );
    } else if (next !== this.wanted) {
      this.wanted = next;
      if (this.model) this.place(next);
    }
  }

  shows(v: Vehicle) {
    return !!this.model && v === this.wanted;
  }
  clear() {
    this.generation++;
    if (this.model) release(this.model);
    this.key = "";
    this.paint = this.model = this.wanted = undefined;
  }
}
