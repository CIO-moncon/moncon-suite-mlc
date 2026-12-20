import test from 'node:test';
import assert from 'node:assert/strict';
import { construirTrackerCiclos, resumirTracker, trackerHtml } from '../js/ciclos-tracker.js';

const hoyIso = '2026-12-20';

test('tracker: medido, no medido con motivo, cerrado sin medición y pendiente actual', () => {
  const registros = [
    { fe: '2026-10-15', r: 1 },
    { fp: '2026-11-10', r: 0, m: 'Equipo detenido' },
    { fe: '2026-08-10', r: 1 }
  ];
  const t = construirTrackerCiclos({ registros, cicloDias: 30, n: 4, hoyIso }); // 08-23→09-21 cerrado sin medición
  assert.equal(t.length, 4);
  assert.deepEqual(t.map((x) => x.estado), ['NO_MEDIDO', 'MEDIDO', 'NO_MEDIDO', 'PENDIENTE']);
  assert.equal(t[3].fin, '2026-12-20');
  assert.equal(t[3].inicio, '2026-11-21');
  assert.equal(t[2].detalle, 'Equipo detenido');
  assert.equal(t[0].detalle, 'sin medición en el ciclo');
});

test('tracker: ciclos previos al primer registro quedan sin historial', () => {
  const t = construirTrackerCiclos({ registros: [{ fe: '2026-12-10', r: 1 }], cicloDias: 30, n: 3, hoyIso });
  assert.deepEqual(t.map((x) => x.estado), ['SIN_DATOS', 'SIN_DATOS', 'MEDIDO']);
  assert.deepEqual(resumirTracker(t), { MEDIDO: 1, NO_MEDIDO: 0, PENDIENTE: 0, SIN_DATOS: 2 });
});

test('tracker: sin registros todo sin historial salvo el ciclo actual pendiente', () => {
  const t = construirTrackerCiclos({ registros: [], cicloDias: 14, n: 3, hoyIso });
  assert.deepEqual(t.map((x) => x.estado), ['SIN_DATOS', 'SIN_DATOS', 'PENDIENTE']);
});

test('trackerHtml: celdas por estado y resumen accesible', () => {
  const t = construirTrackerCiclos({ registros: [{ fe: '2026-12-01', r: 1 }], cicloDias: 30, n: 2, hoyIso });
  const html = trackerHtml(t, { cicloDias: 30, equipo: 'MH-1<b>' });
  assert.match(html, /role="img"/);
  assert.match(html, /aria-label="MH-1&lt;b&gt;: últimos 2 ciclos de 30 d: 1 medido, 0 no medidos, 1 sin historial/);
  assert.equal((html.match(/mp-tracker__celda--/g) || []).length, 3); // 2 estados + marca de ciclo actual
  assert.equal(trackerHtml([]), '');
});
