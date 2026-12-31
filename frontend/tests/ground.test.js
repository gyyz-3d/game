import assert from "node:assert/strict";
import { ground } from "../scripts/ground.mjs";

Deno.test("ground repeats without border streaks and carries separate grass and road channels", () => {
  const n = 512, data = ground(n);
  assert.deepEqual(data, ground(n));
  assert.equal(data.byteLength, n * n * 4);
  for (let c = 0; c < 4; c++) {
    let sum = 0, sum2 = 0, edge = 0, all = 0;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const v = data[4 * (y * n + x) + c];
        sum += v;
        sum2 += v * v;
        const a = Math.abs(v - data[4 * (y * n + (x + 1) % n) + c]);
        const b = Math.abs(v - data[4 * (((y + 1) % n) * n + x) + c]);
        all += a + b;
        if (x === n - 1) edge += a;
        if (y === n - 1) edge += b;
      }
    }
    const mean = sum / (n * n);
    assert.ok(mean > 100 && mean < 148);
    assert.ok(sum2 / (n * n) - mean * mean > 200);
    assert.ok(edge * n < 1.4 * all);
  }
  assert.throws(() => ground(123), RangeError);
});
