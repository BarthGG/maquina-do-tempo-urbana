// Prédios de 1930 em 3D com textura (three.js sobre o MapLibre).
// Tudo aqui é TÍPICO da época: fachadas, janelas, telhados e alturas foram desenhados, não copiados de cada prédio.
// Só o contorno vem do mapa SARA (ou do OpenStreetMap, nos prédios que ainda existem).
import * as THREE from "three";

/** Material padrão do app: PBR rugoso e não metálico (pedra, reboco, madeira, tecido). Peças brilhantes sobrescrevem. */
export const std = (options) => new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...options });

const BAY = 3.5;      // largura de um vão (uma janela), em metros
const GROUND = 4.2;   // pé-direito do térreo
const FLOOR = 3.6;    // pé-direito dos andares

// número estável a partir de um texto: a mesma cidade em toda visita
export function hash(text) {
  let h = 2166136261;
  for (const c of String(text)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
export const heightOf = (floors) => GROUND + (floors - 1) * FLOOR;
const MAX_FLOORS = 6; // lotes vão de 2 a 6 andares

// Marcos que já existiam em 1930 e ainda existem: contorno do OpenStreetMap, volume e alturas desenhados.
const LANDMARKS = [
  { osm: "osm-way-191607150", height: heightOf(12), style: "martinelli", bands: 3, extra: "martinelli", heightSeal: "Especulativo",
    note: "Inaugurado em 1929 com 12 andares, ainda em obras; chegou a 30 em 1934. Quantos tinha em 1930 não se sabe: a altura desenhada é hipótese" },
  { osm: "osm-way-329385698", height: 45.6, style: "civic", bands: 4, extra: "sampaio" },
  { osm: "osm-way-425456141", height: 33, style: "civic" },
  { osm: "osm-way-425456078", height: 16, style: "civic" },
  { osm: "osm-way-46927931", height: 21, style: "theatre", extra: "teatro" },
  { osm: "osm-way-75531452", height: 21, style: "civic" },
  { osm: "osm-way-75531453", height: 20, style: "civic" },
  { osm: "osm-way-8093737", name: "Catedral da Sé (em obras)", height: 17, style: "works", roof: null, extra: "se" },
  { osm: "osm-way-1583300166", name: "Basílica de São Bento", height: 18, style: "church", roof: "tiles", towers: 2, front: [-46.6342, -23.5441] },
  { osm: "osm-way-339950877", name: "Convento e igreja de São Francisco", height: 13, style: "church", roof: "tiles", towers: 1, front: [-46.6372, -23.5497] },
  { osm: "osm-way-425456193", height: 12, style: "church", roof: "tiles", towers: 1, front: [-46.6367, -23.5477] },
  { osm: "osm-way-205804028", height: 13, style: "church", roof: "tiles", towers: 1, front: [-46.6308, -23.5502] },
];

const inside = ([x, y], ring) => ring.reduce((hit, [ax, ay], i) => {
  const [bx, by] = ring[(i + 1) % ring.length];
  return (ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !hit : hit;
}, false);

/** Junta o casario do SARA e os marcos numa coleção só, usada para desenhar e para o toque. */
export function prepare1930(sara, elements, areas) {
  const landmarks = LANDMARKS.map((mark) => {
    const found = elements.features.find((f) => f.properties.id === mark.osm);
    if (!found) return null;
    return { type: "Feature", geometry: found.geometry, mark, properties: {
      name: mark.name ?? found.properties.name, height: mark.height, note: mark.note,
      footprint_seal: "Inferido", height_seal: mark.heightSeal ?? "Típico",
      source: "Contorno atual do OpenStreetMap (ODbL); volume, fachada e altura desenhados" } };
  }).filter(Boolean);
  for (const area of areas.features.filter((f) => f.properties.kind === "palacete")) {
    // altura da cornija e da cúpula: tools/alinhar_foto.py tira da foto do Anhangabaú
    const mark = { height: area.properties.height ?? 20, dome: area.properties.dome ?? 11.1, style: "palace" };
    landmarks.push({ type: "Feature", geometry: area.geometry, mark, properties: {
      name: area.properties.name, height: mark.height, footprint_seal: "Inferido", height_seal: "Típico",
      note: "Demolido. Volume, cúpulas e telhado desenhados a partir de fotos de época",
      source: "Contorno traçado sobre o mapa SARA 1930 (CC BY-SA 4.0)" } });
  }
  const open = [...landmarks, ...areas.features.filter((f) => f.properties.kind !== "palacete")];
  const blocks = sara.features.filter((f) => {
    const ring = f.geometry.coordinates[0].slice(1);
    const centre = [0, 1].map((k) => ring.reduce((sum, p) => sum + p[k], 0) / ring.length);
    return !open.some((o) => inside(centre, o.geometry.coordinates[0]));
  });
  for (const f of blocks) {
    const p = f.properties;
    p.height = heightOf(p.hand ? 3 : MAX_FLOORS); // altura só para o toque: o desenho varia lote a lote
    if (!p.hand) p.heights = `2 a ${MAX_FLOORS} andares, sorteados lote a lote`;
  }
  return { blocks, landmarks, areas, collection: { type: "FeatureCollection", features: [...blocks, ...landmarks] } };
}

let resolution = 1; // o modo caminhar pede texturas mais finas
export function paint(width, height, draw) {
  const canvas = Object.assign(document.createElement("canvas"), { width: width * resolution, height: height * resolution });
  const g = canvas.getContext("2d");
  g.scale(resolution, resolution);
  draw(g);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// reboco com manchas leves, para a parede não ficar chapada
export function plaster(g, w, h, color) {
  g.fillStyle = color;
  g.fillRect(0, 0, w, h);
  const big = w >= 128, area = (w * h) / 4096; // 64x64 como unidade de medida
  for (let i = 0; i < 6 * area; i++) { // manchas largas: reboco nunca é uniforme
    const n = hash(`${color}:mancha:${i}`), x = n % w, y = (n >>> 8) % h, r = (w / 5) + (n >>> 16) % (w / 3);
    const fade = g.createRadialGradient(x, y, 0, x, y, r);
    fade.addColorStop(0, i % 2 ? "rgba(70,50,28,.05)" : "rgba(255,250,235,.06)");
    fade.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = fade;
    g.fillRect(0, 0, w, h);
  }
  for (let i = 0; i < 340 * area; i++) { // grão do reboco, claro e escuro
    const n = hash(color + i);
    g.fillStyle = i % 2 ? "rgba(255,255,255,.07)" : "rgba(60,40,20,.055)";
    g.fillRect(n % w, (n >>> 8) % h, 1 + (n % 4), 1 + (n % 2));
  }
  if (!big) return;
  for (let i = 0; i < 4; i++) { // escorridos de chuva, de cima para baixo
    const n = hash(`${color}:chuva:${i}`), x = n % w, len = 24 + (n >>> 8) % 60;
    const run = g.createLinearGradient(0, 0, 0, len);
    run.addColorStop(0, "rgba(60,44,28,.07)");
    run.addColorStop(1, "rgba(60,44,28,0)");
    g.save();
    g.translate(x, (n >>> 16) % (h / 2));
    g.fillStyle = run;
    g.fillRect(0, 0, 2 + n % 3, len);
    g.restore();
  }
  if (hash(`${color}:tijolo`) % 3 === 0) { // reboco caído mostrando o tijolo
    const n = hash(`${color}:lasca`), x = 6 + n % (w - 40), y = 62 + (n >>> 8) % 40, cw = 22 + n % 14, ch = 12 + (n >>> 4) % 9;
    g.fillStyle = "rgba(40,28,18,.30)"; // sombra da borda
    g.fillRect(x - 2, y - 2, cw + 4, ch + 4);
    g.fillStyle = "#9a5a3f";
    g.fillRect(x, y, cw, ch);
    g.fillStyle = "rgba(60,35,25,.55)"; // juntas de argamassa
    for (let row = 0; row < ch; row += 5) g.fillRect(x, y + row, cw, 1);
    for (let row = 0, k = 0; row < ch; row += 5, k++) for (let col = (k % 2) * 7; col < cw; col += 14) g.fillRect(x + col, y + row, 1, 5);
  }
}

function glass(g, x, y, w, h, arched) {
  g.beginPath();
  if (arched) {
    g.moveTo(x, y + h);
    g.lineTo(x, y + w / 2);
    g.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0);
    g.lineTo(x + w, y + h);
    g.closePath();
  } else g.rect(x, y, w, h);
  const pane = g.createLinearGradient(0, y, 0, y + h);
  pane.addColorStop(0, "#6f8ea0"); // reflexo do céu no alto, interior escuro embaixo
  pane.addColorStop(0.45, "#394852");
  pane.addColorStop(1, "#1f2a31");
  g.fillStyle = pane;
  g.fill();
  const drawn = hash(`cortina:${x}:${y}:${w}`) % 3; // cortina de um lado, dos dois ou nenhuma
  g.fillStyle = "rgba(236,226,200,.55)";
  if (drawn) g.fillRect(x + 2, y + (arched ? w / 2 : 2), w * 0.22, h * 0.5);
  if (drawn === 2) g.fillRect(x + w - 2 - w * 0.22, y + (arched ? w / 2 : 2), w * 0.22, h * 0.5);
  g.fillStyle = "rgba(60,44,28,.14)"; // escorrido de sujeira abaixo do peitoril
  g.fillRect(x + 2, y + h + 3, w * 0.35, 16);
  g.fillRect(x + w * 0.62, y + h + 3, w * 0.28, 11);
  g.lineWidth = 6;
  g.strokeStyle = "#f4ecd8";
  g.stroke();
  g.fillStyle = "#f4ecd8";
  g.fillRect(x + w / 2 - 1.5, y + (arched ? 4 : 0), 3, h - 4);
  g.fillRect(x, y + h * 0.45, w, 3);
  g.fillStyle = "rgba(200,225,235,.18)";
  g.fillRect(x + 3, y + h * 0.5, w / 2 - 6, h * 0.45);
}

export const UPPER = [
  { wall: "#e6d3a8", arched: false, shutter: "#6d7f62", balcony: true },
  { wall: "#d3a25c", arched: true, shutter: null, balcony: false },
  { wall: "#cf9a85", arched: false, shutter: "#7a4b36", balcony: false },
  { wall: "#b7bd9f", arched: true, shutter: null, balcony: true },
  { wall: "#aab4b8", arched: false, shutter: null, balcony: false },
  { wall: "#ece5d6", arched: false, shutter: "#4f6272", balcony: true },
];

const upperTexture = ({ wall, arched, shutter, balcony }) => paint(128, 128, (g) => {
  plaster(g, 128, 128, wall);
  g.fillStyle = "rgba(255,250,235,.75)"; // friso entre andares
  g.fillRect(0, 120, 128, 8);
  g.fillStyle = "rgba(70,45,20,.25)";
  g.fillRect(0, 118, 128, 2);
  g.fillStyle = "rgba(255,250,235,.8)";  // verga
  g.fillRect(36, 16, 56, 8);
  if (shutter) {
    for (const x of [20, 92]) {
      g.fillStyle = shutter;
      g.fillRect(x, 30, 17, 74);
      g.fillStyle = "rgba(0,0,0,.25)";
      for (let y = 36; y < 100; y += 8) g.fillRect(x + 2, y, 13, 2);
    }
  }
  glass(g, 42, 28, 44, 78, arched);
  if (balcony) {
    g.fillStyle = "#e9dfc8";
    g.fillRect(30, 104, 68, 7);
    g.strokeStyle = "#33302b";
    g.lineWidth = 2.5;
    for (let x = 34; x <= 94; x += 7) { g.beginPath(); g.moveTo(x, 82); g.lineTo(x, 104); g.stroke(); }
    g.beginPath(); g.moveTo(32, 82); g.lineTo(96, 82); g.stroke();
  }
});

const SHOPS = [
  { wall: "#c9b896", awning: "#8c3b2e", door: "#3d2a1c" },
  { wall: "#bfae8c", awning: "#355e4a", door: "#4a3423" },
  { wall: "#d2c3a2", awning: null, door: "#2e3a40" },
];

const shopTexture = ({ wall, awning, door }) => paint(128, 160, (g) => {
  plaster(g, 128, 160, wall);
  g.fillStyle = "#8d8375"; // soco de pedra
  g.fillRect(0, 142, 128, 18);
  g.fillStyle = "#f0e6cf";
  g.fillRect(0, 0, 128, 14);
  g.fillStyle = door;
  g.fillRect(22, 36, 84, 112);
  g.fillStyle = "#28363d";
  g.fillRect(30, 46, 68, 68);
  g.fillStyle = "#f4ecd8";
  g.fillRect(62, 46, 4, 100);
  g.fillRect(30, 76, 68, 3);
  if (awning) {
    g.fillStyle = awning;
    g.beginPath(); g.moveTo(16, 30); g.lineTo(112, 30); g.lineTo(124, 54); g.lineTo(4, 54); g.closePath(); g.fill();
    g.fillStyle = "rgba(255,255,255,.3)";
    for (let x = 14; x < 114; x += 20) g.fillRect(x, 30, 8, 24);
  } else {
    g.fillStyle = "#3a352c"; // letreiro sem texto: não sabemos o que havia escrito
    g.fillRect(24, 20, 80, 13);
  }
});

const STONE = paint(128, 128, (g) => {
  plaster(g, 128, 128, "#bdb3a0");
  g.strokeStyle = "rgba(60,50,35,.35)";
  g.lineWidth = 2;
  for (let y = 0; y <= 128; y += 22) {
    g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke();
    for (let x = (y / 22) % 2 ? 20 : 0; x <= 128; x += 40) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 22); g.stroke(); }
  }
});

const stoneWindow = (wall, arched) => paint(128, 128, (g) => {
  plaster(g, 128, 128, wall);
  g.fillStyle = "rgba(255,250,235,.55)";
  g.fillRect(0, 0, 14, 128);   // pilastra
  g.fillRect(0, 116, 128, 12); // friso
  g.fillStyle = "rgba(70,45,20,.22)";
  g.fillRect(14, 0, 3, 116);
  glass(g, 44, 22, 48, 86, arched);
});

const PLAIN = paint(64, 64, (g) => plaster(g, 64, 64, "#e4d8bd"));
const CORNICE = paint(64, 32, (g) => {
  plaster(g, 64, 32, "#efe5cd");
  g.fillStyle = "rgba(90,70,40,.35)";
  g.fillRect(0, 9, 64, 3);
  for (let x = 0; x < 64; x += 8) g.fillRect(x, 14, 4, 7);
});

const tiles = (base) => paint(128, 128, (g) => {
  plaster(g, 128, 128, base);
  for (let i = 0; i < 26; i++) { // telhas trocadas e manchas de limo: nenhum telhado é de uma cor só
    const n = hash(`${base}:${i}`);
    g.fillStyle = ["rgba(40,25,10,.2)", "rgba(255,225,190,.18)", "rgba(70,80,45,.18)"][n % 3];
    g.fillRect(n % 116, (n >>> 8) % 116, 8 + ((n >>> 16) % 22), 6 + ((n >>> 24) % 14));
  }
  for (let y = 0; y < 128; y += 16) {
    g.fillStyle = "rgba(60,20,10,.28)";
    g.fillRect(0, y, 128, 3);
    for (let x = (y / 16) % 2 ? 6 : 0; x < 128; x += 12) g.fillRect(x, y, 2, 16);
  }
});

// miolo das quadras visto de cima: telhados de lotes diferentes, cada um com sua cumeeira
const rooftops = (variant) => paint(512, 512, (g) => {
  const colors = ["#a9603f", "#b5714c", "#96503a", "#c08a62", "#8f8a80", "#b9ad97", "#7d5a48"];
  for (let y = 0, row = 0; y < 512; row++) {
    const h = row === 7 || y > 420 ? 512 - y : 56 + (hash(`r${variant}:${row}`) % 40);
    for (let x = 0, col = 0; x < 512; col++) {
      let w = 48 + (hash(`c${variant}:${row}:${col}`) % 80);
      if (512 - x - w < 48) w = 512 - x;
      const n = hash(`t${variant}:${row}:${col}`);
      g.fillStyle = colors[n % colors.length];
      g.fillRect(x, y, w, h);
      g.fillStyle = "rgba(40,15,5,.22)"; // água do telhado na sombra
      if (n & 8) g.fillRect(x, y + h / 2, w, h / 2); else g.fillRect(x + w / 2, y, w / 2, h);
      g.fillStyle = "rgba(255,235,205,.55)";
      if (n & 8) g.fillRect(x, y + h / 2 - 1, w, 2); else g.fillRect(x + w / 2 - 1, y, 2, h);
      g.strokeStyle = "rgba(55,30,20,.6)"; // divisa escura: clara, parecia calçamento
      g.lineWidth = 2;
      g.strokeRect(x, y, w, h);
      if (n % 3 === 0) { g.fillStyle = "#5d4636"; g.fillRect(x + 8, y + 8, 8, 10); } // chaminé ou claraboia
      x += w;
    }
    y += h;
  }
});
const ROOFTOPS = [0, 1, 2].map(rooftops);

// fachada ornamentada (Theatro, Palacetes): janela em arco com frontão, colunas e balaustrada. Ilustração.
const ornate = (wall) => paint(128, 128, (g) => {
  plaster(g, 128, 128, wall);
  const light = "#f3e9cf", shade = "rgba(70,45,20,.35)";
  for (const x of [4, 108]) { // colunas com capitel e base
    g.fillStyle = light; g.fillRect(x, 14, 16, 102);
    g.fillRect(x - 3, 10, 22, 8); g.fillRect(x - 3, 110, 22, 8);
    g.fillStyle = shade; for (const dx of [4, 9]) g.fillRect(x + dx, 20, 2, 88);
  }
  g.fillStyle = light; g.fillRect(0, 0, 128, 8); g.fillRect(0, 120, 128, 8); // entablamento
  g.fillStyle = shade; for (let x = 0; x < 128; x += 8) g.fillRect(x, 8, 4, 4); // dentículos
  g.fillStyle = light;
  g.beginPath(); g.moveTo(30, 30); g.lineTo(64, 13); g.lineTo(98, 30); g.closePath(); g.fill(); // frontão
  glass(g, 42, 34, 44, 66, true);
  g.fillStyle = light; g.fillRect(30, 96, 68, 5); g.fillRect(30, 112, 68, 5); // balaustrada da janela
  for (let x = 34; x < 96; x += 9) g.fillRect(x, 101, 5, 11);
});
const BALUSTRADE = paint(64, 64, (g) => {
  g.fillStyle = "#efe5cd";
  g.fillRect(0, 0, 64, 12); g.fillRect(0, 52, 64, 12);
  for (let x = 4; x < 64; x += 16) { g.fillRect(x, 12, 8, 40); g.fillRect(x - 2, 24, 12, 18); }
});

export function materials(scale = 1) {
  resolution = scale;
  const lambert = (map) => std({ map, side: THREE.DoubleSide });
  const set = {
    upper: UPPER.map((s) => lambert(upperTexture(s))),
    shop: SHOPS.map((s) => lambert(shopTexture(s))),
    rooftops: ROOFTOPS.map(lambert),
    roof: ["#a65a3c", "#94503a", "#b8714b", "#7f4a38", "#c48a5e", "#8a5f4a", "#a8745a", "#6f4436"].map((c) => lambert(tiles(c))),
    plain: lambert(PLAIN),
    cornice: lambert(CORNICE),
    stone: lambert(STONE),
    civic: lambert(stoneWindow("#d9c9a4", false)),
    church: lambert(stoneWindow("#cdbf9f", true)),
    martinelli: lambert(stoneWindow("#d98f7c", false)),
    palace: lambert(ornate("#e8d3a0")),
    theatre: lambert(ornate("#dccaa0")),
    balustrade: std({ map: BALUSTRADE, side: THREE.DoubleSide, alphaTest: 0.5 }),
    side: lambert(paint(64, 64, (g) => plaster(g, 64, 64, "#c9b592"))),
    slate: lambert(tiles("#545b66")),
    metal: lambert(tiles("#8b8f8c")),
    terrace: lambert(paint(64, 64, (g) => plaster(g, 64, 64, "#b3a894"))),
    sidewalk: lambert(paint(64, 64, (g) => {
      plaster(g, 64, 64, "#d6ccb8");
      g.fillStyle = "rgba(80,65,45,.25)";
      for (let x = 0; x < 64; x += 16) { g.fillRect(x, 0, 1, 64); g.fillRect(0, x, 64, 1); }
    })),
    awning: ["#8c3b2e", "#2f5c49", "#b08a3a"].map((color) => lambert(paint(64, 32, (g) => {
      plaster(g, 64, 32, color);
      g.fillStyle = "rgba(255,245,220,.55)";
      for (let x = 0; x < 64; x += 16) g.fillRect(x, 0, 8, 32);
    }))),
    rail: std({ side: THREE.DoubleSide, alphaTest: 0.5, map: paint(64, 32, (g) => {
      g.fillStyle = "#2b2824";
      g.fillRect(0, 0, 64, 4);
      g.fillRect(0, 28, 64, 4);
      for (let x = 2; x < 64; x += 8) g.fillRect(x, 0, 2, 32);
    }) }),
    wood: std({ color: "#6d4a2b" }),
    black: std({ color: "#23211f" }),
    skin: std({ color: "#b98a68" }),
    clothes: ["#2e2b2a", "#4a3b30", "#e8e0cf", "#5b6470", "#7a3b30", "#8d8471", "#3d4a3c", "#c9b08a"].map((color) => std({ color })),
    coats: ["#2e2b2a", "#3b332d", "#4a4036", "#514c47", "#6a6055", "#cfc7b4"].map((color) => std({ color })),
    tramBody: std({ color: "#8c2f23" }),
    tramGlass: std({ color: "#d9cfa8" }),
    tramRoof: std({ color: "#d8d0bd" }),
    copper: std({ color: "#6fa08c" }),
    trunk: std({ color: "#6b5236" }),
    leaves: ["#4f6b33", "#617d3c", "#3f5a2e"].map((color) => std({ color, flatShading: true, side: THREE.DoubleSide })),
    path: std({ color: "#d3c6a6", side: THREE.DoubleSide }),
    bed: std({ color: "#7d9256", side: THREE.DoubleSide }),
    tower: lambert(stoneWindow("#e4d6b8", true)),
    lead: lambert(tiles("#6f7778")),
    tiles: lambert(tiles("#a65a3c")),
    works: lambert(paint(128, 128, (g) => { // alvenaria nua com andaimes
      plaster(g, 128, 128, "#a99c86");
      glass(g, 46, 30, 36, 80, true);
      g.strokeStyle = "#7a5530";
      g.lineWidth = 3;
      for (const x of [8, 64, 120]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 128); g.stroke(); }
      for (const y of [20, 84]) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); }
      g.beginPath(); g.moveTo(8, 84); g.lineTo(64, 20); g.moveTo(64, 84); g.lineTo(120, 20); g.stroke();
    })),
  };
  resolution = 1;
  return set;
}

