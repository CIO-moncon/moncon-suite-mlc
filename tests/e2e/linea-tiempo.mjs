// ============================================================================
// linea-tiempo.mjs — Centro 360°: línea de tiempo completa del equipo (etapa 3)
// en el navegador con el Firebase falso (nada sale a la base real).
// ----------------------------------------------------------------------------
// - MH2704 (datos-salud.mjs + 60 mediciones TAG antiguas): cada fuente entra
//   con fecha, texto y enlace; orden cronológico; el hito local sale marcado
//   «Solo en este equipo/navegador»; los eventos sin fecha al final.
// - Filtros por fuente y rango, «Ver más» por tandas de 40 (no pinta todo).
// - Un enlace abre el módulo filtrado por el MH. La página no escribe en la base.
// - A 390 px, claro y oscuro: no desborda y axe (wcag2a/aa) sin violaciones en
//   la sección. Capturas en $CAPTURAS (si se define).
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
const iso = (n) => new Date(Date.now() - n * DIA).toISOString().slice(0, 10);
const DATOS = datosSalud();
for (let i = 0; i < 60; i++) DATOS.moncon_mediciones_tag_v1.MH2704[`viejo${i}`] = { fecha: iso(400 + i * 3), points: [{ componente: 'Motor', punto: 'LA', vib: 1.5, temp: 30 }] };
const HITOS = { MH2704: [{ fecha: iso(9), nota: 'Cambio de correa' }, { fecha: '', nota: 'Revisión sin fecha' }] };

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
  await ctx.addInitScript(([x, t, h]) => { globalThis.__monconDatos = x; globalThis.__monconEscrituras = []; try { localStorage.setItem('moncon_recorrido_portal_v1', '1'); localStorage.setItem('moncon_tremor_tema', t); localStorage.setItem('moncon_360_hitos_v1', JSON.stringify(h)); } catch { /* sin storage */ } }, [DATOS, tema, HITOS]);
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
  await page.waitForFunction(() => document.querySelectorAll('#coTimeline li[data-fuente="informe"]').length > 0 && document.querySelectorAll('#coTimeline li[data-fuente="seguimiento"]').length > 0, null, { timeout: 30000 }).catch(() => {});
  return { page, errores };
}
const filas = (page) => page.evaluate(() => [...document.querySelectorAll('#coTimeline li[data-fuente]')].map((li) => ({
  fuente: li.dataset.fuente, fecha: li.dataset.fecha, local: li.dataset.local === '1', texto: li.textContent.replace(/\s+/g, ' ').trim(), enlace: li.querySelector('a')?.getAttribute('href') || ''
})));
const escrituras = (page) => page.evaluate(() => globalThis.__monconEscrituras.map((w) => `${w.op} ${w.path}`));

