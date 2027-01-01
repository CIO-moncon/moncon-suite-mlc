// ============================================================================
// seguimientos.mjs — Página «Seguimientos de condición» en el navegador con el
// Firebase falso (nada sale a la base real).
// ----------------------------------------------------------------------------
// Datos: MH2704 con un seguimiento vencido (2 controles, acortado 14 → 7 d) y
// otro cerrado en su historial; MH2501 al día. Se revisa: KPI, lista, detalle
// del equipo con controles y línea de tiempo, ventana «Registrar control» y
// ?nuevo=1&mh=…&origen=… (ventana con el equipo y el origen ya puestos). A 1366
// y 390 px, claro y oscuro: sin desborde horizontal y axe (WCAG 2 A/AA) sin
// violaciones. La página NO escribe nada (solo se abren y cierran ventanas).
// Integración: Ciclos lee el módulo (chip «Seg. 7D», acorta el ciclo sin escribir)
// y su botón lleva a seguimientos.html; Centro 360° trae «Crear seguimiento» y
// dice «Ciclo acotado» solo bajo el ciclo estándar del área (28 d).
// Capturas en $CAPTURAS (si se define).
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { DATOS_PRUEBA } from './datos-prueba.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '../..', process.env.SITIO || '.');
const FALSO = path.resolve(AQUI, 'firebase-falso');
const CAPTURAS = process.env.CAPTURAS || '';
const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };

