import test from 'node:test';
import assert from 'node:assert/strict';
import { sugerenciasPaleta, codigoEquipoDesdeTexto } from '../js/paleta-comandos-core.js';

const NAV = [
  { id: 'ciclos', href: './ciclos.html', etiqueta: 'Ciclos' },
  { id: 'analisis-aceite', href: './analisis-aceite.html', etiqueta: 'Análisis Aceite' }
];

test('paleta: un número abre el equipo en Centro 360° y Ciclos', () => {
  assert.equal(codigoEquipoDesdeTexto('mh-2704'), 'MH2704');
  assert.equal(codigoEquipoDesdeTexto('27204'), 'MH27204');
  assert.equal(codigoEquipoDesdeTexto('aceite'), '');
  const s = sugerenciasPaleta('2704', NAV);
  assert.equal(s[0].href, './centro-operaciones.html?mh=MH2704');
  assert.equal(s[1].href, './ciclos.html?mh=MH2704');
});

test('paleta: texto filtra módulos sin tildes y muestra recientes cuando está vacía', () => {
  assert.deepEqual(sugerenciasPaleta('analisis', NAV).map((x) => x.href), ['./analisis-aceite.html']);
  const v = sugerenciasPaleta('', NAV, ['MH2501']);
  assert.equal(v[0].etiqueta, 'MH2501');
  assert.equal(v.filter((x) => x.tipo === 'modulo').length, 2);
});
