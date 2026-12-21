import test from 'node:test';
import assert from 'node:assert/strict';
import { construirIndiceCiclosPorEquipo, ultimosDatosDesdeResumen, DIAS_STANDBY_SIN_DATOS } from '../js/ciclos-indice.js';

const base = (cfg, ultimos) => construirIndiceCiclosPorEquipo({
  recordsRaw: [],
  configRaw: { MH2703: { cycleDays: 28, ...cfg }, MH2705: { cycleDays: 28 } },
  activosRaw: {},
  refDateStr: '2026-12-21',
  ultimosDatosPorMh: ultimos
}).mapByMh;

test('sin datos hace más de 12 meses queda en Stand By; reciente o marcado en servicio, no', () => {
  assert.equal(DIAS_STANDBY_SIN_DATOS, 365);
  const m = base({}, { MH2703: '2025-10-01', MH2705: '2026-10-18' });
  assert.equal(m.MH2703.status, 'FUERA_DE_LINEA');
  assert.equal(m.MH2703.standbyPorAntiguedad, true);
  assert.equal(m.MH2703.ultimoDatoIso, '2025-10-01');
  assert.notEqual(m.MH2705.status, 'FUERA_DE_LINEA');
  const enServicio = base({ standby: false }, { MH2703: '2025-10-01' });
  assert.notEqual(enServicio.MH2703.status, 'FUERA_DE_LINEA');
  const sinFecha = base({}, {});
  assert.notEqual(sinFecha.MH2703.status, 'FUERA_DE_LINEA');
});

test('ultimosDatosDesdeResumen toma ultimaMedicion por MH', () => {
  const r = ultimosDatosDesdeResumen({ MH2703: { mh: 'MH2703', ultimaMedicion: '2026-12-07' }, x: null, MH1: { ultimaMedicion: 'malo' } });
  assert.deepEqual(r, { MH2703: '2026-12-07' });
});
