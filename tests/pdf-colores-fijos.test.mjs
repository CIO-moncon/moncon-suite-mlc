// El PDF "universal" sale con la misma paleta sin importar el tema abierto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { paletaPdf } from '../js/pdf-report.js';

test('PDF: paleta fija por defecto, aunque la página tenga otro tema', () => {
  const temaAzul = (n) => ({ '--mp-header-bg': '#0B2545', '--mp-accent': '#3b6e8f' })[n];
  const fija = paletaPdf(undefined, temaAzul);
  assert.deepEqual(fija, paletaPdf('fijos', temaAzul));
  assert.deepEqual(fija.navy, [29, 29, 31]);
  assert.deepEqual(fija.skySoft, [209, 213, 219]); // gris, ya no celeste
  // Sólo con colores: 'pagina' sigue al tema.
  assert.deepEqual(paletaPdf('pagina', temaAzul).navy, [11, 37, 69]);
});

test('PDF: la portada usa el color de la franja (no un azul marino fijo)', () => {
  const src = fs.readFileSync('js/pdf-report.js', 'utf8');
  assert.doesNotMatch(src, /rgba\(11, 37, 69/);
  assert.match(src, /background\(COVER_H \/ PAGE_W, C\.navy\)/);
  assert.match(src, /const C = paletaPdf\(options\.colores\);/);
});
