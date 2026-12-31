// Compare the same public trip without importing either runtime.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { serveWorld } from "./world-server.mjs";

const dist = Deno.args[0]
  ? resolve(Deno.args[0])
  : resolve(import.meta.dirname, "../../dist");
const mobile = Deno.env.get("WORLD_MOBILE") === "1";
const startupOnly = Deno.env.get("WORLD_STARTUP") === "1";
const warm = Deno.env.get("WORLD_WARM") === "1";
const laps = Number(Deno.env.get("WORLD_LAPS") ?? 1);
assert.ok(
  Number.isSafeInteger(laps) && laps > 0,
  "WORLD_LAPS must be a positive integer",
);
const viewport = mobile
  ? { width: 375, height: 812 }
  : { width: 1280, height: 720 };
const rounded = (n) => Math.round(n * 100) / 100;
const mib = (n) => rounded(n / 1048576);

// Runs in the page before the game. Count frames with draw calls only.
// The classic renderer can skip rAF callbacks when two frames are in flight.
function instrument() {
  const gl = WebGL2RenderingContext.prototype;
  const G = WebGL2RenderingContext;
  const totals = { buffer: 0, texture: 0, untracked: 0 };
  const live = new WeakMap();
  function allocate(key, handle, bytes) {
    if (!handle) return;
    totals[key] += bytes - (live.get(handle)?.bytes ?? 0);
    live.set(handle, { bytes });
  }
  function hook(name, observe) {
    const original = gl[name];
    gl[name] = function (...args) {
      const result = original.apply(this, args);
      observe(this, ...args);
      return result;
    };
  }
  const bindings = new Map([
    [G.ARRAY_BUFFER, G.ARRAY_BUFFER_BINDING],
    [G.ELEMENT_ARRAY_BUFFER, G.ELEMENT_ARRAY_BUFFER_BINDING],
    [G.UNIFORM_BUFFER, G.UNIFORM_BUFFER_BINDING],
    [G.TEXTURE_2D, G.TEXTURE_BINDING_2D],
    [G.TEXTURE_2D_ARRAY, G.TEXTURE_BINDING_2D_ARRAY],
    [G.TEXTURE_3D, G.TEXTURE_BINDING_3D],
    [G.TEXTURE_CUBE_MAP, G.TEXTURE_BINDING_CUBE_MAP],
  ]);
  hook("bufferData", (ctx, target, data, _usage, start = 0, length = 0) => {
    if (!bindings.has(target)) {
      totals.untracked++;
      return;
    }
    const bytes = data.BYTES_PER_ELEMENT ?? 1;
    const size = typeof data === "number"
      ? data
      : length
      ? length * bytes
      : data.byteLength - start * bytes;
    allocate("buffer", ctx.getParameter(bindings.get(target)), size);
  });
  hook("deleteBuffer", (_, buffer) => allocate("buffer", buffer, 0));
  hook("deleteTexture", (_, texture) => allocate("texture", texture, 0));

  // Logical texel sizes for the formats in these builds. Include allocated
  // mip levels and array layers, replacing a prior allocation on resize.
  const bpp = new Map([
    [G.R8, 1],
    [G.RG8, 2],
    [G.RGB8, 3],
    [G.RGB, 3],
    [G.RGBA8, 4],
    [G.RGBA, 4],
    [G.RGBA8_SNORM, 4],
    [G.SRGB8_ALPHA8, 4],
    [G.RGBA16F, 8],
    [G.RGBA32F, 16],
    [G.DEPTH_COMPONENT16, 2],
    [G.DEPTH_COMPONENT24, 4],
    [G.DEPTH_COMPONENT32F, 4],
  ]);
  function texture(ctx, target, levels, format, w, h, d = 1) {
    if (
      target >= G.TEXTURE_CUBE_MAP_POSITIVE_X &&
      target <= G.TEXTURE_CUBE_MAP_NEGATIVE_Z
    ) target = G.TEXTURE_CUBE_MAP;
    if (!bindings.has(target) || !bpp.has(format)) {
      totals.untracked++;
      return;
    }
    const handle = ctx.getParameter(bindings.get(target));
    const faces = target === G.TEXTURE_CUBE_MAP ? 6 : 1;
    let size = 0;
    const base = w * h * d * faces * bpp.get(format);
    for (let level = 0; level < levels; level++) {
      size += w * h * d * faces * bpp.get(format);
      w = Math.max(1, w >> 1);
      h = Math.max(1, h >> 1);
      if (target === G.TEXTURE_3D) d = Math.max(1, d >> 1);
    }
    allocate("texture", handle, size);
    live.get(handle).base = base;
  }
  hook("texStorage2D", texture);
  hook("texStorage3D", texture);
  hook("texImage2D", (ctx, target, level, format, ...args) => {
    if (level !== 0) {
      totals.untracked++;
      return;
    }
    const [w, h] = args.length === 3 ? [args[2].width, args[2].height] : args;
    texture(ctx, target, 1, format, w, h);
  });
  hook("generateMipmap", (ctx, target) => {
    const handle = ctx.getParameter(bindings.get(target));
    const info = live.get(handle);
    if (info && info.bytes === info.base) {
      allocate("texture", handle, Math.round(info.base * 4 / 3));
    }
  });
  let draws = 0, triangles = 0;
  for (
    const name of [
      "drawArrays",
      "drawElements",
      "drawArraysInstanced",
      "drawElementsInstanced",
    ]
  ) {
    const count = name.startsWith("drawArrays") ? 2 : 1;
    const instanced = name.endsWith("Instanced");
    const original = gl[name];
    gl[name] = function (...args) {
      draws++;
      if (args[0] === G.TRIANGLES) {
        triangles += Math.floor(args[count] / 3) *
          (instanced ? args.at(-1) : 1);
      }
      return original.apply(this, args);
    };
  }
  const observer = new MutationObserver(() => {
    if (document.documentElement.dataset.ready === "yes") {
      globalThis.probe.readyMs = performance.now();
      const assets = globalThis.roam?.().assets;
      if (assets) {
        const { network, cache, embedded } = assets;
        globalThis.probe.assetBytes = { network, cache, embedded };
      }
      observer.disconnect();
    }
  });
  observer.observe(document, {
    subtree: true,
    attributes: true,
    attributeFilter: ["data-ready"],
  });
  // Frame intervals alone cannot distinguish a busy main thread from GPU
  // latency. Keep only the timing fields, including tasks during map travel.
  const tasks = [];
  const record = (entries) => {
    for (const { startTime, duration } of entries) {
      tasks.push({ startTime, duration });
    }
  };
  const observerTasks = new PerformanceObserver((list) =>
    record(list.getEntries())
  );
  observerTasks.observe({ type: "longtask", buffered: true });
  globalThis.probe = {
    totals,
    longTasks() {
      record(observerTasks.takeRecords());
      observerTasks.disconnect();
      return tasks;
    },
    sample(ms) {
      return new Promise((resolve, reject) => {
        const rows = [];
        const timeout = setTimeout(
          () => reject(Error("No rendered frames in sampling window")),
          ms + 10000,
        );
        let start, last;
        const capture = (now) => {
          if (draws) {
            if (last !== undefined) {
              rows.push([
                Math.round((now - last) * 100) / 100,
                draws,
                triangles,
              ]);
            }
            start ??= now;
            last = now;
            draws = triangles = 0;
            if (now - start >= ms) {
              clearTimeout(timeout);
              resolve(rows);
              return;
            }
          }
          requestAnimationFrame(capture);
        };
        draws = triangles = 0;
        requestAnimationFrame(capture);
      });
    },
  };
}

