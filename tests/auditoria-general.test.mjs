// ============================================================================
// Regresiones de la auditoría general del 26-12-2026 (hallazgos A1–B6)
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const PAGINAS = fs.readdirSync('.').filter((f) => f.endsWith('.html'));
const leer = (f) => fs.readFileSync(f, 'utf8');
const swUrls = () => new Set([...leer('sw.js').matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]));

test('B5: el logo se pide con la misma ?v= que precarga el SW (también en terreno)', () => {
  const pre = [...swUrls()].find((u) => u.startsWith('assets/logo-cpf.png'));
  assert.ok(pre, 'sw.js debe precargar el logo');
  for (const p of PAGINAS) {
    for (const m of leer(p).matchAll(/["'](?:\.\/)?(assets\/logo-cpf\.png[^"']*)["']/g)) {
      assert.equal(m[1], pre, `${p} pide ${m[1]}`);
    }
  }
});

test('A2: el SW precarga todo el grafo de terreno.html (offline tras un deploy)', async () => {
  const { grafoPagina, precargaSw } = await import('./grafo-paginas.mjs');
  const pre = new Set(precargaSw());
  const faltan = grafoPagina('terreno.html').filter((u) => !pre.has(u));
  assert.deepEqual(faltan, [], `Agrega a APP_SHELL_URLS de sw.js: ${faltan.join(', ')}`);
});
