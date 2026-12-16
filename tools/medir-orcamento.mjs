// Chamadas e triângulos por quadro com cada grupo (pessoas, pássaros, bondes, veículos) escondido, na câmera de entrada.
// Uso: node tools/medir-orcamento.mjs <url com ?debug> x [LxA]
// Quatro câmeras fixas + medidas, para comparar antes e depois de cada fase gráfica.
// Uso: node tools/camera-tests.mjs <url com ?debug> <pasta de saída> [largura,altura]
// Ex.: node tools/camera-tests.mjs "http://localhost:8790/?debug" ../docs/fase0/depois 1200,800
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const [url, out, size = "1200,800"] = process.argv.slice(2), port = 9360;
const exe = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].find(existsSync);
if (!url || !out || !exe) throw new Error("uso: node tools/camera-tests.mjs <url> <pasta> [LxA]; precisa do Microsoft Edge");
mkdirSync(out, { recursive: true });
const edge = spawn(exe, ["--headless=new", `--window-size=${size}`, `--remote-debugging-port=${port}`, `--user-data-dir=${process.env.TEMP}/camera-tests-${Date.now()}`,
  "--no-first-run", "--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-background-timer-throttling", "--disable-gpu-vsync", "--disable-frame-rate-limit", "--js-flags=--expose-gc", "about:blank"], { stdio: "ignore" });
const sleep = (t) => new Promise((r) => setTimeout(r, t));
let page;
for (let i = 0; i < 60 && !page; i++) { await sleep(500); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch {} }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const errors = [];
const send = (method, params = {}) => new Promise((res) => {
  const n = ++id, on = (e) => { const m = JSON.parse(e.data); if (m.id === n) { ws.removeEventListener("message", on); res(m.result); } };
  ws.addEventListener("message", on); ws.send(JSON.stringify({ id: n, method, params }));
});
ws.addEventListener("message", (e) => {
  const m = JSON.parse(e.data);
  if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.description || a.value).join(" "));
});
await send("Runtime.enable"); await send("Page.enable");
await send("Page.navigate", { url });
const run = async (code, wait = 500) => { const r = await send("Runtime.evaluate", { expression: code, awaitPromise: true, returnByValue: true }); await sleep(wait); return r.result?.value; };
const shot = async (name) => writeFileSync(`${out}/${name}.jpg`, Buffer.from((await send("Page.captureScreenshot", { format: "jpeg", quality: 80 })).data, "base64"));
const click = (sel) => `document.querySelector('${sel}')?.click()`;
// quadros por segundo e, por quadro, chamadas e triângulos de todas as passagens (sombra incluída) durante 3 s
const measure = (name) => run(`(async()=>{const i=window.__odyssey?.renderer.info;if(i){i.autoReset=false;i.reset()}let n=0,t0=performance.now();const tick=()=>{n++;if(performance.now()-t0<3000)requestAnimationFrame(tick)};requestAnimationFrame(tick);await new Promise(r=>setTimeout(r,3100));
  const out={camera:'${name}',fps:Math.round(n/((performance.now()-t0)/1000)),calls:i&&Math.round(i.render.calls/n),triangles:i&&Math.round(i.render.triangles/n),geometries:i?.memory.geometries,textures:i?.memory.textures};if(i)i.autoReset=true;return out})()`, 0);
const q = (body) => `(()=>{const r=document.getElementById('walk'),S=r.state,W=r.walk;for(const t of W.trams)t.s=W.total+500;for(const v of W.vehicles)v.s=W.total+500;${body}})()`;
const face = (s, side, gap, pitch = 0) => q(`const k=W.street(${s});S.s=${s};S.off=${side}*(W.wallAt(${s},${side})-${gap});S.heading=Math.atan2(k.left[0]*${side},k.left[1]*${side});S.pitch=${pitch}`);

await sleep(14000);
await run(click("#walk-start"), 9000);
const info = (name) => run(`(async()=>{const i=window.__odyssey.renderer.info;i.autoReset=false;i.reset();await new Promise(r=>{let n=0;const t=()=>{if(++n<30)requestAnimationFrame(t);else r()};t()});const o={calls:Math.round(i.render.calls/30),tris:Math.round(i.render.triangles/30)};i.autoReset=true;return JSON.stringify(o)})()`, 200);
const hide = (pick, on) => run(`(()=>{const W=document.getElementById('walk').walk;const set=(o,v)=>o.traverse(c=>{c.visible=v});${pick}})()`, 300);
const rows = {};
const groups = {
  pessoas: `W.scene.children.filter(c=>c.isInstancedMesh&&c.count>=70).forEach(c=>c.visible=V)`,
  passaros: `W.scene.children.filter(c=>c.isInstancedMesh&&c.count<70).forEach(c=>c.visible=V)`,
  bondes: `W.trams.forEach(t=>set(t.group,V))`,
  veiculos: `W.vehicles.forEach(t=>set(t.group,V))`,
};
await run(`(()=>{const r=document.getElementById('walk'),S=r.state,W=r.walk;const k=W.street(6);S.s=6;S.off=0;S.heading=Math.atan2(k.dir[0],k.dir[1]);})()`, 1500);
rows.base = await info("base");
for (const [name, code] of Object.entries(groups)) {
  await hide(`const V=false;${code}`); rows[name] = await info(name); await hide(`const V=true;${code}`);
}
await run(`(()=>{const W=document.getElementById('walk').walk;const n={};W.scene.children.forEach(c=>{const k=c.isInstancedMesh?'inst':c.isGroup?'group':c.isMesh?'mesh':c.type;n[k]=(n[k]||0)+1});return JSON.stringify(n)})()`, 100).then((v)=>rows.cena=v);
console.log(JSON.stringify({ size, rows, errors }, null, 1));
edge.kill(); process.exit(0);
