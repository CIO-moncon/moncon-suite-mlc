// ============================================================================
// enlaces-equipo.mjs — Navegación común por equipo (etapa 2 de la salud del
// activo) en el navegador con el Firebase falso (nada sale a la base real).
// ----------------------------------------------------------------------------
// Cadena: Centro 360° de MH2704 → «¿Por qué este puntaje?» → cada módulo al que
// enlaza abre FILTRADO por MH2704 (Hallazgos, Control SAP, Paradas, Sensores
// Dynamox, Seguimientos, Mediciones TAG, Aceite, Ciclos, Informes OM) → «Quitar
// filtro» deja la URL limpia (conserva ?id=) y vuelve a mostrar los demás
// equipos. Menú «Ir a…» con «Salud del activo» de vuelta al Centro 360°.
// A 390 px claro y oscuro: sin desborde y axe (wcag2a/aa) sin violaciones en el
// aviso y el menú. Ninguna página escribe en la base. Capturas en $CAPTURAS.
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

/** Muestra de la salud + otros equipos en cada módulo, para ver que el filtro los saca. */
function datos() {
  const d = datosSalud();
  const h = d.moncon_hallazgos_v4 || {};
  Object.entries(h).forEach(([k, v]) => { if (!v.id) v.id = k; });
  Object.assign(h, {
    'H-2711': { id: 'H-2711', equipo: 'MH2711', area: 'AREA 52', componente: 'Reductor', descripcion: 'Fuga de aceite en reductor 2711', severidad: 'ALTA', tecnica: 'Inspección', estado: 'ACTIVO', fechaDeteccion: iso(6), origen: 'TERRENO' },
    'H-27204': { id: 'H-27204', equipo: 'MH27204', area: 'AREA 52', componente: 'Polea', descripcion: 'Desgaste polea cola 27204', severidad: 'MEDIA', tecnica: 'Inspección', estado: 'ACTIVO', fechaDeteccion: iso(8), origen: 'TERRENO' }
  });
  d.moncon_hallazgos_v4 = h;
  d.activos_criticos.MH27204 = { mh: 'MH27204', area: 'AREA 52', descripcion: 'Correa 27204', criticidad: 'NORMAL' };
  d.moncon_paradas_v1.detenciones.d9 = { mh: 'MH2711', fecha: iso(5), tipo: 'IMPREVISTA', horas: 2, causa: 'Rodamiento 2711' };
  d.moncon_paradas_v1.detenciones.d8 = { mh: 'MH2704', fecha: iso(4), tipo: 'IMPREVISTA', horas: 1, causa: 'Correa 2704' };
  const s0 = Object.values(d.moncon_sensores_dynamox_v1 || {})[0] || {};
  d.moncon_sensores_dynamox_v1 = { ...d.moncon_sensores_dynamox_v1, s2711: { ...s0, idSensor: 'DX-2711', tagEquipo: 'MH2711', nombreEquipo: 'Correa 2711', puntoMedicion: 'Reductor LA' } };
  return d;
}
const DATOS = datos();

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
const rel = (u) => String(u).replace(BASE, '/');

