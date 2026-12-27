// Classic scripts keep both editions usable directly from file URLs.
for (
  const [file, entry] of Object.entries({
    runtime: "runtime/main",
    boot: "world/boot",
    world: "world/main",
  })
) {
  const { outputFiles } = await Deno.bundle({
    entrypoints: ["src/" + entry + ".ts"],
    platform: "browser",
    format: "iife",
    minify: true,
    write: false,
  });
  if (outputFiles.length !== 1) throw Error("Expected one script per entry");
  await Deno.writeFile("out/" + file + ".js", outputFiles[0].contents);
}
