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

test('importar: se queda en la página Importar (módulo en marco invisible) y el avance se dibuja ahí', () => {
  const imp = leer('../js/importar.js');
  assert.match(imp, /async function procesarEnMarco\(\)/);
  assert.match(imp, /\?embebido=1/);
  assert.doesNotMatch(imp, /location\.href = `\.\/\$\{MODULOS_IMPORTACION\[listos\[0\]\.modulo\]\.pagina\}`/);
  assert.match(leer('../js/importar-cola.js'), /function prepararEmbebido\(\)/);
  assert.match(leer('../js/progreso-carga.js'), /function progresoHaciaPadre\(titulo\)/);
});

test('importar: Ciclos, SAP, Hallazgos y Dynamox también muestran la barra en Importar', () => {
  const cola = leer('../js/importar-cola.js');
  assert.match(cola, /function seguirFasesGenericas\(modulo, nombre\)/);
  assert.match(cola, /#mappingModal/);
  assert.match(leer('../js/import-ui.js'), /avisarFase\('vista-previa'\)/);
  assert.match(leer('../js/import-incremental.js'), /avisarFaseImport\('guardado'/);
});

test('aceite: ficha compacta con bloques plegables y filtro "solo fuera de normal"', () => {
  const a = leer('../js/analisis-aceite.js');
  assert.match(a, /document\.createElement\('details'\)/);
  assert.match(a, /data-oil-ver="fuera"/);
  assert.match(a, /function oilSoloFueraDeNormal\(\)/);
});

test('tema: el botón Solo lectura / Modo edición no queda oculto con el estilo Hark', () => {
  const css = leer('../css/skin-hark.css');
  assert.doesNotMatch(css, /html\[data-skin="hark"\] #themeToggleSlot,\s*#themeToggle \{\s*display: none/);
  assert.match(css, /#editModeToggle:not\(\.hidden\) \{ display: inline-flex !important/);
});

test('aceite: filas bajas y lectura actual del mismo tamaño que las anteriores; bloques abiertos', () => {
  const a = leer('../js/analisis-aceite.js');
  assert.match(a, /class="val-input oil-actual" style="\$\{estiloActual\}"/);
  assert.match(a, /sec\.open = soloFuera \|\| oilBloqueAbierto\(grp\.name, true\)/);
  assert.match(leer('../css/skin-hark.css'), /input\.oil-actual \{/);
});

test('aceite: lecturas anteriores en alerta o crítico también se marcan con color', () => {
  assert.match(leer('../js/analisis-aceite.js'), /const evAnt = evalVariable\(v, val\)/);
});
