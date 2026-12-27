import type { Catalog, FileRef } from "./types";

export interface Source {
  readonly offline: boolean;
  readonly stats: { network: number; cache: number; embedded: number };
  read(id: string, signal?: AbortSignal): Promise<ArrayBuffer>;
}

async function verified(data: ArrayBuffer, ref: FileRef) {
  if (data.byteLength !== ref.bytes) return false;
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("") ===
    ref.sha256;
}

// Neighbouring data scripts can be opened from file: without a server.
function chunk(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.addEventListener("chunk", (e) => {
      script.remove();
      resolve((e as CustomEvent<string>).detail);
    }, { once: true });
    script.onload = script.onerror = () => {
      if (!script.isConnected) return;
      script.remove();
      reject(Error("Unable to read local asset " + path));
    };
    script.src = path;
    document.head.append(script);
  });
}

// Keep a single cache across releases. A new hash for one asset does not
// invalidate unrelated assets. Cache writes must never block play.
export function createSource(catalog: Catalog): Source {
  const offline = catalog.edition !== "web";
  const stats = { network: 0, cache: 0, embedded: 0 };
  const pending = new Map<string, Promise<ArrayBuffer>>();
  let previous: Promise<readonly Request[]> | undefined;
  const cache = (async () => {
    if (!offline && "caches" in globalThis) {
      try {
        return await caches.open("gyyz-world-v1");
      } catch { /* e.g. storage disabled */ }
    }
  })();
  async function load(id: string, signal?: AbortSignal) {
    const ref = catalog.assets[id];
    if (offline) {
      const text = catalog.edition === "desktop"
        ? await chunk(ref.path)
        : document.getElementById("asset-" + id)!.textContent!;
      const raw = atob(text);
      const view = new Uint8Array(raw.length);
      for (let i = 0; i < view.length; i++) view[i] = raw.charCodeAt(i);
      const data = view.buffer;
      if (!await verified(data, ref)) {
        throw Error("Damaged embedded asset " + id);
      }
      stats.embedded += ref.bytes;
      return data;
    }
    const url = new URL(ref.path, location.href).href;
    const store = await cache;
    const cached = await store?.match(url).catch(() => undefined);
    if (cached && !signal?.aborted) {
      const data = await cached.arrayBuffer();
      if (await verified(data, ref)) {
        stats.cache += ref.bytes;
        return data;
      }
      await store?.delete(url).catch(() => false);
    }
    const timeout = AbortSignal.timeout(45000);
    const response = await fetch(url, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      cache: "no-store",
    });
    if (!response.ok) throw Error(ref.path + " HTTP " + response.status);
    const data = await response.arrayBuffer();
    if (!await verified(data, ref)) throw Error("Asset mismatch " + id);
    stats.network += data.byteLength;
    if (store) {
      const snapshot = previous ??= store.keys().catch(() => []);
      // Only delete superseded files of this logical asset, never a sibling
      // game's cache or an unrelated versioned file on the same origin.
      const prefix = url.slice(0, url.lastIndexOf(ref.sha256.slice(0, 20)));
      void store.put(url, new Response(data)).then(async () => {
        for (const key of await snapshot) {
          if (key.url.startsWith(prefix) && key.url !== url) {
            await store.delete(key);
          }
        }
      }).catch(() => {});
    }
    return data;
  }
  return {
    offline,
    stats,
    read(id, signal) {
      const inflight = pending.get(id);
      if (inflight) return inflight;
      const task = load(id, signal).finally(() => pending.delete(id));
      pending.set(id, task);
      return task;
    },
  };
}
