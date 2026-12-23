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