// Fechas relativas a hoy en Santiago (la página usa hoySantiagoISO).
const hoyCL = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
const dia = (n) => { const d = new Date(`${hoyCL}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const ts = (n) => Date.parse(`${dia(n)}T12:00:00Z`);

function datos() {
  const d = JSON.parse(JSON.stringify(DATOS_PRUEBA));
  d.moncon_fichas_equipo_v1 = {
    seguimientos: {
      MH2704: {
        SEG_A: {
          id: 'SEG_A', mh: 'MH2704', area: 'AREA 52', titulo: 'Rodamiento LA motor', motivo: 'A1 en H LA motor',
          origen: { tipo: 'aviso_tag', detalle: 'A1 · 7,8 mm/s H LA', fechaOrigen: dia(-20) },
          puntos: [{ id: 'm1h', nombre: 'M1H', tecnica: 'vibracion' }, { id: 'm2h', nombre: 'M2H', tecnica: 'vibracion' }],
          plan: { frecuenciaDias: 7, inicio: dia(-20), fechas: [] },
          proximoControl: dia(-3), estado: 'ACTIVO', severidad: 'ALTA',
          creadoEn: ts(-20), creadoPor: 'F. Leiva', actualizadoEn: ts(-10), actualizadoPor: 'F. Leiva',
          eventos: {
            E1: { fecha: dia(-20), ts: ts(-20), por: 'F. Leiva', tipo: 'CREADO', a: 14, motivoTexto: 'A1 en H LA motor' },
            E2: { fecha: dia(-10), ts: ts(-10), por: 'F. Leiva', tipo: 'CONTROL', motivoTexto: 'Control 7,9 mm/s' },
            E3: { fecha: dia(-10), ts: ts(-10) + 1, por: 'F. Leiva', tipo: 'FRECUENCIA_ACORTADA', de: 14, a: 7, motivoCodigo: 'CRUZA_A1', motivoTexto: '' }
          },
          controles: {
            C1: { fecha: dia(-17), ts: ts(-17), fuente: 'manual', resultados: [{ punto: 'M1H', valor: 7.1, unidad: 'mm/s', nivel: 'A1' }, { punto: 'M2H', valor: 3.2, unidad: 'mm/s', nivel: 'NORMAL' }], tendencia: 'ESTABLE', decision: 'MANTENER', nota: 'Sin cambios', por: 'F. Leiva' },
            C2: { fecha: dia(-10), ts: ts(-10), fuente: 'manual', resultados: [{ punto: 'M1H', valor: 7.9, unidad: 'mm/s', nivel: 'A1' }, { punto: 'M2H', valor: 3.4, unidad: 'mm/s', nivel: 'NORMAL' }], tendencia: 'EMPEORA', decision: 'ACORTAR', frecuenciaDe: 14, frecuenciaA: 7, nota: 'Sube en H LA', por: 'F. Leiva' }
          }
        },
        SEG_B: {
          id: 'SEG_B', mh: 'MH2704', area: 'AREA 52', titulo: 'Reductor (aceite)', motivo: 'Hierro alto',
          origen: { tipo: 'aceite', detalle: 'Fe 80 ppm', fechaOrigen: dia(-60) },
          puntos: [{ id: 'red', nombre: 'Reductor', tecnica: 'aceite' }],
          plan: { frecuenciaDias: 14, inicio: dia(-60), fechas: [] },
          proximoControl: dia(-30), estado: 'CERRADO',
          cierre: { fecha: dia(-30), resultado: 'RESUELTO', motivo: 'Cambio de aceite, Fe normal', por: 'F. Leiva' },
          creadoEn: ts(-60), creadoPor: 'F. Leiva', actualizadoEn: ts(-30), actualizadoPor: 'F. Leiva',
          eventos: {
            E1: { fecha: dia(-60), ts: ts(-60), por: 'F. Leiva', tipo: 'CREADO', a: 14, motivoTexto: 'Hierro alto' },
            E2: { fecha: dia(-30), ts: ts(-30), por: 'F. Leiva', tipo: 'CERRADO', motivoCodigo: 'RESUELTO', motivoTexto: 'Cambio de aceite, Fe normal' }
          },
          controles: {}
        }
      },
      MH2501: {
        SEG_C: {
          id: 'SEG_C', mh: 'MH2501', area: 'AREA 51', titulo: 'Polea cola', motivo: 'Pedido de operaciones',
          origen: { tipo: 'manual', fechaOrigen: dia(-2) },
          puntos: [{ id: 'cola', nombre: 'Cola', tecnica: 'vibracion' }],
          plan: { frecuenciaDias: 7, inicio: dia(-2), fechas: [] },
          proximoControl: dia(5), estado: 'ACTIVO',
          creadoEn: ts(-2), creadoPor: 'F. Leiva', actualizadoEn: ts(-2), actualizadoPor: 'F. Leiva',
          eventos: { E1: { fecha: dia(-2), ts: ts(-2), por: 'F. Leiva', tipo: 'CREADO', a: 7, motivoTexto: 'Pedido de operaciones' } },
          controles: {}
        }
      }
    }
  };
  return d;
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

async function contexto(d, { ancho = 1366, tema = 'light' } = {}) {
  const ctx = await nav.newContext({ serviceWorkers: 'block', viewport: { width: ancho, height: 900 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(([x, t]) => { globalThis.__monconDatos = x; globalThis.__monconEscrituras = []; try { localStorage.setItem('moncon_recorrido_portal_v1', '1'); localStorage.setItem('moncon_tremor_tema', t); sessionStorage.setItem('moncon_edit_mode_v1', '1'); } catch { /* sin storage */ } }, [d, tema]);
  await ctx.route(/gstatic\.com\/firebasejs\/[^/]+\/firebase-(app|database|auth|storage)\.js/, (route) => {
    const n = route.request().url().match(/firebase-(app|database|auth|storage)\.js/)[1];
    const cuerpo = fs.readFileSync(path.join(FALSO, `${n}.js`), 'utf8');
    route.fulfill({ contentType: 'text/javascript', body: /from '\.\/estado\.js'/.test(cuerpo) ? estado + '\n' + cuerpo.replace(/^import .*from '\.\/estado\.js';?$/m, '') : cuerpo });
  });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)(?!www\.gstatic\.com)/, (r) => r.abort());
  return ctx;
}
const fallas = [];
const ok = (cond, msg) => { if (!cond) fallas.push(msg); console.log(`${cond ? 'OK  ' : 'FAIL'} ${msg}`); };

async function abrir(ctx, query = '') {
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  await page.goto(`${BASE}seguimientos.html${query}`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.body.dataset.segCargado === '1' && !document.documentElement.classList.contains('auth-pending'), null, { timeout: 25000 });
  return { page, errores };
}
const sinDesborde = (page) => page.evaluate(() => {
  const ancho = document.documentElement.clientWidth;
  const fuera = [...document.querySelectorAll('body *')].filter((el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') return false;
    if (el.closest('.hidden, [hidden], .tr-desplazable, .overflow-x-auto, .sr-only')) return false;
    return r.right > ancho + 1;
  }).map((el) => `${el.tagName.toLowerCase()}#${el.id || ''}.${String(el.className).slice(0, 30)}`);
  return { ancho, doc: document.documentElement.scrollWidth, fuera: fuera.slice(0, 5) };
});
const okDesborde = (r) => r.doc <= r.ancho + 1 && r.fuera.length === 0;
async function axe(page, selector) {
  if (!(await page.evaluate(() => !!globalThis.axe))) await page.addScriptTag({ content: AXE });
  return page.evaluate(async (sel) => {
    const r = await globalThis.axe.run(sel, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } });
    return r.violations.map((v) => `${v.id}(${v.nodes.length}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' , ')})`);
  }, selector);
}
const captura = async (page, nombre, loc) => {
  if (!CAPTURAS) return;
  fs.mkdirSync(CAPTURAS, { recursive: true });
  await (loc ? page.locator(loc).screenshot({ path: path.join(CAPTURAS, nombre) }) : page.screenshot({ path: path.join(CAPTURAS, nombre), fullPage: true }));
};
const escriturasDe = (page) => page.evaluate(() => globalThis.__monconEscrituras.map((w) => `${w.op} ${w.path}`));

