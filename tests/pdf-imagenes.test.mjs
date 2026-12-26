// Imágenes del PDF: el formato sale del dataUrl y los fallos se avisan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { formatoImagenPdf } from '../js/pdf-report.js';

test('PDF: formato de imagen según el dataUrl', () => {
  assert.equal(formatoImagenPdf('data:image/png;base64,xx'), 'PNG');
  assert.equal(formatoImagenPdf('data:image/jpg;base64,xx'), 'JPEG');
  assert.equal(formatoImagenPdf('data:image/webp;base64,xx'), 'WEBP');
  assert.equal(formatoImagenPdf('https://x/y.png', 'PNG'), 'PNG');
  const src = fs.readFileSync('js/pdf-report.js', 'utf8');
  assert.doesNotMatch(src, /addImage\((image|it|f)\.dataUrl, '(PNG|JPEG)'/);
  assert.doesNotMatch(src, /addImage\([^\n]*catch \(_\) \{\}/);
});
