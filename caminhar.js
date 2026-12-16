// Modo caminhar: a Rua 15 de Novembro na altura dos olhos, com céu, sombras, relevo, gente, bondes e som.
// Só o traçado das quadras e da rua vem de mapas. Fachadas, pessoas, veículos, céu, letreiros e sons são TÍPICOS.
import * as THREE from "three";
// mesma versão do import em app.js, senão o navegador carrega o módulo duas vezes
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { std, Batch, materials, house, block, features, towers, ledge, paint, plaster, hash, heightOf, UPPER } from "./cidade3d.js?v=38";

// trecho-piloto: ~50 m da Rua 15, calçada e fachadas do lado esquerdo, refeitos com o kit do Blender
const PILOT = { s: 150, half: 25 };
const CULL = 100, RANGE = 80; // além disso (em metros ao longo da rua) bondes e veículos somem, e a gente nem entra na malha instanciada
const GROUND = 4.2; // pé-direito do térreo (o mesmo de cidade3d.js)

/** Carrega modelos/kit-1930.glb (blender/build_kit.py) e agrupa as peças: nome -> [{ material, geometry }]. Sem o arquivo, devolve null e vale o desenho procedural. */
export async function loadKit() {
  if (new URLSearchParams(location.search).has("sem-kit")) return null;
  try {
    const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
    const gltf = await new GLTFLoader().loadAsync("./modelos/kit-1930.glb?v=3");
    const kit = new Map();
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      const [piece, material] = o.name.split("__");
      if (!kit.has(piece)) kit.set(piece, []);
      kit.get(piece).push({ material, geometry: o.geometry });
    });
    return kit;
  } catch (error) {
    console.warn("kit de modelos indisponível; usando as peças procedurais", error);
    return null;
  }
}

// relevo de reboco: mapa de normais tileável a partir de ruído de valor (nada de arquivo)
function plasterNormal(size = 128, strength = 1.6) {
  const height = new Float32Array(size * size);
  for (const [cells, weight] of [[4, 1], [8, 0.6], [16, 0.35], [32, 0.2], [64, 0.12]]) {
    const grid = Array.from({ length: cells * cells }, (_, i) => (hash(`relevo:${cells}:${i}`) % 1000) / 1000), smooth = (t) => t * t * (3 - 2 * t);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells, fy = (y / size) * cells, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = smooth(fx - x0), ty = smooth(fy - y0);
      const v = (i, j) => grid[(j % cells) * cells + (i % cells)];
      height[y * size + x] += weight * ((v(x0, y0) * (1 - tx) + v(x0 + 1, y0) * tx) * (1 - ty) + (v(x0, y0 + 1) * (1 - tx) + v(x0 + 1, y0 + 1) * tx) * ty);
    }
  }
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d"), image = g.createImageData(size, size), at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength, n = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    image.data.set([(-dx / n * 0.5 + 0.5) * 255, (dy / n * 0.5 + 0.5) * 255, (1 / n * 0.5 + 0.5) * 255, 255], i);
  }
  g.putImageData(image, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}
// escorrido de sujeira sob as janelas
const streak = (variant) => paint(64, 128, (g) => {
  for (let i = 0; i < 5; i++) {
    const n = hash(`escorrido:${variant}:${i}`), x = 8 + (n % 48), len = 50 + ((n >>> 8) % 70), run = g.createLinearGradient(0, 0, 0, len);
    run.addColorStop(0, "rgba(50,38,26,.42)");
    run.addColorStop(1, "rgba(50,38,26,0)");
    g.fillStyle = run;
    g.fillRect(x, 0, 3 + ((n >>> 16) % 5), len);
  }
});

const EYE = 1.68, SPEED = 2.2, REACH = 130;
// 3 de maio, 14h30: sol a noroeste, 36° de altura (hemisfério sul)
const SUN = new THREE.Vector3(-0.592, 0.552, 0.588);
const HAZE = "#e6dac0";
const SIGNS = ["CAFÉ", "CHAPÉOS", "PHARMACIA", "ALFAIATE", "CALÇADOS", "LIVRARIA", "CHARUTARIA", "RELOJOARIA"];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const plus = (p, d, k) => [p[0] + d[0] * k, p[1] + d[1] * k];

/** Linha em metros: posição, direção e lado esquerdo a "s" metros do começo. */
function polyline(points) {
  const lengths = points.slice(1).map((p, i) => Math.hypot(...sub(p, points[i])));
  const total = lengths.reduce((a, b) => a + b, 0);
  return {
    total,
    at(s) {
      let i = 0, rest = clamp(s, 0, total);
      while (i < lengths.length - 1 && rest > lengths[i]) rest -= lengths[i++];
      const dir = sub(points[i + 1], points[i]).map((v) => v / lengths[i]);
      return { p: plus(points[i], dir, rest), dir, left: [-dir[1], dir[0]] };
    },
    distance(q) {
      return Math.min(...lengths.map((length, i) => {
        const dir = sub(points[i + 1], points[i]).map((v) => v / length), d = sub(q, points[i]);
        const t = clamp(d[0] * dir[0] + d[1] * dir[1], 0, length);
        return Math.hypot(...sub(q, plus(points[i], dir, t)));
      }));
    },
  };
}

// distância de p, na direção d, até a primeira parede
function ray(p, d, edges, max) {
  let nearest = max;
  for (const [a, b] of edges) {
    const e = sub(b, a), den = d[0] * e[1] - d[1] * e[0];
    if (Math.abs(den) < 1e-9) continue;
    const w = sub(a, p), t = (w[0] * e[1] - w[1] * e[0]) / den, u = (w[0] * d[1] - w[1] * d[0]) / den;
    if (t > 0 && t < nearest && u >= 0 && u <= 1) nearest = t;
  }
  return nearest;
}

const cobbles = (joint, stones, size) => paint(512, 512, (g) => {
  g.fillStyle = joint;
  g.fillRect(0, 0, 512, 512);
  for (let y = 0, row = 0; y < 512; y += size, row++)
    for (let x = row % 2 ? -size / 2 : 0, k = 0; x < 512; x += size, k++) {
      const n = hash(`${joint}:${row}:${(k + 16) % (512 / size)}`);
      g.fillStyle = stones[n % stones.length];
      g.beginPath();
      g.roundRect(x + 2, y + 2, size - 4, size - 4, size / 4);
      g.fill();
      g.fillStyle = `rgba(${(n >>> 4) % 3 ? "255,245,225" : "20,15,10"},${0.04 + ((n >>> 8) % 9) / 100})`; // cada pedra com seu desgaste
      g.fill();
      g.fillStyle = "rgba(255,248,230,.10)"; // luz batendo no alto da pedra
      g.beginPath();
      g.roundRect(x + 5, y + 4, size - 14, size / 3, size / 8);
      g.fill();
    }
  for (let i = 0; i < 260; i++) { // terra e limo nas juntas
    const n = hash(`${joint}:sujeira:${i}`);
    g.fillStyle = `rgba(${n % 2 ? "40,36,22" : "30,26,20"},.22)`;
    g.fillRect(n % 512, (n >>> 9) % 512, 2 + (n >>> 20) % 3, 2);
  }
});

// manchas e poças soltas no chão, com a borda irregular
const blotch = (name, draw) => paint(128, 128, (g) => {
  const at = (i) => hash(`${name}:${i}`);
  draw(g, at);
});
const stain = blotch("mancha", (g, at) => {
  for (let i = 0; i < 9; i++) {
    const x = 36 + at(i) % 56, y = 36 + (at(i + 20) % 56), r = 14 + at(i + 40) % 24;
    const fade = g.createRadialGradient(x, y, 1, x, y, r);
    fade.addColorStop(0, "rgba(34,26,18,.30)");
    fade.addColorStop(1, "rgba(34,26,18,0)");
    g.fillStyle = fade;
    g.fillRect(0, 0, 128, 128);
  }
});
const puddle = blotch("poca", (g, at) => {
  g.save();
  g.translate(64, 64);
  g.beginPath();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2, r = 46 + (at(i) % 12);
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.52);
  }
  g.closePath();
  const sky = g.createLinearGradient(0, -30, 0, 30);
  sky.addColorStop(0, "rgba(128,158,188,.62)"); // reflexo do céu
  sky.addColorStop(1, "rgba(160,184,208,.48)");
  g.fillStyle = sky;
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = "rgba(40,32,24,.42)"; // borda molhada
  g.stroke();
  g.strokeStyle = "rgba(255,255,255,.32)";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(-22, -9);
  g.quadraticCurveTo(0, -14, 24, -8);
  g.stroke();
  g.restore();
});
// sombra de contato: escurece o piso junto às paredes e ao meio-fio
const contact = paint(8, 64, (g) => {
  const fade = g.createLinearGradient(0, 0, 0, 64);
  fade.addColorStop(0, "rgba(28,22,16,.50)");
  fade.addColorStop(0.35, "rgba(28,22,16,.22)");
  fade.addColorStop(1, "rgba(28,22,16,0)");
  g.fillStyle = fade;
  g.fillRect(0, 0, 8, 64);
});
for (const map of [stain, puddle, contact]) map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;

const sign = (word, i) => std({ map: paint(512, 96, (g) => {
  plaster(g, 512, 96, ["#2f3d34", "#4a2a22", "#23344a", "#e8ddc0"][i % 4]);
  g.strokeStyle = g.fillStyle = i % 4 === 3 ? "#4a2a22" : "#e9cf8a";
  g.lineWidth = 6;
  g.strokeRect(8, 8, 496, 80);
  g.font = "600 56px Georgia, serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(word, 256, 52, 470);
}), side: THREE.DoubleSide });

const sky = (forEnvironment = false, linear = forEnvironment) => new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, defines: { ...(forEnvironment ? { ENV: 1 } : {}), ...(linear ? { LINEAR: 1 } : {}) },
  uniforms: { sun: { value: SUN }, haze: { value: new THREE.Color(HAZE).convertLinearToSRGB() }, time: { value: 0 } },
  vertexShader: `varying vec3 ray;
    void main() { ray = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform vec3 sun, haze; uniform float time; varying vec3 ray;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }
    void main() {
      vec3 d = normalize(ray);
      vec3 color = mix(haze, vec3(0.42, 0.60, 0.82), pow(clamp(d.z, 0.0, 1.0), 0.45));
      if (d.z > 0.0) {
        vec2 p = d.xy / (d.z + 0.12) * 1.6 + vec2(time * 0.004, 0.0);
        float v = 0.0, a = 0.5;
        for (int k = 0; k < 5; k++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; }
        float cloud = smoothstep(0.48, 0.78, v) * smoothstep(0.02, 0.2, d.z);
        color = mix(color, mix(vec3(0.99, 0.95, 0.86), vec3(0.78, 0.77, 0.78), smoothstep(0.62, 0.9, v)), cloud);
      }
      float s = max(dot(d, normalize(sun)), 0.0);
      color += vec3(1.0, 0.85, 0.55) * (pow(s, 900.0) * 1.2 + pow(s, 12.0) * 0.22);
      #ifdef ENV
      gl_FragColor = vec4(pow(max(color - vec3(1.0, 0.85, 0.55) * pow(s, 900.0) * 1.2, 0.0), vec3(2.2)), 1.0); // reflexo: céu linear, sem o disco do sol (a luz do sol já vem da lâmpada)
      #elif defined(LINEAR)
      gl_FragColor = vec4(pow(color, vec3(2.2)), 1.0); // o compositor aplica tom e sRGB no fim
      #else
      gl_FragColor = vec4(color, 1.0);
      #endif
    }`,
}));

// sólido de revolução livre: anéis elípticos [rx, ry] ao longo de uma linha de pontos, com as pontas fechadas.
// Serve para corpo, pescoço, pernas e braços, sempre mais naturais que cilindros.
function loft(points, radii, sides = 10) {
  const line = points.map((p) => new THREE.Vector3(...p)), position = [], uv = [], index = [];
  line.forEach((p, i) => {
    const t = line[Math.min(i + 1, line.length - 1)].clone().sub(line[Math.max(i - 1, 0)]).normalize();
    const up = Math.abs(t.z) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    const n = up.cross(t).normalize(), b = t.clone().cross(n), [rx, ry] = radii[i];
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      position.push(p.x + n.x * Math.cos(a) * rx + b.x * Math.sin(a) * ry, p.y + n.y * Math.cos(a) * rx + b.y * Math.sin(a) * ry, p.z + n.z * Math.cos(a) * rx + b.z * Math.sin(a) * ry);
      uv.push(j / sides, i / (line.length - 1));
    }
  });
  const ring = sides + 1;
  for (let i = 0; i < line.length - 1; i++)
    for (let j = 0; j < sides; j++) {
      const a = i * ring + j, d = a + ring;
      index.push(a, a + 1, d, a + 1, d + 1, d);
    }
  for (const [i, flip] of [[0, true], [line.length - 1, false]]) { // tampas
    const centre = position.length / 3;
    position.push(line[i].x, line[i].y, line[i].z);
    uv.push(0.5, i ? 1 : 0);
    for (let j = 0; j < sides; j++) index.push(centre, ...(flip ? [i * ring + j + 1, i * ring + j] : [i * ring + j, i * ring + j + 1]));
  }
  const shape = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(position, 3))
    .setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)).setIndex(index);
  shape.computeVertexNormals(); // devolve nada: por isso a forma fica numa variável
  return shape;
}

// junta várias formas numa só, para cada parte do corpo ser uma malha
function fuse(...shapes) {
  const flat = shapes.map((shape) => (shape.index ? shape.toNonIndexed() : shape));
  const joined = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "uv"])
    joined.setAttribute(name, new THREE.Float32BufferAttribute(flat.flatMap((shape) => [...shape.attributes[name].array]), name === "uv" ? 2 : 3));
  return joined;
}