// acumula triângulos por material: poucas chamadas de desenho para a cidade inteira
export class Batch {
  constructor() { this.parts = new Map(); }
  push(material, positions, uvs) {
    if (!this.parts.has(material)) this.parts.set(material, { p: [], u: [] });
    const part = this.parts.get(material);
    for (const value of positions) part.p.push(value);
    for (const value of uvs) part.u.push(value);
  }
  // quadrilátero a-b-c-d (cada um [x,y,z]); u x v repetições da textura
  quad(material, a, b, c, d, u = 1, v = 1) {
    this.push(material, [...a, ...b, ...c, ...a, ...c, ...d], [0, 0, u, 0, u, v, 0, 0, u, v, 0, v]);
  }
  tri(material, a, b, c, u = 1) {
    this.push(material, [...a, ...b, ...c], [0, 0, u, 0, u / 2, 1]);
  }
  // parede vertical entre a e b, de z0 a z1; u em vãos, v em andares
  wall(material, a, b, z0, z1, u, v) {
    this.quad(material, [a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1], u, v);
  }
  // sólido pronto do three.js, com o eixo "para cima" virado para z
  add(material, geometry, x, y, z) {
    const solid = geometry.index ? geometry.toNonIndexed() : geometry;
    solid.rotateX(Math.PI / 2).translate(x, y, z);
    this.push(material, solid.attributes.position.array, solid.attributes.uv.array);
  }
  cap(material, ring, z, scale) {
    const contour = ring.map(([x, y]) => new THREE.Vector2(x, y));
    for (const face of THREE.ShapeUtils.triangulateShape(contour, [])) {
      const pts = face.map((i) => ring[i]);
      this.push(material, pts.flatMap(([x, y]) => [x, y, z]), pts.flatMap(([x, y]) => [x / scale, y / scale]));
    }
  }
  meshes() {
    return [...this.parts].map(([material, { p, u }]) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
      geometry.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2));
      geometry.computeVertexNormals();
      return new THREE.Mesh(geometry, material);
    });
  }
}

