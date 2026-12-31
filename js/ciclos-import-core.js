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
import { indiceColumnasCiclos, CICLOS_ALIAS, normalizarCelda } from './importar-detector.js?v=2026-12-28c';
import {
  llaveCiclos,
  normalizarFechaIso,
  construirResumenEquipoPatch
} from './import-incremental-core.js?v=2026-12-28c';

const HOJAS_RESUMEN = new Set(['Consolidado', 'Apilar', 'Export SAP']);
const HOJAS_OMITIDAS = new Set([...HOJAS_RESUMEN, 'Equipos Criticos', '16 prueba', '30 e']);
const RE_HOJA_SEMANA_CICLOS = /^(?:(?:sem(?:ana)?\.?|pms|s)\s*)?(\d{1,2})(?:-\d{4})?$/i;
const RE_MH_EN_TEXTO = /(?:^|[^A-Z0-9])MH[\s._-]*(\d{3,6}[A-Z]?)(?![A-Z0-9])/;

/**
 * Normaliza variantes de código MH ("MH-2705", "MH_2705", "A54-MH2705",
 * "MH2705 - CHANCADOR") → "MH2705". Si no coincide, conserva el texto original.
 * @param {unknown} raw
 * @returns {string}
 */
function normalizarEquipoCiclos(raw) {
  const s = String(raw == null ? '' : raw).trim().toUpperCase();
  const m = s.match(RE_MH_EN_TEXTO);
  return m ? `MH${m[1]}` : s;
}

/**
 * Busca el código MH primero en la columna de equipo y, si esa celda trae solo
 * texto descriptivo, revisa el resto de las columnas de la misma fila.
 * @param {any[]} row
 * @param {number} colEquipo
 * @param {(mh:string)=>boolean} esMhValido
 * @returns {string}
 */
function extraerMhDeFila(row, colEquipo, esMhValido) {
  const directo = normalizarEquipoCiclos(row[colEquipo]);
  if (esMhValido(directo)) return directo;
  for (let c = 0; c < row.length; c++) {
    if (c === colEquipo) continue;
    const cand = normalizarEquipoCiclos(row[c]);
    if (esMhValido(cand)) return cand;
  }
  return directo;
}

/**
 * Respaldo secundario para hojas de Ciclos que no traen columna OM pero sí
 * Equipo y al menos una columna propia (Fecha Ejecución, Fecha Progr., Actividad
 * o Realizado).
 * @param {any[]} row
 * @returns {Record<string, number>|null}
 */
function indiceColumnasCiclosFlexible(row) {
  if (!Array.isArray(row)) return null;
  const toks = row.map(normalizarCelda);
  /** @type {Record<string, number>} */
  const idx = {};
  Object.entries(CICLOS_ALIAS).forEach(([campo, alias]) => {
    for (const a of alias) {
      const i = toks.indexOf(a);
      if (i !== -1) { idx[campo] = i; break; }
    }
  });
  const tieneCampoCiclos = idx.fechaEjec !== undefined || idx.fechaProg !== undefined || idx.actividad !== undefined || idx.realizado !== undefined;
  return idx.equipo !== undefined && tieneCampoCiclos ? idx : null;
}

/**
 * @param {any[]} row
 * @returns {number|undefined}
 */