// figura de 1930 com o peso nos pés, x para a frente e z para cima
function figureParts() {
  const lathe = (profile, depth = 0.68) => new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), 14)
    .rotateX(Math.PI / 2).scale(depth, 1, 1);
  const rod = (top, bottom, length, x, y, z, lean = 0) =>
    new THREE.CylinderGeometry(top, bottom, length, 9).rotateX(Math.PI / 2).translate(0, 0, -length / 2).rotateY(-lean).translate(x, y, z);
  const box = (sx, sy, sz, x, y, z) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);
  const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 14, 10).scale(sx, sy, sz).translate(x, y, z);
  return {
    // perna e braço nascem na junta (origem), para balançar
    leg: fuse(loft([[0, 0, 0], [0.012, 0, -0.43], [-0.005, 0, -0.8]], [[0.088, 0.09], [0.062, 0.062], [0.046, 0.05]]), box(0.23, 0.095, 0.07, 0.055, 0, -0.825)),
    arm: fuse(ball(0.058, 0, 0, 0), loft([[0, 0, 0], [0.012, 0, -0.28], [0.095, 0, -0.52]], [[0.054, 0.054], [0.042, 0.042], [0.034, 0.034]], 8)),
    hand: ball(0.036, 0.104, 0, -0.575, 1, 0.75, 1.35),
    coat: loft([[0, 0, 0.74], [0, 0, 0.92], [0, 0, 1.1], [0, 0, 1.3], [0, 0, 1.43], [0, 0, 1.51]], [[0.215, 0.15], [0.2, 0.14], [0.17, 0.125], [0.195, 0.135], [0.225, 0.125], [0.11, 0.09]], 14),
    skirt: lathe([[0, 0.34], [0.245, 0.34], [0.215, 0.6], [0.16, 0.9], [0.13, 1.06], [0, 1.06]], 0.82),
    head: fuse(rod(0.05, 0.055, 0.1, 0, 0, 1.6), ball(0.105, 0.005, 0, 1.655, 0.95, 0.88, 1.12), box(0.04, 0.026, 0.045, 0.105, 0, 1.645),
      ball(0.022, 0, 0.096, 1.65, 0.7, 0.5, 1.2), ball(0.022, 0, -0.096, 1.65, 0.7, 0.5, 1.2)),
    face: fuse(box(0.012, 0.024, 0.014, 0.1, 0.032, 1.675), box(0.012, 0.024, 0.014, 0.1, -0.032, 1.675),
      box(0.012, 0.04, 0.008, 0.099, 0.032, 1.698), box(0.012, 0.04, 0.008, 0.099, -0.032, 1.698), box(0.012, 0.042, 0.01, 0.097, 0, 1.6)),
    hair: new THREE.SphereGeometry(0.113, 14, 10).scale(0.95, 0.92, 1.1).translate(-0.02, 0, 1.668),
    shirt: fuse(box(0.01, 0.07, 0.14, 0.146, 0, 1.395), box(0.06, 0.1, 0.035, 0.06, 0, 1.51)),
    tie: box(0.01, 0.022, 0.16, 0.154, 0, 1.385),
    boater: lathe([[0, 1.73], [0.18, 1.73], [0.18, 1.742], [0.1, 1.745], [0.098, 1.835], [0, 1.835]], 1), // palheta: copa baixa de topo chato, aba reta
    hat: fuse(lathe([[0, 1.73], [0.175, 1.73], [0.178, 1.742], [0.107, 1.748], [0.092, 1.845], [0.06, 1.868], [0, 1.862]], 1)),
    band: new THREE.CylinderGeometry(0.106, 0.109, 0.028, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, 1.762),
    cloche: lathe([[0.15, 1.655], [0.128, 1.7], [0.118, 1.78], [0.075, 1.835], [0, 1.85]], 1),
    case: fuse(box(0.3, 0.075, 0.22, 0.08, 0, -0.76), box(0.09, 0.02, 0.035, 0.08, 0, -0.635)),
  };
}

const COATS = ["#2e2b2a", "#3b332d", "#4a4036", "#565049", "#6a6055", "#d9d1bd", "#5a3b33", "#35404a"];

// vitrine com o interior e a mercadoria de cada letreiro (mesma ordem de SIGNS). Ilustração.
const shopfront = (kind, door) => paint(256, 384, (g) => {
  const n = (i) => hash(`${kind}:${door}:${i}`);
  const fill = (color, x, y, w, h) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
  const disc = (color, x, y, r, squash = 1) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, r, r * squash, 0, 0, Math.PI * 2); g.fill(); };
  // objetos com volume: luz vinda da esquerda, sombra à direita e sombra de contato na prateleira
  const solid = (color, x, y, w, h) => {
    fill(color, x, y, w, h);
    const s = g.createLinearGradient(x, 0, x + w, 0);
    s.addColorStop(0, "rgba(255,255,255,.34)"); s.addColorStop(0.45, "rgba(255,255,255,0)"); s.addColorStop(1, "rgba(0,0,0,.4)");
    g.fillStyle = s; g.fillRect(x, y, w, h);
  };
  const ball = (color, x, y, r, squash = 1) => {
    disc(color, x, y, r, squash);
    g.save(); g.translate(x, y); g.scale(1, squash);
    const s = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
    s.addColorStop(0, "rgba(255,255,255,.5)"); s.addColorStop(0.5, "rgba(255,255,255,0)"); s.addColorStop(1, "rgba(0,0,0,.42)");
    g.fillStyle = s; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.restore();
  };
  const crown = (color, x, y, w, h) => { // copa de feltro amassada no meio (fedora), mais larga embaixo
    g.save(); g.beginPath(); g.moveTo(x - w / 2, y); g.lineTo(x - w * 0.4, y - h); g.quadraticCurveTo(x, y - h - 7, x + w * 0.4, y - h); g.lineTo(x + w / 2, y); g.closePath();
    g.fillStyle = color; g.fill(); g.clip();
    const s = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
    s.addColorStop(0, "rgba(255,255,255,.34)"); s.addColorStop(0.45, "rgba(255,255,255,0)"); s.addColorStop(1, "rgba(0,0,0,.4)");
    g.fillStyle = s; g.fillRect(x - w / 2, y - h - 10, w, h + 10);
    disc("rgba(0,0,0,.38)", x, y - h + 1, w * 0.26, 0.16); g.restore();
  };
  const shadow = (x, y, r) => disc("rgba(20,10,0,.38)", x + 3, y, r, 0.16);
  const light = g.createLinearGradient(0, 0, 0, 384);
  light.addColorStop(0, "#e8c88a");
  light.addColorStop(1, "#8a6238");
  fill(light, 0, 0, 256, 384);
  disc("rgba(255,240,190,.75)", 128, 40, 26, 0.6); // lustre
  fill("#2a221b", 126, 0, 4, 34);
  for (const y of [120, 196, 272]) fill("#5b3d24", 8, y, 240, 8); // prateleiras
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 6; i++) {
      const x = 24 + i * 42, y = 120 + row * 76, c = ["#7a2f28", "#2f5c49", "#23344a", "#b08a3a", "#e8ddc0", "#2b2521"][n(row * 9 + i) % 6];
      shadow(x, y, kind === 1 ? 21 : 17);
      if (kind === 0) { solid("#f2ead8", x - 9, y - 20, 18, 20); ball("#4a2a18", x, y - 20, 9, 0.35); if (i % 2) { solid("#2f5c49", x + 12, y - 44, 10, 44); ball("#2f5c49", x + 17, y - 44, 5, 0.5); } }
      else if (kind === 1) { const felt = ["#2b2521", "#3a3430", "#5a4a3a", "#8a7a66", "#e8ddc0", "#4a4a48"][n(row * 9 + i) % 6]; // feltro sóbrio, sem cores vivas (Típico)
        disc("#1b1713", x, y - 5, 23, 0.3); ball(felt, x, y - 4, 21, 0.28); crown(felt, x, y - 5, 20, 17); fill("#1c1a18", x - 9, y - 12, 18, 5); } // fedora de copa amassada e aba larga: sem cartola (anacrônica em 1930)
      else if (kind === 2) { solid(c, x - 10, y - 38, 20, 38); ball(c, x, y - 38, 10, 0.5); solid("#f4ecd8", x - 8, y - 24, 16, 12); solid("#2a221b", x - 4, y - 50, 8, 12); }
      else if (kind === 3) { // rolos de tecido em pé e peças dobradas
        if (i % 2) for (let f = 0; f < 4; f++) solid(["#23344a", "#5a2f2a", "#cfc6ae", "#2e2b2a"][n(i + f + row) % 4], x - 17, y - 8 * (f + 1), 34, 8);
        else { solid(c, x - 11, y - 38, 22, 38); fill("rgba(255,255,255,.14)", x - 11, y - 28, 22, 3); fill("rgba(255,255,255,.14)", x - 11, y - 16, 22, 3); ball("#d9cfb4", x, y - 38, 11, 0.4); ball(c, x, y - 38, 5, 0.4); }
      }
      else if (kind === 4) { ball("#2b1d14", x - 3, y - 7, 17, 0.45); solid("#4a3020", x - 14, y - 20, 13, 13); ball("#7a5a3a", x - 7, y - 20, 6, 0.4); }
      else if (kind === 5) for (let b = 0; b < 4; b++) solid(["#7a2f28", "#2f5c49", "#23344a", "#b08a3a"][n(i * 4 + b + row) % 4], x - 18 + b * 10, y - 34 - (n(b + i) % 18), 9, 34 + (n(b + i) % 18));
      else if (kind === 6) { solid("#8a5a30", x - 17, y - 24, 34, 24); solid(c, x - 13, y - 19, 26, 9); fill("rgba(0,0,0,.3)", x - 17, y - 24, 34, 2); }
      else { ball("#8a6b35", x, y - 22, 18); ball("#f4ecd8", x, y - 22, 14); fill("#222", x - 1, y - 32, 2, 11); fill("#222", x, y - 23, 8, 2); }
    }
  if (door) { // porta aberta, com o balconista atrás do balcão
    fill("#3b2a1c", 0, 0, 40, 384); fill("#3b2a1c", 216, 0, 40, 384);
    ball("#2e2b2a", 128, 236, 30, 0.6); solid("#2e2b2a", 100, 234, 56, 50); solid("#f4ecd8", 120, 226, 16, 34); fill("#5a2a22", 126, 236, 4, 20); // tronco, camisa e gravata
    ball("#b98a68", 128, 207, 15, 1.2); disc("#2a1d14", 128, 196, 15, 0.7); disc("#b98a68", 113, 208, 3.5); disc("#b98a68", 143, 208, 3.5); // cabeça, cabelo, orelhas
    g.lineCap = "round"; g.strokeStyle = "#2e2b2a"; g.lineWidth = 11; // braços apoiados no balcão
    for (const [x1, x2] of [[104, 94], [152, 162]]) { g.beginPath(); g.moveTo(x1, 238); g.lineTo(x2, 268); g.stroke(); ball("#b98a68", x2, 270, 6); }
    fill("#6d4a2b", 46, 278, 164, 106); fill("#8a6238", 46, 270, 164, 10);
    fill("rgba(40,24,10,.35)", 40, 0, 10, 384);
  } else {
    fill("#6d4a2b", 0, 300, 256, 16); // estrado da vitrine
    for (let i = 0; i < 4; i++) { const x = 38 + i * 60; const box = ["#7a2f28", "#2f5c49", "#23344a", "#b08a3a"][n(i) % 4]; shadow(x, 322, 22); solid(box, x - 19, 292, 38, 30); fill("rgba(0,0,0,.28)", x - 19, 292, 38, 5); fill("#d9c48a", x - 3, 292, 6, 30); fill("#f4ecd8", x - 12, 352, 24, 12); }
    g.fillStyle = "rgba(225,240,250,.16)"; // reflexo do vidro
    g.beginPath(); g.moveTo(40, 0); g.lineTo(110, 0); g.lineTo(20, 384); g.lineTo(0, 384); g.lineTo(0, 190); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(200, 0); g.lineTo(222, 0); g.lineTo(130, 384); g.lineTo(108, 384); g.closePath(); g.fill();
    g.strokeStyle = "#4a3020"; g.lineWidth = 10; g.strokeRect(5, 5, 246, 374);
    fill("#4a3020", 124, 0, 8, 300); fill("#4a3020", 0, 78, 256, 8);
  }
});

