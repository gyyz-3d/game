// Public UI only. The cross-repo suite checks complete round trips and all four spawns.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { serveWorld } from "./world-server.mjs";

const server = serveWorld();
const browser = await chromium.launch({
  channel: Deno.env.get("CI") ? undefined : "chromium",
  args: ["--enable-unsafe-swiftshader"],
});
const failures = [];
async function client(url, touch = false) {
  const page = await browser.newPage({
    viewport: touch ? { width: 375, height: 812 } : { width: 960, height: 600 },
    isMobile: touch,
    hasTouch: touch,
    // Limit software rasterization in CI without changing the CSS viewport,
    // asset tier or simulation. Performance runs use the full drawing buffer.
    deviceScaleFactor: Deno.env.get("CI") ? .5 : 1,
    colorScheme: touch ? "dark" : "light",
  });
  page.setDefaultTimeout(45000);
  const traffic = [];
  page.on("pageerror", (e) => failures.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") failures.push(m.text().slice(0, 200));
  });
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) traffic.push(r.url());
  });
  if (url.startsWith("file:")) await page.context().setOffline(true);
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("html[data-ready],html[data-error]");
  assert.equal(await page.locator("html").getAttribute("data-ready"), "yes");
  return { page, traffic };
}
const button = (page, action) =>
  page.locator('#body [data-do="' + action + '"]');
const group = (page, name) =>
  page.getByRole("radiogroup", { name, exact: true });
const option = (page, name, value) =>
  group(page, name).getByRole("radio", { name: value, exact: true });
const state = (page) => page.evaluate(() => roam());
const url = "http://127.0.0.1:" + server.addr.port + "/";
async function travel(page, id) {
  await page.keyboard.press("k");
  await page.getByRole("searchbox").fill(id);
  await page.locator('[data-travel="' + id + '"]').click();
  await page.waitForFunction(
    (id) => roam().nearest === id && !document.querySelector("#game").inert,
    id,
  );
}

async function campus() {
  const { page, traffic } = await client(url + "?lang=en#landmark=entrance");
  const key = (k) => page.keyboard.press(k);
  await key("t");
  await option(page, "Sky", "Rain").click();
  await button(page, "graphics").click();
  await option(page, "Model detail", "Mid").click();
  await option(page, "Visual effects", "High").click();
  await key("Escape");
  assert.ok(
    await button(page, "graphics").evaluate((e) =>
      e === document.activeElement
    ),
  );
  await button(page, "close").click();
  await page.waitForFunction(() =>
    roam().reflection.active && roam().reflection.updates > 0
  );
  let r = await state(page);
  assert.equal(r.env.models, 1);
  assert.equal(r.env.quality, 2);
  assert.equal(traffic.some((path) => path.endsWith(".mp3")), false);
  await key("t");
  await option(page, "Snow", "Heavy").click();
  await button(page, "close").click();
  await page.waitForFunction(() =>
    roam().env.season === "winter" && !roam().reflection.active
  );
  assert.equal((await state(page)).env.sky, "clear");
  // The weather checks above exercise high effects. On software WebGL,
  // keep the vehicle animation running at its normal simulation step.
  await key("t");
  await option(page, "Snow", "Clear").click();
  await button(page, "graphics").click();
  await option(page, "Visual effects", "Low").click();
  await button(page, "close").click();
  await page.setViewportSize({ width: 640, height: 480 });
  await key("x");
  await page.waitForFunction(() => roam().player.mode === "fly");
  await page.keyboard.down("Space");
  await page.waitForFunction(() => roam().player.altitude > 4);
  await page.keyboard.up("Space");
  await key("x");
  await page.waitForFunction(() => roam().player.landing);
  await key("x");
  assert.equal((await state(page)).player.landing, false);
  await key("x");
  await page.waitForFunction(() =>
    roam().player.grounded && roam().player.mode === "walk"
  );
  await key("z");
  await button(page, "drive1").click();
  await page.waitForFunction(
    () => roam().player.mode === "car" && !roam().transitioning,
    undefined,
    { timeout: 120000 },
  );
  await key("c");
  assert.ok((await state(page)).open);
  await key("v");
  await page.waitForFunction(() => roam().vehicle === "cabin");
  assert.ok((await state(page)).open);
  await key("f");
  await page.waitForFunction(
    () => roam().player.mode === "walk" && !roam().transitioning,
    undefined,
    { timeout: 120000 },
  );
  await key("i");
  await page.locator('[data-room="7"]').click();
  await page.waitForFunction(() => roam().player.room === 7);
  await key("g");
  assert.ok((await state(page)).activity);
  await key("Escape");
  await button(page, "leave").click();
  await key("k");
  await page.getByRole("searchbox").fill("ＹＹＨ");
  await page.locator('[data-travel="lake"]').click();
  await page.waitForFunction(() =>
    roam().nearest === "lake" && !document.querySelector("#game").inert
  );
  await key("g");
  await page.waitForFunction(() => roam().player.swimming);
  await page.keyboard.down("c");
  await page.waitForFunction(() => roam().player.depth > .3);
  await page.keyboard.up("c");
  await key("g");
  await page.waitForFunction(() => !roam().player.swimming);
  await travel(page, "residences");
  await key("g");
  assert.ok((await state(page)).watchingCat);
  await key("g");
  const suit = (await state(page)).suit;
  await key("u");
  assert.notEqual((await state(page)).suit, suit);
  await travel(page, "dezhong");
  await key("g");
  await page.waitForFunction(() => roam().player.room === 0);
  assert.ok((await state(page)).roomPopulation > 0);
  await key("Escape");
  await button(page, "leave").click();
  assert.equal((await state(page)).player.room, -1);
  await travel(page, "district-64");
  await key("g");
  await page.waitForFunction(() => roam().player.swimming);
  await page.keyboard.down("c");
  await page.waitForFunction(() => roam().player.depth > .3);
  await page.keyboard.up("c");
  await key("g");
  await page.waitForFunction(() =>
    !roam().player.swimming && roam().player.outside
  );
  r = await state(page);
  assert.equal(r.origin, "entrance");
  assert.ok(
    !traffic.some((p) => p.includes("engine.wasm") || p.includes("/high/")),
  );
  console.log(
    "Campus: weather, reflection, cabin, gym, lake, residence, classroom, district swimming, origin",
  );
  await page.close();
}

