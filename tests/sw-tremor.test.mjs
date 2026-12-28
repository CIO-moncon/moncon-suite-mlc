// La precarga del SW cubre las páginas React + Tremor: entradas con nombre fijo
// (misma ?v= que el HTML), trozos con hash de js/tremor/ y el grafo de cada página.
// El bloque lo escribe scripts/sw-tremor.mjs (npm run build:ui).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { reescribirSw, PAGINAS_TREMOR } from '../scripts/sw-tremor.mjs';
import { grafoPagina, precargaSw } from './grafo-paginas.mjs';

test('sw.js: el bloque de precarga Tremor está al día con js/tremor/ y las páginas', () => {
  const { sw, nuevo } = reescribirSw('.');
  assert.equal(sw.replace(/\r\n/g, '\n'), nuevo.replace(/\r\n/g, '\n'), 'corre npm run build:ui (o node scripts/sw-tremor.mjs)');
});

test('sw.js: precarga cada archivo de js/tremor/ y todo el grafo de las páginas migradas', () => {
  const pre = new Set(precargaSw().map((u) => u.split('?')[0]));
  const preExacta = new Set(precargaSw());
  for (const f of fs.readdirSync('js/tremor').filter((x) => x.endsWith('.js'))) assert.ok(pre.has(`js/tremor/${f}`), `falta js/tremor/${f}`);
  for (const p of PAGINAS_TREMOR) {
    const faltan = grafoPagina(p).filter((u) => !preExacta.has(u));
    assert.deepEqual(faltan, [], `${p}: faltan en APP_SHELL_URLS`);
  }
});
