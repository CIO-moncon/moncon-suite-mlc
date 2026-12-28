// ============================================================================
// auditoria-tremor-seguridad.test.mjs — Regresiones de auditoría (Tremor,
// seguridad y rendimiento RTDB).
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const leer = (p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');

test('paleta de comandos usa clases Tremor sin --hk-surface ni style inline', () => {
  const js = leer('js/paleta-comandos.js');
  const css = leer('css/tremor.css');
  assert.doesNotMatch(js, /--hk-surface/);
  assert.doesNotMatch(js, /style=/);
  assert.doesNotMatch(js, /caja\.style\.display/);
  assert.match(js, /moncon-paleta__dialog/);
  assert.match(css, /\.moncon-paleta\s*\{/);
  assert.match(css, /\.moncon-paleta__dialog\s*\{/);
});

test('js/ui.js tiene modo oscuro en confirm/prompt y puentea moncon-tremor-tema', () => {
  const ui = leer('js/ui.js');
  assert.match(ui, /document\.addEventListener\('moncon-tremor-tema'/);
  assert.match(ui, /role="dialog" aria-modal="true" aria-labelledby="uiDialogTitle"[^>]*dark:bg-gray-950/);
  assert.match(ui, /role="dialog" aria-modal="true" aria-labelledby="uiPromptTitle"[^>]*dark:bg-gray-950/);
});

test('css/tremor.css no deja colores fijos del antiguo encabezado oscuro en presencia', () => {
  const css = leer('css/tremor.css');
  const ini = css.indexOf('html .moncon-presence-pill {');
  const fin = css.indexOf('.moncon-concurrency-wrap', ini);
  assert.ok(ini > 0 && fin > ini);
  const bloque = css.slice(ini, fin);
  assert.doesNotMatch(bloque, /#E2E8F0/i);
  assert.doesNotMatch(bloque, /#0B2545/i);
  assert.doesNotMatch(bloque, /#0F172A/i);
  assert.match(bloque, /var\(--mp-surface-2\)/);
  assert.match(bloque, /var\(--mp-text-muted\)/);
});

test('terreno/index.html no usa style inline oscuro fijo', () => {
  const html = leer('terreno/index.html');
  assert.doesNotMatch(html, /style="background:#0b1526/);
  assert.match(html, /prefers-color-scheme:\s*dark/);
});

test('firebase-rules.json solo permite lectura de configuracion_ia/pancha', () => {
  const reglas = JSON.parse(leer('firebase-rules.json')).rules;
  assert.equal(reglas.configuracion_ia['.read'], false);
  assert.match(reglas.configuracion_ia.pancha['.read'], /activo.*=== true/);
});

test('js/terreno.js (openAsLeftModal) consulta solo hallazgos activos por índice', () => {
  const js = leer('js/terreno.js');
  const ini = js.indexOf('async function openAsLeftModal()');
  const fin = js.indexOf('async function handleAsLeftSubmit');
  assert.ok(ini > 0 && fin > ini);
  const fn = js.slice(ini, fin);
  assert.match(fn, /orderByChild\('estado'\),\s*equalTo\('ACTIVO'\)/);
  assert.doesNotMatch(fn, /get\(ref\(db,\s*NODE_HALLAZGOS\)\)/);
});

test('js/portal-clima-reloj.js escapa etiquetas de clima antes de innerHTML', () => {
  const js = leer('js/portal-clima-reloj.js');
  assert.match(js, /import\s*\{[^}]*escapeHtml[^}]*\}\s*from\s*'\.\/utils\.js/);
  assert.match(js, /escapeHtml\(formatDayLabel\(/);
  assert.match(js, /Number\.isFinite\(Number\(data\.temp\)\)/);
});

test('js/usuarios-admin.js usa escuchar() para liberar listeners en segundo plano', () => {
  const js = leer('js/usuarios-admin.js');
  const ini = js.indexOf('function loadData()');
  const fin = js.indexOf("document.getElementById('userForm')", ini);
  assert.ok(ini > 0 && fin > ini);
  const fn = js.slice(ini, fin);
  assert.equal((fn.match(/escuchar\(\(\) => onValue\(/g) || []).length, 3);
});
