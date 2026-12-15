// Quatro câmeras fixas + medidas, para comparar antes e depois de cada fase gráfica.
// Uso: node tools/camera-tests.mjs <url com ?debug> <pasta de saída> [largura,altura]
// Ex.: node tools/camera-tests.mjs "http://localhost:8790/?debug" ../docs/fase0/depois 1200,800
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const [url, out, size = "1200,800"] = process.argv.slice(2), port = 9346;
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
const rows = [];
await run(click("#walk-start"), 9000);                                       // 1. início da Rua 15, como o visitante entra
await shot("1-inicio-rua15"); rows.push(await measure("1-inicio-rua15"));
await run(face(150, 1, 1.9), 1500);                                          // 2. vitrine de perto
await shot("2-vitrine"); rows.push(await measure("2-vitrine"));
await run(face(100, -1, 5, 0.08), 1500);                                     // 3. fachadas de frente
await shot("3-fachadas"); rows.push(await measure("3-fachadas"));
await run(face(150, 1, 5, 0.08), 1500);                                      // 5. trecho-piloto (Fase 2), de frente
await shot("5-piloto-frente"); rows.push(await measure("5-piloto-frente"));
await run(q(`const k=W.street(118);S.s=118;S.off=W.wallAt(118,1)-2.6;S.heading=Math.atan2(k.dir[0],k.dir[1]);S.pitch=0.04`), 1500); // 6. trecho-piloto, olhando ao longo da rua
await shot("6-piloto-obliqua"); rows.push(await measure("6-piloto-obliqua"));
await run(click("#walk-exit, #walk .exit, #walk-leave"), 1500);              // 4. "Ver deste ponto" no Anhangabaú
await run(`(async()=>{const w=()=>new Promise(r=>setTimeout(r,500));document.getElementById('card-close')?.click();await w();[...document.querySelectorAll('#places button')].find(b=>b.textContent.includes('Anhanga'))?.click();await w();document.querySelector('#card .action')?.click();await w();await w();const s=document.querySelector('#card input[type=range]');if(s){s.value=40;s.dispatchEvent(new Event('input'))}})()`, 4500);
await shot("4-anhangabau"); rows.push(await measure("4-anhangabau"));
writeFileSync(`${out}/medidas.json`, JSON.stringify({ url, size, rows, errors }, null, 1));
console.log(JSON.stringify({ rows, errors }, null, 1));
edge.kill(); process.exit(0);
