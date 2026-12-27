import { blocks, dorms, science, teaching } from "./collision-footprints";
import { height, trail } from "./collision-terrain";

type Context = CanvasRenderingContext2D;
const tau = Math.PI * 2;

// Local map artwork. X points east, Z south. The two canvases share this
// drawing and the same planned building footprints and slopes as Rapier.
function relief() {
  const grid = Array.from(
    { length: 60 },
    (_, i) =>
      Array.from({ length: 56 }, (_, j) => height(200 + i * 8, -40 + j * 8)),
  );
  const levels = [1, 5, 10, 16, 23, 31, 40, 50, 61, 73];
  const bands = levels.map(() => new Path2D());
  // Each cell shares its corners between bands. Stop at the first contour
  // above its highest sample rather than clipping the entire grid ten times.
  for (let i = 0; i < grid.length - 1; i++) {
    for (let j = 0; j < grid[i].length - 1; j++) {
      const x = 200 + i * 8, z = -40 + j * 8;
      const h = [
        grid[i][j],
        grid[i + 1][j],
        grid[i + 1][j + 1],
        grid[i][j + 1],
      ];
      const high = Math.max(...h), low = Math.min(...h);
      if (high < levels[0]) continue;
      const u = [x, x + 8, x + 8, x], v = [z, z, z + 8, z + 8];
      for (let n = 0; n < levels.length && levels[n] <= high; n++) {
        const level = levels[n], band = bands[n];
        if (low >= level) {
          band.rect(x, z, 8, 8);
          continue;
        }
        let start = true;
        const add = (x: number, y: number) => {
          if (start) band.moveTo(x, y);
          else band.lineTo(x, y);
          start = false;
        };
        for (let a = 0; a < 4; a++) {
          const b = (a + 1) % 4;
          if (h[a] >= level) add(u[a], v[a]);
          if ((h[a] >= level) !== (h[b] >= level)) {
            const t = (level - h[a]) / (h[b] - h[a]);
            add(u[a] + (u[b] - u[a]) * t, v[a] + (v[b] - v[a]) * t);
          }
        }
        band.closePath();
      }
    }
  }
  return bands;
}

