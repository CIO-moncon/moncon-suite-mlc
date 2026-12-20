import test from 'node:test';
import assert from 'node:assert/strict';
import { dictaminarEquipo, textoJefatura, tendencia, diasHasta } from '../js/decision-rul.js';

const DIA = 86400000;
const ahora = Date.UTC(2026, 11, 20);
const serie = (vals, paso = 7) => vals.map((v, i) => ({ ms: ahora - (vals.length - 1 - i) * paso * DIA, val: v }));
const lim = { ab: 2.3, bc: 4.5, cd: 7.1 };

test('tendencia y días al umbral', () => {
  const t = tendencia(serie([2, 3, 4, 5]));
  assert.ok(Math.abs(t.pendiente - 1 / 7) < 1e-9);
  assert.equal(diasHasta(t, 7.1), 15);
  assert.equal(diasHasta(tendencia(serie([3, 3, 3])), 7.1), Infinity);
});

test('zona D → intervenir', () => {
  const r = dictaminarEquipo({ vibPts: serie([5, 6, 7.5]), limites: lim, ahora });
  assert.equal(r.codigo, 'INTERVENIR');
  assert.match(r.accion, /Programar intervención/);
});

test('zona C estable → seguimiento', () => {
  const r = dictaminarEquipo({ vibPts: serie([5, 5.1, 5, 5.05, 5]), limites: lim, ahora });
  assert.equal(r.codigo, 'SEGUIMIENTO');
});

test('subida firme que llega a D en ≤ 15 días → intervenir', () => {
  const r = dictaminarEquipo({ vibPts: serie([3, 4, 5, 6]), limites: lim, ahora });
  assert.equal(r.codigo, 'INTERVENIR');
  assert.equal(r.diasZonaD, 8);
});

test('zona A estable con datos recientes → monitoreo, confianza alta', () => {
  const r = dictaminarEquipo({ vibPts: serie([1.2, 1.1, 1.3, 1.2, 1.2]), limites: lim, ahora,
    aceite: { label: 'Fierro (Fe)', lastVal: 20, limite: 120, superado: false, degradando: false } });
  assert.equal(r.codigo, 'MONITOREO');
  assert.equal(r.confianza, 'Alta');
});

test('aceite sobre límite + vibración en alza → intervenir; hallazgo crítico también', () => {
  const r = dictaminarEquipo({ vibPts: serie([2, 2.4, 2.8]), limites: lim, ahora,
    aceite: { label: 'Fierro (Fe)', lastVal: 150, limite: 120, superado: true, degradando: true } });
  assert.equal(r.codigo, 'INTERVENIR');
  const h = dictaminarEquipo({ vibPts: serie([1, 1]), limites: lim, ahora, hallazgosActivos: [{ nivel: 'CRITICO' }] });
  assert.equal(h.codigo, 'INTERVENIR');
});

test('sin datos → sin base; medición vieja baja la confianza', () => {
  assert.equal(dictaminarEquipo({ ahora }).codigo, 'SIN_BASE');
  const r = dictaminarEquipo({ vibPts: serie([1, 1, 1], 40), limites: lim, ahora: ahora + 90 * DIA });
  assert.equal(r.confianza, 'Baja');
  assert.ok(r.avisos.some((a) => /medir antes/.test(a)));
  assert.match(textoJefatura('MH2712', r), /^Equipo MH2712: MANTENER EN MONITOREO/);
});
