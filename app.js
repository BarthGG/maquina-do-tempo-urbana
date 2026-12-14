// Protótipo Fase 1: filtro por ano + selos de confiança sobre prédios do OSM.
// shortcut: só 3 anos-âncora e dados do OSM; georreferenciar Sara 1930 / Pauliceia na Fase 1 seguinte.

const NOW = 2026;
const ERAS = {
  2026: { name: "Moderna (1950 até hoje)", basemap: true },
  1930: { name: "Cidade do café (1870–1950)", basemap: false, sara: true },
  1862: { name: "Colonial e imperial (1554–1870)", basemap: false },
};
const PHOTO_1862 = {
  src: "img/colegio-1862.jpg",
  caption: "Igreja e Convento do Colégio, 1862 (atual Pátio do Colégio). Militão Augusto de Azevedo, acervo do Arquivo Histórico Municipal de São Paulo. Domínio público.",
  link: "https://commons.wikimedia.org/wiki/File:Milit%C3%A3o_Augusto_de_Azevedo_-_Igreja_e_Convento_do_Col%C3%A9gio,_1862.jpg",
};

const map = new maplibregl.Map({
  container: "map",
  center: [-46.6335, -23.5489],
  zoom: 16.6, pitch: 60, bearing: -20, maxPitch: 75,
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
    },
    layers: [
      { id: "osm", type: "raster", source: "osm", paint: { "raster-saturation": -0.5, "raster-opacity": 0.55 } },
      { id: "sara", type: "raster", source: "sara", layout: { visibility: "none" } },
    ],
  },
});
map.addControl(new maplibregl.NavigationControl());

let data;
const $ = (id) => document.getElementById(id);

function visible(p, year) {
  if (year >= NOW) return true;            // "hoje": tudo que o OSM mostra
  return p.start !== null && p.start <= year; // passado: só o que tem data conhecida
}

let currentYear = NOW;
function setYear(year) {
  currentYear = year;
  const era = ERAS[year];
  document.querySelectorAll(".years button").forEach((b) =>
    b.setAttribute("aria-pressed", String(+b.dataset.year === year)));
  map.setLayoutProperty("osm", "visibility", era.basemap ? "visible" : "none");
  $("map").style.background = era.basemap ? "#f4ecdc" : "#e3d3b0";
  for (const id of ["sara", "sara-blocks"]) map.setLayoutProperty(id, "visibility", era.sara ? "visible" : "none");
  map.setLayoutProperty("colegio", "visibility", year === 1862 ? "visible" : "none");
  // no celular o painel cobre os 45% de baixo; no desktop, a esquerda
  const narrow = matchMedia("(max-width:700px)").matches;
  const padding = { top: 0, right: 0, left: !narrow && year === 1862 ? 350 : 0, bottom: narrow ? innerHeight * 0.45 : 0 };
  // 1862: mesmo ângulo da foto, do pátio olhando para o Colégio
  if (year === 1862) map.easeTo({ center: [-46.63282, -23.54809], zoom: narrow ? 18.3 : 18.6, pitch: 72, bearing: 67, padding });
  else map.setPadding(padding);
  map.setFilter("buildings", ["==", ["get", "visible"], true]);
  data.features.forEach((f) => (f.properties.visible = visible(f.properties, year)));
  map.getSource("elements").setData(data);

  const shown = data.features.filter((f) => f.properties.visible).length;
  const hidden = data.features.length - shown;
  const undated = data.features.filter((f) => f.properties.start === null).length;
  $("era").textContent = `${year >= NOW ? "Hoje" : year} · ${era.name}`;
  let html = `<p>${shown} prédio(s) com dado para este ano.</p>`;
  if (year < NOW) {
    html += `<div class="gap"><strong>Lacuna:</strong> ${hidden} prédio(s) de hoje não são mostrados porque ` +
      `${undated} deles não têm data de construção e os demais foram construídos depois de ${year}. ` +
      (era.sara ? "</div>" : `O traçado das ruas de ${year} ainda não foi carregado, então o mapa de fundo atual foi desligado.</div>`);
  }
  if (era.sara) html += `<p><span class="seal Documentado">Documentado</span> Fundo: mapa SARA Brasil (levantado entre 1928 e 1933), via GeoSampa. ` +
    `Em 3D: blocos claros extraídos por máquina; a quadra do Pátio (mais escura) traçada à mão pelo Claude. Sem revisão humana: contorno ` +
    `<span class="seal Inferido">Inferido</span>, altura <span class="seal Típico">Típico</span>.</p>`;
  if (year === 1862) html += `<p>Volumes claros: Igreja e Colégio. A forma vem da foto; posição <span class="seal Inferido">Inferido</span> ` +
    `(reconstrução atual no mesmo local) e medidas <span class="seal Típico">Típico</span>. Sem revisão humana.</p>`;
  $("status").innerHTML = html;

  const fig = $("photo");
  if (year === 1862) {
    fig.innerHTML = `<img src="${PHOTO_1862.src}" alt="Fotografia de 1862 da Igreja e Convento do Colégio">` +
      `<figcaption><span class="seal Documentado">Documentado</span> ${PHOTO_1862.caption} ` +
      `<a href="${PHOTO_1862.link}" target="_blank" rel="noopener">Ficha no Commons</a></figcaption>`;
    fig.hidden = false;
  } else fig.hidden = true;
}