function paintPlan(ctx: Context, bands: Path2D[]) {
  ctx.lineJoin = ctx.lineCap = "round";
  const trace = (path: Path2D, width: number, ink: string) => {
    ctx.strokeStyle = ink;
    ctx.lineWidth = width;
    ctx.stroke(path);
  };
  const wash = (path: Path2D, ink: string) => {
    ctx.fillStyle = ink;
    ctx.fill(path);
  };
  const lawn = new Path2D(
    "M33 -42H666Q680 -42 680 -28V633Q680 648 666 646L33 604Q19 603 19 590V-28Q19 -42 33 -42Z",
  );
  trace(lawn, 5, "rgb(81 109 90 / 22%)");
  trace(lawn, 2, "ivory");
  wash(lawn, "rgb(204 223 193)");
  for (const band of bands) wash(band, "rgb(39 108 74 / 12%)");
  // Selected tree rows follow the planting plan in landscape.py.
  const trees = new Path2D();
  for (
    const [x, z, u, v, n] of [
      [52, -21, 58, 149, 18],
      [57, 191, 55, 400, 24],
      [51, 505, 96, 566, 10],
      [84, 577, 250, 587, 18],
      [329, 594, 659, 615, 34],
      [110, 553, 250, 563, 17],
      [331, 568, 485, 580, 18],
      [188, 443, 255, 447, 10],
      [325, 451, 386, 455, 8],
      [412, 459, 489, 464, 9],
      [187, 449, 184, 521, 9],
      [500, 456, 494, 548, 12],
      [190, 199, 193, 254, 9],
      [191, 288, 193, 416, 14],
      [70, 186, 162, 186, 12],
      [574, 405, 655, 407, 11],
      [144, 46, 143, 150, 11],
      [90, 39, 280, 13, 16],
      [369, -19, 365, 42, 8],
      [139, -17, 305, -23, 17],
      [216, 48, 216, 148, 10],
    ]
  ) {
    for (let i = 0; i < n; i++) {
      const a = x + (u - x) * i / (n - 1),
        b = z + (v - z) * i / (n - 1),
        r = 3.8 + Math.sin(i * 4);
      trees.moveTo(a + r, b);
      trees.arc(a, b, r, 0, tau);
    }
  }
  trace(trees, 1.5, "rgb(61 128 85 / 40%)");
  wash(trees, "rgb(138 183 119)");

  const paths = new Path2D(`
    M35 44H120V172 M35 172H183 M35 -27L135 -29L201 -27L339 -34L372 -31L386 -19
    M142 36L145 -17L162 -26 M204 36L201 -27 M269 46L264 14L348 3
    M35 475H90 M74 475Q77 435 94 419L178 414 M180 172L181 410L175 510L180 536
    M139 533L180 536L490 559L504 557L508 546V415 M180 433L477 455H510
    M508 415L556 420L655 423Q674 423 674 399V259 M590 421V400 M568 420V377
    M631 422L629 537Q659 587 615 586L504 580L498 555 M500 611V590L503 551
    M178 268H245 M165 172Q233 131 282 149L313 165L323 164L350 139 M120 100H275
    M150 172V47L160 32L263 28L270 38L277 125L302 157 M209 151L205 31 M273 65H310
    M120 44L150 65 M211 185L181 193 M292 442L292 433H276 M292 433H307L308.32 421.45 M276 433V431
    M264 586V603 M307 586V603 M407 450L400 552
  `);
  paths.moveTo(275, 267);
  paths.ellipse(236, 267, 39, 38, 0, 0, tau);
  paths.moveTo(208, 127);
  paths.ellipse(182, 127, 26, 14, 0, 0, tau);
  trace(paths, 9, "rgb(167 188 162)");
  trace(paths, 7, "ivory");
  const hike = new Path2D("M" + trail.join("L"));
  trace(hike, 4.4, "rgb(253 234 185)");
  ctx.setLineDash([4, 4]);
  trace(hike, 1.6, "rgb(169 121 61)");
  ctx.setLineDash([]);
  const roads = new Path2D(
    "M35 -38V580L38 588 M24 579L674 622 M24 595L674 638",
  );
  trace(roads, 13, "rgb(171 183 180)");
  trace(roads, 10, "rgb(243 242 232)");
  const water = new Path2D(
    "M326 22C290 25 305 48 313 67C317 79 298 110 324 109C341 107 325 83 341 59Q365 18 326 22Z",
  );
  trace(water, 5, "ivory");
  wash(water, "rgb(100 182 197)");
  trace(water, 1.8, "rgb(77 148 164)");

  function track(
    x: number,
    z: number,
    r: number,
    half: number,
    color: string,
    angle = 0,
  ) {
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate(angle);
    const course = new Path2D();
    course.roundRect(-r, -half - r, 2 * r, 2 * (half + r), r);
    wash(course, "rgb(126 176 115)");
    trace(course, r * .27, color);
    trace(course, .8, "rgb(255 255 246 / 75%)");
    const field = new Path2D();
    const w = r * .79, d = half * 1.14;
    field.rect(-w, -d, 2 * w, 2 * d);
    field.moveTo(-w, 0);
    field.lineTo(w, 0);
    field.moveTo(7, 0);
    field.arc(0, 0, 7, 0, tau);
    for (const s of [-1, 1]) field.rect(-w * .55, d * s, 1.1 * w, -10 * s);
    trace(field, 1, "ivory");
    ctx.restore();
  }
  track(116.5, 273, 39, 38, "rgb(212 130 102)");
  track(551, 487, 28.5, 29, "rgb(106 157 186)", .061);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 2; j++) {
      ctx.fillStyle = "rgb(191 141 111)";
      ctx.fillRect(589 + j * 14, 439 + i * 28, 13, 26);
      ctx.strokeStyle = "ivory";
      ctx.strokeRect(590 + j * 14, 440 + i * 28, 11, 24);
    }
  }
  wash(
    new Path2D(
      "M260 460L322 462L319 539L304 538L302 591L269 589L271 536L257 535Z",
    ),
    "rgb(246 229 193)",
  );
  const roofs = new Path2D();
  function block(x: number, z: number, w: number, d: number, a = 0) {
    const rect = new Path2D();
    rect.rect(-w / 2, -d / 2, w, d);
    roofs.addPath(rect, new DOMMatrix().translate(x, z).rotate(a * 360 / tau));
  }
  for (const [x, z, w, d, , a] of [...blocks, ...science]) block(x, z, w, d, a);
  for (const [x, z, w, a] of dorms) block(x, z, w, 18, a);
  for (const [x, z] of teaching) {
    for (const t of [-35, 0, 35]) block(x - t * .075, z + t, 60, 11, .075);
  }
  // Leave the centre aisle open around Yiqun's scale model.
  for (const side of [-1, 1]) {
    block(291 + side * 19.49, 458 + side * .68, 27, 18.6, .035);
  }
  block(302.86, 405.91, 10, 8.6);
  block(289.38, 414.94, 6.48, 6.46, .14);
  block(233, 267, 33, 22);
  for (const s of [-1, 1]) block(235, 267 + 18 * s, 40, 14);
  roofs.moveTo(150, 477);
  roofs.ellipse(117, 477, 33, 41, 0, 0, tau);
  ctx.save();
  ctx.translate(1.5, 3);
  wash(roofs, "rgb(116 104 87 / 38%)");
  ctx.restore();
  trace(roofs, 3, "rgb(155 121 99)");
  wash(roofs, "rgb(224 181 144)");
  trace(roofs, 1.2, "rgb(255 243 221)");

  // The moon gate is left of the heart. The boardwalk leads to the pavilion
  // and academy, with no shortcut through the closed garden wall or pond.
  const pond = new Path2D();
  pond.ellipse(294.5, 421.7, 10.5, 2.3, 0, 0, tau);
  wash(pond, "rgb(100 182 197)");
  const deck = new Path2D(
    "M280.8 422.55V415.9L286.2 415M292.6 415H297V410.2H308.32V421.45",
  );
  trace(deck, 2, "rgb(162 94 65)");
  const details = new Path2D();
  details.rect(269.31, 430.55, 13.38, .9);
  details.rect(274.9, 429.9, 2.2, 2.2);
  details.rect(290.48, 425.1, 3.55, .9);
  for (const [x, z] of [[253, 550], [323, 555]]) {
    for (const s of [-1, 1]) {
      details.rect(x - 4.8, z + s * 2.44 - 1.285, 9.6, 2.57);
    }
  }
  trace(details, .55, "ivory");
  wash(details, "rgb(80 112 116)");
  ctx.save();
  ctx.translate(291, 458);
  ctx.rotate(.035);
  ctx.fillStyle = "ivory";
  ctx.fillRect(-5.8, -11, 11.6, 22);
  ctx.fillStyle = "rgb(143 104 78)";
  ctx.fillRect(-2.3, -2.6, 4.6, 5.2);
  ctx.restore();
}

// Keep the HUD raster small. The zoomable plan stays vector on high-density
// screens, with no texture requests or WebGL readback.
export class CampusPlan {
  private bands = relief();
  private tile = document.createElement("canvas");

  constructor() {
    this.tile.width = this.tile.height = 700;
    const ctx = this.tile.getContext("2d")!;
    ctx.translate(0, 46);
    paintPlan(ctx, this.bands);
  }
  draw(c: Context, x: number, z: number, scale: number, mini: boolean) {
    if (mini || scale * c.getTransform().a <= 1) {
      c.drawImage(this.tile, x, z - 46 * scale, 700 * scale, 700 * scale);
      return;
    }
    c.save();
    c.translate(x, z);
    c.scale(scale, scale);
    paintPlan(c, this.bands);
    c.restore();
  }
  dispose() {
    this.tile.width = this.tile.height = 0;
    this.bands.length = 0;
  }
}
