// Camada de dados de 1930: lugares com foto, endereços, linhas de bonde, legenda e nomes.
const COMMONS = "https://commons.wikimedia.org/wiki/File:";
export const KINDS = { Banco: "#215a9c", Farmácia: "#2e8b57", Livraria: "#7b2a8c", Cinema: "#c2303f", Jornal: "#333333",
  "Imprensa negra": "#e0a800", "Hotel ou pensão": "#8a4b1f", Associação: "#0f8a8c", Circo: "#e8701a", Loja: "#d0489a",
  "Endereço público": "#6b7785" };
const TRAM = "#b3261e";

// nomes como no mapa de 1930; o dado do Pauliceia vem sem acentos em parte deles
const SPELLING = {
  "Rua Libero Badaro": "Rua Libero Badaró", "Avenida Sao Joao": "Avenida São João", "Rua de Sao Bento": "Rua de São Bento",
  "Largo de Sao Bento": "Largo de São Bento", "Largo de Sao Francisco": "Largo de São Francisco",
  "Rua de Sao Francisco": "Rua de São Francisco", "Viaduto do Cha": "Viaducto do Chá", "Rua Jose Bonifacio": "Rua José Bonifacio",
  "Avenida Anhangabahu": "Avenida Anhangabahú", "Rua Anhangabahu": "Rua Anhangabahú", "Praça Joao Pessoa": "Praça João Pessoa",
  "Rua Wenceslau Braz": "Rua Wenceslao Braz", "Rua Senador Feijo": "Rua Senador Feijó", "Largo da Memoria": "Largo da Memória",
  "Largo da Misericordia": "Largo da Misericórdia", "Ladeira da Constituicao": "Ladeira da Constituição",
};
const LANDMARK_NAMES = [
  ["Edifício Martinelli", -46.63523, -23.54547], ["Theatro Municipal", -46.63871, -23.54535],
  ["Cathedral da Sé (em obras)", -46.63436, -23.55123], ["Palacetes Prates", -46.63665, -23.54665],
  ["Sampaio Moreira", -46.63617, -23.54673], ["Mosteiro de São Bento", -46.63384, -23.54374],
  ["Palacio do Governo", -46.63285, -23.54795], ["Parque do Anhangabahú", -46.63745, -23.54765],
  ["Praça da Sé", -46.63425, -23.54995],
];

// nomes viram imagens desenhadas aqui: o mapa não precisa baixar fontes e funciona sem internet
function chip(map, id, text, strong) {
  if (map.hasImage(id)) return;
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d");
  const font = `${strong ? "600 " : "italic "}${strong ? 26 : 22}px Georgia, serif`;
  g.font = font;
  canvas.width = Math.ceil(g.measureText(text).width) + 20;
  canvas.height = strong ? 40 : 34;
  g.font = font;
  g.fillStyle = strong ? "rgba(36,29,21,.88)" : "rgba(255,250,240,.9)";
  g.beginPath();
  g.roundRect(0, 0, canvas.width, canvas.height, 8);
  g.fill();
  g.fillStyle = strong ? "#fffaf0" : "#3a2f20";
  g.textBaseline = "middle";
  g.fillText(text, 10, canvas.height / 2 + 1);
  map.addImage(id, g.getImageData(0, 0, canvas.width, canvas.height), { pixelRatio: 2 });
}

// um nome por rua, no meio do trecho mais comprido
function streetPoints(streets) {
  const best = new Map();
  for (const f of streets.features) {
    const name = f.properties.name;
    if (!name || name === "Rua sem nome no dado") continue;
    const lines = f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const line of lines)
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1], line[i]];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (length > (best.get(name)?.length ?? 0)) best.set(name, { length, at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] });
      }
  }
  return [...best].map(([name, v]) => [SPELLING[name] ?? name, ...v.at]);
}

