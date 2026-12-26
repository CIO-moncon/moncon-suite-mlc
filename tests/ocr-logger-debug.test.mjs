// ============================================================================
// ocr-logger-debug.test.mjs — B4 auditoría 2026-12-26: el OCR de pantallazos de
// WhatsApp (hallazgos.js) escribía en consola cada paso de Tesseract
// (`logger: m => console.log(m)`). Ahora solo en modo debug.
// ============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync('js/hallazgos.js', 'utf8');

test('Tesseract.recognize no registra progreso salvo en modo debug', () => {
  assert.ok(!/logger:\s*m\s*=>\s*console\.log\(m\)/.test(src), 'quitar el logger incondicional');
  const llamada = src.slice(src.indexOf('async function processWhatsappScreenshot'));
  assert.match(llamada, /const opcionesOcr = esModoDebugOcr\(\) \? \{ logger: [^}]+\} : \{\};/);
  assert.match(llamada, /Tesseract\.recognize\(file, 'spa', opcionesOcr\)/);
});

test('esModoDebugOcr: ?debug=1 o localStorage moncon_debug=1; si no, apagado', () => {
  const ini = src.indexOf('function esModoDebugOcr()');
  const fin = src.indexOf('\nasync function processWhatsappScreenshot', ini);
  const cuerpo = src.slice(ini, fin);
  const crear = (search, guardado) => new Function('location', 'localStorage', 'URLSearchParams',
    `${cuerpo}; return esModoDebugOcr();`)({ search }, { getItem: (k) => (k === 'moncon_debug' ? guardado : null) }, URLSearchParams);
  assert.equal(crear('', null), false);
  assert.equal(crear('?x=1', '0'), false);
  assert.equal(crear('?debug=1', null), true);
  assert.equal(crear('', '1'), true);
  const roto = new Function('location', 'localStorage', 'URLSearchParams', `${cuerpo}; return esModoDebugOcr();`)(
    { search: '' }, { getItem: () => { throw new Error('bloqueado'); } }, URLSearchParams);
  assert.equal(roto, false, 'si localStorage está bloqueado, sin debug');
});
