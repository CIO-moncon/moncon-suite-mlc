// Libros con sistema de fechas 1904 (auditoría 26-12-2026, #12): Excel muestra 07-12-2026 y el serial guardado es 44901.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { pasarLibroFecha1904A1900, fechaExcelAIso } from '../js/fechas-excel.js';

const XLSXFalso = {
  SSF: { is_date: (z) => /[dmy]/i.test(String(z)) && !/0\.0/.test(String(z)) },
  read: () => libro1904(),
  utils: { sheet_to_json: (ws) => [[ws.A1.v], [ws.A2.v], [ws.A3.v]] }
};

function libro1904() {
  return {
    SheetNames: ['Hoja1'],
    Workbook: { WBProps: { date1904: true } },
    Sheets: { Hoja1: { '!ref': 'A1:A3', A1: { t: 's', v: 'Fecha' }, A2: { t: 'n', v: 44901, z: 'dd-mm-yyyy', w: '07-12-2026' }, A3: { t: 'n', v: 4001, z: 'General' } } }
  };
}

test('#12 pasarLibroFecha1904A1900 suma 1462 días solo a celdas con formato de fecha', () => {
  const wb = libro1904();
  assert.equal(pasarLibroFecha1904A1900(wb, XLSXFalso), true);
  assert.equal(fechaExcelAIso(wb.Sheets.Hoja1.A2.v), '2026-12-07');
  assert.equal(wb.Sheets.Hoja1.A3.v, 4001);
  assert.equal(pasarLibroFecha1904A1900(wb, XLSXFalso), false); // ya convertido
});

for (const archivo of ['js/workers/excel-import.worker.js', 'js/workers/libro-excel.worker.js']) {
  test(`#12 ${archivo} entrega seriales 1900 para un libro 1904`, async () => {
    const mensajes = [];
    const ctx = { XLSX: XLSXFalso, importScripts: () => {}, crypto: globalThis.crypto, Uint8Array, self: { postMessage: (m) => mensajes.push(m) } };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(archivo, 'utf8'), ctx);
    await ctx.self.onmessage({ data: { id: 1, buffer: new ArrayBuffer(4), raw: true } });
    const m = mensajes[0];
    assert.equal(m.ok, true, m.error);
    const valor = m.sheets ? m.sheets.Hoja1[1][0] : m.libro.Sheets.Hoja1.A2.v;
    assert.equal(fechaExcelAIso(valor), '2026-12-07');
    const om = m.sheets ? m.sheets.Hoja1[2][0] : m.libro.Sheets.Hoja1.A3.v;
    assert.equal(om, 4001);
  });
}