// relevo de uma fachada virada para a rua: molduras, peitoris, pilastras, cornija, portas e letreiro
function relief(batch, m, trim, signs, shops, { a, b, inward, bays, floors, seed }, place, extra) {
  const length = Math.hypot(...sub(b, a)), along = sub(b, a).map((v) => v / length), out = [-inward[0], -inward[1]];
  const angle = Math.atan2(along[1], along[0]), bay = length / bays, top = heightOf(floors);
  const piece = (material, u, depth, z, width, height) => { // u: metros ao longo da fachada; sai "depth" para a rua
    const [x, y] = plus(plus(a, along, u), out, depth / 2);
    batch.add(material, new THREE.BoxGeometry(width, height, depth).rotateY(angle), x, y, z + height / 2);
  };
  const look = UPPER[(seed >>> 12) % UPPER.length];
  // u: metros ao longo da fachada; away: para a rua; tint: cor das persianas
  const put = place && ((name, u, away, z, tint) => { const [x, y] = plus(plus(a, along, u), out, away); place(name, x, y, angle, z, tint); });
  for (let k = 0; k < bays; k++) {
    const u = (k + 0.5) * bay;
    if (put) { // peças do kit: janelas e sacadas de verdade, e a vitrine num nicho com fundo
      for (let floor = 1; floor < floors; floor++) {
        const base = heightOf(floor);
        put(look.arched ? "janela_arco" : "janela_reta", u, 0, base + 0.62);
        if (look.shutter) put("persianas", u, 0, base + 0.62, look.shutter);
        if (look.balcony) put("sacada", u, 0, base + 0.25);
        const under = (du, away, z) => [...plus(plus(a, along, u + du), out, away), z];
        batch.quad(extra.streaks[k % 2], under(-0.6, 0.04, base + 0.45), under(0.6, 0.04, base + 0.45), under(0.6, 0.04, base - 0.55), under(-0.6, 0.04, base - 0.55));
      }
      // térreo: pilares e verga de parede, e a vitrine recuada 0,5 m, com fundo, laterais, forro e piso
      const [lo, hi, R] = [u - bay / 2, u + bay / 2, 0.5], open = bay / 2 - 0.16, p3 = (du, away, z) => [...plus(plus(a, along, u + du), out, away), z];
      for (const side of [-1, 1]) {
        batch.quad(m.side, p3(side * bay / 2, 0, 0), p3(side * open, 0, 0), p3(side * open, 0, GROUND), p3(side * bay / 2, 0, GROUND), 0.2, 1);
        batch.quad(m.side, p3(side * open, 0, 0.4), p3(side * open, -R, 0.4), p3(side * open, -R, 3.1), p3(side * open, 0, 3.1), 0.2, 1);
      }
      batch.quad(m.side, p3(-open, 0, 3.1), p3(open, 0, 3.1), p3(open, 0, GROUND), p3(-open, 0, GROUND), 1, 0.3);
      batch.quad(m.side, p3(-open, 0, 3.1), p3(open, 0, 3.1), p3(open, -R, 3.1), p3(-open, -R, 3.1), 1, 0.2);
      batch.quad(m.side, p3(-open, 0, 0.4), p3(open, 0, 0.4), p3(open, -R, 0.4), p3(-open, -R, 0.4), 1, 0.2);
      batch.quad(shops[seed % shops.length][k % 3 === 1 ? 1 : 0], p3(-open, -R, 0.4), p3(open, -R, 0.4), p3(open, -R, 3.1), p3(-open, -R, 3.1));
      put("vitrine_moldura", u, 0, 0);
      const door = k % 3 === 1, kind = seed % SIGNS.length;
      batch.quad(extra.glassFront, p3(-open, 0.045, 0.46), p3(open, 0.045, 0.46), p3(open, 0.045, 2.98), p3(-open, 0.045, 2.98));
      if (!door) put("vitrine_" + ["caixas", "chapeus", "frascos", "tecidos", "caixas", "livros", "caixas", "caixas"][kind], u, 0, 0); // mercadoria em volume, na frente do fundo
      put("pilastra", clamp(k * bay, 0.2, length - 0.2), 0, 0);
      if (k === bays - 1) put("pilastra", length - 0.2, 0, 0);
    }
    for (let floor = 1; !put && floor < floors; floor++) {
      const base = heightOf(floor) - 0.0, low = base + 0.6, high = base + 2.82;
      piece(trim, u, 0.2, high, bay * 0.52, 0.16);                        // verga
      piece(trim, u, 0.3, low - 0.14, bay * 0.56, 0.12);                  // peitoril
      for (const side of [-1, 1]) piece(trim, u + side * bay * 0.2, 0.12, low, 0.11, high - low); // ombreiras
      if ((seed >>> 2) % 2 && floor === 1) {                              // frontão sobre o primeiro andar
        const p = (du, z) => [...plus(plus(a, along, u + du), out, 0.18), z];
        batch.tri(trim, p(-bay * 0.28, high + 0.18), p(bay * 0.28, high + 0.18), p(0, high + 0.55));
      }
    }
    const point = (du, away, z) => [...plus(plus(a, along, u + du), out, away), z];
    const half = bay / 2 - 0.16;
    if (!put) {
      piece(trim, k * bay, 0.28, 0, 0.3, heightOf(2) - 0.55);             // pilar entre as lojas
      // vitrine (ou porta) do mesmo ramo do letreiro
      batch.quad(shops[seed % shops.length][k % 3 === 1 ? 1 : 0], point(-half, 0.05, 0.4), point(half, 0.05, 0.4), point(half, 0.05, 3.1), point(-half, 0.05, 3.1));
      piece(trim, u, 0.1, 0.12, half * 2, 0.28);                          // soco
      piece(trim, u, 0.12, 3.1, half * 2, 0.14);                          // travessa
    }
    if (seed % 3) {                                                       // toldo preso sob o letreiro
      const cloth = m.awning[(seed >>> 6) % m.awning.length];
      batch.quad(cloth, point(-half, 0.3, 3.45), point(half, 0.3, 3.45), point(half, 1.3, 2.8), point(-half, 1.3, 2.8), 2, 1);
      batch.quad(cloth, point(-half, 1.3, 2.58), point(half, 1.3, 2.58), point(half, 1.3, 2.8), point(-half, 1.3, 2.8), 2, 0.3);
      for (const side of [-half, half]) {
        batch.tri(cloth, point(side, 0.3, 3.45), point(side, 1.3, 2.8), point(side, 0.3, 2.8));
        piece(m.black, u + side, 1.3, 2.78, 0.035, 0.035);                // braço de ferro até a parede
      }
    }
  }
  for (let k = 0; k <= bays; k += 2) piece(trim, clamp(k * bay, 0.18, length - 0.18), 0.16, 4.3, 0.34, top - 4.3); // pilastras
  ledge(batch, trim, a, b, out, top - 0.3, 0.3, 0.18);
  for (let u = 0.3; u < length; u += 0.75) piece(trim, u, 0.34, top - 0.62, 0.14, 0.3); // mísulas da cornija
  const [p, q] = [plus(plus(a, along, 0.3), out, 0.34), plus(plus(a, along, length - 0.3), out, 0.34)];
  batch.quad(signs[seed % signs.length], [...p, 3.55], [...q, 3.55], [...q, 4.15], [...p, 4.15]);
}

