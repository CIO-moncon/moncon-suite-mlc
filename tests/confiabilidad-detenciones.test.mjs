import test from 'node:test';
import assert from 'node:assert/strict';
import { fitWeibull, bLife, summarizeDowntime } from '../js/vendor/reliability.js';
import { confiabilidadDetenciones, patronWeibull } from '../js/confiabilidad-detenciones.js';

test('librería: ejemplo del README (Weibull y B10)', () => {
  const fit = fitWeibull([16, 34, 53, 75, 93, 120]);
  assert.ok(Math.abs(fit.shape - 1.43) < 0.02);
  assert.ok(Math.abs(fit.scale - 76.3) < 0.5);
  assert.ok(Math.abs(bLife(fit, 10) - 15.8) < 0.3);
});

test('librería: MTBF, MTTR y disponibilidad', () => {
  const k = summarizeDowntime([{ start: Date.UTC(2026, 2, 2, 8), end: Date.UTC(2026, 2, 2, 11) }], { start: Date.UTC(2026, 2, 1), end: Date.UTC(2026, 3, 1) });
  assert.equal(k.failures, 1);
  assert.equal(k.mttrHours, 3);
  assert.equal(k.downtimeHours, 3);
});

test('detenciones: planta y por equipo, solo imprevistas', () => {
  const lista = [
    { fecha: '2026-12-01', mh: 'MH2705', imprevista: true, horas: 4 },
    { fecha: '2026-12-08', mh: 'MH2705', imprevista: true, horas: 2 },
    { fecha: '2026-12-20', mh: 'MH2705', imprevista: true, horas: 6 },
    { fecha: '2026-12-10', mh: 'MH2706', imprevista: true, horas: 10 },
    { fecha: '2026-12-15', mh: 'MH2707', imprevista: false, horas: 12 }
  ];
  const r = confiabilidadDetenciones(lista, { desde: '2026-11-26', hasta: '2026-12-25' });
  assert.equal(r.planta.failures, 4);
  assert.equal(r.planta.mttrH, 5.5);
  assert.ok(r.planta.disponibilidadPct > 96 && r.planta.disponibilidadPct < 98);
  const m = r.equipos.find((e) => e.mh === 'MH2705');
  assert.equal(m.fallas, 3);
  assert.equal(m.mttrH, 4);
  assert.ok(m.beta > 0, 'con 3 fallas hay 2 intervalos y se ajusta Weibull');
  assert.equal(r.equipos.find((e) => e.mh === 'MH2706').beta, null);
  assert.equal(r.equipos.some((e) => e.mh === 'MH2707'), false);
});

test('patrón Weibull', () => {
  assert.match(patronWeibull(0.6), /infantil/);
  assert.match(patronWeibull(1), /Aleatoria/);
  assert.match(patronWeibull(2.5), /Desgaste/);
});
