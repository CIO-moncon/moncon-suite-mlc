// ============================================================================
// hallazgos-orden.mjs — Selector de orden y agrupación de Hallazgos:
//  · por defecto «Prioridad» (abiertos por criticidad y antigüedad) y URL limpia;
//  · al elegir otro orden se refleja en la URL (?orden=) y se recuerda (localStorage);
//  · ?orden= y ?agrupar= de la URL mandan al abrir; agrupar muestra conteos.
// Firebase falso (tests/e2e/firebase-falso), sin red ni escrituras reales.
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { DATOS_PRUEBA } from './datos-prueba.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..', process.env.SITIO || '.');
const FALSO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'firebase-falso');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const srv = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(RAIZ, p === '/' ? 'index.html' : p);
  if (!f.startsWith(RAIZ) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${srv.address().port}/`;
const dia = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const H = (id, o) => ({ id, area: 'AREA 52', componente: 'Motor', tecnica: 'Vibraciones', estado: 'ACTIVO', descripcion: 'x', ...o, fechaDeteccion: dia(o.edad), creadoEn: Date.now() - o.edad * 86400000 });
const datos = {
  ...DATOS_PRUEBA,
  moncon_hallazgos_v4: {
    MEDIO_NUEVO: H('MEDIO_NUEVO', { equipo: 'MH2502', area: 'AREA 51', severidad: 'MEDIA', edad: 1 }),
    CRIT_NUEVO: H('CRIT_NUEVO', { equipo: 'MH2501', area: 'AREA 51', severidad: 'CRITICA', edad: 3 }),
    ALTO_VIEJO: H('ALTO_VIEJO', { equipo: 'MH5501', area: 'AREA 55', severidad: 'ALTA', edad: 80 }),
    CRIT_VIEJO: H('CRIT_VIEJO', { equipo: 'MH2704', severidad: 'CRITICA', edad: 20 }),
    MEDIO_VIEJO: H('MEDIO_VIEJO', { equipo: 'MH2704', severidad: 'MEDIA', edad: 40 })
  }
};
const nav = await chromium.launch();
const ctx = await nav.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
await ctx.addInitScript((d) => { globalThis.__monconDatos = d; globalThis.__monconEscrituras = []; try { localStorage.setItem('moncon_recorrido_portal_v1', '1'); } catch { /* */ } }, datos);
const estado = fs.readFileSync(path.join(FALSO, 'estado.js'), 'utf8');
await ctx.route(/gstatic\.com\/firebasejs\/[^/]+\/firebase-(app|database|auth|storage)\.js/, (route) => {
  const n = route.request().url().match(/firebase-(app|database|auth|storage)\.js/)[1];
  const cuerpo = fs.readFileSync(path.join(FALSO, `${n}.js`), 'utf8');
  route.fulfill({ contentType: 'text/javascript', body: /from '\.\/estado\.js'/.test(cuerpo) ? estado + '\n' + cuerpo.replace(/^import .*from '\.\/estado\.js';?$/m, '') : cuerpo });
});
await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)(?!www\.gstatic\.com)/, (r) => r.abort());
const page = await ctx.newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(String(e)));
async function abrir(q = '') {
  await page.goto(BASE + 'hallazgos.html' + q, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelectorAll('#activosGrid [data-hallazgo-id]').length >= 5, null, { timeout: 20000 });
}
const orden = () => page.evaluate(() => [...document.querySelectorAll('#activosGrid [data-hallazgo-id]')].map((a) => a.getAttribute('data-hallazgo-id')));
const fallas = [];
const igual = (a, b, msg) => { if (JSON.stringify(a) !== JSON.stringify(b)) fallas.push(`${msg}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };

await abrir();
igual(await orden(), ['CRIT_VIEJO', 'CRIT_NUEVO', 'ALTO_VIEJO', 'MEDIO_VIEJO', 'MEDIO_NUEVO'], 'orden por defecto (Prioridad)');
igual(await page.inputValue('#sortFilter'), 'prioridad', 'selector por defecto');
igual(new URL(page.url()).search, '', 'URL limpia con Prioridad');
// PanchItA ofrece analizar el MH de un encabezado (vista de detalle); en la lista no debe saltar
await page.waitForTimeout(2000);
igual(await page.evaluate(() => { const p = document.getElementById('panchaAutoPrompt'); return !p || p.classList.contains('hidden'); }), true, 'PanchItA no salta con el primer MH de la lista');

// el diálogo del PDF lista los hallazgos en el mismo orden que las tarjetas
await page.evaluate(() => window.exportPdfReport());
await page.waitForSelector('#pdfSelModal:not(.hidden)');
await page.selectOption('#pdfSelEstado', 'activos');
await page.waitForTimeout(150);
igual(await page.evaluate(() => [...document.querySelectorAll('#pdfSelLista [data-pdf-id]')].map((i) => i.getAttribute('data-pdf-id'))), await orden(), 'PDF en el orden de la pantalla');
igual(await page.inputValue('#pdfSelAgrupar'), 'severidad', 'sin agrupar en pantalla → PDF por criticidad (mismo orden)');
await page.evaluate(() => window.closeModal('pdfSelModal'));
await page.selectOption('#sortFilter', 'recientes');
await page.waitForTimeout(200);
igual(await orden(), ['MEDIO_NUEVO', 'CRIT_NUEVO', 'CRIT_VIEJO', 'MEDIO_VIEJO', 'ALTO_VIEJO'], 'Más recientes');
igual(new URL(page.url()).searchParams.get('orden'), 'recientes', 'URL refleja el orden');
igual(await page.evaluate(() => localStorage.getItem('moncon_hallazgos_orden')), 'recientes', 'orden recordado');

