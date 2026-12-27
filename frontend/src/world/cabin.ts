import {
  CanvasTexture,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  SRGBColorSpace,
} from "three";
import { timeText } from "./conditions";

// The dash spans the entire windscreen. Reuse Atlas's centred mini-map for
// the consoles so that indoor switching never requests a second set of tiles.
function screen(part: Mesh, width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.flipY = false;
  part.material = new MeshBasicMaterial({
    map,
    side: DoubleSide,
    toneMapped: false,
  });
  return { ctx: canvas.getContext("2d")!, map };
}

export function instruments(monitor: Mesh, dashboard: Mesh) {
  const strip = screen(dashboard, 1536, 96);
  const panel = screen(monitor, 512, 320);
  const mini = document.getElementById("mini") as HTMLCanvasElement;
  let until = 0, last = NaN;
  return (dt: number, speed: number, hour: number) => {
    const kmh = Math.round(speed * 3.6);
    if ((until -= dt) > 0 && last === kmh) return;
    last = kmh;
    until = .2;
    const display = String(Math.abs(kmh)).padStart(2, "0");
    const time = timeText(hour);
    const gear = Math.abs(speed) < .06 ? "P" : speed < 0 ? "R" : "D";
    const d = strip.ctx;
    d.fillStyle = "#081523";
    d.fillRect(0, 0, 1536, 96);
    d.fillStyle = "#f3ffff";
    d.font = "bold 36px ui-monospace, monospace";
    d.fillText(display, 302, 57);
    d.fillText(time, 565, 57);
    d.fillStyle = "#32f9d4";
    d.fillText(gear, 410, 57);
    strip.map.needsUpdate = true;
    const c = panel.ctx;
    c.fillStyle = "#0a1d28";
    c.fillRect(0, 0, 512, 320);
    c.fillStyle = "#f5ffff";
    c.font = "bold 64px ui-monospace, monospace";
    c.fillText(display, 31, 116);
    c.font = "bold 19px ui-monospace, monospace";
    c.fillText(time, 17, 24);
    c.fillStyle = "#80dcca";
    c.fillText(gear + "   km/h", 27, 210);
    c.fillStyle = "#345466";
    c.fillRect(28, 146, 118, 8);
    c.fillStyle = "#21e9b3";
    c.fillRect(28, 146, 118 * Math.min(1, Math.abs(speed) / 16), 8);
    c.drawImage(mini, 174, 24, 326, 266);
    panel.map.needsUpdate = true;
  };
}
