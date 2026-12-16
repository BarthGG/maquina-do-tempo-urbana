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
  zoom: 16, pitch: 60, bearing: -20, maxPitch: 85, attributionControl: false,
  fadeDuration: 0, // senão cada quadro dos bondes reacende o fade dos nomes e o mapa redesenha sem parar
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

// sem placa de vídeo (ou com ela falhando) o navegador derruba o desenho: dizer isso, em vez de tela vazia
let lostGraphics = false;
map.on("webglcontextlost", () => { lostGraphics = true; $("no-graphics").hidden = false; });
map.on("webglcontextrestored", () => { $("no-graphics").hidden = !layers1930; });

// cidade3d.js?v=N: mesma versão do import em caminhar.js
// 1930 tem módulos próprios (three.js, fotos, endereços): só baixam quando a era é aberta
let layers1930;
function load1930() {
  return (layers1930 ??= (async () => {
    const [{ createCity, prepare1930 }, { createPlaces }, sara, areas, streets, rails, garden, places1930] = await Promise.all([
      import("./cidade3d.js?v=38"), import("./lugares.js?v=12"),
      ...["data/sara-1930.geojson?v=7", "data/areas-1930.geojson?v=8", "data/pauliceia-ruas-1930.geojson?v=2",
        "data/trilhos-1930.geojson?v=2", "data/parque-1930.json?v=5",
        "data/lugares-1930.json?v=12"].map((url) => fetch(url).then((r) => r.json())),
    ]);
    const prepared = prepare1930(sara, data, areas);
    map.getSource("sara-blocks").setData(prepared.collection);
    addGround(areas); // antes da cidade, para ficar por baixo dela
    const started = performance.now();
    const city = createCity(map, prepared, { streets, rails, garden,
      eyes: places1930.filter((p) => p.view).map((p) => p.view.eye) });
    console.info(`cidade 1930: ${city.triangles} triângulos em ${Math.round(performance.now() - started)} ms`);
    const places = await createPlaces(map, openPlace);
    let on = false, street;
    // 3D: cidade, calçamento e parques. 2D: só o mapa da época, que é o documento.
    const apply = () => {
      city.setVisible(on && !flat);
      for (const id of GROUND_1930) map.setLayoutProperty(id, "visibility", on && !flat ? "visible" : "none");
    };
    return {
      setVisible(value) {
        on = value;
        places.setVisible(value);
        apply();
        // as fontes de 1930 reabrem o crédito; no celular ele volta para trás do "i"
        if (value && matchMedia("(max-width:700px)").matches)
          map.once("idle", () => document.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));
      },
      apply,
      view: (id, eye) => city.setView(id, eye),
      async walk() { // a cena da rua só é montada na primeira vez
        const module = await import("./caminhar.js?v=45");
        street ??= module.createWalk(city.context, await module.loadKit()); // o kit entra antes: a colisão é montada junto com a cena
        console.info(`modo caminhar: ${street.triangles} triângulos`);
        places.setVisible(false);
        module.startWalk(city, street, () => places.setVisible(on));
      },
      quiet(value) { places.setVisible(on && !value); }, // sem pontos nem nomes sobre a cena
    };
  })().catch((error) => {
    if (lostGraphics) $("no-graphics").hidden = false;
    else {
      layers1930 = undefined; // permite tentar de novo
      $("summary").textContent = "Não foi possível carregar os volumes de 1930. Verifique a internet e toque em 1930 de novo.";
    }
    throw error;
  }));
}

