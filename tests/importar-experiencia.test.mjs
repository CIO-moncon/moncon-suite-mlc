// ============================================================================
// tests/importar-experiencia.test.mjs
// Verifica correcciones funcionales del módulo de importación (Dynamox en cola
// embebida, cancelación de mapeo, SHA-256 repetido no-error, detector TAG sin
// pulleys y aceite CAP alta confianza, dark mode en tendencias y UX de importar).
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { detectarTipoExcel } from '../js/importar-detector.js';

const leer = (p) => fs.readFileSync(p, 'utf8');

test('importar-detector: reconoce Mediciones TAG solo Motor/Reductor sin tabla de pulleys', () => {
  const r = detectarTipoExcel({
    sheetNames: ['19-11-2026'],
    sheets: {
      '19-11-2026': [
        ['REGISTROS VIBRACIONES'],
        ['Componente', 'Punto', 'Valor Global mm/s', 'Temperatura °Celsius', 'AVISO SAP', 'Observaciones'],
        ['Motor Lado A', 'M1H', 1.4, 38.2, '', 'Normal']
      ]
    }
  });
  assert.equal(r.modulo, 'mediciones');
  assert.ok(r.puntajes.mediciones >= 5);
});

test('importar-detector: hoja única de aceite formato CAP alcanza confianza alta', () => {
  const r = detectarTipoExcel({
    sheetNames: ['A54-RE2728'],
    sheets: {
      'A54-RE2728': [
        ['IDENTIFICACIÓN MUESTRA', 'RE2728'],
        ['FECHA MUESTRA', '15/08/2012', '19/12/2026'],
        ['MUESTRA N°', '8751', '2177'],
        ['HOROMETRO COMPONENTE', '58335', 'Sin Reg'],
        ['Fierro (Fe)', '12', '22'],
        ['Silicio (Si)', '8', '14']
      ]
    }
  });
  assert.equal(r.modulo, 'aceite');
  assert.equal(r.confianza, 'alta');
});

test('importar-cola.js: activa seguimiento genérico para dynamox, cancela mapeo sin confirmar y no marca duplicado como error', () => {
  const src = leer('js/importar-cola.js');
  assert.match(src, /const MODULOS_CON_PROGRESO = new Set\(\['aceite', 'mediciones'\]\)/);
  assert.match(src, /if \(!MODULOS_CON_PROGRESO\.has\(modulo\)\)/);
  assert.match(src, /fasesGenericas\.mapeoCerrado/);
  assert.match(src, /btnConfirmImport, #btnConfirmPackImport/);
  assert.match(src, /if \(\/ya fue importado\/i\.test\(texto\)\)/);
  assert.match(src, /document\.removeEventListener\('click', marcarConfirmacionMapeo, true\)/);
});

test('importar-tendencias.js: usa clases Tremor con soporte claro/oscuro (sin slate-* fijos)', () => {
  const src = leer('js/importar-tendencias.js');
  assert.match(src, /dark:border-gray-800/);
  assert.match(src, /dark:text-gray-50/);
  assert.match(src, /dark:bg-gray-950/);
  assert.doesNotMatch(src, /border-slate-|text-slate-/);
});

test('importar.js: drag sin parpadeo, prevención drop global, chip MH, totalPasos, limpieza de lote y colecciones correctas', () => {
  const src = leer('js/importar.js');
  assert.match(src, /CONFIG_PLANTA\.firebase && CONFIG_PLANTA\.firebase\.colecciones/);
  assert.match(src, /window\.addEventListener\('drop', \(e\) => e\.preventDefault\(\)\)/);
  assert.match(src, /let dragDepth = 0;/);
  assert.match(src, /¡Suelta tus archivos aquí!/);
  assert.match(src, /extraerMhDeNombreArchivo/);
  assert.match(src, /const totalPasos = /);
  assert.match(src, /if \(idsPaso\.has\(it\.id\)\) await quitarDeCola\(it\.id\)/);
  assert.match(src, /impLimpiarListos/);
  assert.match(src, /dark:bg-gray-950/);
});

test('import-ui.js: soporte tecla Escape, foco inicial y chips de equipos afectados', () => {
  const src = leer('js/import-ui.js');
  assert.match(src, /role', 'dialog'/);
  assert.match(src, /e\.key === 'Escape'/);
  assert.match(src, /Equipos afectados:/);
  assert.match(src, /foco\.focus\(\)/);
});
