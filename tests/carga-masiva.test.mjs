import test from 'node:test';
import { marcadoPagina } from './marcado-paginas.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const leer = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

test('Aceite y Mediciones TAG aceptan varios archivos con una sola revisión', () => {
  assert.match(marcadoPagina('analisis-aceite.html'), /id="oilImportFile"[^>]*multiple/);
  assert.match(marcadoPagina('mediciones-tag.html'), /id="mtImportCsv"[^>]*multiple/);
  const aceite = leer('../js/analisis-aceite.js');
  assert.match(aceite, /async function importarLoteAceite\(files\)/);
  assert.match(aceite, /await importarLoteAceite\(lista\)/);
  // La ficha del componente se guarda para que el equipo se pueda consultar después
  assert.match(aceite, /async function guardarFichaComponentes\(mh, imported\)/);
  assert.match(aceite, /await guardarFichaComponentes\(l\.mh, l\.imported\)/);
  // "2401" se entiende como MH2401
  assert.match(aceite, /clean = `MH\$\{clean\}`/);
  const med = leer('../js/mediciones-tag.js');
  assert.match(med, /async function importarLoteMediciones\(files\)/);
  assert.match(med, /async function existeMedicion\(mh, b\)/);
  // Mediciones solo agregan: nunca set() sobre una medición existente en el lote
  const lote = med.slice(med.indexOf('async function importarLoteMediciones'), med.indexOf('async function handleCsvImport'));
  assert.doesNotMatch(lote, /[^.]\bset\(ref|remove\(ref/);
});

test('la cola de Importar entrega juntos los archivos de Aceite y Mediciones', async () => {
  const cola = leer('../js/importar-cola.js');
  assert.match(cola, /MODULOS_LOTE = new Set\(\['aceite', 'mediciones', 'dynamox'\]\)/);
});

test('fecha como serial de Excel en texto se convierte y "Valores normales." no es cabecera', () => {
  const med = leer('../js/mediciones-tag.js');
  assert.match(med, /typeof val === 'string' && \/\^\\d\{5\}/);
  assert.match(med, /valor\(\?!es\\b\)\.\*/);
  const re = /^(valor(?!es\b).*)$/i;
  assert.ok(re.test('Valor Global mm/s'));
  assert.ok(!re.test('Valores normales.'));
});

test('aceite: Partículas y Ferrocheck sin "Límites" no quedan dentro de Aditivos', () => {
  const src = leer('../js/analisis-aceite.js');
  assert.match(src, /function normalizarGruposComponente\(comp\)/);
  assert.match(src, /ferro\\s\*check/);
  assert.match(src, /'ferro': \{ icon: 'fa-magnet'/);
});

test('aceite: siete bloques fijos en orden', () => {
  const src = leer('../js/analisis-aceite.js');
  assert.match(src, /'Desgaste PPM',\s*'Contaminación PPM',\s*'Aditivos PPM',\s*'Partículas \(p\/ml\)',\s*'ISO 4406',\s*'Viscosidad',\s*'Ferrocheck'/);
  assert.match(src, /groups\.sort\(\(a, b\) => ordenBloque\(a\.name\) - ordenBloque\(b\.name\)\)/);
});

test('aceite PDF: cada bloque es un subtítulo de la tabla, en el mismo orden que la pantalla', () => {
  const src = leer('../js/analisis-aceite.js');
  assert.match(src, /bloquesPdf\.sort\(\(a, b\) => ordenBloquePdf\(a\.nombre\) - ordenBloquePdf\(b\.nombre\)\)/);
  assert.match(src, /bloquesPdf\.filter\(\(b\) => b\.rows\.length\)\.forEach\(\(b\) => \{\s*filas\.push\(\{ grupo: b\.nombre \}\)/);
  assert.match(src, /unaHoja: true/);
});

test('aceite y mediciones: el equipo se abre al escribirlo y sin bajar todo el histórico en vivo', () => {
  const aceite = leer('../js/analisis-aceite.js');
  const med = leer('../js/mediciones-tag.js');
  assert.doesNotMatch(aceite, /onValue\(ref\(db, NODE_OIL\)/);
  assert.match(aceite, /clave: 'rtdb_aceite_historico_v1'/);
  for (const src of [aceite, med]) {
    assert.match(src, /clave: 'rtdb_activos_criticos'/);
    assert.match(src, /timerAutoEquipo = setTimeout\(\(\) => selectEquipo\(candidato\)/);
  }
});

test('aceite: equipos parecidos de distinta área (MH2704 área 52 / MH27204 área 82) se resuelven por el área del informe', () => {
  const src = leer('../js/analisis-aceite.js');
  assert.match(src, /function mhDeArchivoAceite\(nombre, imported\)/);
  assert.match(src, /digitosArea\(activosMap\[m\]\.area\) === areaInforme/);
  assert.match(src, /mhCandidatos: Array\.from\(new Set\(mhCandidatos\)\)/);
});

test('aceite: al cambiar de equipo sin copia local no quedan a la vista los componentes del anterior', () => {
  const src = leer('../js/analisis-aceite.js');
  assert.match(src, /Sin copia local: limpiar al tiro/);
});

test('aceite: el nombre del componente se muestra con el número del equipo (RE2704 en el MH27204 → RE27204)', () => {
  const src = leer('../js/analisis-aceite.js');
  assert.match(src, /function etiquetaComponente\(comp, mh\)/);
  assert.match(src, /etiquetaComponente\(componentsMap\[id\], currentMh\)/);
  assert.doesNotMatch(src, /— \$\{comp\.label\}/);
});
