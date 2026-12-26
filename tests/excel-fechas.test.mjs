// Importación Excel/CSV: fechas y horas (auditoría 26-12-2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

process.env.TZ = 'America/Santiago';

const { fechaExcelAIso, fechaHoraExcelAIso, serialExcelAIsoHora, textoFechaAPartes, esFechaValida } = await import('../js/fechas-excel.js');
const { filasCiclosDesdeLibro } = await import('../js/ciclos-import-core.js');

test('#1 Ciclos: fechas del libro (raw:true) no invierten día y mes ni se pierden con hora o mes en texto', () => {
  const parsed = JSON.parse(fs.readFileSync('tests/fixtures/ciclos-fechas-raw.json', 'utf8'));
  const { items } = filasCiclosDesdeLibro(parsed, {});
  const fe = Object.fromEntries(items.map((i) => [i.registro.e, i.registro.fe]));
  assert.deepEqual(fe, { MH2705: '2026-12-07', MH2706: '2026-12-25', MH2707: '2026-03-04', MH2708: '2026-03-04' });
  assert.equal(items[0].registro.om, '4001');
  assert.equal(items[0].registro.r, 1);
  assert.match(items[0].llave, /^MH2705_2026-12-07_4001_/);
});

test('#1 Ciclos: texto dd-mm con hora, mes en texto y fecha imposible', () => {
  assert.equal(fechaExcelAIso('07-12-2026'), '2026-12-07');
  assert.equal(fechaExcelAIso('04/03/2026 10:30'), '2026-03-04');
  assert.equal(fechaExcelAIso('4-Mar-26'), '2026-03-04');
  assert.equal(fechaExcelAIso('04 dic 2026'), '2026-12-04');
  assert.equal(fechaExcelAIso('12/25/26'), '2026-12-25');
  assert.equal(fechaExcelAIso('31-02-2026'), '');
  assert.equal(fechaExcelAIso(46363), '2026-12-07');
  assert.equal(fechaExcelAIso('46363'), '2026-12-07');
  assert.equal(esFechaValida(2028, 2, 29), true);
  assert.equal(textoFechaAPartes('hola'), null);
  assert.equal(fechaHoraExcelAIso('04/03/2026 9:05 PM'), '2026-03-04T21:05:00');
  assert.equal(serialExcelAIsoHora(46085.4375), '2026-03-04T10:30:00');
});

test('#1 Ciclos lee el Excel con raw:true (no el texto formateado m/d/yy)', () => {
  const src = fs.readFileSync('js/ciclos.js', 'utf8');
  assert.match(src, /parsearExcelEnWorker\(file, \{ cellDates: false, raw: true \}\)/);
  assert.doesNotMatch(src, /raw: false \}\)/);
  assert.match(src, /filasCiclosDesdeLibro\(parsed/);
});

test('#4 Ciclos: celdas vacías y libro sin "Equipos Criticos" no pisan r, t, tp, m ni c', async () => {
  const { cambiosDeCandidata } = await import('../js/import-incremental-core.js');
  const parsed = {
    sheetNames: ['49'],
    sheets: { 49: [['Equipo', 'OM', 'Actividad', 'Turno', 'Tipo', 'Realizado', 'Fecha Progr.', 'Fecha Ejecución', 'Motivo no realizado'], ['MH2705', 4001, 'VIB', '', ' ', '', 46363, '', '']] }
  };
  const { items } = filasCiclosDesdeLibro(parsed, {});
  const it = items[0];
  // Fila nueva: completa con los valores por defecto.
  assert.equal(it.registro.t, 'D');
  assert.equal(it.registro.tp, 'Programada');
  assert.equal(it.registro.r, 0);
  assert.equal(it.registro.c, 0);
  // Registro existente: nada que cambiar.
  const guardado = { ...it.registro, r: 1, t: 'N', tp: 'Correctiva', c: 1, m: 'ok' };
  assert.deepEqual(cambiosDeCandidata(it, guardado), {});
  // Con dato explícito sí se actualiza.
  parsed.sheets[49][1][5] = 0;
  const [it2] = filasCiclosDesdeLibro(parsed, {}).items;
  assert.deepEqual(cambiosDeCandidata(it2, guardado), { r: 0 });
});

test('#6 Ciclos: encabezados en MAYÚSCULAS, sin tilde, NBSP, NFD u "O.M." se reconocen', async () => {
  const { detectarTipoExcel } = await import('../js/importar-detector.js');
  const variantes = [
    ['EQUIPO', 'OM', 'FECHA EJECUCIÓN', 'REALIZADO'],
    ['Equipo', 'OM', 'Fecha Ejecucion', 'Realizado'],
    ['Equipo', 'OM', 'Fecha  Ejecución', 'Realizado'],
    ['Equipo', 'OM', 'Fecha\u00a0Ejecución', 'Realizado'],
    ['Equipo', 'OM', 'Fecha Ejecución'.normalize('NFD'), 'Realizado'],
    ['Equipo', 'O.M.', 'Fecha Ejecución', 'Realizado']
  ];
  for (const h of variantes) {
    const rows = [h, ['MH2705', '4001', '09-12-2026', '1']];
    const parsed = { sheetNames: ['49', '50'], sheets: { 49: rows, 50: rows } };
    assert.equal(detectarTipoExcel(parsed).modulo, 'ciclos', JSON.stringify(h));
    const { items, avisos } = filasCiclosDesdeLibro(parsed, {});
    assert.equal(items[0].registro.fe, '2026-12-09', JSON.stringify(h));
    assert.equal(items[0].registro.r, 1);
    assert.deepEqual(avisos, []);
  }
});

test('#6 Ciclos: avisa cuando falta "Fecha Ejecución" o no hay encabezado', () => {
  const r1 = filasCiclosDesdeLibro({ sheetNames: ['49'], sheets: { 49: [['Equipo', 'OM', 'Fecha Progr.'], ['MH2705', 1, 46363]] } }, {});
  assert.equal(r1.items[0].registro.fechaIso, '2026-12-07');
  assert.match(r1.avisos[0], /Fecha Ejecución/);
  const r2 = filasCiclosDesdeLibro({ sheetNames: ['49'], sheets: { 49: [['Tag', 'Orden'], ['MH2705', 1]] } }, {});
  assert.equal(r2.items.length, 0);
  assert.match(r2.avisos[0], /Equipo/);
});

test('#11 normalizarFechaIso: fechas imposibles, serial y dd-mm ambiguo', async () => {
  const { normalizarFechaIso } = await import('../js/import-incremental-core.js');
  assert.equal(normalizarFechaIso('31-02-2026'), '');
  assert.equal(normalizarFechaIso('2026-02-30'), '');
  assert.equal(normalizarFechaIso(46363), '2026-12-07');
  assert.equal(normalizarFechaIso('46363'), '2026-12-07');
  assert.equal(normalizarFechaIso('07/12/2026'), '2026-12-07');
  assert.equal(normalizarFechaIso('12/25/2026'), '2026-12-25');
  assert.equal(normalizarFechaIso('2026-12-07 9:05'), '2026-12-07T09:05:00');
  assert.equal(normalizarFechaIso('SIN FECHA'), 'SIN FECHA');
});