// chão de 1930: paralelepípedo onde o SARA mostra rua (as quadras cobrem o resto), parques e a Praça da Sé
const GROUND_1930 = ["calcamento", "parques", "vias-calcada", "vias-leito", "trilho-e", "trilho-d"];
function cobbles(joint, stones) {
  const canvas = Object.assign(document.createElement("canvas"), { width: 64, height: 64 }), g = canvas.getContext("2d");
  g.fillStyle = joint;
  g.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8)
    for (let x = (y / 8) % 2 ? -4 : 0; x < 64; x += 8) {
      g.fillStyle = stones[(x * 7 + y * 3) % 5 ? 0 : 1];
      g.fillRect(x + 1, y + 1, 6, 6);
    }
  return g.getImageData(0, 0, 64, 64);
}
function addGround(areas) {
  map.addImage("pedra", cobbles("#9d9584", ["#b4ac99", "#ada491"]), { pixelRatio: 4 });
  // o mesmo retângulo que tools/vectorize_sara.py transformou em quadras
  const [w, s, e, n] = [-46.6390, -23.5515, -46.6300, -23.5425];
  map.addSource("calcamento", { type: "geojson",
    data: { type: "Feature", geometry: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } } });
  map.addSource("areas-1930", { type: "geojson", data: areas });
  map.addLayer({ id: "calcamento", type: "fill", source: "calcamento", paint: { "fill-pattern": "pedra" } });
  map.addLayer({ id: "parques", type: "fill", source: "areas-1930", filter: ["in", ["get", "kind"], ["literal", ["parque", "praca"]]],
    paint: { "fill-color": ["match", ["get", "kind"], "parque", "#93a468", "#cfc4ad"] } });
  // leito escuro (paralelepípedo) e calçada clara ao longo dos eixos do Pauliceia: é o que faz a rua aparecer
  map.addSource("vias-1930", { type: "geojson", data: "data/pauliceia-ruas-1930.geojson?v=2" });
  // largura em metros: 71750 = metros por pixel no zoom 0 nesta latitude
  const meters = (m) => ["interpolate", ["exponential", 2], ["zoom"], 14, (m * 2 ** 14) / 71750, 20, (m * 2 ** 20) / 71750];
  for (const [id, color, width] of [["vias-calcada", "#aca28e", 13], ["vias-leito", "#5f574d", 8.5]])
    map.addLayer({ id, type: "line", source: "vias-1930",
      layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": color, "line-width": meters(width) } });
  map.addImage("paralelepipedo", cobbles("#4c453d", ["#6d6459", "#635b50"]), { pixelRatio: 4 });
  map.setPaintProperty("vias-leito", "line-pattern", "paralelepipedo");
  // dois trilhos por linha, a 1,4 m um do outro
  map.addSource("trilhos-1930", { type: "geojson", data: "data/trilhos-1930.geojson?v=2" });
  for (const [id, side] of [["trilho-e", -0.7], ["trilho-d", 0.7]])
    map.addLayer({ id, type: "line", source: "trilhos-1930", minzoom: 15.5,
      paint: { "line-color": "#d5d0c6", "line-width": meters(0.22), "line-offset": meters(side) } });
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
  // 1930 tem a cidade desenhada: céu azul com névoa no horizonte
  map.setSky(year === 1930 ? { "sky-color": "#7fa9d4", "horizon-color": "#d9ccb0", "fog-color": "#d9ccb0", "sky-horizon-blend": 0.9, "horizon-fog-blend": 0.9, "fog-ground-blend": 0.5 }
    : { "sky-color": era.sky, "horizon-color": era.ground, "sky-horizon-blend": 0.6 });
  // o chão fora da área mapeada, visto de viés, não pode parecer céu
  map.setPaintProperty("ground", "background-color", year === 1930 ? "#d9ccb0" : "#f4ecdc");
  map.getContainer().style.background = year === 1930 ? "#d9ccb0" : ""; // o vão entre o horizonte e o fim dos ladrilhos
  if (era.sara) mapImage("sara", "sara-1930.jpg");
  if (year === 1862) mapImage("plan1868", "planta-1868.jpg");
  for (const [id, on] of [["sara", era.sara], ["plan1868", year === 1862]])
    if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  map.setLayoutProperty("sara-blocks", "visibility", era.sara ? "visible" : "none");
  for (const id of ["colegio", "igrejas"]) map.setLayoutProperty(id, "visibility", year === 1862 ? "visible" : "none");
  map.setLayoutProperty("ruas", "visibility", "none"); // em 1930 as ruas são o calçamento; no 2D, o próprio SARA
  $("extra-1930").hidden = year !== 1930;
  if (year === 1930) load1930().then((l) => l.setVisible(currentYear === 1930));
  else layers1930?.then((l) => l.setVisible(false));
  data.features.forEach((f) => (f.properties.visible = visible(f.properties, year)));
  map.getSource("elements").setData(data);
  map.setLayoutProperty("buildings", "visibility", year === 1930 ? "none" : "visible"); // 1930 é desenhado por cidade3d.js
  map.setPaintProperty("buildings", "fill-extrusion-opacity", 0.94);
  stopLooking();
  compare(false);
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
         "Fachadas, cores, telhados, sacadas, toldos, chaminés e árvores são desenhados no padrão da época: não copiam os reais. Cada lote tem de 2 a 6 andares, sorteados; a divisão dos lotes também.",
         "As quadras juntam vários lotes e as ruas aparecem um pouco mais largas que as reais, para continuarem legíveis.",
         "Os trilhos seguem as rotas de bonde de 1914 do Pauliceia, encaixadas no eixo das ruas; na Líbero Badaró, vêm da foto de Gaensly (c. 1920). Bondes, carros e pessoas são ilustração: quantidade, lugar e forma não vêm de registro.",
         "No modo caminhar e na vista de cima, o céu, a hora do sol (3 de maio, 14h30), as sombras, o relevo das fachadas, os letreiros, as vitrines, as manchas e poças do chão, a poeira no ar, os pombos, as andorinhas, o vento, o bonde, os automóveis, as carroças com cavalo e o sino ao longe, o interior e os passageiros dos bondes, o movimento de pessoas e bondes e os sons são ilustração (Típico). Alinhamento das fotos: em Anhangabaú, Palacetes, Sampaio Moreira e Líbero Badaró a câmera foi calculada a partir de prédios conhecidos; no Theatro o encaixe é só aproximado, e na Rua 15 usa apenas o ponto de fuga da rua. Em algumas dessas vistas, casas genéricas que tapariam a foto ficam escondidas só enquanto se olha por ela (no mapa continuam). Fora do enquadramento da foto a tela fica escura, como moldura. A planta, a altura e as cúpulas dos Palacetes vêm dessas fotos, assim como o plantio do Anhangabaú (espécies e formas são ilustração). A foto do Martinelli é posterior a 1930, com a torre bem mais alta, por isso não é sobreposta. O Largo de São Bento, a fachada da Sé de 1915 e a multidão de 1932 não dão para sobrepor.",
         "O terreno é plano no modelo: o Viaducto do Chá e as ladeiras não aparecem em altura.",
         "Os nomes das ruas foram transcritos do mapa e do Pauliceia, com alguns acentos repostos.",
         "Nos marcos que ainda existem, o contorno é o de hoje. Os Palacetes Prates, os parques e a Praça da Sé foram traçados sobre o mapa. Cúpulas, torres e guindastes são interpretação.",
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
  // celular em 1930: a ficha abre recolhida (título e botão); sobra mais mapa na tela
  $("panel").classList.toggle("compact", narrow && year === 1930);
  $("panel-more").textContent = "Mais";
  const padding = narrow
    ? { top: $("panel").offsetHeight + 8, bottom: 90, left: 0, right: 0 }
    : { top: 0, bottom: 90, left: 340, right: 0 };
  // 1862: mesmo ângulo da foto, do pátio olhando para o Colégio
  if (year === 1862) map.easeTo({ center: [-46.63282, -23.54809], zoom: narrow ? 17.9 : 18.5, ...camera(72, 67), padding });
  else if (year === 1930) map.easeTo({ padding, center: [-46.6352, -23.5467], zoom: narrow ? 16.9 : 17.5, ...view1930() });
  else if (ancient) map.easeTo({ padding, center: [-46.6345, -23.5468], zoom: narrow ? 14.6 : 15.2, ...camera(50, -20) });
  else map.easeTo({ padding, ...(map.getZoom() > 17.5 && { zoom: 16, ...camera(60, -20) }) });
}

$("panel-more").addEventListener("click", () => {
  const compact = $("panel").classList.toggle("compact");
  $("panel-more").textContent = compact ? "Mais" : "Menos";
});

// 2D: vista de cima, norte para cima, sem girar nem inclinar
let flat = false;
// vista de 1930: inclinada o bastante para o céu aparecer (no celular a ficha ainda cobre o alto)
const view1930 = () => camera(77, -38);
const camera = (pitch, bearing) => (flat ? { pitch: 0, bearing: 0 } : { pitch, bearing });
$("view").addEventListener("click", () => {
  flat = !flat;
  for (const h of [map.dragRotate, map.touchPitch]) h[flat ? "disable" : "enable"]();
  for (const h of [map.touchZoomRotate, map.keyboard]) h[flat ? "disableRotation" : "enableRotation"]();
  map.setVerticalFieldOfView(flat ? 1 : 36.87); // ângulo mínimo: paredes somem, fica planta
  map.easeTo(currentYear === 1862 ? camera(72, 67) : currentYear === 1930 ? view1930() : camera(60, -20));
  $("view").querySelector("b").textContent = flat ? "3D" : "2D";
  $("view").setAttribute("aria-label", `Ver mapa em ${flat ? "3D" : "2D"}`);
  stopLooking();
  if (currentYear === 1930) layers1930?.then((l) => l.apply());
});

// cortina: um segundo mapa, só com o que existe hoje, por cima do de 1930 e cortado na posição do controle
let today;
function sync() {
  if (!today || $("today").hidden) return;
  today.setVerticalFieldOfView(map.getVerticalFieldOfView());
  today.jumpTo({ center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch(), padding: map.getPadding() });
}
function cut() {
  const v = +$("curtain").value;
  const x = `calc(${v}% + ${(0.5 - v / 100) * 44}px)`; // o centro do botão de 44px, não a borda do controle
  $("today").style.clipPath = `inset(0 0 0 ${x})`;
  $("curtain-line").style.left = x;
}
function compare(on) {
  $("today").hidden = $("curtain-ui").hidden = !on;
  $("compare").textContent = on ? "Fechar comparação" : "Comparar com hoje";
  $("compare").setAttribute("aria-pressed", String(on));
  if (!on) return;
  today ??= new maplibregl.Map({
    container: "today", interactive: false, attributionControl: false, maxPitch: 85,
    style: {
      version: 8,
      sources: { osm: map.getStyle().sources.osm, elements: { type: "geojson", data } },
      layers: [
        { id: "ground", type: "background", paint: { "background-color": "#f4ecdc" } },
        { id: "osm", type: "raster", source: "osm", paint: { "raster-saturation": -0.5, "raster-opacity": 0.75 } },
        { id: "buildings", type: "fill-extrusion", source: "elements", paint: {
          "fill-extrusion-height": ["get", "height"], "fill-extrusion-color": map.getPaintProperty("buildings", "fill-extrusion-color"),
          "fill-extrusion-opacity": 0.94 } },
      ],
    },
  });
  today.resize();
  sync();
  cut();
}
map.on("move", sync);
$("compare").addEventListener("click", () => compare($("today").hidden));
$("curtain").addEventListener("input", cut);

// "ver deste ponto": câmera no ângulo aproximado do fotógrafo; a ficha encolhe para a foto
let beforeLook; // para voltar aonde a pessoa estava
function look(view, id) {
  if (flat) $("view").click();
  compare(false);
  beforeLook = { center: map.getCenter(), zoom: map.getZoom(), padding: map.getPadding() };
  document.body.classList.add("looking");
  layers1930?.then((l) => { l.quiet(true); l.view(id, view.eye); });
  const padding = { top: 0, bottom: 0, left: 0, right: 0 };
  const { eye, altitude, bearing, pitch, photo } = view;
  const { clientWidth: width, clientHeight: height } = map.getContainer();
  if (photo) {
    // foto alinhada: o ângulo de visão e o lugar da imagem saem do foco e do ponto principal da foto
    const [focal, cx, cy, w, h] = photo;
    // a foto inteira no meio da tela; o ponto principal (centro da perspectiva) vai para o lugar dele dentro dela
    const scale = Math.min(width / w, height / h);
    const [dx, dy] = [2 * (cx - w / 2) * scale, 2 * (cy - h / 2) * scale];
    Object.assign(padding, { left: Math.max(0, dx), right: Math.max(0, -dx), top: Math.max(0, dy), bottom: Math.max(0, -dy) });
    map.setVerticalFieldOfView((2 * Math.atan(height / 2 / (scale * focal)) * 180) / Math.PI);
    const frame = { width: `${w * scale}px`, height: `${h * scale}px`,
      left: `${(width - w * scale) / 2}px`, top: `${(height - h * scale) / 2}px` };
    Object.assign($("ghost").style, frame);
    Object.assign($("matte").style, frame); // moldura escura fora do enquadramento da foto
    $("matte").hidden = false;
  } else map.setVerticalFieldOfView(55); // sem alinhamento: campo mais aberto, para não espremer entre paredes
  // sem o campo "elevation" do resultado: com ele o MapLibre 5.6 quebra a matriz e o mapa para de se mover
  const { center, zoom } = map.calculateCameraOptionsFromCameraLngLatAltRotation(eye, altitude, bearing, pitch);
  map.easeTo({ center, zoom, bearing, pitch, padding });
}
$("walk-start").addEventListener("click", async () => {
  closeCard();
  compare(false);
  if (flat) $("view").click();
  const button = $("walk-start");
  button.disabled = true;
  button.textContent = "Montando a rua…";
  try { await (await load1930()).walk(); }
  finally {
    button.disabled = false;
    button.textContent = "Caminhar na Rua 15";
  }
});
function stopLooking() {
  if (!document.body.classList.contains("looking")) return;
  document.body.classList.remove("looking");
  fold(false);
  $("ghost").hidden = $("matte").hidden = true;
  layers1930?.then((l) => l.view(null));
  map.setVerticalFieldOfView(flat ? 1 : 36.87);
  layers1930?.then((l) => l.quiet(false));
  map.easeTo({ ...beforeLook, ...view1930() });
}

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
  setYear(1930); // a era mais completa
  // no celular o crédito começa recolhido atrás do "i", para não cobrir o mapa
  if (matchMedia("(max-width:700px)").matches)
    map.once("idle", () => document.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));
  let soon;
  document.querySelectorAll("#timeline button[data-year]").forEach((b) =>
    b.addEventListener("click", () => {
      clearTimeout(soon);
      $("soon").hidden = b.getAttribute("aria-disabled") !== "true";
      if ($("soon").hidden) return setYear(+b.dataset.year);
      soon = setTimeout(() => ($("soon").hidden = true), 3000);
    }));
});