/** Monta a cena da rua. ctx vem de createCity (cidade3d.js). */
export function createWalk({ blocks, landmarks, streets, local, ringOf }, kit = null) {
  const named = streets.features.find((f) => f.properties.name === "Rua Quinze de Novembro");
  const path = polyline(named.geometry.coordinates.flat().map(local));
  const small = matchMedia("(max-width:700px)").matches;
  const m = materials(small ? 2 : 4);
  const batch = new Batch(), trim = m.cornice, signs = SIGNS.map(sign);
  const shops = SIGNS.map((_, kind) => [false, true].map((door) => {
    const map = shopfront(kind, door);
    return std({ map, emissive: "#6a6a6a", emissiveMap: map, side: THREE.DoubleSide });
  }));

  // kit do Blender: as geometrias entram no mesmo lote por material, sem mais chamadas de desenho
  const normal = kit ? plasterNormal() : null, stoneNormal = kit ? plasterNormal(64, 2.4) : null;
  const rough = (material) => { const c = material.clone(); c.normalMap = normal; c.normalScale.set(0.7, 0.7); return c; };
  const pilotM = !kit ? null : { ...m, upper: m.upper.map(rough), side: rough(m.side) }; // só o trecho-piloto ganha relevo no reboco
  const glassFront = std({ color: "#cfe3f0", roughness: 0.03, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide });
  const streaks = kit ? [0, 1].map((v) => std({ map: streak(v), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide })) : [];
  const kitWood = std({ color: "#4a3322", roughness: 0.6 }), brass = std({ color: "#b08d3a", metalness: 0.85, roughness: 0.35 });
  const kitGranite = std({ color: "#8c867a", roughness: 0.75 }), kitGlass = std({ color: "#2a3a46", roughness: 0.1, metalness: 0.2 });
  const shutters = new Map(), kitMaterial = { pedra: std({ color: "#e0d6bd", roughness: 0.85, normalMap: stoneNormal, normalScale: new THREE.Vector2(0.6, 0.6) }), madeira: kitWood, vidro: kitGlass, ferro: m.black, latao: brass, granito: kitGranite,
    feltro: std({ color: "#332c28", roughness: 0.9 }), tecido_a: std({ color: "#7a2f28", roughness: 0.9 }), tecido_b: std({ color: "#2f5c49", roughness: 0.9 }),
    frasco: std({ color: "#3b6b55", roughness: 0.12 }), papel: std({ color: "#e8ddc0", roughness: 0.85 }) };
    const place = !kit ? null : (name, x, y, angle, z, tint) => {
    for (const { material, geometry } of kit.get(name) ?? []) {
      let into = kitMaterial[material];
      if (material === "persiana") { // cor das persianas vinda do estilo da fachada
        if (!shutters.has(tint)) shutters.set(tint, std({ color: tint ?? "#6d7f62", roughness: 0.7 }));
        into = shutters.get(tint);
      }
      batch.add(into, geometry.clone().rotateY(angle), x, y, z);
    }
  };
  const pilot = path.at(PILOT.s);
  const inPilot = (p) => kit && Math.abs((p[0] - pilot.p[0]) * pilot.dir[0] + (p[1] - pilot.p[1]) * pilot.dir[1]) <= PILOT.half
    && (p[0] - pilot.p[0]) * pilot.left[0] + (p[1] - pilot.p[1]) * pilot.left[1] > 0;

  const near = (ring) => ring.some((p) => path.distance(p) < REACH);
  const edges = [];
  for (const f of blocks) {
    const ring = ringOf(f.geometry.coordinates[0]);
    if (!near(ring)) continue;
    ring.forEach((p, i) => edges.push([p, ring[(i + 1) % ring.length]]));
    // a função devolve true quando o lote ganha vitrines e toldos próprios
    house(() => batch, m, ring, f.properties.id, f.properties.hand ? 3 : undefined, [], (lot) => {
      const mid = [(lot.a[0] + lot.b[0]) / 2, (lot.a[1] + lot.b[1]) / 2];
      if (path.distance(mid) < 17 && path.distance(plus(mid, lot.inward, -2)) < path.distance(mid))
        { lot.kit = inPilot(mid) ? pilotM : null; relief(batch, lot.kit ?? m, trim, signs, shops, lot, lot.kit ? place : null, lot.kit && { glassFront, streaks }); return true; }
    });
  }
  for (const { geometry, mark } of landmarks) {
    const ring = ringOf(geometry.coordinates[0]);
    if (!near(ring)) continue;
    ring.forEach((p, i) => edges.push([p, ring[(i + 1) % ring.length]]));
    block(batch, m, ring, mark);
    if (mark.towers) towers(batch, m, ring, local(mark.front), mark.towers, mark.height);
    features(batch, m, ring, mark, local);
  }

  // o eixo do Pauliceia e as quadras do SARA não batem ao metro: aqui se acha o meio livre da rua
  const STEP = 4, lane = [];
  for (let s = 0; s <= path.total + STEP; s += STEP) {
    const { p, left } = path.at(s);
    const l = ray(p, left, edges, 9), r = ray(p, [-left[0], -left[1]], edges, 9);
    lane.push({ shift: clamp((l - r) / 2, -5, 5), half: clamp((l + r) / 2, 3, 7) });
  }
  const smooth = lane.map((_, i) => {
    const around = lane.slice(Math.max(0, i - 3), i + 4);
    return { shift: around.reduce((t, v) => t + v.shift, 0) / around.length, half: Math.min(...around.map((v) => v.half)) };
  });
  const street = (s) => {
    const i = clamp(s / STEP, 0, smooth.length - 1.001), k = Math.floor(i), t = i - k;
    const mix = (key) => smooth[k][key] + (smooth[k + 1][key] - smooth[k][key]) * t;
    const base = path.at(s);
    return { ...base, p: plus(base.p, base.left, mix("shift")), half: mix("half") };
  };

  // fecha as duas pontas com um casario, para a rua não terminar no chão vazio
  for (const [s0, s1, at] of [[path.total + 9, path.total + 17, path.total], [-17, -9, 0]]) {
    const { p, dir, left } = path.at(at), W = 14;
    const corner = (s, w) => plus(plus(p, dir, s - at), left, w);
    block(batch, m, [corner(s0, -W), corner(s1, -W), corner(s1, W), corner(s0, W)], { height: heightOf(4), style: "civic", roof: "lead" });
  }

  // distância até a parede de cada lado, para os pedestres pisarem na calçada e não no leito
  const walls = smooth.map((_, i) => {
    const { p, left, half } = street(i * STEP);
    return [1, -1].map((side) => {
      const far = ray(p, [left[0] * side, left[1] * side], edges, 12);
      return far < half + 2.5 ? [far, true] : [half, false]; // esquina aberta: segue reto
    });
  });
  const wallAt = (s, side) => walls[clamp(Math.round(s / STEP), 0, walls.length - 1)][side > 0 ? 0 : 1][0];
  const wallOk = (s, side) => walls[clamp(Math.round(s / STEP), 0, walls.length - 1)][side > 0 ? 0 : 1][1];

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HAZE, 36, 240);

  // chão: paralelepípedo, leito das ruas e trilhos
  const flat = (texture, repeat, extra) => {
    const map = texture.clone();
    map.repeat.set(repeat, repeat);
    return std({ map, side: THREE.DoubleSide, ...extra });
  };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400),
    flat(cobbles("#6f685a", ["#8d8575", "#968e7d", "#857d6e"], 32), 350));
  ground.position.z = -0.03;
  ground.receiveShadow = true;
  scene.add(ground);
  const setts = std({ map: cobbles("#37312b", ["#5b534a", "#655c52", "#514a42", "#6b6358"], 32), side: THREE.DoubleSide });
  const paving = new Batch();
  const ribbon = (material, a, b, left, offset, width, z, tile) => {
    const p = (q, side) => [...plus(q, left, offset + side * width / 2), z];
    const v = Math.hypot(...sub(b, a)) / tile;
    paving.push(material, [...p(a, -1), ...p(b, -1), ...p(b, 1), ...p(a, -1), ...p(b, 1), ...p(a, 1)],
      [0, 0, 0, v, width / tile, v, 0, 0, width / tile, v, width / tile, 0]);
  };
  for (const f of streets.features) {
    const lines = f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.coordinates;
    if (f === named) continue;
    for (const line of lines.map((l) => l.map(local)))
      line.slice(1).forEach((b, i) => {
        const a = line[i], d = sub(b, a), length = Math.hypot(...d) || 1;
        if (path.distance(a) < REACH) ribbon(setts, a, b, [-d[1] / length, d[0] / length], 0, 7, 0.01, 4);
      });
  }
  for (let s = 0; s < path.total; s += STEP) {
    const a = street(s), b = street(s + STEP);
    ribbon(setts, a.p, b.p, a.left, 0, 7.4, 0.02, 4);
    for (const rail of [-0.7, 0.7]) ribbon(m.black, a.p, b.p, a.left, rail, 0.16, 0.035, 4);
    ribbon(m.tramGlass, a.p, b.p, a.left, -0.7, 0.05, 0.04, 4);
    ribbon(m.tramGlass, a.p, b.p, a.left, 0.7, 0.05, 0.04, 4);
  }

  // chão com história: meio-fio, sombra de contato, remendos, manchas e poças
  const ground3 = (map, extra) => std({ map, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...extra });
  const [shade, dirt, wet] = [ground3(contact), ground3(stain), ground3(puddle)];
  wet.roughness = 0.12; // poça: reflete o céu (só onde a mancha tem alfa)
  const granite = std({ color: "#a29b8c", roughness: 0.75, side: THREE.DoubleSide });
  const graniteSide = std({ color: "#7d776b", side: THREE.DoubleSide });
  const square = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const quad3 = (material, a, b, c, d, uv = square) =>
    paving.push(material, [...a, ...b, ...c, ...a, ...c, ...d], [0, 1, 2, 0, 2, 3].flatMap((i) => uv[i]));
  for (const sign of [1, -1])
    for (let s = 0; s < path.total - STEP; s += STEP) {
      if (!wallOk(s, sign) || !wallOk(s + STEP, sign)) continue; // cruzamento: sem meio-fio
      const [A, B] = [street(s), street(s + STEP)], [wa, wb] = [wallAt(s, sign), wallAt(s + STEP, sign)];
      const at = (S, w, z) => [...plus(S.p, S.left, sign * w), z];
      // a calçada acaba 1,4 m antes do contorno: meio-fio de granito com a face virada para a rua
      if (place && sign === 1 && Math.abs(s + STEP / 2 - PILOT.s) <= PILOT.half) { // trecho-piloto: guias e bocas de lobo do kit
        for (const d of [1, 3]) {
          const S = street(s + d), [x, y] = plus(S.p, S.left, wallAt(s + d, sign) - 1.4), angle = Math.atan2(S.dir[1], S.dir[0]);
          place("guia", x, y, angle, 0);
          if (s % 24 === 0 && d === 1) place("bueiro", x, y, angle, 0);
        }
      } else {
        quad3(graniteSide, at(A, wa - 1.4, 0), at(B, wb - 1.4, 0), at(B, wb - 1.4, 0.16), at(A, wa - 1.4, 0.16));
        quad3(granite, at(A, wa - 1.4, 0.162), at(B, wb - 1.4, 0.162), at(B, wb - 1.18, 0.162), at(A, wa - 1.18, 0.162));
      }
      quad3(shade, at(A, wa + 0.5, 0.17), at(B, wb + 0.5, 0.17), at(B, wb - 0.8, 0.17), at(A, wa - 0.8, 0.17)); // pé da fachada
      quad3(shade, at(A, wa - 1.4, 0.05), at(B, wb - 1.4, 0.05), at(B, wb - 2.0, 0.05), at(A, wa - 2.0, 0.05)); // sarjeta
    }
  const patches = ["#2b2622", "#241f1b"].map((joint, i) => std({
    map: cobbles(joint, i ? ["#4f4942", "#585149", "#463f38"] : ["#6a625a", "#746b60", "#5d564e"], i ? 20 : 24), side: THREE.DoubleSide }));
  const scatter = (material, count, wide, tall, z, centre) => {
    for (let i = 0; i < count; i++) {
      const n = hash(`chao:${z}:${i}`), { p, left, dir, half } = street(((n % 1000) / 1000) * (path.total - 20) + 10);
      const off = centre ? (((n >>> 10) % 9) - 4) * 0.13 : (((n >>> 10) % 2 ? 1 : -1) * (1.6 + ((n >>> 12) % 100) / 100 * Math.max(0.2, half - 3.6)));
      const [w, h] = [wide * (0.7 + ((n >>> 16) % 7) / 10), tall * (0.7 + ((n >>> 20) % 7) / 10)];
      const turn = (((n >>> 24) % 9) - 4) * 0.05, ax = [dir[0] * Math.cos(turn) + left[0] * Math.sin(turn), dir[1] * Math.cos(turn) + left[1] * Math.sin(turn)];
      const cx = plus(p, left, off), ay = [-ax[1], ax[0]];
      const corner = (u, v) => [cx[0] + ax[0] * u * w / 2 + ay[0] * v * h / 2, cx[1] + ax[1] * u * w / 2 + ay[1] * v * h / 2, z];
      quad3(material, corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1));
    }
  };
  scatter(patches[0], 9, 3.2, 2.2, 0.026, false);  // remendos de calçamento mais novo
  scatter(patches[1], 7, 2.2, 1.6, 0.027, false);  // e outros, escuros, de reparo
  scatter(dirt, 46, 4.4, 3, 0.044, false);          // manchas de uso
  scatter(dirt, 22, 3.6, 2.4, 0.045, true);         // óleo e esterco entre os trilhos
  scatter(wet, 12, 3.2, 1.8, 0.046, false);         // poças junto às sarjetas

  // postes com lampião, alternando as calçadas, e o fio dos bondes
  for (let s = 12, k = 0; s < path.total; s += 26, k++) {
    const { p, left, half } = street(s), [x, y] = plus(p, left, (k % 2 ? 1 : -1) * (half - 0.45));
    if (place && Math.abs(s - PILOT.s) <= PILOT.half) { place("poste", x, y, 0, 0); continue; } // trecho-piloto: poste do kit
    batch.add(m.black, new THREE.CylinderGeometry(0.06, 0.11, 4.6, 8), x, y, 2.3);
    batch.add(m.black, new THREE.CylinderGeometry(0.2, 0.2, 0.08, 8), x, y, 4.62);
    batch.add(m.tramGlass, new THREE.SphereGeometry(0.2, 10, 8), x, y, 4.85);
    batch.add(m.black, new THREE.ConeGeometry(0.24, 0.2, 8), x, y, 5.12);
  }
  // fio de contato sobre os trilhos e cabos que o seguram, presos de parede a parede
  const wires = [];
  const wire = (p, q) => wires.push(...p, ...q);
  const held = []; // pontos do fio de contato com cabo
  for (let s = 6; s < path.total; s += 13) {
    const { p, left } = street(s);
    const ends = [1, -1].map((side) => {
      const d = [left[0] * side, left[1] * side], far = ray(p, d, edges, 14);
      return far < 14 ? [...plus(p, d, far + 0.5), 5.9] : null; // a parede desenhada fica 0,5 m além do contorno
    });
    if (ends.includes(null)) continue; // sem parede dos dois lados (esquina): nada de fio solto
    held.push(s);
    for (const end of ends) {
      wire(end, [...p, 5.52]);
      batch.add(m.black, new THREE.SphereGeometry(0.07, 8, 6), end[0], end[1], end[2]);
    }
  }
  for (let s = held[0]; s < held.at(-1); s += STEP) wire([...street(s).p, 5.5], [...street(Math.min(s + STEP, held.at(-1))).p, 5.5]);
  const overhead = new THREE.BufferGeometry();
  overhead.setAttribute("position", new THREE.Float32BufferAttribute(wires, 3));
  scene.add(new THREE.LineSegments(overhead, new THREE.LineBasicMaterial({ color: "#5d574f", transparent: true, opacity: 0.45 })));

  for (const mesh of [...batch.meshes(), ...paving.meshes()]) {
    mesh.receiveShadow = true;
    mesh.castShadow = !paving.parts.has(mesh.material);
    scene.add(mesh);
  }

  // obstáculos para a câmera: cortes horizontais (peito, tronco, cabeça) de toda a geometria fixa, em células de 2 m.
  // O contorno do mapa erra onde a fachada avança ou recua; a geometria desenhada é a verdade.
  const cells = new Map(), dup = new Set();
  for (const { p } of batch.parts.values())
    for (let i = 0; i + 8 < p.length; i += 9)
      for (const z of [0.53, 1.07, 1.69]) {
        const cut = [];
        for (let e = 0; e < 3; e++) {
          const a = i + e * 3, b = i + ((e + 1) % 3) * 3;
          if ((p[a + 2] - z) * (p[b + 2] - z) >= 0) continue;
          const t = (z - p[a + 2]) / (p[b + 2] - p[a + 2]);
          cut.push([p[a] + (p[b] - p[a]) * t, p[a + 1] + (p[b + 1] - p[a + 1]) * t]);
        }
        if (cut.length < 2) continue;
        const [A, B] = cut, n = Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / 0.4);
        for (let k = 0; k <= n; k++) {
          const x = A[0] + ((B[0] - A[0]) * k) / n, y = A[1] + ((B[1] - A[1]) * k) / n, key = Math.round(x * 3) * 100003 + Math.round(y * 3);
          if (dup.has(key)) continue;
          dup.add(key);
          const cell = Math.floor(x / 2) * 10007 + Math.floor(y / 2);
          if (!cells.has(cell)) cells.set(cell, []);
          cells.get(cell).push(x, y);
        }
      }
  dup.clear();
  const obstacle = (s, off) => { // distância no chão até a geometria fixa mais próxima (até 2 m)
    const { p, left } = street(s), x = p[0] + left[0] * off, y = p[1] + left[1] * off, cx = Math.floor(x / 2), cy = Math.floor(y / 2);
    let best = 2;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const list = cells.get((cx + dx) * 10007 + cy + dy);
        if (list) for (let i = 0; i < list.length; i += 2) best = Math.min(best, Math.hypot(list[i] - x, list[i + 1] - y));
      }
    return best;
  };

  const body = figureParts();
  const palheta = kit?.get("palheta")?.[0]; // chapéu de palha modelado no Blender (mesmas coordenadas da figura)
  if (palheta) body.boater = palheta.geometry.clone().rotateX(Math.PI / 2);
  const lambert = (color, options) => std({ color, ...options });
  const skin = lambert("#c2946f"), dark = lambert("#1f1b19"), white = lambert("#ece6d6");
  const cloth = COATS.map(lambert);
  const solid = (geometry, material, group) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const rider = (group, n, x, y, z, turn, cap) => { // pessoa parada, sentada quando z < 0
    const one = new THREE.Group();
    one.position.set(x, y, z);
    one.rotation.z = turn;
    for (const part of ["coat", "shirt", "tie", "head", "face", "hair", "hat", "band"])
      solid(body[part], part === "head" ? skin : part === "shirt" ? white : part === "coat" ? cloth[n % cloth.length] : cap && part === "hat" ? cloth[0] : dark, one);
    for (const side of [1, -1]) {
      solid(body.arm, cloth[n % cloth.length], one).position.set(0, side * 0.245, 1.43);
      solid(body.hand, skin, one).position.set(0, side * 0.245, 1.43);
      if (z >= 0) solid(body.leg, dark, one).position.set(0, side * 0.095, 0.86);
    }
    group.add(one);
  };

  const bake = (group) => { // junta as peças paradas por material: poucas chamadas de desenho; peças vivas ficam soltas
    group.updateMatrixWorld(true);
    const byMaterial = new Map();
    for (const child of [...group.children]) {
      if (child.userData.live) continue;
      child.traverse((o) => o.isMesh && byMaterial.set(o.material, [...(byMaterial.get(o.material) ?? []), o.geometry.clone().applyMatrix4(o.matrixWorld)]));
      group.remove(child);
    }
    for (const [material, shapes] of byMaterial) solid(fuse(...shapes), material, group);
  };

  // bonde aberto: bancos, passageiros, motorneiro, letreiro e a lança no fio
  const red = lambert("#8c2f23", { roughness: 0.42 }), cream = lambert("#e3d8bd", { roughness: 0.6 }), wood = lambert("#7a5330"),
    iron = lambert("#26231f", { metalness: 0.75, roughness: 0.45 }), gold = lambert("#c9a54a", { metalness: 0.85, roughness: 0.35 });
  const headlamp = std({ color: "#fff1c4", emissive: "#fff1c4", emissiveIntensity: 0.5 });
  const board = sign("12  CENTRO", 0);
  const tram = (which) => {
    const group = new THREE.Group();
    const part = (material, x, y, z, lx, ly, lz) => {
      const mesh = solid(new THREE.BoxGeometry(lx, ly, lz), material, group);
      mesh.position.set(x, y, z + lz / 2);
      return mesh;
    };
    part(iron, 0, 0, 0.5, 8.8, 1.9, 0.25);                                  // estrado
    part(wood, 0, 0, 0.75, 9.6, 2.15, 0.08);                                // piso
    for (const x of [-3.1, -1.7, 1.7, 3.1]) for (const y of [-0.78, 0.78]) {
      const wheel = solid(new THREE.CylinderGeometry(0.38, 0.38, 0.12, 20), iron, group);
      wheel.position.set(x, y, 0.38);
    }
    for (const y of [-1.1, 1.1]) {                                          // laterais: painel baixo, janelas abertas
      part(red, 0, y, 0.83, 7, 0.08, 0.82);
      part(gold, 0, y * 1.04, 1.45, 7, 0.02, 0.05);
      part(cream, 0, y, 1.65, 7.1, 0.12, 0.1);
      part(cream, 0, y, 2.6, 7.1, 0.12, 0.2);
      for (let x = -3.5; x <= 3.51; x += 0.875) part(cream, x, y, 1.75, 0.09, 0.08, 0.85);
    }
    for (let x = -2.9, i = 0; x <= 2.9; x += 0.97, i++) {                    // bancos e passageiros
      part(wood, x, 0, 1.2, 0.45, 1.9, 0.07);
      part(wood, x - 0.23, 0, 1.27, 0.06, 1.9, 0.55);
      for (const y of [-0.55, 0.45]) {
        const n = hash(`passageiro:${which}:${i}:${y}`);
        if (n % 3) rider(group, n, x, y, 0.32, 0);
      }
    }
    for (const end of [1, -1]) {                                             // plataformas abertas
      part(red, end * 4.85, 0, 0.83, 0.1, 2.15, 0.95);
      part(cream, end * 4.85, 0, 1.78, 0.14, 2.2, 0.08);
      for (const y of [-1, 1]) part(iron, end * 4.82, y, 1.85, 0.06, 0.06, 0.95);
      for (const y of [-1.05, 1.05]) part(iron, end * 3.6, y, 0.83, 0.07, 0.07, 1.97);
      part(iron, end * 5.05, 0, 0.4, 0.12, 1.9, 0.28);                       // limpa-trilhos
      part(gold, end * 4.91, 0, 1.4, 0.02, 2.1, 0.05);                       // filete dourado do painel
      part(wood, end * 5.05, 0, 0.62, 0.5, 1.5, 0.05);                       // degrau
      part(headlamp, end * 5.0, 0, 2.5, 0.14, 0.34, 0.22);                   // farol aceso
      for (const y of [-0.5, 0.5]) part(gold, end * 4.9, y, 1.82, 0.04, 0.04, 0.9); // corrimões de latão
      solid(new THREE.SphereGeometry(0.13, 12, 8), lambert("#fff1c4"), group).position.set(end * 4.95, 0, 1.45);
      const plate = solid(new THREE.PlaneGeometry(1.5, 0.3), board, group);
      plate.rotation.set(Math.PI / 2, (end * Math.PI) / 2, 0);
      plate.position.set(end * 4.99, 0, 2.95);
    }
    rider(group, 0, 4.35, -0.25, 0.83, 0, true);                             // motorneiro
    part(iron, 4.68, -0.25, 1.6, 0.14, 0.18, 0.42);                          // controlador
    solid(loft([[-5.05, 0, 2.86], [0, 0, 2.92], [5.05, 0, 2.86]], [[1.18, 0.07], [1.2, 0.09], [1.18, 0.07]], 16), cream, group); // teto abaulado
    part(cream, 0, 0, 2.94, 6.4, 1.35, 0.3);                                 // lanternim
    part(red, 0, 0, 3.24, 6.7, 1.5, 0.07);
    const pole = solid(new THREE.BoxGeometry(3.35, 0.07, 0.07), iron, group); // lança até o fio
    pole.position.set(-1.3, 0, 4.4);
    pole.rotation.y = Math.atan2(2.2, 2.6);
    bake(group);
    scene.add(group);
    return group;
  };
  const trams = [0.3, 0.72].map((start, i) => ({ group: tram(i), s: start * path.total }));

  // trânsito: automóveis e carroças com cavalo, cada um na sua faixa (mão direita)
  const stick = (top, bottom, length, [x, y, z], lean = 0) =>
    new THREE.CylinderGeometry(top, bottom, length, 8).rotateX(Math.PI / 2).translate(0, 0, length / 2).rotateY(lean).translate(x, y, z);
  const hang = (length, top, bottom) => new THREE.CylinderGeometry(top, bottom, length, 8).rotateX(Math.PI / 2).translate(0, 0, -length / 2);
  const piece = (group, material, [x, y, z], [lx, ly, lz], turnY = 0) => { // caixa com a base em z
    const mesh = solid(new THREE.BoxGeometry(lx, ly, lz), material, group);
    mesh.position.set(x, y, z + lz / 2);
    mesh.rotation.y = turnY;
    return mesh;
  };
  const nickel = lambert("#b9b6ae", { metalness: 0.9, roughness: 0.28 }), leather = lambert("#3a2a1f"), timber = lambert("#7a5330");
  const glassPane = std({ color: "#a9c4d4", transparent: true, opacity: 0.35, roughness: 0.05, side: THREE.DoubleSide });
  const lamp = std({ color: "#fff1c4", emissive: "#fff1c4", emissiveIntensity: 0.6 });
  const wheel = (group, tire, [x, y, z], radius, width) => {
    solid(new THREE.CylinderGeometry(radius, radius, width, 18).rotateX(Math.PI / 2), tire, group).position.set(x, y, z);
    solid(new THREE.CylinderGeometry(radius * 0.5, radius * 0.5, width + 0.02, 12).rotateX(Math.PI / 2), nickel, group).position.set(x, y, z);
  };
  const automobile = (i) => { // Ford A e parentes: capota de lona, estribos e para-lamas pretos
    const group = new THREE.Group(), n = hash(`auto:${i}`), body = lambert(["#1f2a24", "#202020", "#6a2a22", "#cfc4a4", "#2f3d55"][n % 5]);
    piece(group, iron, [0, 0, 0.28], [3.6, 1.1, 0.2]);
    for (const x of [1.25, -1.25]) for (const y of [-0.72, 0.72]) {
      solid(new THREE.TorusGeometry(0.29, 0.075, 8, 18).rotateX(Math.PI / 2), iron, group).position.set(x, y, 0.36);
      solid(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 12).rotateX(Math.PI / 2), nickel, group).position.set(x, y, 0.36);
      solid(loft([[x - 0.5, y * 1.04, 0.4], [x - 0.36, y * 1.04, 0.66], [x, y * 1.04, 0.77], [x + 0.36, y * 1.04, 0.66], [x + 0.5, y * 1.04, 0.4]],
        [[0.16, 0.03], [0.16, 0.03], [0.16, 0.03], [0.16, 0.03], [0.16, 0.03]], 8), iron, group); // para-lama em arco
    }
    for (const [line, radii] of [ // carroceria, capô e porta-malas arredondados
      [[[-1.3, 0, 0.82], [-0.35, 0, 0.82], [0.6, 0, 0.82]], [[0.74, 0.3], [0.76, 0.3], [0.74, 0.3]]],
      [[[0.5, 0, 0.86], [1.05, 0, 0.86], [1.6, 0, 0.84]], [[0.38, 0.28], [0.36, 0.27], [0.3, 0.24]]],
      [[[-1.9, 0, 0.85], [-1.45, 0, 0.85], [-1.2, 0, 0.84]], [[0.5, 0.26], [0.58, 0.28], [0.6, 0.28]]],
    ]) solid(loft(line, radii, 12), body, group);
    for (const y of [-0.77, 0.77]) { // frestas das portas e maçanetas
      for (const x of [-0.95, -0.25]) piece(group, iron, [x, y, 0.58], [0.02, 0.02, 0.52]);
      piece(group, nickel, [-0.3, y * 1.01, 0.88], [0.1, 0.02, 0.03]);
    }
    solid(new THREE.SphereGeometry(0.05, 8, 6), nickel, group).position.set(1.66, 0, 1.17); // tampa do radiador
    piece(group, nickel, [1.66, 0, 0.62], [0.06, 0.5, 0.5]);
    for (const y of [-0.85, 0.85]) piece(group, iron, [0, y, 0.5], [1.5, 0.28, 0.05]);
    for (const x of [1.82, -1.82]) piece(group, nickel, [x, 0, 0.42], [0.07, 1.4, 0.07]);
    for (const y of [-0.5, 0.5]) solid(new THREE.SphereGeometry(0.11, 10, 8), lamp, group).position.set(1.62, y, 0.92);
    for (const [x, y] of [[0.4, -0.72], [0.4, 0.72], [-1.15, -0.72], [-1.15, 0.72]]) piece(group, body, [x, y, 1.12], [0.06, 0.06, 0.6]);
    solid(loft([[-1.25, 0, 1.78], [-0.4, 0, 1.8], [0.5, 0, 1.78]], [[0.8, 0.04], [0.82, 0.05], [0.8, 0.04]], 12), iron, group); // capota
    piece(group, iron, [0.55, 0, 1.7], [0.22, 1.4, 0.05]); // pala de sol
    piece(group, glassPane, [0.4, 0, 1.12], [0.04, 1.44, 0.6], 0.28);
    for (const y of [-0.74, 0.74]) piece(group, glassPane, [-0.4, y, 1.13], [1.4, 0.02, 0.58]);
    piece(group, leather, [-0.55, 0, 0.62], [0.45, 1.3, 0.3]);
    piece(group, leather, [-0.82, 0, 0.8], [0.1, 1.3, 0.5]);
    solid(new THREE.TorusGeometry(0.16, 0.02, 6, 14).rotateY(-1.0), iron, group).position.set(0.35, 0.38, 1.0);
    solid(new THREE.TorusGeometry(0.3, 0.08, 8, 16).rotateY(Math.PI / 2), iron, group).position.set(-1.88, 0, 0.78);
    rider(group, n, -0.3, 0.38, -0.15, 0, false); // motorista (volante à esquerda)
    if ((n >>> 3) % 2) rider(group, n >>> 5, -0.3, -0.38, -0.15, 0, false);
    bake(group);
    scene.add(group);
    return { group, kind: "car", len: 3.9, speed: 4.2 + (n % 20) / 10, legs: [] };
  };
  const wagon = (i) => { // carroça de carga puxada por um cavalo
    const group = new THREE.Group(), n = hash(`carroca:${i}`), legs = [];
    const coat = lambert(["#6b3f26", "#262221", "#8d8a84", "#8a4b26"][n % 4]), dark = lambert("#1f1b19"), spoke = lambert(["#7d5a2f", "#2c4a6a", "#7a2f28"][(n >>> 3) % 3]);
    const hx = 2.7, at = (list) => list.map(([x, y, z]) => [x + hx, y, z]);
    const horse = [ // corpo, pescoço e cabeça: anéis que afinam e engordam como um cavalo de verdade
      loft(at([[-0.85, 0, 1.27], [-0.6, 0, 1.3], [-0.05, 0, 1.26], [0.5, 0, 1.28], [0.9, 0, 1.24]]), [[0.22, 0.28], [0.29, 0.34], [0.26, 0.32], [0.27, 0.38], [0.2, 0.3]], 12),
      loft(at([[0.8, 0, 1.38], [1.0, 0, 1.72], [1.22, 0, 2.02], [1.34, 0, 2.14]]), [[0.17, 0.2], [0.13, 0.15], [0.1, 0.12], [0.09, 0.11]]),
      loft(at([[1.3, 0, 2.14], [1.55, 0, 2.0], [1.76, 0, 1.84]]), [[0.085, 0.13], [0.075, 0.1], [0.045, 0.06]]),
      new THREE.ConeGeometry(0.04, 0.13, 6).translate(hx + 1.3, 0.07, 2.3),
      new THREE.ConeGeometry(0.04, 0.13, 6).translate(hx + 1.3, -0.07, 2.3),
    ];
    for (const shape of horse) solid(shape, coat, group);
    solid(loft(at([[0.82, 0, 1.58], [1.0, 0, 1.9], [1.2, 0, 2.2]]), [[0.02, 0.07], [0.02, 0.07], [0.02, 0.05]]), dark, group); // crina
    solid(loft(at([[-0.9, 0, 1.42], [-1.02, 0, 1.2], [-1.06, 0, 0.95], [-1.04, 0, 0.72]]), [[0.05, 0.05], [0.045, 0.05], [0.04, 0.045], [0.03, 0.04]]), dark, group); // rabo
    piece(group, dark, [hx + 0.1, 0, 1.58], [0.55, 0.42, 0.07]); // manta do arreio
    for (const y of [-0.28, 0.28]) piece(group, dark, [hx + 0.05, y, 0.92], [0.05, 0.04, 0.66]); // barrigueira
    piece(group, dark, [hx + 0.88, 0, 1.0], [0.08, 0.5, 0.38]); // peitoral
    const foreLeg = loft([[0, 0, 0], [0.02, 0, -0.42], [0, 0, -0.72], [0.02, 0, -0.92], [0.045, 0, -1.03]], [[0.095, 0.1], [0.06, 0.065], [0.042, 0.045], [0.05, 0.05], [0.055, 0.05]], 8);
    const hindLeg = loft([[0, 0, 0], [0.03, 0, -0.3], [-0.09, 0, -0.62], [-0.05, 0, -0.86], [-0.02, 0, -1.03]], [[0.11, 0.13], [0.075, 0.085], [0.05, 0.055], [0.045, 0.045], [0.055, 0.05]], 8);
    for (const [x, y, phase, shape, hoofX] of [[hx + 0.72, 0.15, 0, foreLeg, 0.05], [hx + 0.72, -0.15, Math.PI, foreLeg, 0.05], [hx - 0.62, 0.17, Math.PI, hindLeg, -0.01], [hx - 0.62, -0.17, 0, hindLeg, -0.01]]) {
      const leg = solid(shape, coat, group);
      leg.position.set(x, y, 1.08);
      solid(new THREE.BoxGeometry(0.13, 0.1, 0.07).translate(hoofX, 0, -1.03), dark, leg); // casco acompanha a perna
      Object.assign(leg.userData, { live: true, phase });
      legs.push(leg);
    }
    for (const y of [-0.38, 0.38]) piece(group, timber, [2.1, y, 0.98], [2.6, 0.05, 0.05]); // varais
    piece(group, timber, [0, 0, 0.72], [2.4, 1.35, 0.07]);
    for (const y of [-0.66, 0.66]) piece(group, timber, [0, y, 0.79], [2.4, 0.05, 0.4]);
    for (const x of [-1.18, 1.18]) piece(group, timber, [x, 0, 0.79], [0.05, 1.3, 0.4]);
    piece(group, timber, [0.8, 0, 1.1], [0.4, 1.0, 0.07]);
    for (const y of [-0.78, 0.78]) {
      solid(new THREE.TorusGeometry(0.52, 0.05, 6, 18).rotateX(Math.PI / 2).translate(-0.3, y, 0.52), spoke, group);
      solid(new THREE.CylinderGeometry(0.09, 0.09, 0.14, 8).rotateX(Math.PI / 2).translate(-0.3, y, 0.52), dark, group);
      for (let k = 0; k < 6; k++) solid(new THREE.BoxGeometry(0.04, 0.04, 1.0).rotateY((k * Math.PI) / 6).translate(-0.3, y, 0.52), spoke, group);
    }
    const load = (n >>> 6) % 3; // barris, sacos ou caixas
    for (const [x, y] of [[-0.5, -0.3], [-0.5, 0.3], [0.1, 0], [-0.9, 0]]) {
      if (load === 0) solid(new THREE.CylinderGeometry(0.27, 0.27, 0.8, 12).rotateX(Math.PI / 2).translate(x, y, 1.2), timber, group);
      else if (load === 1) solid(new THREE.SphereGeometry(0.3, 10, 8).scale(1, 0.8, 0.7).translate(x, y, 0.95), lambert("#cdbf9d"), group);
      else piece(group, lambert("#a98b5c"), [x, y, 0.79], [0.6, 0.55, 0.5]);
    }
    rider(group, n, 0.8, 0, 0.32, 0, true); // cocheiro no banco
    bake(group);
    scene.add(group);
    return { group, kind: "cart", len: 6.4, speed: 2 + (n % 8) / 10, legs };
  };
  const vehicles = [
    ...[0, 1, 2, 3].map((i) => ({ ...automobile(i), i })), ...[0, 1, 2].map((i) => ({ ...wagon(i), i: i + 4 })),
  ].map((one, k) => Object.assign(one, { dir: k % 2 ? -1 : 1, s: 70 + ((k * 0.37) % 1) * (path.total - 140), now: 0, off: 0 }));

  // pedestres: uma malha instanciada por parte do corpo, sempre nas calçadas
  const PEOPLE = 70 + (kit ? 14 : 0); // com o kit, 14 pessoas paradas em rodinhas na calçada do trecho-piloto
  const crowd = (name, material) => {
    const mesh = new THREE.InstancedMesh(body[name], material, PEOPLE);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const tint = lambert("#ffffff");
  const parts = {
    leg: [crowd("leg", tint), crowd("leg", tint)], arm: [crowd("arm", tint), crowd("arm", tint)], hand: [crowd("hand", skin), crowd("hand", skin)],
    coat: crowd("coat", tint), skirt: crowd("skirt", tint), head: crowd("head", skin), face: crowd("face", dark), hair: crowd("hair", tint),
    shirt: crowd("shirt", white), tie: crowd("tie", tint), hat: crowd("hat", tint), boater: crowd("boater", tint), band: crowd("band", dark), cloche: crowd("cloche", tint), case: crowd("case", tint),
  };
  const people = Array.from({ length: PEOPLE }, (_, i) => {
    const n = hash(`gente:${i}`), pick = (list, shift) => new THREE.Color(list[(n >>> shift) % list.length]);
    const woman = (n >>> 8) % 4 === 0, standing = (n >>> 22) % 5 === 0;
    const coat = pick(woman ? ["#5a3b33", "#35404a", "#6e5a63", "#d9d1bd", "#3d4a3c"] : COATS, 0);
    const hat = pick(["#1f1c1a", "#2e2925", "#d8caa4", "#4a3b2c"], 5);
    const dyed = []; // cor de cada parte: a vaga na malha muda conforme quem está perto, então a cor é reposta a cada quadro
    for (const mesh of [...parts.arm, parts.coat, parts.skirt]) dyed.push([mesh, coat]);
    for (const mesh of parts.leg) dyed.push([mesh, pick(woman ? ["#8a6a55", "#4a3b30"] : ["#262321", "#3b332d", "#565049"], 12)]);
    dyed.push([parts.hair, pick(["#1d1612", "#3b2a1c", "#5a3d22", "#777069"], 15)], [parts.tie, pick(["#1d1a18", "#5a2420", "#23344a"], 17)],
      [parts.hat, hat], [parts.cloche, hat], [parts.boater, pick(["#d8c9a0", "#e3d6b0", "#cdbd90"], 2)], [parts.case, pick(["#4a2e1a", "#1f1b19"], 19)]);
    const girth = [0.9, 0.96, 1, 1.07, 1.15][(n >>> 10) % 5], hatKind = (n >>> 26) % 4 === 2 ? "boater" : "hat"; // palheta aparece na foto da Rua 15
    const way = (n >>> 21) % 2 ? 1 : -1;
    if (i >= 70) { // rodinha: grupos de 2 a 3 (índices vizinhos), junto à fachada, virados para a vitrine
      const group = Math.floor((i - 70) / 2);
      return { s: PILOT.s - PILOT.half + 4 + group * 6.5 + ((i % 2) ? 0.7 : 0), side: 1, woman: false, carries: (n >>> 9) % 3 === 0, stay: true, dyed, girth, hatKind,
        inset: 0.5 + ((n >>> 5) % 5) / 10, size: 0.95 + ((n >>> 18) % 12) / 100, speed: 0, phase: 3 + ((i % 2) ? 0.9 : -0.9) };
    }
    return { dyed, girth, hatKind, s: ((n >>> 3) % 1000) / 1000 * path.total, side: (n >>> 13) % 2 ? 1 : -1, woman, carries: (n >>> 9) % 4 === 0,
      // quem anda num sentido fica junto à parede, no outro junto ao meio-fio: ninguém atravessa ninguém
      inset: standing ? 0.28 : way > 0 ? 0.55 : 1.15, size: (woman ? 0.9 : 0.95) + ((n >>> 18) % 12) / 100,
      speed: standing ? 0 : (0.7 + ((n >>> 24) % 8) / 10) * way, phase: (n % 628) / 100 };
  });
  // conversas: pares frente a frente (12 ao longo da rua e, com o kit, 7 na calçada do trecho-piloto), como os grupos da foto da Rua 15
  const talk = (a, b, s0, side, inset) => { for (const [one, mate] of [[a, -1], [b, 1]]) Object.assign(one, { s: s0 + mate * 0.55, side, inset, speed: 0, stay: true, talks: true, mate, woman: false }); };
  for (let k = 0; k < 12; k++) talk(people[46 + 2 * k], people[47 + 2 * k], 20 + k * 29, k % 2 ? 1 : -1, 0.55);
  if (kit) for (let g = 0; g < 7; g++) talk(people[70 + 2 * g], people[71 + 2 * g], PILOT.s - PILOT.half + 5.8 + g * 6.5, 1, 0.6 + 0.1 * (g % 3));

  const base = new THREE.Matrix4(), joint = new THREE.Matrix4(), turn = new THREE.Matrix4(), hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  const limb = (mesh, i, y, z, swing) =>
    mesh.setMatrixAt(i, joint.copy(base).multiply(turn.makeTranslation(0, y, z)).multiply(turn.makeRotationY(swing)));
  const seen = new THREE.Frustum(), sphere = new THREE.Sphere(new THREE.Vector3(), 6), view = new THREE.Matrix4();
  const onScreen = (s) => {
    const { p } = street(s);
    sphere.center.set(p[0], p[1], 2);
    return seen.intersectsSphere(sphere);
  };

  // poeira no ar, que só se nota onde bate o sol
  const DUST = small ? 160 : 380, specks = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) specks.set([((hash(`p${i}x`) % 2800) - 1400) / 100, ((hash(`p${i}y`) % 2800) - 1400) / 100, 0.3 + (hash(`p${i}z`) % 900) / 100], i * 3);
  const dustGeometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(DUST * 3), 3));
  const dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({
    size: 0.07, color: "#fff3d6", transparent: true, opacity: 0.5, depthWrite: false,
    map: paint(32, 32, (g) => {
      const glow = g.createRadialGradient(16, 16, 0, 16, 16, 15);
      glow.addColorStop(0, "rgba(255,255,255,1)");
      glow.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = glow;
      g.fillRect(0, 0, 32, 32);
    }) }));
  dust.frustumCulled = false;
  scene.add(dust);

  // pombos no chão, que levantam voo quando a pessoa chega perto, e andorinhas girando no alto
  const FLOCK = 12, SWIFTS = 6, ALL = FLOCK + SWIFTS;
  const bird = {
    body: fuse(new THREE.SphereGeometry(0.1, 10, 8).scale(1.7, 0.9, 0.95), new THREE.SphereGeometry(0.052, 8, 6).translate(0.15, 0, 0.06),
      new THREE.BoxGeometry(0.16, 0.07, 0.012).translate(-0.2, 0, 0.0)),
    left: new THREE.BoxGeometry(0.16, 0.3, 0.012).translate(0, 0.15, 0.04),
    right: new THREE.BoxGeometry(0.16, 0.3, 0.012).translate(0, -0.15, 0.04),
  };
  const feathers = std({ color: "#ffffff", side: THREE.DoubleSide });
  const flock = Object.fromEntries(Object.entries(bird).map(([name, shape]) => {
    const mesh = new THREE.InstancedMesh(shape, feathers, ALL);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return [name, mesh];
  }));
  const birds = Array.from({ length: ALL }, (_, i) => {
    const n = hash(`ave:${i}`), tone = new THREE.Color(i >= FLOCK ? "#2b2a2c" : ["#8a8e96", "#6d7078", "#b2afa8", "#5f6168"][n % 4]);
    for (const mesh of Object.values(flock)) mesh.setColorAt(i, tone);
    return { n, mode: i >= FLOCK ? "circle" : "ground", s: 0, side: 1, x: 0, y: 0, z: 0.15, heading: (n % 628) / 100, from: [0, 0, 0], to: [0, 0, 0], t: 0, spin: (n % 628) / 100 };
  });
  const perch = (one, around) => { // novo lugar na calçada, longe da pessoa
    const n = hash(`pouso:${one.n}:${one.t}:${Math.round(around)}`);
    one.side = n % 2 ? 1 : -1;
    one.s = clamp(around + (n % 2 ? 1 : -1) * (14 + (n >>> 3) % 26), 5, path.total - 5);
    const { p, left } = street(one.s);
    const [x, y] = plus(p, left, one.side * (wallAt(one.s, one.side) - 0.7 - ((n >>> 9) % 6) / 10));
    return [x, y, 0.15];
  };
  const pose = (index, [x, y, z], heading, flap, scale = 1) => {
    base.makeTranslation(x, y, z).multiply(turn.makeRotationZ(heading)).multiply(turn.makeScale(scale, scale, scale));
    flock.body.setMatrixAt(index, base);
    flock.left.setMatrixAt(index, joint.copy(base).multiply(turn.makeRotationX(flap)));
    flock.right.setMatrixAt(index, joint.copy(base).multiply(turn.makeRotationX(-flap)));
  };
  let liftoffs = 0; // quantas vezes um pombo levantou voo (o som lê isto)
  function atmosphere(dt, time, walker) {
    const { p, left, dir } = street(walker.s), [ex, ey] = plus(p, left, walker.off);
    const at = dust.geometry.attributes.position.array;
    for (let i = 0; i < DUST; i++) {
      const j = i * 3;
      specks[j] += (0.05 + Math.sin(time * 0.3 + i) * 0.04) * dt;
      specks[j + 1] += Math.cos(time * 0.25 + i * 1.7) * 0.04 * dt;
      specks[j + 2] += Math.sin(time * 0.4 + i * 0.6) * 0.03 * dt;
      for (const k of [0, 1]) specks[j + k] = ((specks[j + k] + 14) % 28 + 28) % 28 - 14; // mantém a nuvem em volta da pessoa
      specks[j + 2] = clamp(specks[j + 2], 0.3, 9.3);
      at[j] = ex + specks[j]; at[j + 1] = ey + specks[j + 1]; at[j + 2] = specks[j + 2];
    }
    dust.geometry.attributes.position.needsUpdate = true;
    birds.forEach((one, i) => {
      if (one.mode === "circle") {
        one.spin += dt * (0.35 + (one.n % 5) / 20);
        const r = 16 + (one.n % 17), c = [ex + dir[0] * 20, ey + dir[1] * 20];
        pose(i, [c[0] + Math.cos(one.spin) * r, c[1] + Math.sin(one.spin) * r, 22 + (one.n % 12)], one.spin + Math.PI / 2, Math.sin(time * 5 + i) * 0.25, 2.2);
      } else if (one.mode === "ground") {
        if (one.x === 0 && one.y === 0) [one.x, one.y] = perch(one, walker.s);
        const close = Math.hypot(one.x - ex, one.y - ey) < 3.4;
        if (close) { // levanta voo
          one.from = [one.x, one.y, 0.15]; one.t = 1 + one.t; one.to = perch(one, walker.s);
          one.mode = "fly"; one.age = 0; liftoffs++;
        } else pose(i, [one.x, one.y, 0.15], one.heading + Math.sin(time * 0.7 + i) * 0.4, 0.05, 1); // bicando
      } else {
        one.age += dt;
        const u = Math.min(1, one.age / 3.6), lift = Math.sin(u * Math.PI);
        const pos = [one.from[0] + (one.to[0] - one.from[0]) * u, one.from[1] + (one.to[1] - one.from[1]) * u, 0.15 + lift * 7];
        one.heading = Math.atan2(one.to[1] - one.from[1], one.to[0] - one.from[0]);
        pose(i, pos, one.heading, 0.15 + Math.abs(Math.sin(time * 22 + i)) * 0.7, 1);
        if (u >= 1) { [one.x, one.y] = one.to; one.mode = "ground"; }
      }
    });
    for (const mesh of Object.values(flock)) mesh.instanceMatrix.needsUpdate = true;
  }

  function animate(dt, time, walker) {
    atmosphere(dt, time, walker);
    let shown = 0; // só quem está a menos de RANGE m ocupa vaga nas malhas instanciadas (o resto nem é desenhado nem entra na sombra)
    for (const one of people) {
      one.s += one.speed * dt;
      if (one.s < 1 || one.s > path.total - 1) { one.speed *= -1; one.s = clamp(one.s, 1, path.total - 1); one.inset = one.speed > 0 ? 0.55 : 1.15; }
      let off = one.side * (wallAt(one.s, one.side) - one.inset), at = one.s; // a calçada vai de 1,4 m antes do contorno até a fachada
      const near = Math.hypot(one.s - walker.s, off - walker.off); // ninguém cola na câmera
      if (!one.speed && !one.stay && near < 3.5) { one.speed = 0.9 * (one.s >= walker.s ? 1 : -1); one.inset = one.speed > 0 ? 0.55 : 1.15; } // quem estava parado perto da câmera segue seu caminho
      if (near < 2.6) { // afasta em linha reta (nunca para dentro da parede, que ficaria atrás do vidro)
        const k = (2.6 - near) / Math.max(near, 0.01);
        at += (one.s - walker.s || one.speed || 1) * k;
        off = clamp(off + (off - walker.off || one.side) * k, -(wallAt(at, -1) - 0.4), wallAt(at, 1) - 0.4);
      }
      if (Math.abs(one.s - walker.s) > RANGE) continue;
      const i = shown++;
      for (const [mesh, color] of one.dyed) mesh.setColorAt(i, color);
      const { p, left, dir } = street(at), [x, y] = plus(p, left, off);
      const heading = one.talks ? Math.atan2(dir[1], dir[0]) + (one.mate > 0 ? Math.PI : 0) // frente a frente com o par
        : one.speed ? Math.atan2(dir[1], dir[0]) + (one.speed < 0 ? Math.PI : 0)
        : Math.atan2(left[1] * one.side, left[0] * one.side) + (one.phase - 3) * 0.25; // parado olhando a vitrine
      const swing = one.speed ? Math.sin(time * 4.6 * Math.abs(one.speed) + one.phase) * 0.4 : 0;
      base.makeTranslation(x, y, 0.15 + (one.speed ? Math.abs(swing) * 0.05 : 0)).multiply(turn.makeRotationZ(heading))
        .multiply(turn.makeScale(one.size * one.girth, one.size * one.girth, one.size));
      const chat = one.talks ? Math.sin(time * 0.7 + one.phase * 3) : -1; // quem fala gesticula; os dois viram a cabeça de vez em quando
      const gesture = chat > 0.15 ? -(0.55 + 0.35 * Math.sin(time * 2.6 + one.phase)) : 0;
      for (const [side, k] of [[1, 0], [-1, 1]]) {
        limb(parts.leg[k], i, side * 0.095, 0.86, side * swing);
        const arm = side === 1 && gesture ? gesture : -side * swing * 0.7, y0 = side * (one.woman ? 0.19 : 0.245);
        limb(parts.arm[k], i, y0, 1.43, arm);
        limb(parts.hand[k], i, y0, 1.43, arm);
      }
      if (one.carries) limb(parts.case, i, -0.27, 1.43, swing * 0.7); else parts.case.setMatrixAt(i, hidden);
      parts.coat.setMatrixAt(i, base);
      const yaw = one.talks ? Math.sin(time * 0.5 + one.phase * 5) * 0.4 : one.speed ? 0 : Math.sin(time * 0.3 + one.phase) * 0.25;
      joint.copy(base).multiply(turn.makeRotationZ(yaw)); // a cabeça vira sobre o pescoço, com o chapéu
      for (const key of ["head", "face", "hair"]) parts[key].setMatrixAt(i, joint);
      for (const key of ["shirt", "tie"]) parts[key].setMatrixAt(i, one.woman ? hidden : base);
      for (const key of ["hat", "boater"]) parts[key].setMatrixAt(i, one.woman || key !== one.hatKind ? hidden : joint);
      parts.band.setMatrixAt(i, one.woman ? hidden : joint);
      parts.skirt.setMatrixAt(i, one.woman ? base : hidden);
      parts.cloche.setMatrixAt(i, one.woman ? joint : hidden);
    }
    for (const mesh of Object.values(parts).flat()) {
      mesh.count = shown;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    for (const one of trams) {
      let next = one.s + 2.6 * dt;
      const ahead = walker.s - next;
      // o motorneiro freia se a pessoa está nos trilhos à frente; o bonde de trás espera o da frente
      if (Math.abs(walker.off) < 2.3 && ahead > -6 && ahead < 13) continue;
      if (trams.some((other) => other !== one && (other.s - one.s + path.total) % path.total < 15)) continue;
      if (next >= path.total - 5.2) {
        if (onScreen(one.s) || onScreen(5.2) || walker.s < 19) continue; // só volta ao começo fora da vista
        next = 5.2;
      }
      one.s = next;
    }
    for (const one of trams) {
      const { p, dir } = street(one.s);
      one.group.position.set(p[0], p[1], 0);
      one.group.rotation.z = Math.atan2(dir[1], dir[0]);
      one.group.visible = Math.abs(one.s - walker.s) < CULL;
    }
    for (const one of vehicles) {
      const { half } = street(one.s);
      one.off = -one.dir * clamp(half - 2, 2, 2.8); // mão direita
      const ahead = (s2) => (s2 - one.s) * one.dir, reach = one.len / 2;
      const blocked = (Math.abs(walker.off - one.off) < 2.3 && ahead(walker.s) > -reach && ahead(walker.s) < reach + 9)
        || vehicles.some((other) => other !== one && other.dir === one.dir && ahead(other.s) > 0 && ahead(other.s) < (one.len + other.len) / 2 + 5);
      one.now += ((blocked ? 0 : one.speed) - one.now) * Math.min(1, dt * 2.5);
      one.s += one.dir * one.now * dt;
      const edge = one.dir > 0 ? one.s > path.total - 8 : one.s < 8;
      if (edge) { // só reaparece na outra ponta fora da vista, longe de outro veículo e da pessoa
        const spot = one.dir > 0 ? 9 : path.total - 9;
        if (!onScreen(one.s) && !onScreen(spot) && Math.abs(walker.s - spot) > 25 && !vehicles.some((o) => o !== one && Math.abs(o.s - spot) < 16)) one.s = spot;
        else one.s = clamp(one.s, 8, path.total - 8);
      }
      const { p, left, dir } = street(one.s), [x, y] = plus(p, left, one.off);
      one.group.position.set(x, y, 0);
      one.group.rotation.z = Math.atan2(dir[1], dir[0]) + (one.dir > 0 ? 0 : Math.PI);
      one.group.visible = Math.abs(one.s - walker.s) < CULL;
      for (const leg of one.legs) leg.rotation.y = one.now > 0.2 ? Math.sin(leg.userData.phase + time * 6.5) * 0.5 : 0;
    }
  }

  const sun = new THREE.DirectionalLight("#ffdca6", 3.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { near: 1, far: 400 });
  // níveis de qualidade: alta (desktop), média (celular) e baixa (sem sombra do sol). Troca sozinha se os quadros ficam abaixo de 28 por segundo
  // por ~3 s, ou à mão com ?qualidade=alta|media|baixa. A oclusão de ambiente só existe no desktop e não muda no meio da cena.
  const LEVELS = { alta: { shadow: true, reach: 60, crowd: true }, media: { shadow: true, reach: 40, crowd: false }, baixa: { shadow: false, reach: 40, crowd: false } };
  let quality = new URLSearchParams(location.search).get("qualidade"), slow = 0;
  const applyQuality = (name) => {
    quality = LEVELS[name] ? name : small ? "media" : "alta";
    const level = LEVELS[quality];
    sun.castShadow = level.shadow;
    Object.assign(sun.shadow.camera, { left: -level.reach, right: level.reach, top: level.reach, bottom: -level.reach });
    sun.shadow.camera.updateProjectionMatrix();
    for (const mesh of Object.values(parts).flat()) mesh.castShadow = level.crowd;
  };
  applyQuality(quality);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.06;
  const occlusion = !small && !new URLSearchParams(location.search).has("sem-ao"); // oclusão de ambiente: só em tela grande
  const dome = sky(false, occlusion);
  const hemisphere = new THREE.HemisphereLight("#cfdcf2", "#9a7d5c", 1.0); // o resto da luz do céu vem do mapa de ambiente
  scene.add(hemisphere, sun, sun.target, dome);
  // ACES e AgX comparados na mesma câmera (docs/fase1): ACES guarda o contraste e o calor do sol; AgX deixa tudo lavado
  let post, environment; // PMREM do próprio céu: reflexos e luz indireta combinam com a hora do sol

  const camera = new THREE.PerspectiveCamera(68, 1, 0.1, 900);
  camera.up.set(0, 0, 1);

  return {
    street, trams, vehicles, people, birds, wallAt, obstacle, scene, total: path.total, get liftoffs() { return liftoffs; },
    // distância no chão da pessoa até o bonde mais próximo (caixa de 9,9 x 2,2 m)
    clearance: (s, off) => Math.min(
      ...trams.map((t) => Math.hypot(Math.max(0, Math.abs(s - t.s) - 4.95), Math.max(0, Math.abs(off) - 1.1))),
      ...vehicles.map((v) => Math.hypot(Math.max(0, Math.abs(s - v.s) - v.len / 2), Math.max(0, Math.abs(off - v.off) - 1))),
    ),
    triangles: Math.round([...batch.parts.values(), ...paving.parts.values()].reduce((t, part) => t + part.p.length / 9, 0)),
    // state: s (metros na rua), off (metros para a esquerda), heading (rumo, rad), pitch (rad)
    get quality() { return quality; },
    set quality(name) { applyQuality(name); },
    render(renderer, state, dt, time) {
      slow = dt > 0.036 ? slow + 1 : 0; // quadros lentos seguidos: desce um nível
      if (slow > 90 && quality !== "baixa") { slow = 0; applyQuality(quality === "alta" ? "media" : "baixa"); console.info(`qualidade: ${quality}`); }
      animate(dt, time, state);
      const { p, left } = street(state.s);
      const [x, y] = plus(p, left, state.off);
      const { width, height } = renderer.domElement;
      camera.aspect = width / height;
      camera.fov = width < height ? 78 : 62;
      camera.updateProjectionMatrix();
      seen.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); // do quadro anterior
      camera.position.set(x, y, EYE + state.bob);
      camera.lookAt(x + Math.sin(state.heading) * Math.cos(state.pitch), y + Math.cos(state.heading) * Math.cos(state.pitch),
        EYE + state.bob + Math.sin(state.pitch));
      dome.position.copy(camera.position);
      dome.material.uniforms.time.value = time;
      sun.target.position.set(Math.round(x), Math.round(y), 0);
      sun.position.copy(sun.target.position).addScaledVector(SUN, 180);
      if (!environment) { // uma vez por entrada, de dentro do quadro: o gerador mexe no estado do GL compartilhado com o mapa
        const generator = new THREE.PMREMGenerator(renderer), only = new THREE.Scene();
        only.add(sky(true));
        environment = generator.fromScene(only, 0, 1, 2000);
        generator.dispose();
        only.traverse((part) => { part.geometry?.dispose(); part.material?.dispose(); }); // a cúpula do ambiente não fica na memória
        scene.environment = environment.texture;
        scene.environmentIntensity = 0.5;
      }
      renderer.resetState();
      renderer.setViewport(0, 0, width, height);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.autoUpdate = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      const [tone, exposure] = [renderer.toneMapping, renderer.toneMappingExposure];
      renderer.toneMapping = THREE.ACESFilmicToneMapping; // só aqui: o mapa e a vista de cima seguem como antes
      renderer.toneMappingExposure = 1.15;
      if (occlusion) {
        if (!post) {
          const target = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: 4 });
          const composer = new EffectComposer(renderer, target), gtao = new GTAOPass(scene, camera, width, height);
          composer.setPixelRatio(1);
          gtao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, thickness: 1.2, scale: 1, samples: 12 });
          gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 12 });
          gtao.blendIntensity = 0.85;
          composer.addPass(new RenderPass(scene, camera));
          composer.addPass(gtao);
          composer.addPass(new OutputPass());
          post = { composer, gtao };
        }
        post.composer.setSize(width, height);
        renderer.shadowMap.autoUpdate = false; // a sombra do sol é calculada uma vez por quadro, na primeira passagem
        renderer.shadowMap.needsUpdate = true;
        post.composer.render();
      } else {
        renderer.clear();
        renderer.render(scene, camera);
      }
      renderer.toneMapping = tone;
      renderer.toneMappingExposure = exposure;
      renderer.shadowMap.enabled = false;
    },
    dispose() { // ao sair do modo caminhar: devolve a memória do ambiente
      post?.composer.dispose();
      post?.gtao.dispose();
      post = null;
      environment?.dispose();
      environment = scene.environment = null;
    },
  };
}

