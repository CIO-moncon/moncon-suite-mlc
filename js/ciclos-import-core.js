// ============================================================================
// ciclos-import-core.js — Lectura de la planilla semanal de Ciclos (PURO)
// ----------------------------------------------------------------------------
// Convierte las hojas que entrega el worker de Excel (matrices fila×columna,
// leídas con raw:true: las fechas llegan como serial) en los registros de
// ciclos_registros_v2. Antes vivía dentro de js/ciclos.js.
// No importa Firebase ni toca el DOM.
// ============================================================================

import { fechaExcelAIso } from './fechas-excel.js?v=2026-12-26ax';
import {
  llaveCiclos,
  normalizarFechaIso,
  construirResumenEquipoPatch
} from './import-incremental-core.js?v=2026-12-26ax';

const HOJAS_OMITIDAS = new Set(['Consolidado', 'Apilar', 'Export SAP', 'Equipos Criticos', '16 prueba', '30 e']);

/**
 * Fecha de una celda de Ciclos → `YYYY-MM-DD` ('' si no es fecha).
 * Serial (raw:true), Date o texto dd-mm-aaaa (con o sin hora, mes en texto).
 */
export function fechaCeldaCiclos(val, opciones = {}) {
  return fechaExcelAIso(val, opciones);
}

/**
 * @param {{sheetNames:string[], sheets:Record<string, any[][]>, date1904?:boolean}} parsed
 * @param {object} deps
 * @param {(mh:string)=>boolean} deps.esMhValido
 * @param {(mh:string, areaExcel:string)=>string} [deps.resolverArea]
 * @returns {{ items: Array<{llave:string, registro:object}>, resumenPorEquipo: object, skippedNonMh: number }}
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

  const targetSheets = sheetNames.filter((name) => /^\d{1,2}$/.test(String(name).trim()));
  const sheetsToParse = targetSheets.length > 0 ? targetSheets : sheetNames;

  const items = [];
  const resumenPorEquipo = {};
  let skippedNonMh = 0;

  for (const sheetName of sheetsToParse) {
    if (HOJAS_OMITIDAS.has(sheetName)) continue;
    const rows = sheets[sheetName] || [];

    let headerIdx = -1;
    const colIdx = {};
    for (let i = 0; i < Math.min(rows.length, 25); i++) {
      const rowStrs = (rows[i] || []).map((c) => String(c == null ? '' : c).trim());
      if (rowStrs.includes('Equipo') && rowStrs.includes('OM')) {
        headerIdx = i;
        rowStrs.forEach((h, idx) => { colIdx[h] = idx; });
        break;
      }
    }
    if (headerIdx === -1) continue;

    for (let i = headerIdx + 1; i < rows.length; i++) {
      const row = rows[i] || [];
      const eq = String(row[colIdx['Equipo']] || '').trim().toUpperCase();
      if (!esMhValido(eq)) {
        if (eq) skippedNonMh++;
        continue;
      }

      const om = String(row[colIdx['OM']] == null ? '' : row[colIdx['OM']]).trim();
      const act = String(row[colIdx['Actividad']] || '').trim();
      const area = resolverArea(eq, String(row[colIdx['Area']] || '').trim());
      const celda = (nombre) => (colIdx[nombre] === undefined ? undefined : row[colIdx[nombre]]);
      const conDato = (v) => v !== undefined && v !== null && String(v).replace(/[\s\u00a0]/g, '') !== '';
      const turnoRaw = celda('Turno');
      const tipoRaw = celda('Tipo');
      const motRaw = celda('Motivo no realizado');
      const realRaw = celda('Realizado');
      const turno = conDato(turnoRaw) ? String(turnoRaw).trim() : 'D';
      const tipo = conDato(tipoRaw) ? String(tipoRaw).trim() : 'Programada';
      const mot = conDato(motRaw) ? String(motRaw).trim() : '';
      const realizado = (realRaw === true || realRaw === 1 || String(realRaw).trim().toLowerCase() === 'true' || String(realRaw).trim() === '1') ? 1 : 0;

      const fProgr = fechaCeldaCiclos(row[colIdx['Fecha Progr.']], opcionesFecha);
      const fEjec = fechaCeldaCiclos(row[colIdx['Fecha Ejecución']], opcionesFecha);
      const sem = String(sheetName).trim().padStart(2, '0');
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

      items.push({ llave: llaveCiclos(rec), registro: rec, cambiosContra: () => soloExcel });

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

  return { items, resumenPorEquipo, skippedNonMh };
}
