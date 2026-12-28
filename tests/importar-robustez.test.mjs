// ============================================================================
// importar-robustez.test.mjs — Verifica que los importadores de Excel/CSV
// no descarten datos reales ni aborten antes de tiempo con avisos informativos.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { detectarTipoExcel, resumirContenidoLibro } from '../js/importar-detector.js';
import { filasCiclosDesdeLibro } from '../js/ciclos-import-core.js';

test('ciclos-import-core: normaliza MH-2705, MH 2705 y descripción; acepta hojas SEM y PMS', () => {
  const parsed = {
    sheetNames: ['SEM 51', 'PMS52-2026'],
    sheets: {
      'SEM 51': [
        ['Equipo', 'OM', 'Actividad', 'Fecha Ejecución', 'Realizado'],
        ['MH-2705', '4001', 'VIB', '15-12-2026', '1'],
        ['MH 2706', '4002', 'ACE', '15-12-2026', '1']
      ],
      'PMS52-2026': [
        ['Equipo', 'OM', 'Actividad', 'Fecha Ejecución', 'Realizado'],
        ['MH2707 - CHANCADOR', '4003', 'VIB', '22-12-2026', '1']
      ]
    }
  };
  const { items, skippedNonMh } = filasCiclosDesdeLibro(parsed, {});
  assert.equal(skippedNonMh, 0);
  assert.equal(items.length, 3);
  assert.deepEqual(items.map((x) => x.registro.e), ['MH2705', 'MH2706', 'MH2707']);
  assert.deepEqual(items.map((x) => x.registro.s), ['51', '51', '52']);
});

test('ciclos-import-core: si la hoja numérica está vacía, busca datos en las demás hojas', () => {
  const parsed = {
    sheetNames: ['51', 'Planilla'],
    sheets: {
      '51': [['Resumen vacío']],
      'Planilla': [
        ['Equipo', 'OM', 'Fecha Ejecución', 'Realizado'],
        ['MH2705', '5001', '15-12-2026', '1']
      ]
    }
  };
  const { items } = filasCiclosDesdeLibro(parsed, {});
  assert.equal(items.length, 1);
  assert.equal(items[0].registro.e, 'MH2705');
});

test('importar-detector: reconoce hojas SEM, FECHA DE MUESTREO y encabezados después de fila 40', () => {
  const relleno = Array.from({ length: 45 }, () => ['Portada']);
  const rCiclos = detectarTipoExcel({
    sheetNames: ['SEM 50', 'SEM 51'],
    sheets: {
      'SEM 50': [...relleno, ['Equipo', 'OM', 'Fecha Ejecución'], ['MH2705', '4001', '10-12-2026']],
      'SEM 51': [['Equipo', 'OM']]
    }
  });
  assert.equal(rCiclos.modulo, 'ciclos');

  const rAceite = detectarTipoExcel({
    sheetNames: ['RE2705'],
    sheets: {
      RE2705: [['Informe laboratorio'], ['FECHA DE MUESTREO', '10-12-2026'], ['Fierro (Fe)', 25]]
    }
  });
  assert.equal(rAceite.modulo, 'aceite');

  const res = resumirContenidoLibro({
    sheetNames: ['Portada', 'Datos'],
    sheets: {
      Portada: [['Reporte semanal']],
      Datos: [['Col A', 'Col B', 'Col C'], ['1', '2', '3']]
    },
    sheetRowCounts: { Portada: 0, Datos: 120 }
  });
  assert.equal(res.totalFilasEstimadas, 120);
  const hojaDatos = res.hojas.find((h) => h.nombre === 'Datos');
  assert.ok(hojaDatos);
  assert.deepEqual(hojaDatos.encabezados, ['Col A', 'Col B', 'Col C']);
});

test('mediciones-tag.js: acepta archivos .xlsm como Excel (no los lee como texto CSV)', () => {
  const src = fs.readFileSync('js/mediciones-tag.js', 'utf8');
  assert.ok((src.match(/\\.\(xlsx\|xls\|xlsm\)\$/g) || []).length >= 2 || (src.match(/\.\(xlsx\|xls\|xlsm\)\$/g) || []).length >= 2);
  assert.doesNotMatch(src, /\\.\(xlsx\|xls\)\$\/i/);
});

test('hallazgos.js, control-sap.js y dynamox.js seleccionan mejor hoja y no asumen solo la primera', () => {
  const h = fs.readFileSync('js/hallazgos.js', 'utf8');
  assert.match(h, /const normHdr =/);
  assert.match(h, /for \(const sName of wb\.SheetNames \|\| \[\]\)/);

  const sap = fs.readFileSync('js/control-sap.js', 'utf8');
  assert.match(sap, /function seleccionarMejorHojaSap\(parsed\)/);
  assert.match(sap, /const \{ sheetName, matrix \} = seleccionarMejorHojaSap\(parsed\)/);

  const dyn = fs.readFileSync('js/dynamox.js', 'utf8');
  assert.match(dyn, /function seleccionarMejorHojaDynamox\(workbook\)/);
  assert.match(dyn, /const \{ sheetName, matrix \} = seleccionarMejorHojaDynamox\(workbook\)/);
});

