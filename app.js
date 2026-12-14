// Protótipo Fase 1: filtro por ano + selos de confiança sobre prédios do OSM.
// shortcut: só 3 anos-âncora; plantas antigas vêm de WMS de terceiros, sem cache próprio.

const NOW = 2026;
const ERAS = {
  2026: { name: "Moderna (1950 até hoje)", basemap: true, ground: "#f4ecdc", sky: "#cfe0ea" },
  1930: { name: "Cidade do café (1870–1950)", basemap: false, sara: true, ground: "#e3d3b0", sky: "#e9dcc0" },
  1862: { name: "Colonial e imperial (1554–1870)", basemap: false, ground: "#bfa170", sky: "#ecd9b4" },
};
const SEALS = {
  Documentado: "Há foto, planta ou escavação deste elemento.",
  Inferido: "Deduzido de dados reais sobre o lugar.",
  Típico: "Padrão da época, sem dado deste lugar.",
  Especulativo: "Hipótese plausível.",
};
const BUILDING_LAYERS = ["buildings", "sara-blocks", "colegio", "igrejas"];
const CLICKABLE = [...BUILDING_LAYERS, "ruas"];
const PAULICEIA = "Projeto Pauliceia 2.0 (CC BY-SA 4.0)";
const PHOTO_1862 = {
  src: "img/colegio-1862.jpg",
  caption: "Igreja e Convento do Colégio, 1862 (atual Pátio do Colégio). Militão Augusto de Azevedo, acervo do Arquivo Histórico Municipal de São Paulo. Domínio público.",
  link: "https://commons.wikimedia.org/wiki/File:Milit%C3%A3o_Augusto_de_Azevedo_-_Igreja_e_Convento_do_Col%C3%A9gio,_1862.jpg",
};

const map = new maplibregl.Map({
  container: "map",
  center: [-46.6345, -23.5475],
  zoom: 16, pitch: 60, bearing: -20, maxPitch: 75, attributionControl: false,
  style: {
    version: 8,
    sources: {
      osm: { type: "raster", tileSize: 256, maxzoom: 19,
        tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
        attribution: "© OpenStreetMap contributors (ODbL)" },
      // WMS do GeoSampa, já georreferenciado. shortcut: depende do servidor da prefeitura; cachear tiles antes de publicar.
      sara: { type: "raster", tileSize: 512,
        tiles: ["https://raster.geosampa.prefeitura.sp.gov.br/geoserver/geoportal/wms?service=WMS&version=1.1.1&request=GetMap&layers=SaraBrasil_1930&styles=&srs=EPSG:3857&bbox={bbox-epsg-3857}&width=512&height=512&format=image/png&transparent=true"],
        attribution: "Mapa SARA Brasil 1930 · GeoSampa / Prefeitura de São Paulo" },
      plan1868: { type: "raster", tileSize: 512,
        tiles: ["https://pauliceia.unifesp.br/geoserver/wms?service=WMS&version=1.1.1&request=GetMap&layers=pauliceia:1868&styles=&srs=EPSG:3857&bbox={bbox-epsg-3857}&width=512&height=512&format=image/png&transparent=true"],
        attribution: "Planta de 1868 · Projeto Pauliceia 2.0 (CC BY-SA 4.0)" },
    },
    layers: [
      { id: "ground", type: "background", paint: { "background-color": "#f4ecdc" } },
      { id: "osm", type: "raster", source: "osm", paint: { "raster-saturation": -0.5, "raster-opacity": 0.55 } },
      { id: "sara", type: "raster", source: "sara", layout: { visibility: "none" } },
      { id: "plan1868", type: "raster", source: "plan1868", layout: { visibility: "none" } },
    ],
  },
});
map.addControl(new maplibregl.NavigationControl());
map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");

let data;
const $ = (id) => document.getElementById(id);
const seal = (s) => `<span class="seal ${s}">${s}</span>`;
$("legend").innerHTML = Object.entries(SEALS).map(([k, v]) => `<dt>${seal(k)}</dt><dd>${v}</dd>`).join("");

function visible(p, year) {
  if (year >= NOW) return true;            // "hoje": tudo que o OSM mostra
  return p.start !== null && p.start <= year; // passado: só o que tem data conhecida
}

