// ============================================================================
// weibull-detenciones-censura.test.mjs — #14 auditoría RUL/fallas 2026-12-26.
// Weibull por equipo: tiempo operando entre fallas (sin el tiempo detenido),
// suspensión final (censura a la derecha) y fallas del mismo día sin perder
// ninguna ni dividir por cero.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { fitWeibull } from '../js/vendor/reliability.js';
import { confiabilidadDetenciones, secuenciaEquipo, datosVidaWeibull, MIN_OPERACION_H } from '../js/confiabilidad-detenciones.js';

const imp = (fecha, horas = 2, extra = {}) => ({ fecha, mh: 'MH2705', imprevista: true, horas, ...extra });

test('fallas del mismo día: se cuentan todas y ningún intervalo es 0', () => {
  // Caso de la auditoría: 4 fallas, dos el mismo día → antes TBF [168,168], β null.
  const lista = [imp('2026-12-01'), imp('2026-12-08'), imp('2026-12-08'), imp('2026-12-15')];
  const evs = secuenciaEquipo(lista);
  assert.equal(evs.length, 4);
  for (let k = 1; k < evs.length; k++) assert.ok(evs[k].start > evs[k - 1].end, 'sin solape');
  assert.equal((evs[2].start - evs[1].end) / 3600000, MIN_OPERACION_H);
  const vida = datosVidaWeibull(evs, Date.parse('2026-12-26T03:00:00Z'));
  assert.equal(vida.filter((v) => v.failed).length, 3, 'tres intervalos para cuatro fallas');
  assert.ok(vida.every((v) => v.hours > 0 && Number.isFinite(v.hours)));
  const r = confiabilidadDetenciones(lista, { desde: '2026-11-26', hasta: '2026-12-25' });
  const m = r.equipos[0];
  assert.equal(m.fallas, 4, 'antes se fusionaban las dos del mismo día');
  assert.ok(Number.isFinite(m.beta) && m.beta > 0, `β estimable, fue ${m.beta}`);
  assert.ok(m.patron && !/no estimable/.test(m.patron));
});

test('el intervalo entre fallas es tiempo operando (inicio − fin anterior)', () => {
  const evs = secuenciaEquipo([imp('2026-12-01', 10), imp('2026-12-02', 1)]);
  const vida = datosVidaWeibull(evs, NaN);
  assert.deepEqual(vida, [{ hours: 14, failed: true }], '24 h entre inicios − 10 h detenido');
});

test('hora registrada (HH:MM, Chile) ordena las fallas del mismo día', () => {
  const evs = secuenciaEquipo([imp('2026-12-08', 1, { hora: '18:00' }), imp('2026-12-08', 1, { hora: '08:00' })]);
  assert.equal(evs[0].start, Date.parse('2026-12-08T11:00:00Z'));
  assert.equal((evs[1].start - evs[0].end) / 3600000, 9);
});

test('suspensión final: el tiempo sin fallas hasta el cierre entra censurado', () => {
  // 3 fallas en 4 días y luego ~80 días sin falla (ejemplo de la auditoría).
  const lista = [imp('2026-10-01', 0), imp('2026-10-02', 0), imp('2026-10-04', 0)];
  const r = confiabilidadDetenciones(lista, { desde: '2026-09-25', hasta: '2026-12-21' });
  const m = r.equipos[0];
  assert.ok(m.suspensionH > 1800, `suspensión ${m.suspensionH} h`);
  const sinCensura = fitWeibull([24, 48]);
  assert.ok(sinCensura && Number.isFinite(m.etaH));
  assert.ok(m.etaH > sinCensura.scale, `η con censura (${m.etaH} h) > sin censura (${Math.round(sinCensura.scale)} h)`);
});

test('sin ajuste posible con 3+ fallas: "β no estimable" (no la columna vacía)', () => {
  const lista = [imp('2026-12-01', 0), imp('2026-12-02', 0), imp('2026-12-03', 0)];
  const r = confiabilidadDetenciones(lista, { desde: '2026-12-01', hasta: '2026-12-03' });
  const m = r.equipos[0];
  assert.equal(m.fallas, 3);
  if (m.beta === null) assert.match(m.patron, /β no estimable/);
  else assert.ok(m.beta > 0);
});
