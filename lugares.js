// Camada de dados de 1930: lugares com foto, endereços e linhas de bonde do Pauliceia.
const COMMONS = "https://commons.wikimedia.org/wiki/File:";
export const KINDS = { Banco: "#215a9c", Farmácia: "#2e6b34", Livraria: "#7b2a8c", Cinema: "#a12a3a", Jornal: "#444",
  "Imprensa negra": "#000", "Hotel ou pensão": "#8a4b1f", Associação: "#0f6e70", Circo: "#c0631a", Loja: "#7c6100",
  "Endereço público": "#55606a" };

export async function createPlaces(map, openCard) {
  const [places, points] = await Promise.all(
    ["data/lugares-1930.json?v=1", "data/pauliceia-1930.geojson?v=1"].map(async (url) => (await fetch(url)).json()));

  map.addSource("pauliceia-1930", { type: "geojson", data: points,
    attribution: "Endereços e bondes: Projeto Pauliceia 2.0 (CC BY-SA 4.0)" });
  map.addLayer({ id: "bondes", type: "line", source: "pauliceia-1930", filter: ["==", ["get", "kind"], "Bonde"],
    paint: { "line-color": "#b3261e", "line-width": 2.5, "line-opacity": 0.75, "line-dasharray": [2, 1] } }, "cidade3d");
  map.addLayer({ id: "enderecos", type: "circle", source: "pauliceia-1930", filter: ["!=", ["get", "kind"], "Bonde"],
    paint: { "circle-radius": 6, "circle-color": ["match", ["get", "kind"], ...Object.entries(KINDS).flat(), "#555"],
      "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });

  const open = (place) => {
    map.easeTo({ center: place.at, zoom: Math.max(map.getZoom(), 17) });
    openCard(place, COMMONS + place.file);
  };
  const markers = [];
  const list = document.getElementById("places");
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
    list.append(item);
  }

  let on = false;
  const layers = () => {
    const show = on && document.getElementById("toggle-data").checked;
    for (const id of ["bondes", "enderecos"]) map.setLayoutProperty(id, "visibility", show ? "visible" : "none");
  };
  document.getElementById("toggle-data").addEventListener("change", layers);
  return {
    setVisible(value) {
      on = value;
      for (const marker of markers) on ? marker.addTo(map) : marker.remove();
      layers();
    },
  };
}
