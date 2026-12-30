// ============================================================================
// tests/import-actualizaciones-reales.test.mjs
// Pruebas de regresión para la lectura e importación incremental de Excel
// reales de Mediciones por TAG (2730_(1).xlsx) y Análisis de Aceite
// (A54-2728_(1).xlsx).
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  extraerMhDeNombreArchivo,
  normalizarFechaFlexible,
  fechaOrdenIso,
  buscarFilaFechaMuestraAceite,
  buscarTablaVerticalAceite,
  fusionarComponenteAceite,
  fusionarMedicionTag
} from '../js/import-actualizacion-core.js';

test('extraerMhDeNombreArchivo: soporta guion bajo/paréntesis e ignora área y años', () => {
  assert.equal(extraerMhDeNombreArchivo('2730_(1).xlsx', { minDigitos: 3 }), 'MH2730');
  assert.equal(extraerMhDeNombreArchivo('A54-2728_(1).xlsx', { minDigitos: 4 }), 'MH2728');
  assert.equal(extraerMhDeNombreArchivo('A54-RE2728.xlsx', { minDigitos: 4 }), 'MH2728');
  assert.equal(extraerMhDeNombreArchivo('MH-2730_v2.xlsx', { soloExplicito: true }), 'MH2730');
  assert.equal(extraerMhDeNombreArchivo('MH2730_(1).xlsx', { soloExplicito: true }), 'MH2730');
  assert.equal(extraerMhDeNombreArchivo('2026-12-28_ruta.xlsx', { minDigitos: 3 }), '');
  assert.equal(extraerMhDeNombreArchivo('A100-2730.xlsx', { minDigitos: 3 }), 'MH2730');
});

test('normalizarFechaFlexible y fechaOrdenIso: fechas largas EN/ES, seriales y orden seguro', () => {
  assert.equal(normalizarFechaFlexible('Wednesday, December 16, 2026'), '2026-12-16');
  assert.equal(normalizarFechaFlexible('December 16, 2026'), '2026-12-16');
  assert.equal(normalizarFechaFlexible('miércoles, 16 de diciembre de 2026'), '2026-12-16');
  assert.equal(normalizarFechaFlexible(46372), '2026-12-16');
  assert.equal(normalizarFechaFlexible('46372'), '2026-12-16');
  assert.equal(normalizarFechaFlexible('19/12/2026'), '2026-12-19');
  assert.equal(normalizarFechaFlexible('8/19/2025'), '2025-08-19');
  assert.equal(normalizarFechaFlexible('8/6/2026'), '2026-06-08');
  assert.equal(normalizarFechaFlexible('EN BLANCO'), 'EN BLANCO');
  assert.equal(fechaOrdenIso('EN BLANCO'), '');

  const ordenadas = ['30-04-2026', '45600', '2026-12-16', 'EN BLANCO'].sort((a, b) => {
    const fa = fechaOrdenIso(a);
    const fb = fechaOrdenIso(b);
    if (fa && fb && fa !== fb) return fb.localeCompare(fa);
    if (fb && !fa) return 1;
    if (fa && !fb) return -1;
    return String(b).localeCompare(String(a));
  });
  assert.equal(ordenadas[0], '2026-12-16');
  assert.equal(ordenadas[ordenadas.length - 1], 'EN BLANCO');
});