// ---------------------------------------------------------------- 1) MH2704: fuentes, orden, local, filtros, ver más, enlaces
{
  const ctx = await contexto();
  const { page, errores } = await abrir(ctx, 'MH2704');
  let f = await filas(page);
  const fuentes = new Set(f.map((x) => x.fuente));
  for (const k of ['tag', 'hallazgo', 'seguimiento', 'sap', 'informe', 'detencion', 'rul', 'anomalia', 'intervencion']) ok(fuentes.has(k), `fuente «${k}» en la línea`);
  ok(f.length === 40, `primera tanda: 40 eventos pintados (${f.length})`);
  ok(f.every((x) => /\?mh=MH2704/.test(x.enlace)), 'cada evento enlaza con ?mh=MH2704');
  const fechas = f.map((x) => x.fecha).filter((x) => x !== 'sin-fecha');
  ok(fechas.every((x, i) => i === 0 || fechas[i - 1] >= x), 'orden de lo más nuevo a lo más antiguo');
  const local = f.find((x) => x.local);
  ok(local && /Cambio de correa/.test(local.texto) && /Solo en este equipo\/navegador/.test(local.texto), `hito local marcado (${local ? local.texto.slice(0, 80) : 'no está'})`);
  const sap = f.find((x) => x.fuente === 'sap');
  ok(sap && sap.enlace === './control-sap.html?mh=MH2704&om=400777' && /vencida/.test(sap.texto), 'OM vencida con ?om=');
  const cuenta = await page.textContent('#coTimelineCuenta');
  const total = Number((cuenta.match(/de (\d+)/) || [])[1]);
  ok(total > 40, `contador «${cuenta}»`);
  // Ver más: +40 y el foco pasa al primer evento nuevo.
  await page.click('#coTimelineMas');
  f = await filas(page);
  const foco = await page.evaluate(() => document.activeElement?.getAttribute('data-tl-i'));
  ok(f.length === Math.min(80, total) && foco === '40', `«Ver más» suma hasta 40 (${f.length}) y enfoca el primero nuevo (${foco})`);
  for (let i = 0; i < 5 && (await page.$('#coTimelineMas')); i++) await page.click('#coTimelineMas');
  f = await filas(page);
  ok(f.length === total && !(await page.$('#coTimelineMas')), `al final se ven los ${total} sin botón`);
  const sinFecha = f.filter((x) => x.fecha === 'sin-fecha');
  ok(sinFecha.length >= 1 && f.slice(-sinFecha.length).every((x) => x.fecha === 'sin-fecha') && /sin fecha/.test(sinFecha[0].texto), `eventos sin fecha al final, marcados «sin fecha» (${sinFecha.length})`);
  // Filtro por fuente.
  await page.click('[data-tl-fuente="sap"]');
  f = await filas(page);
  ok(f.length > 0 && f.every((x) => x.fuente === 'sap') && (await page.getAttribute('[data-tl-fuente="sap"]', 'aria-pressed')) === 'true', `filtro OM SAP: ${f.length} eventos, todos SAP`);
  await page.click('[data-tl-fuente="hallazgo"]');
  f = await filas(page);
  ok(f.every((x) => x.fuente === 'sap' || x.fuente === 'hallazgo') && f.some((x) => x.fuente === 'hallazgo'), 'dos fuentes a la vez');
  await page.click('[data-tl-fuente=""]');
  ok((await filas(page)).length === 40, '«Todas» vuelve a la primera tanda');
  // Rango.
  await page.selectOption('#coTimelineRango', '30d');
  f = await filas(page);
  const desde = iso(30);
  ok(f.length > 0 && f.every((x) => x.fecha !== 'sin-fecha' && x.fecha >= desde), `rango 30 días: ${f.length} eventos desde ${desde}`);
  await page.selectOption('#coTimelineRango', 'todo');
  const esc = await escrituras(page);
  ok(esc.length === 0, `no escribe en la base (${esc.join(', ') || 'sin escrituras'})`);
  ok(errores.length === 0, `sin errores de página ${errores.join(' | ')}`);
  // Enlace: abre Hallazgos filtrado por el equipo.
  await page.click('[data-tl-fuente="hallazgo"]');
  const href = await page.getAttribute('#coTimeline li[data-fuente="hallazgo"] a', 'href');
  await Promise.all([page.waitForURL(/hallazgos\.html\?mh=MH2704/, { timeout: 15000 }).catch(() => {}), page.click('#coTimeline li[data-fuente="hallazgo"] a')]);
  await page.waitForSelector('[data-filtro-mh="MH2704"]', { timeout: 20000 }).catch(() => {});
  const chip = await page.evaluate(() => { const c = document.querySelector('[data-filtro-mh]'); return c ? { mh: c.dataset.filtroMh, visible: c.getBoundingClientRect().height > 0 } : null; });
  ok(chip && chip.mh === 'MH2704' && chip.visible, `el enlace (${href}) abre Hallazgos filtrado por MH2704`);
  ok((await escrituras(page)).length === 0, 'Hallazgos tampoco escribe al abrir');
  await ctx.close();
}

// ---------------------------------------------------------------- 2) 390 px claro y oscuro
for (const tema of ['light', 'dark']) {
  const ctx = await contexto({ ancho: 390, tema });
  const { page, errores } = await abrir(ctx, 'MH2704');
  const et = `390 px ${tema}`;
  await page.locator('#coTimelineSection').scrollIntoViewIfNeeded();
  const desborde = await page.evaluate(() => {
    const el = document.getElementById('coTimelineSection');
    const r = el.getBoundingClientRect();
    const hijos = [...el.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5);
    return { derecha: Math.round(r.right), ancho: document.documentElement.clientWidth, doc: document.documentElement.scrollWidth, hijos: hijos.map((x) => x.tagName + '.' + String(x.className).slice(0, 40)).slice(0, 3) };
  });
  ok(desborde.derecha <= desborde.ancho + 0.5 && desborde.doc <= desborde.ancho + 1 && desborde.hijos.length === 0, `${et}: la línea de tiempo no desborda (${JSON.stringify(desborde)})`);
  await page.addScriptTag({ content: AXE });
  const axe = await page.evaluate(async () => {
    const r = await globalThis.axe.run('#coTimelineSection', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } });
    return r.violations.map((v) => `${v.id}(${v.nodes.length}): ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' ; ')}`);
  });
  ok(axe.length === 0, `${et}: axe sin violaciones en la línea de tiempo ${axe.join(' | ')}`);
  if (CAPTURAS) {
    fs.mkdirSync(CAPTURAS, { recursive: true });
    await page.evaluate(() => { for (const el of document.querySelectorAll('body *')) { const p = getComputedStyle(el).position; if ((p === 'fixed' || p === 'sticky') && !el.closest('#coTimelineSection')) el.style.opacity = '0'; } });
    const c = await page.evaluate(() => { const r = document.getElementById('coTimelineSection').getBoundingClientRect(); return { x: 0, y: Math.round(r.top + window.scrollY - 6), width: document.documentElement.clientWidth, height: Math.round(Math.min(r.height + 12, 2400)) }; });
    await page.screenshot({ path: path.join(CAPTURAS, `linea-tiempo-MH2704-390-${tema === 'light' ? 'claro' : 'oscuro'}.png`), fullPage: true, clip: c });
  }
  ok((await escrituras(page)).length === 0, `${et}: no escribe en la base`);
  ok(errores.length === 0, `${et}: sin errores de página ${errores.join(' | ')}`);
  await ctx.close();
}

await nav.close();
srv.close();
if (fallas.length) { console.error(`\n${fallas.length} falla(s)`); process.exit(1); }
console.log('\nlinea-tiempo: todo OK');
