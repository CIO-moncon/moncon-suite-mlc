// El motivo del dictamen decía «llega a zona D en unos 1 días» (visto con el
// caso «resultados a la vista» del Centro 360°, roadmap fase 4).
import test from 'node:test';
import assert from 'node:assert/strict';
import { dictaminarEquipo, enDias } from '../js/decision-rul.js';

test('enDias: hoy, 1 día (singular) y unos N días', () => {
  assert.equal(enDias(0), 'hoy');
  assert.equal(enDias(1), 'en 1 día');
  assert.equal(enDias(9), 'en unos 9 días');
});

test('dictamen a 1 día de zona D: «en 1 día», no «en unos 1 días»', () => {
  const ahora = Date.UTC(2026, 11, 26, 15);
  const vibPts = [30, 20, 10, 1].map((d, i) => ({ ms: ahora - d * 864e5, val: [3.5, 3.85, 4.2, 4.45][i] }));
  const r = dictaminarEquipo({ vibPts, limites: { ab: 1.4, bc: 2.8, cd: 4.5 }, ahora });
  assert.equal(r.codigo, 'INTERVENIR');
  assert.deepEqual(r.motivos, ['llega a zona D en 1 día']);
  assert.equal(r.factores[0].motivo, 'llega a zona D en 1 día');
  assert.doesNotMatch(JSON.stringify(r), /unos 1 días/);
});
