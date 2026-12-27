import { districtStops } from "./district-stops";
import { sightlines } from "./sightlines";
import { Game } from "./game";
import { Scenery } from "./scenery";
import { Stream } from "./stream";
import { createPhysics, spawns } from "./physics";
import { byId } from "./controls";
import { waypoints } from "./destinations";
import { gameLandmarks, snapshot } from "./directory";

async function main() {
  const launch = window.campus;
  launch.catalog.landmarks = gameLandmarks(launch.catalog.landmarks);
  const { lang, origin } = launch.request;
  const label = lang === "zh" ? "正在校准观赏点" : "Positioning your view";
  launch.progress(71, label);
  const start = spawns[origin?.id as keyof typeof spawns] ?? spawns.default;
  const scene = new Scenery(byId("game"));
  const stream = new Stream(
    launch,
    scene,
    () =>
      game.toast(
        game.t(
          "近景暂时不可用，稍后重试",
          "Details unavailable. Retrying shortly.",
        ),
      ),
  );
  const [physics] = await Promise.all([createPhysics(start), stream.start()]);
  const points = waypoints(physics, launch.catalog.landmarks);
  launch.progress(90, label);
  const game = new Game(launch, scene, stream, physics, points);
  const params = new URLSearchParams(location.search);
  const place = params.get("place");
  if (place && !origin && !launch.request.invalid) {
    const district = districtStops.find((p) => p.id === place);
    if (district) await game.travel(district.id);
    else if (Object.hasOwn(points, place)) physics.teleport(points[place]);
    else launch.request.invalid = true;
    game.first = !launch.request.invalid;
    const shared = snapshot(params);
    if (shared && !launch.request.invalid) {
      if (shared.room >= 0 && !district) await game.visit(shared.room);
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
  game.start();
}
main().catch(window.campus.fail);
