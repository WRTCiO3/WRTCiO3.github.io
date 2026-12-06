// Service Worker: hält das Stimmmodell dauerhaft auf dem Gerät.
// Modell-Dateien: einmal laden, danach immer aus dem Speicher.
// App-Dateien: zuerst online holen (damit Updates sofort ankommen), offline aus dem Speicher.
const MODELS = "voice-models-v1";
const APP = "voice-app-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || !url.pathname.includes("/voice/")) return;

  if (url.pathname.includes("/voice/models/")) {
    e.respondWith((async () => {
      const cache = await caches.open(MODELS);
      const hit = await cache.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) await cache.put(e.request, res.clone());
      return res;
    })());
    return;
  }

  e.respondWith((async () => {
    const cache = await caches.open(APP);
    try {
      const res = await fetch(e.request, { cache: "no-cache" });
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    } catch {
      return (await cache.match(e.request)) || Response.error();
    }
  })());
});
