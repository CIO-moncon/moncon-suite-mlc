import test from 'node:test';
import assert from 'node:assert/strict';
import { detectarTipoExcel } from '../js/importar-detector.js';

const libro = (sheets) => ({ sheetNames: Object.keys(sheets), sheets });

test('Ciclos: hojas por semana con Equipo y OM', () => {
  const r = detectarTipoExcel(libro({
    '50': [['Planilla'], ['Equipo', 'OM', 'Fecha', 'Realizado'], ['MH2705', '4001', '2026-12-10', 'SI']],
    '51': [['Equipo', 'OM', 'Fecha']],
    'Equipos Criticos': [['MH2705']]
  }));
  assert.equal(r.modulo, 'ciclos');
  assert.equal(r.confianza, 'alta');
});

test('SAP: aviso, orden, texto breve y status', () => {
  const r = detectarTipoExcel(libro({ Hoja1: [['Aviso', 'Orden', 'Equipo', 'Texto breve', 'Status sistema'], ['15984200', '4100', 'MH2705', 'Medir vibración', 'CTEC']] }));
  assert.equal(r.modulo, 'sap');
});

test('Aceite: FECHA MUESTRA', () => {
  const r = detectarTipoExcel(libro({ Reductor: [['Cliente'], ['FECHA MUESTRA', '2026-11-01', '2026-12-01'], ['Viscosidad', 220, 221], ['Fe', 12, 15]] }));
  assert.equal(r.modulo, 'aceite');
});

test('Dynamox: sensor, gateway y batería', () => {
  const r = detectarTipoExcel(libro({ Sensors: [['Serial', 'Asset', 'Spot', 'Gateway', 'Battery', 'Last sync'], ['ABC1', 'MH2705', 'LA', 'GW1', 80, '2026-12-01']] }));
  assert.equal(r.modulo, 'dynamox');
});

test('Hallazgos: plantilla', () => {
  const r = detectarTipoExcel(libro({ Hallazgos: [['Area', 'Equipo', 'Componente', 'Tecnica', 'Origen', 'Severidad', 'Aviso_SAP', 'Fecha_Deteccion', 'Descripcion', 'Accion_Recomendada', 'Estado']] }));
  assert.equal(r.modulo, 'hallazgos');
  assert.equal(r.confianza, 'alta');
});

test('Mediciones TAG: columnas mm/s', () => {
  const r = detectarTipoExcel(libro({ MH2705: [['Elemento', 'mm/s', '°C', 'mm/s', '°C'], ['Motor', 2.1, 45, 2.3, 47]] }));
  assert.equal(r.modulo, 'mediciones');
});

test('Archivo desconocido no se asigna', () => {
  const r = detectarTipoExcel(libro({ Hoja1: [['Nombre', 'Teléfono'], ['Ana', '123']] }));
  assert.equal(r.modulo, null);
});

test('detector: export de órdenes SAP en español (Orden, Clase de orden, Estado de sistema) va a Control SAP', () => {
  const fila = ['Orden', 'Clase de orden', 'Result', 'Fichero', 'Texto de mensaje', 'Cant Adj.', 'Fecha de inicio extrema', 'Fecha fin extrema', 'Estado de sistema', 'Ubicación técnica', 'Denominación de la ubicación técnica', 'Equipo', 'Denominación de objeto técnico'];
  const datos = ['31737729', 'ZPM3', '', '', '', '0', '12/21/26', '12/21/26', 'LIB. KKMP NLIQ PREC', 'MH01-PLTA-PRODU-AR82-MH3105', 'BELT FEEDER A PRENSA MH3105', 'MH3105', 'BELT-FEEDER'];
  const r = detectarTipoExcel({ sheetNames: ['Data'], sheets: { Data: [fila, datos] } });
  assert.equal(r.modulo, 'sap');
  assert.equal(r.confianza, 'alta');
});
