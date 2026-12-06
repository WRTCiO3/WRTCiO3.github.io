// Service Worker: hält das Stimmmodell dauerhaft auf dem Gerät.
// Modell-Dateien: einmal laden, danach immer aus dem Speicher.
// App-Dateien: zuerst online holen (damit Updates sofort ankommen), offline aus dem Speicher.
const MODELS = "voice-models-v1";
// Zusätzliche Kopfzeilen, damit die Seite "cross-origin isolated" ist: dann darf die lokale Stimme
// auf dem Prozessor mehrere Kerne gleichzeitig nutzen (deutlich schneller, wenn kein WebGPU da ist).
function isolate(res) {
  if (!res || res.status === 0 || res.type === "opaque") return res;
  const h = new Headers(res.headers);
  h.set("Cross-Origin-Embedder-Policy", "require-corp");
  h.set("Cross-Origin-Opener-Policy", "same-origin");
  h.set("Cross-Origin-Resource-Policy", "same-origin");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
const APP = "voice-app-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || !url.pathname.includes("/voice/")) return;

  // Geschwindigkeitstest: immer frisch aus dem Netz, nichts speichern
  if (url.searchParams.has("speedtest")) { e.respondWith(fetch(e.request, { cache: "no-store" }).then(isolate)); return; }

  if (url.pathname.includes("/voice/models/")) {
    e.respondWith((async () => {
      const cache = await caches.open(MODELS);
      const hit = await cache.match(e.request);
      if (hit) return isolate(hit);
      const res = await fetch(e.request);
      if (res.ok) await cache.put(e.request, res.clone());
      return isolate(res);
    })());
    return;
  }

  e.respondWith((async () => {
    const cache = await caches.open(APP);
    try {
      const res = await fetch(e.request, { cache: "no-cache" });
      if (res.ok) cache.put(e.request, res.clone());
      return isolate(res);
    } catch {
      return isolate(await cache.match(e.request)) || Response.error();
    }
  })());
});
