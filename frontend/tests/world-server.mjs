import { resolve } from "node:path";

export function serveWorld(dist = resolve(import.meta.dirname, "../../dist")) {
  return Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    async (req) => {
      const path = new URL(req.url).pathname;
      if (
        path !== "/" && !/^\/assets\/[A-Za-z0-9._-]+$/.test(path)
      ) return new Response(null, { status: 404 });
      const file = await Deno.open(
        resolve(dist, "online", path === "/" ? "index.html" : path.slice(1)),
      );
      return new Response(file.readable, {
        headers: {
          "content-type": path === "/"
            ? "text/html; charset=utf-8"
            : "application/octet-stream",
        },
      });
    },
  );
}
