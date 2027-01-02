// ============================================================================
// movimiento.mjs — e2e de js/movimiento-core.js (gráficos y animaciones que no
// gastan CPU/GPU cuando no se ven). Firebase falso, sin escrituras a la base.
//  1. Movimiento reducido: el Portal sin animaciones CSS infinitas corriendo; en
//     Confiabilidad Chart.defaults.animation = false y cada gráfico sin animación.
//  2. Pestaña oculta: 0 callbacks de rAF y de setInterval y 0 animaciones corriendo
//     en 3 s (contadores); al volver, el reloj del Portal se pone al día al tiro y un
//     spinner vuelve a girar; fuera de la vista se pausa y al entrar corre.
//  3. Esqueleto de carga que no llega (clima sin red): deja de brillar a los 10 s y
//     el Portal queda sin recálculos de estilo en reposo.
//  4. Gráficos dibujados al entrar en vista (móvil 412 px, densidad 3): cada lienzo
//     tiene píxeles pintados y densidad 2 (tope) en los grandes.
//  5. PDF intacto: el PDF del Centro 360° (MH2704) sale con sus imágenes de gráficos.
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { DATOS_PRUEBA } from './datos-prueba.mjs';
import { DATOS_RESULTADOS, servirChartLocal } from './resultados-vista.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FALSO = path.join(RAIZ, 'tests/e2e/firebase-falso');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const servidor = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const raizSitio = process.env.SITIO && !p.startsWith('/tests/') ? path.join(RAIZ, process.env.SITIO) : RAIZ;
  const f = path.join(raizSitio, p === '/' ? 'index.html' : p);
  if (!f.startsWith(RAIZ) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${servidor.address().port}/`;
const navegador = await chromium.launch();
const fallas = [];
const ok = (cond, msg) => { if (cond) console.log('  ok', msg); else { console.log('  FALLA', msg); fallas.push(msg); } };

const CONTADORES = () => {
  const g = globalThis; g.__cont = { raf: 0, int: 0 };
  const rAF = g.requestAnimationFrame.bind(g); g.requestAnimationFrame = (cb) => rAF((t) => { g.__cont.raf++; cb(t); });
  const sI = g.setInterval.bind(g); g.setInterval = (cb, ms, ...a) => sI((...b) => { g.__cont.int++; return typeof cb === 'function' ? cb(...b) : undefined; }, ms, ...a);
  g.__ocultar = (si) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (si ? 'hidden' : 'visible') });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => si });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  g.__infinitasCorriendo = () => document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.getTiming().iterations === Infinity).length;
};

async function abrir(pagina, { datos = DATOS_PRUEBA, contexto = {}, esperar = 1500 } = {}) {
  const ctx = await navegador.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 }, acceptDownloads: true, ...contexto });
  await ctx.addInitScript((d) => { globalThis.__monconDatos = d; globalThis.__monconEscrituras = []; try { localStorage.setItem('moncon_recorrido_portal_v1', '1'); } catch (_) { /* */ } }, datos);
  await ctx.addInitScript(CONTADORES);
  await ctx.route(/gstatic\.com\/firebasejs\/[^/]+\/firebase-(app|database|auth|storage)\.js/, (route) => {
    const nombre = route.request().url().match(/firebase-(app|database|auth|storage)\.js/)[1];
    route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(FALSO, `${nombre}.js`), 'utf8').replace(/from '\.\/estado\.js'/g, `from '${BASE}tests/e2e/firebase-falso/estado.js'`) });
  });
  // Sin red para el clima (como en faena sin Internet): su esqueleto queda esperando.
  await ctx.route(/firebaseio\.com|googleapis\.com\/identitytoolkit|workers\.dev|open-meteo/, (route) => route.abort());
  await ctx.route(/api\.github\.com/, (route) => route.fulfill({ contentType: 'application/json', body: '[]' }));
  // Librerías de CDN (jsPDF, Chart.js) por la red de Node: sirve igual en CI y en entornos
  // donde el navegador de prueba no sale a Internet. Chart.js local si existe (servirChartLocal).
  await ctx.route(/cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|cdn\.sheetjs\.com/, async (route) => {
    try { const r = await route.fetch(); await route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } }); } catch (_) { await route.abort(); }
  });
  await servirChartLocal(ctx);
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  const t0 = Date.now();
  await page.goto(BASE + pagina, { waitUntil: 'load', timeout: 45000 });
  await page.waitForFunction(() => !document.documentElement.classList.contains('auth-pending'), null, { timeout: 20000 });
  await page.waitForTimeout(esperar);
  return { ctx, page, errores, t0 };
}
const escrituras = (page) => page.evaluate(() => (globalThis.__monconEscrituras || []).filter((e) => !/^(moncon_presencia_v1|moncon_auditoria_v1|historial_visitas|moncon_visitas)/.test(e.path)).length);

// 1. Movimiento reducido ------------------------------------------------------
const SOLO = process.env.SOLO || '12345';
console.log('1. prefers-reduced-motion');
if (SOLO.includes('1')) {
  const { ctx, page, errores } = await abrir('index.html', { contexto: { reducedMotion: 'reduce' } });
  ok(await page.evaluate(() => !!(globalThis.__monconMovimiento && globalThis.__monconMovimiento.reducido())), 'el módulo detecta movimiento reducido');
  ok(await page.evaluate(() => globalThis.__infinitasCorriendo()) === 0, 'Portal: 0 animaciones CSS infinitas corriendo');
  ok(!errores.length, 'Portal sin errores JS ' + errores.join('; '));
  await ctx.close();
}
if (SOLO.includes('1')) {
  const { ctx, page, errores } = await abrir('confiabilidad.html', { contexto: { reducedMotion: 'reduce' }, esperar: 3000 });
  const r = await page.evaluate(() => {
    const C = globalThis.Chart; if (!C) return null;
    const inst = Object.values(C.instances || {});
    return { def: C.defaults.animation, n: inst.length, sinAnim: inst.every((ch) => ch.options.animation === false) };
  });
  ok(r && r.def === false, 'Chart.defaults.animation = false');
  ok(r && r.n > 0 && r.sinAnim, `cada gráfico sin animación (${r ? r.n : 0} gráficos)`);
  ok(!errores.length, 'Confiabilidad sin errores JS ' + errores.join('; '));
  await ctx.close();
}

// 2 y 3. Pestaña oculta, vista y esqueleto ------------------------------------
console.log('2. pestaña oculta / fuera de vista / 3. esqueleto');
if (SOLO.includes('2')) {
  const { ctx, page, errores, t0 } = await abrir('index.html', { esperar: 1200 });
  const cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable');
  const met = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  // Spinner de prueba (fa-spin, animación infinita de la suite) arriba de todo.
  await page.evaluate(() => { const i = document.createElement('i'); i.id = 'movPrueba'; i.className = 'fa-solid fa-spinner fa-spin'; document.body.prepend(i); });
  await page.waitForTimeout(300);
  const estadoSpinner = () => page.evaluate(() => { const a = document.getElementById('movPrueba').getAnimations()[0]; return a ? a.playState : 'sin'; });
  ok(await estadoSpinner() === 'running', 'spinner corre a la vista');
  ok(await page.evaluate(() => globalThis.__infinitasCorriendo()) >= 2, 'esqueleto del clima (sin red) brilla al abrir');
  await page.evaluate(() => globalThis.__ocultar(true));
  await page.waitForTimeout(200);
  const c0 = await page.evaluate(() => ({ ...globalThis.__cont })); const m0 = await met();
  await page.waitForTimeout(3000);
  const c1 = await page.evaluate(() => ({ ...globalThis.__cont })); const m1 = await met();
  ok(c1.raf - c0.raf === 0, `oculta: 0 callbacks de rAF en 3 s (${c1.raf - c0.raf})`);
  ok(c1.int - c0.int === 0, `oculta: 0 callbacks de setInterval en 3 s (${c1.int - c0.int})`);
  ok(await page.evaluate(() => globalThis.__infinitasCorriendo()) === 0, 'oculta: 0 animaciones infinitas corriendo');
  ok(m1.RecalcStyleCount - m0.RecalcStyleCount <= 2, `oculta: sin repintado por animaciones (${m1.RecalcStyleCount - m0.RecalcStyleCount} recálculos de estilo)`);
  await page.evaluate(() => { const t = document.getElementById('welcomeTime'); if (t) t.textContent = 'VIEJA'; });
  await page.evaluate(() => globalThis.__ocultar(false));
  await page.waitForTimeout(100);
  ok(await page.evaluate(() => { const t = document.getElementById('welcomeTime'); return !!t && /\d\d:\d\d/.test(t.textContent) && !t.textContent.includes('VIEJA'); }), 'al volver el reloj se pone al día al tiro (sin esperar 30 s)');
  ok(await estadoSpinner() === 'running', 'al volver el spinner corre otra vez');
  await page.evaluate(() => document.getElementById('movPrueba').style.setProperty('position', 'absolute'));
  await page.evaluate(() => { const s = document.getElementById('movPrueba'); s.style.setProperty('top', (document.documentElement.scrollHeight + 2000) + 'px'); document.body.style.setProperty('min-height', (document.documentElement.scrollHeight + 3000) + 'px'); });
  await page.waitForTimeout(500);
  ok(await estadoSpinner() === 'paused', 'fuera de la vista: el spinner se pausa');
  await page.evaluate(() => document.getElementById('movPrueba').scrollIntoView());
  await page.waitForTimeout(500);
  ok(await estadoSpinner() === 'running', 'al entrar en vista vuelve a correr');
  await page.evaluate(() => { document.getElementById('movPrueba').remove(); window.scrollTo(0, 0); });
  // 3. El esqueleto del clima lleva más de 10 s vacío: deja de brillar.
  const falta = 10600 - (Date.now() - t0); if (falta > 0) await page.waitForTimeout(falta);
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => globalThis.__infinitasCorriendo()) === 0, 'esqueleto que no llegó: deja de brillar a los 10 s (visible)');
  const m2 = await met(); await page.waitForTimeout(2000); const m3 = await met();
  ok(m3.RecalcStyleCount - m2.RecalcStyleCount <= 2, `Portal en reposo sin recálculos de estilo (${m3.RecalcStyleCount - m2.RecalcStyleCount} en 2 s)`);
  ok(!errores.length, 'Portal sin errores JS ' + errores.join('; '));
  ok(await escrituras(page) === 0, 'sin escrituras a la base');
  await ctx.close();
}

// 4. Gráficos al entrar en vista, tope de densidad ------------------------------
console.log('4. gráficos al entrar en vista (412 px, densidad 3)');
for (const pagina of SOLO.includes('4') ? ['confiabilidad.html', 'sensores-dynamox.html'] : []) {
  const { ctx, page, errores } = await abrir(pagina, { contexto: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, esperar: 3000 });
  const ids = await page.evaluate(() => Object.values((globalThis.Chart && globalThis.Chart.instances) || {}).map((ch) => ch.canvas.id).filter(Boolean));
  ok(ids.length > 0, `${pagina}: hay gráficos (${ids.length})`);
  for (const id of ids) {
    await page.evaluate((i) => document.getElementById(i).scrollIntoView({ block: 'center' }), id);
    await page.waitForTimeout(400);
    const r = await page.evaluate((i) => {
      const c = document.getElementById(i); const ch = globalThis.Chart.getChart(c);
      const x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let pintados = 0;
      for (let k = 3; k < x.length; k += 4 * 16) if (x[k]) pintados++;
      return { pintados, dpr: ch.currentDevicePixelRatio, ancho: c.clientWidth, alto: c.clientHeight };
    }, id);
    ok(r.pintados > 0, `${pagina} #${id}: dibujado al entrar en vista`);
    const grande = r.ancho * r.alto >= 60000;
    ok(grande ? r.dpr === 2 : r.dpr <= 3, `${pagina} #${id}: densidad ${r.dpr} (${r.ancho}×${r.alto}, ${grande ? 'grande → tope 2' : 'chico'})`);
  }
  ok(!errores.length, `${pagina} sin errores JS ` + errores.join('; '));
  await ctx.close();
}