// remove o serrilhado da vetorização (Douglas-Peucker), para as fachadas ficarem retas
function simplify(points, tolerance) {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points[points.length - 1]];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let worst = 0, at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const off = length ? Math.abs((b[0] - a[0]) * (a[1] - y) - (a[0] - x) * (b[1] - a[1])) / length
      : Math.hypot(x - a[0], y - a[1]);
    if (off > worst) [worst, at] = [off, i];
  }
  if (worst <= tolerance) return [a, b];
  return [...simplify(points.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(points.slice(at), tolerance)];
}

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const move = (p, direction, distance) => [p[0] + direction[0] * distance, p[1] + direction[1] * distance];
const at = (p, z) => [p[0], p[1], z];
const centreOf = (ring) => [0, 1].map((k) => ring.reduce((sum, p) => sum + p[k], 0) / ring.length);
// ponto médio de a-b, para dentro: distância até a parede oposta da quadra
function depthAt(ring, origin, inward, skip) {
  let nearest = Infinity;
  for (let i = 0; i < ring.length; i++) {
    if (i === skip) continue;
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const e = [b[0] - a[0], b[1] - a[1]];
    const den = inward[0] * e[1] - inward[1] * e[0];
    if (Math.abs(den) < 1e-9) continue;
    const t = ((a[0] - origin[0]) * e[1] - (a[1] - origin[1]) * e[0]) / den;
    const u = ((a[0] - origin[0]) * inward[1] - (a[1] - origin[1]) * inward[0]) / den;
    if (t > 0.05 && u >= 0 && u <= 1 && t < nearest) nearest = t;
  }
  return nearest;
}

