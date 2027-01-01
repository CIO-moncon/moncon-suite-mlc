// ============================================================================
// hallazgos-seguimiento.mjs — «En seguimiento» marcado a mano en el formulario:
//  · al leer: un hallazgo con seguimientos pero sin marca es «Abierto»; uno
//    antiguo con estado EN_SEGUIMIENTO sigue «En seguimiento» (sin migrar la base);
//  · KPI «En seguimiento» y su filtro cuentan solo los marcados;
//  · el formulario pide el plan (cada N días, botones 1/3/7/14/28 y valor libre,
//    primer control y fechas puntuales) y muestra los próximos 3 controles;
//  · guardar escribe enSeguimiento/freqDias/seguimientoFechas/proximoSeg con
//    estado ACTIVO; registrar un control mueve el próximo según el plan;
//  · tarjeta con «cada N d» y control vencido en rojo; sin desborde a 390 px.
// Firebase falso (tests/e2e/firebase-falso): ninguna escritura sale del navegador.
// CAPTURAS=<carpeta> guarda formulario-plan-390.png y tarjeta-seguimiento-390.png.
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { DATOS_PRUEBA } from './datos-prueba.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..', process.env.SITIO || '.');
const FALSO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'firebase-falso');
const CAPTURAS = process.env.CAPTURAS || '';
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
const H = (id, o) => ({ id, area: 'AREA 52', componente: 'Motor', tecnica: 'Vibraciones', estado: 'ACTIVO', descripcion: 'Vibración 1X radial en descanso lado acople', accion: 'Revisar alineación', freqDias: 7, ...o, fechaDeteccion: dia(o.edad), creadoEn: Date.now() - o.edad * 86400000 });
const datos = {
  ...DATOS_PRUEBA,
  moncon_hallazgos_v4: {
    DERIVADO: H('DERIVADO', { equipo: 'MH2501', severidad: 'ALTA', edad: 12, proximoSeg: dia(-5), seguimientos: [{ fecha: dia(3), nota: 'Se controla, sigue igual' }] }),
    LEGADO: H('LEGADO', { equipo: 'MH5501', severidad: 'MEDIA', edad: 30, estado: 'EN_SEGUIMIENTO', proximoSeg: dia(2) }),
    MANUAL: H('MANUAL', { equipo: 'MH2704', severidad: 'CRITICA', edad: 20, enSeguimiento: true, freqDias: 7, proximoSeg: dia(-2) }),
    CERRADO: H('CERRADO', { equipo: 'MH2502', severidad: 'ALTA', edad: 40, estado: 'RESUELTO', fechaResuelto: dia(5), notaCierre: 'ok', enSeguimiento: true })
  }
};
const nav = await chromium.launch();
const ctx = await nav.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, colorScheme: 'light', locale: 'es-CL' });
await ctx.addInitScript((d) => {
  globalThis.__monconDatos = d; globalThis.__monconEscrituras = [];
  try { localStorage.setItem('moncon_recorrido_portal_v1', '1'); localStorage.setItem('moncon_tremor_tema', 'light'); } catch { /* */ }
}, datos);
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
const fallas = [];
const igual = (a, b, msg) => { if (JSON.stringify(a) !== JSON.stringify(b)) fallas.push(`${msg}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
const tarjeta = (id) => `#activosGrid article[data-hallazgo-id="${id}"]`;
const ultimaEscritura = (id) => page.evaluate((i) => {
  const e = (globalThis.__monconEscrituras || []).filter((x) => x.op === 'update' && x.path === 'moncon_hallazgos_v4' && x.valor && x.valor[i]).pop();
  return e ? e.valor[i] : null;
}, id);
// Módulo Seguimientos (D2): escrituras en moncon_fichas_equipo_v1/seguimientos con llave {MH}/HAL_<id>[/campo].
const escriturasModulo = () => page.evaluate(() => (globalThis.__monconEscrituras || []).filter((x) => x.path === 'moncon_fichas_equipo_v1/seguimientos').map((x) => ({ op: x.op, valor: x.valor })));
const esperarModulo = (clave, cond, msg) => page.waitForFunction(([k, c]) => (globalThis.__monconEscrituras || []).some((x) => x.path === 'moncon_fichas_equipo_v1/seguimientos' && x.valor && x.valor[k] !== undefined && new Function('v', `return ${c}`)(x.valor[k])), [clave, cond], { timeout: 15000 }).catch(() => fallas.push(`módulo: ${msg}`));
const esperarEscritura = (id, cond) => page.waitForFunction(([i, c]) => {
  const e = (globalThis.__monconEscrituras || []).filter((x) => x.op === 'update' && x.path === 'moncon_hallazgos_v4' && x.valor && x.valor[i]).pop();
  return !!e && new Function('v', `return ${c}`)(e.valor[i]);
}, [id, cond], { timeout: 15000 }).catch(() => fallas.push(`no se escribió ${id} con ${cond}`));
// MonconUI.prompt: el cuadro que se cierra queda ~160 ms en el DOM con .ui-fade-out (mismo #uiPromptTitle y
// [data-ui-input]); si otro se abre antes, conviven dos. Se lee siempre el vigente, nunca el que sale.
const DLG = '[data-ui-dialog]:not(.ui-fade-out)';
const esperarPregunta = (re, msg) => page.waitForFunction(([sel, f]) => {
  const d = [...document.querySelectorAll(sel)];
  return d.length === 1 && !!d[0].querySelector('[data-ui-input]') && new RegExp(f).test(d[0].querySelector('[data-ui-message]')?.textContent || '');
}, [DLG, re], { timeout: 10000 }).catch(() => fallas.push(msg));

await page.goto(BASE + 'hallazgos.html', { waitUntil: 'load' });
await page.waitForFunction(() => document.querySelectorAll('#activosGrid [data-hallazgo-id]').length >= 3, null, { timeout: 20000 });
await page.evaluate(() => { if (window.MonconUI) window.MonconUI.isEditMode = () => true; });
const hoy = await page.inputValue('#todayRefInput');
const mas = (n) => { const [y, m, d] = hoy.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const cl = (iso) => iso.split('-').reverse().join('-');

// 1. Lectura: sin derivación; el legado EN_SEGUIMIENTO se respeta; el cerrado no cuenta
igual(await page.getAttribute(tarjeta('DERIVADO'), 'data-estado'), 'abierto', 'con seguimientos pero sin marca = Abierto');
igual(await page.getAttribute(tarjeta('LEGADO'), 'data-estado'), 'seguimiento', 'legado EN_SEGUIMIENTO');
igual(await page.getAttribute(tarjeta('MANUAL'), 'data-estado'), 'seguimiento', 'marcado a mano');
igual((await page.textContent('#kpiSeguimiento')).trim(), '2', 'KPI En seguimiento');
igual(await page.$eval(`${tarjeta('MANUAL')} [data-frecuencia]`, (e) => e.textContent.trim()).catch(() => ''), 'Seguimiento cada 7 díascada 7 d', 'chip de frecuencia (texto lector + visible)');
igual(await page.$(`${tarjeta('DERIVADO')} [data-frecuencia]`), null, 'Abierto sin chip de frecuencia');
igual(await page.$eval(`${tarjeta('LEGADO')} [data-control]`, (e) => [e.getAttribute('data-control'), /text-red-700/.test(e.className)]).catch(() => null), ['vencido', true], 'control vencido en rojo');
await page.click('[data-kpi="SEGUIMIENTO"]');
await page.waitForTimeout(150);
igual((await page.evaluate(() => [...document.querySelectorAll('#activosGrid [data-hallazgo-id]')].map((a) => a.getAttribute('data-hallazgo-id')))).sort(), ['LEGADO', 'MANUAL'], 'filtro KPI En seguimiento');
await page.click('[data-kpi="SEGUIMIENTO"]');
await page.waitForTimeout(150);

// 2. Formulario: marcar «En seguimiento» en el derivado y armar el plan
await page.evaluate(() => window.openEditFindingModal('DERIVADO'));
await page.waitForSelector('#findingModal:not(.hidden)');
igual(await page.getAttribute('[data-estado-hallazgo="abierto"]', 'aria-pressed'), 'true', 'el derivado abre como Abierto');
igual(await page.isHidden('#fPlanSeguimiento'), true, 'Abierto: sin plan de seguimiento');
await page.click('[data-estado-hallazgo="seguimiento"]');
igual(await page.isVisible('#fPlanSeguimiento'), true, 'En seguimiento muestra el plan');
await page.click('[data-freq-rapida="3"]');
igual(await page.inputValue('#fFreqDias'), '3', 'botón 3 d');
igual(await page.getAttribute('[data-freq-rapida="3"]', 'aria-pressed'), 'true', 'botón 3 d marcado');
igual(await page.inputValue('#fProximoSeg'), mas(3), 'próximo = hoy + 3');
igual(await page.$$eval('#fPlanProximos li', (l) => l.map((x) => x.textContent.trim())), [mas(3), mas(6), mas(9)].map(cl), 'próximos 3 controles cada 3 d');
// valor libre
await page.fill('#fFreqDias', '10');
await page.dispatchEvent('#fFreqDias', 'input');
igual(await page.inputValue('#fProximoSeg'), mas(10), 'valor libre 10 d');
igual(await page.$$eval('[data-freq-rapida][aria-pressed="true"]', (l) => l.length), 0, 'ningún botón rápido con valor libre');
await page.click('[data-freq-rapida="14"]');
// fecha puntual antes del siguiente control
await page.fill('#fSegFechaNueva', mas(2));
await page.click('#fPlanSeguimiento button:has-text("Agregar")');
igual(await page.inputValue('#fProximoSeg'), mas(2), 'fecha puntual manda como próximo control');
igual(await page.$$eval('#fPlanProximos li', (l) => l.map((x) => x.textContent.trim())), [mas(2), mas(16), mas(30)].map(cl), 'después de la puntual sigue la frecuencia');
igual(await page.$$eval('#fSegFechasLista [data-quitar-fecha]', (l) => l.map((b) => b.getAttribute('data-quitar-fecha'))), [mas(2)], 'fecha puntual en la lista');
const medForm = await page.evaluate(() => {
  const m = document.querySelector('#findingModal > div');
  const fs_ = document.getElementById('fPlanControl');
  const chicos = [...fs_.querySelectorAll('button, input')].filter((b) => b.offsetParent && b.type !== 'hidden').map((b) => b.getBoundingClientRect()).filter((r) => r.height < 44).length;
  return { ancho: document.documentElement.scrollWidth, der: Math.max(m.getBoundingClientRect().right, fs_.getBoundingClientRect().right), chicos };
});
if (medForm.ancho > 390 || medForm.der > 390) fallas.push(`el formulario desborda 390 px: ${JSON.stringify(medForm)}`);
igual(medForm.chicos, 0, 'controles del plan de al menos 44 px en celular');
if (CAPTURAS) {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  await page.evaluate(() => {
    document.querySelectorAll('#panchaAutoPrompt, [data-ui-toast], .moncon-toast-stack').forEach((e) => e.remove());
    const fsP = document.getElementById('fPlanControl');
    fsP.scrollIntoView({ block: 'start' });
    const cont = document.getElementById('findingModal');
    cont.scrollTop = Math.max(0, cont.scrollTop - 12);
  });
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(CAPTURAS, 'formulario-plan-390-pantalla.png') });
  // el plan completo mide más que la pantalla: misma anchura (390 px), más alto solo para la captura
  await page.setViewportSize({ width: 390, height: 1500 });
  await page.waitForTimeout(200);
  await page.locator('#fPlanControl').screenshot({ path: path.join(CAPTURAS, 'formulario-plan-390.png') });
  await page.setViewportSize({ width: 390, height: 844 });
}
await page.evaluate(() => window.saveFinding());
await esperarEscritura('DERIVADO', "v.enSeguimiento === true && v.freqDias === 14");
const g1 = await ultimaEscritura('DERIVADO');
igual(g1 && [g1.estado, g1.enSeguimiento, g1.freqDias, g1.proximoSeg, g1.seguimientoFechas], ['ACTIVO', true, 14, mas(2), [mas(2)]], 'lo guardado (estado sigue ACTIVO)');
await page.waitForTimeout(200);
igual(await page.getAttribute(tarjeta('DERIVADO'), 'data-estado'), 'seguimiento', 'tarjeta en seguimiento tras guardar');
igual((await page.textContent('#kpiSeguimiento')).trim(), '3', 'KPI sube a 3');
await esperarModulo('MH2501/HAL_DERIVADO', "v.id === 'HAL_DERIVADO' && v.origen.tipo === 'hallazgo' && v.origen.hallazgoId === 'DERIVADO' && v.plan.frecuenciaDias === 14 && v.estado === 'ACTIVO'", 'marcar «En seguimiento» crea HAL_DERIVADO con su plan');
igual((await escriturasModulo()).every((w) => w.op === 'update'), true, 'el módulo se escribe solo con update');
igual(await page.$eval(`${tarjeta('DERIVADO')} [data-frecuencia]`, (e) => e.getAttribute('data-frecuencia')).catch(() => ''), '14', 'chip cada 14 d');

// 3. Registrar un control: el próximo avanza (primero la puntual pendiente, luego la frecuencia)
await page.evaluate(() => window.openFollowupModal('DERIVADO'));
await page.waitForSelector('#followupModal:not(.hidden)');
igual(await page.inputValue('#fuProxima'), mas(2), 'control de hoy → próximo la puntual pendiente');
await page.fill('#fuFecha', mas(2));
await page.dispatchEvent('#fuFecha', 'change');
igual(await page.inputValue('#fuProxima'), mas(16), 'control el día de la puntual → + 14 d');
await page.fill('#fuNota', 'Vibración estable 4,1 mm/s');
await page.evaluate(() => window.saveFollowup());
await esperarEscritura('DERIVADO', `v.proximoSeg === '${mas(16)}'`);
const g2 = await ultimaEscritura('DERIVADO');
igual(g2 && [g2.enSeguimiento, (g2.seguimientos || []).length], [true, 2], 'control guardado sin perder la marca');
await esperarModulo('MH2501/HAL_DERIVADO/proximoControl', `v === '${mas(16)}'`, 'el control del hallazgo mueve el próximo control del seguimiento');

// 4. Detalle con plan y próximos controles
await page.evaluate(() => window.openFindingDetail('DERIVADO'));
await page.waitForSelector('#findingDetailModal:not(.hidden)');
const det = await page.textContent('#findingDetailBody');
if (!/EN SEGUIMIENTO · cada 14 d/.test(det)) fallas.push('detalle sin «EN SEGUIMIENTO · cada 14 d»');
if (!det.includes(`Próximos controles: ${cl(mas(16))} · ${cl(mas(30))} · ${cl(mas(44))}`)) fallas.push(`detalle sin próximos controles: ${det.replace(/\s+/g, ' ').slice(0, 400)}`);
await page.evaluate(() => window.closeModal('findingDetailModal'));

if (CAPTURAS) {
  await page.click('[data-kpi="SEGUIMIENTO"]');
  await page.waitForTimeout(200);
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelectorAll('#panchaAutoPrompt, [data-ui-toast], [role="status"][class*="fixed"], [class*="fixed"][class*="bottom"]').forEach((e) => { if (!e.closest('#activosGrid')) e.style.display = 'none'; }));
  await page.$eval(tarjeta('LEGADO'), (e) => e.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(200);
  await page.locator(tarjeta('LEGADO')).screenshot({ path: path.join(CAPTURAS, 'tarjeta-seguimiento-390.png') });
  await page.screenshot({ path: path.join(CAPTURAS, 'lista-seguimiento-390.png') });
  await page.click('[data-kpi="SEGUIMIENTO"]');
}

// 5. Desmarcar: vuelve a Abierto y se quitan marca y plan
await page.evaluate(() => window.openEditFindingModal('DERIVADO'));
await page.waitForSelector('#findingModal:not(.hidden)');
igual(await page.getAttribute('[data-estado-hallazgo="seguimiento"]', 'aria-pressed'), 'true', 'abre como En seguimiento');
igual(await page.inputValue('#fFreqDias'), '14', 'frecuencia cargada');
igual(await page.inputValue('#fProximoSeg'), mas(16), 'próximo cargado sin recalcular');
await page.click('[data-estado-hallazgo="abierto"]');
await page.evaluate(() => { window.saveFinding(); });
await esperarEscritura('DERIVADO', "!('enSeguimiento' in v)");
// De «En seguimiento» a «Abierto» sin cerrar: misma pregunta que al cerrar (motivo editable, vacío de partida)
await esperarPregunta('MH2501', 'no aparece «¿Cerrar también el seguimiento?» al volver a Abierto');
igual(((await page.textContent(`${DLG} #uiPromptTitle`).catch(() => '')) || '').trim(), '¿Cerrar también el seguimiento?', 'título de la pregunta al volver a Abierto');
igual(/vuelve a «Abierto»/.test((await page.textContent(DLG).catch(() => '')) || ''), true, 'el mensaje dice que vuelve a «Abierto»');
igual(await page.inputValue(`${DLG} [data-ui-input]`).catch(() => 'x'), '', 'motivo propuesto vacío');
await page.fill(`${DLG} [data-ui-input]`, 'Queda para la próxima parada');
await page.click(`${DLG} [data-ui-confirm]`);
await esperarModulo('MH2501/HAL_DERIVADO/cierre', "v.resultado === 'RESUELTO' && v.motivo === 'Hallazgo vuelve a «Abierto» en Hallazgos (sin seguimiento): Queda para la próxima parada'", 'volver a Abierto cierra el seguimiento (Resuelto) con el motivo escrito');
const g3 = await ultimaEscritura('DERIVADO');
igual(g3 && [g3.estado, 'enSeguimiento' in g3, 'seguimientoFechas' in g3], ['ACTIVO', false, false], 'desmarcado');
igual((await page.textContent('#kpiSeguimiento')).trim(), '2', 'KPI vuelve a 2');

// 6. Legado EN_SEGUIMIENTO guardado otra vez: ACTIVO + enSeguimiento (no se migra al leer)
igual(await page.evaluate(() => (globalThis.__monconEscrituras || []).some((e) => e.valor && e.valor.LEGADO)), false, 'el legado no se escribe al leer');
await page.evaluate(() => window.openEditFindingModal('LEGADO'));
await page.waitForSelector('#findingModal:not(.hidden)');
igual(await page.getAttribute('[data-estado-hallazgo="seguimiento"]', 'aria-pressed'), 'true', 'legado abre En seguimiento');
await page.evaluate(() => window.saveFinding());
await esperarEscritura('LEGADO', "v.enSeguimiento === true");
const g4 = await ultimaEscritura('LEGADO');
igual(g4 && [g4.estado, g4.enSeguimiento, g4.proximoSeg], ['ACTIVO', true, dia(2)], 'legado guardado como ACTIVO + enSeguimiento');
igual(await page.evaluate(() => (globalThis.__monconEscrituras || []).filter((e) => String(e.path).startsWith('moncon_hallazgos_v4') && e.op !== 'update').length), 0, 'solo update por registro');
await esperarModulo('MH5501/HAL_LEGADO', "v.estado === 'ACTIVO' && v.proximoControl.length === 10", 'el legado en seguimiento también crea HAL_LEGADO');

// 7. Cerrar el hallazgo: pregunta si cerrar también el seguimiento (Resuelto + motivo editable)
await page.evaluate(() => window.openResolveModal('LEGADO'));
await page.fill('#rNotaCierre', 'Cambio de rodamiento, vibración normal');
await page.evaluate(() => { window.confirmResolveFinding(); });
// el de la etapa 5 (MH2501) puede seguir saliendo: se espera el de MH5501
await esperarPregunta('MH5501', 'no aparece «¿Cerrar también el seguimiento?»');
igual(((await page.textContent(`${DLG} #uiPromptTitle`).catch(() => '')) || '').trim(), '¿Cerrar también el seguimiento?', 'título de la pregunta');
igual(await page.inputValue(`${DLG} [data-ui-input]`).catch(() => ''), 'Cambio de rodamiento, vibración normal', 'motivo propuesto = nota de cierre');
await page.click(`${DLG} [data-ui-confirm]`);
await esperarModulo('MH5501/HAL_LEGADO/cierre', "v.resultado === 'RESUELTO' && /Cambio de rodamiento/.test(v.motivo)", 'cerrar el seguimiento queda como Resuelto con el motivo');

await nav.close(); srv.close();
if (errores.length) fallas.push('errores de página: ' + errores.join(' | '));
for (const f of fallas) console.log('✗', f);
if (fallas.length) process.exit(1);
console.log('✓ «En seguimiento» a mano: lectura sin derivar, legado, KPI y filtro, plan (1/3/7/14/28, libre, puntuales), próximos 3, guardado, control que avanza, desmarcar, 390 px; módulo Seguimientos HAL_<id> (alta, próximo control, cierre preguntado al cerrar y al volver a Abierto)');
