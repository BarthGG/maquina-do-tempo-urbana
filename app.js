// Protótipo Fase 1: filtro por ano + selos de confiança sobre prédios do OSM.
// shortcut: 6 anos-âncora; mapas antigos são uma imagem só (~0,65 m/px), usar ladrilhos se faltar nitidez.

const NOW = 2026;
const ERAS = {
  2026: { name: "Moderna (1950 até hoje)", basemap: true, ground: "#f4ecdc", sky: "#cfe0ea" },
  1930: { name: "Cidade do café (1870–1950)", basemap: false, sara: true, ground: "#e3d3b0", sky: "#e9dcc0" },
  1862: { name: "Colonial e imperial (1554–1870)", basemap: false, ground: "#bfa170", sky: "#ecd9b4" },
};
const seal = (s) => `<span class="seal ${s}">${s}</span>`;
// Eras antigas: não há prédio nem rua a mostrar; só rios, uma zona aproximada e texto com a fonte.
const RIVERS_GAP = "Os rios desenhados são os do mapa de 1881, usados como aproximação. O curso antigo pode ter sido outro.";
const ANCIENT = {
  "1500": {
    title: "1500", name: "Antes de 1554", ground: "#9bae74", sky: "#cfe3e0", rivers: true, village: true,
    summary: `Uma aldeia tupiniquim, ligada ao cacique Tibiriçá, ficava numa colina entre os rios Tamanduateí e Anhangabaú. O círculo é uma área aproximada ${seal("Especulativo")}.`,
    gaps: ["Não encontramos escavação nem registro material da aldeia neste lugar.",
      "As fontes divergem sobre o ponto exato: perto do Largo de São Bento ou no Pátio do Colégio. O círculo cobre os dois.",
      "Não há dado para desenhar casas.", RIVERS_GAP],
    sources: [["Wikipédia: Inhapuambuçu", "https://pt.wikipedia.org/wiki/Inhapuambu%C3%A7u"],
      ["ALESP: 460 anos, parte 5", "https://www.al.sp.gov.br/noticia/?id=355000"]],
  },
  "-18000": {
    title: "20 mil anos atrás", name: "Era do Gelo (último máximo glacial)", ground: "#b7b08a", sky: "#dbe4ea",
    summary: `Clima mais frio que o de hoje; campos avançaram sobre áreas de floresta no Sudeste ${seal("Típico")}.`,
    gaps: ["O registro vem da cratera de Colônia, no extremo sul da cidade, e de outros pontos do Sudeste. Não há dado deste quarteirão.",
      "Os estudos não concordam sobre o quanto a floresta recuou; há trabalho que a descreve como resistente nesse período.",
      "Não sabemos como eram o relevo, os rios e os animais neste ponto. Por isso o mapa está vazio."],
    sources: [["Pesquisa FAPESP: cratera de Colônia", "https://revistapesquisa.fapesp.br/en/sao-paulo-was-once-covered-by-forest/"],
      ["Revista Brasileira de Geografia: registro de Campinas", "https://scielo.br/j/bjgeo/a/bf3Fvyn6B7LjFfJz6TbLLQC/?lang=en"]],
  },
  "-30000000": {
    title: "30 milhões de anos atrás", name: "Tempo profundo (Oligoceno)", ground: "#c2a06c", sky: "#e4dccb",
    summary: `A Bacia de São Paulo recebia sedimentos de leques aluviais, lagos e rios; a vegetação era arbustiva, em clima que não parece tropical ${seal("Típico")}.`,
    gaps: ["A idade vem de pólen fóssil da bacia; estudos mais antigos propuseram outras idades.",
      "Não há dado deste ponto exato. O contorno atual das ruas aparece só para você se localizar."],
    sources: [["Lima et al., 1991: palinologia da Bacia de São Paulo", "https://revistaig.emnuvens.com.br/rig/article/download/197/179"],
      ["Riccomini et al., 1996: rift do Sudeste", "https://repositorio.usp.br/bitstreams/426c338c-e939-44a3-89c1-e72fac17c172"]],
  },
};
Object.assign(ERAS, ANCIENT);
const SEALS = {
  Documentado: "Há foto, planta, registro escrito ou escavação deste elemento.",
  Inferido: "Deduzido de dados reais sobre o lugar.",
  Típico: "Padrão da época, sem dado deste lugar.",
  Especulativo: "Hipótese plausível.",
};
const BUILDING_LAYERS = ["buildings", "sara-blocks", "colegio", "igrejas"];
const CLICKABLE = [...BUILDING_LAYERS, "enderecos", "bondes", "ruas", "agua", "aldeia"];
const PAULICEIA = "Ruas, igrejas, rios e planta de 1868: Projeto Pauliceia 2.0 (CC BY-SA 4.0)";
const PHOTO_1862 = {
  src: "img/colegio-1862.jpg",
  caption: "Igreja e Convento do Colégio, 1862 (atual Pátio do Colégio). Militão Augusto de Azevedo, acervo do Arquivo Histórico Municipal de São Paulo. Domínio público.",
  link: "https://commons.wikimedia.org/wiki/File:Milit%C3%A3o_Augusto_de_Azevedo_-_Igreja_e_Convento_do_Col%C3%A9gio,_1862.jpg",
};

