/* Offline-Hülle: erst Netz (damit Updates sofort ankommen), sonst Cache. */
const CACHE = "alltag-v11";
const SHELL = ["./", "index.html", "style.css", "app.js", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png"];

self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  /* Eigene Dateien immer frisch beim Server anfragen, damit Updates sofort ankommen. */
  const sameOrigin = new URL(e.request.url).origin === location.origin;
  if (!sameOrigin && !/fonts\.(googleapis|gstatic)\.com$/.test(new URL(e.request.url).hostname)) return;
  e.respondWith(
    fetch(e.request, sameOrigin ? { cache: "no-cache" } : {}).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match("index.html")))
  );
});
