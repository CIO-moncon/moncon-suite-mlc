// Cada ícono fa-* que aparece en el código debe existir en el subconjunto local
// (css/fa/fa.css). Si falla: python3 scripts/fa_subconjunto.py
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function archivos(dir, ext) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return archivos(p, ext);
    return ext.some((e) => p.endsWith(e)) ? [p] : [];
  });
}

test('íconos usados existen en css/fa/fa.css', () => {
  const css = fs.readFileSync('css/fa/fa.css', 'utf8');
  const corpus = [...fs.readdirSync('.').filter((f) => f.endsWith('.html')), ...archivos('js', ['.js'])]
    .map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  const usados = new Set(corpus.match(/\bfa-[a-z0-9-]+/g) || []);
  const utilidades = /^fa-(solid|regular|brands|classic|solid-900|regular-400|brands-400|spin|spin-pulse|pulse|fw|2xs|xs|sm|lg|xl|2xl|\d+x|beat|beat-fade|bounce|fade|flip|shake|rotate-\d+|rotate-by|flip-horizontal|flip-vertical|flip-both|stack|stack-1x|stack-2x|inverse|border|pull-left|pull-right|li|ul|sr-only|sr-only-focusable|swap-opacity|layers)$/;
  const faltan = [...usados].filter((n) => !utilidades.test(n) && !css.includes(`.${n}:before`) && !css.includes(`.${n}:after`) && !css.includes(`.${n}{`) && !css.includes(`.${n},`));
  assert.deepEqual(faltan, []);
});