test('buscarFilaFechaMuestraAceite: ignora E8 superior y elige A11 real en RE2728 y SL2728', () => {
  // Grilla fiel a A54-RE2728 (E8 tiene fecha fija 41136; A11 tiene las muestras hasta 19/12/2026)
  const gridRe = Array.from({ length: 18 }, () => []);
  gridRe[3] = ['EMPRESA - FAENA', 'CAP', '', '', 'IDENTIFICACIÓN MUESTRA', '', 'RE2728'];
  gridRe[7] = ['TAG COMPONENTE', '2728', '', '', 'FECHA MUESTRA', '', 41136];
  gridRe[10] = ['FECHA MUESTRA', '', 41136, 46044, 46091, 46240, 46375];
  gridRe[11] = ['MUESTRA N°', '', 8751, 5854, 446, 4950, 2177];
  gridRe[12] = ['HORAS DEL ACEITE', '', '?', 'Sin Reg', 'Sin Reg', 'Sin Reg', 'Sin Reg'];
  gridRe[13] = ['HOROMETRO COMPONENTE', '', 'SIN REG*', 'Sin Reg', 'Sin Reg', 'Sin Reg', 'Sin Reg'];
  gridRe[14] = ['HORAS DEL EQUIPO', '', 'SIN REG', 'Sin Reg', 'Sin Reg', 'Sin Reg', 'Sin Reg'];
  gridRe[15] = ['Nª DE AVISO SAP'];
  gridRe[16] = ['CONDICION DEL LUBRICANTE'];

  const uRe = buscarFilaFechaMuestraAceite(gridRe);
  assert.ok(uRe);
  assert.equal(uRe.fechaRowIdx, 10);
  assert.equal(uRe.labelColIdx, 0);
  assert.equal(uRe.sampleCols.length, 5);
  assert.equal(uRe.sampleCols[uRe.sampleCols.length - 1].fecha, '2026-12-19');

  // Grilla fiel a A54-SL2728 (E8 vacío; A11 tiene una sola muestra 45777)
  const gridSl = Array.from({ length: 18 }, () => []);
  gridSl[7] = ['TAG COMPONENTE', '2728', '', '', 'FECHA MUESTRA', '', ''];
  gridSl[10] = ['FECHA MUESTRA', '', 45777];
  gridSl[11] = ['MUESTRA N°', '', 4715];
  gridSl[12] = ['HORAS DEL ACEITE', '', 'SIN REG'];
  gridSl[13] = ['HOROMETRO COMPONENTE'];
  const uSl = buscarFilaFechaMuestraAceite(gridSl);
  assert.ok(uSl);
  assert.equal(uSl.fechaRowIdx, 10);
  assert.equal(uSl.sampleCols.length, 1);
  assert.equal(uSl.sampleCols[0].fecha, '2025-04-30');
});

test('fusionarComponenteAceite: agrega 2026-12-19, completa existentes sin borrar notas y remapea variables', () => {
  const actual = {
    id: 'RE2728',
    meta: { idMuestra: 'RE2728', litros: '44' },
    variables: [
      { key: 'v0', group: 'Desgaste PPM', name: 'Fierro (Fe)', sublabel: '', limit: '100', base: '' },
      { key: 'v1', group: 'Contaminación PPM', name: 'Silicio (Si)', sublabel: '', limit: '25', base: '' }
    ],
    samples: [
      {
        id: 'S-0',
        fecha: '2026-06-08',
        muestraNro: '',
        avisoSap: '1500001',
        diagOverride: 'alerta',
        diagAnalysis: 'Nota manual del analista',
        esLineaBase: true,
        values: { v0: '18', v1: '' }
      }
    ]
  };
  const entrante = {
    id: 'RE2728',
    meta: { idMuestra: 'RE2728', litros: '', area: 'AREA 54 PLANTA' },
    variables: [
      { key: 'v0', group: 'Desgaste PPM', name: 'Fierro (Fe)', sublabel: '', limit: '100', base: '' },
      { key: 'v1', group: 'Viscosidad', name: 'Viscosidad (cSt) @100°C', sublabel: '', limit: '', base: '' },
      { key: 'v2', group: 'Contaminación PPM', name: 'Silicio (Si)', sublabel: '', limit: '25', base: '' }
    ],
    samples: [
      {
        id: 'S-new-0',
        fecha: '2026-06-08',
        muestraNro: '4950',
        avisoSap: '',
        values: { v0: '18', v1: '26.5', v2: '12' }
      },
      {
        id: 'S-new-1',
        fecha: '2026-12-19',
        muestraNro: '2177',
        avisoSap: '',
        values: { v0: '22', v1: '27.28', v2: '14' }
      }
    ]
  };

  const res = fusionarComponenteAceite(actual, entrante);
  assert.equal(res.cambio, true);
  assert.equal(res.nuevas, 1);
  assert.equal(res.actualizadas, 1);
  assert.equal(res.componente.meta.litros, '44');
  assert.equal(res.componente.meta.area, 'AREA 54 PLANTA');
  assert.equal(res.componente.variables.length, 3);
  assert.equal(res.componente.samples.length, 2);

  const sJun = res.componente.samples[0];
  assert.equal(sJun.muestraNro, '4950');
  assert.equal(sJun.avisoSap, '1500001');
  assert.equal(sJun.diagOverride, 'alerta');
  assert.equal(sJun.diagAnalysis, 'Nota manual del analista');
  assert.equal(sJun.esLineaBase, true);
  assert.equal(sJun.values.v1, '12'); // Silicio remapeado a v1

  const sDic = res.componente.samples[1];
  assert.equal(sDic.fecha, '2026-12-19');
  assert.equal(sDic.muestraNro, '2177');
  assert.equal(sDic.values.v0, '22');
  assert.equal(sDic.values.v1, '14');
});