for (const [ancho, tema] of [[1366, 'light'], [390, 'light'], [390, 'dark']]) {
  const et = `${ancho} px ${tema}`;
  const ctx = await contexto(datos(), { ancho, tema });
  const { page, errores } = await abrir(ctx);
  // ---- lista y KPI
  const kpi = await page.evaluate(() => ['segKpiActivos', 'segKpiVencidos', 'segKpiCerrados'].map((id) => document.getElementById(id)?.textContent.trim()));
  ok(kpi[0] === '2' && kpi[1] === '1', `${et}: KPI activos 2 y vencidos 1 (${kpi.join(' / ')})`);
  const lista = await page.evaluate((w) => (w < 768 ? document.getElementById('segListaMovil') : document.getElementById('segTablaCuerpo')).textContent.replace(/\s+/g, ' '), ancho);
  ok(/MH2704/.test(lista) && /Rodamiento LA motor/.test(lista) && /MH2501/.test(lista) && /Vencido/.test(lista), `${et}: la lista muestra los dos abiertos con su estado`);
  const sinIcono = await page.evaluate(() => [...document.querySelectorAll('#tremorRaiz i.fa-solid, #tremorRaiz i.fa-brands')].filter((i) => { const c = getComputedStyle(i, '::before').content; return !c || c === 'none' || c === 'normal' || c === '""'; }).map((i) => i.className));
  ok(sinIcono.length === 0, `${et}: todos los íconos existen en la fuente recortada ${sinIcono.join(', ')}`);
  const d1 = await sinDesborde(page);
  ok(okDesborde(d1), `${et}: lista sin desborde ${JSON.stringify(d1)}`);
  const a1 = await axe(page, '#trMain');
  ok(a1.length === 0, `${et}: axe sin violaciones en la lista ${a1.join(' | ')}`);
  if (ancho === 390) await captura(page, `seguimientos-lista-390-${tema}.png`);

  // ---- detalle del equipo
  await page.locator(`${ancho < 768 ? '#segListaMovil' : '#segTablaCuerpo'} [data-mh="MH2704"]`).first().click();
  await page.waitForFunction(() => !document.getElementById('segDetalle').classList.contains('hidden'), null, { timeout: 5000 });
  const det = (await page.textContent('#segDetalle')).replace(/\s+/g, ' ');
  ok(/MH2704/.test(det) && /1 seguimiento\(s\) abierto\(s\) · 1 cerrado\(s\)/.test(det), `${et}: detalle con abiertos y cerrados (${det.slice(0, 90)})`);
  ok(/Frecuencia acortada 14 → 7 d/.test(det) && /Cruza A1/i.test(det), `${et}: línea de tiempo con el acortamiento y su motivo`);
  ok(/7,9 mm\/s · A1/.test(det) && /Acortar 14 → 7 d/.test(det), `${et}: tabla de controles con valor, nivel y decisión`);
  ok(new URL(page.url()).searchParams.get('mh') === 'MH2704', `${et}: el detalle queda en la URL (?mh=MH2704)`);
  const d2 = await sinDesborde(page);
  ok(okDesborde(d2), `${et}: detalle sin desborde ${JSON.stringify(d2)}`);
  const a2 = await axe(page, '#segDetalle');
  ok(a2.length === 0, `${et}: axe sin violaciones en el detalle ${a2.join(' | ')}`);
  if (ancho === 390) await captura(page, `seguimientos-detalle-390-${tema}.png`);

  // ---- ventana «Registrar control» (se abre y se cancela: no escribe)
  // El aviso flotante de PanchItA («¿Quieres que lo analice?», una vez por MH) puede tapar botones a 390 px: se retira como en hallazgos-seguimiento.
  await page.evaluate(() => document.querySelectorAll('#panchaAutoPrompt').forEach((e) => e.remove()));
  await page.locator('#segDetActivos [data-accion="control"]').first().click();
  await page.waitForFunction(() => !document.getElementById('segModalControl').classList.contains('hidden'), null, { timeout: 5000 });
  const ctrl = (await page.textContent('#segModalControl')).replace(/\s+/g, ' ');
  const campos = await page.locator('#segCValores input').count();
  ok(/Rodamiento LA motor/.test(ctrl) && campos >= 2, `${et}: ventana de control con los puntos del seguimiento (${campos} campos)`);
  const d3 = await sinDesborde(page);
  ok(okDesborde(d3), `${et}: ventana de control sin desborde ${JSON.stringify(d3)}`);
  const a3 = await axe(page, '#segModalControl');
  ok(a3.length === 0, `${et}: axe sin violaciones en la ventana de control ${a3.join(' | ')}`);
  if (ancho === 390) await captura(page, `seguimientos-control-390-${tema}.png`);
  await page.click('#segCCancelar');
  ok(await page.evaluate(() => document.getElementById('segModalControl').classList.contains('hidden')), `${et}: «Cancelar» cierra la ventana`);

  const esc = await escriturasDe(page);
  ok(!esc.some((w) => /seguimientos|moncon_fichas_equipo_v1|moncon_hallazgos|moncon_ciclos/.test(w)), `${et}: no escribe nada del módulo (${esc.join(', ') || 'sin escrituras'})`);
  ok(errores.length === 0, `${et}: sin errores de página ${errores.join(' | ')}`);
  await ctx.close();
}

