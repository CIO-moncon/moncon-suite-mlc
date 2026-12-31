// ============================================================================
// estadistica-robusta-core.test.mjs — mediana/MAD, Hampel, cuantiles, OLS con
// intervalo de predicción, Theil-Sen, PELT, CUSUM y dos tramos.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  finitos, mediana, mad, sigmaRobusta, mediaSd, hampel, cuantilNormal, cuantilT, regresionLineal,
  semianchoPrediccion, pendienteTheilSen, aicc, ajusteDosTramos, minimosCuadrados, pelt, cusum,
  aleatorioConSemilla, normalAleatoria
} from '../js/estadistica-robusta-core.js';

const cerca = (a, b, tol = 1e-3) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);

test('finitos descarta vacíos, NaN y texto', () => {
  assert.deepEqual(finitos([1, null, 'x', NaN, '2', undefined, Infinity, '', ' ']), [1, 2]);
});

test('mediana par/impar y vacía', () => {
  assert.equal(mediana([3, 1, 2]), 2);
  assert.equal(mediana([4, 1, 3, 2]), 2.5);
  assert.equal(mediana([]), null);
});

test('MAD como simple-statistics y σ robusta', () => {
  assert.equal(mad([1, 1, 2, 2, 4, 6, 9]), 1); // ejemplo de la documentación de simple-statistics
  cerca(sigmaRobusta([1, 1, 2, 2, 4, 6, 9]), 1.4826);
  assert.equal(mad([]), null);
});

test('mediaSd muestral (n−1)', () => {
  const r = mediaSd([2, 4, 4, 4, 5, 5, 7, 9]);
  assert.equal(r.media, 5);
  cerca(r.sd, 2.138, 1e-3);
  assert.equal(mediaSd([3]).sd, null);
});

test('Hampel marca el pico aislado y no el ruido normal', () => {
  const m = hampel([2, 2.1, 1.9, 2.05, 9, 2, 2.1, 1.95]);
  assert.deepEqual(m.map((x, i) => (x ? i : -1)).filter((i) => i >= 0), [4]);
  assert.ok(hampel([1, 1.02, 0.98, 1.01, 0.99, 1.03]).every((x) => !x));
});

test('cuantiles normal y t contra tablas', () => {
  cerca(cuantilNormal(0.975), 1.95996, 1e-4);
  cerca(cuantilNormal(0.1), -1.28155, 1e-4);
  cerca(cuantilT(0.975, 1), 12.706, 1e-2);
  cerca(cuantilT(0.975, 2), 4.303, 1e-3);
  cerca(cuantilT(0.9, 3), 1.638, 2e-3);
  cerca(cuantilT(0.95, 5), 2.015, 3e-3);
  cerca(cuantilT(0.9, 10), 1.372, 2e-3);
  cerca(cuantilT(0.975, 30), 2.042, 2e-3);
  assert.ok(Number.isNaN(cuantilT(1.2, 5)));
});

test('regresión lineal exacta y con ruido; intervalo crece lejos de la media', () => {
  const xs = [0, 1, 2, 3, 4, 5];
  const r = regresionLineal(xs, xs.map((x) => 2 + 0.5 * x));
  cerca(r.a, 2); cerca(r.b, 0.5); cerca(r.r2, 1);
  assert.equal(regresionLineal([1, 1, 1], [1, 2, 3]), null);
  assert.equal(regresionLineal([1, 2], [1, 2]), null);
  const rr = regresionLineal(xs, [2.1, 2.4, 3.1, 3.4, 4.1, 4.4]);
  const cercaMedia = semianchoPrediccion(rr, 2.5);
  const lejos = semianchoPrediccion(rr, 20);
  assert.ok(lejos > cercaMedia && cercaMedia > 0);
});

test('Theil-Sen resiste un atípico donde OLS se desvía', () => {
  const xs = [0, 1, 2, 3, 4, 5, 6, 7];
  const ys = [1, 2, 3, 4, 5, 6, 7, 40];
  cerca(pendienteTheilSen(xs, ys), 1, 1e-9);
  assert.ok(Math.abs(regresionLineal(xs, ys).b - 1) > 0.5);
});

test('AICc penaliza parámetros y exige n > k+1', () => {
  assert.ok(aicc(1, 10, 3) < aicc(1, 10, 4));
  assert.equal(aicc(1, 4, 3), Infinity);
});

test('mínimos cuadrados y dos tramos encuentran el quiebre', () => {
  assert.deepEqual(minimosCuadrados([[1, 0], [1, 1], [1, 2]], [1, 3, 5]).map((x) => Math.round(x * 1e6) / 1e6), [1, 2]);
  const xs = Array.from({ length: 12 }, (_, i) => i);
  const ys = xs.map((x) => (x <= 6 ? 2 : 2 + 1.5 * (x - 6)));
  const t = ajusteDosTramos(xs, ys);
  assert.equal(t.quiebre, 6);
  cerca(t.b1, 0, 1e-6); cerca(t.b2, 1.5, 1e-6);
  assert.equal(ajusteDosTramos([1, 2, 3], [1, 2, 3]), null);
});

test('PELT separa cambios de media y no corta una serie plana', () => {
  const s = [1, 1.1, 0.9, 1, 1.05, 5, 5.1, 4.9, 5, 5.2, 2, 2.1, 1.9, 2];
  assert.deepEqual(pelt(s), [5, 10]);
  const rnd = aleatorioConSemilla(3);
  const plana = Array.from({ length: 40 }, () => 3 + 0.1 * normalAleatoria(rnd));
  assert.deepEqual(pelt(plana), []);
  assert.deepEqual(pelt([1, 2, 3]), []);
});

test('CUSUM detecta un desplazamiento sostenido pequeño que un umbral fijo no ve', () => {
  const rnd = aleatorioConSemilla(9);
  const xs = [...Array.from({ length: 10 }, () => 2 + 0.1 * normalAleatoria(rnd)), ...Array.from({ length: 15 }, () => 2.25 + 0.1 * normalAleatoria(rnd))];
  const r = cusum(xs, { media: 2, sigma: 0.1 });
  assert.ok(r.alto !== null && r.alto >= 10 && r.alto < 16, `alto=${r.alto}`);
  assert.equal(r.bajo, null);
  assert.ok(xs.every((x) => x < 2.6)); // nunca cruza media + 6σ
});

test('generador con semilla es reproducible', () => {
  const a = aleatorioConSemilla(42); const b = aleatorioConSemilla(42);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
});
