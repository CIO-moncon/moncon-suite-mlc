// La presentación semanal (PowerPoint) sigue la identidad del PDF: logo, fecha común, pie y fuente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('Presentación semanal: logo CPF, Emitido dd-mm-aaaa · hh:mm, pie del PDF y sin Calibri', () => {
  const src = fs.readFileSync('js/presentacion-semanal.js', 'utf8');
  assert.match(src, /logo-cpf\.png/);
  assert.match(src, /Emitido \$\{fechaHoraCL\(new Date\(\)\)\}/);
  assert.match(src, /Documento de uso interno · confidencial/);
  assert.doesNotMatch(src, /Calibri|toLocaleString|'CPF Ingeniería Ltda'|'Mina Los Colorados'/);
  assert.match(src, /nombreArchivoPdf\('Reporte-semanal'/);
});