function fold(open) {
  $("card").classList.toggle("open", open);
  $("card-fold").setAttribute("aria-expanded", open);
  $("card-fold").textContent = open ? "Esconder a foto" : "Mostrar a foto";
}
$("card-fold").addEventListener("click", () => fold(!$("card").classList.contains("open")));
function closeCard() { $("card").hidden = true; stopLooking(); }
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
  const button = Object.assign(document.createElement("button"), { type: "button", className: "action", textContent: "Ver deste ponto" });
  // a foto transparente sobre a cena, para conferir o que bate e o que não bate
  const fade = Object.assign(document.createElement("label"), { className: "slider fade" });
  const range = Object.assign(document.createElement("input"), { type: "range", min: 0, max: 100, value: 0 });
  range.addEventListener("input", () => ($("ghost").style.opacity = range.value / 100));
  fade.append("Foto por cima", range);
  button.addEventListener("click", () => {
    const looking = !document.body.classList.contains("looking");
    looking ? look(place.view, place.id) : stopLooking();
    button.textContent = looking ? "Voltar ao mapa" : "Ver deste ponto";
    if (looking && place.view.photo) Object.assign($("ghost"), { src: image.src, hidden: false }).style.opacity = range.value / 100;
  });
  stopLooking();
  showCard(place.name, [...(place.view ? [["Ângulo aproximado", [button, " ", badge("Inferido"), ...(place.view.photo ? [fade] : [])]]] : []),
    ["O que se vê", place.text], ...(place.more ? [["Para saber mais", link(...place.more)]] : [])], [image, caption]);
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
  showCard(p.name || (p.source?.startsWith("Mapa SARA") ? "Casario" : "Prédio sem nome"), [
    row(noHeight ? "Traçado" : "Contorno", p.footprint_seal),
    ...(noHeight ? [] : [row(p.heights ? "Altura" : `Altura: ${Math.round(p.height)} m`, p.height_seal)]),
    ...(p.heights ? [["Andares", p.heights]] : []),
    ...(p.note ? [["Nota", p.note]] : []),
    ...(hit.layer.id === "buildings" ? [["Construção", String(p.start ?? "data desconhecida")]] : []),
    ["Fonte", p.source],
  ]);
});
map.on("mouseenter", CLICKABLE, () => (map.getCanvas().style.cursor = "pointer"));
map.on("mouseleave", CLICKABLE, () => (map.getCanvas().style.cursor = ""));

// instalável e com abertura offline (sw.js)
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