export async function createPlaces(map, openCard) {
  const [places, points, streets] = await Promise.all(
    ["data/lugares-1930.json?v=3", "data/pauliceia-1930.geojson?v=1", "data/pauliceia-ruas-1930.geojson?v=2"]
      .map(async (url) => (await fetch(url)).json()));

  map.addSource("pauliceia-1930", { type: "geojson", data: points,
    attribution: "Endereços, bondes e nomes de ruas: Projeto Pauliceia 2.0 (CC BY-SA 4.0)" });
  map.addLayer({ id: "bondes", type: "line", source: "pauliceia-1930", filter: ["==", ["get", "kind"], "Bonde"],
    paint: { "line-color": TRAM, "line-width": 2.5, "line-opacity": 0.8, "line-dasharray": [2, 1] } }, "cidade3d");
  map.addLayer({ id: "enderecos", type: "circle", source: "pauliceia-1930",
    paint: { "circle-radius": 6, "circle-color": ["match", ["get", "kind"], ...Object.entries(KINDS).flat(), "#555"],
      "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });

  for (const [id, list, strong, minzoom] of [["nomes-ruas", streetPoints(streets), false, 16.4], ["nomes-marcos", LANDMARK_NAMES, true, 14.5]]) {
    map.addSource(id, { type: "geojson", data: { type: "FeatureCollection", features: list.map(([name, lon, lat], i) => {
      chip(map, `${id}-${i}`, name, strong);
      return { type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties: { icon: `${id}-${i}` } };
    }) } });
    map.addLayer({ id, type: "symbol", source: id, minzoom,
      layout: { "icon-image": ["get", "icon"], "icon-padding": 4, ...(strong && { "icon-anchor": "bottom", "icon-offset": [0, -16] }) } });
  }

  const open = (place) => {
    map.easeTo({ center: place.at, zoom: Math.max(map.getZoom(), 17) });
    openCard(place, COMMONS + place.file);
  };
  const markers = [];
  const gallery = document.getElementById("places");
  for (const place of places) {
    const src = `img/1930/${place.id}.jpg`;
    const pin = Object.assign(document.createElement("button"), { type: "button", className: "pin" });
    pin.setAttribute("aria-label", `Foto: ${place.name}`);
    pin.innerHTML = `<img src="${src}" alt="" loading="lazy">`;
    pin.addEventListener("click", (e) => { e.stopPropagation(); open(place); });
    markers.push(new maplibregl.Marker({ element: pin, anchor: "bottom" }).setLngLat(place.at));

    const item = Object.assign(document.createElement("button"), { type: "button" });
    item.innerHTML = `<img src="${src}" alt="" loading="lazy"><span>${place.name}</span>`;
    item.addEventListener("click", () => open(place));
    gallery.append(item);
  }

  // legenda: cada cor com o nome e quantos registros; desmarcar esconde
  const legend = document.getElementById("data-legend");
  const counts = {};
  for (const f of points.features) counts[f.properties.kind] = (counts[f.properties.kind] ?? 0) + 1;
  for (const [kind, color] of [["Bonde", TRAM], ...Object.entries(KINDS)]) {
    if (!counts[kind]) continue;
    const label = document.createElement("label");
    label.className = "check";
    label.innerHTML = `<input type="checkbox" checked value="${kind}">
      <i class="${kind === "Bonde" ? "swatch line" : "swatch"}" style="--c:${color}"></i>${kind === "Bonde" ? "Linhas de bonde" : kind} (${counts[kind]})`;
    legend.append(label);
  }

  let on = false;
  const layers = () => {
    const kinds = [...legend.querySelectorAll("input:checked")].map((i) => i.value);
    map.setFilter("enderecos", ["all", ["!=", ["get", "kind"], "Bonde"], ["in", ["get", "kind"], ["literal", kinds]]]);
    map.setLayoutProperty("enderecos", "visibility", on ? "visible" : "none");
    map.setLayoutProperty("bondes", "visibility", on && kinds.includes("Bonde") ? "visible" : "none");
    for (const id of ["nomes-ruas", "nomes-marcos"]) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  };
  legend.addEventListener("change", layers);
  layers();
  return {
    setVisible(value) {
      on = value;
      for (const marker of markers) on ? marker.addTo(map) : marker.remove();
      layers();
    },
  };
}
