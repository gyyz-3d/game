import assert from "node:assert/strict";
import { createSource } from "../src/world/source.ts";

const base = "https://example.org/game/";
const hash = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
const asset = (name, bytes = 3) => ({
  path: `assets/${name}.${hash.slice(0, 20)}.glb`,
  sha256: hash,
  bytes,
});
const plaza = asset("plaza");
const url = base + plaza.path;

async function web(test) {
  const entries = new Map();
  const store = {
    keys: async () => Array.from(entries.keys(), (url) => ({ url })),
    match: async (key) => entries.get(key),
    put: async (key, response) => entries.set(key, response),
    delete: async (key) => entries.delete(key),
  };
  const globals = {
    location: new URL(base),
    caches: { open: async () => store },
    fetch: async () => new Response("abc"),
  };
  const saved = Object.getOwnPropertyDescriptors(globalThis);
  try {
    for (const [key, value] of Object.entries(globals)) {
      Object.defineProperty(globalThis, key, {
        configurable: true,
        writable: true,
        value,
      });
    }
    await test(
      entries,
      (assets = { plaza }) => createSource({ edition: "web", assets }),
    );
  } finally {
    for (const key of Object.keys(globals)) {
      Object.defineProperty(globalThis, key, saved[key]);
    }
  }
}

Deno.test("a cancelled reader does not interrupt another reader of the same download", () =>
  web(async (_, open) => {
    const started = Promise.withResolvers();
    const reply = Promise.withResolvers();
    let requests = 0;
    globalThis.fetch = (_, { signal }) => {
      requests++;
      started.resolve(signal);
      return reply.promise;
    };
    const source = open();
    const first = new AbortController();
    const a = source.read("plaza", first.signal);
    const b = source.read("plaza");
    const signal = await started.promise;
    first.abort();
    await assert.rejects(a, { name: "AbortError" });
    assert.equal(signal.aborted, false);
    reply.resolve(new Response("abc"));
    assert.equal((await b).byteLength, 3);
    assert.equal(requests, 1);
    assert.equal(source.stats.network, 3);
  }));

Deno.test("the last cancellation aborts fetch and allows an immediate retry", () =>
  web(async (_, open) => {
    const started = Promise.withResolvers();
    globalThis.fetch = (_, { signal }) => {
      started.resolve(signal);
      return new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason))
      );
    };
    const source = open();
    const first = new AbortController();
    const a = source.read("plaza", first.signal);
    const signal = await started.promise;
    first.abort();
    assert.equal(signal.aborted, true);
    globalThis.fetch = async () => new Response("abc");
    const retry = source.read("plaza");
    await assert.rejects(a, { name: "AbortError" });
    await assert.rejects(source.read("plaza", first.signal), {
      name: "AbortError",
    });
    assert.equal((await retry).byteLength, 3);
  }));

Deno.test("bad hashes and unreadable cached bodies fall back to a verified download", () =>
  web(async (entries, open) => {
    const source = open();
    entries.set(url, new Response("bad"));
    await source.read("plaza");
    entries.set(url, {
      arrayBuffer: async () => {
        throw Error("disk");
      },
    });
    await source.read("plaza");
    await source.read("plaza");
    assert.deepEqual(source.stats, { network: 6, cache: 3, embedded: 0 });
  }));

Deno.test("the cache trims cold assets and only superseded versions in this deployment", () =>
  web(async (entries, open) => {
    const lake = asset("lake", 64 * 1024 * 1024);
    const old = url.replace(hash.slice(0, 20), "0".repeat(20));
    const sibling = old.replace("/game/", "/demo/");
    const unrelated = old.replace("plaza", "unrelated");
    for (const key of [url, base + lake.path, old, sibling, unrelated]) {
      entries.set(key, new Response("abc"));
    }
    const source = open({ plaza, lake });
    await source.read("plaza");
    assert.equal(source.stats.cache, 3);
    assert.deepEqual([...entries.keys()], [url, sibling, unrelated]);
  }));

Deno.test("tour models are reused only when they match the game snapshot", () =>
  web(async (_, open) => {
    const model = asset("guiyang-plaza");
    let body = "abc";
    caches.match = async (key, options) => {
      assert.equal(key, "/campus-preview/guiyang-plaza.glb");
      assert.equal(options.cacheName, "campus-preview-v1");
      return new Response(body);
    };
    const source = open({ plaza: model });
    await source.read("plaza");
    assert.deepEqual(source.stats, { network: 0, cache: 3, embedded: 0 });
    body = "old";
    await source.read("plaza");
    assert.deepEqual(source.stats, { network: 3, cache: 3, embedded: 0 });
  }));

