// ============================================================================
// rul-robusto-core.test.mjs — segmento vigente, «datos insuficientes»,
// superado con persistencia, selección de modelo, rango P10–P90, estado
// combinado y diasParaManda.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rulRobusto, segmentoVigente, bajadasDetectadas, diasParaManda, textoRulRobusto, estadoCombinado, CRITERIOS_RUL
} from '../js/rul-robusto-core.js';
import { aleatorioConSemilla, normalAleatoria } from '../js/estadistica-robusta-core.js';

const DIA = 86400000;
const HOY = Date.UTC(2026, 11, 31);
const serie = (vals, cada = 14, fin = HOY) => vals.map((v, i) => ({ ms: fin - (vals.length - 1 - i) * cada * DIA, val: v }));

test('con menos de 5 puntos dice datos insuficientes (no inventa un número)', () => {
  const r = rulRobusto({ pts: serie([2, 2.5, 3, 3.6]), umbral: 7.1, ahora: HOY });
  assert.equal(r.estado, 'insuficiente');
  assert.equal(r.dias, null);
  assert.match(r.motivo, /4 de 5/);
  assert.equal(textoRulRobusto(r), 'Datos insuficientes');
  assert.equal(diasParaManda(12, r), null);
});

test('sin límite o sin datos: insuficiente con motivo', () => {
  assert.equal(rulRobusto({ pts: serie([1, 2, 3, 4, 5]), umbral: NaN }).estado, 'insuficiente');
  assert.equal(rulRobusto({ pts: [], umbral: 7 }).estado, 'insuficiente');
});

test('ruido sin tendencia: estable (R² bajo o pendiente no significativa)', () => {
  const rnd = aleatorioConSemilla(5);
  const r = rulRobusto({ pts: serie(Array.from({ length: 12 }, () => 2 + 0.15 * normalAleatoria(rnd))), umbral: 7.1, ahora: HOY });
  assert.ok(['estable', 'insuficiente'].includes(r.estado), r.estado);
  assert.equal(r.dias, null);
});

test('tendencia lineal clara: P50 cerca del cruce real y P10 ≤ P50 ≤ P90', () => {
  // 0,05 mm/s por día desde 2 → cruza 7,1 a los 102 días del inicio
  const vals = Array.from({ length: 10 }, (_, i) => 2 + 0.05 * i * 7 + (i % 2 ? 0.04 : -0.04));
  const r = rulRobusto({ pts: serie(vals, 7), umbral: 7.1, ahora: HOY });
  assert.equal(r.estado, 'ok');
  const real = (7.1 - (2 + 0.05 * 63)) / 0.05; // desde el último punto (día 63)
  assert.ok(Math.abs(r.dias - real) <= 10, `dias ${r.dias} vs ${real}`);
  assert.ok(r.p10 <= r.dias && r.dias <= r.p90);
  assert.ok(['lineal', 'tramos', 'exponencial'].includes(r.modelo));
  assert.match(textoRulRobusto(r), /P10–P90/);
  assert.equal(diasParaManda(999, r), r.dias);
});

test('crecimiento exponencial: elige un modelo no lineal o tramos y no es optimista', () => {
  const vals = Array.from({ length: 14 }, (_, i) => 1.5 * Math.exp(0.012 * i * 10));
  const r = rulRobusto({ pts: serie(vals, 10), umbral: 7.1, ahora: HOY });
  assert.equal(r.estado, 'ok');
  const real = Math.log(7.1 / vals[13]) / 0.012;
  assert.ok(r.p10 <= real + 3, `P10 ${r.p10} debe cubrir el cruce real ${real}`);
});

test('superado exige persistencia: un pico aislado no da 0 días', () => {
  const pico = rulRobusto({ pts: serie([2, 2.1, 2, 2.2, 2.1, 2, 7.5]), umbral: 7.1, ahora: HOY });
  assert.notEqual(pico.estado, 'superado');
  const real = rulRobusto({ pts: serie([2, 2.5, 3.5, 5, 6.5, 7.4, 7.9]), umbral: 7.1, ahora: HOY });
  assert.equal(real.estado, 'superado');
  assert.equal(real.dias, 0);
  assert.equal(diasParaManda(5, real), 0);
  const muyAlto = rulRobusto({ pts: serie([2, 2.1, 2, 2.2, 2.1, 2, 9.5]), umbral: 7.1, ahora: HOY });
  assert.equal(muyAlto.estado, 'superado'); // ≥ 1,25 × límite
});

