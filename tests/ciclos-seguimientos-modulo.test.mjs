// D3: un seguimiento ACTIVO del módulo Seguimientos acorta el ciclo en Control de
// Ciclos (solo lectura); el ciclo lo sigue cerrando la OM PROGRAMADA / fecha fijada.
import test from 'node:test';
import assert from 'node:assert/strict';
import { construirIndiceCiclosPorEquipo, resumirKpisCiclos } from '../js/ciclos-indice.js';
import { frecuenciaCicloPorEquipo, listaSeguimientos } from '../js/seguimientos-core.js';

const indice = (seguimientosModulo) => construirIndiceCiclosPorEquipo({
  recordsRaw: [],
  configRaw: { MH2703: { cycleDays: 28, overrideLastDate: '2026-12-11' }, MH2705: { cycleDays: 28, overrideLastDate: '2026-12-11' } },
  activosRaw: {},
  refDateStr: '2026-12-21',
  seguimientosModulo
});

test('sin módulo: 28 d y al día con la última OM hace 10 días', () => {
  const m = indice(undefined).mapByMh;
  assert.equal(m.MH2703.cycleDays, 28);
  assert.equal(m.MH2703.status, 'ALDIA');
  assert.equal(m.MH2703.isSeguimiento, false);
  assert.equal(m.MH2703.seguimientoModulo, null);
});

test('seguimiento activo cada 7 d: el ciclo baja a 7 d (vencido), sin tocar la configuración', () => {
  const segs = listaSeguimientos({
    MH2703: { S1: { estado: 'ACTIVO', titulo: 'Rodamiento', plan: { frecuenciaDias: 7 } }, S2: { estado: 'CERRADO', plan: { frecuenciaDias: 3 } } },
    MH2705: { S3: { estado: 'PAUSADO', plan: { frecuenciaDias: 3 } } }
  });
  const { mapByMh: m, list } = indice(frecuenciaCicloPorEquipo(segs));
  assert.equal(m.MH2703.cycleDays, 7);
  assert.equal(m.MH2703.cycleDaysConfig, 28);
  assert.equal(m.MH2703.cicloPorModulo, true);
  assert.equal(m.MH2703.status, 'VENCIDO');
  assert.equal(m.MH2703.isSeguimiento, true);
  assert.equal(m.MH2703.effectiveLastDate, '2026-12-11', 'lo que cierra el ciclo no cambia');
  assert.equal(m.MH2705.cycleDays, 28, 'pausado o cerrado no acorta');
  assert.equal(resumirKpisCiclos(list).seguimiento, 1);
});

test('seguimiento más largo que el ciclo: no lo alarga, pero el equipo cuenta en seguimiento', () => {
  const m = indice({ MH2703: { dias: 35, n: 1, titulo: 'x' } }).mapByMh;
  assert.equal(m.MH2703.cycleDays, 28);
  assert.equal(m.MH2703.cicloPorModulo, false);
  assert.equal(m.MH2703.isSeguimiento, true);
});
