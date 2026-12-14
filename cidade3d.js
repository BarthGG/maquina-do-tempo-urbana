// Prédios de 1930 em 3D com textura (three.js sobre o MapLibre).
// Tudo aqui é TÍPICO da época: fachadas, janelas, telhados e alturas foram desenhados, não copiados de cada prédio.
// Só o contorno vem do mapa SARA (ou do OpenStreetMap, nos prédios que ainda existem).
import * as THREE from "https://unpkg.com/three@0.169.0/build/three.module.min.js";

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
export const floorsOf = (id) => 2 + (hash(id) % 3);

// Marcos que já existiam em 1930 e ainda existem: contorno do OpenStreetMap, volume e alturas desenhados.
const LANDMARKS = [
  { osm: "osm-way-191607150", height: heightOf(12), style: "martinelli", note: "Em 1930 tinha 12 andares; chegou a 30 em 1934" },
  { osm: "osm-way-329385698", height: 50, style: "civic" },
  { osm: "osm-way-425456141", height: 33, style: "civic" },
  { osm: "osm-way-425456078", height: 16, style: "civic" },
  { osm: "osm-way-46927931", height: 21, style: "tower" },
  { osm: "osm-way-75531452", height: 21, style: "civic" },
  { osm: "osm-way-75531453", height: 20, style: "civic" },
  { osm: "osm-way-8093737", name: "Catedral da Sé (em obras)", height: 17, style: "works", roof: null },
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
export function prepare1930(sara, elements) {
  const landmarks = LANDMARKS.map((mark) => {
    const found = elements.features.find((f) => f.properties.id === mark.osm);
    if (!found) return null;
    return { type: "Feature", geometry: found.geometry, mark, properties: {
      name: mark.name ?? found.properties.name, height: mark.height, note: mark.note,
      footprint_seal: "Inferido", height_seal: "Típico",
      source: "Contorno atual do OpenStreetMap (ODbL); volume, fachada e altura desenhados" } };
  }).filter(Boolean);
  const blocks = sara.features.filter((f) => {
    const ring = f.geometry.coordinates[0].slice(1);
    const centre = [0, 1].map((k) => ring.reduce((sum, p) => sum + p[k], 0) / ring.length);
    return !landmarks.some((l) => inside(centre, l.geometry.coordinates[0]));
  });
  for (const f of blocks) {
    const p = f.properties;
    p.floors = p.hand ? 3 : floorsOf(p.id);
    p.height = heightOf(p.floors);
  }
  return { blocks, landmarks, collection: { type: "FeatureCollection", features: [...blocks, ...landmarks] } };
}

function paint(width, height, draw) {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  draw(canvas.getContext("2d"));
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// reboco com manchas leves, para a parede não ficar chapada
function plaster(g, w, h, color) {
  g.fillStyle = color;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) {
    const n = hash(color + i);
    g.fillStyle = i % 2 ? "rgba(255,255,255,.07)" : "rgba(60,40,20,.06)";
    g.fillRect(n % w, (n >>> 8) % h, 2 + (n % 5), 1 + (n % 3));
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
  g.fillStyle = "#2f3d46";
  g.fill();
  g.lineWidth = 6;
  g.strokeStyle = "#f4ecd8";
  g.stroke();
  g.fillStyle = "#f4ecd8";
  g.fillRect(x + w / 2 - 1.5, y + (arched ? 4 : 0), 3, h - 4);
  g.fillRect(x, y + h * 0.45, w, 3);
  g.fillStyle = "rgba(200,225,235,.18)";
  g.fillRect(x + 3, y + h * 0.5, w / 2 - 6, h * 0.45);
}

const UPPER = [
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
  for (let y = 0; y < 128; y += 16) {
    g.fillStyle = "rgba(60,20,10,.28)";
    g.fillRect(0, y, 128, 3);
    for (let x = (y / 16) % 2 ? 6 : 0; x < 128; x += 12) g.fillRect(x, y, 2, 16);
  }
});

// miolo das quadras visto de cima: telhados de lotes diferentes, cada um com sua cumeeira
const ROOFTOPS = paint(512, 512, (g) => {
  const colors = ["#a9603f", "#b5714c", "#96503a", "#c08a62", "#8f8a80", "#b9ad97", "#7d5a48"];
  for (let y = 0, row = 0; y < 512; row++) {
    const h = row === 7 || y > 420 ? 512 - y : 56 + (hash("r" + row) % 40);
    for (let x = 0, col = 0; x < 512; col++) {
      let w = 48 + (hash(`c${row}:${col}`) % 80);
      if (512 - x - w < 48) w = 512 - x;
      const n = hash(`t${row}:${col}`);
      g.fillStyle = colors[n % colors.length];
      g.fillRect(x, y, w, h);
      g.fillStyle = "rgba(40,15,5,.22)"; // água do telhado na sombra
      if (n & 8) g.fillRect(x, y + h / 2, w, h / 2); else g.fillRect(x + w / 2, y, w / 2, h);
      g.fillStyle = "rgba(255,235,205,.55)";
      if (n & 8) g.fillRect(x, y + h / 2 - 1, w, 2); else g.fillRect(x + w / 2 - 1, y, 2, h);
      g.strokeStyle = "rgba(240,228,200,.8)";
      g.lineWidth = 3;
      g.strokeRect(x, y, w, h);
      if (n % 3 === 0) { g.fillStyle = "#5d4636"; g.fillRect(x + 8, y + 8, 8, 10); } // chaminé ou claraboia
      x += w;
    }
    y += h;
  }
});

function materials() {
  const lambert = (map) => new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide });
  return {
    upper: UPPER.map((s) => lambert(upperTexture(s))),
    shop: SHOPS.map((s) => lambert(shopTexture(s))),
    rooftops: lambert(ROOFTOPS),
    plain: lambert(PLAIN),
    cornice: lambert(CORNICE),
    stone: lambert(STONE),
    civic: lambert(stoneWindow("#d9c9a4", false)),
    church: lambert(stoneWindow("#cdbf9f", true)),
    martinelli: lambert(stoneWindow("#d8a594", false)),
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
}