Deno.test("runtime stores only the verified decoded script and repairs corrupted hits", () =>
  web(async (entries) => {
    const compressed = await new Response(
      new Blob(["abc"]).stream().pipeThrough(new CompressionStream("deflate")),
    ).arrayBuffer();
    const sha256 = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", compressed)),
      (b) => b.toString(16).padStart(2, "0"),
    ).join("");
    const runtime = {
      path: "assets/world." + sha256.slice(0, 20) + ".zlib",
      bytes: compressed.byteLength,
      sha256,
    };
    const runtimeScript = {
      ...asset("world"),
      path: "assets/world." + hash.slice(0, 20) + ".js",
    };
    const open = () =>
      createSource({ edition: "web", assets: { runtime }, runtimeScript });
    const key = base + runtimeScript.path;
    entries.set(base + runtime.path, new Response(compressed));
    let requests = 0;
    globalThis.fetch = async (url) => {
      assert.equal(url, base + runtime.path);
      requests++;
      return new Response(compressed);
    };
    const cold = open();
    assert.equal(new TextDecoder().decode(await cold.read("runtime")), "abc");
    assert.equal(cold.stats.network, compressed.byteLength);
    assert.deepEqual([...entries.keys()], [key]);
    const warm = open();
    assert.equal(new TextDecoder().decode(await warm.read("runtime")), "abc");
    assert.deepEqual(warm.stats, { network: 0, cache: 3, embedded: 0 });
    entries.set(key, new Response("bad"));
    assert.equal(new TextDecoder().decode(await warm.read("runtime")), "abc");
    assert.equal(requests, 2);
    assert.equal(await entries.get(key).text(), "abc");
    entries.set(key, new Response("bad"));
    globalThis.fetch = async () =>
      new Response(new Uint8Array(compressed.byteLength));
    await assert.rejects(warm.read("runtime"), /Asset mismatch/);
    assert.equal(entries.size, 0);
  }));

Deno.test("desktop chunks detach on the last cancellation and ignore a late script", async () => {
  const nodes = new Set();
  const saved = Object.getOwnPropertyDescriptor(globalThis, "document");
  globalThis.document = {
    createElement: () => {
      const node = new EventTarget();
      node.remove = () => nodes.delete(node);
      return node;
    },
    head: { append: (node) => nodes.add(node) },
  };
  try {
    const source = createSource({ edition: "desktop", assets: { plaza } });
    const a = new AbortController(), b = new AbortController();
    const first = source.read("plaza", a.signal);
    const second = source.read("plaza", b.signal);
    const [old] = nodes;
    assert.equal(nodes.size, 1);
    a.abort();
    await assert.rejects(first, { name: "AbortError" });
    assert.ok(nodes.has(old));
    b.abort();
    await assert.rejects(second, { name: "AbortError" });
    assert.equal(nodes.size, 0);
    assert.equal(old.onload, null);
    const retry = source.read("plaza");
    old.dispatchEvent(new CustomEvent("chunk", { detail: "1234" }));
    const [fresh] = nodes;
    fresh.dispatchEvent(new CustomEvent("chunk", { detail: btoa("abc") }));
    assert.equal(new TextDecoder().decode(await retry), "abc");
    assert.equal(source.stats.embedded, 3);
    assert.equal(nodes.size, 0);
    assert.equal(fresh.onerror, null);
  } finally {
    if (saved) Object.defineProperty(globalThis, "document", saved);
    else delete globalThis.document;
  }
});

Deno.test("the offline decoder falls back to bounded chunks and verifies padded tails", async () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "document");
  const native = Object.getOwnPropertyDescriptor(Uint8Array, "fromBase64");
  const original = globalThis.atob;
  let largest = 0;
  try {
    delete Uint8Array.fromBase64;
    const raw = "x".repeat(196608) + "y";
    const textContent = btoa(raw);
    globalThis.document = { getElementById: () => ({ textContent }) };
    globalThis.atob = (s) => {
      largest = Math.max(largest, s.length);
      return original(s);
    };
    const sha256 = Array.from(
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw)),
      ),
      (b) => b.toString(16).padStart(2, "0"),
    ).join("");
    const source = createSource({
      edition: "single",
      assets: { plaza: { ...plaza, bytes: raw.length, sha256 } },
    });
    assert.equal(new TextDecoder().decode(await source.read("plaza")), raw);
    assert.ok(largest < textContent.length);
    await assert.rejects(
      createSource({ edition: "single", assets: { plaza } }).read("plaza"),
      /Damaged embedded asset/,
    );
  } finally {
    if (native) Object.defineProperty(Uint8Array, "fromBase64", native);
    globalThis.atob = original;
    if (saved) Object.defineProperty(globalThis, "document", saved);
    else delete globalThis.document;
  }
});

