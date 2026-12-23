// Renderiza a legenda animada quadro a quadro no Chrome (CDP), fundo transparente.
// Uso: node render.mjs <timeline.json> <pagina.html> <pasta_saida> <total_s>
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const [tlPath, htmlPath, outDir, totalS] = process.argv.slice(2);
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const FPS = 30, W = 1080, H = 1920, PORT = 9333 + Math.floor(Math.random() * 500);
mkdirSync(outDir, { recursive: true });

const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${outDir}/.perfil`, "about:blank"], { stdio: "ignore" });

let alvo;
for (let i = 0; i < 50 && !alvo; i++) {
  await sleep(200);
  try { alvo = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(t => t.type === "page"); } catch {}
}
const ws = new WebSocket(alvo.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener("open", r));
let id = 0; const pend = new Map();
ws.addEventListener("message", e => { const m = JSON.parse(e.data); if (pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const cdp = (method, params = {}) => new Promise(r => { const k = ++id; pend.set(k, r); ws.send(JSON.stringify({ id: k, method, params })); });

await cdp("Page.enable");
await cdp("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
await cdp("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
await cdp("Page.navigate", { url: `file://${htmlPath}` });
await sleep(800);
const tl = readFileSync(tlPath, "utf8");
await cdp("Runtime.evaluate", { expression: `iniciar(${tl}); document.fonts.ready`, awaitPromise: true });

const n = Math.round(Number(totalS) * FPS);
for (let f = 0; f < n; f++) {
  await cdp("Runtime.evaluate", { expression: `quadro(${f / FPS})` });
  const r = await cdp("Page.captureScreenshot", { format: "png", fromSurface: true });
  writeFileSync(`${outDir}/f${String(f).padStart(4, "0")}.png`, Buffer.from(r.result.data, "base64"));
}
ws.close(); chrome.kill();
console.log("quadros", n);
