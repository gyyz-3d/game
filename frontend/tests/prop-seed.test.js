import assert from "node:assert/strict";
import { variantSeed } from "../src/world/prop-seed.ts";

Deno.test("prop choices stay local across reordering and changes of detail", () => {
  const list = Array.from({ length: 96 }, (_, i) => [i % 3, i >> 3, i - 48]);
  const pick = (keys, length) => Array.from({ length }, variantSeed(...keys));
  const saved = list.map((key) => pick(key, 4));
  assert.equal(new Set(saved.map(([first]) => first)).size, list.length);
  for (const [i, key] of [...list.entries()].reverse()) {
    const all = pick(key, 24);
    assert.ok(all.every((x) => x >= 0 && x < 1));
    assert.deepEqual(all.slice(0, 4), saved[i]);
    assert.notDeepEqual(pick([...key, 1], 4), saved[i]);
  }
});