// 5. PDF intacto ----------------------------------------------------------------
console.log('5. PDF del Centro 360° con gráficos');
if (SOLO.includes('5')) {
  const { ctx, page, errores } = await abrir('centro-operaciones.html?mh=MH2704', { datos: DATOS_RESULTADOS, contexto: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, esperar: 4000 });
  page.on('console', (m) => { if (/error|warn/i.test(m.type())) console.log('   consola:', m.text().slice(0, 160)); });
  const [descarga] = await Promise.all([page.waitForEvent('download', { timeout: 45000 }), page.click('#coBtnPdf')]);
  const archivo = path.join(os.tmpdir(), `movimiento-centro-${process.pid}.pdf`);
  await descarga.saveAs(archivo);
  const tam = fs.statSync(archivo).size;
  let imagenes = -1; let texto = '';
  try { imagenes = execFileSync('pdfimages', ['-list', archivo], { encoding: 'utf8' }).trim().split('\n').length - 2; texto = execFileSync('pdftotext', [archivo, '-'], { encoding: 'utf8' }); } catch (_) { /* sin poppler */ }
  ok(tam > 20000, `PDF generado (${Math.round(tam / 1024)} KB)`);
  if (imagenes >= 0) { ok(imagenes >= 2, `PDF con imágenes de gráficos (${imagenes})`); ok(/MH2704/.test(texto), 'PDF del equipo MH2704'); } else console.log('  (sin pdfimages: solo se revisa el tamaño)');
  ok(!errores.length, 'Centro 360° sin errores JS ' + errores.join('; '));
  await ctx.close();
}

await navegador.close();
servidor.close();
if (fallas.length) { console.error(`\n${fallas.length} falla(s):\n- ` + fallas.join('\n- ')); process.exit(1); }
console.log('\nmovimiento: todo OK');