test('fusionarMedicionTag: actualiza S/M → número y nunca pisa número real con S/M o vacío', () => {
  const actual = {
    id: 'IMP_MH2730_2026-12-16_SIN-OM_abc',
    equipo: 'MH2730',
    fecha: '2026-12-16',
    medidoPor: '',
    sections: [
      {
        id: 'sec-0',
        title: 'Pulleys',
        columns: [
          { key: 'c5', group: '', label: 'Elemento', type: 'text' },
          { key: 'c6', group: 'L/D', label: 'mm/s (RMS)', type: 'vib' },
          { key: 'c7', group: 'L/D', label: '°Celcius', type: 'temp' }
        ],
        rows: [
          { c5: 'Contrapeso', c6: 'S/M', c7: '43.2' },
          { c5: 'Cola', c6: '0.45', c7: '35.5' }
        ]
      }
    ]
  };
  const entrante = {
    equipo: 'MH2730',
    fecha: '2026-12-16',
    medidoPor: 'Felipe Arancibia',
    sections: [
      {
        id: 'sec-0',
        title: 'Pulleys',
        columns: [
          { key: 'c5', group: '', label: 'Elemento', type: 'text' },
          { key: 'c6', group: 'L/D', label: 'mm/s (RMS)', type: 'vib' },
          { key: 'c7', group: 'L/D', label: '°Celcius', type: 'temp' }
        ],
        rows: [
          { c5: 'Contrapeso', c6: '0.80', c7: 'S/M' },
          { c5: 'Cola', c6: '', c7: '35.5' }
        ]
      },
      {
        id: 'sec-1',
        title: 'Motor Lado A',
        columns: [{ key: 'c2', group: '', label: 'Punto', type: 'text' }, { key: 'c5', group: '', label: 'Temp', type: 'temp' }],
        rows: [{ c2: 'M1H', c5: '31.2' }]
      }
    ]
  };

  const res = fusionarMedicionTag(actual, entrante);
  assert.equal(res.cambio, true);
  assert.equal(res.registro.medidoPor, 'Felipe Arancibia');
  assert.equal(res.registro.sections[0].rows[0].c6, '0.80');
  assert.equal(res.registro.sections[0].rows[0].c7, '43.2');
  assert.equal(res.registro.sections[0].rows[1].c6, '0.45');
  assert.equal(res.registro.sections.length, 2);
});

test('cableado en analisis-aceite.js, mediciones-tag.js y analisis-aceite-secciones.tsx', () => {
  const aceite = fs.readFileSync('js/analisis-aceite.js', 'utf8');
  assert.match(aceite, /buscarFilaFechaMuestraAceite\(grid, normalizeExcelDate\)/);
  assert.match(aceite, /fusionarComponenteAceite\(actual, c\)/);
  assert.match(aceite, /fichaEstaAlDia\(mh, imported\)/);
  assert.match(aceite, /HOR\[OÓ\]METRO/);
  assert.match(aceite, /if \(!esEmbebidoImport\) await selectEquipo\(ultimo\.mh\)/);

  const uiAceite = fs.readFileSync('src/paginas/analisis-aceite-secciones.tsx', 'utf8');
  assert.match(uiAceite, /defaultValue="12m" id="oilWindowPreset"/);

  const tag = fs.readFileSync('js/mediciones-tag.js', 'utf8');
  assert.match(tag, /fusionarMedicionTag\(actual, paraGuardar\(b\)\)/);
  assert.match(tag, /fechaOrdenIso\(a\.fecha\)/);
  assert.match(tag, /l\\\/d\.\*\|l\\\/i\.\*/);
  assert.match(tag, /Cabeceras de 3 filas/);
  assert.match(tag, /prepararActualizacionesMediciones/);
  assert.match(tag, /cargarChipsEquiposCargados/);
});

