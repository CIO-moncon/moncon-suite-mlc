import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parsearValorKpi,
  registrarInstantanea,
  serieKpi,
  calcularDelta,
  formatearDelta,
  tonoDelta,
  rutaSparkline
} from '../js/kpi-tendencia.js';

test('parsearValorKpi: es-CL, punto decimal y vacíos', () => {
  assert.equal(parsearValorKpi('1.380'), 1380);
  assert.equal(parsearValorKpi('87,5 %'), 87.5);
  assert.equal(parsearValorKpi('87.5%'), 87.5);
  assert.equal(parsearValorKpi('12'), 12);
  assert.equal(parsearValorKpi('—'), null);
  assert.equal(parsearValorKpi(''), null);
  assert.equal(parsearValorKpi('sin datos'), null);
});

test('registrarInstantanea: una por día, ordenada y con poda', () => {
  let h = {};
  h = registrarInstantanea(h, 'k', '2026-12-18', 10);
  h = registrarInstantanea(h, 'k', '2026-12-20', 14);
  h = registrarInstantanea(h, 'k', '2026-12-19', 11);
  h = registrarInstantanea(h, 'k', '2026-12-20', 15);
  assert.deepEqual(h.k, [['2026-12-18', 10], ['2026-12-19', 11], ['2026-12-20', 15]]);
  h = registrarInstantanea(h, 'k', '2027-06-01', 3, 30);
  assert.deepEqual(h.k, [['2027-06-01', 3]]);
  assert.equal(serieKpi({ k: Array.from({ length: 12 }, (_, i) => [`2026-12-${String(i + 1).padStart(2, '0')}`, i]) }, 'k').length, 8);
});

test('calcularDelta: sin historia no muestra nada', () => {
  assert.equal(calcularDelta([]), null);
  assert.equal(calcularDelta([['2026-12-20', 5]]), null);
});

test('calcularDelta: vs. ayer y vs. semana pasada', () => {
  assert.deepEqual(calcularDelta([['2026-12-19', 10], ['2026-12-20', 13]]).etiqueta, 'vs. ayer');
  assert.equal(calcularDelta([['2026-12-19', 10], ['2026-12-20', 13]]).delta, 3);
  assert.equal(calcularDelta([['2026-12-16', 10], ['2026-12-20', 8]]).etiqueta, 'vs. hace 4 d');
  const d = calcularDelta([['2026-12-10', 20], ['2026-12-13', 22], ['2026-12-18', 25], ['2026-12-20', 25]]);
  assert.equal(d.etiqueta, 'vs. semana pasada');
  assert.equal(d.desde, '2026-12-13');
  assert.equal(d.delta, 3);
});

test('formatearDelta y tonoDelta', () => {
  assert.equal(formatearDelta(3), '+3');
  assert.equal(formatearDelta(-2.5), '−2,5');
  assert.equal(formatearDelta(0), 'sin cambio');
  assert.equal(tonoDelta(3, 'menos-es-mejor'), 'mal');
  assert.equal(tonoDelta(3, 'mas-es-mejor'), 'bien');
  assert.equal(tonoDelta(3, 'neutro'), 'neutro');
  assert.equal(tonoDelta(0, 'mas-es-mejor'), 'neutro');
});

test('rutaSparkline: trazo con n puntos y vacío con menos de 2', () => {
  assert.equal(rutaSparkline([1]), '');
  const d = rutaSparkline([1, 3, 2]);
  assert.equal(d.split(/[ML]/).filter(Boolean).length, 3);
  assert.ok(d.startsWith('M'));
});
