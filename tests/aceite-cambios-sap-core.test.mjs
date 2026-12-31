// ============================================================================
// aceite-cambios-sap-core.test.mjs — cambios de aceite desde Control SAP:
// textos positivos y negativos, compartimentos, fechas, estados y emparejado
// detectado ↔ OM a ±7 días.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  esCambioAceiteSap, compartimentosDeTexto, compartimentosDeComponente, cambiosAceiteDesdeSap,
  cambioSapAplicaAComponente, emparejarCambiosSap, textoCambioAceite, normalizarTextoSap, TOLERANCIA_OM_DIAS
} from '../js/aceite-cambios-sap-core.js';

const POSITIVOS = [
  'CAMBIO DE ACEITE REDUCTOR',
  'Cambio aceite caja reductora CV-02',
  'CAMB. ACEITE MOTORREDUCTOR',
  'CBIO ACEITE RED. CORREA CV-01',
  'cmb aceite hidraulico',
  'Renovación de aceite reductor',
  'RENOVACION ACEITE',
  'Reemplazo de aceite sistema hidráulico',
  'REEMPLAZO ACEITE CAJA',
  'Recambio de aceite reductor',
  'Drenado de aceite reductor',
  'DRENADO Y RELLENO DE ACEITE REDUCTOR',
  'Drenaje y llenado aceite caja',
  'CAMBIO LUBRICANTE DESCANSOS',
  'cambio de lubricante',
  'CAMBIO DE LUB. REDUCTOR',
  'FLUSHING ACEITE SISTEMA HIDRAULICO',
  'Flush de aceite reductor',
  'PM02 CAMBIO DE ACEITE Y FILTROS REDUCTOR 500H',
  'CAMBIO DE ACEITE Y TOMA DE MUESTRA REDUCTOR',
  'cambio  de   aceite',
  'CAMBIO DEL ACEITE MANDO FINAL'
];
const NEGATIVOS = [
  'RELLENO ACEITE REDUCTOR',
  'Rellenar aceite caja',
  'RELLENADO DE ACEITE HIDRAULICO',
  'Completar nivel de aceite reductor',
  'COMPLETAR NIVEL ACEITE',
  'Reponer aceite reductor',
  'TOMA DE MUESTRA ACEITE REDUCTOR',
  'Toma muestra de aceite para análisis',
  'ANALISIS DE ACEITE REDUCTOR',
  'Análisis aceite trimestral',
  'REPARAR FUGA DE ACEITE REDUCTOR',
  'fuga de aceite en sello',
  'CAMBIO DE ACEITE POR FUGA',
  'CAMBIO DE FILTRO DE ACEITE',
  'CAMBIO SELLO ACEITE',
  'CAMBIO DE RETEN DE ACEITE',
  'Cambio de bomba de aceite',
  'MON.ANALIS.VIB/TERMOGR.CHANC.1° EF_30D',
  'DRENAJE DE AGUA CANALETA',
  'Flushing de cañería de agua',
  'CAMBIO DE CORREA',
  '',
  null
];

test('textos positivos: cambio, renovación, reemplazo, drenado, lubricante, flush (tildes, abreviaturas)', () => {
  POSITIVOS.forEach((t) => assert.equal(esCambioAceiteSap(t).es, true, t));
});

test('textos negativos: relleno, completar nivel, toma de muestra, análisis, fuga, piezas «de aceite»', () => {
  NEGATIVOS.forEach((t) => assert.equal(esCambioAceiteSap(t).es, false, String(t)));
  assert.equal(esCambioAceiteSap('cambio de aceite por fuga').exclusion, 'fuga');
  assert.equal(esCambioAceiteSap('DRENAJE AGUA').exclusion, 'sin aceite en el texto');
});

test('normaliza tildes, mayúsculas y puntuación', () => {
  assert.equal(normalizarTextoSap('Renovación  de aceite, reductor.'), 'RENOVACION DE ACEITE REDUCTOR');
  assert.equal(normalizarTextoSap('C/ACEITE'), 'C / ACEITE');
});

