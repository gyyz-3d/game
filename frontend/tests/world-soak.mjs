// From frontend/: deno run -A tests/world-soak.mjs [desktop/index.html] [report.json]
// Stay in one offline page throughout. Measure travel separately from play.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const file = resolve(
  Deno.args[0] ?? import.meta.dirname + "/../../dist/desktop/index.html",
);
const output = Deno.args[1] ?? Deno.env.get("WORLD_REPORT");
const laps = Number(Deno.env.get("WORLD_LAPS") ?? 3);
assert.ok(Number.isSafeInteger(laps) && laps > 0);
const viewport = { width: 1280, height: 720 };
const route = [
  "dezhong",
  "admin",
  "courts",
  "lake",
  "international",
  "entrance",
];
const dwellMs = 4000;
const round = (n) => Math.round(n * 100) / 100;
function summarize(intervals) {
  const sorted = [...intervals].sort((a, b) => a - b);
  assert.ok(sorted.length);
  const percentile = (p) => round(sorted[Math.ceil(p * sorted.length) - 1]);
  return {
    frames: sorted.length,
    p50: percentile(.5),
    p95: percentile(.95),
    p99: percentile(.99),
    max: percentile(1),
    over50: sorted.filter((v) => v > 50).length,
  };
}

async function jump(page, id) {
  await page.keyboard.press("k");
  await page.getByRole("searchbox").fill(id);
  const destination = page.locator('[data-travel="' + id + '"]');
  await destination.waitFor();
  const start = performance.now();
  await destination.click();
  await page.waitForFunction((id) => {
    return roam().nearest === id && !document.querySelector("#game").inert;
  }, id);
  return Math.round(performance.now() - start);
}

// The active game renders once per animation callback. Sample its state
// at 5 Hz to avoid projecting every map pin on every measured frame.
function observe(ms) {
  return new Promise((resolve, reject) => {
    const intervals = [], changes = [];
    let first, last, previous, next = 0;
    const timeout = setTimeout(
      () => reject(Error("Frame sampling timed out")),
      ms + 15000,
    );
    function frame(now) {
      first ??= now;
      if (last !== undefined) intervals.push(now - last);
      last = now;
      const elapsed = now - first;
      const done = elapsed >= ms;
      if (elapsed >= next || done) {
        next = elapsed + 200;
        const { assets, env, buffers, drawCalls, triangles } = roam();
        const loaded = assets.loaded.sort();
        if (previous !== loaded.join()) {
          changes.push({ ms: Math.round(elapsed), loaded });
          previous = loaded.join();
        }
        if (done) {
          clearTimeout(timeout);
          resolve({
            intervals,
            changes,
            models: env.models,
            quality: env.quality,
            ...buffers,
            drawCalls,
            triangles,
            assets,
          });
          return;
        }
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
}

const browser = await chromium.launch(
  Deno.env.get("CI") ? {} : { channel: "chromium" },
);
try {
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: 1,
    offline: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const cdp = await page.context().newCDPSession(page);
  await page.addInitScript(() =>
    localStorage.setItem(
      "gyyz-environment-v1",
      JSON.stringify({ models: "high", effects: "high" }),
    )
  );
  await page.goto(pathToFileURL(file).href + "?lang=zh#landmark=entrance", {
    timeout: 60000,
  });
  await page.waitForSelector("html[data-ready=yes]", { timeout: 60000 });
  const info = await page.evaluate(() => {
    const canvas = document.getElementById("game");
    const gl = canvas.getContext("webgl2");
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return {
      build: document.querySelector('meta[name="game-build"]').content,
      renderer: gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
      pixels: [canvas.width, canvas.height],
      origin: roam().origin,
    };
  });
  assert.equal(info.origin, "entrance");
  const visits = [], returns = [];
  const report = {
    ...info,
    version: browser.version(),
    viewport,
    route,
    laps,
    dwellMs,
    visits,
    returns,
  };
  console.log(info);
  await page.waitForTimeout(dwellMs);
  for (let lap = 1; lap <= laps; lap++) {
    for (const id of route) {
      const travelMs = await jump(page, id);
      const sample = await page.evaluate(observe, dwellMs);
      assert.equal(sample.models, 2);
      assert.equal(sample.quality, 2);
      assert.ok(sample.assets.loaded.includes("base"));
      assert.deepEqual(errors, []);
      const metrics = summarize(sample.intervals);
      visits.push({ lap, id, travelMs, ...metrics, ...sample });
      console.log(
        lap,
        id,
        travelMs,
        metrics.p95,
        sample.geometries,
        sample.textures,
        sample.assets.loaded.join(","),
      );
    }
    // Compare like-for-like retained heap, outside the frame windows.
    await cdp.send("HeapProfiler.collectGarbage");
    const heap = await cdp.send("Runtime.getHeapUsage");
    const { buffers, assets } = await page.evaluate(() => roam());
    returns.push({
      lap,
      ...buffers,
      loaded: assets.loaded,
      jsMiB: round(heap.usedSize / 1048576),
      backingMiB: round(heap.backingStorageSize / 1048576),
    });
  }
  report.summary = summarize(visits.flatMap((v) => v.intervals));
  console.log(report.summary);
  console.table(returns);
  assert.deepEqual(errors, []);
  if (output) {
    await Deno.writeTextFile(output, JSON.stringify(report, null, 2) + "\n");
  }
} finally {
  await browser.close();
}