// saliência horizontal (cornija, laje de sacada) com a face da frente
export function ledge(batch, material, a, b, out, z, width, thick) {
  const [p, q] = [move(a, out, width), move(b, out, width)];
  batch.quad(material, at(a, z), at(b, z), at(q, z), at(p, z));
  batch.wall(material, p, q, z - thick, z, 2, 1);
}

function box(batch, material, [x, y], size, z, height) {
  batch.add(material, new THREE.BoxGeometry(size, height, size), x, y, z + height / 2);
}

// vida na rua: bondes nos trilhos, carros e gente. Ilustração (selo Típico), parada e em posições estáveis.
export function life(batch, m, streets, rails, eyes) {
  const nearEye = (p) => eyes.some((e) => Math.hypot(p[0] - e[0], p[1] - e[1]) < 11);
  const solid = (material, [x, y], angle, [length, height, width], z) =>
    batch.add(material, new THREE.BoxGeometry(length, height, width).rotateY(angle), x, y, z + height / 2);
  // percorre uma linha e chama put a cada "gap" metros, com o ponto e a direção
  const walk = (line, gap, put) => {
    let next = gap / 2, walked = 0;
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (; next < walked + length; next += gap) {
        const t = (next - walked) / length;
        const p = lerp(a, b, t);
        if (Math.abs(p[0]) < 450 && Math.abs(p[1]) < 500 && !nearEye(p))
          put(p, Math.atan2(b[1] - a[1], b[0] - a[0]), [-(b[1] - a[1]) / length, (b[0] - a[0]) / length], hash(`${p[0] | 0}:${p[1] | 0}`));
      }
      walked += length;
    }
  };
  // peça de um veículo: "along" para a frente, "across" para o lado
  const part = (material, p, angle, along, across, size, z) =>
    solid(material, move(move(p, [Math.cos(angle), Math.sin(angle)], along), [-Math.sin(angle), Math.cos(angle)], across), angle, size, z);
  const wheel = (p, angle, along, across, radius) => {
    const [x, y] = move(move(p, [Math.cos(angle), Math.sin(angle)], along), [-Math.sin(angle), Math.cos(angle)], across);
    batch.add(m.black, new THREE.CylinderGeometry(radius, radius, 0.14, 10).rotateX(Math.PI / 2).rotateY(angle), x, y, radius);
  };
  for (const line of rails)
    walk(line, 90, (p, angle) => {
      const put = (material, along, across, size, z) => part(material, p, angle, along, across, size, z);
      put(m.black, 0, 0, [8.6, 0.25, 1.9], 0.55);                              // estrado
      for (const truck of [2.4, -2.4]) {
        put(m.black, truck, 0, [2, 0.3, 1.5], 0.35);                           // truque
        for (const along of [-0.7, 0.7]) for (const across of [0.82, -0.82]) wheel(p, angle, truck + along, across, 0.4);
      }
      put(m.tramBody, 0, 0, [7, 0.95, 2.2], 0.8);                              // saia do salão
      put(m.tramGlass, 0, 0, [6.9, 0.95, 2.1], 1.75);                          // janelas
      for (let along = -3.45; along <= 3.46; along += 0.99) put(m.tramBody, along, 0, [0.14, 0.95, 2.22], 1.75); // montantes
      put(m.tramBody, 0, 0, [7.05, 0.2, 2.22], 2.7);
      for (const end of [1, -1]) {                                             // plataformas abertas
        put(m.tramBody, end * 4.15, 0, [1.3, 0.9, 2], 0.8);
        for (const across of [0.92, -0.92]) put(m.black, end * 4.7, across, [0.09, 1.2, 0.09], 1.7);
        put(m.tramGlass, end * 4.85, 0, [0.08, 0.25, 0.25], 1.3);              // farol
      }
      put(m.tramRoof, 0, 0, [9.8, 0.22, 2.35], 2.9);
      put(m.tramRoof, 0, 0, [6, 0.35, 1.3], 3.12);                             // lanternim
      const [px, py] = move(p, [Math.cos(angle), Math.sin(angle)], -1.35); // alavanca inclinada até o fio
      batch.add(m.black, new THREE.BoxGeometry(3.7, 0.08, 0.08).rotateZ(-0.54).rotateY(angle), px, py, 4.3);
      put(m.black, -3, 0, [0.3, 0.12, 0.3], 5.3);
    });
  for (const line of streets) {
    walk(line, 55, (p, angle, side, seed) => {
      if (seed % 3 === 0) return;
      const at = move(p, side, seed % 2 ? 2.4 : -2.4);
      const put = (material, along, across, size, z) => part(material, at, angle, along, across, size, z);
      const body = m.clothes[[0, 1, 3, 6][(seed >>> 4) % 4]];
      put(m.black, 0, 0, [3.5, 0.18, 1.3], 0.45);                              // chassi e estribos
      put(body, 1.15, 0, [1.1, 0.55, 0.9], 0.63);                              // capô
      put(m.tramRoof, 1.72, 0, [0.08, 0.5, 0.7], 0.66);                        // radiador
      put(body, -0.55, 0, [2, 0.55, 1.45], 0.63);                              // cabine
      put(m.tramGlass, -0.55, 0, [1.8, 0.5, 1.4], 1.18);                       // vidros
      for (const along of [-1.45, -0.55, 0.35]) put(m.black, along, 0, [0.09, 0.5, 1.45], 1.18); // colunas
      put(m.black, -0.55, 0, [2.1, 0.12, 1.55], 1.68);                         // capota
      for (const across of [0.72, -0.72]) {
        put(m.tramRoof, 1.75, across * 0.7, [0.14, 0.18, 0.18], 1);            // faróis
        for (const along of [1.2, -1.15]) {
          wheel(at, angle, along, across, 0.38);
          put(m.black, along, across, [0.9, 0.1, 0.3], 0.78);                  // para-lama
        }
      }
    });
    // gente em grupos de 1 a 4 nas calçadas, com alturas, roupas e direções diferentes
    for (const sign of [1, -1])
      walk(line, 17, (p, angle, side, seed) => {
        if (seed % 5 < 2) return;
        const along = [Math.cos(angle), Math.sin(angle)];
        const centre = move(move(p, side, sign * 5.3), along, ((seed >>> 3) % 120) / 10 - 6);
        for (let k = 0; k < 1 + ((seed >>> 9) % 4); k++) {
          const n = hash(`${seed}:${sign}:${k}`);
          const at = move(move(centre, side, ((n % 14) - 7) / 10), along, (((n >>> 4) % 26) - 13) / 10);
          if (nearEye(at)) continue;
          const size = 0.85 + ((n >>> 9) % 25) / 100; // 0,85 a 1,09: adultos baixos e altos
          const coat = m.coats[(n >>> 20) % m.coats.length];
          const round = (material, top, bottom, height, z, open = true) => // peça de 6 lados; tampas só no chapéu
            batch.add(material, new THREE.CylinderGeometry(top * size, bottom * size, height * size, 6, 1, open), at[0], at[1], z + (height * size) / 2);
          if (n % 4 === 0) round(coat, 0.19, 0.31, 0.95, 0);        // saia comprida
          else round(m.black, 0.17, 0.11, 0.85, 0);                 // calças
          round(coat, 0.2, 0.17, 0.66, 0.82 * size);                // tronco
          batch.add(m.skin, new THREE.SphereGeometry(0.12 * size, 6, 4), at[0], at[1], 1.6 * size);
          round(n % 3 ? m.black : m.tramRoof, 0.13, 0.22, 0.12, 1.66 * size, false); // chapéu
        }
      });
  }
}