map.on("load", async () => {
  data = await (await fetch("data/elements.geojson")).json();
  map.addSource("elements", { type: "geojson", data, attribution: "Prédios © OpenStreetMap contributors (ODbL)" });
  map.addLayer({
    id: "buildings", type: "fill-extrusion", source: "elements",
    paint: {
      "fill-extrusion-height": ["get", "height"],
      "fill-extrusion-color": ["match", ["get", "height_seal"], "Típico", "#c9b48a", "#a8793f"],
      "fill-extrusion-opacity": 0.9,
    },
  });
  map.addSource("sara-blocks", { type: "geojson", data: "data/sara-1930.geojson",
    attribution: "Contornos derivados do mapa SARA Brasil 1930 · GeoSampa" });
  map.addLayer({
    id: "sara-blocks", type: "fill-extrusion", source: "sara-blocks", layout: { visibility: "none" },
    paint: { "fill-extrusion-height": ["get", "height"], "fill-extrusion-color": ["case", ["get", "hand"], "#9c6b4a", "#e8d9b5"], "fill-extrusion-opacity": 0.8 },
  });
  map.addSource("colegio", { type: "geojson", data: "data/colegio-1862.geojson",
    attribution: "Posição derivada do OpenStreetMap (ODbL)" });
  map.addLayer({
    id: "colegio", type: "fill-extrusion", source: "colegio", layout: { visibility: "none" },
    paint: { "fill-extrusion-base": ["get", "base"], "fill-extrusion-height": ["get", "height"],
             "fill-extrusion-color": ["get", "color"] },
  });
  setYear(NOW);
  document.querySelectorAll(".years button").forEach((b) =>
    b.addEventListener("click", () => setYear(+b.dataset.year)));
});

map.on("click", ["buildings", "sara-blocks", "colegio"], (e) => {
  const p = e.features[0].properties;
  // dado do OSM é de hoje: no passado "Documentado" cai para "Inferido" (assumido igual); nunca sobe um selo
  const seal = (s) => (currentYear < NOW && s === "Documentado" ? "Inferido" : s);
  const li = (label, seal) => `${label}: <span class="seal ${seal}">${seal}</span>`;
  new maplibregl.Popup().setLngLat(e.lngLat).setHTML(
    `<strong>${p.name || "Prédio sem nome"}</strong><br>` +
    `${li("Contorno", seal(p.footprint_seal))}<br>${li("Altura (" + p.height + " m)", seal(p.height_seal))}<br>` +
    `Construção: ${p.start ?? "data desconhecida"}<br><small>Fonte: ${p.source}</small>`
  ).addTo(map);
});
map.on("mouseenter", ["buildings", "sara-blocks", "colegio"], () => (map.getCanvas().style.cursor = "pointer"));
map.on("mouseleave", ["buildings", "sara-blocks", "colegio"], () => (map.getCanvas().style.cursor = ""));
