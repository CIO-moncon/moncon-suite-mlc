// ============================================================================
// etapa-velocidad.test.mjs — Etapa de rendimiento (descargas RTDB y peso de página)
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { unirHistorialOm } from '../js/rtdb-lectura-core.js';

const PAGINAS = fs.readdirSync('.').filter((f) => f.endsWith('.html'));

test('#16: ninguna página carga jsPDF ni Chart.js con <script> en la primera pantalla', () => {
  for (const page of PAGINAS) {
    const html = fs.readFileSync(page, 'utf8');
    const scripts = html.match(/<script[^>]*src="[^"]*"[^>]*>/g) || [];
    for (const s of scripts) {
      assert.ok(!/jspdf/i.test(s), `${page} aún carga jsPDF por <script>`);
      assert.ok(!/chart\.umd/i.test(s), `${page} aún carga Chart.js por <script>`);
    }
  }
});

test('#16: vendor-loader descarga jsPDF y Chart.js bajo demanda con SRI', async () => {
  const src = fs.readFileSync('js/vendor-loader.js', 'utf8');
  assert.match(src, /export const ensureJsPDF/);
  assert.match(src, /export function ensureChart/);
  assert.match(src, /export function chartDisponible/);
  assert.match(src, /jspdf\.umd\.min\.js[\s\S]*integrity: 'sha384-/);
  assert.match(src, /chart\.umd\.min\.js[\s\S]*integrity: 'sha384-/);
  const pdf = fs.readFileSync('js/pdf-report.js', 'utf8');
  assert.match(pdf, /await ensureJsPDF\(\)/);
  assert.match(pdf, /const JsPDF = await getJsPdf\(\)/);
  const tv = fs.readFileSync('js/tv.js', 'utf8');
  assert.match(tv, /moncon-chart-listo/);
});

test('#16: los módulos que dibujan con Chart.js piden la librería al dibujar', () => {
  for (const f of ['ciclos', 'control-sap', 'dynamox', 'mapa-planta', 'mediciones-tag', 'analisis-aceite', 'centro-operaciones']) {
    const src = fs.readFileSync(`js/${f}.js`, 'utf8');
    assert.match(src, /chartDisponible\(/, `${f}.js debe usar chartDisponible()`);
    assert.ok(!/typeof Chart === 'undefined'\) return/.test(src), `${f}.js no debe abandonar el dibujo si Chart.js aún no llega`);
  }
});

// ---------------------------------------------------------------------------
// #12 consultas acotadas
// ---------------------------------------------------------------------------
import {
  debeRevalidar,
  fusionarHallazgos,
  aplicarDeltaResumen,
  marcaMaximaResumen,
  RANGO_CLAVES_MH,
  TTL_LECTURA
} from '../js/rtdb-lectura-core.js';

test('#12: debeRevalidar respeta la vigencia y desconfía de relojes adelantados', () => {
  const ahora = 1_000_000_000;
  assert.equal(debeRevalidar(0, 1000, ahora), true);
  assert.equal(debeRevalidar(ahora - 500, 1000, ahora), false);
  assert.equal(debeRevalidar(ahora - 1000, 1000, ahora), true);
  assert.equal(debeRevalidar(ahora + 10 * 60 * 1000, 1000, ahora), true);
  assert.ok(TTL_LECTURA.activosCriticos >= 60 * 60 * 1000);
});

test('#12: fusionarHallazgos toma los activos en vivo y del histórico solo los cerrados', () => {
  const historico = {
    a: { id: 'a', equipo: 'MH1001', estado: 'ACTIVO' },   // ya resuelto: no está en vivo
    b: { id: 'b', equipo: 'MH1001', estado: 'RESUELTO' },
    c: { id: 'c', equipo: 'MH1002', estado: 'ACTIVO' }
  };
  const vivo = { c: { id: 'c', equipo: 'MH1002', estado: 'ACTIVO', severidad: 'CRITICA' }, d: { id: 'd', equipo: 'MH1003', estado: 'ACTIVO' } };
  const r = fusionarHallazgos(historico, vivo);
  const ids = r.map((h) => h.id).sort();
  assert.deepEqual(ids, ['b', 'c', 'd']);
  assert.equal(r.find((h) => h.id === 'c').severidad, 'CRITICA');
});

test('#12: aplicarDeltaResumen mezcla filas cambiadas y avanza la marca', () => {
  const base = { MH1: { mh: 'MH1', actualizadoEn: 10 }, MH2: { mh: 'MH2', actualizadoEn: 20 } };
  const { base: nueva, marca } = aplicarDeltaResumen(base, { MH2: { mh: 'MH2', actualizadoEn: 30, area: 'X' }, MH3: { mh: 'MH3', actualizadoEn: 25 } }, 20);
  assert.equal(marca, 30);
  assert.equal(nueva.MH2.area, 'X');
  assert.ok(nueva.MH1 && nueva.MH3);
  assert.equal(base.MH2.actualizadoEn, 20, 'no muta la base');
  assert.equal(marcaMaximaResumen(nueva), 30);
});

test('#12: el rango de claves MH excluye _ruf_rul y otras claves internas', () => {
  const dentro = (k) => k >= RANGO_CLAVES_MH.desde && k <= RANGO_CLAVES_MH.hasta;
  assert.ok(dentro('MH2712'));
  assert.ok(dentro('MH10234A'));
  assert.ok(!dentro('_ruf_rul'));
  assert.ok(!dentro('_meta'));
});

test('#12: los módulos ya no escuchan nodos completos señalados en la auditoría', () => {
  const centro = fs.readFileSync('js/centro-operaciones.js', 'utf8');
  assert.ok(!/onValue\(ref\(db, COL\.activosCriticos/.test(centro), 'centro: activos_criticos con copia local');
  assert.ok(!/onValue\(ref\(db, COL\.hallazgos/.test(centro), 'centro: hallazgos solo ACTIVO en vivo');
  assert.ok(!/onValue\(ref\(db, COL\.controlSap/.test(centro), 'centro: SAP con ventana limitToLast');
  assert.ok(!/onValue\(ref\(db, COL\.ciclosConfig/.test(centro), 'centro: config solo claves MH');
  const ciclos = fs.readFileSync('js/ciclos.js', 'utf8');
  assert.ok(!/onValue\(ref\(db, NODE_(ACTIVOS|CONFIG|DYNAMOX)\)/.test(ciclos), 'ciclos: sin onValue a activos/config/dynamox completos');
  const dyn = fs.readFileSync('js/dynamox.js', 'utf8');
  assert.ok(!/onValue\(ref\(db, HALLAZGOS_PATH\)/.test(dyn), 'dynamox: hallazgos solo ACTIVO');
  const hall = fs.readFileSync('js/hallazgos.js', 'utf8');
  assert.ok(!/onValue\(ref\(db, NODE_CICLOS_CONFIG\)/.test(hall), 'hallazgos: config con get() de claves MH');
  for (const f of ['js/portal-heatmap.js', 'js/portal-moncon-pro.js']) {
    const src = fs.readFileSync(f, 'utf8');
    assert.ok(!/onValue\(ref\(db, COL\.equiposResumen/.test(src), `${f}: resumen por delta compartido`);
    assert.match(src, /suscribirResumenEquipos\(/);
  }
  const rules = JSON.parse(fs.readFileSync('firebase-rules.json', 'utf8')).rules;
  assert.ok(rules.moncon_hallazgos_v4['.indexOn'].includes('estado'), 'índice estado publicado');
  assert.ok(rules.equipos_resumen_v1['.indexOn'].includes('actualizadoEn'), 'índice actualizadoEn publicado');
});

test('#2 portal: startSync() ya no escucha nodos completos en cada visita', () => {
  const index = fs.readFileSync('js/portal-controlador.js', 'utf8');
  const sync = index.slice(index.indexOf('function startSync()'), index.indexOf('let syncStarted'));
  for (const nodo of ['nodeActivos', 'nodeHistorial', 'nodeHallazgos', 'nodeCiclosCfg', 'nodeDynamox', 'nodeControlSap']) {
    assert.ok(!new RegExp(`onValue\\(ref\\(db, ${nodo}\\)`).test(sync), `portal: ${nodo} no debe bajarse completo con onValue`);
  }
  assert.match(sync, /clave: 'rtdb_activos_criticos'/);
  assert.match(sync, /clave: 'rtdb_sensores_dynamox'/);
  assert.match(sync, /clave: 'rtdb_hallazgos_historico'/);
  assert.match(sync, /orderByChild\('estado'\), equalTo\(ESTADO_HALLAZGO_ACTIVO\)/);
  assert.match(sync, /query\(ref\(db, nodeControlSap\), limitToLast\(VENTANA_CICLOS\.limiteSap\)\)/);
  assert.match(sync, /consultaClavesMh\(nodeCiclosCfg\)/);
  assert.match(sync, /orderByChild\(VENTANA_CICLOS\.campoOrdenHistorialOm\),\s*limitToLast\(VENTANA_CICLOS\.limiteHistorialOm\)/);
});

test('#2 portal: unirHistorialOm suma la ventana en vivo sobre la copia local', () => {
  const r = unirHistorialOm({ a: { mh: 'MH1', v: 1 }, b: { mh: 'MH2' }, x: null }, { a: { mh: 'MH1', v: 2 }, c: { mh: 'MH3' } });
  assert.deepEqual(Object.keys(r).sort(), ['a', 'b', 'c']);
  assert.equal(r.a.v, 2);
  assert.deepEqual(unirHistorialOm(undefined, undefined), {});
});

test('#2 portal: con la ventana llena, la copia local no se cuela en los 400 más recientes', async () => {
  const { ventanaHistorialOm, VENTANA_CICLOS } = await import('../js/ciclos-indice.js');
  const vivo = {};
  for (let i = 0; i < VENTANA_CICLOS.limiteHistorialOm; i += 1) {
    vivo[`k${i}`] = { mh: 'MH1', fechaInspeccion: `2026-12-${String(1 + (i % 18)).padStart(2, '0')}` };
  }
  // 'borrado' ya no existe en el servidor pero sigue en la copia local con fecha reciente.
  const historico = { borrado: { mh: 'MH9', fechaInspeccion: '2026-12-18' }, viejo: { mh: 'MH2', fechaInspeccion: '2025-01-01' } };
  const r = unirHistorialOm(historico, vivo, { campo: VENTANA_CICLOS.campoOrdenHistorialOm, limite: VENTANA_CICLOS.limiteHistorialOm });
  assert.ok(!('borrado' in r));
  assert.ok('viejo' in r, 'los informes antiguos siguen sumando al conteo total');
  assert.deepEqual(Object.keys(ventanaHistorialOm(r)).sort(), Object.keys(vivo).sort());
});

test('#15: Ciclos, Centro, Control SAP, Pancha-propuestas y heatmap liberan sus escuchas en pagehide', () => {
  for (const f of ['ciclos', 'centro-operaciones', 'control-sap', 'pancha-propuestas', 'portal-heatmap']) {
    const src = fs.readFileSync(`js/${f}.js`, 'utf8');
    assert.match(src, /import \{[^}]*\bescuchar\b[^}]*\} from '\.\/rtdb-lectura\.js\?v=/, `${f}.js importa escuchar()`);
    const sueltas = src.split('\n').filter((l) => /^\s*onValue\(/.test(l));
    assert.deepEqual(sueltas, [], `${f}.js no debe dejar onValue() sin escuchar()`);
    assert.match(src, /escuchar\(\(\) => onValue\(/);
  }
  const lectura = fs.readFileSync('js/rtdb-lectura.js', 'utf8');
  assert.match(lectura, /addEventListener\('pagehide'/);
  assert.match(lectura, /addEventListener\('pageshow'/);
});

test('#14: saveRecords() escribe con update() multiruta solo filas nuevas o con huella distinta', async () => {
  const { construirPatchRegistrosCiclos, huellasDesdeSnapshot } = await import('../js/ciclos-guardado.js');
  const { llaveCiclos, calcularHuellaRegistro } = await import('../js/import-incremental-core.js');
  const igual = { e: 'MH9001', a: 'AREA 49', s: '50', fp: '2026-12-10', fe: '2026-12-10', r: 1, om: 'OM1', fechaIso: '2026-12-10' };
  const cambia = { e: 'MH9002', a: 'AREA 49', s: '44', fp: '2026-10-30', fe: '', r: 0, om: 'OM2', fechaIso: '2026-10-30' };
  const nueva = { e: 'MH9003', a: 'AREA 49', s: '51', fp: '2026-12-15', fe: '2026-12-15', r: 1, om: 'OM3', fechaIso: '2026-12-15' };
  const kIgual = llaveCiclos(igual);
  const kCambia = llaveCiclos(cambia);
  const snap = {
    [kIgual]: { ...igual, llave: kIgual, huella: await calcularHuellaRegistro(igual), actualizadoEn: 1 },
    [kCambia]: { ...cambia, r: 1, fe: '2026-10-30', llave: kCambia, huella: await calcularHuellaRegistro({ ...cambia, r: 1, fe: '2026-10-30' }), actualizadoEn: 1 }
  };
  const huellas = huellasDesdeSnapshot(snap);
  const registros = [{ ...snap[kIgual] }, { ...cambia, llave: kCambia, huella: 'vieja' }, nueva];
  const r = await construirPatchRegistrosCiclos(registros, huellas, { nodoRegistros: 'ciclos_registros_v2', nodoHuellas: 'ciclos_huellas_v2', ahora: 5 });
  assert.equal(r.iguales, 1);
  assert.equal(r.cambiadas, 1);
  assert.equal(r.nuevas, 1);
  assert.ok(!(`ciclos_registros_v2/${kIgual}` in r.patch), 'fila igual no se reescribe');
  assert.equal(r.patch[`ciclos_registros_v2/${kCambia}`].r, 0);
  assert.equal(r.patch[`ciclos_registros_v2/${llaveCiclos(nueva)}`].actualizadoEn, 5);
  assert.equal(Object.keys(r.patch).length, 4, 'registro + huella por cada fila escrita');
  assert.ok(Object.keys(r.patch).every((k) => /^ciclos_(registros|huellas)_v2\//.test(k)), 'nunca toca la raíz ni el nodo legado');
  // Segunda pasada sin cambios: nada que escribir.
  const r2 = await construirPatchRegistrosCiclos(registros.map((x) => ({ ...x, huella: undefined })), r.huellas, { nodoRegistros: 'ciclos_registros_v2', nodoHuellas: 'ciclos_huellas_v2' });
  assert.equal(Object.keys(r2.patch).length, 0);
  const src = fs.readFileSync('js/ciclos.js', 'utf8');
  const save = src.slice(src.indexOf('function saveRecords()'), src.indexOf('function saveSingleEquipmentConfig'));
  assert.ok(!/\bset\(ref\(db, NODE_RECORDS\)/.test(save), 'saveRecords ya no usa set() del arreglo completo');
  assert.match(save, /update\(ref\(db\), patch\)/);
});

test('#11: Ciclos y el portal leen su copia local al cargar el módulo, no al recibir moncon-auth-ready', () => {
  const ciclos = fs.readFileSync('js/ciclos.js', 'utf8').replace(/\r\n/g, '\n');
  const init = ciclos.slice(ciclos.indexOf('function initFirebaseSync()'), ciclos.indexOf('function saveRecords()'));
  assert.ok(!/leerRegistrosCache\('ciclos'\)/.test(init), 'ciclos: la hidratación no vive dentro de initFirebaseSync');
  assert.match(ciclos, /\nhidratarCiclosDesdeCopiaLocal\(\);\n/);
  assert.ok(ciclos.indexOf('\nhidratarCiclosDesdeCopiaLocal();') < ciclos.indexOf("addEventListener('moncon-auth-ready', initFirebaseSync"));
  assert.match(ciclos, /guardarInstantanea\(CLAVE_KPIS_CICLOS/);
  const index = fs.readFileSync('js/portal-controlador.js', 'utf8').replace(/\r\n/g, '\n');
  const sync = index.slice(index.indexOf('function startSync()'), index.indexOf('function pintarKpisPortalGuardados()'));
  assert.ok(!/leerRegistrosCache\('portal_kpis'\)/.test(sync), 'portal: la copia de KPI no espera startSync()');
  assert.match(index, /\n\s*pintarKpisPortalGuardados\(\);\n\s*\n\s*let syncStarted = false;/);
});