// noroeste, nordeste, sudeste, sudoeste; mesmos limites de tools/cache_maps.py
const MAP_IMAGE_BOUNDS = [[-46.648, -23.537], [-46.622, -23.537], [-46.622, -23.557], [-46.648, -23.557]];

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
    },
    layers: [
      { id: "ground", type: "background", paint: { "background-color": "#f4ecdc" } },
      { id: "osm", type: "raster", source: "osm", paint: { "raster-saturation": -0.5, "raster-opacity": 0.55 } },
    ],
  },
});
map.addControl(new maplibregl.NavigationControl());
map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");

let data;
const $ = (id) => document.getElementById(id);
$("legend").innerHTML = Object.entries(SEALS).map(([k, v]) => `<dt>${seal(k)}</dt><dd>${v}</dd>`).join("");

function visible(p, year) {
  if (year >= NOW) return true;            // "hoje": tudo que o OSM mostra
  return p.start !== null && p.start <= year; // passado: só o que tem data conhecida
}

// imagens geradas por tools/cache_maps.py; ~3 MB cada, então só baixam quando a era é aberta
function mapImage(id, file) {
  if (map.getSource(id)) return;
  map.addSource(id, { type: "image", url: `img/${file}`, coordinates: MAP_IMAGE_BOUNDS });
  map.addLayer({ id, type: "raster", source: id }, "ruas"); // abaixo de ruas, rios e volumes
}

// 1930 tem módulos próprios (three.js, fotos, endereços): só baixam quando a era é aberta
let layers1930;
function load1930() {
  return (layers1930 ??= (async () => {
    const [{ createCity, prepare1930 }, { createPlaces }, sara] = await Promise.all([
      import("./cidade3d.js?v=4"), import("./lugares.js?v=1"),
      fetch("data/sara-1930.geojson?v=5").then((r) => r.json()),
    ]);
    const prepared = prepare1930(sara, data);
    map.getSource("sara-blocks").setData(prepared.collection);
    const city = createCity(map, prepared);
    const places = await createPlaces(map, openPlace);
    // as fontes novas reabrem o crédito; no celular ele volta para trás do "i"
    if (matchMedia("(max-width:700px)").matches)
      map.once("idle", () => document.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));
    return { setVisible(on) { city.setVisible(on); places.setVisible(on); } };
  })().catch((error) => {
    layers1930 = undefined; // permite tentar de novo
    $("summary").textContent = "Não foi possível carregar os volumes de 1930. Verifique a internet e toque em 1930 de novo.";
    throw error;
  }));
}

