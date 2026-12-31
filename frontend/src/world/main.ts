import { yieldStartup } from "./startup";
import { districtStops } from "./district-stops";
import { sightlines } from "./sightlines";
import { restore } from "./conditions";
import { Game } from "./game";
import { Scenery } from "./scenery";
import { Stream, watchContext } from "./stream";
import { createPhysics, spawns } from "./physics";
import { byId } from "./controls";
import { waypoints } from "./destinations";
import { gameLandmarks, snapshot } from "./directory";

async function main() {
  const launch = window.campus;
  const lost = watchContext(byId<HTMLCanvasElement>("game"), launch.fail);
  launch.catalog.landmarks = gameLandmarks(launch.catalog.landmarks);
  const { lang, origin } = launch.request;
  const label = lang === "zh" ? "正在校准观赏点" : "Positioning your view";
  launch.progress(71, label);
  const start = spawns[origin?.id as keyof typeof spawns] ?? spawns.default;
  // Finish evaluating the bundle before decoding the embedded physics WASM.
  await yieldStartup();
  // Compile physics while the renderer and GLBs are being prepared.
  const [physics, { scene, stream }] = await Promise.all([
    createPhysics(start),
    createScene(launch, () =>
      game.toast(
        game.t(
          "近景暂时不可用，稍后重试",
          "Details unavailable. Retrying shortly.",
        ),
      )),
  ]);
  await yieldStartup();
  if (lost.aborted) {
    stream.dispose();
    scene.dispose();
    physics.dispose();
    return;
  }
  // Submit outdoor shaders before constructing actors and the UI. The first
  // draw still uses the final camera, weather, shadows and visible meshes.
  const preferences = restore();
  scene.renderer.shadowMap.enabled = preferences.effects !== "low";
  const shaders = scene.renderer.compileAsync(scene.scene, scene.camera);
  const points = waypoints(physics, launch.catalog.landmarks);
  launch.progress(90, label);
  const game: Game = new Game(
    launch,
    scene,
    stream,
    physics,
    points,
    preferences,
    lost,
  );
  await yieldStartup();
  if (lost.aborted) return game.dispose();
  const params = new URLSearchParams(location.search);
  const place = params.get("place");
  if (place && !origin && !launch.request.invalid) {
    const district = districtStops.find((p) => p.id === place);
    if (district) await game.travel(district.id);
    else if (Object.hasOwn(points, place)) physics.teleport(points[place]);
    else launch.request.invalid = true;
    if (lost.aborted) return game.dispose();
    game.first = !launch.request.invalid;
    const shared = snapshot(params);
    if (shared && !launch.request.invalid) {
      if (shared.room >= 0 && !district) await game.visit(shared.room);
      if (lost.aborted) return game.dispose();
      game.restoreView(shared.pose);
      game.controls.pitch = shared.pitch;
      game.first = shared.first;
      if (shared.first && shared.room < 0 && params.get("lens") === place) {
        const shot = sightlines.find((s) => s.id === place);
        if (
          shot &&
          Math.hypot(game.pose.x - shot.pose.x, game.pose.z - shot.pose.z) < .1
        ) game.frameView(shot);
      }
      Object.assign(game.state, shared.preferences);
    }
  }
  window.addEventListener("hashchange", () => location.reload());
  Object.assign(window, { roam: () => game.inspect() });
  await game.start(shaders);
}

async function createScene(launch: typeof window.campus, warn: () => void) {
  await yieldStartup();
  const scene = new Scenery(byId("game"));
  const stream = new Stream(launch, scene, warn);
  await yieldStartup();
  await stream.start();
  return { scene, stream };
}

main().catch(window.campus.fail);