Deno.test("single HTML inflates only requested models and verifies the original bytes", async () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "document");
  const packed = {
    dataset: { compression: "deflate" },
    textContent: "eJxLTEoGAAJNASc=", // zlib("abc")
  };
  const nodes = {
    "asset-plaza": packed,
    "asset-legacy": { textContent: btoa("abc") },
  };
  const reads = [];
  globalThis.document = {
    getElementById(id) {
      reads.push(id);
      return nodes[id];
    },
  };
  try {
    const source = createSource({
      edition: "single",
      assets: { plaza, legacy: plaza },
    });
    assert.deepEqual(reads, []);
    const a = source.read("plaza");
    const b = source.read("plaza");
    assert.strictEqual(await a, await b);
    assert.equal(new TextDecoder().decode(await a), "abc");
    assert.deepEqual(reads, ["asset-plaza"]);
    assert.deepEqual(await source.read("legacy"), await a);
    packed.textContent = "eJxLSkwBAAJPASg="; // zlib("bad"), same length
    await assert.rejects(source.read("plaza"), /Damaged embedded asset/);
    packed.textContent = "AAAA";
    await assert.rejects(source.read("plaza"));
    assert.deepEqual(source.stats, { network: 0, cache: 0, embedded: 6 });
  } finally {
    if (saved) Object.defineProperty(globalThis, "document", saved);
    else delete globalThis.document;
  }
});

Deno.test("packed layer integrity, cold and cached decoding, and both offline carriers", async () => {
  const wire = "eJxLTEoGAAJNASc=";
  const body = Uint8Array.from(atob(wire), (c) => c.charCodeAt(0));
  const sha256 = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", body)),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  const ref = {
    path: "assets/room-class." + sha256.slice(0, 20) + ".glz",
    bytes: body.length,
    sha256,
  };
  const read = async (source) =>
    assert.equal(new TextDecoder().decode(await source.read("room")), "abc");
  await web(async (entries, open) => {
    let loads = 0;
    globalThis.fetch = async () => {
      loads++;
      return new Response(body);
    };
    const previous = base + asset("room-class").path;
    const sibling = previous.replace("/game/", "/demo/");
    entries.set(previous, new Response("abc"));
    entries.set(sibling, new Response("abc"));
    const cold = open({ room: ref });
    await read(cold);
    assert.ok(!entries.has(previous));
    assert.ok(entries.has(sibling));
    const key = base + ref.path;
    assert.deepEqual(
      new Uint8Array(await entries.get(key).clone().arrayBuffer()),
      body,
    );
    const warm = open({ room: ref });
    await read(warm);
    assert.equal(loads, 1);
    assert.deepEqual(warm.stats, {
      network: 0,
      cache: body.length,
      embedded: 0,
    });
    entries.set(key, new Response(new Uint8Array(body.length)));
    await read(warm);
    assert.equal(loads, 2);
    globalThis.fetch = async () => new Response("abc");
    await read(open({ room: asset("room-class") }));
    assert.ok(!entries.has(key));
    assert.ok(entries.has(previous));
    assert.ok(entries.has(sibling));
    entries.clear();
    globalThis.fetch = async () => new Response(new Uint8Array(body.length));
    await assert.rejects(read(cold), /Asset mismatch/);
  });
  const saved = Object.getOwnPropertyDescriptor(globalThis, "document");
  try {
    globalThis.document = {
      getElementById: () => ({ textContent: wire }),
      createElement: () => Object.assign(new EventTarget(), { remove() {} }),
      head: {
        append: (node) =>
          node.dispatchEvent(new CustomEvent("chunk", { detail: wire })),
      },
    };
    await read(createSource({ edition: "single", assets: { room: ref } }));
    await read(
      createSource({
        edition: "desktop",
        assets: { room: { ...ref, path: ref.path + ".js" } },
      }),
    );
  } finally {
    if (saved) Object.defineProperty(globalThis, "document", saved);
    else delete globalThis.document;
  }
});