// um lote: fachada para a rua, fundos, empenas, telhado próprio e detalhes
// kit: a fachada vem do kit de modelos (caminhar.js) e o térreo, a sacada e o toldo ficam por conta dele
function lot(batch, m, { a, b, inward, depth, bays, floors, seed, kit }, awning = true) {
  if (kit?.upper) m = kit; // o trecho-piloto traz seus materiais, com relevo
  const out = [-inward[0], -inward[1]];
  const [a2, b2] = [move(a, inward, depth), move(b, inward, depth)];
  const top = heightOf(floors);
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const style = (seed >>> 12) % m.upper.length;
  const shop = (seed >>> 8) % m.shop.length;
  const parapet = 0.5 + ((seed >>> 4) % 4) * 0.3;

  if (!kit) batch.wall(m.shop[shop], a, b, 0, GROUND, bays, 1);
  batch.wall(m.upper[style], a, b, GROUND, top, bays, floors - 1);
  batch.wall(m.cornice, a, b, top, top + parapet, length / 2, 1);
  ledge(batch, m.cornice, a, b, out, GROUND + 0.1, 0.25, 0.3);
  ledge(batch, m.cornice, a, b, out, top, 0.45, 0.35);
  batch.wall(m.upper[style], b2, a2, 0, top, bays, floors); // fundos
  const sideBays = Math.max(1, Math.round(depth / BAY));
  batch.wall(m.upper[style], a, a2, 0, top, sideBays, floors); // laterais com janelas: nas esquinas ficam à vista
  batch.wall(m.upper[style], b2, b, 0, top, sideBays, floors);

  if (UPPER[style].balcony && !kit)
    for (let k = 1; k < floors; k++) {
      const z = GROUND + (k - 1) * FLOOR + 0.25;
      ledge(batch, m.cornice, a, b, out, z, 0.7, 0.15);
      const [p, q] = [move(a, out, 0.68), move(b, out, 0.68)];
      batch.wall(m.rail, p, q, z, z + 0.95, length, 1);
      batch.wall(m.rail, a, p, z, z + 0.95, 0.7, 1); // fecha as pontas, para a sacada não parecer solta
      batch.wall(m.rail, q, b, z, z + 0.95, 0.7, 1);
    }
  if (awning && SHOPS[shop].awning && seed % 3) {
    const [p, q] = [move(a, out, 1.4), move(b, out, 1.4)];
    batch.quad(m.awning[(seed >>> 6) % m.awning.length], at(a, 3.45), at(b, 3.45), at(q, 2.7), at(p, 2.7), bays, 1);
  }

  // forma do telhado sorteada por lote: duas águas, quatro águas, empena para a rua, mansarda ou laje
  const kind = (seed >>> 16) % 10;
  if (kind === 9 || (floors > 4 && kind === 8)) { // laje com platibanda e um volume de caixa-d'água ou claraboia
    batch.quad(m.terrace, at(a, top), at(b, top), at(b2, top), at(a2, top), length / 4, depth / 4);
    box(batch, m.side, lerp(lerp(a, b2, 0.55), lerp(b, a2, 0.55), 0.5), Math.min(2.2, depth / 3), top, 1.6);
    return;
  }
  const roof = kind === 7 ? m.metal : m.roof[(seed >>> 19) % m.roof.length];
  if (kind === 6) { // mansarda de ardósia
    const [f, g] = [move(a, inward, 1.1), move(b, inward, 1.1)];
    const [f2, g2] = [move(a2, out, 1.1), move(b2, out, 1.1)];
    const [c, d, c2, d2] = [lerp(f, g, 0.08), lerp(g, f, 0.08), lerp(f2, g2, 0.08), lerp(g2, f2, 0.08)];
    const z = top + 2.2;
    batch.quad(m.slate, at(a, top), at(b, top), at(d, z), at(c, z), length / 4, 1);
    batch.quad(m.slate, at(b, top), at(b2, top), at(d2, z), at(d, z), depth / 4, 1);
    batch.quad(m.slate, at(b2, top), at(a2, top), at(c2, z), at(d2, z), length / 4, 1);
    batch.quad(m.slate, at(a2, top), at(a, top), at(c, z), at(c2, z), depth / 4, 1);
    batch.quad(m.lead, at(c, z), at(d, z), at(d2, z), at(c2, z), length / 4, depth / 4);
    return;
  }
  const rise = Math.min(3, depth * 0.3);
  if (kind === 4 || kind === 5) { // cumeeira da frente para os fundos, com a empena voltada para a rua
    const [f, g] = [lerp(a, b, 0.5), lerp(a2, b2, 0.5)];
    const peak = top + Math.min(3.2, length * 0.24);
    batch.quad(roof, at(a, top), at(f, peak), at(g, peak), at(a2, top), length / 8, depth / 4);
    batch.quad(roof, at(f, peak), at(b, top), at(b2, top), at(g, peak), length / 8, depth / 4);
    batch.tri(m.side, at(a, top), at(b, top), at(f, peak));
    batch.tri(m.side, at(b2, top), at(a2, top), at(g, peak));
    return;
  }
  const hip = kind === 2 || kind === 3 ? Math.min(0.4, depth / 2 / length) : 0; // quanto a cumeeira recua: quatro águas
  const [r1, r2] = [move(a, inward, depth / 2), move(b, inward, depth / 2)];
  const [h1, h2] = [lerp(r1, r2, hip), lerp(r2, r1, hip)];
  batch.quad(roof, at(a, top), at(b, top), at(h2, top + rise), at(h1, top + rise), length / 4, depth / 7);
  batch.quad(roof, at(b2, top), at(a2, top), at(h1, top + rise), at(h2, top + rise), length / 4, depth / 7);
  batch.tri(hip ? roof : m.side, at(a2, top), at(a, top), at(h1, top + rise), depth / 4);
  batch.tri(hip ? roof : m.side, at(b, top), at(b2, top), at(h2, top + rise), depth / 4);
  if ((seed >>> 22) % 3 === 0) box(batch, m.side, lerp(h1, h2, 0.25), 0.8, top + rise * 0.5, rise * 0.5 + 1);
}