let currentYear = NOW;
function setYear(year) {
  currentYear = year;
  const era = ERAS[year];
  closeCard();
  document.querySelectorAll("#timeline button[data-year]").forEach((b) =>
    b.setAttribute("aria-pressed", String(+b.dataset.year === year)));
  const ancient = String(year) in ANCIENT;
  // nas eras antigas o mapa de hoje fica quase apagado, só para se localizar
  map.setLayoutProperty("osm", "visibility", era.basemap || ancient ? "visible" : "none");
  map.setPaintProperty("osm", "raster-opacity", ancient ? 0.16 : 0.55);
  map.setLayoutProperty("agua", "visibility", era.rivers ? "visible" : "none");
  for (const id of ["aldeia", "aldeia-borda"]) map.setLayoutProperty(id, "visibility", era.village ? "visible" : "none");
  map.setPaintProperty("ground", "background-color", era.ground);
  map.setSky({ "sky-color": era.sky, "horizon-color": era.ground, "sky-horizon-blend": 0.6 });
  if (era.sara) mapImage("sara", "sara-1930.jpg");
  if (year === 1862) mapImage("plan1868", "planta-1868.jpg");
  for (const [id, on] of [["sara", era.sara], ["plan1868", year === 1862]])
    if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  map.setLayoutProperty("sara-blocks", "visibility", era.sara ? "visible" : "none");
  for (const id of ["colegio", "igrejas"]) map.setLayoutProperty(id, "visibility", year === 1862 ? "visible" : "none");
  map.setLayoutProperty("ruas", "visibility", year === 1930 ? "visible" : "none");
  $("extra-1930").hidden = year !== 1930;
  if (year === 1930) load1930().then((l) => l.setVisible(currentYear === 1930));
  else layers1930?.then((l) => l.setVisible(false));
  data.features.forEach((f) => (f.properties.visible = visible(f.properties, year)));
  map.getSource("elements").setData(data);
  map.setLayoutProperty("buildings", "visibility", year === 1930 ? "none" : "visible"); // 1930 é desenhado por cidade3d.js
  map.setFilter("buildings", ["==", ["get", "visible"], true]);
  fadeIn();

  const shown = data.features.filter((f) => f.properties.visible).length;
  const undated = data.features.filter((f) => f.properties.start === null).length;
  $("title").textContent = year >= NOW ? "Hoje" : era.title ?? year;
  $("title").classList.toggle("long", ancient);
  $("era").textContent = era.name;
  $("summary").innerHTML = era.summary ?? {
    2026: `${shown} prédios do OpenStreetMap. Toque num prédio para ver a fonte.`,
    1930: `Toque numa foto ou num prédio. Contornos do mapa da época ${seal("Inferido")}; fachadas, cores, telhados e alturas ${seal("Típico")}.`,
    1862: `Colégio a partir da foto; outras igrejas do mapa de 1881 (afaste o mapa). Ao fundo, planta de 1868. Posição ${seal("Inferido")}, medidas ${seal("Típico")}.`,
  }[year];

  const later = data.features.length - shown - undated;
  const gaps = ancient ? era.gaps : year >= NOW ? ["A altura e a data de muitos prédios não têm origem verificada."] : [
    `${undated} prédios de hoje não têm data de construção e ficaram de fora${later > 0 ? `; outros ${later} são posteriores a ${year}` : ""}.`,
    ...(era.sara
      ? ["O SARA foi levantado entre 1928 e 1933.",
         "As fachadas, cores e telhados são desenhados no padrão da época: não copiam os prédios reais. O número de andares das quadras é sorteado entre 2 e 4.",
         "Nos marcos que ainda existem, o contorno é o de hoje. A Catedral aparece em obras; os Palacetes Prates e o antigo Viaduto do Chá não têm modelo próprio.",
         "As fotos têm datas entre 1915 e a década de 1930. Endereços são registros de 1915 a 1935, ou de negócios ativos em 1930; a posição é aproximada.", "O Pauliceia marca todas as ruas como 1930–1940 em bloco, não uma a uma.", "Blocos claros extraídos por máquina e recortados pelas ruas do Pauliceia, onde o SARA mostra rua; a quadra do Pátio, traçada pelo Claude. Sem revisão humana."]
      : ["A planta do chão é de 1868, 6 anos depois de 1862.",
         "A posição do Colégio vem da reconstrução atual; as medidas foram escolhidas, não medidas.",
         "Igrejas vêm do mapa de 1881, 19 anos depois. Só entraram as fundadas até 1862.",
         "Santo Antônio, São Francisco, São Bento e Carmo: o contorno fica de 3 a 12 m do templo atual.",
         "Sé, São Pedro e Rosário não estão mais no lugar: a posição não pôde ser conferida.",
         "Misericórdia e Santa Teresa existiam, mas não têm contorno no mapa de 1881 e ficaram de fora."]),
  ];
  $("gap-text").innerHTML = `<ul>${gaps.map((g) => `<li>${g}</li>`).join("")}</ul>` + (era.sources
    ? `<p>Fontes desta era: ${era.sources.map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`).join("; ")}.</p>` : "");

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
  else if (year === 1930) map.easeTo({ padding, center: [-46.6352, -23.5467], zoom: narrow ? 16.9 : 17.5, ...camera(62, -38) });
  else if (ancient) map.easeTo({ padding, center: [-46.6345, -23.5468], zoom: narrow ? 14.6 : 15.2, ...camera(50, -20) });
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
  map.easeTo(currentYear === 1862 ? camera(72, 67) : currentYear === 1930 ? camera(62, -38) : camera(60, -20));
  $("view").querySelector("b").textContent = flat ? "3D" : "2D";
  $("view").setAttribute("aria-label", `Ver mapa em ${flat ? "3D" : "2D"}`);
});

// troca de ano: os volumes surgem em vez de piscar
function fadeIn() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const faded = BUILDING_LAYERS.filter((id) => id !== "sara-blocks");
  for (const id of faded) {
    map.setPaintProperty(id, "fill-extrusion-opacity-transition", { duration: 0 });
    map.setPaintProperty(id, "fill-extrusion-opacity", 0);
  }
  requestAnimationFrame(() => requestAnimationFrame(() => {
    for (const id of faded) {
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
  // invisível: quem desenha 1930 é cidade3d.js; esta camada só responde ao toque
  map.addSource("sara-blocks", { type: "geojson", data: { type: "FeatureCollection", features: [] },
    attribution: "Mapa SARA Brasil 1930: GeoSampa / Prefeitura de São Paulo (CC BY-SA 4.0) | Contorno dos marcos © OpenStreetMap contributors (ODbL)" });
  map.addLayer({
    id: "sara-blocks", type: "fill-extrusion", source: "sara-blocks", layout: { visibility: "none" },
    paint: { "fill-extrusion-height": ["get", "height"], "fill-extrusion-opacity": 0 },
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
  map.addSource("agua", { type: "geojson", data: "data/pauliceia-agua-1881.geojson?v=2", attribution: PAULICEIA });
  map.addLayer({ id: "agua", type: "fill", source: "agua", layout: { visibility: "none" },
    paint: { "fill-color": "#3f7ea6" } }, "buildings");
  // zona de 280 m de raio que cobre o Pátio do Colégio e o Largo de São Bento
  const [lon, lat, radius] = [-46.634, -23.54585, 280];
  const circle = Array.from({ length: 65 }, (_, i) => [
    lon + (radius / 102000) * Math.cos((i * Math.PI) / 32),
    lat + (radius / 111000) * Math.sin((i * Math.PI) / 32),
  ]);
  map.addSource("aldeia", { type: "geojson", data: { type: "Feature", geometry: { type: "Polygon", coordinates: [circle] },
    properties: { name: "Aldeia tupiniquim: área aproximada", footprint_seal: "Especulativo",
      source: "Relatos sobre Inhapuambuçu; sem registro arqueológico conhecido por este projeto" } } });
  map.addLayer({ id: "aldeia", type: "fill", source: "aldeia", layout: { visibility: "none" },
    paint: { "fill-color": "#7b2a8c", "fill-opacity": 0.18 } });
  map.addLayer({ id: "aldeia-borda", type: "line", source: "aldeia", layout: { visibility: "none" },
    paint: { "line-color": "#7b2a8c", "line-width": 2, "line-dasharray": [3, 2] } });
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

// texto vindo de arquivos de dados entra como texto, nunca como HTML
function showCard(title, rows, figure) {
  $("card-title").textContent = title;
  $("card-figure").replaceChildren(...(figure ?? []));
  $("card-body").replaceChildren(...rows.flatMap(([label, value]) => {
    const dt = Object.assign(document.createElement("dt"), { textContent: label });
    const dd = document.createElement("dd");
    dd.append(...[value].flat());
    return [dt, dd];
  }));
  $("card").hidden = false;
  $("card").scrollTop = 0;
  $("card").focus({ preventScroll: true });
}
const badge = (s) => Object.assign(document.createElement("span"), { className: `seal ${s}`, textContent: s });
const link = (text, href) => Object.assign(document.createElement("a"), { textContent: text, href, target: "_blank", rel: "noopener" });

function openPlace(place, page) {
  const image = Object.assign(document.createElement("img"), { src: `img/1930/${place.id}.jpg`, alt: `Fotografia: ${place.name}, ${place.date}` });
  const caption = document.createElement("figcaption");
  caption.append(badge("Documentado"), ` Foto: ${place.author}, ${place.date}. Domínio público. `, link("Ficha no Commons", page));
  showCard(place.name, [["O que se vê", place.text], ...(place.more ? [["Para saber mais", link(...place.more)]] : [])], [image, caption]);
}

map.on("click", (e) => {
  const layers = CLICKABLE.filter((id) => map.getLayer(id));
  const hit = map.queryRenderedFeatures(e.point, { layers })[0];
  if (!hit) return closeCard();
  const p = hit.properties;
  // dado do OSM é de hoje: no passado "Documentado" cai para "Inferido" (assumido igual); nunca sobe um selo
  const level = (s) => (currentYear < NOW && s === "Documentado" ? "Inferido" : s);
  const row = (label, s) => [label, [badge(level(s)), ` ${SEALS[level(s)]}`]];
  if (hit.source === "pauliceia-1930") {
    return showCard(p.name, [["O que era", p.kind], [p.kind === "Bonde" ? "Em operação" : "Registro", p.date],
      ...(p.address ? [[p.kind === "Bonde" ? "Itinerário" : "Endereço", p.address]] : []),
      row(p.kind === "Bonde" ? "Traçado" : "Posição", "Inferido"),
      ["Fonte", `${p.source ? p.source + ". " : ""}Projeto Pauliceia 2.0 (CC BY-SA 4.0)`]]);
  }
  const noHeight = p.height === undefined; // ruas, rios e zonas
  showCard(p.name || (p.floors ? "Casario" : "Prédio sem nome"), [
    row(noHeight ? "Traçado" : "Contorno", p.footprint_seal),
    ...(noHeight ? [] : [row(`Altura: ${Math.round(p.height)} m`, p.height_seal)]),
    ...(p.note ? [["Nota", p.note]] : []),
    ...(hit.layer.id === "buildings" ? [["Construção", String(p.start ?? "data desconhecida")]] : []),
    ["Fonte", p.source],
  ]);
});
map.on("mouseenter", CLICKABLE, () => (map.getCanvas().style.cursor = "pointer"));
map.on("mouseleave", CLICKABLE, () => (map.getCanvas().style.cursor = ""));

// instalável e com abertura offline (sw.js)
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