// ---- ?nuevo=1 desde otro módulo (TAG): ventana con el equipo y el origen
{
  const ctx = await contexto(datos(), { ancho: 390, tema: 'light' });
  const { page, errores } = await abrir(ctx, '?nuevo=1&mh=MH2704&origen=aviso_tag&detalle=A1%20M1H%207%2C8%20mm%2Fs&puntos=M1H');
  await page.waitForFunction(() => !document.getElementById('segModalNuevo').classList.contains('hidden'), null, { timeout: 5000 });
  const v = await page.evaluate(() => ({ mh: document.getElementById('segNMh').value, origen: document.getElementById('segNOrigen').value, detalle: document.getElementById('segNDetalle').value, url: location.search }));
  ok(v.mh === 'MH2704' && v.origen === 'aviso_tag' && /7,8 mm\/s/.test(v.detalle), `?nuevo=1: ventana con MH, origen y detalle (${JSON.stringify(v)})`);
  ok(!/nuevo=/.test(v.url), `?nuevo=1: la URL se limpia para no reabrir al recargar (${v.url})`);
  const d = await sinDesborde(page);
  ok(okDesborde(d), `?nuevo=1: ventana sin desborde a 390 px ${JSON.stringify(d)}`);
  await page.evaluate(() => document.querySelectorAll('#panchaAutoPrompt').forEach((e) => e.remove()));
  const a = await axe(page, '#segModalNuevo');
  ok(a.length === 0, `?nuevo=1: axe sin violaciones ${a.join(' | ')}`);
  await page.click('#segNCancelar');
  const esc = await escriturasDe(page);
  ok(!esc.some((w) => /seguimientos|moncon_fichas_equipo_v1/.test(w)), `?nuevo=1: cancelar no escribe (${esc.join(', ') || 'sin escrituras'})`);
  ok(errores.length === 0, `?nuevo=1: sin errores de página ${errores.join(' | ')}`);
  await ctx.close();
}

