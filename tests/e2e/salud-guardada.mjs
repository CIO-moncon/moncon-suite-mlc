// ============================================================================
// salud-guardada.mjs — Centro 360°: índice de salud guardado (etapa 4) con el
// Firebase falso (nada sale a la base real).
// ----------------------------------------------------------------------------
// - Interruptor apagado (como viene en el repo): lee solo equipos_resumen_v1/{MH}/salud/actual
//   y moncon_fichas_equipo_v1/saludHistorial/{MH} con orderByKey + limitToLast(90), dibuja la tendencia 30/90 días, los cambios de banda o saltos ≥ 10 puntos
//   entran en la línea de tiempo y NO escribe nada en la base.
// - Sin historial: «Sin historial aún», sin gráfico ni errores.
// - Interruptor encendido (se sirve el módulo con escribirSaludGuardada: true): un solo
//   update() del historial (día de hoy de Chile y el día viejo > 400 días en null,
//   encontrado con endBefore + limitToFirst) y otro de equipos_resumen_v1/MH2704/salud
//   con «actual»; al volver a calcular el mismo día no repite. Ninguna otra ruta.
// - 390 px claro y oscuro: no desborda, axe (wcag2a/aa) sin violaciones en la
//   tendencia. Capturas en $CAPTURAS (si se define).
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { datosSalud } from './datos-salud.mjs';
import { servirChartLocal } from './resultados-vista.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '../..', process.env.SITIO || '.');
const FALSO = path.resolve(AQUI, 'firebase-falso');
const CAPTURAS = process.env.CAPTURAS || '';
const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const DIA = 86400000;
const hoyCl = (ms = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date(ms));
const diaCl = (n) => hoyCl(Date.now() - n * DIA);
const RUTA = 'equipos_resumen_v1/MH2704/salud';
const RUTA_H = 'moncon_fichas_equipo_v1/saludHistorial/MH2704';
const VIEJO = diaCl(500);

// Historial de MH2704: 95 saludable (120 a 41 días), 88 precaución (40 a 21), 70 alerta (20 a 2) y un día de hace
// 500 días, que queda fuera del limitToLast(90) y solo lo encuentra la consulta de recorte.
const historial = { [VIEJO]: { indice: 95, banda: 'SALUDABLE' } };
for (let n = 120; n >= 2; n--) historial[diaCl(n)] = n > 40 ? { indice: 95, banda: 'SALUDABLE' } : (n > 20 ? { indice: 88, banda: 'PRECAUCION' } : { indice: 70, banda: 'ALERTA' });
const DATOS = datosSalud();
DATOS.equipos_resumen_v1 = { MH2704: { mh: 'MH2704', area: 'AREA 52', salud: { actual: { indice: 70, banda: 'ALERTA', descuentos: [], version: 2, calculadoEn: Date.now() - 2 * DIA } } } };
DATOS.moncon_fichas_equipo_v1 = { ...(DATOS.moncon_fichas_equipo_v1 || {}) };
DATOS.moncon_fichas_equipo_v1.saludHistorial = { MH2704: historial };