// quadra do casario: calçada em volta, lotes de alturas diferentes e quintais mais baixos no miolo
export function house(batchFor, m, ring, id, fixed, zones, onLot) {
  ring.forEach((start, i) => {
    const end = ring[(i + 1) % ring.length];
    const c = ring[(i + 2) % ring.length];
    const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
    const inward = [(start[1] - end[1]) / length, (end[0] - start[0]) / length]; // anel anti-horário: dentro fica à esquerda
    const out = [-inward[0], -inward[1]];
    // fachada um pouco recuada do contorno; a calçada vai para a frente dela
    const [a, b] = [move(start, inward, 0.5), move(end, inward, 0.5)];
    const [p, q] = [move(a, out, 1.9), move(b, out, 1.9)];
    batchFor(0).quad(m.sidewalk, at(a, 0.15), at(b, 0.15), at(q, 0.15), at(p, 0.15), length / 3, 1);
    const next = Math.hypot(c[0] - end[0], c[1] - end[1]);
    if (next) batchFor(0).tri(m.sidewalk, at(b, 0.15), at(q, 0.15), at(move(b, [(c[1] - end[1]) / next, (end[0] - c[0]) / next], 1.9), 0.15));
    if (length < 2.5) {
      batchFor(0).wall(m.side, a, b, 0, heightOf(2), 1, 2);
      return;
    }
    const bays = Math.max(1, Math.round(length / BAY));
    // cada trecho de 2 a 4 vãos é um lote diferente
    for (let done = 0, part = 0; done < bays; part++) {
      const seed = hash(`${id}:${i}:${part}`);
      const count = Math.min(bays - done, 2 + (seed % 3));
      const from = lerp(a, b, done / bays);
      const to = lerp(a, b, (done + count) / bays);
      const room = depthAt(ring, lerp(from, to, 0.5), inward, i);
      const depth = Math.max(1.5, Math.min(12, (room - 0.5) * 0.48));
      const floors = fixed ?? (seed % 13 === 0 ? MAX_FLOORS : 2 + ((seed >>> 2) % 4));
      // casa que cairia na linha de visão da foto alinhada não entra; o resto da quadra fica
      const corners = [from, to, move(from, inward, depth), move(to, inward, depth)];
      const plot = [corners[0], corners[1], corners[3], corners[2]];
      // casa que taparia a foto alinhada, ou que envolveria o fotógrafo, some só naquela vista
      const mask = zones.reduce((bits, z, k) => (corners.some((p) => inside(p, z.ring)) || inside(z.eye, plot) ? bits | (1 << k) : bits), 0);
      const plan = { a: from, b: to, inward, depth, bays: count, floors, seed };
      lot(batchFor(mask), m, plan, !onLot?.(plan)); // onLot devolve true se desenhou os próprios toldos
      done += count;
    }
  });
  // o miolo coberto ficaria por cima de um fotógrafo que está dentro da quadra
  const mask = zones.reduce((bits, z, k) => (inside(z.eye, ring) ? bits | (1 << k) : bits), 0);
  batchFor(mask).cap(m.rooftops[hash(id) % m.rooftops.length], ring, GROUND + FLOOR - 0.3, 34 + (hash(id) % 17));
}

// volume de um marco: paredes de um só estilo, cornijas e cobertura (roof: null = obra sem telhado)
export function block(batch, m, ring, { base = 0, height, style, roof = "lead", bands = 0 }) {
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const out = [(b[1] - a[1]) / length, (a[0] - b[0]) / length];
    const bays = Math.max(1, Math.round(length / BAY));
    if (length < 1.5) batch.wall(m.plain, a, b, base, height, 1, 1);
    else {
      const start = base || GROUND;
      if (!base) batch.wall(m.stone, a, b, 0, GROUND, Math.max(1, Math.round(length / 6)), 1);
      batch.wall(m[style], a, b, start, height, bays, Math.max(1, Math.round((height - start) / FLOOR)));
      if (roof !== null && length > 3) {
        ledge(batch, m.cornice, a, b, out, height, 0.7, 0.6);
        if (!base) ledge(batch, m.cornice, a, b, out, GROUND, 0.4, 0.4);
        for (let z = GROUND + bands * FLOOR; bands && z < height - 2; z += bands * FLOOR) ledge(batch, m.cornice, a, b, out, z, 0.4, 0.35);
      }
    }
    if (roof !== null) batch.wall(style === "palace" || style === "theatre" ? m.balustrade : m.cornice, a, b, height, height + 1, length / 2, 1);
  });
  if (roof !== null) batch.cap(m[roof], ring, height + 0.4, 4);
}

function pyramid(batch, material, [cx, cy], half, z0, z1) {
  const c = [[cx - half, cy - half], [cx + half, cy - half], [cx + half, cy + half], [cx - half, cy + half]];
  c.forEach((a, i) => batch.tri(material, at(a, z0), at(c[(i + 1) % 4], z0), [cx, cy, z1], 2));
}

function dome(batch, m, [x, y], radius, z, drum, material) {
  batch.add(m.stone, new THREE.CylinderGeometry(radius, radius, drum, 16, 1, true), x, y, z + drum / 2);
  batch.add(material, new THREE.SphereGeometry(radius * 1.05, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2), x, y, z + drum);
  batch.add(material, new THREE.ConeGeometry(radius * 0.14, radius * 0.7, 8), x, y, z + drum + radius * 1.3);
}

// guindaste de madeira das obras
function crane(batch, m, centre, z) {
  box(batch, m.wood, centre, 0.7, z, 9);
  const beam = new THREE.BoxGeometry(11, 0.5, 0.5);
  batch.add(m.wood, beam, centre[0] + 3, centre[1], z + 9);
}

// torres nos cantos da fachada voltada para "front"
export function towers(batch, m, ring, front, count, height, works) {
  const centre = centreOf(ring);
  const length = Math.hypot(front[0] - centre[0], front[1] - centre[1]);
  const d = [(front[0] - centre[0]) / length, (front[1] - centre[1]) / length];
  const side = [-d[1], d[0]];
  const along = (p, axis) => (p[0] - centre[0]) * axis[0] + (p[1] - centre[1]) * axis[1];
  const half = works ? 4 : 2.6;
  const deep = Math.max(...ring.map((p) => along(p, d))) - half;
  const sides = ring.map((p) => along(p, side));
  const offsets = count === 2 ? [Math.min(...sides) + half, Math.max(...sides) - half] : [Math.max(...sides) - half];
  for (const s of offsets) {
    const c = [centre[0] + d[0] * deep + side[0] * s, centre[1] + d[1] * deep + side[1] * s];
    const square = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [c[0] + i * half, c[1] + j * half]);
    block(batch, m, square.reverse(), { height: height + (works ? 7 : 11), style: works ? "works" : "tower", roof: works ? null : "lead" });
    if (!works) pyramid(batch, m.lead, c, half + 0.3, height + 12, height + 19);
  }
}

