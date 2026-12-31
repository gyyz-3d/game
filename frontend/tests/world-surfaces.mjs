// Run against the packaged desktop directory, with the network disabled.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const count = Number(Deno.env.get("WORLD_CYCLES") ?? 6);
assert.ok(Number.isSafeInteger(count) && count > 0);
const browser = await chromium.launch({
  channel: Deno.env.get("CI") ? undefined : "chromium",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    offline: true,
  });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 200));
  });
  await page.addInitScript(() =>
    localStorage.setItem(
      "gyyz-environment-v1",
      JSON.stringify({ models: "high", effects: "high" }),
    )
  );
  const entry = resolve(import.meta.dirname, "../../dist/desktop/index.html");
  const url = pathToFileURL(entry).href +
    "?lang=en&place=dezhong&scene=232.5,.12,504,-.035,.06,1,660,1,0";
  const inspector = await page.context().newCDPSession(page);
  const waitForMaterials = async () => {
    await page.waitForSelector("html[data-ready=yes]");
    await page.waitForFunction(() => {
      const { surfaces, assets } = roam();
      return surfaces.tiles === 6 && surfaces.view >= 0 &&
        surfaces.view === surfaces.requested &&
        assets.loaded.includes("hd-details-courts");
    });
    await page.waitForTimeout(550);
    assert.deepEqual(await page.evaluate(() => exterior()), [
      1,
      8,
      8,
      8,
      8,
      8,
    ]);
  };
  const measure = async () => {
    await inspector.send("HeapProfiler.collectGarbage");
    const { usedSize, backingStorageSize } = await inspector.send(
      "Runtime.getHeapUsage",
    );
    const dom = await inspector.send("Memory.getDOMCounters");
    const { surfaces, buffers, assets } = await page.evaluate(() => roam());
    assert.equal(surfaces.failed, 0);
    return {
      ...dom,
      ...buffers,
      ...surfaces,
      loaded: assets.loaded.sort(),
      jsMiB: +(usedSize / 1048576).toFixed(2),
      backingMiB: +(backingStorageSize / 1048576).toFixed(2),
    };
  };
  // Track actual WebGL allocations rather than just completed file reads.
  await page.addInitScript(() => {
    const api = WebGL2RenderingContext.prototype;
    const volumes = new Set(), fields = new Set(), tiles = new Map();
    let bound2D;
    // Track uploads, not the canvases themselves. A scene may keep two
    // atlases for the bridge, but neither should survive leaving the room.
    const boards = new Map();
    const menus = new Map();
    globalThis.passMaps = () => Array.from(menus.values());
    globalThis.lessonMaps = () => Array.from(boards.values());
    const copy = api.texSubImage2D;
    api.texSubImage2D = function (...args) {
      const source = args.at(-1);
      if (
        source instanceof HTMLCanvasElement && args[1] === 0 &&
        (source.width === 1536 || source.width === 2048) &&
        source.width === 2 * source.height
      ) boards.set(bound2D, source.width);
      if (
        source instanceof HTMLCanvasElement && args[1] === 0 &&
        (source.width === 1024 || source.width === 768) &&
        source.width * 105 === source.height * 64
      ) menus.set(bound2D, source.width);
      const strips = tiles.get(bound2D);
      if (strips && args[0] === this.TEXTURE_2D && args[1] === 0) {
        if (
          args[2] !== 0 || args[3] !== strips.length * 256 ||
          args[4] !== 2048 || args[5] !== 256
        ) throw Error("Broken material strip");
        strips.push(args[3]);
      }
      return copy.apply(this, args);
    };
    let bound;
    const { bindTexture, texStorage2D, texStorage3D, deleteTexture } = api;
    globalThis.probeUploads = 0;
    api.texStorage2D = function (...args) {
      if (
        args[2] === this.RGBA8 && args[3] === 2048 && args[4] === 2048 &&
        args[1] === 12
      ) tiles.set(bound2D, []);
      if (args[3] === 4 * args[4] && args[4] >= 512) {
        if (args[1] !== 12 || args[3] !== 2048 || args[4] !== 512) {
          throw Error("Unexpected reflection atlas size");
        }
        globalThis.probeUploads++;
      }
      return texStorage2D.apply(this, args);
    };
    api.bindTexture = function (target, texture) {
      if (target === this.TEXTURE_3D) bound = texture;
      if (target === this.TEXTURE_2D) bound2D = texture;
      return bindTexture.call(this, target, texture);
    };
    api.texStorage3D = function (...args) {
      if (args[0] === this.TEXTURE_3D && args[3] === 256 && args[5] === 256) {
        volumes.add(bound);
      }
      if (
        args[0] === this.TEXTURE_3D && args[3] === 256 && args[4] === 256 &&
        args[5] === 128
      ) fields.add(bound);
      return texStorage3D.apply(this, args);
    };
    api.deleteTexture = function (texture) {
      boards.delete(texture);
      menus.delete(texture);
      volumes.delete(texture);
      fields.delete(texture);
      tiles.delete(texture);
      return deleteTexture.call(this, texture);
    };
    globalThis.roomVolumes = () => volumes.size;
    globalThis.exterior =
      () => [fields.size, ...Array.from(tiles.values(), (s) => s.length)];
  });
  await page.goto(url);
  await waitForMaterials();
  const initial = await measure();
  assert.equal(await page.evaluate(() => probeUploads), 1);
  const cycles = [];
  for (let i = 0; i < count; i++) {
    const name = i % 2 ? "Visual effects" : "Model detail";
    await page.locator('[data-do="menu"]').first().click();
    await page.locator('#body [data-do="graphics"]').click();
    const group = page.getByRole("radiogroup", { name, exact: true });
    await group.getByRole("radio", { name: "Low", exact: true }).click();
    // Stay in the paused settings screen. Closing it would run the stream
    // and could conceal a delayed release.
    const paused = await measure();
    assert.equal(paused.tiles, 0);
    assert.deepEqual(await page.evaluate(() => exterior()), [0]);
    assert.equal(paused.view, -1);
    assert.equal(paused.requested, -1);
    assert.ok(paused.textures <= initial.textures - 8);
    await group.getByRole("radio", { name: "High", exact: true }).click();
    await page.locator('#body [data-do="close"]').click();
    await waitForMaterials();
    const restored = await measure();
    assert.equal(await page.evaluate(() => probeUploads), i + 2);
    cycles.push({ name, paused, restored });
    assert.ok(restored.textures <= initial.textures + 1);
  }
  assert.deepEqual(errors, []);
  const rooms = [];
  for (let index = 0; index < 9; index++) {
    await page.keyboard.press("i");
    await page.locator('[data-room="' + index + '"]').click();
    await page.waitForFunction(
      (id) => roam().player.room === id && roomVolumes() === 1,
      index,
    );
    const room = await measure();
    assert.equal(room.tiles, 0);
    assert.deepEqual(await page.evaluate(() => exterior()), [0]);
    if (index === 0 || index === 1) {
      // Both the lesson boards and canteen signs should be in view when
      // entering. Switching model tier must retire the previous atlas.
      const checkBoard = async (size) => {
        await page.waitForFunction(([room, width]) => {
          const maps = room === 0 ? lessonMaps() : passMaps();
          return maps.length === 1 && maps[0] === width;
        }, [index, index === 0 ? size : size / 2]);
      };
      await checkBoard(2048);
      await page.locator('[data-do="menu"]').first().click();
      await page.locator('#body [data-do="graphics"]').click();
      const group = page.getByRole("radiogroup", {
        name: "Model detail",
        exact: true,
      });
      await group.getByRole("radio", { name: "Mid", exact: true }).click();
      await checkBoard(1536);
      await group.getByRole("radio", { name: "High", exact: true }).click();
      await checkBoard(2048);
      await page.locator('#body [data-do="close"]').click();
      await page.waitForFunction(() => roomVolumes() === 1);
    }
    if (index === 0 || index === 2) {
      await page.locator('[data-do="menu"]').first().click();
      await page.locator('#body [data-do="graphics"]').click();
      const group = page.getByRole("radiogroup", {
        name: index === 0 ? "Visual effects" : "Model detail",
        exact: true,
      });
      await group.getByRole("radio", { name: "Low", exact: true }).click();
      await page.waitForFunction(() => roomVolumes() === 0);
      await group.getByRole("radio", { name: "High", exact: true }).click();
      await page.locator('#body [data-do="close"]').click();
      await page.waitForFunction(() => roomVolumes() === 1);
    }
    await page.keyboard.press("Escape");
    await page.locator('#body [data-do="leave"]').click();
    await page.waitForFunction(() =>
      roam().player.room === -1 && roomVolumes() === 0
    );
    assert.deepEqual(await page.evaluate(() => lessonMaps()), []);
    assert.deepEqual(await page.evaluate(() => passMaps()), []);
    rooms.push(room);
  }
  await page.goto(url);
  await waitForMaterials();
  assert.deepEqual(errors, []);
  // The CPU copy was freed on upload. The recovery path must recreate maps
  // with a clean reload, even when the browser restores the context first.
  const canLose = await page.evaluate(() => {
    const gl = document.getElementById("game").getContext("webgl2");
    const ext = gl.getExtension("WEBGL_lose_context");
    if (!ext) return false;
    gl.canvas.addEventListener("webglcontextlost", () => {
      setTimeout(() => ext.restoreContext(), 100);
    }, { once: true });
    ext.loseContext();
    return true;
  });
  assert.ok(canLose);
  await page.waitForSelector("html[data-error=load] #reload");
  const elapsed = await page.evaluate(() => roam().env.elapsed);
  await page.setViewportSize({ width: 1140, height: 668 });
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange"))
  );
  await page.waitForTimeout(350);
  assert.equal(await page.evaluate(() => roam().env.elapsed), elapsed);
  assert.equal((await measure()).tiles, 0);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /WebGL context lost/);
  await Promise.all([
    page.waitForEvent("load"),
    page.locator("#reload").click(),
  ]);
  await waitForMaterials();
  const reloaded = await measure();
  assert.equal(errors.length, 1);
  console.log(JSON.stringify({ initial, cycles, rooms, reloaded }, null, 2));
} finally {
  await browser.close();
}
