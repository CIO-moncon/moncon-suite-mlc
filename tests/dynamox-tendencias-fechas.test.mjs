// CSV de tendencias Dynamox: formatos de fecha (auditoría 26-12-2026, #8).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fechaCsv, leerCsvTendencia } from '../js/dynamox-tendencias-core.js';

test('#8 fechaCsv: día de la semana, AM/PM, hora de 1 dígito y sufijo (UTC-03:00)', () => {
  assert.deepEqual(fechaCsv('Tue 2024-12-31 9:00 PM (UTC-03:00)'), { dia: '2024-12-31', iso: '2024-12-31T21:00:00' });
  assert.deepEqual(fechaCsv('2025-01-01 9:05:17'), { dia: '2025-01-01', iso: '2025-01-01T09:05:17' });
  assert.deepEqual(fechaCsv('01/07/2025 9:30 PM'), { dia: '2025-07-01', iso: '2025-07-01T21:30:00' });
  assert.deepEqual(fechaCsv('2025-01-01 00:00:17'), { dia: '2025-01-01', iso: '2025-01-01T00:00:17' });
  assert.deepEqual(fechaCsv('12:00 AM'), null);
  assert.equal(fechaCsv('2025-02-30 10:00'), null);
});

test('#8 fechaCsv: el epoch toma el día de Chile, no el UTC', () => {
  // 1735781400000 = 2025-01-02T01:30Z = 01-ene 22:30 en Chile (verano, UTC-3)
  assert.deepEqual(fechaCsv('1735781400000'), { dia: '2025-01-01', iso: '2025-01-01T22:30:00' });
});

test('#8 un CSV completo en formato "Tue … PM (UTC-03:00)" se lee entero', () => {
  const csv = '"DateTime","Horizontal (X)","Axial (Y)","Vertical (Z)"\n"Tue 2024-12-31 9:00 PM (UTC-03:00)","1.2","0.8","1.5"\n"Wed 2025-01-01 10:15 AM (UTC-03:00)","1.3","0.9","1.4"\n';
  const r = leerCsvTendencia(csv);
  assert.equal(r.tipo, 'tendencia');
  assert.equal(r.descartadas, 0);
  assert.deepEqual(r.filas.map((f) => f.iso), ['2024-12-31T21:00:00', '2025-01-01T10:15:00']);
});
