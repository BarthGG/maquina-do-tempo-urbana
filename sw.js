// Cache para instalar e abrir sem internet. Arquivos do site: rede primeiro, para nunca servir versão velha.
// Os ladrilhos do OpenStreetMap não passam por aqui (a política de uso deles não permite guardá-los para offline).
const CACHE = "odyssey-v26";
const LIB = "https://unpkg.com/maplibre-gl@5.24.2/dist/maplibre-gl";
const THREE = "vendor/three/three.module.js", THREE_CORE = "vendor/three/three.core.js";
const FOTOS = ["sao-bento", "rua-xv", "libero", "anhangabau", "prates", "martinelli", "sampaio", "teatro", "se-1915", "se-1932"];
const CORE = [
  "./", "style.css", "app.js", "manifest.webmanifest", "img/colegio-1862.jpg", "img/icon-192.png",
  "data/elements.geojson", "data/sara-1930.geojson", "data/colegio-1862.geojson",
  "data/pauliceia-ruas-1930.geojson", "data/trilhos-1930.geojson", "data/parque-1930.json", "data/pauliceia-igrejas-1881.geojson", "data/pauliceia-agua-1881.geojson",
  "cidade3d.js", "caminhar.js", "lugares.js", "data/areas-1930.geojson", "data/lugares-1930.json", "data/pauliceia-1930.geojson",
  ...FOTOS.map((n) => `img/1930/${n}.jpg`),
  ...["postprocessing/EffectComposer", "postprocessing/RenderPass", "postprocessing/Pass", "postprocessing/ShaderPass", "postprocessing/MaskPass", "postprocessing/GTAOPass",
    "postprocessing/OutputPass", "loaders/GLTFLoader", "utils/BufferGeometryUtils", "utils/SkeletonUtils", "shaders/CopyShader", "shaders/GTAOShader", "shaders/PoissonDenoiseShader", "shaders/OutputShader", "math/SimplexNoise"].map((n) => `vendor/three/addons/${n}.js`),
  "modelos/kit-1930.glb",
  LIB + ".js", LIB + ".css", THREE, THREE_CORE,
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
