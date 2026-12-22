import test from 'node:test';
import assert from 'node:assert/strict';
import { agruparAlarmasPorEquipo, duracionCorta } from '../js/alarmas-isa18.js';

const ev = (fechaMs, nivel = 'ALERTA') => ({ mh: 'MH2704', area: 'AREA 52', nivel, detalle: 'x', fechaMs });

test('re-alarma: evento nuevo después del reconocimiento vuelve a pedir reconocer', () => {
  const est = { MH2704_CONSOLIDADA: { reconocidaPor: 'a@b', reconocidaEn: 1000 } };
  const r1 = agruparAlarmasPorEquipo([ev(500)], est);
  assert.equal(r1.activas[0].reconocida, true);
  assert.equal(r1.activas[0].reactivada, false);
  const r2 = agruparAlarmasPorEquipo([ev(500), ev(2000, 'CRITICO')], est);
  assert.equal(r2.activas[0].reconocida, false);
  assert.equal(r2.activas[0].reactivada, true);
  assert.equal(r2.activas[0].debeParpadear, true);
});

test('silenciadas: ordenadas por vencimiento y con autor', () => {
  const ahora = 10_000;
  const est = {
    MH1_CONSOLIDADA: { motivoSupresion: 'mant', suprimidaHasta: 50_000, suprimidaPor: 'x' },
    MH2_CONSOLIDADA: { motivoSupresion: 'mant', suprimidaHasta: 20_000 }
  };
  const r = agruparAlarmasPorEquipo([{ mh: 'MH1', nivel: 'ALERTA' }, { mh: 'MH2', nivel: 'ALERTA' }], est, ahora);
  assert.deepEqual(r.suprimidas.map((a) => a.mh), ['MH2', 'MH1']);
  assert.equal(r.suprimidas[1].suprimidaPor, 'x');
});

test('duracionCorta', () => {
  assert.equal(duracionCorta(5 * 60000), '5 min');
  assert.equal(duracionCorta(3 * 3600000), '3 h');
  assert.equal(duracionCorta(72 * 3600000), '3 d');
});
