import assert from "node:assert/strict";
import { Vector3 } from "three";
import { Avatar } from "../src/world/avatar.ts";
import { sole } from "../src/world/gait.ts";

Deno.test("the paired contact shadows follow the actual heel and toe without extra draws", () => {
  const person = new Avatar();
  const { geometry } = person.contact;
  const { position, color } = geometry.attributes;
  const point = new Vector3();
  const samples = position.count / 5;
  let planted = 0, airborne = 0;
  for (const speed of [1.7, 5.4]) {
    for (let i = 0; i < 100; i++) {
      person.root.position.z -= speed / 60;
      person.update(1 / 60, speed, "walk", true);
      person.root.updateMatrixWorld();
      assert.equal(person.contact.visible, true);
      assert.equal(person.contact.geometry, geometry);
      for (const [j, { foot }] of person.shadowRig.limbs.entries()) {
        for (const [half, z] of [.025, -.111].entries()) {
          point.set(0, -sole, z).applyMatrix4(foot.matrixWorld).sub(
            person.root.position,
          );
          const index = (1 + 2 * j + half) * samples;
          assert.ok(Math.abs(point.x - position.getX(index)) < .0004);
          assert.ok(Math.abs(point.z - position.getZ(index)) < .0004);
          if (point.y > .15) {
            assert.ok(color.getW(index) < .002);
            airborne++;
          } else if (point.y < .003) {
            assert.ok(color.getW(index) > .4);
            planted++;
          }
        }
      }
    }
  }
  assert.ok(planted > 100 && airborne > 50);
  for (const mode of ["car", "bike", "fly", "walk"]) {
    person.update(1 / 60, 0, mode, false);
    assert.equal(person.contact.visible, false);
  }
  person.dispose();
});

Deno.test("still figures do not re-upload the contact patch each frame", () => {
  const person = new Avatar();
  const { position, color } = person.contact.geometry.attributes;
  const versions = [position.version, color.version];
  for (let i = 0; i < 90; i++) person.update(1 / 60, 0, "walk", true);
  assert.deepEqual([position.version, color.version], versions);
  person.dispose();
});