function summarize(rows) {
  const timings = rows.map((row) => row[0]);
  const percentile = (column, p) => {
    const sorted = rows.map((row) => row[column]).sort((a, b) => a - b);
    return rounded(sorted[Math.ceil(rows.length * p) - 1]);
  };
  const total = timings.reduce((a, b) => a + b);
  return {
    frames: rows.length,
    fps: rounded(1000 * rows.length / total),
    p50: percentile(0, .5),
    p95: percentile(0, .95),
    p99: percentile(0, .99),
    over50: timings.filter((ms) => ms > 50).length,
    draws: percentile(1, .5),
    triangles: percentile(2, .5),
  };
}

async function travel(page, id, axis) {
  const activate = (node, position) =>
    mobile ? node.tap({ position }) : node.click({ position });
  await activate(page.locator("#compass"));
  const chart = page.locator("#chart");
  await chart.waitFor();
  const pin = await page.evaluate(
    (id) => roam().stops.find((s) => s.id === id).pin,
    id,
  );
  assert.ok(pin, id);
  if (mobile) {
    await activate(chart, pin);
    await page.locator("#pin").waitFor();
  }
  const start = performance.now();
  await activate(chart, pin);
  await page.waitForFunction(({ id, axis }) => {
    const { player, stops } = roam();
    const p = stops.find((s) => s.id === id);
    return !document.getElementById("chart").clientHeight &&
      Math.hypot(player.x - p.x, player[axis] - p[axis]) < 1;
  }, { id, axis });
  return { id, ms: Math.round(performance.now() - start) };
}