const srv = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(RAIZ, p === '/' ? 'index.html' : p);
  if (!f.startsWith(RAIZ) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${srv.address().port}/`;
const nav = await chromium.launch();
const estado = fs.readFileSync(path.join(FALSO, 'estado.js'), 'utf8');

async function contexto({ ancho = 1366, tema = 'light', escribir = false } = {}) {
  const ctx = await nav.newContext({ serviceWorkers: 'block', viewport: { width: ancho, height: 900 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(([x, t]) => { globalThis.__monconDatos = x; globalThis.__monconEscrituras = []; try { localStorage.setItem('moncon_recorrido_portal_v1', '1'); localStorage.setItem('moncon_tremor_tema', t); } catch { /* sin storage */ } }, [DATOS, tema]);
  await ctx.route(/gstatic\.com\/firebasejs\/[^/]+\/firebase-(app|database|auth|storage)\.js/, (route) => {
    const n = route.request().url().match(/firebase-(app|database|auth|storage)\.js/)[1];
    const cuerpo = fs.readFileSync(path.join(FALSO, `${n}.js`), 'utf8');
    route.fulfill({ contentType: 'text/javascript', body: /from '\.\/estado\.js'/.test(cuerpo) ? estado + '\n' + cuerpo.replace(/^import .*from '\.\/estado\.js';?$/m, '') : cuerpo });
  });
  // Encendido: se sirve el módulo (js/ en la raíz, el trozo de assets/ en dist) con escribirSaludGuardada en true.
  if (escribir) {
    await ctx.route(/127\.0\.0\.1:\d+\/(js|assets)\/.+\.js/, async (route) => {
      const resp = await route.fetch();
      const cuerpo = await resp.text();
      const nuevo = cuerpo.replace(/escribirSaludGuardada:\s*(false|!1)/g, () => { encendidos += 1; return 'escribirSaludGuardada:true'; });
      route.fulfill({ response: resp, body: nuevo });
    });
  }
  await servirChartLocal(ctx);
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)(?!www\.gstatic\.com)(?!cdn\.jsdelivr\.net)/, (r) => r.abort());
  return ctx;
}
const fallas = [];
const ok = (cond, msg) => { if (!cond) fallas.push(msg); console.log(`${cond ? 'OK  ' : 'FAIL'} ${msg}`); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
let encendidos = 0;

async function abrir(ctx, mh) {
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  await page.goto(`${BASE}centro-operaciones.html?mh=${mh}`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.getElementById('coSaludTendencia')?.dataset.puntos !== undefined && !document.getElementById('coSaludPorQue')?.classList.contains('hidden'), null, { timeout: 30000 }).catch(() => {});
  return { page, errores };
}
const lecturas = (page) => page.evaluate(() => (globalThis.__monconLecturas || []).map((l) => ({ path: l.path, c: l.c.map((x) => `${x.t}${x.n !== undefined ? `:${x.n}` : ''}${x.v !== undefined ? `:${x.v}` : ''}`).join(',') })));
const escrituras = (page) => page.evaluate(() => globalThis.__monconEscrituras.map((w) => ({ op: w.op, path: w.path, valor: w.valor })));
const tendencia = (page) => page.evaluate(() => {
  const b = document.getElementById('coSaludTendencia');
  const l = document.getElementById('coSaludTendenciaLienzo');
  return b ? { puntos: Number(b.dataset.puntos), texto: document.getElementById('coSaludTendenciaTexto').textContent, grafico: Boolean(l && !l.classList.contains('hidden') && globalThis.Chart && globalThis.Chart.getChart(document.getElementById('coSaludTendenciaChart'))), pulsado: b.querySelector('[aria-pressed="true"]')?.dataset.saludDias } : null;
});

// ---------------------------------------------------------------- 1) interruptor apagado: lee, dibuja, línea de tiempo, no escribe
{
  const ctx = await contexto();
  const { page, errores } = await abrir(ctx, 'MH2704');
  await page.waitForFunction(() => globalThis.Chart && globalThis.Chart.getChart(document.getElementById('coSaludTendenciaChart')), null, { timeout: 15000 }).catch(() => {});
  const t30 = await tendencia(page);
  ok(t30 && t30.puntos >= 27 && t30.puntos <= 29 && t30.grafico && t30.pulsado === '30', `tendencia 30 días con gráfico (${JSON.stringify(t30)})`);
  ok(t30 && /Últimos 30 días · Último 70 \(Alerta\)/.test(t30.texto) && /−18 puntos/.test(t30.texto), `texto de la tendencia: «${t30 && t30.texto}»`);
  const anim = await page.evaluate(() => globalThis.Chart.getChart(document.getElementById('coSaludTendenciaChart'))?.options.animation);
  ok(anim === false, `gráfico sin animación (${anim})`);
  await page.click('[data-salud-dias="90"]');
  const t90 = await tendencia(page);
  ok(t90.puntos === 88 && t90.pulsado === '90' && t90.grafico, `90 días: 88 puntos (${t90.puntos}), botón pulsado ${t90.pulsado}`);
  // Lecturas acotadas: «actual» del equipo y los últimos 90 días del historial; nunca los nodos completos.
  const lec = await lecturas(page);
  const deSalud = lec.filter((l) => /salud/i.test(l.path));
  ok(deSalud.length === 2 && deSalud.some((l) => l.path === `${RUTA}/actual` && !l.c) && deSalud.some((l) => l.path === RUTA_H && l.c === 'orderByKey,limitToLast:90'), `solo lee ${RUTA}/actual y ${RUTA_H} con orderByKey+limitToLast(90) (${JSON.stringify(deSalud)})`);
  ok(!lec.some((l) => ['equipos_resumen_v1', 'moncon_fichas_equipo_v1', 'moncon_fichas_equipo_v1/saludHistorial'].includes(l.path)), 'no lee equipos_resumen_v1 ni moncon_fichas_equipo_v1 completos');
  const ev = await page.evaluate(() => [...document.querySelectorAll('#coTimeline li[data-fuente="salud"]')].map((li) => ({ texto: li.textContent.replace(/\s+/g, ' ').trim(), enlace: li.querySelector('a')?.getAttribute('href') || '' })));
  ok(ev.length === 2 && /95 → 88 · Saludable → Precaución/.test(ev[1].texto) && /88 → 70 · Precaución → Alerta/.test(ev[0].texto), `línea de tiempo: 2 cambios de banda (${ev.map((e) => e.texto.slice(0, 60)).join(' | ')})`);
  ok(ev.every((e) => e.enlace.endsWith('?mh=MH2704#coSaludTendencia')), 'cada cambio enlaza a la tendencia del equipo');
  ok(await page.$('[data-tl-fuente="salud"]') !== null, 'filtro «Índice de salud» en la línea de tiempo');
  await espera(6000);
  const esc = await escrituras(page);
  ok(esc.length === 0, `interruptor apagado: no escribe en la base (${esc.map((w) => `${w.op} ${w.path}`).join(', ') || 'sin escrituras'})`);
  ok(errores.length === 0, `sin errores de página ${errores.join(' | ')}`);
  // Sin historial.
  const s = await abrir(ctx, 'MH2501');
  const t = await tendencia(s.page);
  ok(t && t.puntos === 0 && t.texto === 'Sin historial aún' && !t.grafico, `sin historial: «${t && t.texto}», sin gráfico`);
  const ev2 = await s.page.$$('#coTimeline li[data-fuente="salud"]');
  ok(ev2.length === 0, 'sin historial: ningún evento de índice en la línea de tiempo');
  ok(s.errores.length === 0 && (await escrituras(s.page)).length === 0, `sin historial: sin errores ni escrituras ${s.errores.join(' | ')}`);
  await ctx.close();
}

// ---------------------------------------------------------------- 2) interruptor encendido: ruta exacta, recorte, idempotente
{
  const ctx = await contexto({ escribir: true });
  const { page, errores } = await abrir(ctx, 'MH2704');
  const antes = (await tendencia(page)).puntos;
  await page.waitForFunction(() => globalThis.__monconEscrituras.length > 1, null, { timeout: 20000 }).catch(() => {});
  let esc = await escrituras(page);
  const hoy = hoyCl();
  ok(encendidos >= 1, `interruptor encendido en el módulo servido (${encendidos})`);
  const wh = esc[0] || {};
  const wa = esc[1] || {};
  ok(esc.length === 2 && wh.op === 'update' && wh.path === RUTA_H && wa.op === 'update' && wa.path === RUTA, `dos update(): ${RUTA_H} y ${RUTA} (${esc.map((x) => `${x.op} ${x.path}`).join(', ')})`);
  const titulo = await page.textContent('#coSaludPorQueTitulo');
  const score = Number((titulo.match(/Índice de salud (\d+)\/100/) || [])[1]);
  const act = wa.valor && wa.valor.actual;
  ok(act && Object.keys(wa.valor).join() === 'actual' && act.indice === score && act.version === 2 && Array.isArray(act.descuentos) && act.descuentos.length <= 3 && Number.isFinite(act.calculadoEn), `salud/actual con el índice de la página (${score}), versión 2, ${JSON.stringify(act || {}).length} B`);
  const claves = Object.keys(wh.valor || {}).sort();
  ok(wh.valor && wh.valor[hoy] && wh.valor[hoy].indice === score, `historial/${hoy} del día de Chile`);
  ok(wh.valor && wh.valor[VIEJO] === null && claves.length === 2, `recorte: el día de hace 500 días (fuera del limitToLast) va en null; claves ${claves.join(', ')}`);
  const recorte = (await lecturas(page)).filter((l) => l.path === RUTA_H && /endBefore/.test(l.c));
  ok(recorte.length === 1 && /^orderByKey,endBefore:\d{4}-\d{2}-\d{2},limitToFirst:50$/.test(recorte[0].c), `una consulta de recorte acotada (${recorte.map((l) => l.c).join(' | ')})`);
  await page.waitForFunction((n) => Number(document.getElementById('coSaludTendencia').dataset.puntos) === n + 1, antes, { timeout: 5000 }).catch(() => {});
  ok((await tendencia(page)).puntos === antes + 1, `la tendencia suma el día guardado (${antes} → ${(await tendencia(page)).puntos})`);
  // Vuelve a calcular el mismo día (cambia la ventana): no repite la escritura.
  await page.click('[data-range-preset="12m"]');
  await espera(6000);
  esc = await escrituras(page);
  ok(esc.length === 2 && (await lecturas(page)).filter((l) => /endBefore/.test(l.c)).length === 1, `idempotente: el mismo día y el mismo índice no vuelven a escribir ni a consultar (${esc.length} escrituras)`);
  ok(errores.length === 0, `encendido: sin errores de página ${errores.join(' | ')}`);
  // Primer día de un equipo sin historial: actual + hoy, sin nulls.
  const s = await abrir(ctx, 'MH2501');
  await s.page.waitForFunction(() => globalThis.__monconEscrituras.length > 1, null, { timeout: 20000 }).catch(() => {});
  const e2 = await escrituras(s.page);
  ok(e2.length === 2 && e2[0].path === 'moncon_fichas_equipo_v1/saludHistorial/MH2501' && Object.keys(e2[0].valor).join() === hoy && e2[1].path === 'equipos_resumen_v1/MH2501/salud' && Object.keys(e2[1].valor).join() === 'actual', `sin historial: primer día (${e2.map((x) => `${x.path} ${Object.keys(x.valor || {}).join('+')}`).join(', ')})`);
  await ctx.close();
}

// ---------------------------------------------------------------- 3) 390 px claro y oscuro
for (const tema of ['light', 'dark']) {
  const ctx = await contexto({ ancho: 390, tema });
  const { page, errores } = await abrir(ctx, 'MH2704');
  const et = `390 px ${tema}`;
  await page.waitForFunction(() => globalThis.Chart && globalThis.Chart.getChart(document.getElementById('coSaludTendenciaChart')), null, { timeout: 15000 }).catch(() => {});
  await page.locator('#coSaludTendencia').scrollIntoViewIfNeeded();
  const desborde = await page.evaluate(() => {
    const el = document.getElementById('coSaludTendencia');
    const r = el.getBoundingClientRect();
    const hijos = [...el.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5);
    return { derecha: Math.round(r.right), ancho: document.documentElement.clientWidth, doc: document.documentElement.scrollWidth, hijos: hijos.map((x) => x.tagName).slice(0, 3) };
  });
  ok(desborde.derecha <= desborde.ancho + 0.5 && desborde.doc <= desborde.ancho + 1 && desborde.hijos.length === 0, `${et}: la tendencia no desborda (${JSON.stringify(desborde)})`);
  await page.addScriptTag({ content: AXE });
  const axe = await page.evaluate(async () => {
    const r = await globalThis.axe.run('#coSaludTendencia', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } });
    return r.violations.map((v) => `${v.id}(${v.nodes.length}): ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' ; ')}`);
  });
  ok(axe.length === 0, `${et}: axe sin violaciones en la tendencia ${axe.join(' | ')}`);
  if (CAPTURAS) {
    fs.mkdirSync(CAPTURAS, { recursive: true });
    await page.evaluate(() => { for (const el of document.querySelectorAll('body *')) { const p = getComputedStyle(el).position; if ((p === 'fixed' || p === 'sticky') && !el.closest('#coSaludTendencia')) el.style.opacity = '0'; } });
    const c = await page.evaluate(() => { const a = document.getElementById('coSaludPorQue').getBoundingClientRect(); const b = document.getElementById('coSaludTendencia').getBoundingClientRect(); return { x: 0, y: Math.round(Math.max(a.bottom - 140, 0) + window.scrollY), width: document.documentElement.clientWidth, height: Math.round(b.bottom - Math.max(a.bottom - 140, 0) + 10) }; });
    await page.screenshot({ path: path.join(CAPTURAS, `salud-tendencia-MH2704-390-${tema === 'light' ? 'claro' : 'oscuro'}.png`), fullPage: true, clip: c });
  }
  ok((await escrituras(page)).length === 0, `${et}: no escribe en la base`);
  ok(errores.length === 0, `${et}: sin errores de página ${errores.join(' | ')}`);
  await ctx.close();
}

await nav.close();
srv.close();
if (fallas.length) { console.error(`\n${fallas.length} falla(s)`); process.exit(1); }
console.log('\nsalud-guardada: todo OK');
