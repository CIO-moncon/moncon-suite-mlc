// El service worker solo debe precargar URLs que las páginas piden de verdad
// (misma ?v=). Si no, baja archivos de más en cada instalación.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { grafoPagina } from './grafo-paginas.mjs';

test('sw.js precarga las mismas versiones que usan las páginas', () => {
  const sw = fs.readFileSync('sw.js', 'utf8');
  const urls = [...sw.matchAll(/'(\.\/[^']+\?v=[^']+)'/g)].map((m) => m[1]);
  const paginas = fs.readdirSync('.').filter((f) => f.endsWith('.html')).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  // También valen los módulos que importan las páginas (grafo de import con su ?v=)
  const pedidas = new Set(fs.readdirSync('.').filter((f) => f.endsWith('.html')).flatMap((f) => grafoPagina(f)).map((u) => './' + u));
  const viejas = urls.filter((u) => !paginas.includes(u) && !pedidas.has(u));
  assert.deepEqual(viejas, []);
  for (const u of urls) assert.ok(fs.existsSync(u.split('?')[0]), `no existe ${u}`);
});
