// ============================================================================
// bytes-rtdb.mjs — Presupuesto de descargas RTDB por página (ahorro de cuota).
// ----------------------------------------------------------------------------
// Firebase falso que resuelve cada consulta como el servidor de la RTDB
// (firebase-falso-consultas/) y cuenta los bytes que recibe la página, con datos
// de volumen planta (datos-volumen.mjs: 400 equipos, 12 meses TAG, 140 mil
// lecturas Dynamox, 3000 hallazgos con fotos ya migradas: solo URLs). Tres fases por página:
//   fria    = IndexedDB vacía (primera visita del navegador)
//   tibia   = recarga con la copia local vigente
//   vencida = recarga pidiendo todo fresco («Actualizar ahora», igual que copias vencidas)
// Falla si una fase pasa su presupuesto (AGENTS.md → «Presupuesto de bytes RTDB»).
// Además: sin red, la página con copia local abre sin errores. Nada sale a la base real.
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { datosPlanta } from './datos-volumen.mjs';
import { consulta } from './firebase-falso-consultas/servidor.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '../..', process.env.SITIO || '.');
const FALSO = path.join(AQUI, 'firebase-falso-consultas');
const ESPERA = Number(process.env.ESPERA_MS || 4000);

// Presupuestos en KB por fase (fria / tibia / vencida). Ver AGENTS.md. Portal, Hallazgos y Centro 360°
// incluyen las fotos de los hallazgos ya migradas (URL + miniatura w_400 por adjunto, sin Base64).
const PRESUPUESTO = {
  'mediciones-tag.html?mh=MH2000': [17000, 100, 150],
  'control-sap.html': [500, 80, 480],
  'index.html': [3700, 530, 3700],
  'hallazgos.html': [3100, 510, 3100],
  'seguimientos.html': [320, 20, 320],
  'centro-operaciones.html?mh=MH2000': [3650, 630, 3650]
};
const PAGINAS = (process.env.PAGINAS ? process.env.PAGINAS.split(',') : Object.keys(PRESUPUESTO));

const D = datosPlanta();
// Fotos de hallazgos: solo URLs (ver AGENTS.md › «Fotos de hallazgos: nunca Base64 en la RTDB»).
const conBase64 = new Set();
const FOTOS = Object.values(D.moncon_hallazgos_v4 || {}).filter((h) => h && (h.foto || h.adjuntos)).length;
const QC = new Map();
let sinRed = false;
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const srv = http.createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/__q') {
    let b = ''; for await (const ch of req) b += ch;
    if (sinRed) { res.writeHead(503); res.end('sin red'); return; }
    if (!QC.has(b)) { const { p: ruta, c } = JSON.parse(b); QC.set(b, consulta(D, ruta, c)); if (/data:image|;base64,/.test(QC.get(b))) conBase64.add(ruta); }
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(QC.get(b)); return;
  }
  if (p.startsWith('/__falso/')) { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end(fs.readFileSync(path.join(FALSO, path.basename(p)))); return; }
  const f = path.join(RAIZ, p === '/' ? 'index.html' : p);
  if (!f.startsWith(RAIZ) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${srv.address().port}/`;

const nav = await chromium.launch();
let fallas = 0;
const ok = (c, m) => { console.log(`${c ? 'OK  ' : 'FALLA'} ${m}`); if (!c) fallas++; };
const filas = [];
try {
  for (const pagina of PAGINAS) {
    const ctx = await nav.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(() => { globalThis.__sinDemora = true; try { localStorage.setItem('moncon_recorrido_portal_v1', '1'); } catch { /* sin storage */ } });
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => {
      const m = route.request().url().match(/gstatic\.com\/firebasejs\/[^/]+\/firebase-(app|database|auth|storage)\.js/);
      if (!m) return route.abort();
      const body = fs.readFileSync(path.join(FALSO, `sdk-${m[1]}.js`), 'utf8').replace(/from '\.\/estado\.js'/g, `from '${BASE}__falso/estado.js'`);
      return route.fulfill({ contentType: 'text/javascript', body });
    });
    const page = await ctx.newPage();
    const errores = [];
    page.on('pageerror', (e) => errores.push(String(e).slice(0, 200)));
    const kb = {};
    for (const fase of ['fria', 'tibia', 'vencida']) {
      if (fase === 'vencida') await page.evaluate(() => sessionStorage.setItem('moncon_forzar_red', '1'));
      if (fase === 'fria') await page.goto(BASE + pagina, { waitUntil: 'load', timeout: 60000 });
      else await page.reload({ waitUntil: 'load' });
      await page.waitForTimeout(ESPERA);
      const fb = await page.evaluate(() => globalThis.__fbBytes || []);
      kb[fase] = Math.round(fb.reduce((a, f) => a + f.bytes, 0) / 1024);
    }
    const [pf, pt, pv] = PRESUPUESTO[pagina] || [Infinity, Infinity, Infinity];
    ok(kb.fria <= pf, `${pagina} fría ${kb.fria} KB ≤ ${pf}`);
    ok(kb.tibia <= pt, `${pagina} tibia ${kb.tibia} KB ≤ ${pt}`);
    ok(kb.vencida <= pv, `${pagina} vencida ${kb.vencida} KB ≤ ${pv}`);
    // Sin red: con la copia local la página abre sin errores.
    sinRed = true;
    await page.reload({ waitUntil: 'load' });
    await page.waitForTimeout(1500);
    sinRed = false;
    ok(!errores.length, `${pagina} sin errores de página (también sin red)${errores.length ? ': ' + errores[0] : ''}`);
    filas.push({ pagina, ...kb });
    await ctx.close();
  }
} finally {
  await nav.close(); srv.close();
}
ok(FOTOS > 0, `datos de volumen con ${FOTOS} hallazgos con fotos (URLs de Cloudinary)`);
ok(conBase64.size === 0, `ninguna respuesta de la RTDB trae Base64${conBase64.size ? ': ' + [...conBase64].join(', ') : ''}`);
if (process.env.SALIDA) fs.writeFileSync(process.env.SALIDA, JSON.stringify(filas, null, 1));
console.log(fallas ? `bytes-rtdb: ${fallas} falla(s)` : 'bytes-rtdb: todo OK');
process.exit(fallas ? 1 : 0);
