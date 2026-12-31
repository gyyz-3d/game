// Each worker owns every count-th strip. Reuse the same relief strip
// across brick, stone and wood, then transfer it without a copy.
import { materials } from "../src/world/reflection-views.ts";
import { ground } from "./ground.mjs";
import { surface } from "./masonry.mjs";

function* stripsFrom({ first, lane, count }) {
  const relief = [];
  for (const [index, { name, side, strips }] of materials.entries()) {
    const rows = side / strips, size = 4 * rows * side;
    if (name === "ground") {
      // The seeded strokes wrap across strips, so only worker 0 paints
      // the full tile and sends it one requested strip at a time.
      if (lane !== 0 || index < first) continue;
      const tile = ground(side);
      for (let i = 0; i < strips; i++) {
        yield tile.slice(size * i, size * (i + 1));
      }
      continue;
    }
    for (let i = lane; i < strips; i += count) {
      const heights = relief[i] ??= new Uint8Array(size);
      // A retry still needs the relief channels of resident materials.
      const part = name === "relief"
        ? heights
        : surface(name, side, heights, i * rows, rows);
      if (index >= first) yield part;
    }
  }
}

let feed;
globalThis.onmessage = ({ data }) => {
  feed ??= stripsFrom(data);
  const { value } = feed.next();
  globalThis.postMessage(value, [value.buffer]);
};
