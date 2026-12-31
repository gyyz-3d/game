import type { Catalog, FileRef } from "./types";

export interface Source {
  readonly offline: boolean;
  readonly stats: { network: number; cache: number; embedded: number };
  // Runtime reads return executable script bytes, other assets are unchanged.
  read(id: string, signal?: AbortSignal): Promise<ArrayBuffer>;
}

async function verified(data: ArrayBuffer, ref: FileRef) {
  if (data.byteLength !== ref.bytes) return false;
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("") ===
    ref.sha256;
}

async function inflate(data: ArrayBuffer, signal: AbortSignal) {
  const stream = new Blob([data]).stream().pipeThrough(
    new DecompressionStream("deflate"),
    { signal },
  );
  return await new Response(stream).arrayBuffer();
}

// Neighbouring data scripts can be opened from file: without a server.
function chunk(path: string, signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    function cleanup() {
      signal.removeEventListener("abort", cancel);
      script.removeEventListener("chunk", loaded);
      script.onload = script.onerror = null;
      script.remove();
    }
    function cancel() {
      cleanup();
      reject(signal.reason);
    }
    function loaded(e: Event) {
      cleanup();
      resolve((e as CustomEvent<string>).detail);
    }
    signal.addEventListener("abort", cancel, { once: true });
    script.addEventListener("chunk", loaded);
    script.onload = script.onerror = () => {
      cleanup();
      reject(Error("Unable to read local asset " + path));
    };
    script.src = path;
    document.head.append(script);
  });
}

// Large desktop packs used to retain a second asset-sized string while
// copying each byte. Older browsers only need a short scratch string.
function decode(text: string): ArrayBuffer {
  const { fromBase64 } = Uint8Array as {
    fromBase64?: (s: string) => Uint8Array<ArrayBuffer>;
  };
  if (fromBase64) return fromBase64(text).buffer;
  const size = Math.floor(text.length * .75) - Number(text.endsWith("=")) -
    Number(text.endsWith("=="));
  const bytes = new Uint8Array(size);
  for (let p = 0, j = 0; p < text.length; p += 262144) {
    const raw = atob(text.slice(p, p + 262144));
    for (let i = 0; i < raw.length; i++) bytes[j++] = raw.charCodeAt(i);
  }
  return bytes.buffer;
}

// Limit manifest payload bytes for this deployment. Cache.keys() supplies the
// initial insertion order; reads refresh recency without rewriting large GLBs.
const cacheBudget = 64 * 1024 * 1024;

async function indexCache(store: Cache, catalog: Catalog) {
  const sizes = new Map(
    Object.entries(catalog.assets).map(([id, file]) => {
      const ref = id === "runtime" ? catalog.runtimeScript ?? file : file;
      return [
        new URL(ref.path, location.href).href,
        ref.bytes,
      ];
    }),
  );
  const logical = (url: string) =>
    url.replace(/\.[a-f0-9]{20}(?=\.\w+$)/, "")
      .replace(/\/world\.js$/, "/world.zlib")
      .replace(/\.glz$/, ".glb");
  const names = new Set(Array.from(sizes.keys(), logical));
  const recent = new Set<string>();
  const remove = (url: string) => void store.delete(url).catch(() => {});
  for (const { url } of await store.keys()) {
    if (sizes.has(url)) recent.add(url);
    else if (logical(url) !== url && names.has(logical(url))) remove(url);
  }
  return (url: string) => {
    recent.delete(url);
    recent.add(url);
    let bytes = 0;
    for (const key of recent) bytes += sizes.get(key)!;
    for (const key of recent) {
      if (bytes <= cacheBudget) break;
      recent.delete(key);
      bytes -= sizes.get(key)!;
      remove(key);
    }
  };
}

interface Transfer {
  controller: AbortController;
  task: Promise<ArrayBuffer>;
  readers: number;
}