// ---- integración: Ciclos lee el módulo (D3) y su botón lleva a la página; Centro 360° ofrece «Crear seguimiento»
{
  const ctx = await contexto(datos(), { ancho: 1366, tema: 'light' });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  await page.goto(`${BASE}ciclos.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => /MH2704/.test(document.getElementById('consolidadoBody')?.textContent || ''), null, { timeout: 25000 });
  await page.waitForFunction(() => /Seg\. 7D/.test(document.getElementById('consolidadoBody')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
  const href = await page.getAttribute('#btnVentanaSeguimientos', 'href');
  ok(href === './seguimientos.html', `Ciclos: el botón «Seguimientos» lleva a la página nueva (${href})`);
  const fila = await page.evaluate(() => [...document.querySelectorAll('#consolidadoBody tr')].map((tr) => tr.textContent.replace(/\s+/g, ' ')).find((t) => /MH2704/.test(t)) || '');
  ok(/Seg\. 7D/.test(fila), `Ciclos: MH2704 muestra el seguimiento activo del módulo (chip «Seg. 7D») (${fila.slice(0, 160)})`);
  const chip = await page.getAttribute('#consolidadoBody a[href="./seguimientos.html?mh=MH2704"]', 'title').catch(() => '');
  ok(/acorta el ciclo de 28 d/.test(chip || ''), `Ciclos: el chip explica que acorta el ciclo (${chip})`);
  const escC = await escriturasDe(page);
  ok(!escC.some((w) => /seguimientos|moncon_ciclos_config_v3/.test(w)), `Ciclos: leer el módulo no escribe (${escC.join(', ') || 'sin escrituras'})`);
  await page.goto(`${BASE}centro-operaciones.html?mh=MH2704`, { waitUntil: 'load' });
  await page.waitForSelector('#coSeguimientoAcciones a[data-crear-seguimiento]', { state: 'attached', timeout: 25000 }).catch(() => {});
  const enlace = await page.getAttribute('#coSeguimientoAcciones a[data-crear-seguimiento]', 'href').catch(() => '');
  ok((enlace || '').startsWith('./seguimientos.html?nuevo=1&mh=MH2704&origen=manual'), `Centro 360°: «Crear seguimiento» abre la ventana de alta (${enlace})`);
  ok(errores.length === 0, `integración: sin errores de página ${errores.join(' | ')}`);
  await ctx.close();
}

// ---- Centro 360°: «Ciclo acotado» contra el ciclo estándar del área (28 d), no contra 30
for (const [dias, acotado] of [[28, false], [21, true]]) {
  const d = datos();
  d.moncon_ciclos_config_v3 = { MH2704: { cycleDays: dias } };
  const ctx = await contexto(d, { ancho: 1366, tema: 'light' });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  await page.goto(`${BASE}centro-operaciones.html?mh=MH2704`, { waitUntil: 'load' });
  await page.waitForFunction((n) => (document.getElementById('kpiCicloVal')?.textContent || '').trim() === `${n} días`, dias, { timeout: 25000 }).catch(() => {});
  const k = await page.evaluate(() => ['kpiCicloVal', 'kpiCicloSub', 'kpiCicloBadge'].map((id) => (document.getElementById(id)?.textContent || '').trim()));
  ok(k[0] === `${dias} días` && k[1] === (acotado ? 'Ciclo acotado por seguimiento' : 'Ciclo estándar') && k[2] === (acotado ? 'ACOTADO' : 'NORMAL'), `Centro 360°: ciclo ${dias} d en área de 28 d → ${acotado ? '«Ciclo acotado»' : '«Ciclo estándar»'} (${k.join(' / ')})`);
  ok(errores.length === 0, `Centro 360° ${dias} d: sin errores de página ${errores.join(' | ')}`);
  await ctx.close();
}

await nav.close();
srv.close();
if (fallas.length) { console.error(`\n${fallas.length} falla(s)`); process.exit(1); }
console.log('\nseguimientos: todo OK');
