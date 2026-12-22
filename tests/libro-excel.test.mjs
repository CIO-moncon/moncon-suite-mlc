import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('libro-excel: sin Worker lee en el hilo principal con las mismas opciones', async () => {
  const llamadas = [];
  globalThis.XLSX = { read: (buf, op) => { llamadas.push(op); return { SheetNames: ['A'], Sheets: { A: {} } }; } };
  const { leerLibroExcel } = await import('../js/libro-excel.js');
  const wb = await leerLibroExcel(new ArrayBuffer(4), { cellDates: false });
  assert.deepEqual(wb.SheetNames, ['A']);
  assert.deepEqual(llamadas[0], { type: 'array', cellDates: false });
  delete globalThis.XLSX;
});

test('aceite y mediciones TAG leen el Excel en segundo plano', () => {
  for (const f of ['../js/analisis-aceite.js', '../js/mediciones-tag.js']) {
    const s = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.ok(!/window\.XLSX\.read\(buf/.test(s), f);
    assert.match(s, /await leerLibroExcel\(buf/);
  }
});
