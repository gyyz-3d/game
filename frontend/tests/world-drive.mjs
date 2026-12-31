// Follow public input handlers in the packaged game. No jumps or fixed time step.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const [entry, mode, output] = Deno.args;
assert.ok(mode === "walk" || mode === "car");
const driving = mode === "car";
const trace = Deno.env.get("WORLD_TRACE") === "1";
const continuous = Deno.env.get("WORLD_CONTINUOUS") === "1";
const viewport = { width: 1280, height: 720 };
const route = driving
  ? [
    [185, 439],
    [292, 440],
    [395, 442],
    [500, 444],
    [500, 578],
    [318, 590],
    [265, 590],
    [180, 572],
    [182, 510],
  ]
  : [[243, 441], [242, 471], [260, 473], [260, 500], [259, 541], [180, 542], [
    185,
    439,
  ]];
// Repeat the same walk/sprint pair for longer comparisons.
const laps = Number(Deno.env.get("WORLD_LAPS") ?? (driving ? 5 : 2));
assert.ok(Number.isSafeInteger(laps) && laps > 0);
const browser = await chromium.launch(
  Deno.env.get("CI") ? {} : { channel: "chromium" },
);
try {
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: 1,
    offline: true,
  });
  const cdp = await page.context().newCDPSession(page);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "log" && m.text().startsWith("leg ")) {
      console.log(m.text());
    }
    if (m.type() === "error") errors.push(m.text());
  });
  await page.addInitScript(() =>
    localStorage.setItem(
      "gyyz-environment-v1",
      JSON.stringify({ models: "high", effects: "high" }),
    )
  );
  const scene = driving
    ? "231.61,.12,507.8,-.075,-.12,0,660,1,0"
    : "185,.12,439,-1.57,.08,0,660,1,0";
  if (trace) {
    // Track immutable texture storage without retaining WebGL handles,
    // polling GPU state or changing the game. This is allocation accounting,
    // not a measurement of resident GPU memory.
    await page.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype;
      const {
        activeTexture,
        bindTexture,
        texStorage2D,
        texStorage3D,
        deleteTexture,
      } = gl;
      const owned = new WeakMap();
      const bindings = new WeakMap();
      let bytes = 0, peak = 0, untracked = 0, count = 0;
      function state(ctx) {
        let s = bindings.get(ctx);
        if (!s) {
          s = { unit: ctx.TEXTURE0, units: new Map() };
          bindings.set(ctx, s);
        }
        return s;
      }
      gl.activeTexture = function (unit) {
        state(this).unit = unit;
        return activeTexture.call(this, unit);
      };
      gl.bindTexture = function (target, texture) {
        const s = state(this);
        s.units.set(s.unit * 65536 + target, texture);
        return bindTexture.call(this, target, texture);
      };
      function add(ctx, target, levels, format, w, h, d = 1) {
        const s = state(ctx), id = s.units.get(s.unit * 65536 + target);
        if (!id || owned.has(id)) return;
        const size = ({
          [ctx.R8]: 1,
          [ctx.RG8]: 2,
          [ctx.RGB8]: 3,
          [ctx.RGBA8]: 4,
          [ctx.SRGB8_ALPHA8]: 4,
          [ctx.RGBA16F]: 8,
          [ctx.RGBA32F]: 16,
          [ctx.R16F]: 2,
          [ctx.R32F]: 4,
          [ctx.RG16F]: 4,
          [ctx.DEPTH_COMPONENT16]: 2,
          [ctx.DEPTH_COMPONENT24]: 4,
          [ctx.DEPTH_COMPONENT32F]: 4,
          [ctx.DEPTH24_STENCIL8]: 4,
        })[format];
        if (!size) {
          untracked++;
          return;
        }
        let n = 0;
        for (let i = 0; i < levels; i++) {
          n += size * w * h * d;
          w = Math.max(1, w >> 1);
          h = Math.max(1, h >> 1);
          if (target === ctx.TEXTURE_3D) d = Math.max(1, d >> 1);
        }
        if (target === ctx.TEXTURE_CUBE_MAP) n *= 6;
        owned.set(id, n);
        count++;
        bytes += n;
        peak = Math.max(peak, bytes);
      }
      gl.texStorage2D = function (...args) {
        add(this, ...args);
        return texStorage2D.apply(this, args);
      };
      gl.texStorage3D = function (...args) {
        add(this, ...args);
        return texStorage3D.apply(this, args);
      };
      gl.deleteTexture = function (texture) {
        const units = state(this).units;
        for (const [slot, bound] of units) {
          if (bound === texture) units.delete(slot);
        }
        if (owned.has(texture)) {
          count--;
          bytes -= owned.get(texture);
          owned.delete(texture);
        }
        return deleteTexture.call(this, texture);
      };
      globalThis.textureStorage = () => ({
        count,
        untracked,
        MiB: +(bytes / 1048576).toFixed(2),
        peakMiB: +(peak / 1048576).toFixed(2),
      });
    });
  }
  await page.goto(
    pathToFileURL(resolve(entry)).href + "?place=dezhong&scene=" + scene,
  );
  await page.waitForSelector("html[data-ready=yes]", { timeout: 60000 });
  await page.waitForTimeout(3000);
  if (driving) {
    await page.keyboard.press("f");
    await page.waitForFunction(() =>
      roam().player.mode === "car" && !roam().transitioning
    );
  }
  const info = await page.evaluate(() => {
    const canvas = document.getElementById("game"),
      g = canvas.getContext("webgl2"),
      ext = g.getExtension("WEBGL_debug_renderer_info");
    return {
      renderer: g.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? g.RENDERER),
      build: document.querySelector('meta[name="game-build"]').content,
      pixels: [canvas.width, canvas.height],
      initial: roam().player,
    };
  });
  console.log(info);
  const sample = async (points, fast = false, loops = 1) =>
    await page.evaluate(
      ({ points, mode, fast, trace, loops }) =>
        new Promise((resolve, reject) => {
          const car = mode === "car";
          const held = new Set();
          function toggle(key, on) {
            if (held.has(key) === on) return;
            if (on) held.add(key);
            else held.delete(key);
            window.dispatchEvent(
              new KeyboardEvent(on ? "keydown" : "keyup", {
                code: key,
                bubbles: true,
                cancelable: true,
              }),
            );
          }
          const frames = [], samples = [], changes = [], crossings = [];
          let lapStart = 0, lapOrigin = 0;
          let first,
            last,
            previous,
            next = 0,
            leg = 0,
            total = 0,
            known = "",
            still = 0;
          // Large frame gaps can come from outside the main thread. Keep
          // browser task records separate and use the same lap clock.
          const tasks = [], gaps = [], longFrames = [];
          // A delayed callback can also follow a long rendering opportunity
          // split over several short tasks. Keep only timings, never entries
          // or frame script objects, and feature-detect this optional trace.
          const frameTimings = (entries) => {
            for (const e of entries) {
              if (first === undefined || e.startTime < first) continue;
              longFrames.push({
                ms: Math.round(e.startTime - first),
                duration: e.duration,
                blocked: e.blockingDuration,
                render: e.renderStart
                  ? Math.round(e.renderStart - first)
                  : null,
                scripts: e.scripts.reduce((sum, s) => sum + s.duration, 0),
              });
            }
          };
          const animation = trace &&
              PerformanceObserver.supportedEntryTypes.includes(
                "long-animation-frame",
              )
            ? new PerformanceObserver((list) => frameTimings(list.getEntries()))
            : null;
          animation?.observe({ type: "long-animation-frame" });
          const record = (entries) => {
            for (const { startTime, duration } of entries) {
              if (first !== undefined && startTime >= first) {
                tasks.push({ ms: Math.round(startTime - first), duration });
              }
            }
          };
          const observer = trace
            ? new PerformanceObserver((list) => record(list.getEntries()))
            : null;
          observer?.observe({ type: "longtask" });
          const release = () => {
            for (const k of held) toggle(k, false);
            if (animation) {
              frameTimings(animation.takeRecords());
              animation.disconnect();
            }
            if (observer) {
              record(observer.takeRecords());
              observer.disconnect();
            }
          };
          function frame(now) {
            const { player: p, assets, buffers, drawCalls, triangles, env } =
              roam();
            first ??= now;
            const elapsed = now - first;
            const d = previous
              ? Math.hypot(p.x - previous.x, p.z - previous.z)
              : 0;
            total += d;
            const dt = now - (last ?? now);
            if (previous) frames.push(Math.round(dt * 10) / 10);
            if (trace && dt > 50) {
              gaps.push({
                ms: Math.round(elapsed),
                gap: +dt.toFixed(1),
                x: +p.x.toFixed(2),
                z: +p.z.toFixed(2),
                loaded: assets.loaded,
                surfaces: roam().surfaces,
                callbackDelay: +(performance.now() - now).toFixed(1),
                drawCalls,
                triangles,
                ...buffers,
              });
            }
            still = d < .001 ? still + dt : 0;
            last = now;
            previous = p;
            if (
              still > 5200 || elapsed - lapStart > 300000 || d > 3 ||
              !Number.isFinite(total) || p.mode !== mode || p.swimming ||
              env.models !== 2 || env.quality !== 2
            ) {
              release();
              reject(Error(JSON.stringify({ leg, p, elapsed, still, d, env })));
              return;
            }
            if (elapsed >= next) {
              next = elapsed + 200;
              samples.push({
                ms: Math.round(elapsed),
                x: +p.x.toFixed(2),
                z: +p.z.toFixed(2),
                speed: +p.speed.toFixed(2),
                triangles,
                drawCalls,
                windowRooms: roam().windowRooms,
                ...buffers,
              });
              const loaded = assets.loaded.sort();
              if (loaded.join() !== known) {
                known = loaded.join();
                changes.push({ ms: Math.round(elapsed), loaded });
              }
            }
            const [x, z] = points[leg], dist = Math.hypot(p.x - x, p.z - z);
            const fine = car && points.length === 2 && leg === 0;
            const at = dist < (fine ? .27 : car ? 2 : fast ? 1.3 : .6);
            if (at) {
              console.log(
                "leg " +
                  [
                    leg,
                    p.x.toFixed(2),
                    p.z.toFixed(2),
                    Math.round(elapsed),
                    Math.round(total),
                  ].join(" "),
              );
              if (++leg === points.length && loops > 1) {
                crossings.push({
                  frame: frames.length,
                  fast,
                  ms: Math.round(elapsed),
                  metres: +(total - lapOrigin).toFixed(2),
                  ...buffers,
                  immutable: globalThis.textureStorage?.(),
                  loaded: assets.loaded.slice().sort(),
                });
                if (crossings.length < loops) {
                  // Keep steering on this frame. No key release, automation
                  // round trip, heap sampling or forced GC between circuits.
                  leg = 0;
                  lapStart = elapsed;
                  lapOrigin = total;
                  if (!car) fast = !fast;
                }
              }
              if (leg === points.length) {
                release();
                resolve({
                  frames,
                  samples,
                  changes,
                  ...(trace ? { tasks, gaps, longFrames } : {}),
                  ...(loops > 1 ? { crossings } : {}),
                  ms: Math.round(elapsed),
                  metres: +total.toFixed(2),
                });
                return;
              }
            }
            const angle =
              Math.atan2(p.x - points[leg][0], p.z - points[leg][1]) - p.yaw;
            const delta = Math.atan2(Math.sin(angle), Math.cos(angle));
            const limit = Math.abs(delta);
            const slow = car &&
              (limit > .45 || (fine && dist < 2.4 && p.speed > 1.5) ||
                (!at && dist < .5 + p.speed * p.speed / 30 && p.speed > 3));
            toggle("ArrowLeft", delta > .018);
            toggle("ArrowRight", delta < -.018);
            toggle("ShiftLeft", fast);
            toggle("Space", slow);
            toggle("KeyW", !slow && (!fine || p.speed < 3.5));
            requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        }),
      { points, mode, fast, trace, loops },
    );
  if (driving) await sample([[227, 515.1], [182, 510]]);
  const runs = [];
  const loops = continuous ? laps : 1;
  for (let i = 0; i < laps; i += loops) {
    const fast = !driving && i % 2 === 1;
    const run = await sample(route, fast, loops);
    await page.waitForTimeout(1500);
    const live = await cdp.send("Runtime.getHeapUsage");
    const dom = await cdp.send("Memory.getDOMCounters");
    await cdp.send("HeapProfiler.collectGarbage");
    const heap = await cdp.send("Runtime.getHeapUsage");
    const state = await page.evaluate(() => {
      const { buffers, assets, player, surfaces } = roam();
      return {
        ...buffers,
        surfaces,
        immutable: globalThis.textureStorage?.(),
        loaded: assets.loaded.sort(),
        x: player.x,
        z: player.z,
      };
    });
    const retained = {
      ...state,
      jsMiB: +(heap.usedSize / 1048576).toFixed(2),
      backingMiB: +(heap.backingStorageSize / 1048576).toFixed(2),
    };
    if (state.surfaces) {
      assert.equal(state.surfaces.tiles, 6);
      assert.equal(state.surfaces.failed, 0);
    }
    runs.push({
      ...run,
      ...(loops === 1 ? { fast } : {}),
      live: {
        jsMiB: +(live.usedSize / 1048576).toFixed(2),
        backingMiB: +(live.backingStorageSize / 1048576).toFixed(2),
        ...dom,
      },
      retained,
    });
    console.log(i, run.ms, run.metres, retained, errors);
    const minMetres = driving ? 850 : 340;
    assert.ok(run.metres > minMetres * loops);
    if (loops > 1) {
      assert.equal(run.crossings.length, loops);
      for (const lap of run.crossings) assert.ok(lap.metres > minMetres);
    }
    assert.deepEqual(errors, []);
    await Deno.writeTextFile(
      output,
      JSON.stringify({
        ...info,
        version: browser.version(),
        viewport,
        mode,
        route,
        laps,
        continuous,
        runs,
        errors,
      }) + "\n",
    );
  }
} finally {
  await browser.close();
}
