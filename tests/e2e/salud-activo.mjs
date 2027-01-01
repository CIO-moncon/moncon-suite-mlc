// ============================================================================
// salud-activo.mjs — Centro 360°: «¿Por qué este puntaje?» del índice de salud v2
// en el navegador con el Firebase falso (nada sale a la base real).
// ----------------------------------------------------------------------------
// - MH2704 (muestra datos-salud.mjs) tiene varios descuentos: cada uno sale con
//   puntos, motivo, fuente, fecha y un enlace al módulo con ?mh=MH2704; el número
//   del título, del anillo del banner y el de saludActivoDe360 (el mismo que usan
//   PanchItA y el resumen mensual) es el mismo.
// - MH2501 sin fecha de medición: aviso «sin fecha», sin puntos por ciclo.
// - A 390 px, claro y oscuro: no desborda y axe (wcag2a/aa) sin violaciones en el
//   bloque. La página no escribe en la base. Capturas en $CAPTURAS (si se define).
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { datosSalud } from './datos-salud.mjs';
import { servirChartLocal } from './resultados-vista.mjs';
import { ensamblarDatosEquipo360, aplicarCortesIntervencionDatos360, saludActivoDe360 } from '../../js/centro-360-core.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '../..', process.env.SITIO || '.');
const FALSO = path.resolve(AQUI, 'firebase-falso');
const CAPTURAS = process.env.CAPTURAS || '';
const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const DATOS = datosSalud();

/** Lo que debe salir: mismo armado que la página con las lecturas del Firebase falso (las consultas devuelven el nodo entero). */
function esperado(d, mh) {
  const fichas = d.moncon_fichas_equipo_v1 || {};
  const datos = ensamblarDatosEquipo360(mh, {
    activos: d.activos_criticos, cicloCfg: (d.moncon_ciclos_config_v3 || {})[mh] || null, vibRaw: (d.moncon_mediciones_tag_v1 || {})[mh] || null,
    dynRaw: d.dynamox_lecturas_v2 || {}, oilRaw: (d.moncon_analisis_aceite_v1 || {})[mh] || null, oilV2Raw: d.aceite_muestras_v2 || {},
    sapV2Raw: d.sap_ordenes_v2 || {}, sensoresRaw: d.moncon_sensores_dynamox_v1 || {}, hallazgosTodos: Object.values(d.moncon_hallazgos_v4 || {}),
    detencionesRaw: (d.moncon_paradas_v1 || {}).detenciones || {}, predRaw: (d.resultados_predictivos_v1 || {})[mh] || null,
    intervRaw: (fichas.intervenciones || {})[mh] || null, seguimientosRaw: (fichas.seguimientos || {})[mh] || {}, informesRaw: d.historial_informes || {}
  });
  return saludActivoDe360(aplicarCortesIntervencionDatos360(datos), { ahora: Date.now() });
}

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

