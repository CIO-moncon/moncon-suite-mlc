import test from 'node:test';
import assert from 'node:assert/strict';
import { resumirDetenciones, teniaAlertaPrevia } from '../js/paradas-core.js';
import fs from 'node:fs';

const hall = [
  { equipo: 'MH2705', fechaDeteccion: '2026-12-01', fechaResuelto: '' },
  { equipo: 'MH2706', fechaDeteccion: '2026-11-01', fechaResuelto: '2026-11-10' }
];

test('alerta previa: hallazgo abierto del mismo equipo antes de la detención', () => {
  assert.equal(teniaAlertaPrevia({ mh: 'MH2705', fecha: '2026-12-10' }, hall), true);
  assert.equal(teniaAlertaPrevia({ mh: 'MH2705', fecha: '2026-11-20' }, hall), false, 'hallazgo posterior no cuenta');
  assert.equal(teniaAlertaPrevia({ mh: 'MH2706', fecha: '2026-12-10' }, hall), false, 'hallazgo ya cerrado no cuenta');
});

test('tasa de fallas catastróficas = catastróficas / imprevistas × 100', () => {
  const r = resumirDetenciones({
    a: { fecha: '2026-12-10', mh: 'MH2705', tipo: 'IMPREVISTA', horas: 6, catastrofica: true },
    b: { fecha: '2026-12-11', mh: 'MH2707', tipo: 'IMPREVISTA', horas: 2 },
    c: { fecha: '2026-12-12', mh: 'MH2708', tipo: 'PLANIFICADA', horas: 12, catastrofica: true },
    d: { fecha: '2026-08-01', mh: 'MH2708', tipo: 'IMPREVISTA', horas: 1 }
  }, { desde: '2026-10-01', hallazgos: hall });
  assert.equal(r.total, 3);
  assert.equal(r.imprevistas, 2);
  assert.equal(r.catastroficas, 1, 'una planificada no cuenta como catastrófica');
  assert.equal(r.tasaFallasCatastroficas, 50);
  assert.equal(r.sinAvisoPrevio, 1);
  assert.equal(r.horasImprevistas, 8);
  assert.equal(r.lista[0].fecha, '2026-12-12');
});

test('Paradas registra detenciones bajo su propio nodo, sin borrar', () => {
  const js = fs.readFileSync(new URL('../js/paradas.js', import.meta.url), 'utf8');
  assert.match(js, /update\(ref\(db, `\$\{NODE_PARADAS\}\/detenciones`\)/);
  assert.doesNotMatch(js, /\bremove\(ref/);
});
