// Desktop-only textures. Keep intermediate data out of the online build and
// the source snapshot. Generate one viewpoint or material at a time.
import { deflateSync } from "node:zlib";
import { faceSize, materials, views } from "../src/world/reflection-views.ts";
import {
  canopyReflection,
  panorama,
  readBlocks,
  reflectionMip,
} from "./reflections.mjs";
import { bakeRooms } from "./room-light.mjs";
import { bakeLamps } from "./lamps.mjs";
import { courtField } from "./court-light.mjs";
import { surface } from "./masonry.mjs";

const out = "out/surfaces";
await Deno.mkdir(out, { recursive: true });
const names = [];
async function emit(name, bytes) {
  const file = name + ".surf";
  await Deno.writeFile(out + "/" + file, deflateSync(bytes, { level: 3 }));
  names.push(file);
}
const blocks = await readBlocks("../src/world/assets");
await bakeLamps(blocks, emit);
const surroundings = blocks.concat(
  await readBlocks("../src/world/assets/high", true),
);
for (const [i, point] of views.entries()) {
  const panoramaData = panorama(surroundings, point, faceSize);
  if (!panoramaData.some(Boolean)) throw Error("Empty reflection at " + point);
  await emit(
    "probe-" + i,
    canopyReflection(reflectionMip(panoramaData, faceSize), faceSize / 2),
  );
  await emit("court-" + i, courtField(surroundings, point));
}
// Only the desktop catalogue carries this standalone script. Reuse the
// verified, compressed local asset path so file: needs no module server.
const { outputFiles } = await Deno.bundle({
  entrypoints: ["scripts/material-worker.mjs"],
  platform: "browser",
  format: "iife",
  minify: true,
  write: false,
});
if (outputFiles.length !== 1) throw Error("Expected one material worker");
await emit("material-worker", outputFiles[0].contents);

// Keep the independent indoor grain available without starting the worker.
const indoor = new Uint8Array(1024 * 1024 * 2);
for (const { name: kind, side } of materials) {
  if (kind !== "wood" && kind !== "stone") continue;
  const tile = surface(kind, side);
  const scale = side / 1024, channel = Number(kind === "stone");
  for (let y = 0; y < 1024; y++) {
    for (let x = 0; x < 1024; x++) {
      let sum = 0;
      for (let row = 0; row < scale; row++) {
        const i = ((y * scale + row) * side + x * scale) * 4 + 2;
        for (let col = 0; col < scale; col++) sum += tile[i + col * 4];
      }
      indoor[(y * 1024 + x) * 2 + channel] = Math.round(
        sum / (scale * scale),
      );
    }
  }
}
await emit("interior-grain", indoor);
await bakeRooms("../src/world/assets/high", emit);
await Deno.writeTextFile(out + "/files.json", JSON.stringify(names));
console.log(
  "Baked",
  views.length,
  "paired reflection and shade fields,",
  "a material worker, indoor grain and a lamp atlas",
);
