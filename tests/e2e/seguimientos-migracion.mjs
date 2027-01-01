// ============================================================================
// seguimientos-migracion.mjs — «Revisar migración» de seguimientos.html con el
// Firebase falso (NUNCA contra la base real).
// ----------------------------------------------------------------------------
// Datos: 2 hallazgos en seguimiento (marca a mano y legado EN_SEGUIMIENTO), 1
// que ya está en el módulo (HAL_h0), 1 abierto sin seguimiento; una emergente
// con seguimiento activo y otra validada; un ciclo acortado a mano (14 d en un
// área de 28 d) y otro estándar. Se revisa:
//   - Solo el administrador ve el botón (el analista no).
//   - Vista previa con el conteo por origen (HAL_ 2 · MIG_I_ 1 · MIG_C_ 1) y la
//     lista; abrir, cancelar y la primera pulsación de «Aplicar» NO escriben.
//   - «Confirmar» escribe UNA vez en moncon_fichas_equipo_v1/seguimientos solo
//     altas completas {MH}/{llave}; lo que apareció entre la vista previa y la
//     confirmación se salta (parcheSoloNuevas); nada fuera del módulo.
//   - Segunda vista previa: 0 nuevos y «Aplicar» deshabilitado (idempotente).
//   - 390 px claro/oscuro: sin desborde y axe (WCAG 2 A/AA) sin violaciones.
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
const RUTA = 'moncon_fichas_equipo_v1/seguimientos';

