import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../js/control-sap.js', import.meta.url), 'utf8');
const ini = src.indexOf('function normalizeEstadoSAP');
const fin = src.indexOf('function esPendienteOReprog');
const cuerpo = src.slice(ini, src.indexOf('\n}', fin) + 2);
const f = new Function(`${cuerpo}; return { normalizeEstadoSAP, esEjecutada, reprogVigente, esPendienteOReprog, estadoVisible };`)();

test('estado SAP: NOTI sin CTEC queda NOTI, no pendiente', () => {
  assert.equal(f.normalizeEstadoSAP('LIB NOTI NLIQ'), 'NOTI');
  assert.equal(f.normalizeEstadoSAP('LIB  NOTP'), 'NOTI');
  assert.equal(f.normalizeEstadoSAP('LIB NOTI CTEC'), 'CTEC');
  assert.equal(f.normalizeEstadoSAP('LIB'), 'PENDIENTE');
  assert.equal(f.normalizeEstadoSAP(''), 'PENDIENTE');
});

test('una marca REPROG antigua no deja pendiente a una orden NOTI', () => {
  assert.equal(f.esPendienteOReprog({ estadoSAP: 'NOTI', reprogramado: true }), false);
  assert.equal(f.reprogVigente({ estadoSAP: 'CTEC', reprogramado: true }), false);
  assert.equal(f.esPendienteOReprog({ estadoSAP: 'PENDIENTE', reprogramado: false }), true);
  assert.equal(f.reprogVigente({ estadoSAP: 'PENDIENTE', reprogramado: true }), true);
});

test('estado visible: REPROG para reprogramadas no ejecutadas', () => {
  assert.equal(f.estadoVisible({ estadoSAP: 'PENDIENTE', reprogramado: true }), 'REPROG');
  assert.equal(f.estadoVisible({ estadoSAP: 'NOTI', reprogramado: true }), 'NOTI');
  assert.equal(f.estadoVisible({ estadoSAP: 'PENDIENTE' }), 'PENDIENTE');
  assert.equal(f.estadoVisible({ estadoSAP: 'CTEC' }), 'CTEC');
});

test('orden de pantalla y PDF: fecha más antigua primero, sin fecha al final', () => {
  const ini2 = src.indexOf('function weekSortValue');
  const w = src.slice(ini2, src.indexOf('\n}', ini2) + 2);
  const iniO = src.indexOf('function prioridadOrden');
  const finO = src.indexOf('function getFilteredOrders');
  const g = new Function(`${cuerpo}; ${w}; function getOrderDateYMD(o){ return o.fechaProgramada || ''; } ${src.slice(iniO, finO)}; return { ordenarComoPantalla };`)();
  const lista = [
    { numeroOrden: '3', fechaProgramada: '2026-12-20', estadoSAP: 'NOTI' },
    { numeroOrden: '4', fechaProgramada: '', estadoSAP: 'PENDIENTE' },
    { numeroOrden: '1', fechaProgramada: '2026-12-01', estadoSAP: 'CTEC' },
    { numeroOrden: '2', fechaProgramada: '2026-12-10', estadoSAP: 'PENDIENTE' }
  ];
  assert.deepEqual(g.ordenarComoPantalla(lista).map((o) => o.numeroOrden), ['1', '2', '3', '4']);
  assert.equal(lista[0].numeroOrden, '3');
});
