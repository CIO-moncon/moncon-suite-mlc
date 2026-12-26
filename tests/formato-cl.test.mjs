// Formato común de reportes: fechas dd-mm-aaaa, coma decimal, % y 's/i' para NaN.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fechaCL, fechaHoraCL, fechaArchivo, fechaRef, numCL, pctCL, conUnidad, usdCL, textoCL } from '../js/formato-cl.js';
import { stampOf, celdaPdf } from '../js/pdf-report.js';

test('fechaCL: ISO, dd-mm-aa, dd/mm/aaaa, Date y vacío', () => {
  assert.equal(fechaCL('2026-12-26'), '26-12-2026');
  assert.equal(fechaCL('26-12-26'), '26-12-2026');
  assert.equal(fechaCL('26/12/2026'), '26-12-2026');
  assert.equal(fechaCL('3.1.2026'), '03-01-2026');
  assert.equal(fechaCL(new Date(2026, 11, 26, 12)), '26-12-2026');
  assert.equal(fechaCL(''), 's/i');
  assert.equal(fechaCL(undefined, 'sin fecha'), 'sin fecha');
  // 02:30 UTC del 26 es todavía 25 en Chile.
  assert.equal(fechaCL('2026-12-26T02:30:00Z'), '25-12-2026');
});

test('fechaHoraCL / fechaArchivo / fechaRef', () => {
  assert.equal(fechaHoraCL(new Date('2026-12-26T17:42:00Z')), '26-12-2026 · 14:42');
  assert.equal(fechaArchivo('26-12-26'), '2026-12-26');
  assert.equal(fechaRef('2026-12-26'), '20261226');
});

test('numCL / pctCL / conUnidad / usdCL: coma decimal y s/i', () => {
  assert.equal(numCL(7.834, 2), '7,83');
  assert.equal(numCL(1234.5), '1.234,5');
  assert.equal(numCL(NaN), 's/i');
  assert.equal(numCL(undefined), 's/i');
  assert.equal(numCL('7.5'), '7,5');
  assert.equal(pctCL(87.234), '87,2%');
  assert.equal(pctCL(null), 's/i');
  assert.equal(conUnidad(78.4, '°C'), '78,4 °C');
  assert.equal(usdCL(1234567.4), 'USD 1.234.567');
  assert.equal(textoCL('7.83 mm/s el 2026-12-24'), '7,83 mm/s el 24-12-2026');
});

test('PDF: emisión en dd-mm-aaaa y celdas sin NaN', () => {
  const s = stampOf(new Date(2026, 11, 26, 14, 42));
  assert.equal(s.day, '26-12-2026');
  assert.equal(s.ref, '20261226');
  assert.equal(celdaPdf(NaN), 's/i');
  assert.equal(celdaPdf(Infinity), 's/i');
  assert.equal(celdaPdf('undefined'), 's/i');
  assert.equal(celdaPdf(87.5), '87,5');
  assert.equal(celdaPdf(undefined), '');
  assert.match(fs.readFileSync('js/pdf-report.js', 'utf8'), /Emitido \$\{now\.day\} · \$\{now\.time\}`, PAGE_W - M, PAGE_H - 6/);
});