test('compartimentos desde el texto', () => {
  assert.deepEqual(compartimentosDeTexto('CAMBIO DE ACEITE REDUCTOR'), ['reductor']);
  assert.deepEqual(compartimentosDeTexto('CAMB. ACEITE MOTORREDUCTOR'), ['reductor']);
  assert.deepEqual(compartimentosDeTexto('Motor reductor CV-02'), ['reductor']);
  assert.deepEqual(compartimentosDeTexto('cambio aceite caja reductora'), ['reductor']);
  assert.deepEqual(compartimentosDeTexto('CAMBIO ACEITE CAJA'), ['caja']);
  assert.deepEqual(compartimentosDeTexto('cambio aceite transmisión'), ['caja']);
  assert.deepEqual(compartimentosDeTexto('REEMPLAZO ACEITE HIDRÁULICO'), ['hidráulico']);
  assert.deepEqual(compartimentosDeTexto('cambio aceite motor'), ['motor']);
  assert.deepEqual(compartimentosDeTexto('CAMBIO DEL ACEITE MANDO FINAL'), ['mando final']);
  assert.deepEqual(compartimentosDeTexto('CAMBIO ACEITE DIFERENCIAL'), ['diferencial']);
  assert.deepEqual(compartimentosDeTexto('CAMBIO LUBRICANTE DESCANSOS'), ['descanso']);
  assert.deepEqual(compartimentosDeTexto('cambio aceite compresor'), ['compresor']);
  assert.deepEqual(compartimentosDeTexto('CAMBIO DE ACEITE MOTOR Y REDUCTOR').sort(), ['motor', 'reductor']);
  assert.deepEqual(compartimentosDeTexto('CAMBIO DE ACEITE'), []);
  assert.deepEqual(compartimentosDeComponente({ id: 'RE2704', sheetName: 'RE2704' }), ['reductor']);
  assert.deepEqual(compartimentosDeComponente({ id: 'X', sheetName: 'Hoja 1', meta: { idComponente: 'Caja de transmisión' } }), ['caja']);
  assert.deepEqual(compartimentosDeComponente({ id: 'GENERAL', sheetName: 'Aceite v2' }), []);
});

const om = (o) => ({ numeroOrden: '31710101', tagEquipo: 'MH2704', estadoSAP: 'CTEC', descripcionTrabajo: 'CAMBIO DE ACEITE REDUCTOR', fechaProgramada: '2026-05-01', ...o });

test('fecha: cierre > notificación > ejecución > programada; solo NOTI o CTEC', () => {
  const r = cambiosAceiteDesdeSap([
    om({ numeroOrden: 'A', fechaCierre: '2026-05-10', fechaNotificacion: '2026-05-08' }),
    om({ numeroOrden: 'B', estadoSAP: 'NOTI', fechaNotificacion: '08-06-2026' }),
    om({ numeroOrden: 'C', fechaEjecucion: '2026-07-03' }),
    om({ numeroOrden: 'D', fechaProgramada: '2026-08-01' }),
    om({ numeroOrden: 'E', estadoSAP: 'PENDIENTE', fechaProgramada: '2026-09-01' }),
    om({ numeroOrden: 'F', estadoSAP: 'LIB NOTI CTEC', fechaProgramada: '2026-10-01' }),
    om({ numeroOrden: 'G', fechaProgramada: '', fechaCierre: '' })
  ], { mh: 'MH2704' });
  assert.deepEqual(r.map((x) => [x.om, x.fecha, x.fechaOrigen]), [
    ['A', '2026-05-10', 'cierre'], ['B', '2026-06-08', 'notificacion'], ['C', '2026-07-03', 'ejecucion'],
    ['D', '2026-08-01', 'programada'], ['F', '2026-10-01', 'programada']
  ]);
  assert.equal(r[0].estado, 'CTEC');
  assert.equal(r[1].estado, 'NOTI');
});

