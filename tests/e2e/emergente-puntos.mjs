// ============================================================================
// emergente-puntos.mjs — Regla de ciclo y registro de emergentes por puntos en
// el navegador, con el Firebase falso (nada sale a la base real).
// ----------------------------------------------------------------------------
// 1) Ciclos (escritorio 1366): un equipo 100 % sensorizado y reportando muestra
//    "Cubierto por Dynamox 100 %" y queda al día; uno con 1 de 3 puntos muestra
//    "Dynamox parcial 1/3 puntos" y su planilla/emergente queda como historial.
// 2) Ciclos > Seguimientos > Registrar emergente: marca puntos, pide seguimiento,
//    guarda en moncon_fichas_equipo_v1/intervenciones/{MH}/{id} (una escritura).
// 3) Control SAP (móvil 390): el botón de la orden EMERGENTE abre la misma
//    ventana con el MH y la OM; la ventana no desborda a 390 px.
// Capturas en $CAPTURAS (si se define).
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { DATOS_PRUEBA } from './datos-prueba.mjs';
import { calcularSemanaPms } from '../../js/semana-pms.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..', process.env.SITIO || '.');
const FALSO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'firebase-falso');
const CAPTURAS = process.env.CAPTURAS || '';
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };

const iso = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const pms = calcularSemanaPms(new Date()).code;
const DATOS = JSON.parse(JSON.stringify(DATOS_PRUEBA));
Object.assign(DATOS.activos_criticos, {
  MH9301: { mh: 'MH9301', area: 'AREA 52', descripcion: 'Correa 9301 (100 % Dynamox)', criticidad: 'NORMAL', componentes: [
    { id: 'c1', nombre: 'Motor LA', tipo: 'vibracion' }, { id: 'c2', nombre: 'Motor LOA', tipo: 'vibracion' },
    { id: 'c3', nombre: 'Polea motriz', tipo: 'vibracion' }, { id: 'c4', nombre: 'Carcasa motor', tipo: 'termografia' }] },
  MH9302: { mh: 'MH9302', area: 'AREA 52', descripcion: 'Correa 9302 (Dynamox parcial)', criticidad: 'ALERTA', componentes: [
    { id: 'd1', nombre: 'Motor LA', tipo: 'vibracion' }, { id: 'd2', nombre: 'Motor LOA', tipo: 'vibracion' },
    { id: 'd3', nombre: 'Polea conducida', tipo: 'vibracion' }] }
});
DATOS.moncon_sensores_dynamox_v1 = {
  S1: { idSensor: 'DX-9301-1', tagEquipo: 'MH9301', puntoMedicion: 'Motor LA', estadoConexion: 'En línea', fechaUltimaDescarga: iso(2) },
  S2: { idSensor: 'DX-9301-2', tagEquipo: 'MH9301', puntoMedicion: 'Motor LOA', estadoConexion: 'En línea', fechaUltimaDescarga: iso(1) },
  S3: { idSensor: 'DX-9301-3', tagEquipo: 'MH9301', puntoMedicion: 'Polea motriz', estadoConexion: 'En línea', fechaUltimaDescarga: iso(1) },
  S4: { idSensor: 'DX-9302-1', tagEquipo: 'MH9302', puntoMedicion: 'Motor LA', estadoConexion: 'En línea', fechaUltimaDescarga: iso(1) }
};
DATOS.sap_ordenes_v2 = {
  o1: { numeroOrden: '20012345', tagEquipo: 'MH9302', area: 'AREA 52', tipoOrden: 'EMERGENTE', estadoSAP: 'NOTI', fechaProgramada: iso(0), semanaPlanificada: pms, descripcionTrabajo: 'EMERGENTE VIBRACIÓN MOTOR LA' },
  o2: { numeroOrden: '30054321', tagEquipo: 'MH9302', area: 'AREA 52', tipoOrden: 'PMS_PROGRAMADO', estadoSAP: 'CTEC', fechaProgramada: iso(40), semanaPlanificada: calcularSemanaPms(new Date(Date.now() - 40 * 864e5)).code, descripcionTrabajo: 'RUTA VIBRACIONES 28D' }
};
DATOS.ciclos_registros_v2.r9 = { e: 'MH9302', a: 'AREA 52', fp: iso(3), fechaIso: iso(3), fe: iso(3), r: 1, tp: 'Programada', om: '30099999', ac: 'Planilla: medido', actualizadoEn: Date.now() };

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

