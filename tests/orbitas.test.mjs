import test from 'node:test';
import assert from 'node:assert/strict';
import { aGPico, elipse, calcularPunto, compararLados, analizarHarnero } from '../js/orbitas-core.js';

const cerca = (a, b, tol = 0.05) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);

test('conversiones a g pico', () => {
  cerca(aGPico(1, 'g_rms', 16), 1.414, 0.001);
  cerca(aGPico(10, 'mms_rms', 16), 0.145, 0.001);
  cerca(aGPico(9.7033, 'mm_pp', 16), 5, 0.001);
});

test('órbita lineal 3 g / 4 g a 16 Hz: 5 g, 53,1°, carrera 9,7 mm', () => {
  const p = calcularPunto({ x: 3, y: 4, unidad: 'g_pk', fase: 0, hz: 16 });
  cerca(p.gPico, 5, 0.001);
  cerca(p.angulo, 53.13, 0.01);
  cerca(p.carreraMm, 9.70, 0.01);
  assert.equal(p.forma, 'Lineal');
});

test('círculo con fase 90° y amplitudes iguales', () => {
  const e = elipse(2, 2, 90);
  cerca(e.a, 2, 1e-9); cerca(e.b, 2, 1e-9);
  assert.equal(e.giro, 'antihorario');
});

test('ángulo negativo con fase 180°', () => {
  cerca(elipse(1, 1, 180).angulo, -45, 1e-9);
});

test('compara lados y detecta torsión y carrera distinta', () => {
  const izq = calcularPunto({ x: 3, y: 4, unidad: 'g_pk', fase: 0, hz: 16 });
  const der = calcularPunto({ x: 3.5, y: 2, unidad: 'g_pk', fase: 0, hz: 16 });
  const c = compararLados(izq, der);
  assert.ok(c.alertas.some((a) => a.tipo === 'angulo'));
  assert.ok(c.alertas.some((a) => a.tipo === 'carrera'));
  const r = analizarHarnero({ alim: { izq: { x: 3, y: 4, unidad: 'g_pk', fase: 0, hz: 16 }, der: { x: 3, y: 4, unidad: 'g_pk', fase: 0, hz: 16 } } });
  assert.equal(r.lados.alim.ok, true);
  assert.equal(r.lados.desc, null);
});