async function contexto({ ancho = 1366, tema = 'light' } = {}) {
  const ctx = await nav.newContext({ serviceWorkers: 'block', viewport: { width: ancho, height: 900 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(([x, t]) => { globalThis.__monconDatos = x; globalThis.__monconEscrituras = []; try { localStorage.setItem('moncon_recorrido_portal_v1', '1'); localStorage.setItem('moncon_tremor_tema', t); } catch { /* sin storage */ } }, [DATOS, tema]);
  await ctx.route(/gstatic\.com\/firebasejs\/[^/]+\/firebase-(app|database|auth|storage)\.js/, (route) => {
    const n = route.request().url().match(/firebase-(app|database|auth|storage)\.js/)[1];
    const cuerpo = fs.readFileSync(path.join(FALSO, `${n}.js`), 'utf8');
    route.fulfill({ contentType: 'text/javascript', body: /from '\.\/estado\.js'/.test(cuerpo) ? estado + '\n' + cuerpo.replace(/^import .*from '\.\/estado\.js';?$/m, '') : cuerpo });
  });
  await servirChartLocal(ctx);
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)(?!www\.gstatic\.com)(?!cdn\.jsdelivr\.net)/, (r) => r.abort());
  return ctx;
}
const fallas = [];
const ok = (cond, msg) => { if (!cond) fallas.push(msg); console.log(`${cond ? 'OK  ' : 'FAIL'} ${msg}`); };

async function abrir(ctx, mh) {
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  await page.goto(`${BASE}centro-operaciones.html?mh=${mh}`, { waitUntil: 'load' });
  await page.waitForFunction((m) => {
    const t = document.getElementById('coSaludPorQueTitulo');
    const box = document.getElementById('coSaludPorQue');
    return document.getElementById('coAssetMh')?.textContent === m && box && !box.classList.contains('hidden') && /Por qué este puntaje/.test(t?.textContent || '');
  }, mh, { timeout: 30000 }).catch(() => {});
  return { page, errores };
}
const leer = (page) => page.evaluate(() => {
  const titulo = (document.getElementById('coSaludPorQueTitulo')?.textContent || '').trim();
  const factores = [...document.querySelectorAll('#coSaludFactores li[data-factor]')].map((li) => ({
    clave: li.dataset.factor,
    puntos: (li.querySelector('span.mono')?.textContent || '').trim(),
    texto: li.textContent.replace(/\s+/g, ' ').trim(),
    enlace: li.querySelector('a')?.getAttribute('href') || ''
  }));
  const avisos = [...document.querySelectorAll('#coSaludFactores li[data-aviso]')].map((li) => ({ clave: li.dataset.aviso, texto: li.textContent.replace(/\s+/g, ' ').trim(), enlace: li.querySelector('a')?.getAttribute('href') || '' }));
  return { titulo, factores, avisos, anillo: (document.getElementById('coHealthScore')?.textContent || '').trim(), confianza: (document.getElementById('coSaludConfianza')?.textContent || '').trim() };
});

// ---------------------------------------------------------------- 1) MH2704 con varios descuentos
const esp = esperado(DATOS, 'MH2704');
{
  const ctx = await contexto();
  const { page, errores } = await abrir(ctx, 'MH2704');
  const r = await leer(page);
  const num = Number((r.titulo.match(/Índice de salud (\d+)\/100/) || [])[1]);
  ok(num === esp.score, `el título dice ${num}/100 y saludActivoDe360 (mismo cálculo que PanchItA y el resumen mensual) da ${esp.score}`);
  ok(r.anillo === String(esp.score), `el anillo del banner muestra el mismo índice (${r.anillo})`);
  const claves = r.factores.map((f) => f.clave);
  ok(JSON.stringify(claves) === JSON.stringify(esp.factores.map((f) => f.clave)), `mismos factores y en el mismo orden (${claves.join(', ')})`);
  for (const c of ['vibracion', 'hallazgos', 'detenciones', 'ciclo', 'seguimientos', 'omVencidas', 'rul', 'anomalia']) ok(claves.includes(c), `descuento «${c}» a la vista`);
  ok(r.factores.length >= 6 && r.factores.every((f) => /\?mh=MH2704/.test(f.enlace)), 'cada descuento enlaza a su módulo con ?mh=MH2704');
  ok(r.factores.every((f) => /\d{2}-\d{2}-\d{4}|sin fecha/.test(f.texto)), 'cada descuento dice su fecha (o «sin fecha»)');
  const seg = r.factores.find((f) => f.clave === 'seguimientos');
  ok(seg && seg.enlace === './seguimientos.html?mh=MH2704' && /Vibración Motor LA/.test(seg.texto) && /−5/.test(seg.puntos), `seguimiento vencido: −5 y enlace a Seguimientos (${seg && seg.texto.slice(0, 120)})`);
  const om = r.factores.find((f) => f.clave === 'omVencidas');
  ok(om && om.enlace === './control-sap.html?mh=MH2704&om=400777' && /400777/.test(om.texto), 'OM vencida: −3 con la OM y enlace a Control SAP');
  const rul = r.factores.find((f) => f.clave === 'rul');
  ok(rul && rul.enlace === './centro-operaciones.html?mh=MH2704#coRulSection' && /P50 35/.test(rul.texto), 'RUL: P50 y enlace a la sección RUL');
  ok(/Confianza (alta|media|baja)/.test(r.confianza) && /Informativo: no cambia estados/.test(r.confianza), `confianza e «informativo» (${r.confianza.slice(0, 90)})`);
  // Clic en un enlace: abre el módulo con el equipo.
  await Promise.all([page.waitForURL(/seguimientos\.html\?mh=MH2704/, { timeout: 15000 }).catch(() => {}), page.click('#coSaludFactores li[data-factor="seguimientos"] a')]);
  ok(/seguimientos\.html\?mh=MH2704/.test(page.url()), `el enlace abre Seguimientos con el MH (${page.url().replace(BASE, '')})`);
  const escrituras = await page.evaluate(() => globalThis.__monconEscrituras.map((w) => `${w.op} ${w.path}`));
  ok(escrituras.length === 0, `no escribe en la base (${escrituras.join(', ') || 'sin escrituras'})`);
  ok(errores.length === 0, `sin errores de página ${errores.join(' | ')}`);
  await ctx.close();
}

// ---------------------------------------------------------------- 2) MH2501 sin fecha
{
  const ctx = await contexto();
  const { page, errores } = await abrir(ctx, 'MH2501');
  const r = await leer(page);
  ok(!r.factores.some((f) => f.clave === 'ciclo'), 'sin fecha de medición: no hay descuento por ciclo (antes −2 por 30 días supuestos)');
  ok(r.avisos.some((a) => a.clave === 'ciclo' && /sin fecha/.test(a.texto) && /\?mh=MH2501/.test(a.enlace)), 'aviso «Días sin medir: sin fecha» con enlace a Ciclos');
  ok(Number((r.titulo.match(/(\d+)\/100/) || [])[1]) === esperado(DATOS, 'MH2501').score, `MH2501: mismo índice que saludActivoDe360 (${r.titulo})`);
  ok(errores.length === 0, `MH2501: sin errores de página ${errores.join(' | ')}`);
  await ctx.close();
}

// ---------------------------------------------------------------- 3) 390 px claro y oscuro
for (const tema of ['light', 'dark']) {
  const ctx = await contexto({ ancho: 390, tema });
  const { page, errores } = await abrir(ctx, 'MH2704');
  const et = `390 px ${tema}`;
  await page.locator('#coSaludPorQue').scrollIntoViewIfNeeded();
  const desborde = await page.evaluate(() => {
    const el = document.getElementById('coSaludPorQue');
    const r = el.getBoundingClientRect();
    const hijos = [...el.querySelectorAll('*')].filter((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX === 'visible' && x.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5);
    return { derecha: Math.round(r.right), ancho: document.documentElement.clientWidth, doc: document.documentElement.scrollWidth, hijos: hijos.map((x) => x.tagName + '.' + x.className).slice(0, 3) };
  });
  ok(desborde.derecha <= desborde.ancho + 0.5 && desborde.doc <= desborde.ancho + 1 && desborde.hijos.length === 0, `${et}: el «por qué» no desborda (${JSON.stringify(desborde)})`);
  await page.addScriptTag({ content: AXE });
  const axe = await page.evaluate(async () => {
    const r = await globalThis.axe.run('#coSaludPorQue', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } });
    return r.violations.map((v) => `${v.id}(${v.nodes.length}): ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' ; ')}`);
  });
  ok(axe.length === 0, `${et}: axe sin violaciones en el «por qué» ${axe.join(' | ')}`);
  if (CAPTURAS) {
    fs.mkdirSync(CAPTURAS, { recursive: true });
    // Página completa recortada al bloque: la cabecera fija no tapa el recorte.
    const recorte = async (sel) => {
      const c = await page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: Math.max(0, r.left - 6), y: r.top + window.scrollY - 6, width: Math.min(document.documentElement.clientWidth, r.width + 12), height: r.height + 12 }; }, sel);
      return { ...c, x: Math.round(c.x), y: Math.round(c.y), width: Math.round(c.width), height: Math.round(c.height) };
    };
    const sufijo = tema === 'light' ? 'claro' : 'oscuro';
    // Solo para la captura: se ocultan la cabecera fija y los botones flotantes.
    await page.evaluate(() => { for (const el of document.querySelectorAll('body *')) { const p = getComputedStyle(el).position; if ((p === 'fixed' || p === 'sticky') && !el.closest('#coSaludPorQue, #coDecisionBanner')) el.style.opacity = '0'; } });
    await page.screenshot({ path: path.join(CAPTURAS, `salud-por-que-MH2704-390-${sufijo}.png`), fullPage: true, clip: await recorte('#coSaludPorQue') });
    await page.screenshot({ path: path.join(CAPTURAS, `salud-banner-MH2704-390-${sufijo}.png`), fullPage: true, clip: await recorte('#coDecisionBanner') }).catch(() => {});
  }
  ok(errores.length === 0, `${et}: sin errores de página ${errores.join(' | ')}`);
  await ctx.close();
}

await nav.close();
srv.close();
if (fallas.length) { console.error(`\n${fallas.length} falla(s)`); process.exit(1); }
console.log('\nsalud-activo: todo OK');
