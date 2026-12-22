import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pintarFilasPorTandas } from '../js/filas-por-tandas.js';

test('filas por tandas: pinta las primeras al tiro y el resto después; una pintura nueva cancela la anterior', async () => {
  const tbody = { innerHTML: '', insertAdjacentHTML(_, h) { this.innerHTML += h; } };
  const items = Array.from({ length: 1000 }, (_, i) => i);
  pintarFilasPorTandas(tbody, items, (i) => `<tr>${i}</tr>`, { primera: 100, tanda: 300 });
  assert.equal((tbody.innerHTML.match(/<tr>/g) || []).length, 100);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal((tbody.innerHTML.match(/<tr>/g) || []).length, 1000);
  pintarFilasPorTandas(tbody, items, (i) => `<tr>${i}</tr>`, { primera: 10 });
  pintarFilasPorTandas(tbody, [1, 2], (i) => `<tr>${i}</tr>`, { primera: 10 });
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(tbody.innerHTML, '<tr>1</tr><tr>2</tr>');
});

test('Control SAP pinta la tabla de órdenes por tandas', () => {
  assert.match(readFileSync(new URL('../js/control-sap.js', import.meta.url), 'utf8'), /pintarFilasPorTandas\(tbody, filtered,/);
});