test('equipo, compartimento, confianza, duplicados por operación y negativos fuera', () => {
  const r = cambiosAceiteDesdeSap({
    a: om({ numeroOrden: '1', fechaCierre: '2026-05-10' }),
    a2: om({ numeroOrden: '1', fechaCierre: '2026-05-10' }),
    b: om({ numeroOrden: '2', descripcionTrabajo: 'CAMBIO DE ACEITE', fechaCierre: '2026-06-10' }),
    c: om({ numeroOrden: '3', descripcionTrabajo: 'RELLENO ACEITE REDUCTOR', fechaCierre: '2026-06-11' }),
    d: om({ numeroOrden: '4', tagEquipo: 'MH2705', fechaCierre: '2026-06-12' }),
    e: om({ numeroOrden: '5', descripcionTrabajo: 'INSPECCION', textoLargo: 'Se realiza cambio de aceite del reductor', fechaCierre: '2026-07-01' })
  }, { mh: 'mh2704' });
  assert.deepEqual(r.map((x) => x.om), ['1', '2', '5']);
  assert.deepEqual(r[0].compartimentos, ['reductor']);
  assert.equal(r[0].confianza, 'alta');
  assert.equal(r[1].confianza, 'media');
  assert.deepEqual(r[2].compartimentos, ['reductor']);
  assert.deepEqual(cambiosAceiteDesdeSap(null), []);
});

test('aplica al componente: compartimento nombrado, sin nombrar (media) y componente sin compartimento', () => {
  const red = { id: 'RE2704', sheetName: 'RE2704' };
  const mot = { id: 'MOTOR', sheetName: 'Motor' };
  const gen = { id: 'GENERAL', sheetName: 'Aceite v2' };
  const cRed = { compartimentos: ['reductor'] };
  const cSin = { compartimentos: [] };
  assert.deepEqual(cambioSapAplicaAComponente(cRed, red, 2), { aplica: true, requiereQuimica: false });
  assert.deepEqual(cambioSapAplicaAComponente(cRed, mot, 2), { aplica: false, requiereQuimica: false });
  assert.deepEqual(cambioSapAplicaAComponente(cRed, gen, 1), { aplica: true, requiereQuimica: false });
  assert.deepEqual(cambioSapAplicaAComponente(cRed, gen, 2), { aplica: false, requiereQuimica: false });
  assert.deepEqual(cambioSapAplicaAComponente(cSin, red, 1), { aplica: true, requiereQuimica: false });
  assert.deepEqual(cambioSapAplicaAComponente(cSin, red, 3), { aplica: true, requiereQuimica: true });
});

test('emparejar detectado ↔ OM a ±7 días; cada OM confirma uno solo, el más cercano', () => {
  assert.equal(TOLERANCIA_OM_DIAS, 7);
  const det = [{ fecha: '2026-05-10' }, { fecha: '2026-05-14' }, { fecha: '2026-08-01' }, { fecha: '2026-10-01' }];
  const sap = [{ om: 'A', fecha: '2026-05-13' }, { om: 'B', fecha: '2026-07-25' }, { om: 'C', fecha: '2026-10-09' }];
  const r = emparejarCambiosSap(det, sap);
  assert.deepEqual(r.map((x) => [x.om, x.diasDif]), [[null, null], ['A', -1], ['B', -7], [null, null]]);
  assert.equal(r[1].confirmado, true);
  assert.equal(r[3].confirmado, false);
  assert.deepEqual(emparejarCambiosSap(det, sap, { tolDias: 8 }).map((x) => x.om), [null, 'A', 'B', 'C']);
});

test('texto del chip: confirmado (OM) vs detectado', () => {
  assert.equal(textoCambioAceite({ origen: 'registro', fuente: 'sap', om: '31710101' }), 'Cambio de aceite confirmado (OM 31710101)');
  assert.equal(textoCambioAceite({ origen: 'detectado' }), 'Cambio de aceite detectado');
  assert.equal(textoCambioAceite({ origen: 'registro', fuente: 'manual' }), 'Cambio de aceite registrado');
});