let currentYear = NOW;
function setYear(year) {
  currentYear = year;
  const era = ERAS[year];
  closeCard();
  document.querySelectorAll("#timeline button[data-year]").forEach((b) =>
    b.setAttribute("aria-pressed", String(+b.dataset.year === year)));
  map.setLayoutProperty("osm", "visibility", era.basemap ? "visible" : "none");
  map.setPaintProperty("ground", "background-color", era.ground);
  map.setSky({ "sky-color": era.sky, "horizon-color": era.ground, "sky-horizon-blend": 0.6 });
  for (const id of ["sara", "sara-blocks"]) map.setLayoutProperty(id, "visibility", era.sara ? "visible" : "none");
  for (const id of ["colegio", "igrejas", "plan1868"]) map.setLayoutProperty(id, "visibility", year === 1862 ? "visible" : "none");
  map.setLayoutProperty("ruas", "visibility", year === 1930 ? "visible" : "none");
  data.features.forEach((f) => (f.properties.visible = visible(f.properties, year)));
  map.getSource("elements").setData(data);
  map.setFilter("buildings", ["==", ["get", "visible"], true]);
  fadeIn();

  const shown = data.features.filter((f) => f.properties.visible).length;
  const undated = data.features.filter((f) => f.properties.start === null).length;
  $("title").textContent = year >= NOW ? "Hoje" : year;
  $("era").textContent = era.name;
  $("summary").innerHTML = {
    2026: `${shown} prédios do OpenStreetMap. Toque num prédio para ver a fonte.`,
    1930: `Mapa da época ao fundo. Nos volumes, contorno ${seal("Inferido")} e altura ${seal("Típico")}.`,
    1862: `Colégio a partir da foto; outras igrejas do mapa de 1881 (afaste o mapa). Ao fundo, planta de 1868. Posição ${seal("Inferido")}, medidas ${seal("Típico")}.`,
  }[year];

  const later = data.features.length - shown - undated;
  const gaps = year >= NOW ? ["A altura e a data de muitos prédios não têm origem verificada."] : [
    `${undated} prédios de hoje não têm data de construção e ficaram de fora${later > 0 ? `; outros ${later} são posteriores a ${year}` : ""}.`,
    ...(era.sara
      ? ["O SARA foi levantado entre 1928 e 1933.", "O Pauliceia marca todas as ruas como 1930–1940 em bloco, não uma a uma.", "Blocos claros extraídos por máquina; a quadra do Pátio, traçada pelo Claude. Sem revisão humana."]
      : ["A planta do chão é de 1868, 6 anos depois de 1862.",
         "A posição do Colégio vem da reconstrução atual; as medidas foram escolhidas, não medidas.",
         "Igrejas vêm do mapa de 1881, 19 anos depois. Só entraram as fundadas até 1862.",
         "Santo Antônio, São Francisco, São Bento e Carmo: o contorno fica de 3 a 12 m do templo atual.",
         "Sé, São Pedro e Rosário não estão mais no lugar: a posição não pôde ser conferida.",
         "Misericórdia e Santa Teresa existiam, mas não têm contorno no mapa de 1881 e ficaram de fora."]),
  ];
  $("gap-text").innerHTML = `<ul>${gaps.map((g) => `<li>${g}</li>`).join("")}</ul>`;

  const fig = $("photo");
  fig.hidden = year !== 1862;
  if (year === 1862) fig.innerHTML = `<img src="${PHOTO_1862.src}" alt="Fotografia de 1862 da Igreja e Convento do Colégio">` +
    `<figcaption>${seal("Documentado")} ${PHOTO_1862.caption} <a href="${PHOTO_1862.link}" target="_blank" rel="noopener">Ficha no Commons</a></figcaption>`;

  // reserva o espaço que o painel e a linha do tempo cobrem
  const narrow = matchMedia("(max-width:700px)").matches;
  const padding = narrow
    ? { top: $("panel").offsetHeight + 8, bottom: 90, left: 0, right: 0 }
    : { top: 0, bottom: 90, left: 340, right: 0 };
  // 1862: mesmo ângulo da foto, do pátio olhando para o Colégio
  if (year === 1862) map.easeTo({ center: [-46.63282, -23.54809], zoom: narrow ? 17.9 : 18.5, ...camera(72, 67), padding });
  else map.easeTo({ padding, ...(map.getZoom() > 17.5 && { zoom: 16, ...camera(60, -20) }) });
}

// 2D: vista de cima, norte para cima, sem girar nem inclinar
let flat = false;
const camera = (pitch, bearing) => (flat ? { pitch: 0, bearing: 0 } : { pitch, bearing });
$("view").addEventListener("click", () => {
  flat = !flat;
  for (const h of [map.dragRotate, map.touchPitch]) h[flat ? "disable" : "enable"]();
  for (const h of [map.touchZoomRotate, map.keyboard]) h[flat ? "disableRotation" : "enableRotation"]();
  map.setVerticalFieldOfView(flat ? 1 : 36.87); // ângulo mínimo: paredes somem, fica planta
  map.easeTo(currentYear === 1862 ? camera(72, 67) : camera(60, -20));
  $("view").querySelector("b").textContent = flat ? "3D" : "2D";
  $("view").setAttribute("aria-label", `Ver mapa em ${flat ? "3D" : "2D"}`);
});

