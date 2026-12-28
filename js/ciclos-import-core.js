// @ts-check
// ============================================================================
// ciclos-import-core.js — Lectura de la planilla semanal de Ciclos (PURO)
// ----------------------------------------------------------------------------
// Convierte las hojas que entrega el worker de Excel (matrices fila×columna,
// leídas con raw:true: las fechas llegan como serial) en los registros de
// ciclos_registros_v2. Antes vivía dentro de js/ciclos.js.
// No importa Firebase ni toca el DOM.
// ============================================================================

import { fechaExcelAIso } from './fechas-excel.js?v=2026-12-26by';
import { indiceColumnasCiclos } from './importar-detector.js?v=2026-12-28b';
import {
  llaveCiclos,
  normalizarFechaIso,
  construirResumenEquipoPatch
} from './import-incremental-core.js?v=2026-12-28c';

const HOJAS_OMITIDAS = new Set(['Consolidado', 'Apilar', 'Export SAP', 'Equipos Criticos', '16 prueba', '30 e']);
const RE_HOJA_SEMANA_CICLOS = /^(?:(?:sem(?:ana)?\.?|pms|s)\s*)?(\d{1,2})(?:-\d{4})?$/i;

/**
 * Normaliza variantes de código MH ("MH-2705", "MH 2705", "MH2705 - CHANCADOR") → "MH2705".
 * Si no coincide con el patrón MH, conserva el texto original para que esMhValido lo rechace.
 * @param {unknown} raw
 * @returns {string}
 */
function normalizarEquipoCiclos(raw) {
  const s = String(raw == null ? '' : raw).trim().toUpperCase();
  const m = s.match(/\bMH[\s-]*(\d{3,6}[A-Z]?)\b/);
  return m ? `MH${m[1]}` : s;
}

/**
 * Fecha de una celda de Ciclos → `YYYY-MM-DD` ('' si no es fecha).
 * Serial (raw:true), Date o texto dd-mm-aaaa (con o sin hora, mes en texto).
 */
export function fechaCeldaCiclos(val, opciones = {}) {
  return fechaExcelAIso(val, opciones);
}

/**
 * @param {{sheetNames:string[], sheets:Record<string, any[][]>, date1904?:boolean}} parsed
 * @param {object} [deps]
 * @param {(mh:string)=>boolean} [deps.esMhValido]  por defecto, la regla MH
 * @param {(mh:string, areaExcel:string)=>string} [deps.resolverArea]
 * @returns {{ items: Array<{llave:string, registro:object}>, resumenPorEquipo: object, skippedNonMh: number, avisos: string[] }}
 */
