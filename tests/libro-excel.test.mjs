import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('libro-excel: sin Worker lee en el hilo principal con las mismas opciones', async () => {
  const llamadas = [];
  globalThis.XLSX = { read: (buf, op) => { llamadas.push(op); return { SheetNames: ['A'], Sheets: { A: {} } }; } };
  const { leerLibroExcel } = await import('../js/libro-excel.js');
  const wb = await leerLibroExcel(new ArrayBuffer(4), { cellDates: false });
  assert.deepEqual(wb.SheetNames, ['A']);
  assert.deepEqual(llamadas[0], { type: 'array', cellNF: true, cellDates: false });
  delete globalThis.XLSX;
});

test('aceite y mediciones TAG leen el Excel en segundo plano', () => {
  for (const f of ['../js/analisis-aceite.js', '../js/mediciones-tag.js']) {
    const s = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.ok(!/window\.XLSX\.read\(buf/.test(s), f);
    assert.match(s, /await leerLibroExcel\(buf/);
  }
});

test('libro-excel: con Worker acepta Uint8Array y transfiere un ArrayBuffer', async () => {
  const enviados = [];
  globalThis.Worker = class {
    postMessage(msg, transfer) {
      enviados.push({ msg, transfer });
      setTimeout(() => this.onmessage({ data: { id: msg.id, ok: true, libro: { SheetNames: ['W'], Sheets: {} } } }), 0);
    }
    terminate() {}
  };
  const { leerLibroExcel } = await import('../js/libro-excel.js?w=1');
  const vista = new Uint8Array([1, 2, 3, 4, 5]).subarray(1, 4);
  const wb = await leerLibroExcel(vista, { cellDates: true });
  assert.deepEqual(wb.SheetNames, ['W']);
  assert.ok(enviados[0].msg.buffer instanceof ArrayBuffer);
  assert.equal(enviados[0].msg.buffer.byteLength, 3);
  assert.equal(vista.length, 3, 'la vista original sigue usable');
  delete globalThis.Worker;
});

test('Dynamox, Hallazgos e Importar no congelan la página al leer o avanzar', () => {
  const dx = readFileSync(new URL('../js/dynamox.js', import.meta.url), 'utf8');
  assert.ok(!/window\.XLSX\.read\(/.test(dx));
  assert.equal((dx.match(/await leerLibroExcel\(buffer/g) || []).length, 2);
  const ha = readFileSync(new URL('../js/hallazgos.js', import.meta.url), 'utf8');
  assert.ok(!/=\s*XLSX\.read\(data/.test(ha));
  assert.match(ha, /await leerLibroExcel\(e\.target\.result/);
  const im = readFileSync(new URL('../js/importar.js', import.meta.url), 'utf8');
  assert.match(im, /realLocal = Math\.max\(realLocal, local\)/, 'la barra nunca retrocede');
  assert.match(im, /0\.25 \+ f \* 0\.75/, 'avance del módulo en el tramo 25–100 %');
  assert.match(im, /clearInterval\(relojAvance\)/);
});