// troca de ano: os volumes surgem em vez de piscar
function fadeIn() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const id of BUILDING_LAYERS) {
    map.setPaintProperty(id, "fill-extrusion-opacity-transition", { duration: 0 });
    map.setPaintProperty(id, "fill-extrusion-opacity", 0);
  }
  requestAnimationFrame(() => requestAnimationFrame(() => {
    for (const id of BUILDING_LAYERS) {
      map.setPaintProperty(id, "fill-extrusion-opacity-transition", { duration: 280 });
      map.setPaintProperty(id, "fill-extrusion-opacity", 0.94);
    }
  }));
}

// "style.load" não espera os ladrilhos: os prédios entram mesmo com mapa de fundo lento
map.once("style.load", async () => {
  data = await (await fetch("data/elements.geojson?v=3")).json();
  map.addSource("elements", { type: "geojson", data, attribution: "Prédios © OpenStreetMap contributors (ODbL)" });
  map.addLayer({
    id: "buildings", type: "fill-extrusion", source: "elements",
    paint: {
      "fill-extrusion-height": ["get", "height"],
      "fill-extrusion-color": ["match", ["get", "height_seal"], "Típico", "#d9c7a2", "#bb9a72"],
      "fill-extrusion-opacity": 0.9,
    },
  });
  map.addSource("sara-blocks", { type: "geojson", data: "data/sara-1930.geojson?v=3",
    attribution: "Contornos derivados do SARA" });
  map.addLayer({
    id: "sara-blocks", type: "fill-extrusion", source: "sara-blocks", layout: { visibility: "none" },
    paint: { "fill-extrusion-height": ["get", "height"], "fill-extrusion-color": ["case", ["get", "hand"], "#ad5f43", "#efe2c2"] },
  });
  map.addSource("colegio", { type: "geojson", data: "data/colegio-1862.geojson?v=3",
    attribution: "Posição derivada do OpenStreetMap (ODbL)" });
  map.addLayer({
    id: "colegio", type: "fill-extrusion", source: "colegio", layout: { visibility: "none" },
    paint: { "fill-extrusion-base": ["get", "base"], "fill-extrusion-height": ["get", "height"],
             "fill-extrusion-color": ["get", "color"] },
  });
  // dados do Pauliceia em fontes próprias: licença CC BY-SA, diferente do OSM e do SARA
  map.addSource("ruas", { type: "geojson", data: "data/pauliceia-ruas-1930.geojson?v=2", attribution: PAULICEIA });
  map.addLayer({ id: "ruas", type: "line", source: "ruas", layout: { visibility: "none", "line-cap": "round" },
    paint: { "line-color": "#5b2a86", "line-width": 3 } }, "buildings");
  map.addSource("igrejas", { type: "geojson", data: "data/pauliceia-igrejas-1881.geojson?v=1", attribution: PAULICEIA });
  map.addLayer({
    id: "igrejas", type: "fill-extrusion", source: "igrejas", layout: { visibility: "none" },
    paint: { "fill-extrusion-height": ["get", "height"], "fill-extrusion-color": "#e9ddc3" },
  });
  map.setLight({ anchor: "viewport", color: "#fff1d6", intensity: 0.4, position: [1.4, 200, 35] });
  setYear(NOW);
  // no celular o crédito começa recolhido atrás do "i", para não cobrir o mapa
  if (matchMedia("(max-width:700px)").matches)
    map.once("idle", () => document.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));
  document.querySelectorAll("#timeline button[data-year]").forEach((b) =>
    b.addEventListener("click", () => setYear(+b.dataset.year)));
});

function closeCard() { $("card").hidden = true; }
$("card-close").addEventListener("click", closeCard);
addEventListener("keydown", (e) => e.key === "Escape" && closeCard());

map.on("click", (e) => {
  const layers = CLICKABLE.filter((id) => map.getLayer(id));
  const hit = map.queryRenderedFeatures(e.point, { layers })[0];
  if (!hit) return closeCard();
  const p = hit.properties;
  // dado do OSM é de hoje: no passado "Documentado" cai para "Inferido" (assumido igual); nunca sobe um selo
  const level = (s) => (currentYear < NOW && s === "Documentado" ? "Inferido" : s);
  const row = (label, s) => `<dt>${label}</dt><dd>${seal(level(s))} ${SEALS[level(s)]}</dd>`;
  const flat = p.height === undefined; // ruas: sem altura
  $("card-title").textContent = p.name || "Prédio sem nome";
  $("card-body").innerHTML = row(flat ? "Traçado" : "Contorno", p.footprint_seal) +
    (flat ? "" : row(`Altura: ${Math.round(p.height)} m`, p.height_seal)) +
    (hit.layer.id === "buildings" ? `<dt>Construção</dt><dd>${p.start ?? "data desconhecida"}</dd>` : "") +
    `<dt>Fonte</dt><dd></dd>`;
  $("card-body").lastElementChild.textContent = p.source;
  $("card").hidden = false;
  $("card").focus({ preventScroll: true });
});
map.on("mouseenter", CLICKABLE, () => (map.getCanvas().style.cursor = "pointer"));
map.on("mouseleave", CLICKABLE, () => (map.getCanvas().style.cursor = ""));