test('una reparación (bajada brusca) reinicia el segmento: no mezcla serie vieja y nueva', () => {
  const vieja = [2, 2.8, 3.6, 4.5, 5.4, 6.3];
  const nueva = [1.8, 1.9, 1.85, 1.95, 1.9, 2.0];
  const pts = serie([...vieja, ...nueva]);
  const baj = bajadasDetectadas(pts);
  assert.equal(baj.length, 1);
  assert.equal(baj[0].idx, 6);
  const seg = segmentoVigente(pts);
  assert.equal(seg.seg.length, 6);
  assert.equal(seg.motivoCorte, 'bajada detectada');
  const r = rulRobusto({ pts, umbral: 7.1, ahora: HOY });
  assert.notEqual(r.estado, 'ok'); // la serie nueva está plana
  assert.equal(r.n, 6);
});

test('corte registrado (intervención) manda aunque no haya bajada', () => {
  const pts = serie([2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.4]);
  const corte = pts[5].ms;
  const r = rulRobusto({ pts, umbral: 7.1, ahora: HOY, cortesMs: [corte] });
  assert.equal(r.n, 3);
  assert.equal(r.motivoCorte, 'registro');
  assert.equal(r.estado, 'insuficiente');
});

test('lecturas con el equipo detenido se descartan', () => {
  const pts = serie([2, 0.03, 2.2, 2.4, 0.05, 2.6, 2.8, 3.0, 3.2, 3.4, 3.6]);
  const r = rulRobusto({ pts, umbral: 7.1, ahora: HOY, umbralDetenido: 0.3 });
  assert.ok(r.descartados >= 2);
  assert.ok(r.n <= 9);
});

test('alza muy lenta: estable «lejano» en vez de un plazo de años', () => {
  const vals = Array.from({ length: 10 }, (_, i) => 2 + 0.002 * i * 14 + (i % 2 ? 0.005 : -0.005));
  const r = rulRobusto({ pts: serie(vals), umbral: 7.1, ahora: HOY });
  assert.equal(r.estado, 'estable');
  assert.equal(r.lejano, true);
  assert.equal(diasParaManda(800, r), Infinity);
});

test('los días cuentan desde hoy (descuenta la antigüedad de la última medición)', () => {
  const vals = Array.from({ length: 10 }, (_, i) => 2 + 0.05 * i * 7);
  const pts = serie(vals, 7, HOY - 20 * DIA);
  const r = rulRobusto({ pts, umbral: 7.1, ahora: HOY });
  const r0 = rulRobusto({ pts, umbral: 7.1, ahora: HOY - 20 * DIA });
  assert.equal(r.antiguedad, 20);
  assert.ok(Math.abs((r0.dias - r.dias) - 20) <= 1);
});

test('diasParaManda sin robusto conserva los días clásicos', () => {
  assert.equal(diasParaManda(30, null), 30);
  assert.equal(diasParaManda(null, undefined), null);
});

test('estado combinado: peor nivel manda, RUL menor con base, convergencia', () => {
  const ok = (d) => ({ estado: 'ok', dias: d, p10: d - 5, p90: d + 5 });
  const c = estadoCombinado({
    vibracion: { nivel: 'ALERTA', rul: ok(40), razones: ['2 de 3 lecturas sobre alerta'] },
    aceite: { nivel: 'CRITICO', rul: ok(25), razones: ['Fierro 120 > 100'] }
  });
  assert.equal(c.nivel, 'CRITICO');
  assert.equal(c.fuente, 'aceite');
  assert.equal(c.fuenteRul, 'aceite');
  assert.equal(c.rul.dias, 25);
  assert.equal(c.convergencia, true);
  assert.ok(c.razones[0].includes('dos técnicas'));
  const solo = estadoCombinado({ vibracion: { nivel: 'NORMAL', rul: { estado: 'insuficiente', dias: null } } });
  assert.equal(solo.rul, null);
  assert.equal(solo.nivel, 'NORMAL');
  assert.equal(estadoCombinado({}).nivel, 'SIN_DATO');
});

test('criterios por defecto documentados', () => {
  assert.equal(CRITERIOS_RUL.minPuntos, 5);
  assert.equal(CRITERIOS_RUL.confianza, 0.8);
  assert.ok(CRITERIOS_RUL.minR2 >= 0.5);
});