// Chromium reports response headers and possibly some body bytes with the
// response, then increments for streamed chunks. Use the final value when
// available, retaining reported partial traffic for aborted zone requests.
async function trackTraffic(cdp, url) {
  const pending = new Map();
  let received = 0, completed = 0, failed = 0;
  cdp.on("Network.requestWillBeSent", ({ requestId, request }) => {
    if (request.url.startsWith(url)) pending.set(requestId, 0);
  });
  cdp.on("Network.responseReceived", ({ requestId, response }) => {
    if (pending.has(requestId)) {
      pending.set(requestId, Math.max(0, response.encodedDataLength));
    }
  });
  cdp.on("Network.dataReceived", ({ requestId, encodedDataLength }) => {
    if (pending.has(requestId)) {
      pending.set(requestId, pending.get(requestId) + encodedDataLength);
    }
  });
  cdp.on("Network.loadingFinished", ({ requestId, encodedDataLength }) => {
    if (!pending.delete(requestId)) return;
    received += encodedDataLength;
    completed++;
  });
  cdp.on("Network.loadingFailed", ({ requestId }) => {
    if (!pending.has(requestId)) return;
    received += pending.get(requestId);
    pending.delete(requestId);
    failed++;
  });
  await cdp.send("Network.enable");
  return () => {
    let httpBytes = received;
    for (const bytes of pending.values()) httpBytes += bytes;
    return { httpBytes, completed, failed, pending: pending.size };
  };
}