test('analisis-aceite.js: acepta FECHA DE MUESTREO y fechas con hora', () => {
  const src = fs.readFileSync('js/analisis-aceite.js', 'utf8');
  assert.match(src, /MUESTRA\|MUESTREO\|TOMA/);
  assert.match(src, /todosYaImportados/);
});

test('importar-cola.js: no aborta por el aviso informativo "se usó la fecha programada"', () => {
  const src = fs.readFileSync('js/importar-cola.js', 'utf8');
  assert.match(src, /se us\[oó\] la fecha programada/);
  assert.match(src, /auth-pending/);
  assert.match(src, /d\.sinCambios/);
});

test('importar.js: calcula filas reales desde !ref y detecta delimitador CSV (;)', () => {
  const src = fs.readFileSync('js/importar.js', 'utf8');
  assert.match(src, /decode_range\(refStr\)/);
  assert.match(src, /function detectarDelimitadorCsv/);
  assert.match(src, /impModuloRapido/);
  assert.match(src, /\?mh=\$\{encodeURIComponent/);
});

test('analisis-aceite.js: refresca caché IndexedDB, fusiona variables, evita años como MH y auto-abre equipo', () => {
  const src = fs.readFileSync('js/analisis-aceite.js', 'utf8');
  assert.match(src, /guardarInstantanea\('rtdb_aceite_historico_v1', fresh\)/);
  assert.match(src, /await window\.__monconRefrescarHistoricoAceite\(\)/);
  assert.match(src, /esAnioOFechaAceite/);
  assert.match(src, /moncon_ultimo_import_aceite/);
  assert.match(src, /const remapNuevo = \{\}/);
  assert.doesNotMatch(src, /maxDate < '2026-01-01'/);
  assert.match(src, /const sinCambiosV2 = /);
});

test('mediciones-tag.js: evita años como MH2026, auto-abre equipo y lista equipos cargados', () => {
  const src = fs.readFileSync('js/mediciones-tag.js', 'utf8');
  assert.match(src, /function esNumeroAnioOFechaTag/);
  assert.match(src, /soloExplicito: true/);
  assert.match(src, /moncon_ultimo_import_mediciones/);
  assert.match(src, /mtEquiposCargadosWrap/);
  assert.match(src, /clavesDelNodo\(NODE_TAG\)/);
});

test('ciclos-import-core: MH en otra columna, separador _, encabezado >40, sin OM y respaldo Consolidado', () => {
  const relleno = Array.from({ length: 45 }, () => ['Portada']);
  const parsed = {
    sheetNames: ['51'],
    sheets: {
      '51': [
        ...relleno,
        ['Equipo', 'TAG', 'Fecha Ejecución', 'Actividad', 'Realizado'],
        ['CHANCADOR PRIMARIO', 'A54-MH_2705', '15-12-2026', 'VIB', '1']
      ]
    }
  };
  const r = filasCiclosDesdeLibro(parsed, {});
  assert.equal(r.hojasConEncabezado, 1);
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].registro.e, 'MH2705');
  assert.equal(r.items[0].registro.fe, '2026-12-15');

  const conResumen = filasCiclosDesdeLibro({
    sheetNames: ['51', 'Consolidado'],
    sheets: {
      '51': [['Sin datos']],
      'Consolidado': [
        ['Semana', 'Equipo', 'Orden SAP', 'Fecha Ejecución', 'Realizado'],
        ['PMS52-2026', 'MH2708', '4099', '22-12-2026', '1']
      ]
    }
  }, {});
  assert.equal(conResumen.items.length, 1);
  assert.equal(conResumen.items[0].registro.e, 'MH2708');
  assert.equal(conResumen.items[0].registro.s, '52');
  assert.equal(conResumen.items[0].registro.om, '4099');
});

test('importar.js: whitespace-normal evita que el error de estado se solape sobre los botones', () => {
  const src = fs.readFileSync('js/importar.js', 'utf8');
  assert.match(src, /tdNombre\.className = 'py-2\.5 pr-3 max-w-xs whitespace-normal wrap-break-word'/);
  assert.match(src, /tdMot\.className = 'py-2\.5 pr-3 max-w-xs whitespace-normal wrap-break-word/);
  assert.match(src, /tdEst\.className = 'py-2 pr-3 min-w-\[180px\] max-w-xs whitespace-normal'/);
  assert.match(src, /if \(a\.estadoTipo === 'error'\) det\.open = true;/);
});