// sin parámetros: se recuerda lo guardado y vuelve a la URL
await abrir();
igual(await page.inputValue('#sortFilter'), 'recientes', 'orden recordado al volver');
igual(new URL(page.url()).searchParams.get('orden'), 'recientes', 'orden recordado vuelve a la URL');

// la URL manda; agrupar por área con conteos
await abrir('?orden=antiguos&agrupar=area');
igual(await page.inputValue('#sortFilter'), 'antiguos', 'URL manda sobre lo guardado');
const grupos = await page.evaluate(() => [...document.querySelectorAll('#activosGrid > section > [role="heading"]')].map((h) => h.innerText.replace(/\s+/g, ' ').trim()));
igual(grupos.length, 3, 'tres grupos por área');
if (!/AREA 55/.test(grupos[0] || '')) fallas.push(`con «Más antiguos» el primer grupo es el del más antiguo (AREA 55): ${grupos[0]}`);
if (!grupos.some((g) => /AREA 52 2 hallazgos.*1 crítico/.test(g))) fallas.push(`conteos del grupo AREA 52: ${grupos.join(' | ')}`);
igual(await page.getAttribute('[data-agrupar="area"]', 'aria-pressed'), 'true', 'botón Área marcado');
await page.click('[data-agrupar="ninguno"]');
await page.waitForTimeout(200);
igual(new URL(page.url()).searchParams.get('agrupar'), null, 'sin agrupar no escribe ?agrupar');
igual(await page.evaluate(() => localStorage.getItem('moncon_hallazgos_agrupar')), 'ninguno', 'agrupación recordada');
// menú ⋮ de la tarjeta: se abre, Escape lo cierra, «Ver detalle» abre la ficha; tarjeta legible a 390 px
await page.click('#activosGrid article[data-hallazgo-id="CRIT_VIEJO"] [data-menu-toggle]');
igual(await page.getAttribute('#activosGrid article[data-hallazgo-id="CRIT_VIEJO"] [data-menu-toggle]', 'aria-expanded'), 'true', 'menú abierto');
await page.keyboard.press('Escape');
igual(await page.isHidden('#activosGrid article[data-hallazgo-id="CRIT_VIEJO"] [role="menu"]'), true, 'Escape cierra el menú');
await page.click('#activosGrid article[data-hallazgo-id="CRIT_VIEJO"] [data-menu-toggle]');
await page.click('#activosGrid article[data-hallazgo-id="CRIT_VIEJO"] [role="menu"] [data-accion="detalle"]');
igual(await page.isVisible('#findingDetailModal'), true, 'Ver detalle abre la ficha');
await page.evaluate(() => window.closeModal('findingDetailModal'));
const medidas = await page.evaluate(() => {
  const art = document.querySelector('#activosGrid article');
  const r = art.getBoundingClientRect();
  const chicos = [...art.querySelectorAll('button')].filter((b) => b.offsetParent && b.closest('[role="menu"]') === null && !b.matches('[data-accion="detalle"]')).map((b) => b.getBoundingClientRect()).filter((x) => x.width < 44 || x.height < 44).length;
  return { derecha: r.right, ancho: document.documentElement.scrollWidth, chicos };
});
if (medidas.ancho > 390 || medidas.derecha > 390) fallas.push(`la tarjeta desborda 390 px: ${JSON.stringify(medidas)}`);
igual(medidas.chicos, 0, 'botones de la tarjeta de al menos 44 px');
// KPI como filtro: «Críticos abiertos» deja solo críticos, muestra el chip y «Limpiar» vuelve a todo
await page.click('[data-kpi="CRITICOS"]');
await page.waitForTimeout(150);
igual((await orden()).sort(), ['CRIT_NUEVO', 'CRIT_VIEJO'], 'KPI críticos filtra');
igual(await page.getAttribute('[data-kpi="CRITICOS"]', 'aria-pressed'), 'true', 'KPI marcado');
if (!(await page.textContent('#filtrosActivos')).includes('Críticos abiertos')) fallas.push('falta el chip «Críticos abiertos»');
await page.selectOption('#areaFilter', 'AREA 51').catch(() => {});
await page.waitForTimeout(150);
igual(await orden(), ['CRIT_NUEVO'], 'KPI + filtro de área');
await page.click('#filtrosActivos [data-quitar-filtro="todos"]');
await page.waitForTimeout(150);
igual((await orden()).length, 5, 'Limpiar quita KPI y filtros');
igual(await page.isHidden('#filtrosActivos'), true, 'sin filtros no hay barra de chips');
// orden antiguo de main en la URL (?orden=CRITICIDAD) se traduce a Prioridad
await abrir('?orden=CRITICIDAD');
igual(await page.inputValue('#sortFilter'), 'prioridad', 'valor antiguo traducido');
igual(await page.evaluate(() => (globalThis.__monconEscrituras || []).length), 0, 'sin escrituras a la base');

await nav.close(); srv.close();
if (errores.length) fallas.push('errores de página: ' + errores.join(' | '));
for (const f of fallas) console.log('✗', f);
if (fallas.length) process.exit(1);
console.log('✓ orden por defecto, selector, URL, localStorage, agrupación con conteos y menú de la tarjeta');