async function measure(context, edition, url) {
  const page = await context.newPage();
  const axis = edition === "classic" ? "y" : "z";
  const errors = [];
  page.on("pageerror", (e) => {
    console.error(e);
    errors.push(e.message);
  });
  const cdp = await page.context().newCDPSession(page);
  const traffic = url.startsWith("http:")
    ? await trackTraffic(cdp, url)
    : undefined;
  await page.addInitScript(instrument);
  const stages = [];
  async function sample(stage, key) {
    if (key) await page.keyboard.down(key);
    const frames = await page.evaluate(() => globalThis.probe.sample(3000));
    if (key) await page.keyboard.up(key);
    const { player, quality, pixels, totals, assets } = await page.evaluate(
      () => {
        const { player, quality, env, assets } = roam();
        const canvas = document.getElementById("game");
        return {
          player,
          quality: env?.quality ?? quality,
          pixels: canvas.width + "×" + canvas.height,
          totals: globalThis.probe.totals,
          assets,
        };
      },
    );
    const network = traffic?.();
    await cdp.send("HeapProfiler.collectGarbage");
    const heap = await cdp.send("Runtime.getHeapUsage");
    const metrics = {
      stage,
      pixels,
      quality,
      ...summarize(frames),
      jsMiB: mib(heap.usedSize),
      backingMiB: mib(heap.backingStorageSize),
      textureMiB: mib(totals.texture),
      bufferMiB: mib(totals.buffer),
      untracked: totals.untracked,
    };
    const { loaded, ...assetBytes } = assets ?? {};
    stages.push({ metrics, player, loaded, frames, network, assetBytes });
    return player;
  }
  try {
    await page.goto(url + "?lang=zh#landmark=entrance", { timeout: 60000 });
    await page.waitForSelector("html[data-ready=yes],html[data-error]", {
      timeout: 60000,
    });
    const start = await page.evaluate(() => {
      const gl = document.getElementById("game").getContext("webgl2");
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      return {
        build: document.querySelector('meta[name="game-build"]').content,
        readyMs: Math.round(globalThis.probe.readyMs),
        renderer: info
          ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
          : gl.getParameter(gl.RENDERER),
        origin: roam().origin,
        assetBytes: globalThis.probe.assetBytes,
      };
    });
    if (traffic) start.network = traffic();
    assert.equal(start.origin, "entrance");
    assert.ok(start.readyMs > 0);
    const startupMetrics = async () => {
      const longTasks = await page.evaluate(() => globalThis.probe.longTasks());
      const startupBlockingMs = rounded(
        longTasks.reduce((sum, task) =>
          sum +
          Math.max(
            0,
            Math.min(task.duration, start.readyMs - task.startTime) - 50,
          ), 0),
      );
      return { longTasks, startupBlockingMs };
    };
    if (startupOnly) {
      // Collect the task containing ready, including its asynchronous observer
      // callback. Ignore all work after ready in the blocking calculation.
      await page.waitForTimeout(200);
      assert.deepEqual(errors, []);
      const metrics = await startupMetrics();
      console.log(
        edition,
        start.readyMs,
        metrics.startupBlockingMs,
        start.assetBytes,
      );
      return { edition, ...start, ...metrics };
    }
    console.log(edition, start);
    await page.evaluate(() => globalThis.probe.sample(3000));
    const before = await sample("settled");
    assert.equal(before.firstPerson, 1);
    const spawn = await page.evaluate(() =>
      roam().stops.find((s) => s.id === "entrance")
    );
    assert.ok(
      Math.hypot(before.x - spawn.x, before[axis] - spawn[axis]) < 1,
      "Expected Central Square",
    );
    const walk = await sample("walk", "w");
    const turn = await sample("turn", "ArrowLeft");
    const walked = rounded(
      Math.hypot(walk.x - before.x, walk[axis] - before[axis]),
    );
    const angle = turn.yaw - walk.yaw;
    const headingChange = rounded(
      Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))),
    );
    assert.ok(walked > .3 && headingChange > .02, "Expected movement and turn");
    const visits = [];
    const returns = [];
    let baseline;
    for (let lap = 1; lap <= laps; lap++) {
      for (const id of ["lake", "library", "nanming", "lake", "entrance"]) {
        visits.push({ lap, ...await travel(page, id, axis) });
      }
      await page.evaluate(() => globalThis.probe.sample(1500));
      const last = await sample(lap === 1 ? "returned" : "returned-" + lap);
      assert.ok(
        Math.hypot(last.x - before.x, last[axis] - before[axis]) < 1,
        "Return to Central Square",
      );
      const { metrics, network, assetBytes } = stages.at(-1);
      baseline ??= metrics;
      const delta = {};
      for (const key of ["jsMiB", "backingMiB", "textureMiB", "bufferMiB"]) {
        delta[key] = rounded(metrics[key] - baseline[key]);
      }
      returns.push({ lap, delta, network, assetBytes });
    }
    assert.deepEqual(errors, []);
    console.log({ walked, headingChange, visits });
    console.table(stages.map((s) => s.metrics));
    console.log("Returns", returns);
    const { longTasks, startupBlockingMs } = await startupMetrics();
    console.log({ startupBlockingMs, longTasks: longTasks.length });
    return {
      edition,
      ...start,
      startupBlockingMs,
      longTasks,
      walked,
      headingChange,
      visits,
      stages,
      returns,
    };
  } finally {
    await page.close();
  }
}

// Exercise real localhost requests and cache storage for the web edition.
// Keep both local file editions offline with the network disabled.
const server = serveWorld(dist);
const browser = await chromium.launch(
  Deno.env.get("CI") ? {} : { channel: "chromium" },
);
try {
  const report = {
    version: browser.version(),
    viewport,
    mobile,
    laps,
    warm,
    runs: [],
  };
  console.log(report.version, viewport, mobile ? "emulated touch" : "desktop");
  const local = (file) => pathToFileURL(resolve(dist, file)).href;
  for (
    const [name, url] of [
      ["classic", local("classic/index.html")],
      ["online", "http://127.0.0.1:" + server.addr.port + "/"],
      ["desktop", local("desktop/index.html")],
    ]
  ) {
    if (startupOnly && name !== "online") continue;
    const context = await browser.newContext({
      viewport,
      deviceScaleFactor: 1,
      hasTouch: mobile,
      isMobile: mobile,
      offline: name !== "online",
    });
    try {
      report.runs.push(await measure(context, name, url));
      if (name === "online" && warm) {
        for (let i = 0; i < (startupOnly ? laps : 1); i++) {
          report.runs.push(await measure(context, "online-warm", url));
        }
      }
    } finally {
      await context.close();
    }
  }
  const output = Deno.env.get("WORLD_REPORT");
  if (output) {
    await Deno.writeTextFile(output, JSON.stringify(report, null, 2) + "\n");
  }
} finally {
  await browser.close();
  await server.shutdown();
}
