// Cada variante de chip (mp-chip--x) que usa la suite existe en el CSS:
// "Respaldada" del diagnóstico numérico usaba mp-chip--danger, que no existe,
// y se veía sin color de riesgo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('las clases mp-chip--* usadas en JS y HTML están definidas en theme.css o skin-hark.css', () => {
  const css = ['css/theme.css', 'css/skin-hark.css'].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  const definidas = new Set(css.match(/\.mp-chip--[a-z]+/g).map((s) => s.slice(1)));
  const archivos = [...fs.readdirSync('js').filter((f) => f.endsWith('.js')).map((f) => `js/${f}`), ...fs.readdirSync('.').filter((f) => f.endsWith('.html'))];
  const faltan = [];
  for (const f of archivos) {
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/mp-chip--([a-z]+)/g)) if (!definidas.has(`mp-chip--${m[1]}`)) faltan.push(`${f}: mp-chip--${m[1]}`);
  }
  assert.deepEqual(faltan, []);
});