export function createSource(catalog: Catalog): Source {
  const offline = catalog.edition !== "web";
  const stats = { network: 0, cache: 0, embedded: 0 };
  const pending = new Map<string, Transfer>();
  const cache = (async () => {
    if (!offline && "caches" in globalThis) {
      try {
        const store = await caches.open("gyyz-world-v1");
        const index = indexCache(store, catalog).catch(() => undefined);
        return {
          store,
          touch(url: string) {
            void index.then((update) => update?.(url));
          },
        };
      } catch { /* e.g. storage disabled */ }
    }
  })();
  async function load(id: string, signal: AbortSignal) {
    const ref = catalog.assets[id];
    // The manifest and disk cache describe the smaller wire representation.
    // Always check its digest before allocating the decoded geometry.
    const packedModel = /\.glz(?:\.js)?$/.test(ref.path);
    if (offline) {
      const node = catalog.edition === "single"
        ? document.getElementById("asset-" + id)
        : null;
      const text = catalog.edition === "desktop"
        ? await chunk(ref.path, signal)
        : node!.textContent!;
      signal.throwIfAborted();
      const packed = decode(text);
      const data = node?.dataset?.compression === "deflate"
        ? await inflate(packed, signal)
        : packed;
      signal.throwIfAborted();
      if (!await verified(data, ref)) {
        throw Error("Damaged embedded asset " + id);
      }
      signal.throwIfAborted();
      stats.embedded += ref.bytes;
      return id === "runtime" || packedModel ? inflate(data, signal) : data;
    }
    // Cache one representation only. The decoded runtime has its own trusted
    // digest in the HTML and its virtual cache URL must never be fetched.
    const stored = id === "runtime" ? catalog.runtimeScript ?? ref : ref;
    const url = new URL(stored.path, location.href).href;
    const disk = await cache;
    signal.throwIfAborted();
    const cached = await disk?.store.match(url).catch(() => undefined);
    if (cached && disk) {
      signal.throwIfAborted();
      const data = await cached.arrayBuffer().catch(() => undefined);
      signal.throwIfAborted();
      if (data && await verified(data, stored)) {
        disk.touch(url);
        stats.cache += data.byteLength;
        return packedModel || (id === "runtime" && stored === ref)
          ? inflate(data, signal)
          : data;
      }
      await disk.store.delete(url).catch(() => false);
    }
    signal.throwIfAborted();
    // Shared tour GLBs have stable names. Never accept a stale tour export
    // or fetch a tour URL from a standalone deployment.
    const model = /^assets\/(guiyang-[a-z0-9-]+)\.[a-f0-9]{20}\.glb$/.exec(
      ref.path,
    );
    if (model && disk && new URL(url).pathname.startsWith("/game/assets/")) {
      const copy = await caches.match("/campus-preview/" + model[1] + ".glb", {
        cacheName: "campus-preview-v1",
      }).catch(() => undefined);
      signal.throwIfAborted();
      const data = await copy?.arrayBuffer().catch(() => undefined);
      signal.throwIfAborted();
      if (data && await verified(data, ref)) {
        stats.cache += data.byteLength;
        return data;
      }
    }
    const timeout = AbortSignal.timeout(45000);
    const response = await fetch(new URL(ref.path, location.href).href, {
      signal: AbortSignal.any([signal, timeout]),
      cache: "no-store",
    });
    if (!response.ok) throw Error(ref.path + " HTTP " + response.status);
    const data = await response.arrayBuffer();
    if (!await verified(data, ref)) throw Error("Asset mismatch " + id);
    stats.network += data.byteLength;
    const result = id === "runtime" || packedModel
      ? await inflate(data, signal)
      : data;
    signal.throwIfAborted();
    if (disk && stored.bytes <= cacheBudget) {
      void disk.store.put(url, new Response(stored === ref ? data : result))
        .then(() => disk.touch(url)).catch(() => {});
    }
    return result;
  }
  return {
    offline,
    stats,
    read(id, signal) {
      if (signal?.aborted) return Promise.reject(signal.reason);
      let transfer = pending.get(id);
      if (!transfer) {
        const controller = new AbortController();
        const task = load(id, controller.signal).finally(() => {
          if (pending.get(id)?.controller === controller) pending.delete(id);
        });
        transfer = { controller, task, readers: 0 };
        pending.set(id, transfer);
      }
      const shared = transfer;
      shared.readers++;
      if (!signal) return shared.task;
      // A map thumbnail and the player can share a transfer. Cancel the
      // download only when its last interested reader goes away.
      return new Promise((resolve, reject) => {
        const cancel = () => {
          reject(signal.reason);
          if (--shared.readers === 0 && pending.get(id) === shared) {
            pending.delete(id);
            shared.controller.abort();
          }
        };
        signal.addEventListener("abort", cancel, { once: true });
        shared.task.then(resolve, reject).finally(() =>
          signal.removeEventListener("abort", cancel)
        );
      });
    },
  };
}
