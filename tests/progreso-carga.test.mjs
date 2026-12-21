import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const leer = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('progreso de carga: barra animada, resumen con check y usado en Aceite y Mediciones TAG', () => {
  const src = leer('../js/progreso-carga.js');
  assert.match(src, /export function iniciarProgreso/);
  assert.match(src, /se agregaron \$\{fmt\(nuevos\)\}/);
  assert.match(src, /'✓', 'Carga lista'/);
  assert.match(leer('../js/analisis-aceite.js'), /prog\.terminar\(\{/);
  assert.match(leer('../js/mediciones-tag.js'), /prog\.terminar\(\{ leidos: unicos\.length/);
});

test('mediciones TAG: revisa duplicados con una sola consulta de llaves por equipo', () => {
  const src = leer('../js/mediciones-tag.js');
  assert.match(src, /async function existenMediciones\(mh, bloques\)/);
  assert.doesNotMatch(src, /unicos\.map\(\(b\) => existeMedicion\(/);
});