// o que distingue cada marco além do volume básico
export function features(batch, m, ring, mark, local) {
  const centre = centreOf(ring);
  const shrink = (factor) => ring.map((p) => lerp(centre, p, factor));
  if (mark.extra === "teatro") {
    const front = local([-46.6381, -23.5455]);
    const length = Math.hypot(front[0] - centre[0], front[1] - centre[1]);
    const d = [(front[0] - centre[0]) / length, (front[1] - centre[1]) / length];
    dome(batch, m, move(centre, d, 9), 9, mark.height + 0.4, 4, m.copper);
    block(batch, m, shrink(0.45).map((p) => move(p, d, -12)), { base: mark.height, height: mark.height + 9, style: "civic", roof: "slate" });
  } else if (mark.extra === "sampaio") {
    block(batch, m, shrink(0.6), { base: mark.height, height: mark.height + 5, style: "civic", roof: "slate" });
  } else if (mark.extra === "martinelli") {
    block(batch, m, shrink(0.82), { base: mark.height, height: mark.height + 4, style: "works", roof: null });
    crane(batch, m, centre, mark.height + 4);
  } else if (mark.extra === "se") {
    for (const factor of [0.72, 0.45]) block(batch, m, shrink(factor), { base: 0.2, height: 9 + factor * 8, style: "works", roof: null });
    towers(batch, m, ring, local([-46.6343, -23.5496]), 2, mark.height, true);
    crane(batch, m, centre, mark.height);
  } else if (mark.style === "palace") {
    // mansarda de ardósia e cúpulas nos dois cantos da fachada do vale, como nas fotos
    const inner = shrink(0.72);
    ring.forEach((a, i) => {
      const j = (i + 1) % ring.length;
      batch.quad(m.slate, at(a, mark.height + 1), at(ring[j], mark.height + 1), at(inner[j], mark.height + 6), at(inner[i], mark.height + 6), 6, 1);
    });
    batch.cap(m.slate, inner, mark.height + 6, 4);
    // os dois cantos mais a oeste são os da frente (planta ajustada às fotos)
    for (const corner of [...ring].sort((p, q) => p[0] - q[0]).slice(0, 2))
      dome(batch, m, lerp(corner, centre, 0.16), 3.2, mark.height + 1, mark.dome - 6.3, m.slate);
  }
}

function palm(batch, m, [x, y], height, radius, leaves) {
  const trunk = Math.max(0.12, height * 0.022);
  batch.add(m.trunk, new THREE.CylinderGeometry(trunk, trunk * 1.5, height, 6), x, y, height / 2);
  for (let k = 0; k < 18; k++) { // folhas que sobem do alto do tronco e caem nas pontas
    const a = (k * Math.PI * 2) / 18, d = [Math.cos(a), Math.sin(a)], side = [-d[1] * radius * 0.16, d[0] * radius * 0.16];
    const lift = [0.6, 0.35, 0.12][k % 3];
    const mid = move([x, y], d, radius * 0.55), tip = at(move([x, y], d, radius), height - radius * (k % 2 ? 0.05 : 0.35));
    const [l, r] = [1, -1].map((s) => [mid[0] + side[0] * s, mid[1] + side[1] * s, height + radius * lift]);
    batch.tri(leaves, [x, y, height], l, r);
    batch.tri(leaves, l, r, tip);
  }
}

// copa de vários volumes, para não parecer um sólido solto
function tree(batch, m, [x, y], height, radius, leaves, detail = 0) { // detail 1: só as árvores vistas de perto na foto
  batch.add(m.trunk, new THREE.CylinderGeometry(radius * 0.08, radius * 0.12, height, 6), x, y, height / 2);
  for (const [dx, dy, dz, size] of [[0, 0, 0.1, 0.75], [0.5, 0.2, -0.1, 0.55], [-0.5, -0.15, -0.05, 0.55], [0.1, -0.5, -0.15, 0.5], [-0.15, 0.5, -0.1, 0.5]])
    batch.add(leaves, new THREE.IcosahedronGeometry(radius * size, detail), x + dx * radius, y + dy * radius, height + dz * radius);
}

// árvores e palmeiras nos parques, em posições estáveis; a área da foto é plantada à parte
function trees(batch, m, ring, clear) {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  for (let x = Math.min(...xs); x < Math.max(...xs); x += 7.5)
    for (let y = Math.min(...ys); y < Math.max(...ys); y += 7.5) {
      const n = hash(`${Math.round(x)}:${Math.round(y)}`);
      const p = [x + ((n % 50) / 10 - 2.5), y + (((n >>> 8) % 50) / 10 - 2.5)];
      if (!inside(p, ring) || n % 7 === 0 || clear.some((c) => inside(p, c))) continue;
      const leaves = m.leaves[(n >>> 16) % m.leaves.length];
      if (n % 9 === 1) palm(batch, m, p, 9, 2.6, leaves);
      else tree(batch, m, p, 2.8 + ((n >>> 20) % 10) / 9, 2 + ((n >>> 20) % 10) / 12, leaves);
    }
}

// canteiros, caminho, bancos, postes e plantas medidos na foto (tools/parque_foto.py)
function park(batch, m, items, local) {
  items.forEach((item, i) => {
    const leaves = m.leaves[i % m.leaves.length];
    if (item.anel) return batch.cap(item.tipo === "caminho" ? m.path : m.bed, item.anel.map(local), 0.12, 4);
    const [x, y] = local(item.em);
    if (item.tipo === "palmeira") palm(batch, m, [x, y], item.altura, item.raio, leaves);
    else if (item.tipo === "arvore") tree(batch, m, [x, y], item.altura, item.raio, leaves, 1);
    else if (item.tipo === "moita") batch.add(leaves, new THREE.IcosahedronGeometry(item.raio, 1).scale(1, 0.7, 1), x, y, item.raio * 0.5);
    else if (item.tipo === "poste") {
      batch.add(m.black, new THREE.CylinderGeometry(0.07, 0.13, item.altura, 6), x, y, item.altura / 2);
      batch.add(m.tramGlass, new THREE.SphereGeometry(0.22, 8, 6), x, y, item.altura + 0.2);
    } else { // banco com gente sentada
      const angle = (-item.rumo * Math.PI) / 180; // comprido de lado a lado na foto
      const along = [Math.cos(angle), Math.sin(angle)];
      const width = 0.7 * item.gente + 0.9;
      const piece = (material, p, [length, height, depth], z) =>
        batch.add(material, new THREE.BoxGeometry(length, height, depth).rotateY(angle), p[0], p[1], z + height / 2);
      piece(m.wood, [x, y], [width, 0.08, 0.5], 0.45);
      for (const end of [-1, 1]) piece(m.black, move([x, y], along, (end * width) / 2.3), [0.08, 0.45, 0.45], 0);
      for (let k = 0; k < item.gente; k++) {
        const p = move([x, y], along, (k - (item.gente - 1) / 2) * 0.62);
        piece(m.coats[(i + k * 3) % m.coats.length], p, [0.46, 0.7, 0.3], 0.53);
        piece(m.skin, p, [0.22, 0.22, 0.22], 1.23);
        piece(m.black, p, [0.4, 0.1, 0.4], 1.43);
      }
    }
  });
}

/**
 * Cria a camada 3D a partir do resultado de prepare1930.
 * Devolve { setVisible(bool) }.
 */
