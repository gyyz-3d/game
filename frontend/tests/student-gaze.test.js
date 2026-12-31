import assert from "node:assert/strict";
import { Vector3 } from "three";
import { Avatar } from "../src/world/avatar.ts";
import { eyeHeight } from "../src/world/motion.ts";
import { atBreak, glance, paperback } from "../src/world/walker-break.ts";

Deno.test("a seated classmate follows the visitor's eye level and ignores someone behind", () => {
  const student = new Avatar();
  try {
    student.posture = "seated";
    const seat = { x: 0, y: 1.271, z: 0, yaw: 0 };
    const visitor = { x: 0, y: .88, z: -2.05, yaw: 0 };
    const head = student.shadowRig.head.rotation;
    const pitch = (player, seated) => {
      head.set(0, 0, 0);
      glance(student, seat, player, 1, player.y + eyeHeight(seated));
      return head.x;
    };
    assert.ok(pitch(visitor, true) < -.15);
    assert.ok(pitch(visitor, false) > .15);
    assert.equal(pitch({ ...visitor, z: 2 }, true), 0);
  } finally {
    student.dispose();
  }
});

Deno.test("simple reader holds both sides without piercing the leaves and looks up on greeting", () => {
  const student = new Avatar();
  const book = paperback(student);
  student.root.add(book);
  const { head, limbs, neckY } = student.shadowRig;
  const v = new Vector3();
  try {
    for (let i = 0; i < 60; i++) {
      student.update(1 / 60, 0, "walk", true);
      atBreak(student, "read", i / 60, 0, false);
      assert.equal(student.reading.value, 1);
      assert.ok(head.position.y > neckY);
      student.root.updateMatrixWorld();
      for (const { elbow } of limbs) {
        const points = elbow.geometry.attributes.position;
        let distance = Infinity;
        for (let j = 0; j < points.count; j++) {
          if (points.getY(j) >= -.26) continue;
          v.fromBufferAttribute(points, j).applyMatrix4(elbow.matrixWorld).sub(
            book.position,
          );
          // Undo the spine fold and page tilt in paperback().
          const x = Math.abs(v.x);
          const y = v.y - x * .14;
          const z = v.z - x * .18;
          const h = .8 * y - .6 * z;
          const depth = .6 * y + .8 * z;
          if (Math.abs(h) >= .099) continue;
          assert.ok(depth <= 0 || depth >= .012 || x >= .155);
          distance = Math.min(
            distance,
            Math.hypot(
              Math.max(x - .155, 0),
              Math.max(-depth, depth - .012, 0),
            ),
          );
        }
        assert.ok(distance < .006, "hand to page gap " + distance);
      }
    }
    student.update(1 / 60, 0, "walk", true);
    atBreak(student, "read", 1, .8, false);
    assert.equal(student.reading.value, 0);
    assert.equal(head.position.y, neckY);
    assert.ok(head.rotation.x > -.1);
  } finally {
    book.geometry.dispose();
    student.dispose();
  }
});