// acumula triângulos por material: poucas chamadas de desenho para a cidade inteira
class Batch {
  constructor() { this.parts = new Map(); }
  push(material, positions, uvs) {
    if (!this.parts.has(material)) this.parts.set(material, { p: [], u: [] });
    const part = this.parts.get(material);
    part.p.push(...positions);
    part.u.push(...uvs);
  }
  // parede vertical entre a e b, de z0 a z1; u em vãos, v em andares
  wall(material, a, b, z0, z1, u, v) {
    this.push(material,
      [a[0], a[1], z0, b[0], b[1], z0, b[0], b[1], z1, a[0], a[1], z0, b[0], b[1], z1, a[0], a[1], z1],
      [0, 0, u, 0, u, v, 0, 0, u, v, 0, v]);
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

// casario comum: térreo com lojas, andares com janelas, platibanda de altura variada e telhado
function house(batch, m, ring, id, floors) {
  const top = heightOf(floors);
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 2) {
      batch.wall(m.plain, a, b, 0, top + 0.6, 1, 1);
      return;
    }
    const bays = Math.max(1, Math.round(length / BAY));
    // cada trecho de 2 a 4 vãos é uma fachada diferente, como lotes vizinhos
    for (let done = 0, part = 0; done < bays; part++) {
      const n = hash(`${id}:${i}:${part}`);
      const count = Math.min(bays - done, 2 + (n % 3));
      const p = lerp(a, b, done / bays);
      const q = lerp(a, b, (done + count) / bays);
      const parapet = 0.5 + ((n >>> 4) % 4) * 0.35;
      batch.wall(m.shop[(n >>> 8) % m.shop.length], p, q, 0, GROUND, count, 1);
      batch.wall(m.upper[(n >>> 12) % m.upper.length], p, q, GROUND, top, count, floors - 1);
      batch.wall(m.cornice, p, q, top, top + parapet, (length * count) / bays / 2, 1);
      done += count;
    }
  });
  batch.cap(m.rooftops, ring, top + 0.35, 48);
}