test('buscarFilaFechaMuestraAceite: columnas >= F, fila > 45, etiquetas extendidas, merge vertical, gridFmt y respaldo estructural', () => {
  // 1) Etiqueta con ":" y "(DD/MM/AA)" en columna F (index 5) y fila 50
  const gColF = Array.from({ length: 56 }, () => []);
  gColF[50] = ['', '', '', '', '', 'FECHA DE LA MUESTRA (DD/MM/AA):', '06/10/2019', '18/10/2019'];
  gColF[51] = ['', '', '', '', '', 'MUESTRA N°', 101, 102];
  const rColF = buscarFilaFechaMuestraAceite(gColF);
  assert.ok(rColF);
  assert.equal(rColF.fechaRowIdx, 50);
  assert.equal(rColF.labelColIdx, 5);
  assert.deepEqual(rColF.sampleCols.map((s) => s.fecha), ['2019-10-06', '2019-10-18']);

  // 2) Celda combinada vertical (etiqueta en r, fechas en r + 1) y respaldo gridFmt
  const gMerge = Array.from({ length: 16 }, () => []);
  gMerge[10] = ['FECHA MUESTRA\u200b', '', '', ''];
  gMerge[11] = ['', '', null, null];
  gMerge[12] = ['MUESTRA N°', '', 1, 2];
  const gFmt = Array.from({ length: 16 }, () => []);
  gFmt[11] = ['', '', '06/10/2019', '1/5/20'];
  const rMerge = buscarFilaFechaMuestraAceite(gMerge, (v) => normalizarFechaFlexible(v), { gridFmt: gFmt });
  assert.ok(rMerge);
  assert.equal(rMerge.fechaRowIdx, 11);
  assert.equal(rMerge.sampleCols.length, 2);
  assert.equal(rMerge.sampleCols[0].fecha, '2019-10-06');

  // 3) Respaldo estructural sin etiqueta FECHA MUESTRA
  const gEst = [
    ['Resumen histórico'],
    ['', '', '2026-08-01', '2026-09-01'],
    ['Fierro (Fe)', '', 10, 14],
    ['Silicio (Si)', '', 5, 6],
    ['Viscosidad', '', 220, 218]
  ];
  const rEst = buscarFilaFechaMuestraAceite(gEst);
  assert.ok(rEst);
  assert.equal(rEst.fechaRowIdx, 1);
  assert.equal(rEst.labelColIdx, 0);
  assert.equal(rEst.sampleCols.length, 2);
});

test('buscarTablaVerticalAceite: detecta hojas verticales con columna FECHA MUESTRA y variables', () => {
  const gVert = [
    ['FECHA MUESTRA', 'Fierro (Fe)', 'Silicio (Si)', 'Viscosidad @40°C'],
    ['2026-09-10', 12, 6, 220],
    ['2026-10-12', 18, 8, 219]
  ];
  const rVert = buscarTablaVerticalAceite(gVert);
  assert.ok(rVert);
  assert.equal(rVert.headerRowIdx, 0);
  assert.equal(rVert.dateColIdx, 0);
  assert.equal(rVert.varCols.length, 3);
  assert.deepEqual(rVert.sampleRows.map((s) => s.fecha), ['2026-09-10', '2026-10-12']);
});

test('normalizarFechaFlexible: espacios, asteriscos, mes-año y excepción en parseDateCode', () => {
  assert.equal(normalizarFechaFlexible('06 / 10 / 2019'), '2019-10-06');
  assert.equal(normalizarFechaFlexible('06/10/2019*'), '2019-10-06');
  assert.equal(normalizarFechaFlexible('oct-19'), '2019-10-01');
  assert.equal(normalizarFechaFlexible('dic/2026'), '2026-12-01');
  assert.equal(normalizarFechaFlexible(46372, {
    parseDateCode: () => { throw new Error('fallo simulado'); }
  }), '2026-12-16');

  const aceite = fs.readFileSync('js/analisis-aceite.js', 'utf8');
  assert.match(aceite, /gridFmt/);
  assert.match(aceite, /buscarTablaVerticalAceite/);
  assert.match(aceite, /SH\|SL\|RF/);
});