export function filasCiclosDesdeLibro(parsed, deps = {}) {
  const esMhValido = deps.esMhValido || ((mh) => /^MH\d{3,6}[A-Z]?$/.test(mh));
  const resolverArea = deps.resolverArea || ((_mh, area) => area);
  const opcionesFecha = { date1904: Boolean(parsed && parsed.date1904) };
  const sheets = (parsed && parsed.sheets) || {};
  const sheetNames = (parsed && parsed.sheetNames) || [];

  const critSet = new Set();
  const tieneHojaCriticos = Boolean(sheets['Equipos Criticos']);
  if (tieneHojaCriticos) {
    sheets['Equipos Criticos'].forEach((r) => {
      const val = String((r && r[0]) || '').trim().toUpperCase();
      if (esMhValido(val)) critSet.add(val);
    });
  }

  const targetSheets = sheetNames.filter((name) => RE_HOJA_SEMANA_CICLOS.test(String(name).trim()));
  const sheetsToParse = targetSheets.length > 0 ? targetSheets : sheetNames;
  const fallbackSheets = targetSheets.length > 0
    ? sheetNames.filter((name) => !targetSheets.includes(name) && !HOJAS_OMITIDAS.has(name))
    : [];

  const items = [];
  const resumenPorEquipo = {};
  const avisos = [];
  let skippedNonMh = 0;
  let hojasConEncabezado = 0;

  const procesarListaHojas = (listaHojas) => {
    for (const sheetName of listaHojas) {
      if (HOJAS_OMITIDAS.has(sheetName)) continue;
      const rows = sheets[sheetName] || [];

      let headerIdx = -1;
      let colIdx = {};
      for (let i = 0; i < Math.min(rows.length, 40); i++) {
        const idx = indiceColumnasCiclos(rows[i]);
        if (idx) {
          headerIdx = i;
          colIdx = idx;
          break;
        }
      }
      if (headerIdx === -1) continue;
      hojasConEncabezado += 1;
      if (colIdx.fechaEjec === undefined) {
        avisos.push(`La hoja "${sheetName}" no tiene la columna "Fecha Ejecución": se usó la fecha programada.`);
      }

      const mSem = String(sheetName).trim().match(RE_HOJA_SEMANA_CICLOS);
      const sem = (mSem ? mSem[1] : String(sheetName).trim()).padStart(2, '0');

      for (let i = headerIdx + 1; i < rows.length; i++) {
        const row = rows[i] || [];
        const eq = normalizarEquipoCiclos(row[colIdx.equipo]);
        if (!esMhValido(eq)) {
          if (eq) skippedNonMh++;
          continue;
        }

        const om = String(row[colIdx.om] == null ? '' : row[colIdx.om]).trim();
        const act = String(row[colIdx.actividad] || '').trim();
        const area = resolverArea(eq, String(row[colIdx.area] || '').trim());
        const celda = (nombre) => (colIdx[nombre] === undefined ? undefined : row[colIdx[nombre]]);
        const conDato = (v) => v !== undefined && v !== null && String(v).replace(/[\s\u00a0]/g, '') !== '';
        const turnoRaw = celda('turno');
        const tipoRaw = celda('tipo');
        const motRaw = celda('motivo');
        const realRaw = celda('realizado');
        const turno = conDato(turnoRaw) ? String(turnoRaw).trim() : 'D';
        const tipo = conDato(tipoRaw) ? String(tipoRaw).trim() : 'Programada';
        const mot = conDato(motRaw) ? String(motRaw).trim() : '';
        const realizado = (realRaw === true || realRaw === 1 || String(realRaw).trim().toLowerCase() === 'true' || String(realRaw).trim() === '1') ? 1 : 0;

        const fProgr = fechaCeldaCiclos(row[colIdx.fechaProg], opcionesFecha);
        const fEjec = fechaCeldaCiclos(row[colIdx.fechaEjec], opcionesFecha);
        const fechaIso = normalizarFechaIso(fEjec || fProgr).slice(0, 10);

        const rec = {
          s: sem,
          fp: fProgr,
          a: area,
          e: eq,
          om,
          ac: act,
          t: turno,
          tp: tipo,
          r: realizado,
          fe: fEjec,
          fechaIso,
          m: mot,
          c: critSet.has(eq) ? 1 : 0
        };

        // Registro existente: solo lo que trae la planilla. Una celda vacía (o una
        // planilla sin la hoja "Equipos Criticos") no pisa r, t, tp, m ni c con los
        // valores por defecto que sí lleva una fila nueva.
        const soloExcel = { ...rec };
        if (!conDato(turnoRaw)) delete soloExcel.t;
        if (!conDato(tipoRaw)) delete soloExcel.tp;
        if (!conDato(motRaw)) delete soloExcel.m;
        if (!conDato(realRaw)) delete soloExcel.r;
        if (!tieneHojaCriticos) delete soloExcel.c;

        // La llave sigue siendo MH + (fecha de ejecución o programada) + OM + actividad, igual
        // que las guardadas. Si la OM ya está guardada con su fecha PROGRAMADA (antes de
        // ejecutarse), esa llave se ofrece como alternativa y se actualiza ese registro.
        const llave = llaveCiclos(rec);
        const llaveProgramada = fEjec && fProgr && fEjec !== fProgr ? llaveCiclos({ ...rec, fechaIso: fProgr, fe: '' }) : '';
        items.push({
          llave,
          registro: rec,
          cambiosContra: () => soloExcel,
          ...(llaveProgramada && llaveProgramada !== llave ? { llavesAlternativas: [llaveProgramada] } : {})
        });

        if (realizado === 1 && fechaIso) {
          const prev = resumenPorEquipo[eq];
          if (!prev || fechaIso > (prev.ultimaMedicion || '')) {
            resumenPorEquipo[eq] = construirResumenEquipoPatch(eq, {
              ultimaMedicion: fechaIso,
              ultimaOm: om || undefined,
              estadoCiclo: 'DENTRO_CICLO'
            }, prev || {});
          }
        }
      }
    }
  };

  procesarListaHojas(sheetsToParse);
  // Si las hojas numéricas/semanales no arrojaron registros, intentar con las demás hojas no omitidas.
  if (items.length === 0 && fallbackSheets.length > 0) {
    procesarListaHojas(fallbackSheets);
  }

  if (!hojasConEncabezado && sheetsToParse.length) {
    avisos.push('Ninguna hoja tiene un encabezado con las columnas "Equipo" y "OM".');
  }
  return { items, resumenPorEquipo, skippedNonMh, avisos };
}
