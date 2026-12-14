// Cache para instalar e abrir sem internet. Arquivos do site: rede primeiro, para nunca servir versão velha.
// Os ladrilhos do OpenStreetMap não passam por aqui (a política de uso deles não permite guardá-los para offline).
const CACHE = "odyssey-v1";
const LIB = "https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl";
const CORE = [
  "./", "style.css", "app.js", "manifest.webmanifest", "img/colegio-1862.jpg", "img/icon-192.png",
  "data/elements.geojson", "data/sara-1930.geojson", "data/colegio-1862.geojson",
  "data/pauliceia-ruas-1930.geojson", "data/pauliceia-igrejas-1881.geojson", "data/pauliceia-agua-1881.geojson",
  LIB + ".js", LIB + ".css",
];

self.addEventListener("install", (e) =>
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())));

self.addEventListener("activate", (e) =>
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim())));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  const lib = url.href.startsWith(LIB);
  if (e.request.method !== "GET" || (!lib && url.origin !== location.origin)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // a biblioteca tem versão no endereço: nunca muda, vem do cache
    if (lib) return (await cache.match(url.href)) || fetch(e.request);
    try {
      const fresh = await fetch(e.request);
      if (fresh.ok) e.waitUntil(cache.put(e.request, fresh.clone()));
      return fresh;
    } catch (err) {
      const saved = (await cache.match(e.request)) || (await cache.match(e.request, { ignoreSearch: true }));
      if (saved) return saved;
      throw err;
    }
  })());
});
