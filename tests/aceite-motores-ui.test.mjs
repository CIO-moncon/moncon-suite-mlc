// ============================================================================
// aceite-motores-ui.test.mjs — Análisis de aceite muestra los motores de
// tendencia (cambio de aceite detectado, ciclo vigente, RUL del ciclo) sin
// guardar nada y sin innerHTML; los cambios detectados se marcan en el gráfico.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync('js/analisis-aceite.js', 'utf8');
const tsx = fs.readFileSync('src/paginas/analisis-aceite-secciones.tsx', 'utf8');

test('analisis-aceite.js usa aceite-tendencias-core y rul-robusto-core', () => {
  assert.match(src, /from '\.\/aceite-tendencias-core\.js\?v=/);
  assert.match(src, /from '\.\/rul-robusto-core\.js\?v=/);
  assert.match(src, /function renderComponentEvents\(comp\) \{\n {2}renderMotoresAceite\(comp\);/);
});

test('la sección de motores solo lee y escribe con textContent', () => {
  const fn = src.slice(src.indexOf('function renderMotoresAceite'), src.indexOf('function renderComponentEvents'));
  assert.ok(fn.length > 200);
  assert.doesNotMatch(fn, /innerHTML|\bset\(|\bupdate\(|push\(ref/);
  assert.match(fn, /textContent/);
});

test('el gráfico marca los cambios detectados sin ocultar la historia', () => {
  assert.match(src, /\[CAMBIO\*\]/);
});

test('el marcado Tremor trae la caja de motores', () => {
  for (const id of ['oilMotoresBox', 'oilMotoresEstado', 'oilMotoresChips', 'oilMotoresRazones']) assert.match(tsx, new RegExp(`id="${id}"`));
});

test('Análisis de aceite lee las OM de Control SAP (solo lectura) y muestra confirmado / detectado y el VG', () => {
  assert.match(src, /from '\.\/aceite-cambios-sap-core\.js\?v=/);
  const fn = src.slice(src.indexOf('async function cargarCambiosSap'), src.indexOf('function evaluarMotoresAceite'));
  assert.match(fn, /get\(query\(ref\(db, NODE_SAP_V2\), orderByChild\('tagEquipo'\), equalTo\(mh\)\)\)/);
  assert.doesNotMatch(fn, /\b(?:set|update|push|remove)\(ref\(/);
  const ui = src.slice(src.indexOf('function renderMotoresAceite'), src.indexOf('function renderComponentEvents'));
  assert.match(ui, /textoCambioAceite\(ult\)/);
  assert.match(ui, /\(del informe\)/);
  assert.match(ui, /Nominal estimado por historial/);
  assert.match(src, /\[CAMBIO OM\]/);
});

test('tablas desplazables de Análisis de aceite enfocables con teclado (axe scrollable-region-focusable)', () => {
  assert.equal((src.match(/oil-grupo__cuerpo overflow-x-auto tr-desplazable" tabindex="0" role="region" aria-label=/g) || []).length, 2);
  assert.match(tsx, /tabIndex=\{0\} role="region" aria-label="Histórico de análisis subidos/);
  const css = fs.readFileSync('css/tremor-paginas.css', 'utf8');
  assert.match(css, /\.tr-aceite div:has\(> #oilChartVar\) \{ flex: 1 1 100%; min-width: 0; max-width: 100%; \}/);
  assert.match(css, /\.text-cyan-700, \.text-cyan-800, \.text-cyan-900/);
});
