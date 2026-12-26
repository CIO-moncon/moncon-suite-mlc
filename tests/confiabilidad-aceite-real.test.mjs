// Auditoría 2026-12-26 #5: la salud tribológica de Confiabilidad lee las muestras
// con la forma real de Análisis de Aceite (values.vN + variables[]) y el agua en ppm.
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularSaludTribologica, leerVariableAceite } from '../js/confiabilidad-core.js';

const comp = (vals, limSi = '') => ({
  variables: [
    { key: 'v0', name: 'Fierro (Fe) ppm', limit: '' },
    { key: 'v1', name: 'Silicio (Si) ppm', limit: limSi },
    { key: 'v2', name: 'Libre de agua (ppm)', limit: '' }
  ],
  samples: [{ fecha: '2026-12-01', condicion: '', values: vals }]
});

test('Fe alto en values.v0 marca crítico (antes siempre "normal")', () => {
  const r = calcularSaludTribologica({ MH2709: { RED: comp({ v0: '120', v1: '5', v2: '50' }) } }, { MH2709: { area: 'AREA 52' } });
  assert.equal(r[0].criticos, 1);
  assert.deepEqual(r[0].principalesAlertas, ['Desgaste Fe']);
});

test('agua en ppm: 150 ppm es normal, 250 alerta, 600 crítico (antes 150 salía crítico por compararse en %)', () => {
  const nivel = (agua) => {
    const r = calcularSaludTribologica({ MH2701: { A: comp({ v0: '10', v1: '5', v2: String(agua) }) } }, {})[0];
    return r.criticos ? 'CRITICO' : r.alertas ? 'ALERTA' : 'NORMAL';
  };
  assert.equal(nivel(150), 'NORMAL');
  assert.equal(nivel(250), 'ALERTA');
  assert.equal(nivel(600), 'CRITICO');
});

test('usa el límite de la variable del Excel cuando lo trae', () => {
  const c = comp({ v0: '10', v1: '29', v2: '0' }, '30');
  const si = leerVariableAceite(c.samples[0], c, 'si');
  assert.equal(si.valor, 29);
  assert.equal(si.crit, 30);
  assert.equal(si.warn, 28.5);
  assert.equal(calcularSaludTribologica({ MH2701: { A: c } }, {})[0].alertas, 1);
});

// Auditoría 2026-12-26 #18: la "última" muestra es la más reciente por fecha.
test('evalúa la muestra más reciente por fecha, no la última por posición', () => {
  const c = comp({ v0: '10', v1: '5', v2: '0' });
  c.samples = [
    { fecha: '2026-12-01', values: { v0: '10', v1: '5', v2: '0' } },
    { fecha: '2025-01-01', values: { v0: '200', v1: '5', v2: '0' } } // agregada al final desde un PDF antiguo
  ];
  const r = calcularSaludTribologica({ MH2701: { A: c } }, {})[0];
  assert.equal(r.criticos, 0);
  assert.equal(r.normales, 1);
});