// volume de um marco: paredes de um só estilo, coroamento e cobertura (roof: null = obra sem telhado)
function block(batch, m, ring, { height, style, roof = "lead" }) {
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 1.5) batch.wall(m.plain, a, b, 0, height, 1, 1);
    else {
      batch.wall(m.stone, a, b, 0, GROUND, Math.max(1, Math.round(length / 6)), 1);
      batch.wall(m[style], a, b, GROUND, height, Math.max(1, Math.round(length / BAY)),
        Math.max(1, Math.round((height - GROUND) / FLOOR)));
    }
    if (roof !== null) batch.wall(m.cornice, a, b, height, height + 1, length / 2, 1);
  });
  if (roof !== null) batch.cap(m[roof], ring, height + 0.4, 4);
}

// torres nos cantos da fachada voltada para "front"
function towers(batch, m, ring, front, count, height) {
  const centre = [0, 1].map((k) => ring.reduce((sum, p) => sum + p[k], 0) / ring.length);
  const length = Math.hypot(front[0] - centre[0], front[1] - centre[1]);
  const d = [(front[0] - centre[0]) / length, (front[1] - centre[1]) / length];
  const side = [-d[1], d[0]];
  const along = (p, axis) => (p[0] - centre[0]) * axis[0] + (p[1] - centre[1]) * axis[1];
  const half = 2.6;
  const deep = Math.max(...ring.map((p) => along(p, d))) - half;
  const sides = ring.map((p) => along(p, side));
  const offsets = count === 2 ? [Math.min(...sides) + half, Math.max(...sides) - half] : [Math.max(...sides) - half];
  for (const s of offsets) {
    const c = [centre[0] + d[0] * deep + side[0] * s, centre[1] + d[1] * deep + side[1] * s];
    const square = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [c[0] + i * half, c[1] + j * half]);
    block(batch, m, square, { height: height + 11, style: "tower", roof: "lead" });
    pyramid(batch, m.lead, c, half + 0.3, height + 12, height + 19);
  }
}

function pyramid(batch, material, [cx, cy], half, z0, z1) {
  const c = [[cx - half, cy - half], [cx + half, cy - half], [cx + half, cy + half], [cx - half, cy + half]];
  c.forEach((a, i) => {
    const b = c[(i + 1) % 4];
    batch.push(material, [a[0], a[1], z0, b[0], b[1], z0, cx, cy, z1], [0, 0, 2, 0, 1, 2]);
  });
}

/**
 * Cria a camada 3D a partir do resultado de prepare1930.
 * Devolve { setVisible(bool) }.
 */
export function createCity(map, { blocks, landmarks }) {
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
  for (const f of blocks) {
    const id = f.properties.id;
    const ring = ringOf(f.geometry.coordinates[0]);
    const straight = simplify([...ring, ring[0]], 1.6).slice(0, -1);
    house(batch, m, straight.length >= 3 ? straight : ring, id, f.properties.floors);
  }
  for (const { geometry, mark } of landmarks) {
    const ring = ringOf(geometry.coordinates[0]);
    block(batch, m, ring, mark);
    if (mark.towers) towers(batch, m, ring, local(mark.front), mark.towers, mark.height);
  }

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#fff6e4", "#9a7f62", 2.1));
  const sun = new THREE.DirectionalLight("#ffe9c4", 1.5);
  sun.position.set(-0.6, -0.8, 0.9);
  scene.add(sun);
  scene.add(...batch.meshes());

  const camera = new THREE.Camera();
  const model = new THREE.Matrix4().makeTranslation(merc.x, merc.y, 0).scale(new THREE.Vector3(scale, -scale, scale));
  let renderer;
  map.addLayer({
    id: "cidade3d", type: "custom", renderingMode: "3d",
    onAdd(_, gl) {
      renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
      renderer.autoClear = false;
    },
    render(_, args) {
      camera.projectionMatrix.fromArray(args.defaultProjectionData.mainMatrix).multiply(model);
      renderer.resetState();
      renderer.render(scene, camera);
    },
  });

  return { setVisible: (on) => map.setLayoutProperty("cidade3d", "visibility", on ? "visible" : "none") };
}