async function abrir(ctx, url, listo, timeout = 30000) {
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  await page.goto(BASE + url.replace(/^\.?\//, ''), { waitUntil: 'load' });
  if (listo) await page.waitForFunction(listo, null, { timeout }).catch(() => {});
  return { page, errores };
}
// Escrituras normales al abrir cualquier página (como en humo.mjs): presencia en línea y auditoría.
const ESCRITURA_PERMITIDA = /^(moncon_presencia_v1|moncon_auditoria_v1|historial_visitas|moncon_visitas)/;
const escrituras = (page) => page.evaluate(() => (globalThis.__monconEscrituras || []).map((w) => `${w.op} ${w.path}`))
  .then((l) => l.filter((w) => !ESCRITURA_PERMITIDA.test(w.split(' ')[1] || '')));
const chip = (page) => page.evaluate(() => {
  const c = document.querySelector('[data-filtro-mh]');
  if (!c) return null;
  const r = c.getBoundingClientRect();
  return { mh: c.getAttribute('data-filtro-mh'), texto: c.textContent.replace(/\s+/g, ' ').trim(), visible: r.width > 0 && r.height > 0 && !c.closest('.hidden') };
});
const irA = (page) => page.evaluate(() => {
  const n = document.querySelector('nav[data-ir-a]');
  if (!n || n.closest('.hidden')) return null;
  return { mh: n.getAttribute('data-ir-a'), enlaces: [...n.querySelectorAll('a[data-ir-a-modulo]')].map((a) => ({ m: a.dataset.irAModulo, href: a.getAttribute('href') })) };
});
async function quitar(page) {
  await page.click('[data-quitar-filtro-mh]');
  await page.waitForFunction(() => !document.querySelector('[data-filtro-mh]') && !/[?&]mh=/.test(location.search), null, { timeout: 10000 }).catch(() => {});
}
const textoDe = (page, sel) => page.evaluate((s) => (document.querySelector(s)?.textContent || '').replace(/\s+/g, ' '), sel);

// ---------------------------------------------------------------- 1) Centro 360° y el «por qué»
const ctx = await contexto();
let enlacesPorQue = [];
{
  const { page, errores } = await abrir(ctx, 'centro-operaciones.html?mh=mh-2704', () => {
    const box = document.getElementById('coSaludPorQue');
    return document.getElementById('coAssetMh')?.textContent === 'MH2704' && box && !box.classList.contains('hidden');
  });
  ok((await textoDe(page, '#coAssetMh')).trim() === 'MH2704', 'Centro 360° abre con ?mh=mh-2704 (MH normalizado)');
  enlacesPorQue = await page.evaluate(() => [...document.querySelectorAll('#coSaludFactores li a')].map((a) => a.getAttribute('href')));
  ok(enlacesPorQue.length >= 6 && enlacesPorQue.every((h) => /\?mh=MH2704/.test(h)), `«¿Por qué este puntaje?» con ${enlacesPorQue.length} enlaces con ?mh=MH2704`);
  const links = await page.evaluate(() => [...document.querySelectorAll('#coAssetLinks a')].map((a) => a.getAttribute('href')));
  ok(links.filter((h) => /\.html\?mh=MH2704/.test(h)).length >= 5, `los botones del equipo (Ciclos, Hallazgos, SAP, Vibraciones, Aceite) llevan ?mh=MH2704 (${links.join(' ')})`);
  const menu = await irA(page);
  ok(menu && menu.mh === 'MH2704' && !menu.enlaces.some((e) => e.m === 'centro') && ['seguimientos', 'dynamox', 'informes', 'paradas', 'fichas', 'mapa'].every((m) => menu.enlaces.some((e) => e.m === m && e.href.includes('?mh=MH2704'))), `Centro 360°: «Ir a…» con los módulos que no tenían botón (${menu && menu.enlaces.map((e) => e.m).join(', ')})`);
  ok(menu && !['ciclos', 'hallazgos', 'sap', 'tag', 'aceite'].some((m) => menu.enlaces.some((e) => e.m === m)), 'Centro 360°: «Ir a…» no duplica los botones que ya existían');
  ok((await escrituras(page)).length === 0, 'Centro 360°: no escribe en la base');
  ok(errores.length === 0, `Centro 360°: sin errores de página ${errores.join(' | ')}`);
  await page.close();
}

// ---------------------------------------------------------------- 2) cada destino llega filtrado
const destinos = [...new Set([...enlacesPorQue.map((h) => h.split('#')[0]).filter((h) => !h.includes('centro-operaciones')), './seguimientos.html?mh=MH2704', './informes-om.html?mh=MH2704', './ciclos.html?mh=MH2704', './mediciones-tag.html?mh=MH2704', './analisis-aceite.html?mh=MH2704'])];
ok(destinos.some((h) => /hallazgos\.html/.test(h)) && destinos.some((h) => /control-sap\.html/.test(h)) && destinos.some((h) => /paradas\.html/.test(h)), `el «por qué» enlaza a Hallazgos, Control SAP y Paradas (${destinos.map((h) => h.split('?')[0]).join(', ')})`);

/** Revisión por módulo: espera, qué se ve filtrado y qué aparece al quitar el filtro. */
const REVISION = {
  'hallazgos.html': {
    listo: () => document.querySelectorAll('#activosGrid article, #activosGrid [data-hallazgo-id], #activosGrid > *').length > 0 && document.querySelector('[data-filtro-mh]'),
    filtrado: async (page) => { const t = await textoDe(page, '#activosGrid'); return /MH2704/.test(t) && !/MH2711|MH27204/.test(t); },
    sinFiltro: async (page) => { const t = await textoDe(page, '#activosGrid'); return /MH2711/.test(t) && /MH27204/.test(t); },
    chip: true
  },
  'control-sap.html': {
    listo: () => document.querySelector('#sapTableBody tr[data-om]') && document.querySelector('[data-filtro-mh]'),
    filtrado: async (page) => page.evaluate(() => { const oms = [...document.querySelectorAll('#sapTableBody tr[data-om]')].map((r) => r.dataset.om); return oms.includes('400777') && !oms.includes('400801'); }),
    extra: async (page, url) => (/om=400777/.test(url) ? page.evaluate(() => document.querySelector('#sapTableBody tr[data-om="400777"]')?.getAttribute('aria-current') === 'true') : true),
    // Sin filtro vuelve la vista por período (semana más reciente); con «Todas las semanas» aparecen las OM de otros equipos.
    sinFiltro: async (page) => {
      await page.selectOption('#weekFilter', 'ALL').catch(() => {});
      await page.waitForTimeout(300);
      return page.evaluate(() => [...document.querySelectorAll('#sapTableBody tr[data-om]')].some((r) => r.dataset.om === '400801'));
    },
    chip: true
  },
  'paradas.html': {
    listo: () => document.querySelector('[data-filtro-mh]') && /MH2704/.test(document.getElementById('detTableBody')?.textContent || ''),
    filtrado: async (page) => { const t = await textoDe(page, '#detTableBody'); return /MH2704/.test(t) && !/MH2711/.test(t); },
    sinFiltro: async (page) => /MH2711/.test(await textoDe(page, '#detTableBody')),
    chip: true
  },
  'sensores-dynamox.html': {
    listo: () => document.querySelector('[data-filtro-mh]') && /MH2704/.test(document.getElementById('sensorsTableBody')?.textContent || ''),
    filtrado: async (page) => { const t = await page.evaluate(() => (document.getElementById('sensorsTableBody'))?.textContent || ''); return /MH2704/.test(t) && !/MH2711/.test(t); },
    sinFiltro: async (page) => /MH2711/.test(await page.evaluate(() => (document.getElementById('sensorsTableBody'))?.textContent || '')),
    chip: true
  },
  'seguimientos.html': {
    listo: () => /MH2704/.test(document.getElementById('segDetMh')?.textContent || document.getElementById('segDetalle')?.textContent || ''),
    filtrado: async (page) => page.evaluate(() => /MH2704/.test(document.getElementById('segDetMh')?.textContent || document.getElementById('segDetalle')?.textContent || ''))
  },
  'mediciones-tag.html': {
    listo: () => (document.getElementById('mtEquipoInput')?.value || '') === 'MH2704',
    filtrado: async (page) => page.evaluate(() => document.getElementById('mtEquipoInput')?.value === 'MH2704')
  },
  'analisis-aceite.html': {
    listo: () => (document.getElementById('oilEquipoInput')?.value || '') === 'MH2704',
    filtrado: async (page) => page.evaluate(() => document.getElementById('oilEquipoInput')?.value === 'MH2704')
  },
  'ciclos.html': {
    listo: () => (document.getElementById('searchInput')?.value || '') === 'MH2704',
    filtrado: async (page) => page.evaluate(() => document.getElementById('searchInput')?.value === 'MH2704')
  },
  'informes-om.html': {
    listo: () => /MH2704/.test((document.getElementById('mhInput') || document.querySelector('input[list], #equipoInput'))?.value || ''),
    filtrado: async (page) => page.evaluate(() => /MH2704/.test((document.getElementById('mhInput') || document.querySelector('input[list], #equipoInput'))?.value || ''))
  }
};

// SOLO=hallazgos (opcional, para depurar): revisa solo ese destino y salta 3)-5).
const SOLO = process.env.SOLO || '';
for (const url of destinos) {
  if (SOLO && !url.includes(SOLO)) continue;
  const pagina = url.replace(/^\.\//, '').split('?')[0];
  const r = REVISION[pagina];
  if (!r) { ok(false, `destino sin revisión en la prueba: ${url}`); continue; }
  const { page, errores } = await abrir(ctx, url, r.listo);
  ok(await r.filtrado(page), `${pagina}: abre filtrado por MH2704 (${url})`);
  if (r.extra) ok(await r.extra(page, url), `${pagina}: resalta la OM del enlace`);
  if (pagina === 'hallazgos.html' && /[?&]id=/.test(url)) {
    await page.waitForSelector('#findingDetailModal:not(.hidden)', { timeout: 10000 }).catch(() => {});
    ok(await page.evaluate(() => Boolean(document.querySelector('#findingDetailModal:not(.hidden)'))), 'hallazgos.html: el ?id= del «por qué» abre el hallazgo que descuenta');
    await page.evaluate(() => globalThis.closeModal && globalThis.closeModal('findingDetailModal'));
  }
  const menu = await irA(page);
  ok(menu && menu.mh === 'MH2704' && menu.enlaces.length >= 8 && menu.enlaces.every((e) => /\?mh=MH2704/.test(e.href)), `${pagina}: menú «Ir a…» con los demás módulos del mismo MH (${menu ? menu.enlaces.length : 0})`);
  const vuelta = menu && menu.enlaces.find((e) => e.m === 'centro');
  ok(pagina === 'seguimientos.html' ? Boolean(await page.$('#segDet360[href*="mh=MH2704"]')) : Boolean(vuelta && vuelta.href === './centro-operaciones.html?mh=MH2704#coSaludPorQue'), `${pagina}: vuelta a la salud del activo en el Centro 360°`);
  if (r.chip) {
    const c = await chip(page);
    ok(c && c.visible && c.mh === 'MH2704' && /Filtrado por MH2704/.test(c.texto), `${pagina}: aviso visible «${c ? c.texto.slice(0, 60) : 'sin aviso'}»`);
    await quitar(page);
    ok(!/[?&]mh=/.test(page.url()) && !(await chip(page)), `${pagina}: «Quitar filtro» limpia la URL (${rel(page.url())})`);
    await page.waitForTimeout(300);
    ok(await r.sinFiltro(page), `${pagina}: sin el filtro vuelven los demás equipos`);
    ok(!(await irA(page)), `${pagina}: sin filtro no queda el menú del equipo`);
  }
  ok((await escrituras(page)).length === 0, `${pagina}: no escribe en la base (${(await escrituras(page)).join(', ')})`);
  ok(errores.length === 0, `${pagina}: sin errores de página ${errores.join(' | ')}`);
  await page.close();
}

// ---------------------------------------------------------------- 3) ?id= + ?mh= en Hallazgos
if (!SOLO) {
  const { page, errores } = await abrir(ctx, 'hallazgos.html?id=H-2711&mh=MH2711&orden=antiguos', () => document.querySelector('[data-filtro-mh]') && document.querySelector('#findingDetailModal:not(.hidden)'));
  const abierto = await page.evaluate(() => /2711/.test(document.querySelector('#findingDetailModal:not(.hidden)')?.textContent || ''));
  ok(abierto, 'Hallazgos: ?id= sigue abriendo el hallazgo con ?mh=');
  await page.evaluate(() => globalThis.closeModal && globalThis.closeModal('findingDetailModal'));
  await quitar(page);
  ok(/id=H-2711/.test(page.url()) && /orden=antiguos/.test(page.url()) && !/mh=/.test(page.url()), `Hallazgos: «Quitar filtro» conserva ?id= y ?orden= (${rel(page.url())})`);
  ok(errores.length === 0, `Hallazgos ?id=: sin errores ${errores.join(' | ')}`);
  await page.close();
}

// ---------------------------------------------------------------- 4) Ir a… → Centro 360° (ida y vuelta)
if (!SOLO) {
  const { page } = await abrir(ctx, 'paradas.html?mh=MH2704', REVISION['paradas.html'].listo);
  await Promise.all([page.waitForURL(/centro-operaciones\.html\?mh=MH2704/, { timeout: 15000 }).catch(() => {}), page.click('nav[data-ir-a] a[data-ir-a-modulo="centro"]')]);
  ok(/centro-operaciones\.html\?mh=MH2704#coSaludPorQue/.test(page.url()), `«Salud del activo» vuelve al Centro 360° del equipo (${rel(page.url())})`);
  await page.close();
}
await ctx.close();

// ---------------------------------------------------------------- 5) 390 px claro y oscuro
for (const tema of SOLO ? [] : ['light', 'dark']) {
  const c390 = await contexto({ ancho: 390, tema });
  for (const pagina of ['hallazgos.html', 'control-sap.html', 'centro-operaciones.html']) {
    const url = `${pagina}?mh=MH2704`;
    const listo = REVISION[pagina] ? REVISION[pagina].listo : () => document.querySelector('nav[data-ir-a]') && document.getElementById('coAssetMh')?.textContent === 'MH2704';
    const { page, errores } = await abrir(c390, url, listo);
    const et = `390 px ${tema} ${pagina}`;
    await page.evaluate(() => { const d = document.querySelector('nav[data-ir-a] details'); if (d) d.open = true; });
    const sel = pagina === 'centro-operaciones.html' ? 'nav[data-ir-a]' : '[data-filtro-mh], nav[data-ir-a]';
    const desb = await page.evaluate((s) => {
      const ancho = document.documentElement.clientWidth;
      const els = [...document.querySelectorAll(s)];
      const fuera = els.flatMap((el) => [el, ...el.querySelectorAll('*')]).filter((x) => x.getBoundingClientRect().right > ancho + 0.5 && x.getBoundingClientRect().width > 0).map((x) => x.tagName + '.' + String(x.className).slice(0, 40));
      return { ancho, doc: document.documentElement.scrollWidth, fuera: fuera.slice(0, 3), n: els.length };
    }, sel);
    ok(desb.n > 0 && desb.doc <= desb.ancho + 1 && desb.fuera.length === 0, `${et}: aviso y menú sin desborde (${JSON.stringify(desb)})`);
    await page.addScriptTag({ content: AXE });
    const axe = await page.evaluate(async (s) => {
      const r = await globalThis.axe.run({ include: [...document.querySelectorAll(s)].map((e) => e) }, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } });
      return r.violations.map((v) => `${v.id}(${v.nodes.length}): ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' ; ')}`);
    }, sel);
    ok(axe.length === 0, `${et}: axe sin violaciones ${axe.join(' | ')}`);
    if (CAPTURAS) {
      fs.mkdirSync(CAPTURAS, { recursive: true });
      await page.evaluate(() => { for (const el of document.querySelectorAll('body *')) { const p = getComputedStyle(el).position; if ((p === 'fixed' || p === 'sticky') && !el.closest('[data-filtro-mh], nav[data-ir-a]')) el.style.opacity = '0'; } });
      const clip = await page.evaluate((s) => {
        const els = [...document.querySelectorAll(s)];
        const rs = els.map((e) => e.getBoundingClientRect());
        const top = Math.min(...rs.map((r) => r.top)) + window.scrollY - 8; const bottom = Math.max(...rs.map((r) => r.bottom)) + window.scrollY + 8;
        return { x: 0, y: Math.max(0, Math.round(top)), width: document.documentElement.clientWidth, height: Math.round(bottom - top) };
      }, sel);
      const suf = tema === 'light' ? 'claro' : 'oscuro';
      await page.screenshot({ path: path.join(CAPTURAS, `${pagina.replace('.html', '')}-filtro-ir-a-390-${suf}.png`), fullPage: true, clip });
    }
    ok((await escrituras(page)).length === 0, `${et}: no escribe en la base`);
    ok(errores.length === 0, `${et}: sin errores de página ${errores.join(' | ')}`);
    await page.close();
  }
  await c390.close();
}

await nav.close();
srv.close();
if (fallas.length) { console.error(`\n${fallas.length} falla(s)`); process.exit(1); }
console.log('\nenlaces-equipo: todo OK');
