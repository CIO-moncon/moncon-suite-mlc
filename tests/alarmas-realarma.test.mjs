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

// Auditoría 2026-12-26 #10: ISA-18.2 exige volver a anunciar al subir de prioridad.
test('reconocida en P3 que escala a P1 vuelve a quedar sin reconocer y parpadea', async () => {
  const { idReconocimientoAlarma } = await import('../js/alarmas-isa18.js');
  const idP3 = idReconocimientoAlarma('MH2704', 'PRECAUCION');
  assert.equal(idP3, 'MH2704_CONSOLIDADA_P3');
  const est = { [idP3]: { reconocidaPor: 'a@b', reconocidaEn: 5000 } };
  const p3 = agruparAlarmasPorEquipo([ev(0, 'PRECAUCION')], est);
  assert.equal(p3.activas[0].reconocida, true);
  // Escala por catálogo (evento sin fecha): antes quedaba reconocida y sin parpadear.
  const p1 = agruparAlarmasPorEquipo([ev(0, 'PRECAUCION'), { mh: 'MH2704', nivel: 'CRITICO' }], est);
  assert.equal(p1.activas[0].reconocida, false);
  assert.equal(p1.activas[0].reactivada, true);
  assert.equal(p1.activas[0].subioPrioridad, true);
  assert.equal(p1.activas[0].debeParpadear, true);
  assert.equal(p1.conteos.criticasSinReconocer, 1);
  assert.equal(p1.activas[0].idReconocimiento, 'MH2704_CONSOLIDADA_P1');
  // Reconocer en P1 cubre también si después baja a P2.
  const est2 = { ...est, MH2704_CONSOLIDADA_P1: { reconocidaPor: 'a@b', reconocidaEn: 6000 } };
  assert.equal(agruparAlarmasPorEquipo([ev(0, 'CRITICO')], est2).activas[0].reconocida, true);
  assert.equal(agruparAlarmasPorEquipo([ev(0, 'ALERTA')], est2).activas[0].reconocida, true);
});

test('reconocimiento antiguo (sin prioridad) no cubre una crítica', () => {
  const est = { MH2704_CONSOLIDADA: { reconocidaPor: 'a@b', reconocidaEn: 5000 } };
  assert.equal(agruparAlarmasPorEquipo([ev(0, 'ALERTA')], est).activas[0].reconocida, true);
  assert.equal(agruparAlarmasPorEquipo([ev(0, 'CRITICO')], est).activas[0].reconocida, false);
});

test('hallazgo creado el mismo día, después del reconocimiento, usa su hora real', async () => {
  const { construirMatrizHeatmap } = await import('../js/portal-heatmap-core.js');
  const reconocidaEn = Date.parse('2026-12-26T10:00:00Z');
  const creadoEn = Date.parse('2026-12-26T15:30:00Z');
  const { eventosAlarmas } = construirMatrizHeatmap({
    semanas: [],
    hallazgos: { h1: { equipo: 'MH2704', severidad: 'CRITICA', estado: 'ACTIVO', fechaDeteccion: '2026-12-26', creadoEn, descripcion: 'Rodamiento' } }
  });
  assert.equal(eventosAlarmas[0].fechaMs, creadoEn); // antes: medianoche UTC del día, anterior al reconocimiento
  const est = { MH2704_CONSOLIDADA_P1: { reconocidaPor: 'a@b', reconocidaEn } };
  assert.equal(agruparAlarmasPorEquipo(eventosAlarmas, est).activas[0].reactivada, true);
});