export function createCity(map, { blocks, landmarks, areas }, { streets, rails, garden, eyes }) {
  const origin = [-46.6345, -23.5475];
  const merc = maplibregl.MercatorCoordinate.fromLngLat(origin, 0);
  const scale = merc.meterInMercatorCoordinateUnits();
  const local = ([lon, lat]) => {
    const p = maplibregl.MercatorCoordinate.fromLngLat([lon, lat], 0);
    return [(p.x - merc.x) / scale, (merc.y - p.y) / scale];
  };
  // anel aberto, anti-horário
  const ringOf = (coords) => {
    const ring = coords.slice(0, -1).map(local);
    return THREE.ShapeUtils.isClockWise(ring.map(([x, y]) => new THREE.Vector2(x, y))) ? ring.reverse() : ring;
  };

  const m = materials();
  const batch = new Batch();
  const zones = areas.features.filter((f) => f.properties.kind === "vista").map((f) => (
    { id: f.properties.id, ring: ringOf(f.geometry.coordinates[0]), eye: local(f.properties.eye) }));
  const hidden = new Map(); // vistas em que o lote some (bits) -> lote à parte
  const batchFor = (mask) => {
    if (!mask) return batch;
    if (!hidden.has(mask)) hidden.set(mask, new Batch());
    return hidden.get(mask);
  };
  for (const f of blocks) {
    const ring = ringOf(f.geometry.coordinates[0]);
    const straight = simplify([...ring, ring[0]], 1.6).slice(0, -1);
    house(batchFor, m, straight.length >= 3 ? straight : ring, f.properties.id, f.properties.hand ? 3 : undefined, zones);
  }
  for (const { geometry, mark } of landmarks) {
    const ring = ringOf(geometry.coordinates[0]);
    block(batch, m, ring, mark);
    if (mark.towers) towers(batch, m, ring, local(mark.front), mark.towers, mark.height);
    features(batch, m, ring, mark, local);
  }
  for (const f of areas.features) if (f.properties.kind === "parque") trees(batch, m, ringOf(f.geometry.coordinates[0]), zones.filter((z) => z.id === "anhangabau").map((z) => z.ring));
  park(batch, m, garden, local);

  const linesOf = ({ type, coordinates }) => (type === "LineString" ? [coordinates] : coordinates).map((line) => line.map(local));
  const cameras = eyes.map(local);
  life(batch, m, streets.features.flatMap((f) => linesOf(f.geometry)), [], cameras); // os bondes andam, abaixo

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#fff6e4", "#9a7f62", 2.1));
  const sun = new THREE.DirectionalLight("#ffe2b0", 1.9);
  // o mesmo sol do modo caminhar: 3 de maio, 14h30, a noroeste. Sombras calculadas uma vez só.
  sun.position.set(-0.592, 0.552, 0.588).multiplyScalar(900);
  sun.castShadow = true;
  const small = matchMedia("(max-width:700px)").matches;
  sun.shadow.mapSize.setScalar(small ? 2048 : 4096);
  Object.assign(sun.shadow.camera, { left: -620, right: 620, top: 620, bottom: -620, near: 100, far: 1800 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.4;
  scene.add(sun);
  scene.add(...batch.meshes());
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.ShadowMaterial({ opacity: 0.3, depthWrite: false }));
  floor.position.z = 0.02;
  floor.receiveShadow = true;
  scene.add(floor);
  const groups = [...hidden].map(([mask, part]) => {
    const group = new THREE.Group().add(...part.meshes());
    scene.add(group);
    return { mask, group };
  });

  scene.traverse((part) => {
    if (part.isMesh && part !== floor) part.castShadow = part.receiveShadow = true;
  });
  let shadowsDue = true;

  // bondes andando pelos trilhos, de um lado para o outro (Típico)
  const carriage = new Batch();
  life(carriage, m, [], [[[-45, 0], [45, 0]]], []);
  const tramMeshes = carriage.meshes();
  const trams = linesOf(rails.geometry).map((line) => {
    const lengths = line.slice(1).map((b, i) => Math.hypot(b[0] - line[i][0], b[1] - line[i][1]));
    return { line, lengths, total: lengths.reduce((a, b) => a + b, 0) };
  }).filter((track) => track.total > 110).map((track, i) => {
    const group = new THREE.Group().add(...tramMeshes.map((mesh) => mesh.clone()));
    scene.add(group);
    return { ...track, group, start: (hash(`bonde:${i}`) % 1000) / 1000 };
  });
  const moving = !small && !matchMedia("(prefers-reduced-motion:reduce)").matches;
  let eye, pending;
  function drive(seconds) {
    for (const tram of trams) {
      const cycle = (tram.start + (seconds * 3) / (2 * tram.total)) % 1;
      const forward = cycle < 0.5;
      let rest = (forward ? cycle * 2 : 2 - cycle * 2) * tram.total, i = 0;
      while (i < tram.lengths.length - 1 && rest > tram.lengths[i]) rest -= tram.lengths[i++];
      const [a, b] = [tram.line[i], tram.line[i + 1]];
      const p = lerp(a, b, Math.min(1, rest / tram.lengths[i]));
      tram.group.position.set(p[0], p[1], 0);
      tram.group.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]) + (forward ? 0 : Math.PI);
      tram.group.visible = !(eye && Math.hypot(p[0] - eye[0], p[1] - eye[1]) < 30); // nunca em cima da câmera da foto
    }
  }

  const camera = new THREE.Camera();
  const model = new THREE.Matrix4().makeTranslation(merc.x, merc.y, 0).scale(new THREE.Vector3(scale, -scale, scale));
  let renderer, walker; // walker: o modo caminhar desenha a própria cena no lugar desta
  map.addLayer({
    id: "cidade3d", type: "custom", renderingMode: "3d",
    onAdd(_, gl) {
      if (!gl.getContextAttributes()) return; // contexto gráfico perdido: o app avisa para recarregar
      renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
      renderer.autoClear = false;
      if (location.search.includes("debug")) window.__odyssey = { renderer }; // só para as medidas de desempenho
      renderer.shadowMap.type = THREE.PCFShadowMap;
    },
    render(_, args) {
      if (!renderer) return;
      if (walker) return walker(renderer, map);
      renderer.setViewport(0, 0, renderer.domElement.width, renderer.domElement.height);
      camera.projectionMatrix.fromArray(args.defaultProjectionData.mainMatrix).multiply(model);
      renderer.resetState();
      drive(moving ? performance.now() / 1000 : 0);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = shadowsDue;
      shadowsDue = false;
      renderer.render(scene, camera);
      renderer.shadowMap.enabled = false;
      // ~15 quadros por segundo bastam para bondes vistos de longe
      if (moving && !pending && map.getZoom() > 15.8 && !document.hidden)
        pending = setTimeout(() => { pending = 0; map.triggerRepaint(); }, 66);
    },
  });

  const batches = [batch, ...hidden.values()];
  const all = [...new Set(batches.flatMap((b) => [...b.parts.keys()]))];
  return {
    context: { blocks, landmarks, streets, local, ringOf },
    walk(draw) { walker = draw; map.triggerRepaint(); },
    setVisible: (on) => map.setLayoutProperty("cidade3d", "visibility", on ? "visible" : "none"),
    setOpacity(value) { // para comparar com hoje
      for (const material of all) Object.assign(material, { transparent: value < 1, opacity: value });
      map.triggerRepaint();
    },
    setView(id, at) { // ao olhar por uma foto, esconde o que o fotógrafo não tinha na frente
      const k = zones.findIndex((z) => z.id === id);
      const bit = k < 0 ? 0 : 1 << k;
      for (const { mask, group } of groups) group.visible = !(id && mask & bit);
      eye = at && local(at);
      shadowsDue = true; // casas escondidas não podem deixar sombra
      map.triggerRepaint();
    },
    triangles: batches.flatMap((b) => [...b.parts.values()]).reduce((sum, part) => sum + part.p.length / 9, 0),
  };
}