async function contexto(opciones) {
  const ctx = await nav.newContext({ serviceWorkers: 'block', ...opciones });
  await ctx.addInitScript((d) => { globalThis.__monconDatos = d; globalThis.__monconEscrituras = []; try { localStorage.setItem('moncon_recorrido_portal_v1', '1'); sessionStorage.setItem('moncon_edit_mode_v1', '1'); } catch { /* sin storage */ } }, DATOS);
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
const foto = async (loc, nombre) => { if (CAPTURAS) { fs.mkdirSync(CAPTURAS, { recursive: true }); await loc.screenshot({ path: path.join(CAPTURAS, nombre) }); } };

// ---------------------------------------------------------------- 1 y 2: Ciclos escritorio
{
  const ctx = await contexto({ viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  await page.goto(BASE + 'ciclos.html', { waitUntil: 'load' });
  await page.waitForFunction(() => /MH9301/.test(document.getElementById('consolidadoBody')?.textContent || ''), null, { timeout: 25000 });
  await page.fill('#searchInput', 'MH930');
  await page.dispatchEvent('#searchInput', 'input');
  await page.waitForFunction(() => { const t = document.getElementById('consolidadoBody')?.textContent || ''; return /MH9301/.test(t) && /MH9302/.test(t) && !/MH2704/.test(t); }, null, { timeout: 10000 });
  const filas = await page.$$eval('#consolidadoBody tr', (trs) => trs.map((tr) => tr.textContent.replace(/\s+/g, ' ').trim()));
  const f1 = filas.find((t) => t.includes('MH9301')) || '';
  const f2 = filas.find((t) => t.includes('MH9302')) || '';
  ok(/Cubierto por Dynamox 100 %/.test(f1), 'MH9301 muestra "Cubierto por Dynamox 100 %"');
  ok(/Al día|AL DÍA|Medido/i.test(f1), 'MH9301 queda medido / al día por Dynamox 100 %');
  ok(/Dynamox parcial 1\/3 puntos/.test(f2), 'MH9302 muestra "Dynamox parcial 1/3 puntos"');
  ok(/Historial/.test(f2), 'MH9302: la planilla / emergente aparece como historial, no reinicia');
  ok(/Vencido|VENCIDO|Pendiente/i.test(f2), 'MH9302 sigue vencido / pendiente (OM programada hace 40 d)');
  await foto(page.locator('#viewConsolidado'), 'ciclos-dynamox-100-y-parcial-escritorio.png');

  await page.click('#tabSeguimientosBtn');
  await page.waitForSelector('#segBtnEmergente', { timeout: 10000 });
  await page.click('#segBtnEmergente');
  await page.waitForSelector('#emergenteRegistroModal #emgMh', { timeout: 10000 });
  await page.fill('#emgMh', 'MH9302');
  await page.dispatchEvent('#emgMh', 'change');
  await page.waitForFunction(() => document.querySelectorAll('#emgPuntos input[type=checkbox]').length === 3, null, { timeout: 10000 });
  const fuente = await page.textContent('#emgFuente');
  ok(/3 punto\(s\) · lista desde activos críticos/.test(fuente), `lista de puntos desde activos críticos (${fuente.trim()})`);
  await page.check('#emgPuntos input[value="d2"]');
  await page.check('input[name=emgSeg][value=si]');
  await page.fill('#emgOm', '20012345');
  await page.fill('#emgNota', 'Alza en Motor LOA, se confirma con espectro');
  await page.waitForSelector('#emgSegPuntos input[value="d2"]:checked');
  await foto(page.locator('#emergenteRegistroModal > div'), 'emergente-escritorio.png');
  await page.click('[data-emg=guardar]');
  await page.waitForFunction(() => !document.getElementById('emergenteRegistroModal'), null, { timeout: 10000 })
    .catch(async () => { console.log('FAIL la ventana no se cerró:', await page.textContent('#emgError').catch(() => ''), errores.join(' | ')); });
  const escrituras = await page.evaluate(() => globalThis.__monconEscrituras.filter((w) => /intervenciones\/MH9302\//.test(w.path)));
  ok(escrituras.length === 1 && escrituras[0].op === 'update', `una escritura update en intervenciones/MH9302 (${escrituras.map((w) => w.path).join(', ')})`);
  const reg = escrituras[0] && escrituras[0].valor;
  ok(reg && reg.tipo === 'medicion_emergente' && reg.cierraCiclo === false, 'registro medicion_emergente con cierraCiclo=false');
  ok(reg && reg.seguimiento && reg.seguimiento.activo === true && JSON.stringify(reg.puntos.seguimiento) === '["Motor LOA"]', 'seguimiento activo para Motor LOA');
  ok(reg && reg.puntos && reg.puntos.total === 3 && reg.puntos.medidos.length === 1, 'puntos medidos 1/3 guardados');
  const otras = await page.evaluate(() => globalThis.__monconEscrituras.filter((w) => !/intervenciones\/MH9302\/|^auditoria|audit/.test(w.path)).map((w) => w.path));
  ok(!otras.some((p) => /ciclos_registros_v2|moncon_ciclos_config_v3|equipos_resumen_v1/.test(p)), `la emergente no toca el ciclo (${otras.join(', ') || 'sin otras escrituras'})`);
  ok(errores.length === 0, `sin errores de página en ciclos.html ${errores.join(' | ')}`);
  await ctx.close();

  // El SDK falso no emite cambios en vivo: se vuelve a abrir Ciclos con lo escrito
  // para ver que el seguimiento aparece con el mecanismo existente.
  if (escrituras[0]) {
    const p = escrituras[0].path.split('/');
    DATOS.moncon_fichas_equipo_v1 = { intervenciones: { [p[2]]: { [p[3]]: escrituras[0].valor } } };
    const ctx2 = await contexto({ viewport: { width: 1366, height: 900 } });
    const page2 = await ctx2.newPage();
    await page2.goto(BASE + 'ciclos.html', { waitUntil: 'load' });
    await page2.waitForFunction(() => /MH9301/.test(document.getElementById('consolidadoBody')?.textContent || ''), null, { timeout: 25000 });
    await page2.click('#tabSeguimientosBtn');
    await page2.waitForFunction(() => /MH9302/.test(document.getElementById('viewSeguimientos')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
    const txt = (await page2.textContent('#viewSeguimientos')).replace(/\s+/g, ' ');
    ok(/MH9302/.test(txt) && /Emergente 0\/4|emergente/i.test(txt), 'el seguimiento de la emergente aparece en Ciclos > Seguimientos');
    await foto(page2.locator('#viewSeguimientos'), 'seguimientos-con-emergente-escritorio.png');
    await ctx2.close();
  }
}

// ---------------------------------------------------------------- 3: Control SAP móvil 390
{
  const ctx = await contexto({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  await page.goto(BASE + 'control-sap.html', { waitUntil: 'load' });
  const btn = page.locator('button[data-action="registrar-puntos"]').first();
  await btn.waitFor({ state: 'attached', timeout: 25000 });
  ok(await page.locator('button[data-action="registrar-puntos"]').count() === 1, 'solo la orden EMERGENTE tiene el botón de puntos');
  await btn.scrollIntoViewIfNeeded();
  await btn.click();
  await page.waitForFunction(() => document.querySelectorAll('#emgPuntos input[type=checkbox]').length === 3, null, { timeout: 10000 });
  ok(await page.inputValue('#emgOm') === '20012345', 'la ventana trae la OM emergente');
  ok(/MH9302/.test(await page.textContent('#emgSub')), 'la ventana trae el MH de la orden');
  await page.check('#emgPuntos input[value="d1"]');
  await page.check('input[name=emgSeg][value=si]');
  const anchos = await page.evaluate(() => { const p = document.querySelector('#emergenteRegistroModal > div'); const r = p.getBoundingClientRect(); return { izq: r.left, der: r.right, scroll: p.scrollWidth, cliente: p.clientWidth, vw: window.innerWidth }; });
  ok(anchos.izq >= 0 && anchos.der <= anchos.vw && anchos.scroll <= anchos.cliente + 1, `la ventana cabe en 390 px (${JSON.stringify(anchos)})`);
  await foto(page.locator('#emergenteRegistroModal > div'), 'emergente-movil-390.png');
  await page.screenshot({ path: CAPTURAS ? path.join(CAPTURAS, 'emergente-movil-390-pantalla.png') : '/tmp/emg390.png' });
  ok(errores.length === 0, `sin errores de página en control-sap.html ${errores.join(' | ')}`);
  await ctx.close();
}

await nav.close();
srv.close();
if (fallas.length) { console.error(`emergente-puntos: ${fallas.length} falla(s)`); process.exit(1); }
console.log('emergente-puntos: todo OK');