async function offline(file, edition, touch) {
  const target =
    pathToFileURL(resolve(import.meta.dirname, "../../dist", file)).href;
  const { page, traffic } = await client(
    target + "?lang=en&place=yiqun-model",
    touch,
  );
  const hit = (locator) => touch ? locator.tap() : locator.click();
  await hit(page.locator('[data-do="menu"]').first());
  await hit(button(page, "graphics"));
  const high = edition === "desktop";
  assert.equal(
    await group(page, "Model detail").getByRole("radio").count(),
    high ? 4 : 3,
  );
  await hit(option(page, "Model detail", high ? "High" : "Mid"));
  await hit(option(page, "Visual effects", "Low"));
  await hit(button(page, "close"));
  await page.waitForFunction(
    (key) => roam().assets.loaded.includes(key),
    high ? "hd-details-garden" : "details-garden",
    // The stream schedules one zone per simulation tick, including all
    // intervening base meshes before the target detail can be installed.
    { timeout: 180000 },
  );
  const r = await state(page);
  assert.equal(r.edition, edition);
  assert.deepEqual([r.env.models, r.env.quality], [high ? 2 : 1, 0]);
  assert.ok(r.assets.embedded > 0);
  await hit(page.locator('[data-do="menu"]').first());
  await hit(button(page, "search"));
  const view = touch ? "spring-fruit" : "yiqun-model";
  await page.getByRole("searchbox").fill(view);
  await hit(page.locator('[data-sightline="' + view + '"]'));
  await page.waitForFunction(
    (view) =>
      roam().framing === view && roam().assets.loaded.includes("garden"),
    view,
  );
  assert.equal((await state(page)).player.firstPerson, 1);
  await hit(page.locator("#action"));
  assert.equal((await state(page)).framing, undefined);
  await hit(page.locator('[data-do="menu"]').first());
  await hit(button(page, "search"));
  await page.getByRole("searchbox").fill("district-69");
  await hit(page.locator('[data-travel="district-69"]'));
  await page.waitForFunction(() => roam().player.outside);
  assert.deepEqual(traffic, []);
  console.log(
    edition + ": offline launch, independent quality, Yiqun and district",
  );
  await page.close();
}
try {
  await campus();
  await offline("offline.html", "single", true);
  await offline("desktop/index.html", "desktop", false);
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
  await server.shutdown();
}
