import { chromium } from "playwright";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1280, height: 800 },
      hasTouch: mobile,
      isMobile: mobile,
      colorScheme: mobile ? "dark" : "light",
      offline: true,
    });
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on("console", (message) => {
      if (message.type() === "error") console.error(message.text());
    });
    page.on("pageerror", (e) => {
      console.error(e);
      errors.push(e.message);
    });
    page.on("request", (req) => {
      if (/^https?:/.test(req.url())) errors.push(req.url());
    });
    const click = (selector) =>
      mobile ? page.tap(selector) : page.click(selector);
    const shot = async (name) => {
      if (Deno.env.get("UI_SHOTS")) {
        await page.screenshot({
          path: resolve(
            Deno.env.get("UI_SHOTS"),
            name + (mobile ? "-mobile" : "") + ".png",
          ),
        });
      }
    };
    await page.goto(pathToFileURL(resolve("../dist/classic/index.html")).href, {
      timeout: 30000,
    });
    await page.waitForSelector("html[data-ready=yes]");
    await shot("hud");
    if (mobile) {
      const fast = page.locator('[data-hold="ShiftLeft"]');
      const rect = await fast.boundingBox();
      assert.ok(rect);
      await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
      await page.mouse.down();
      assert.ok(await page.evaluate(() => roam().keys.includes("ShiftLeft")));
      await page.mouse.up();
      await page.waitForFunction(() => roam().keys.length === 0);
      await page.tap("#touchUp");
    }
    await click('[data-do="menu"]');
    assert.ok(await page.locator("#body button:focus").count());
    await shot("menu");
    await click('#body [data-do="light"]');
    await shot("settings");
    await click("text=精细");
    await click("text=雨后");
    const slider = page.getByRole("slider");
    await slider.press("Home");
    await slider.press("ArrowRight");
    assert.equal(
      await slider.getAttribute("aria-valuenow") ?? await slider.inputValue(),
      "1",
    );
    assert.equal(await page.evaluate(() => roam().quality), 2);
    // 软件渲染下恢复移动端默认画质，避免车辆切换等待高分辨率阴影。
    if (mobile) await page.getByText("流畅", { exact: true }).tap();
    await page.keyboard.press("Escape");
    assert.ok(await page.locator('#body [data-do="light"]:focus').count());
    await page.keyboard.press("m");
    assert.ok(await page.locator("#tabs button:focus").count());
    await page.keyboard.press("Escape");
    if (mobile) {
      await page.setViewportSize({ width: 740, height: 360 });
      await shot("landscape");
      await page.setViewportSize({ width: 390, height: 844 });
    }
    for (const mode of ["rooms", "wings", "cars", "help", "about"]) {
      await click('#body [data-do="' + mode + '"]');
      assert.equal(await page.getAttribute("#sheet", "data-mode"), mode);
      await page.locator(".cards img").evaluateAll((images) =>
        Promise.all(images.map((img) => img.decode()))
      );
      if (mode === "rooms") await shot("rooms");
      if (["rooms", "cars", "wings"].includes(mode)) {
        assert.equal(
          await page.locator(".cards button").count(),
          mode === "cars" ? 3 : 9,
        );
      }
      await click("#back");
    }
    await click(".wide button");
    await page.waitForSelector("#hud");
    await page.waitForFunction(() => roam().player.weather === 1);
    assert.ok(await page.locator("#game:focus").count());
    await page.keyboard.down("w");
    assert.ok(await page.evaluate(() => roam().keys.includes("KeyW")));
    await page.keyboard.up("w");
    if (mobile) {
      await page.tap('[data-do="menu"]');
      await page.tap('#body [data-do="cars"]');
      await page.locator(".cards button").first().tap();
      // 4210 exposes driving mode only after the full boarding animation.
      await page.waitForFunction(() => roam().player.mode === 1, undefined, {
        timeout: 120000,
      });
    } else {
      await page.keyboard.press("i");
      await page.keyboard.press("1");
      await page.waitForFunction(() => roam().player.room >= 0);
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log("Offline panels passed", mobile ? "touch" : "desktop");
  }
} finally {
  await browser.close();
}
