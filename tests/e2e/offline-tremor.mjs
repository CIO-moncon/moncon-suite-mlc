// ============================================================================
// offline-tremor.mjs — Las páginas React + Tremor (portal, Mediciones, Espectros y las de
// la tanda 1: Árbol, Órbitas, Prueba Dynamox, Fichas, Confiabilidad; scripts/sw-tremor.mjs)
// deben abrir sin red con el SW recién instalado (misma preparación que
// offline-terreno.mjs; además se vuelve a abrir terreno.html al final).
// ----------------------------------------------------------------------------
// Simula lo que pasa tras un deploy: el SW nuevo se instala limpio (la caché
// anterior se borra al subir CACHE_VERSION), se corta la red y se abre
// terreno.html. Falla si algún recurso del mismo origen no sale de la caché
// o si la página queda en blanco. Usa "localhost" porque sw.js no intercepta
// 127.0.0.1 (BYPASS_HOSTS). SITIO=dist prueba la versión compilada.
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { PAGINAS_TREMOR } from '../../scripts/sw-tremor.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..', process.env.SITIO || '.');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const srv = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(RAIZ, p === '/' ? 'index.html' : p);
  if (!f.startsWith(RAIZ) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const BASE = `http://localhost:${srv.address().port}/`;
const nav = await chromium.launch();
const ctx = await nav.newContext();
// Firebase falso (como en humo.mjs), con estado.js en línea. Se deja en la caché CDN del SW
// (moncon-cdn-v<CDN_VERSION> no se borra al publicar), igual que lo dejó una visita anterior con red.
// El nombre se lee de sw.js: al subir CDN_VERSION (B3, 2026-12-26) la caché v1 se descarta.
const swTexto = fs.readFileSync(path.join(RAIZ, 'sw.js'), 'utf8');
const mCdn = swTexto.match(/const CDN_VERSION = (\d+);/);
const CDN_CACHE = mCdn ? `moncon-cdn-v${mCdn[1]}` : (swTexto.match(/const CDN_CACHE = '([^']+)'/) || [])[1] || 'moncon-cdn-v1';
const FALSO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'firebase-falso');
const { DATOS_PRUEBA } = await import('./datos-prueba.mjs');
await ctx.addInitScript((datos) => { globalThis.__monconDatos = datos; globalThis.__monconEscrituras = []; try { localStorage.setItem('moncon_recorrido_portal_v1', '1'); } catch (_) {} }, DATOS_PRUEBA);
// El resto de los CDNs (Chart.js, Leaflet, fuentes) no responde: sin red de verdad.
await ctx.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
const estadoFalso = fs.readFileSync(path.join(FALSO, 'estado.js'), 'utf8');
const sdkFalso = Object.fromEntries(['app', 'database', 'auth', 'storage'].map((n) => {
  const cuerpo = fs.readFileSync(path.join(FALSO, `${n}.js`), 'utf8');
  return [`https://www.gstatic.com/firebasejs/10.12.0/firebase-${n}.js`, /from '\.\/estado\.js'/.test(cuerpo) ? estadoFalso + '\n' + cuerpo.replace(/^import .*from '\.\/estado\.js';?$/m, '') : cuerpo];
}));
const page = await ctx.newPage();
await page.goto(BASE + 'manifest.webmanifest');
await page.evaluate(async () => { await navigator.serviceWorker.register('./sw.js'); await navigator.serviceWorker.ready; });
await page.waitForFunction(async () => {
  const c = await caches.open((await caches.keys()).find((k) => k.startsWith('moncon-suite')) || 'x');
  return (await c.keys()).length > 30;
}, null, { timeout: 20000 });
await page.evaluate(async ({ sdk, nombre }) => {
  const c = await caches.open(nombre);
  for (const [url, cuerpo] of Object.entries(sdk)) await c.put(url, new Response(cuerpo, { headers: { 'Content-Type': 'text/javascript' } }));
}, { sdk: sdkFalso, nombre: CDN_CACHE });
await page.waitForTimeout(1500);
srv.closeAllConnections();
await new Promise((r) => srv.close(r));

// Sin red de verdad también para el navegador (navigator.onLine = false), como en terreno.
await ctx.setOffline(true);
const PAGINAS = [...PAGINAS_TREMOR, 'terreno.html'];
let malas = 0;
for (const pg of PAGINAS) {
  const p2 = await ctx.newPage();
  const fallidas = [];
  p2.on('requestfailed', (q) => { if (q.url().startsWith(BASE)) fallidas.push(q.url().replace(BASE, '')); });
  p2.on('response', (r) => { if (r.url().startsWith(BASE) && r.status() >= 400) fallidas.push(`${r.status()} ${r.url().replace(BASE, '')}`); });
  const errores = [];
  p2.on('pageerror', (e) => errores.push(String(e.message || e).slice(0, 160)));
  await p2.goto(BASE + pg, { waitUntil: 'load', timeout: 20000 });
  await p2.waitForFunction(() => !document.documentElement.classList.contains('auth-pending'), null, { timeout: 15000 }).catch(() => {});
  await p2.waitForTimeout(2500);
  const estado = await p2.evaluate(() => ({
    controlado: !!navigator.serviceWorker.controller,
    texto: document.body.innerText.trim().length,
    tremor: document.getElementById('tremorRaiz') ? document.getElementById('tremorRaiz').childElementCount : -1
  }));
  let flujo = '';
  if (pg === 'terreno.html') {
    // Flujo de Terreno sin red: un reporte se guarda en el teléfono y queda en la cola.
    await p2.fill('#tEquipo', 'MH5101');
    await p2.evaluate(() => { const a = document.getElementById('tArea'); const o = [...a.options].find((x) => x.value); a.value = o ? o.value : ''; a.dispatchEvent(new Event('change', { bubbles: true })); });
    await p2.fill('#tDescripcion', 'Prueba sin red: ruido en rodamiento lado acople');
    await p2.click('#tSubmitBtn');
    await p2.waitForFunction(() => (document.getElementById('tQueueList') || {}).innerText?.includes('MH5101'), null, { timeout: 8000 }).catch(() => {});
    flujo = await p2.evaluate(() => ((document.getElementById('tQueueList') || {}).innerText || '').includes('MH5101') ? 'reporte en cola' : 'SIN reporte en cola');
  }
  const ok = estado.controlado && estado.texto > 0 && !fallidas.length && (pg === 'terreno.html' ? flujo === 'reporte en cola' : estado.tremor > 0);
  if (!ok) malas++;
  console.log(`${pg} sin red: controlado=${estado.controlado} texto=${estado.texto} tremor=${estado.tremor} fallidas=${fallidas.length} errores=${errores.length}${flujo ? ' ' + flujo : ''} ${ok ? 'OK' : 'FALLA'}`);
  for (const f of fallidas) console.log('  falló', f);
  for (const e of errores) console.log('  error', e);
  await p2.close();
}
await nav.close();
if (malas) { console.error(`${malas} página(s) no abren sin red: revisa APP_SHELL_URLS (scripts/sw-tremor.mjs).`); process.exit(1); }
console.log(`OK: las ${PAGINAS_TREMOR.length} páginas React + Tremor y Terreno abren sin red desde la precarga del SW.`);
