// Texto del PDF: tildes y ñ siempre legibles (también si llegan en NFD) y sin "?" por emojis.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizePdfText } from '../js/pdf-report.js';

test('PDF: ñ y tildes descompuestas (NFD) se recomponen en vez de salir "Pin?o?n"', () => {
  assert.equal(sanitizePdfText('Piñón'.normalize('NFD')), 'Piñón');
  assert.equal(sanitizePdfText('Desalineación detectada'.normalize('NFD')), 'Desalineación detectada');
  assert.equal(sanitizePdfText('Ñuñoa · 78,4 °C'), 'Ñuñoa · 78,4 °C');
});

test('PDF: emojis y caracteres sin glifo se omiten (nunca "?")', () => {
  const s = sanitizePdfText('🔴 Crítico ⚠️ revisar con láser ✅ 🛠️ 中');
  assert.doesNotMatch(s, /\?/);
  assert.match(s, /Crítico/);
  assert.match(s, /láser/);
  assert.equal(sanitizePdfText('7,8\u202fmm/s'), '7,8 mm/s');
  assert.equal(sanitizePdfText('¿Cuándo?'), '¿Cuándo?');
});
