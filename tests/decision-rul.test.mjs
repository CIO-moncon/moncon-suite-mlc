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
  assert.match(textoJefatura('MH2712', r), /^\*MH2712\*\nDecisión: \*MANTENER EN MONITOREO\*/);
});

// Auditoría 2026-12-26 #4: el RUL cuenta desde HOY, no desde la última medición.
test('medición vieja cuya proyección ya cruzó zona D → intervenir con 0 días', () => {
  // Última medición hace 60 días en 5,0 mm/s, sube 0,05/día (R² = 1): cruzó 7,1 hace ~18 días.
  const pts = [0, 1, 2, 3, 4].map((i) => ({ ms: ahora - 60 * DIA - (4 - i) * 10 * DIA, val: 3.0 + 0.5 * i }));
  const r = dictaminarEquipo({ vibPts: pts, limites: lim, ahora });
  assert.equal(r.diasZonaD, 0);
  assert.equal(r.codigo, 'INTERVENIR');
  assert.ok(r.motivos.some((m) => /ya cruzó zona D/.test(m)));
  assert.ok(r.razones.some((x) => /habría entrado a zona D/.test(x)));
});

test('calcularRul descuenta la antigüedad y fecha el cruce desde la medición', async () => {
  const { calcularRul } = await import('../js/decision-rul.js');
  // 2 → 3 en 10 días (0,1/día), última hace 5 días: faltan 41 días desde la medición, 36 desde hoy.
  const pts = [{ ms: ahora - 15 * DIA, val: 2 }, { ms: ahora - 10 * DIA, val: 2.5 }, { ms: ahora - 5 * DIA, val: 3 }];
  const r = calcularRul({ pts, umbral: 7.1, ahora });
  assert.equal(r.diasDesdeUltimo, 41);
  assert.equal(r.dias, 36);
  assert.equal(r.yaCruzo, false);
  assert.equal(new Date(r.fechaCruceMs).toISOString().slice(0, 10), new Date(ahora - 5 * DIA + 41 * DIA).toISOString().slice(0, 10));
  const plano = calcularRul({ pts: [{ ms: ahora - DIA, val: 2 }, { ms: ahora, val: 2 }], umbral: 7.1, ahora });
  assert.equal(plano.estable, true);
  assert.equal(plano.dias, Infinity);
});

// Auditoría 2026-12-26 #15: mismo comparador (>) en diasHasta, calcularRul y la zona; serie plana no "sube".
test('7,10 mm/s exactos: zona C sin "0 días a zona D"; serie plana sin "tendencia al alza"', () => {
  assert.equal(diasHasta(tendencia(serie([7.1, 7.1])), 7.1), Infinity);
  assert.equal(diasHasta(tendencia(serie([7.0, 7.2])), 7.1), 0);
  const r = dictaminarEquipo({ vibPts: serie([7.1, 7.1]), limites: lim, ahora });
  assert.equal(r.codigo, 'SEGUIMIENTO');
  assert.ok(!r.motivos.includes('tendencia al alza con pocos datos'), r.motivos.join('; '));
  assert.ok(!r.motivos.some((m) => /0 días/.test(m)));
  assert.equal(r.diasZonaD, null);
});

test('aceite: unidad después del número y coma decimal', () => {
  const r = dictaminarEquipo({ vibPts: serie([2, 2]), limites: lim, ahora,
    aceite: { label: 'Fierro (Fe) ppm', lastVal: 142.5, limite: 100, superado: true, degradando: true } });
  const linea = r.razones.find((x) => x.startsWith('Aceite:'));
  assert.equal(linea, 'Aceite: Fierro (Fe) 142,5 ppm, 143% del límite (100 ppm), en alza.');
});
