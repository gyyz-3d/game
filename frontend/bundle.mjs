// The game is also opened from file://. No imports or Next router at runtime.
const { outputFiles } = await Deno.bundle({
  entrypoints: ["src/runtime/main.ts"],
  platform: "browser",
  format: "iife",
  minify: true,
  write: false,
});
if (outputFiles.length !== 1) throw Error("Expected one inline runtime script");
await Deno.writeFile("out/runtime.js", outputFiles[0].contents);