const hoyCL = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
const dia = (n) => { const d = new Date(`${hoyCL}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const ts = (n) => Date.parse(`${dia(n)}T12:00:00Z`);

function datos(rol = 'administrador') {
  const d = JSON.parse(JSON.stringify(DATOS_PRUEBA));
  d.roles['u-prueba'] = { rol };
  d.moncon_hallazgos_v4 = {
    h0: { id: 'h0', equipo: 'MH2501', area: 'AREA 51', componente: 'Polea cola', descripcion: 'Ya migrado', estado: 'ACTIVO', enSeguimiento: true, freqDias: 7, proximoSeg: dia(3), fechaDeteccion: dia(-15) },
    h1: { id: 'h1', equipo: 'MH2704', area: 'AREA 52', componente: 'Motor', descripcion: 'Vibración alta en LA', estado: 'ACTIVO', enSeguimiento: true, freqDias: 7, proximoSeg: dia(2), fechaDeteccion: dia(-20),
      seguimientos: [{ fecha: dia(-6), nota: 'Sigue igual', proximo: dia(1) }] },
    h2: { id: 'h2', equipo: 'MH3101', area: 'AREA 31', componente: 'Polea', descripcion: 'Legado', estado: 'EN_SEGUIMIENTO', freqDias: 14, proximoSeg: dia(6), fechaDeteccion: dia(-40) },
    h3: { id: 'h3', equipo: 'MH1520', descripcion: 'Abierto sin seguimiento', estado: 'ACTIVO' }
  };
  d.moncon_fichas_equipo_v1 = {
    intervenciones: {
      MH9302: {
        EMG_1: { id: 'EMG_1', mh: 'MH9302', fecha: dia(-3), tipo: 'medicion_emergente', otSap: '20012345', nota: 'Alza en Motor LOA', puntos: { seguimiento: ['Motor LOA'] }, seguimiento: { activo: true, meta: 4, tecnica: 'vibraciones', estado: 'EN_SEGUIMIENTO' } },
        EMG_2: { id: 'EMG_2', mh: 'MH9302', fecha: dia(-40), tipo: 'medicion_emergente', seguimiento: { activo: true, meta: 4, estado: 'VALIDADO' } }
      }
    },
    seguimientos: {
      MH2501: {
        HAL_h0: {
          id: 'HAL_h0', mh: 'MH2501', area: 'AREA 51', titulo: 'Polea cola', motivo: 'Ya migrado',
          origen: { tipo: 'hallazgo', hallazgoId: 'h0', fechaOrigen: dia(-15) },
          puntos: [], plan: { frecuenciaDias: 7, inicio: dia(-15), fechas: [] }, proximoControl: dia(3), estado: 'ACTIVO',
          creadoEn: ts(-15), creadoPor: 'F. Leiva', actualizadoEn: ts(-15), actualizadoPor: 'F. Leiva',
          eventos: { E1: { fecha: dia(-15), ts: ts(-15), por: 'F. Leiva', tipo: 'CREADO', a: 7, motivoTexto: 'Ya migrado' } }, controles: {}
        }
      }
    }
  };
  d.moncon_ciclos_config_v3 = {
    MH4001: { cycleDays: 14, area: 'AREA 52', note: 'Pedido de operaciones' },
    MH4002: { cycleDays: 28, area: 'AREA 52' },
    _ruf_rul: { x: 1 }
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

async function contexto(d, { ancho = 390, tema = 'light' } = {}) {
  const ctx = await nav.newContext({ serviceWorkers: 'block', viewport: { width: ancho, height: 900 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(([x, t]) => { globalThis.__monconDatos = x; globalThis.__monconEscrituras = []; try { localStorage.setItem('moncon_recorrido_portal_v1', '1'); localStorage.setItem('moncon_tremor_tema', t); sessionStorage.setItem('moncon_edit_mode_v1', '1'); } catch { /* sin storage */ } }, [d, tema]);
  await ctx.route(/gstatic\.com\/firebasejs\/[^/]+\/firebase-(app|database|auth|storage)\.js/, (route) => {
    const n = route.request().url().match(/firebase-(app|database|auth|storage)\.js/)[1];
    const cuerpo = fs.readFileSync(path.join(FALSO, `${n}.js`), 'utf8');
    route.fulfill({ contentType: 'text/javascript', body: /from '\.\/estado\.js'/.test(cuerpo) ? estado + '\n' + cuerpo.replace(/^import .*from '\.\/estado\.js';?$/m, '') : cuerpo });
  });
  // Nada sale de la máquina: ni la base real ni ningún otro servicio.
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)(?!www\.gstatic\.com)/, (r) => r.abort());
  return ctx;
}
const fallas = [];
const ok = (cond, msg) => { if (!cond) fallas.push(msg); console.log(`${cond ? 'OK  ' : 'FAIL'} ${msg}`); };

async function abrir(ctx) {
  const page = await ctx.newPage();
  const errores = [];
  const red = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  page.on('request', (r) => { if (/firebaseio\.com|firebasedatabase\.app/.test(r.url())) red.push(r.url()); });
  await page.goto(`${BASE}seguimientos.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.body.dataset.segCargado === '1' && !document.documentElement.classList.contains('auth-pending'), null, { timeout: 25000 });
  await page.evaluate(() => document.querySelectorAll('#panchaAutoPrompt').forEach((e) => e.remove()));
  return { page, errores, red };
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
  await (loc ? page.locator(loc).screenshot({ path: path.join(CAPTURAS, nombre) }) : page.screenshot({ path: path.join(CAPTURAS, nombre), fullPage: false }));
};
// La bitácora de auditoría (moncon_auditoria_v1) se deja aparte: es el registro de quién migró.
const escrituras = (page) => page.evaluate(() => globalThis.__monconEscrituras.filter((w) => !String(w.path).startsWith('moncon_auditoria_v1/')).map((w) => ({ op: w.op, path: w.path, claves: w.valor && typeof w.valor === 'object' ? Object.keys(w.valor) : [] })));
const esperarVista = (page) => page.waitForFunction(() => /nuevo\(s\)/.test(document.getElementById('segMigResumen')?.textContent || ''), null, { timeout: 8000 });
const resumen = (page) => page.evaluate(() => document.getElementById('segMigResumen').textContent.replace(/\s+/g, ' ').trim());

