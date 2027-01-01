// Sugerencias del módulo Seguimientos: A1/A2 de Mediciones TAG (misma regla del
// veredicto), aceite alerta/crítico y anomalía Dynamox. No crea nada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { candidatosTag, candidatosAceite, candidatosDynamox } from '../js/seguimientos-sugerencias-core.js';
import { evalMetric, SEVERITY_RULES } from '../js/severidad-tag-core.js';
import { readFileSync } from 'node:fs';

const reg = (fecha, m2a, grupo = 'G2') => ({
  fecha, grupoIso: grupo,
  sections: [{ id: 's', title: 'puntos', columns: [{ key: 'componente', label: 'Componente', type: 'text' }, { key: 'punto', label: 'Punto', type: 'text' }, { key: 'vib', label: 'Valor global (mm/s)', type: 'vib' }, { key: 'temp', label: 'Temp °C', type: 'temp' }],
    rows: [{ componente: 'Motor', punto: 'M2A', vib: String(m2a), temp: '40' }, { componente: 'Reductor', punto: 'G3V', vib: '1.1', temp: '30' }] }]
});

test('severidad TAG: mismos rangos que tenía Mediciones TAG', () => {
  assert.equal(evalMetric('vib', '4.5').level, 3);
  assert.equal(evalMetric('vib', '4.6').level, 4);
  assert.equal(evalMetric('vib', '4.6', 'G1').level, 3);
  assert.equal(evalMetric('temp', '67').state, 'Detención');
  assert.equal(evalMetric('vib', '').level, 0);
  assert.equal(SEVERITY_RULES.G2.vib.insat, 4.5);
  const src = readFileSync(new URL('../js/mediciones-tag.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /const SEVERITY_RULES\s*=/, 'Mediciones TAG importa la regla (una sola)');
  assert.match(src, /import \{ SEVERITY_RULES, evalMetric \} from '\.\/severidad-tag-core\.js\?v=/);
});

test('TAG: último registro ≤ 60 d con A1/A2; punto y valor en el detalle', () => {
  const nodo = {
    MH2704: { a: reg('2026-12-01', 1.0), b: reg('2027-01-03', 5.2) },
    MH3101: { a: reg('2027-01-02', 3.2) },
    MH1520: { a: reg('2027-01-02', 1.2) },
    MH0001: { a: reg('2026-09-01', 9) },
    XX: { a: reg('2027-01-02', 9) }
  };
  const c = candidatosTag(nodo, { hoy: '2027-01-05' });
  assert.deepEqual(c.map((x) => [x.mh, x.nivel]), [['MH2704', 'A2'], ['MH3101', 'A1']]);
  assert.equal(c[0].detalle, 'A2 · M2A 5,2 mm/s');
  assert.deepEqual(c[0].puntos, ['M2A']);
  assert.equal(c[0].fecha, '2027-01-03');
});

test('aceite: alerta/crítico de la última muestra; respeta el diagnóstico manual', () => {
  const comp = (fecha, diag) => ({ sheetName: 'Reductor', variables: [{ key: 'fe', name: 'Fierro (Fe)' }], samples: [{ fecha: '2026-10-01', values: { fe: 5 } }, { fecha, values: { fe: 6 }, diagOverride: diag }] });
  const c = candidatosAceite({ MH2704: { r: comp('2026-12-20', 'critico') }, MH3101: { r: comp('2026-12-20', 'normal') }, MH1520: { r: comp('2026-12-20', 'alerta') } }, { hoy: '2027-01-05' });
  assert.deepEqual(c.map((x) => [x.mh, x.nivel]), [['MH2704', 'A2'], ['MH1520', 'A1']]);
  assert.match(c[0].detalle, /^A2 aceite · Reductor/);
  assert.equal(candidatosAceite({ MH2704: { r: comp('2026-01-01', 'critico') } }, { hoy: '2027-01-05' }).length, 0, 'muestra vieja no sugiere');
});

test('Dynamox: anomalía vigente', () => {
  const ahora = Date.parse('2027-01-05T12:00:00Z');
  const c = candidatosDynamox({ mh2704: { anomaliaDesde: '2027-01-02', anomaliaScore: 0.913, actualizadoEn: '2027-01-05T03:00:00Z', anomaliaVariables: ['velocidad'] }, MH3101: { anomaliaDesde: '2026-12-01', actualizadoEn: '2026-12-01T03:00:00Z' } }, { ahora });
  assert.equal(c.length, 1);
  assert.equal(c[0].mh, 'MH2704');
  assert.match(c[0].detalle, /Anomalía Dynamox 0,9 desde 02-01-2027 · velocidad/);
});
