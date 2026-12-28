// Build-time substitutions in offline-build.mjs. Cache only public files on the allowlist.
const version = "BUILD_ID";
const assets = ["ASSETS"];
const scope = self.registration.scope;
const prefix = "bookworm-shell:" + scope + ":";
const nameForBuild = prefix + version;
const urls = new Set(assets.map(path => new URL(path, scope).href));

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(nameForBuild);
    // Limit simultaneous requests for PDF fonts and character maps.
    const pending = [...urls];
    try {
      while (pending.length) {
        await cache.addAll(pending.splice(0, 16).map(url => new Request(url, { cache: "reload" })));
      }
    } catch (error) {
      await caches.delete(nameForBuild);
      throw error;
    }
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== nameForBuild) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET" || !req.url.startsWith(scope) || req.headers.has("rsc")) return;
  const url = new URL(req.url);
  url.search = "";
  const path = url.href.slice(scope.length);
  const navigation = req.mode === "navigate";
  let key = url.href;
  if (navigation && /^read(\/[^/]*)?$/.test(path)) key = scope + assets[1];
  if (!urls.has(key) || (!navigation && (path === "" || path === assets[1]))) return;
  event.respondWith((async () => {
    if (navigation) {
      try {
        const response = await fetch(req);
        if (response.ok) return response;
      } catch { /* Offline navigation uses the installed shell. */ }
    }
    const cache = await caches.open(nameForBuild);
    return await cache.match(key, { ignoreVary: true }) || fetch(req);
  })());
});
