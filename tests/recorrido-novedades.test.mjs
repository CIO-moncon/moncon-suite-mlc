import test from 'node:test';
import assert from 'node:assert/strict';
import { tituloCommit, pasosDisponibles, PASOS_PORTAL } from '../js/recorrido-novedades.js';

test('novedades: título limpio del commit', () => {
  assert.equal(tituloCommit('fix(aceite): filas más bajas\n\ndetalle'), 'filas más bajas');
  assert.equal(tituloCommit('Buscador rápido en todos los módulos'), 'Buscador rápido en todos los módulos');
});

test('recorrido: solo pasos cuyo elemento se ve', () => {
  const visibles = new Set(['#monconTopNav', '#kpiCriticosCard']);
  const buscar = (s) => (visibles.has(s) ? { getBoundingClientRect: () => ({ width: 10, height: 10 }) } : null);
  assert.deepEqual(pasosDisponibles(PASOS_PORTAL, buscar).map((p) => p.sel), ['#monconTopNav', '#kpiCriticosCard']);
});