function buscarColumnaSemana(row) {
  if (!Array.isArray(row)) return undefined;
  const toks = row.map(normalizarCelda);
  for (const a of ['semana', 'sem', 'pms', 'semanapms', 'nrosemana', 'nsemana']) {
    const i = toks.indexOf(a);
    if (i !== -1) return i;
  }
  return undefined;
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
 * @returns {{ items: Array<{llave:string, registro:object}>, resumenPorEquipo: object, skippedNonMh: number, avisos: string[], hojasConEncabezado: number }}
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

  const procesarListaHojas = (listaHojas, permitirResumen = false) => {
    for (const sheetName of listaHojas) {
      if (!permitirResumen && HOJAS_OMITIDAS.has(sheetName)) continue;
      if (permitirResumen && !HOJAS_RESUMEN.has(sheetName)) continue;
      const rows = sheets[sheetName] || [];

      let headerIdx = -1;
      /** @type {Record<string, number>} */
      let colIdx = {};
      let headerFlexIdx = -1;
      /** @type {Record<string, number>|null} */
      let colFlexIdx = null;
      const maxBuscar = Math.min(rows.length, 80);
      for (let i = 0; i < maxBuscar; i++) {
        const idx = indiceColumnasCiclos(rows[i]);
        if (idx) {
          headerIdx = i;
          colIdx = /** @type {Record<string, number>} */ (idx);
          break;
        }
        if (headerFlexIdx === -1) {
          const flex = indiceColumnasCiclosFlexible(rows[i]);
          if (flex) {
            headerFlexIdx = i;
            colFlexIdx = flex;
          }
        }
      }
      if (headerIdx === -1 && colFlexIdx) {
        headerIdx = headerFlexIdx;
        colIdx = colFlexIdx;
      }
      if (headerIdx === -1) continue;
      hojasConEncabezado += 1;
      if (colIdx.fechaEjec === undefined) {
        avisos.push(`La hoja "${sheetName}" no tiene la columna "Fecha Ejecución": se usó la fecha programada.`);
      }

      const colSemana = buscarColumnaSemana(rows[headerIdx]);
      const mSem = String(sheetName).trim().match(RE_HOJA_SEMANA_CICLOS);
      const semHoja = mSem ? mSem[1].padStart(2, '0') : '';

      for (let i = headerIdx + 1; i < rows.length; i++) {
        const row = rows[i] || [];
        const eq = extraerMhDeFila(row, colIdx.equipo, esMhValido);
        if (!esMhValido(eq)) {
          if (eq) skippedNonMh++;
          continue;
        }

        const om = colIdx.om !== undefined ? String(row[colIdx.om] == null ? '' : row[colIdx.om]).trim() : '';
        const act = colIdx.actividad !== undefined ? String(row[colIdx.actividad] || '').trim() : '';
        const areaRaw = colIdx.area !== undefined ? String(row[colIdx.area] || '').trim() : '';
        const area = resolverArea(eq, areaRaw);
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

        const fProgr = colIdx.fechaProg !== undefined ? fechaCeldaCiclos(row[colIdx.fechaProg], opcionesFecha) : '';
        const fEjec = colIdx.fechaEjec !== undefined ? fechaCeldaCiclos(row[colIdx.fechaEjec], opcionesFecha) : '';
        const fechaIso = normalizarFechaIso(fEjec || fProgr).slice(0, 10);

        let sem = semHoja;
        if (!sem && colSemana !== undefined && conDato(row[colSemana])) {
          const mCol = String(row[colSemana]).trim().match(/(\d{1,2})/);
          if (mCol) sem = mCol[1].padStart(2, '0');
        }
        if (!sem && /^\d{4}-\d{2}-\d{2}$/.test(fechaIso)) {
          const dt = new Date(`${fechaIso}T12:00:00Z`);
          const diaNum = (dt.getUTCDay() + 6) % 7;
          dt.setUTCDate(dt.getUTCDate() - diaNum + 3);
          const primerJue = new Date(Date.UTC(dt.getUTCFullYear(), 0, 4));
          const semNum = 1 + Math.round(((dt.getTime() - primerJue.getTime()) / 86400000 - 3 + ((primerJue.getUTCDay() + 6) % 7)) / 7);
          sem = String(semNum).padStart(2, '0');
        }
        if (!sem) sem = String(sheetName).trim().padStart(2, '0');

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

        // La planilla registra el último dato (ultimaMedicion, usado para el Stand By
        // por antigüedad) pero no cierra el ciclo: DENTRO_CICLO solo lo da la OM
        // programada SAP NOTI/CTEC (js/ciclos-indice.js, registroCierraCiclo).
        if (realizado === 1 && fechaIso) {
          const prev = resumenPorEquipo[eq];
          if (!prev || fechaIso > (prev.ultimaMedicion || '')) {
            resumenPorEquipo[eq] = construirResumenEquipoPatch(eq, {
              ultimaMedicion: fechaIso,
              ultimaOm: om || undefined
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
  // Último respaldo: si tampoco hubo datos, revisar hojas resumen (Consolidado, Apilar, Export SAP).
  const resumenSheets = sheetNames.filter((name) => HOJAS_RESUMEN.has(name));
  if (items.length === 0 && resumenSheets.length > 0) {
    procesarListaHojas(resumenSheets, true);
  }

  if (!hojasConEncabezado && sheetsToParse.length) {
    avisos.push('Ninguna hoja tiene un encabezado con las columnas "Equipo" y "OM".');
  }
  return { items, resumenPorEquipo, skippedNonMh, avisos, hojasConEncabezado };
}
