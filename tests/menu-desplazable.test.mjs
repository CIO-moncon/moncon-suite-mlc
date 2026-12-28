import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// El cajón "Menú" debe caber en la pantalla del celular y poder desplazarse.
test('el menú de módulos no anula el alto máximo ni el desplazamiento', () => {
  const css = readFileSync(new URL('../css/tremor.css', import.meta.url), 'utf8');
  const i = css.indexOf('html[data-ui="tremor"] .moncon-modules-panel {');
  assert.ok(i >= 0, 'Falta la regla del panel del menú');
  const bloque = css.slice(i);
  const regla = bloque.slice(0, bloque.indexOf('}'));
  assert.doesNotMatch(regla, /max-height:\s*none/);
  assert.doesNotMatch(regla, /overflow-y:\s*visible/);
  assert.match(regla, /overflow-y:\s*auto/);
  assert.match(regla, /--moncon-menu-max/);
});

test('ui.js ajusta el alto del menú al abrirlo', () => {
  const js = readFileSync(new URL('../js/ui.js', import.meta.url), 'utf8');
  assert.match(js, /--moncon-menu-max/);
  assert.match(js, /if \(next\) ajustarAltoMenu\(\)/);
});