for (const tema of ['light', 'dark']) {
  const et = `390 px ${tema}`;
  const ctx = await contexto(datos(), { tema });
  const { page, errores, red } = await abrir(ctx);
  ok(await page.isVisible('#segBtnMigrar'), `${et}: administrador ve «Revisar migración»`);
  await page.click('#segBtnMigrar');
  await page.waitForFunction(() => !document.getElementById('segModalMigracion').classList.contains('hidden'), null, { timeout: 5000 });
  await esperarVista(page);
  const r1 = await resumen(page);
  ok(r1.startsWith('4 nuevo(s) · 1 ya en el módulo'), `${et}: vista previa 4 nuevos y 1 ya en el módulo (${r1})`);
  ok(/HAL_ Hallazgos en seguimiento: 2/.test(r1) && /MIG_I_ Intervenciones \/ emergentes: 1/.test(r1) && /MIG_C_ Ciclos acotados: 1/.test(r1), `${et}: conteo por origen HAL_ 2 · MIG_I_ 1 · MIG_C_ 1`);
  const llaves = await page.evaluate(() => [...document.querySelectorAll('#segMigLista [data-mig-llave]')].map((li) => `${li.dataset.migAccion}:${li.dataset.migLlave}`).sort());
  ok(JSON.stringify(llaves) === JSON.stringify(['existe:HAL_h0', 'nuevo:HAL_h1', 'nuevo:HAL_h2', 'nuevo:MIG_C_MH4001', 'nuevo:MIG_I_EMG_1']), `${et}: lista con cada llave y su acción ${llaves.join(', ')}`);
  ok((await escrituras(page)).length === 0, `${et}: la vista previa no escribe nada`);
  const d1 = await sinDesborde(page);
  ok(okDesborde(d1), `${et}: ventana sin desborde ${JSON.stringify(d1)}`);
  const a1 = await axe(page, '#segModalMigracion');
  ok(a1.length === 0, `${et}: axe sin violaciones en la ventana ${a1.join(' | ')}`);
  await captura(page, `seguimientos-migracion-390-${tema}.png`);

  if (tema === 'light') {
    // Cancelar no escribe
    await page.click('#segMigCancelar');
    ok(await page.evaluate(() => document.getElementById('segModalMigracion').classList.contains('hidden')) && (await escrituras(page)).length === 0, `${et}: «Cancelar» cierra sin escribir`);
    await page.click('#segBtnMigrar');
    await esperarVista(page);
    // Primera pulsación: solo pide confirmar
    await page.click('#segMigAplicar');
    const conf = await page.evaluate(() => ({ boton: document.getElementById('segMigAplicar').textContent.trim(), aviso: document.getElementById('segMigResumen').textContent }));
    ok(conf.boton.startsWith('Confirmar: crear 4 seguimiento') && /Presiona «Confirmar»/.test(conf.aviso), `${et}: «Aplicar» pide confirmar (${conf.boton})`);
    ok((await escrituras(page)).length === 0, `${et}: pedir confirmación no escribe`);
    await captura(page, 'seguimientos-migracion-confirmar-390-light.png');
    // Mientras tanto Hallazgos en vivo crea HAL_h2: debe saltarse, no pisarse.
    await page.evaluate(() => { globalThis.__monconDatos.moncon_fichas_equipo_v1.seguimientos.MH3101 = { HAL_h2: { id: 'HAL_h2', mh: 'MH3101', titulo: 'En vivo', estado: 'ACTIVO', plan: { frecuenciaDias: 14 }, eventos: { E1: { tipo: 'CREADO' } }, controles: {} } }; });
    await page.click('#segMigAplicar');
    await page.waitForFunction(() => document.getElementById('segModalMigracion').classList.contains('hidden'), null, { timeout: 8000 });
    const w = await escrituras(page);
    ok(w.length === 1 && w[0].op === 'update' && w[0].path === RUTA, `${et}: una sola escritura (update) en ${RUTA} (${w.map((x) => `${x.op} ${x.path}`).join(', ')})`);
    const claves = (w[0] && w[0].claves.slice().sort()) || [];
    ok(JSON.stringify(claves) === JSON.stringify(['MH2704/HAL_h1', 'MH4001/MIG_C_MH4001', 'MH9302/MIG_I_EMG_1']), `${et}: solo altas completas nuevas; HAL_h2 aparecido se salta (${claves.join(', ')})`);
    const tras = await page.evaluate(() => ({ h2: globalThis.__monconDatos.moncon_fichas_equipo_v1.seguimientos.MH3101.HAL_h2.titulo, h0: globalThis.__monconDatos.moncon_fichas_equipo_v1.seguimientos.MH2501.HAL_h0.motivo, hall: JSON.stringify(globalThis.__monconDatos.moncon_hallazgos_v4.h1), ciclo: globalThis.__monconDatos.moncon_ciclos_config_v3.MH4001.cycleDays, emg: globalThis.__monconDatos.moncon_fichas_equipo_v1.intervenciones.MH9302.EMG_1.seguimiento.estado }));
    ok(tras.h2 === 'En vivo' && tras.h0 === 'Ya migrado', `${et}: no pisa registros que ya estaban (${tras.h2} / ${tras.h0})`);
    ok(/"enSeguimiento":true/.test(tras.hall) && tras.ciclo === 14 && tras.emg === 'EN_SEGUIMIENTO', `${et}: el origen queda igual (hallazgo, cycleDays 14, emergente)`);
    const migrado = await page.evaluate(() => globalThis.__monconDatos.moncon_fichas_equipo_v1.seguimientos.MH2704.HAL_h1);
    ok(migrado && migrado.origen && migrado.origen.tipo === 'hallazgo' && migrado.plan.frecuenciaDias === 7 && Object.keys(migrado.controles || {}).length === 1 && migrado.migradoDe === 'hallazgo', `${et}: HAL_h1 con origen, plan cada 7 d y su control migrado`);
    const emg = await page.evaluate(() => globalThis.__monconDatos.moncon_fichas_equipo_v1.seguimientos.MH9302.MIG_I_EMG_1.proximoControl);
    ok(emg === dia(4), `${et}: MIG_I_EMG_1 con el próximo control a 7 d de la medición emergente (${emg})`);
    // Segunda vista previa: idempotente
    await page.click('#segBtnMigrar');
    await esperarVista(page);
    const r2 = await resumen(page);
    const deshab = await page.evaluate(() => document.getElementById('segMigAplicar').hasAttribute('disabled'));
    ok(r2.startsWith('0 nuevo(s) · 5 ya en el módulo') && deshab, `${et}: segunda vista previa 0 nuevos y «Aplicar» deshabilitado (${r2})`);
    ok((await escrituras(page)).length === 1, `${et}: la segunda vista previa no escribe`);
    const audit = await page.evaluate(() => globalThis.__monconEscrituras.filter((w) => String(w.path).startsWith('moncon_auditoria_v1/')).map((w) => JSON.stringify(w.valor)));
    ok(audit.length === 1 && /migracion/.test(audit[0]) && /3 nuevos/.test(audit[0]), `${et}: queda una línea de auditoría de la migración (${audit.join(' | ').slice(0, 160)})`);
  }
  ok(red.length === 0, `${et}: ninguna petición a la base real (${red.length})`);
  ok(errores.length === 0, `${et}: sin errores de página ${errores.join(' | ')}`);
  await ctx.close();
}

// ---- analista: no ve el botón ni puede abrir la ventana
{
  const ctx = await contexto(datos('analista'), { tema: 'light' });
  const { page, errores } = await abrir(ctx);
  ok(!(await page.$('#segBtnMigrar')), 'analista: sin botón «Revisar migración»');
  ok(await page.evaluate(() => document.getElementById('segModalMigracion').classList.contains('hidden')), 'analista: la ventana sigue oculta');
  ok((await escrituras(page)).length === 0, 'analista: sin escrituras');
  ok(errores.length === 0, `analista: sin errores de página ${errores.join(' | ')}`);
  await ctx.close();
}

await nav.close();
srv.close();
if (fallas.length) { console.error(`\n${fallas.length} falla(s)`); process.exit(1); }
console.log('\nMigración de seguimientos OK');
