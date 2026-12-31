import assert from "node:assert/strict";
import { Group } from "three";
import { facadeTrim, setSchoolTime } from "../src/world/facade-trim.ts";

Deno.test("school clocks follow 12 hour campus time and upload eight vertices once a minute", () => {
  for (const high of [true, false]) {
    const root = new Group();
    facadeTrim("courts", root, high);
    setSchoolTime(root, 0);
    const positions = root.children.map((m) => m.geometry.attributes.position)
      .filter((b) => b.version);
    assert.equal(positions.length, 3);
    const saved = positions.map((b) => b.array.slice());
    setSchoolTime(root, 12.01);
    assert.ok(positions.every((b) => b.version === 1));
    setSchoolTime(root, 15);
    for (const [k, b] of positions.entries()) {
      const [{ start, count }] = b.updateRanges;
      assert.equal(count, 24);
      const i = start / 3;
      assert.ok(b.getZ(i + 2) - b.getZ(i) > .21);
      assert.ok(b.getY(i + 6) - b.getY(i + 4) > .27);
      for (let j = 0; j < b.array.length; j++) {
        if (j < start || j >= start + count) {
          assert.equal(b.array[j], saved[k][j]);
        }
      }
    }
    setSchoolTime(root, 24);
    for (const [k, b] of positions.entries()) {
      assert.deepEqual(b.array, saved[k]);
    }
  }
});