// som sintetizado (nenhum arquivo): burburinho, passos e a campainha do bonde
function sound() {
  const audio = new AudioContext(), master = audio.createGain();
  master.connect(audio.destination);
  const noise = audio.createBuffer(1, audio.sampleRate * 3, audio.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0, last = 0; i < data.length; i++) data[i] = last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
  const source = (loop) => Object.assign(audio.createBufferSource(), { buffer: noise, loop });
  const chain = (from, ...nodes) => nodes.reduce((a, b) => (a.connect(b), b), from).connect(master);
  for (const [frequency, volume, wobble] of [[320, 0.9, 0.17], [900, 0.35, 0.31]]) { // duas camadas de vozes ao longe
    const hum = source(true), gain = audio.createGain(), lfo = audio.createOscillator(), depth = audio.createGain();
    gain.gain.value = volume;
    lfo.frequency.value = wobble;
    depth.gain.value = volume * 0.45;
    lfo.connect(depth).connect(gain.gain);
    chain(hum, new BiquadFilterNode(audio, { type: "bandpass", frequency, Q: 0.7 }), gain);
    hum.start();
    lfo.start();
  }
  const level = (value) => { const g = audio.createGain(); g.gain.value = value; return g; };
  const loop = (...nodes) => { const hum = source(true); nodes.reduce((a, b) => (a.connect(b), b), hum); hum.start(0, Math.random() * 2); return hum; };
  { // vento que passa entre os prédios, bem baixo
    const gust = level(0.35), lfo = audio.createOscillator(), depth = level(0.22);
    lfo.frequency.value = 0.07;
    lfo.connect(depth).connect(gust.gain);
    loop(new BiquadFilterNode(audio, { type: "lowpass", frequency: 420 }), gust).connect(master);
    lfo.start();
  }
  // bonde: ronco das rodas, chiado do aço e o tac-tac das juntas dos trilhos; o volume e o lado vêm da posição
  const tramLevel = level(0), panner = new StereoPannerNode(audio);
  tramLevel.connect(panner).connect(master);
  loop(new BiquadFilterNode(audio, { type: "lowpass", frequency: 150 }), level(1.1)).connect(tramLevel);
  loop(new BiquadFilterNode(audio, { type: "bandpass", frequency: 2600, Q: 3 }), level(0.07)).connect(tramLevel);
  {
    const click = level(0), tick = audio.createOscillator(), depth = level(0.6);
    tick.type = "square";
    tick.frequency.value = 2.3;
    tick.connect(depth).connect(click.gain);
    loop(new BiquadFilterNode(audio, { type: "bandpass", frequency: 1500, Q: 1.1 }), click).connect(tramLevel);
    tick.start();
  }
  // trânsito: motor de automóvel e cascos de cavalo, também por distância e lado
  const engineLevel = level(0), clopLevel = level(0), trafficPan = new StereoPannerNode(audio);
  engineLevel.connect(trafficPan);
  clopLevel.connect(trafficPan);
  trafficPan.connect(master);
  {
    const motor = audio.createOscillator(), shake = audio.createOscillator(), shakeDepth = level(14);
    motor.type = "sawtooth";
    motor.frequency.value = 46;
    shake.frequency.value = 9;
    shake.connect(shakeDepth).connect(motor.frequency);
    motor.connect(new BiquadFilterNode(audio, { type: "lowpass", frequency: 240 })).connect(engineLevel);
    motor.start();
    shake.start();
    const hoof = level(0), beat = audio.createOscillator(), beatDepth = level(0.6);
    beat.type = "square";
    beat.frequency.value = 2.6;
    beat.connect(beatDepth).connect(hoof.gain);
    loop(new BiquadFilterNode(audio, { type: "bandpass", frequency: 750, Q: 2 }), hoof).connect(clopLevel);
    beat.start();
  }
  const envelope = (volume, seconds) => {
    const gain = audio.createGain();
    gain.gain.setValueAtTime(volume, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + seconds);
    return gain;
  };
  return {
    step() {
      const tap = source(false);
      chain(tap, new BiquadFilterNode(audio, { type: "highpass", frequency: 700 }), envelope(1.6, 0.07));
      tap.start(0, Math.random() * 2, 0.08);
    },
    bell(volume) {
      for (const [frequency, delay] of [[1180, 0], [1760, 0], [1180, 0.22], [1760, 0.22]]) {
        const tone = audio.createOscillator(), gain = audio.createGain();
        tone.frequency.value = frequency;
        gain.gain.setValueAtTime(0, audio.currentTime);
        gain.gain.setValueAtTime(volume * 0.12, audio.currentTime + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + delay + 0.5);
        chain(tone, gain);
        tone.start(audio.currentTime + delay);
        tone.stop(audio.currentTime + delay + 0.55);
      }
    },
    tram(distance, pan) { // 0 m = junto, 55 m = inaudível
      const near = clamp(1 - distance / 55, 0, 1) ** 2;
      tramLevel.gain.setTargetAtTime(near * 0.9, audio.currentTime, 0.2);
      panner.pan.setTargetAtTime(clamp(pan, -1, 1), audio.currentTime, 0.2);
    },
    traffic(kind, distance, pan) { // só o veículo mais próximo soa
      const near = clamp(1 - distance / 40, 0, 1) ** 2, now = audio.currentTime;
      engineLevel.gain.setTargetAtTime(kind === "car" ? near * 0.12 : 0, now, 0.2);
      clopLevel.gain.setTargetAtTime(kind === "cart" ? near * 0.8 : 0, now, 0.2);
      trafficPan.pan.setTargetAtTime(clamp(pan, -1, 1), now, 0.2);
    },
    flutter() { // asas de pombo batendo
      const burst = source(false), gain = audio.createGain();
      for (let k = 0; k < 6; k++) {
        gain.gain.setValueAtTime(0.5, audio.currentTime + k * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.04, audio.currentTime + k * 0.06 + 0.05);
      }
      chain(burst, new BiquadFilterNode(audio, { type: "bandpass", frequency: 1300, Q: 0.8 }), gain);
      burst.start(0, Math.random() * 2, 0.4);
    },
    coo() { // arrulho
      for (const [frequency, delay] of [[430, 0], [360, 0.18], [430, 0.5], [350, 0.68]]) {
        const tone = audio.createOscillator(), gain = audio.createGain(), at = audio.currentTime + delay;
        tone.frequency.setValueAtTime(frequency, at);
        tone.frequency.exponentialRampToValueAtTime(frequency * 0.82, at + 0.16);
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(0.05, at + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
        chain(tone, gain);
        tone.start(at);
        tone.stop(at + 0.22);
      }
    },
    church() { // sino de igreja ao longe: três badaladas graves, abafadas pela distância
      for (let k = 0; k < 3; k++)
        for (const [multiple, volume] of [[1, 0.06], [2.4, 0.03], [3.9, 0.015]]) {
          const tone = audio.createOscillator(), gain = audio.createGain(), filter = new BiquadFilterNode(audio, { type: "lowpass", frequency: 1100 }), at = audio.currentTime + k * 2.6;
          tone.frequency.value = 262 * multiple;
          gain.gain.setValueAtTime(0, at);
          gain.gain.linearRampToValueAtTime(volume, at + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0005, at + 4);
          tone.connect(filter).connect(gain).connect(master);
          tone.start(at);
          tone.stop(at + 4.1);
        }
    },
    mute(on) { master.gain.value = on ? 0 : 1; },
    resume: () => audio.resume().catch(() => {}), // rejeita se o navegador ainda não liberou o som
    pause: () => audio.suspend(),
    close: () => audio.close(),
  };
}

/** Abre o modo caminhar por cima do mapa; city.walk liga a cena na camada 3D. Devolve a função de sair. */
export function startWalk(city, walk, onExit) {
  const root = document.getElementById("walk");
  const [soundButton, exit, qualityButton] = [root.querySelector("#walk-sound"), root.querySelector("#walk-exit"), root.querySelector("#walk-quality")];
  let shownQuality;
  const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;
  const state = { s: 25, off: 0, heading: 0, pitch: 0.06, bob: 0 };
  const forward = walk.street(state.s).dir;
  state.heading = Math.atan2(forward[0], forward[1]);
  const { half } = walk.street(state.s);
  state.off = clamp(half - 0.9, 2.4, half - 0.6); // começa na calçada
  Object.assign(root, { walk, state }); // para os testes
  const held = new Set(), listeners = new AbortController(), on = { signal: listeners.signal };
  const audio = sound();
  let muted = false, last = performance.now(), walked = 0, ring = 3, slide = 1, stuckAt = 0, blocked = 0;

  const KEYS = { w: "forward", arrowup: "forward", s: "back", arrowdown: "back", a: "left", d: "right", arrowleft: "turn-left", arrowright: "turn-right" };
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") return stop();
    const move = KEYS[e.key.toLowerCase()];
    if (move) { held.add(move); e.preventDefault(); }
  }, on);
  addEventListener("keyup", (e) => held.delete(KEYS[e.key.toLowerCase()]), on);
  addEventListener("blur", () => held.clear(), on);
  for (const button of root.querySelectorAll("[data-move]")) {
    button.addEventListener("pointerdown", (e) => { button.setPointerCapture(e.pointerId); held.add(button.dataset.move); }, on);
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
      button.addEventListener(type, () => held.delete(button.dataset.move), on);
  }
  for (const type of ["pointerdown", "keydown"]) addEventListener(type, () => audio.resume(), on);
  document.addEventListener("visibilitychange", () => (document.hidden ? audio.pause() : audio.resume()), on);
  let drag;
  const look = root.querySelector("#walk-look");
  look.addEventListener("pointerdown", (e) => { drag = [e.clientX, e.clientY]; look.setPointerCapture(e.pointerId); }, on);
  look.addEventListener("pointermove", (e) => {
    if (!drag) return;
    state.heading -= (e.clientX - drag[0]) * 0.004;
    state.pitch = clamp(state.pitch + (e.clientY - drag[1]) * 0.004, -0.7, 1.1);
    drag = [e.clientX, e.clientY];
  }, on);
  look.addEventListener("pointerup", () => (drag = undefined), on);
  soundButton.textContent = "Desligar som";
  soundButton.addEventListener("click", () => {
    audio.mute((muted = !muted));
    soundButton.textContent = muted ? "Ligar som" : "Desligar som";
  }, on);
  // qualidade à mão: alta, média, baixa (sem sombra do sol); o texto também acompanha a descida automática
  qualityButton.addEventListener("click", () => { walk.quality = { alta: "media", media: "baixa", baixa: "alta" }[walk.quality]; }, on);
  exit.addEventListener("click", stop, on);

  // pombos arrulhando e, de vez em quando, um sino de igreja ao longe
  let flights = walk.liftoffs;
  const timers = [];
  const later = (task, from, to) => timers.push(setTimeout(() => { if (!document.hidden) task(); later(task, from, to); }, (from + Math.random() * (to - from)) * 1000));
  later(() => audio.coo(), 6, 16);
  later(() => audio.church(), 45, 90);
  timers.push(setTimeout(() => audio.church(), 14000));
  city.walk((renderer, map) => {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const go = (held.has("forward") ? 1 : 0) - (held.has("back") ? 1 : 0);
    const side = (held.has("left") ? 1 : 0) - (held.has("right") ? 1 : 0);
    state.heading += ((held.has("turn-right") ? 1 : 0) - (held.has("turn-left") ? 1 : 0)) * 1.6 * dt;
    if (go || side) {
      const { dir, left } = walk.street(state.s);
      const ahead = [Math.sin(state.heading), Math.cos(state.heading)], leftward = [-ahead[1], ahead[0]];
      const v = [ahead[0] * go + leftward[0] * side, ahead[1] * go + leftward[1] * side];
      const before = state.s;
      const s = clamp(state.s + (v[0] * dir[0] + v[1] * dir[1]) * SPEED * dt, 2, walk.total - 2);
      const wanted = state.off + (v[0] * left[0] + v[1] * left[1]) * SPEED * dt;
      const off = clamp(wanted, -(walk.wallAt(s, -1) - 1.1), walk.wallAt(s, 1) - 1.1); // fachada fica 0,5 m além do contorno: nunca a menos de ~1,6 m
      // cada componente só vale se não encostar no bonde (ou se afastar dele): a pessoa desliza ao lado
      // e nunca a menos de 1,05 m de parede, vitrine ou poste desenhados (ou se afastar deles)
      const hold = Math.min(1, walk.clearance(state.s, state.off)), near = Math.min(1.05, walk.obstacle(state.s, state.off));
      const free = (s2, off2) => walk.clearance(s2, off2) >= hold && walk.obstacle(s2, off2) >= near;
      if (free(s, state.off)) state.s = s;
      if (free(state.s, off)) state.off = off;
      // poste ou quina bem à frente (só tecla "frente"): contorna pelo lado com mais espaço, sem ficar preso
      if (s !== before && state.s === before) {
        stuckAt = now;
        blocked++;
        const room = SPEED * dt * (blocked > 30 ? 3 : 1), lo = -(walk.wallAt(before, -1) - 1.1), hi = walk.wallAt(before, 1) - 1.1;
        for (const sign of [slide, -slide]) {
          const o2 = clamp(state.off + sign * room, lo, hi);
          // preso há ~0,5 s num mínimo local (quina junto a uma esquina): vale ir para o meio da rua mesmo apertado, até 0,7 m
          const squeeze = blocked > 30 && sign === (state.off > 0 ? -1 : 1) && walk.clearance(before, o2) >= hold && walk.obstacle(before, o2) >= 0.7;
          if (o2 !== state.off && (free(before, o2) || squeeze)) { state.off = o2; slide = sign; break; }
        }
      } else if (now - stuckAt > 800) { blocked = 0; slide = state.off > 0 ? -1 : 1; } // livre há um tempo: o próximo desvio vai para o lado do meio da rua
      walked += Math.abs(state.s - before);
      if (walked > 0.7) { walked = 0; audio.step(); }
      if (!calm) state.bob = Math.sin((now / 1000) * 9) * 0.025;
    } else state.bob = 0;
    ring -= dt;
    for (const tram of walk.trams) {
      const gap = Math.abs(tram.s - state.s);
      if (gap < 30 && ring <= 0) { audio.bell(1 - gap / 40); ring = 4 + Math.random() * 5; }
    }
    const { p, left } = walk.street(state.s), eye = plus(p, left, state.off), right = [Math.cos(state.heading), -Math.sin(state.heading)];
    let nearest = 99, pan = 0;
    for (const tram of walk.trams) {
      const at = walk.street(tram.s).p, gap = Math.hypot(at[0] - eye[0], at[1] - eye[1]);
      if (gap < nearest) { nearest = gap; pan = ((at[0] - eye[0]) * right[0] + (at[1] - eye[1]) * right[1]) / 18; }
    }
    audio.tram(nearest, pan);
    let closest = 99, kind = "car", lateral = 0;
    for (const v of walk.vehicles) {
      const at = walk.street(v.s).p, gap = Math.hypot(at[0] - eye[0], at[1] - eye[1]);
      if (gap < closest) { closest = gap; kind = v.kind; lateral = ((at[0] - eye[0]) * right[0] + (at[1] - eye[1]) * right[1]) / 18; }
    }
    audio.traffic(kind, closest, lateral);
    if (walk.liftoffs !== flights) { flights = walk.liftoffs; audio.flutter(); }
    walk.render(renderer, state, dt, now / 1000);
    if (shownQuality !== walk.quality) qualityButton.textContent = `Qualidade: ${(shownQuality = walk.quality) === "media" ? "média" : shownQuality}`;
    map.triggerRepaint();
  });

  document.body.classList.add("walking");
  root.hidden = false;
  exit.focus();

  function stop() {
    listeners.abort();
    timers.forEach(clearTimeout);
    held.clear();
    audio.close();
    city.walk(null);
    walk.dispose();
    root.hidden = true;
    document.body.classList.remove("walking");
    onExit?.();
  }
  return stop;
}
