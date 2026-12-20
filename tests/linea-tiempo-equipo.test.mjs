import test from 'node:test';
import assert from 'node:assert/strict';
import { construirLineaTiempo, fechaIso } from '../js/linea-tiempo-equipo.js';

test('fechaIso acepta los formatos de los Excel', () => {
  assert.equal(fechaIso('2026-12-01'), '2026-12-01');
  assert.equal(fechaIso('5/3/2026'), '2026-03-05');
  assert.equal(fechaIso('46000'), '2025-12-09');
  assert.equal(fechaIso(''), '');
});

test('línea de tiempo: junta fuentes y ordena de nuevo a antiguo', () => {
  const ev = construirLineaTiempo({
    series: [{ source: 'vib', unit: 'mm/s', points: [{ fecha: '2026-11-01', val: 3 }, { fecha: '2026-11-01', val: 8.2 }, { fecha: '2026-10-01', val: 2 }] }],
    vibRecords: [{ fecha: '2026-11-01' }],
    oilComponents: { REDUCTOR: { id: 'REDUCTOR', samples: [{ fecha: '15-11-2026', estado: 'Alerta' }] } },
    hallazgos: [{ fecha: '2026-11-20', criticidad: 'ALTA', estado: 'ACTIVO', descripcion: 'Desgaste en rodamiento LA' }],
    sapOrders: [{ numeroOrden: '400123', fechaNotificacion: '2026-11-21', fechaCierre: '2026-12-02', estadoSAP: 'CTEC' }],
    cicloCfg: { ultimoCiclo: { fecha: '2026-12-05' } }
  });
  assert.deepEqual(ev.map((e) => [e.fecha, e.tipo]), [
    ['2026-12-05', 'Ciclo'], ['2026-12-02', 'SAP'], ['2026-11-21', 'SAP'], ['2026-11-20', 'Hallazgo'],
    ['2026-11-15', 'Aceite'], ['2026-11-01', 'Vibración'], ['2026-10-01', 'Vibración']
  ]);
  assert.equal(ev.find((e) => e.fecha === '2026-11-01').nivel, 'CRITICO');
  assert.equal(ev.find((e) => e.tipo === 'Aceite').nivel, 'ALERTA');
});
