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

test('tema: el botón Solo lectura / Modo edición no queda oculto en Tremor', () => {
  const css = leer('../css/tremor.css');
  // (solo se ocultan al imprimir, dentro de @media print)
  assert.match(css, /html\[data-ui="tremor"\] #themeToggleSlot \{ display: flex;/, 'el espacio de los botones de ui.js se muestra');
  assert.doesNotMatch(css, /#editModeToggle[^{,]*\{[^}]*display:\s*none/, 'Solo lectura / Modo edición no se oculta');
  assert.match(css, /html\[data-ui="tremor"\] header :is\(#monconMobileNavBtn, #editModeToggle/, 'Solo lectura / Modo edición con estilo Tremor');
  assert.match(leer('../js/ui.js'), /function mountEditModeToggle\(\)[\s\S]*?getElementById\('themeToggleSlot'\)/);
});

test('aceite: lectura actual del mismo tamaño que las anteriores en CSS Tremor; bloques abiertos', () => {
  const a = leer('../js/analisis-aceite.js');
  const css = leer('../css/tremor.css');
  assert.match(a, /class="val-input oil-actual"/);
  assert.match(css, /\.tr-aceite \.val-input\.oil-actual/);
  assert.match(a, /sec\.open = soloFuera \|\| oilBloqueAbierto\(grp\.name, true\)/);
});

test('aceite: lecturas anteriores en alerta o crítico también se marcan con color', () => {
  assert.match(leer('../js/analisis-aceite.js'), /const evAnt = evalVariable\(v, val\)/);
});
