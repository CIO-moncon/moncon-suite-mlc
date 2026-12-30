// @ts-check
// ============================================================================
// import-actualizacion-core.js — Lectura robusta y fusión incremental de Excel
// ----------------------------------------------------------------------------
// Núcleo puro (sin DOM ni Firebase, testeable en Node) para Análisis de Aceite
// y Mediciones TAG. Resuelve:
// - Extracción de MH desde nombres de archivo con guion bajo / paréntesis
//   (ej. "2730_(1).xlsx" → "MH2730", "A54-2728_(1).xlsx" → "MH2728") sin
//   confundir años ni prefijos de área ("A54").
// - Normalización flexible de fechas (Date, serial Excel, ISO, DD/MM/AAAA,
//   M/D/AAAA cuando p2 > 12, dd-mes-aaaa y fechas largas EN/ES como
//   "Wednesday, December 16, 2026").
// - Detección de la fila real "FECHA MUESTRA" en hojas de aceite (evita
//   colisionar con la celda fija E8 del encabezado superior CAP).
// - Fusión incremental de componentes de aceite y mediciones TAG sin borrar
//   datos existentes ni notas manuales del analista.
// ============================================================================

import { serialExcelAPartes, esFechaValida } from './fechas-excel.js?v=2026-12-26by';

/** @type {Record<string, number>} */
const MESES = {
  ene: 1, enero: 1, jan: 1, january: 1,
  feb: 2, febrero: 2, february: 2,
  mar: 3, marzo: 3, march: 3,
  abr: 4, abril: 4, apr: 4, april: 4,
  may: 5, mayo: 5,
  jun: 6, junio: 6, june: 6,
  jul: 7, julio: 7, july: 7,
  ago: 8, agosto: 8, aug: 8, august: 8,
  sep: 9, sept: 9, septiembre: 9, september: 9,
  oct: 10, octubre: 10, october: 10,
  nov: 11, noviembre: 11, november: 11,
  dic: 12, diciembre: 12, dec: 12, december: 12
};

const RE_DIA_SEMANA = /^(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s*,?\s+/i;
const RE_MH_EXPRESION = /^MH\d{3,6}[A-Z]?$/;
const RE_SIN_DATO_TAG = /^(?:s\/m|sm|s\/d|sd|n\/a|na|n\/d|nd|-|–|—|\.)+$/i;

/**
 * Normaliza un texto para comparación de claves (minúsculas, sin tildes, espacios colapsados).
 * @param {unknown} s
 * @returns {string}
 */
function normClave(s) {
  return String(s == null ? '' : s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * true si el valor trae algún dato no vacío (ni solo espacios/NBSP/ZWSP ni número no finito).
 * @param {unknown} val
 * @returns {boolean}
 */
export function valorConDato(val) {
  if (val === undefined || val === null) return false;
  if (typeof val === 'number') return Number.isFinite(val);
  if (typeof val === 'boolean') return true;
  return String(val).replace(/[\s\u00a0\u200b\ufeff]/g, '') !== '';
}

/**
 * true si el valor representa "sin medición" o vacío en planillas TAG.
 * @param {unknown} val
 * @returns {boolean}
 */
function esVacioOSinMedicionTag(val) {
  if (!valorConDato(val)) return true;
  return RE_SIN_DATO_TAG.test(String(val).trim());
}

/**
 * true si el texto representa un número (entero o decimal con coma o punto).
 * @param {unknown} val
 * @returns {boolean}
 */
function esValorNumerico(val) {
  if (typeof val === 'number') return Number.isFinite(val);
  if (typeof val !== 'string') return false;
  const s = val.replace(/[\s\u00a0]/g, '').replace(',', '.');
  return /^-?\d+(?:\.\d+)?$/.test(s);
}

/**
 * true si la cadena numérica parece un año (2010–2039) o una fecha compacta YYYYMM(DD).
 * @param {string} numStr
 * @returns {boolean}
 */
export function esAnioOFechaCompacta(numStr) {
  const s = String(numStr || '');
  if (/^(?:201\d|202\d|203\d)$/.test(s)) return true;
  if (/^(?:201\d|202\d|203\d)(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])?$/.test(s)) return true;
  return false;
}

/**
 * Extrae el código MH de un nombre de archivo tolerando guiones bajos y paréntesis.
 * Ej.: "2730_(1).xlsx" → "MH2730", "A54-2728_(1).xlsx" → "MH2728", "MH-2730_v2.xlsx" → "MH2730".
 * No confunde años ("2026-12-28_ruta.xlsx") ni prefijos de área ("A54", "A100") cuando hay un número de equipo.
 * @param {string} nombre
 * @param {{ soloExplicito?: boolean, minDigitos?: number }} [opciones]
 * @returns {string}
 */
export function extraerMhDeNombreArchivo(nombre, { soloExplicito = false, minDigitos = 3 } = {}) {
  const sinExt = String(nombre || '').replace(/\.(?:xlsx|xls|xlsm|csv|pdf)$/i, '');
  const up = sinExt.toUpperCase();
  const mExp = up.match(/(?:^|[^A-Z0-9])MH[\s_-]*(\d{3,6}[A-Z]?)(?=$|[^A-Z0-9])/);
  if (mExp) {
    const cand = `MH${mExp[1]}`;
    if (RE_MH_EXPRESION.test(cand)) return cand;
  }
  if (soloExplicito) return '';

  const reNum = /(?:^|[^0-9])(\d{3,6})(?=$|[^0-9])/g;
  /** @type {Array<{ num: string, prefijoArea: boolean, len: number }>} */
  const candidatos = [];
  let m;
  while ((m = reNum.exec(sinExt)) !== null) {
    const num = m[1];
    if (num.length < minDigitos) continue;
    if (esAnioOFechaCompacta(num)) continue;
    const inicioDig = m.index + m[0].length - num.length;
    const antes = sinExt.slice(0, inicioDig);
    // Prefijo de área: "A54-", "A100-", "AREA54" inmediatamente antes del número
    const prefijoArea = /(?:^|[^A-Z0-9])(?:A|AREA[\s_-]*)$/i.test(antes) && num.length <= 3;
    candidatos.push({ num, prefijoArea, len: num.length });
  }
  if (!candidatos.length) return '';

  // Priorizar: no prefijo de área → 4–6 dígitos sobre 3 dígitos → primero en aparecer
  const sinPrefijo = candidatos.filter((c) => !c.prefijoArea);
  const pool = sinPrefijo.length ? sinPrefijo : candidatos;
  const largos = pool.filter((c) => c.len >= 4);
  const elegido = (largos.length ? largos : pool)[0];
  const cand = `MH${elegido.num}`;
  return RE_MH_EXPRESION.test(cand) ? cand : '';
}

/**
 * Formatea año, mes y día a YYYY-MM-DD si es fecha válida.
 * @param {number} y
 * @param {number} mo
 * @param {number} d
 * @returns {string}
 */
function aIso(y, mo, d) {
  if (!esFechaValida(y, mo, d)) return '';
  return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Normaliza fechas provenientes de Excel o texto a YYYY-MM-DD.
 * Soporta Date, serial Excel (número o string de 5 dígitos), YYYY-MM-DD,
 * DD/MM/AAAA, M/D/AAAA (cuando el 2° término > 12), DD-mes-AAAA y fechas
 * largas con día de semana o mes primero en inglés/español.
 * @param {unknown} val
 * @param {{ parseDateCode?: ((serial: number) => { y?: number, m?: number, d?: number } | null) | null }} [opciones]
 * @returns {string}
 */
export function normalizarFechaFlexible(val, { parseDateCode = null } = {}) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return aIso(val.getUTCFullYear(), val.getUTCMonth() + 1, val.getUTCDate());
  }

  let serial = null;
  if (typeof val === 'number' && Number.isFinite(val) && val > 20000 && val < 80000) {
    serial = val;
  } else if (typeof val === 'string' && /^\d{5}(?:[.,]\d+)?$/.test(val.trim())) {
    const n = Number(val.trim().replace(',', '.'));
    if (Number.isFinite(n) && n > 20000 && n < 80000) serial = n;
  }
  if (serial !== null) {
    if (typeof parseDateCode === 'function') {
      try {
        const dc = parseDateCode(serial);
        if (dc && dc.y && dc.m && dc.d) {
          const iso = aIso(dc.y, dc.m, dc.d);
          if (iso) return iso;
        }
      } catch { /* fallback a serialExcelAPartes */ }
    }
    const p = serialExcelAPartes(serial);
    if (p) {
      const iso = aIso(p.y, p.mo, p.d);
      if (iso) return iso;
    }
  }

  let s = String(val)
    .replace(/[\u00a0\u200b\ufeff]/g, ' ')
    .trim()
    .replace(/\*+$/g, '')
    .replace(/\s*\(\d+\)\s*$/g, '')
    .replace(/\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?\s*m\.?)?$/i, '')
    .trim();
  if (!s) return '';

  // ISO: YYYY-MM-DD o YYYY/MM/DD
  const mIso = s.match(/^(\d{4})\s*[-/]\s*(\d{1,2})\s*[-/]\s*(\d{1,2})(?:$|T|\s)/);
  if (mIso) {
    const iso = aIso(Number(mIso[1]), Number(mIso[2]), Number(mIso[3]));
    if (iso) return iso;
  }

  // Quitar día de la semana inicial: "Wednesday, December 16, 2026" o "miércoles, 16 de diciembre de 2026"
  const sinDia = s.replace(RE_DIA_SEMANA, '').trim();

  // Mes primero (EN/ES): "December 16, 2026", "Dec 16 2026", "diciembre 16, 2026"
  const mMesPrimero = sinDia.match(/^([a-zA-ZáéíóúñÁÉÍÓÚÑ]+)[.,]?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{2,4})$/i);
  if (mMesPrimero) {
    const mm = MESES[mMesPrimero[1].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')];
    const dd = Number(mMesPrimero[2]);
    const yRaw = Number(mMesPrimero[3]);
    const yyyy = mMesPrimero[3].length === 2 ? (yRaw >= 70 ? 1900 + yRaw : 2000 + yRaw) : yRaw;
    if (mm) {
      const iso = aIso(yyyy, mm, dd);
      if (iso) return iso;
    }
  }

  // Día primero con nombre de mes: "15-ene-25", "16 de diciembre de 2026", "03/Ago/2025"
  const mDiaMes = sinDia.match(/^(\d{1,2})(?:[-/.\s]+(?:de\s+)?)([a-zA-ZáéíóúñÁÉÍÓÚÑ]+)(?:[-/.\s,]+(?:de(?:l)?\s+)?)(\d{2,4})$/i);
  if (mDiaMes) {
    const dd = Number(mDiaMes[1]);
    const mm = MESES[mDiaMes[2].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')];
    const yRaw = Number(mDiaMes[3]);
    const yyyy = mDiaMes[3].length === 2 ? (yRaw >= 70 ? 1900 + yRaw : 2000 + yRaw) : yRaw;
    if (mm) {
      const iso = aIso(yyyy, mm, dd);
      if (iso) return iso;
    }
  }

  // Mes-año: "oct-19", "ene-20", "dic/2026" → primer día del mes
  const mMesAnio = sinDia.match(/^([a-zA-ZáéíóúñÁÉÍÓÚÑ]+)\s*[-/.]\s*(\d{2,4})$/i);
  if (mMesAnio) {
    const mm = MESES[mMesAnio[1].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')];
    const yRaw = Number(mMesAnio[2]);
    if (mm && mMesAnio[2].length !== 3) {
      const yyyy = mMesAnio[2].length === 2 ? (yRaw >= 70 ? 1900 + yRaw : 2000 + yRaw) : yRaw;
      const iso = aIso(yyyy, mm, 1);
      if (iso) return iso;
    }
  }

  // Numérico: DD-MM-YYYY, DD/MM/YYYY, M/D/YYYY (si p2 > 12)
  const mNum = sinDia.match(/^(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{2,4})$/);
  if (mNum) {
    const p1 = Number(mNum[1]);
    const p2 = Number(mNum[2]);
    const yRaw = Number(mNum[3]);
    const yyyy = mNum[3].length === 2 ? (yRaw >= 70 ? 1900 + yRaw : 2000 + yRaw) : yRaw;
    let dd = p1;
    let mm = p2;
    if (p2 > 12 && p1 <= 12) {
      mm = p1;
      dd = p2;
    }
    if (mNum[3].length !== 3) {
      const iso = aIso(yyyy, mm, dd);
      if (iso) return iso;
    }
  }

  return String(val).trim();
}

/**
 * Fecha ISO (YYYY-MM-DD) para ordenamiento cronológico seguro; '' si no es fecha válida.
 * Evita que "45600" o "30-04-2026" queden por encima de "2026-12-16" al comparar texto.
 * @param {unknown} raw
 * @returns {string}
 */
export function fechaOrdenIso(raw) {
  const norm = normalizarFechaFlexible(raw);
  return /^\d{4}-\d{2}-\d{2}$/.test(norm) ? norm : '';
}

const RE_ETIQUETA_FECHA_MUESTRA = /^fecha(?:\s+(?:de(?:\s+la)?\s+)?(?:toma\s+de\s+)?(?:muestras?|muestreo|toma|analisis|informe|laboratorio|reporte))(?:\s*\([^)]*\))?$|^sample\s*date$/i;
const RE_ETIQUETA_FECHA_SOLA = /^fecha(?:\s*\([^)]*\))?$/i;
const RE_SEGUNDA_CELDA_MUESTRA = /^(?:de\s+)?(?:la\s+)?(?:muestras?|muestreo|toma)$/i;
const RE_META_BAJO_FECHA = /MUESTRA\s*N|N[ª°]\s*(?:DE\s+)?MUESTRA|HORAS|HOR[OÓ]METRO|AVISO\s+SAP|CONDICI[OÓ]N/i;
const RE_VAR_ACEITE = /MUESTRA\s*N|N[ª°]\s*(?:DE\s+)?MUESTRA|HORAS|HOR[OÓ]METRO|DESGASTE|CONTAMINACI[OÓ]N|ADITIVOS?|FIERRO|SILICIO|COBRE|VISCOSIDAD|ISO\s*4406|FERROCHECK|PART[IÍ]CULAS|AGUA|ALUMINIO|CROMO|PLOMO/i;
const RE_CABECERA_NO_MUESTRA = /^(?:l[ií]mites?|l\.?\s*base|unidad(?:es)?|observaci[oó]n(?:es)?|comentarios?|promedio)$/i;

/**
 * Limpia una celda de etiqueta para reconocer "FECHA MUESTRA" aunque tenga
 * tildes, caracteres invisibles, dos puntos o espacios extra.
 * @param {unknown} v
 * @returns {string}
 */
function limpiarEtiquetaFecha(v) {
  return String(v == null ? '' : v)
    .replace(/[\u00a0\u200b\ufeff]/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[:.;-]+$/g, '')
    .trim();
}

/**
 * Recolecta columnas con fechas válidas a la derecha de `colInicio` en la fila `r`,
 * usando `gridFmt` (raw:false) como respaldo si la celda raw no normalizó a ISO.
 * @param {any[][]} grid
 * @param {any[][] | null} gridFmt
 * @param {number} r
 * @param {number} colInicio
 * @param {(val: unknown) => string} normalizarFechaFn
 * @returns {Array<{ colIdx: number, fecha: string, fechaRaw: string }>}
 */
function recolectarFechasEnFila(grid, gridFmt, r, colInicio, normalizarFechaFn) {
  const row = Array.isArray(grid[r]) ? grid[r] : [];
  const rowFmt = gridFmt && Array.isArray(gridFmt[r]) ? gridFmt[r] : null;
  const maxLen = Math.max(row.length, rowFmt ? rowFmt.length : 0);
  /** @type {Array<{ colIdx: number, fecha: string, fechaRaw: string }>} */
  const sampleCols = [];
  for (let k = colInicio; k < maxLen; k++) {
    const rawF = row[k];
    const fmtF = rowFmt ? rowFmt[k] : undefined;
    const rawStr = String(rawF ?? fmtF ?? '').trim();
    if (!rawStr) continue;
    if (RE_CABECERA_NO_MUESTRA.test(rawStr)) continue;
    let normF = rawF !== '' && rawF !== null && rawF !== undefined ? normalizarFechaFn(rawF) : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(normF) && fmtF !== '' && fmtF !== null && fmtF !== undefined) {
      normF = normalizarFechaFn(fmtF);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(normF)) {
      sampleCols.push({ colIdx: k, fecha: normF, fechaRaw: rawStr });
    }
  }
  return sampleCols;
}

/**
 * Ubica la fila REAL de tabla "FECHA MUESTRA" en una hoja de aceite.
 * Puntúa cada candidato para que la fila de la matriz (ej. A11 con 51 fechas y
 * 6 filas de metadatos debajo) siempre gane a la celda fija del encabezado
 * superior (ej. E8 con una sola fecha y "TAG COMPONENTE" a la izquierda).
 * Incluye respaldo para etiquetas extendidas, celdas divididas, celdas
 * combinadas verticalmente, valores formateados (`gridFmt`) y detección estructural.
 * @param {any[][]} grid
 * @param {(val: unknown) => string} [normalizarFechaFn]
 * @param {{ gridFmt?: any[][] | null }} [opciones]
 * @returns {{ fechaRowIdx: number, labelColIdx: number, sampleCols: Array<{ colIdx: number, fecha: string, fechaRaw: string }> } | null}
 */
export function buscarFilaFechaMuestraAceite(grid, normalizarFechaFn = (v) => normalizarFechaFlexible(v), { gridFmt = null } = {}) {
  if (!Array.isArray(grid) || !grid.length) return null;
  const maxR = Math.min(120, grid.length);
  /** @type {{ fechaRowIdx: number, labelColIdx: number, sampleCols: Array<{ colIdx: number, fecha: string, fechaRaw: string }>, score: number } | null} */
  let mejor = null;

  const contarMetaAbajo = (/** @type {number} */ rowBase, /** @type {number} */ colLabel) => {
    let n = 0;
    const finMeta = Math.min(rowBase + 9, grid.length);
    for (let mr = rowBase + 1; mr < finMeta; mr++) {
      const mRow = grid[mr];
      const cell = mRow ? String(mRow[colLabel] ?? '').trim() : '';
      if (cell && RE_META_BAJO_FECHA.test(cell)) n++;
    }
    return n;
  };

  const evaluarCandidato = (/** @type {number} */ fechaRowIdx, /** @type {number} */ labelColIdx, /** @type {any[]} */ row, /** @type {Array<{ colIdx: number, fecha: string, fechaRaw: string }>} */ sampleCols, /** @type {boolean} */ esEtiquetaSola) => {
    if (!sampleCols.length) return;
    const filasMetaAbajo = contarMetaAbajo(fechaRowIdx, labelColIdx);
    if (esEtiquetaSola && sampleCols.length < 2 && filasMetaAbajo < 1) return;

    let tieneEtiquetaIzquierda = false;
    for (let k = 0; k < labelColIdx; k++) {
      if (String(row[k] ?? '').trim() !== '') {
        tieneEtiquetaIzquierda = true;
        break;
      }
    }

    const score = filasMetaAbajo * 1000
      + sampleCols.length * 10
      + (labelColIdx <= 1 ? 200 : 0)
      - (tieneEtiquetaIzquierda ? 500 : 0)
      - (esEtiquetaSola ? 150 : 0);

    if (!mejor || score > mejor.score) {
      mejor = { fechaRowIdx, labelColIdx, sampleCols, score };
    }
  };

  for (let r = 0; r < maxR; r++) {
    const row = Array.isArray(grid[r]) ? grid[r] : [];
    const maxC = Math.min(row.length, 60);
    for (let c = 0; c < maxC; c++) {
      const limpia = limpiarEtiquetaFecha(row[c]);
      if (!limpia) continue;

      const esExplicita = RE_ETIQUETA_FECHA_MUESTRA.test(limpia);
      const esSola = !esExplicita && RE_ETIQUETA_FECHA_SOLA.test(limpia);
      if (!esExplicita && !esSola) continue;

      const esDividida = esSola && c + 1 < row.length && RE_SEGUNDA_CELDA_MUESTRA.test(limpiarEtiquetaFecha(row[c + 1]));
      const colInicio = esDividida ? c + 2 : c + 1;
      const esEtiquetaSolaFinal = esSola && !esDividida;

      const sampleCols = recolectarFechasEnFila(grid, gridFmt, r, colInicio, normalizarFechaFn);
      if (sampleCols.length) {
        evaluarCandidato(r, c, row, sampleCols, esEtiquetaSolaFinal);
        continue;
      }

      // Celda combinada verticalmente: etiqueta en fila r y fechas en fila r + 1
      if (r + 1 < grid.length) {
        const nextRow = Array.isArray(grid[r + 1]) ? grid[r + 1] : [];
        const celdaBajoVacia = String(nextRow[c] ?? '').replace(/[\s\u00a0\u200b\ufeff]/g, '') === '';
        if (celdaBajoVacia) {
          const sampleColsNext = recolectarFechasEnFila(grid, gridFmt, r + 1, colInicio, normalizarFechaFn);
          if (sampleColsNext.length) {
            evaluarCandidato(r + 1, c, nextRow, sampleColsNext, esEtiquetaSolaFinal);
          }
        }
      }
    }
  }

  if (mejor) {
    return {
      fechaRowIdx: mejor.fechaRowIdx,
      labelColIdx: mejor.labelColIdx,
      sampleCols: mejor.sampleCols
    };
  }

  // Respaldo estructural: fila con >= 2 fechas y >= 2 etiquetas de aceite/tribología debajo
  /** @type {{ fechaRowIdx: number, labelColIdx: number, sampleCols: Array<{ colIdx: number, fecha: string, fechaRaw: string }>, score: number } | null} */
  let mejorEst = null;
  for (let r = 0; r < maxR; r++) {
    const sampleCols = recolectarFechasEnFila(grid, gridFmt, r, 1, normalizarFechaFn);
    if (sampleCols.length < 2) continue;
    const firstSampleCol = sampleCols[0].colIdx;
    let bestCol = -1;
    let bestHits = 0;
    const fin = Math.min(r + 36, grid.length);
    for (let c = 0; c < firstSampleCol; c++) {
      let hits = 0;
      for (let mr = r + 1; mr < fin; mr++) {
        const mRow = Array.isArray(grid[mr]) ? grid[mr] : [];
        const txt = String(mRow[c] ?? '').trim();
        if (txt && RE_VAR_ACEITE.test(txt)) hits++;
      }
      if (hits > bestHits) { bestHits = hits; bestCol = c; }
    }
    if (bestHits >= 2 && bestCol >= 0) {
      const score = bestHits * 1000 + sampleCols.length * 10 + (bestCol <= 1 ? 200 : 0);
      if (!mejorEst || score > mejorEst.score) {
        mejorEst = { fechaRowIdx: r, labelColIdx: bestCol, sampleCols, score };
      }
    }
  }

  if (!mejorEst) return null;
  return {
    fechaRowIdx: mejorEst.fechaRowIdx,
    labelColIdx: mejorEst.labelColIdx,
    sampleCols: mejorEst.sampleCols
  };
}

/**
 * Respaldo para hojas de aceite en orientación vertical (una muestra por fila,
 * columnas con "FECHA MUESTRA" y al menos 2 variables de tribología/aceite).
 * @param {any[][]} grid
 * @param {(val: unknown) => string} [normalizarFechaFn]
 * @param {{ gridFmt?: any[][] | null }} [opciones]
 * @returns {{ headerRowIdx: number, dateColIdx: number, varCols: Array<{ colIdx: number, name: string }>, sampleRows: Array<{ rowIdx: number, fecha: string, fechaRaw: string }> } | null}
 */
export function buscarTablaVerticalAceite(grid, normalizarFechaFn = (v) => normalizarFechaFlexible(v), { gridFmt = null } = {}) {
  if (!Array.isArray(grid) || !grid.length) return null;
  const maxR = Math.min(40, grid.length);
  for (let r = 0; r < maxR; r++) {
    const row = Array.isArray(grid[r]) ? grid[r] : [];
    const maxC = Math.min(row.length, 60);
    let dateColIdx = -1;
    /** @type {Array<{ colIdx: number, name: string }>} */
    const varCols = [];
    for (let c = 0; c < maxC; c++) {
      const rawTxt = String(row[c] ?? '').trim();
      if (!rawTxt) continue;
      const limpia = limpiarEtiquetaFecha(rawTxt);
      if (dateColIdx === -1 && (RE_ETIQUETA_FECHA_MUESTRA.test(limpia) || RE_ETIQUETA_FECHA_SOLA.test(limpia))) {
        dateColIdx = c;
      } else if (RE_VAR_ACEITE.test(rawTxt)) {
        varCols.push({ colIdx: c, name: rawTxt });
      }
    }
    if (dateColIdx === -1 || varCols.length < 2) continue;

    /** @type {Array<{ rowIdx: number, fecha: string, fechaRaw: string }>} */
    const sampleRows = [];
    for (let sr = r + 1; sr < grid.length; sr++) {
      const sRow = Array.isArray(grid[sr]) ? grid[sr] : [];
      const sRowFmt = gridFmt && Array.isArray(gridFmt[sr]) ? gridFmt[sr] : null;
      const rawF = sRow[dateColIdx];
      const fmtF = sRowFmt ? sRowFmt[dateColIdx] : undefined;
      const rawStr = String(rawF ?? fmtF ?? '').trim();
      if (!rawStr) continue;
      let normF = rawF !== '' && rawF !== null && rawF !== undefined ? normalizarFechaFn(rawF) : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(normF) && fmtF !== '' && fmtF !== null && fmtF !== undefined) {
        normF = normalizarFechaFn(fmtF);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(normF)) {
        sampleRows.push({ rowIdx: sr, fecha: normF, fechaRaw: rawStr });
      }
    }
    if (sampleRows.length >= 1) {
      return { headerRowIdx: r, dateColIdx, varCols, sampleRows };
    }
  }
  return null;
}

/**
 * Clave de variable de aceite por nombre y subetiqueta normalizados.
 * @param {Record<string, any> | null | undefined} v
 * @returns {string}
 */
function claveVariableAceite(v) {
  return `${normClave(v && v.name)}|${normClave(v && v.sublabel)}`;
}

/**
 * Fusiona un componente de Análisis de Aceite entrante contra el guardado.
 * - Preserva siempre las notas/ajustes manuales del analista (esLineaBase,
 *   diagOverride, tipoAviso, diagAnalysis, diagRecommendation) y eventos.
 * - Actualiza variables/metadatos y valores de muestras existentes SOLO cuando
 *   el entrante trae dato distinto (nunca borra con vacío).
 * - Agrega muestras nuevas completas y ordena cronológicamente.
 * @param {Record<string, any> | null | undefined} actual
 * @param {Record<string, any>} entrante
 * @returns {{ componente: Record<string, any>, nuevas: number, actualizadas: number, cambio: boolean, esNuevo: boolean }}
 */
export function fusionarComponenteAceite(actual, entrante) {
  if (!actual || !Array.isArray(actual.variables) || !actual.variables.length) {
    const samplesInit = (Array.isArray(entrante.samples) ? entrante.samples.filter(Boolean) : [])
      .slice()
      .sort((a, b) => fechaOrdenIso(a.fecha).localeCompare(fechaOrdenIso(b.fecha)));
    return {
      componente: {
        ...actual,
        ...entrante,
        samples: samplesInit
      },
      nuevas: samplesInit.length,
      actualizadas: 0,
      cambio: true,
      esNuevo: !actual
    };
  }

  let cambio = false;
  const varsActuales = actual.variables.filter(Boolean).map((v) => ({ ...v }));
  const varsNuevas = Array.isArray(entrante.variables) ? entrante.variables.filter(Boolean) : [];
  /** @type {Map<string, number>} */
  const idxPorClave = new Map();
  /** @type {Map<string, string>} */
  const keyPorClave = new Map();
  varsActuales.forEach((v, idx) => {
    if (v && v.key) {
      const cv = claveVariableAceite(v);
      if (!idxPorClave.has(cv)) {
        idxPorClave.set(cv, idx);
        keyPorClave.set(cv, v.key);
      }
    }
  });

  /** @type {Record<string, string>} */
  const remap = {};
  const varsFusion = varsActuales.slice();
  for (const v of varsNuevas) {
    if (!v || !v.key) continue;
    const cv = claveVariableAceite(v);
    if (idxPorClave.has(cv)) {
      const idx = /** @type {number} */ (idxPorClave.get(cv));
      const existingVar = varsFusion[idx];
      remap[v.key] = existingVar.key;
      // Enriquecer grupo/límite/base solo si el entrante trae dato distinto
      for (const field of ['group', 'limit', 'base']) {
        if (valorConDato(v[field]) && String(v[field]).trim() !== String(existingVar[field] ?? '').trim()) {
          existingVar[field] = v[field];
          cambio = true;
        }
      }
    } else {
      const keyBase = String(v.key);
      const usada = varsFusion.some((ev) => ev && ev.key === keyBase);
      const nuevaKey = usada ? `v${varsFusion.length}_${keyBase}` : keyBase;
      varsFusion.push({ ...v, key: nuevaKey });
      idxPorClave.set(cv, varsFusion.length - 1);
      keyPorClave.set(cv, nuevaKey);
      remap[v.key] = nuevaKey;
      cambio = true;
    }
  }

  // Fusionar meta del componente sin borrar con vacío
  const metaFusion = { ...(actual.meta && typeof actual.meta === 'object' ? actual.meta : {}) };
  if (entrante.meta && typeof entrante.meta === 'object') {
    for (const [k, val] of Object.entries(entrante.meta)) {
      if (valorConDato(val) && String(val).trim() !== String(metaFusion[k] ?? '').trim()) {
        metaFusion[k] = val;
        cambio = true;
      }
    }
  }

  const samplesActuales = (Array.isArray(actual.samples) ? actual.samples : Object.values(actual.samples || {}))
    .filter(Boolean)
    .map((s) => ({
      ...s,
      values: s && s.values && typeof s.values === 'object' ? { ...s.values } : {}
    }));

  const llaveExacta = (s) => `${fechaOrdenIso(s && s.fecha) || String((s && s.fecha) || '').slice(0, 10)}|${String((s && s.muestraNro) || '').trim()}`;

  /** @type {Map<string, number>} */
  const porLlave = new Map();
  /** @type {Map<string, number[]>} */
  const porFecha = new Map();
  samplesActuales.forEach((s, idx) => {
    porLlave.set(llaveExacta(s), idx);
    const f = fechaOrdenIso(s.fecha) || String(s.fecha || '').slice(0, 10);
    if (f) {
      if (!porFecha.has(f)) porFecha.set(f, []);
      /** @type {number[]} */ (porFecha.get(f)).push(idx);
    }
  });

  let nuevas = 0;
  let actualizadas = 0;
  const camposMetaMuestra = ['muestraNro', 'horasAceite', 'horasComp', 'horasEquipo', 'avisoSap', 'condicion', 'fechaRaw'];

  for (const sRaw of (Array.isArray(entrante.samples) ? entrante.samples : [])) {
    if (!sRaw) continue;
    /** @type {Record<string, any>} */
    const valoresRemap = {};
    Object.entries((sRaw && sRaw.values) || {}).forEach(([k, val]) => {
      valoresRemap[remap[k] || k] = val;
    });
    const fechaNorm = fechaOrdenIso(sRaw.fecha) || String(sRaw.fecha || '').slice(0, 10);
    const kExact = `${fechaNorm}|${String(sRaw.muestraNro || '').trim()}`;
    let idxMatch = porLlave.has(kExact) ? /** @type {number} */ (porLlave.get(kExact)) : -1;

    // Fallback: misma fecha única si alguna de las dos tenía muestraNro vacío
    if (idxMatch < 0 && fechaNorm) {
      const mismosDia = porFecha.get(fechaNorm) || [];
      if (mismosDia.length === 1) {
        const cand = samplesActuales[mismosDia[0]];
        const nroAct = String(cand.muestraNro || '').trim();
        const nroNew = String(sRaw.muestraNro || '').trim();
        if (!nroAct || !nroNew) idxMatch = mismosDia[0];
      }
    }

    if (idxMatch >= 0) {
      const dest = samplesActuales[idxMatch];
      let tocada = false;
      for (const f of camposMetaMuestra) {
        const nv = sRaw[f];
        if (!valorConDato(nv)) continue;
        if (String(nv).trim() !== String(dest[f] ?? '').trim()) {
          dest[f] = nv;
          tocada = true;
        }
      }
      if (!dest.values || typeof dest.values !== 'object') dest.values = {};
      for (const [k, nv] of Object.entries(valoresRemap)) {
        if (!valorConDato(nv)) continue;
        if (String(nv).trim() !== String(dest.values[k] ?? '').trim()) {
          dest.values[k] = nv;
          tocada = true;
        }
      }
      if (tocada) {
        actualizadas++;
        cambio = true;
        // Actualizar índice si se completó muestraNro
        porLlave.set(llaveExacta(dest), idxMatch);
      }
    } else {
      const nuevaMuestra = {
        ...sRaw,
        fecha: fechaNorm || sRaw.fecha || '',
        values: valoresRemap
      };
      const newIdx = samplesActuales.length;
      samplesActuales.push(nuevaMuestra);
      porLlave.set(llaveExacta(nuevaMuestra), newIdx);
      if (fechaNorm) {
        if (!porFecha.has(fechaNorm)) porFecha.set(fechaNorm, []);
        /** @type {number[]} */ (porFecha.get(fechaNorm)).push(newIdx);
      }
      nuevas++;
      cambio = true;
    }
  }

  samplesActuales.sort((a, b) => fechaOrdenIso(a.fecha).localeCompare(fechaOrdenIso(b.fecha)));

  const componente = {
    ...actual,
    meta: metaFusion,
    variables: varsFusion,
    samples: samplesActuales,
    ...(valorConDato(entrante.label) && !valorConDato(actual.label) ? { label: entrante.label } : {}),
    ...(valorConDato(entrante.sheetName) && !valorConDato(actual.sheetName) ? { sheetName: entrante.sheetName } : {})
  };

  return { componente, nuevas, actualizadas, cambio, esNuevo: false };
}

/**
 * Clave normalizada de una columna TAG (grupo + etiqueta).
 * @param {Record<string, any> | null | undefined} c
 * @returns {string}
 */
function claveColTag(c) {
  return `${normClave(c && c.group)}|${normClave(c && c.label)}`;
}

/**
 * Clave de identidad de una fila TAG a partir de sus columnas de texto.
 * @param {Array<Record<string, any>>} cols
 * @param {Record<string, any>} row
 * @param {number} idx
 * @returns {string}
 */
function identidadFilaTag(cols, row, idx) {
  const textoCols = (cols || []).filter((c) => c && c.type === 'text');
  const partes = textoCols
    .map((c) => normClave(row && row[c.key]))
    .filter((t) => t && !/^\d+$/.test(t));
  return partes.length ? partes.join('|') : `#${idx}`;
}

/**
 * Fusiona un registro de Mediciones TAG entrante contra el guardado.
 * - Actualiza metadatos no vacíos distintos sin borrar existentes con vacío.
 * - En cada sección, agrega filas/secciones nuevas y actualiza celdas que
 *   traen dato útil nuevo. Nunca pisa una lectura numérica real guardada con
 *   "S/M", "-", "—" ni vacío (pero sí reemplaza "S/M" o vacío por un número).
 * @param {Record<string, any> | null | undefined} actual
 * @param {Record<string, any>} entrante
 * @returns {{ registro: Record<string, any>, cambio: boolean, camposCambiados: number }}
 */
export function fusionarMedicionTag(actual, entrante) {
  if (!actual || typeof actual !== 'object') {
    return { registro: { ...entrante }, cambio: true, camposCambiados: 1 };
  }
  const dest = {
    ...actual,
    sections: Array.isArray(actual.sections)
      ? actual.sections.map((s) => ({
        ...s,
        columns: Array.isArray(s && s.columns) ? s.columns.map((c) => ({ ...c })) : [],
        rows: Array.isArray(s && s.rows) ? s.rows.map((r) => ({ ...r })) : []
      }))
      : []
  };

  let camposCambiados = 0;
  const camposCabecera = ['area', 'grupoIso', 'fecha', 'programa', 'om', 'instrumento', 'medidoPor', 'evento'];
  for (const campo of camposCabecera) {
    const nv = entrante[campo];
    if (!valorConDato(nv)) continue;
    if (String(nv).trim() !== String(dest[campo] ?? '').trim()) {
      dest[campo] = nv;
      camposCambiados++;
    }
  }

  const secEntrantes = Array.isArray(entrante.sections) ? entrante.sections : [];
  for (let sIdx = 0; sIdx < secEntrantes.length; sIdx++) {
    const secNew = secEntrantes[sIdx];
    if (!secNew || !Array.isArray(secNew.rows) || !secNew.rows.length) continue;
    const tituloNew = normClave(secNew.title);
    let idxMatch = dest.sections.findIndex((s) => s && normClave(s.title) === tituloNew && tituloNew !== '');
    if (idxMatch < 0 && dest.sections[sIdx] && !tituloNew) idxMatch = sIdx;

    if (idxMatch < 0) {
      dest.sections.push({
        ...secNew,
        columns: Array.isArray(secNew.columns) ? secNew.columns.map((c) => ({ ...c })) : [],
        rows: secNew.rows.map((r) => ({ ...r }))
      });
      camposCambiados += secNew.rows.length;
      continue;
    }

    const secAct = dest.sections[idxMatch];
    const colsAct = Array.isArray(secAct.columns) ? secAct.columns : [];
    const colsNew = Array.isArray(secNew.columns) ? secNew.columns : [];

    /** @type {Record<string, string>} */
    const mapKey = {};
    /** @type {Record<string, string>} */
    const mapTipo = {};
    for (const cNew of colsNew) {
      if (!cNew || !cNew.key) continue;
      const ck = claveColTag(cNew);
      const matchCol = colsAct.find((c) => c && claveColTag(c) === ck)
        || colsAct.find((c) => c && c.key === cNew.key);
      if (matchCol) {
        mapKey[cNew.key] = matchCol.key;
        mapTipo[matchCol.key] = matchCol.type || cNew.type || 'text';
      } else {
        const existeKey = colsAct.some((c) => c && c.key === cNew.key);
        const keyFinal = existeKey ? `c${colsAct.length}_${cNew.key}` : cNew.key;
        colsAct.push({ ...cNew, key: keyFinal });
        mapKey[cNew.key] = keyFinal;
        mapTipo[keyFinal] = cNew.type || 'text';
        camposCambiados++;
      }
    }
    secAct.columns = colsAct;

    /** @type {Map<string, number>} */
    const rowIdxById = new Map();
    secAct.rows.forEach((r, idx) => {
      const id = identidadFilaTag(colsAct, r, idx);
      if (!rowIdxById.has(id)) rowIdxById.set(id, idx);
    });

    for (let rIdx = 0; rIdx < secNew.rows.length; rIdx++) {
      const rowNew = secNew.rows[rIdx];
      if (!rowNew) continue;
      /** @type {Record<string, any>} */
      const remapped = {};
      Object.entries(rowNew).forEach(([k, val]) => {
        remapped[mapKey[k] || k] = val;
      });
      const idNew = identidadFilaTag(colsAct, remapped, rIdx);
      let rMatch = rowIdxById.has(idNew) ? /** @type {number} */ (rowIdxById.get(idNew)) : -1;
      // Si no calzó por texto pero tienen igual cantidad de filas, emparejar por posición
      if (rMatch < 0 && secAct.rows.length === secNew.rows.length && secAct.rows[rIdx]) {
        rMatch = rIdx;
      }

      if (rMatch < 0) {
        secAct.rows.push(remapped);
        rowIdxById.set(idNew, secAct.rows.length - 1);
        camposCambiados++;
        continue;
      }

      const rowAct = secAct.rows[rMatch];
      for (const [k, nv] of Object.entries(remapped)) {
        if (!valorConDato(nv)) continue;
        const oldVal = rowAct[k];
        const nvStr = String(nv).trim();
        const oldStr = oldVal == null ? '' : String(oldVal).trim();
        if (nvStr === oldStr) continue;

        const tipo = mapTipo[k] || 'text';
        const esMetrica = tipo === 'vib' || tipo === 'temp' || tipo === 'cf';
        // Nunca pisar una lectura numérica real guardada con S/M, -, — o vacío
        if (esMetrica && esValorNumerico(oldVal) && esVacioOSinMedicionTag(nv)) continue;
        // En campos de texto/aviso/obs no pisar dato con marcador vacío
        if (!esMetrica && valorConDato(oldVal) && esVacioOSinMedicionTag(nv)) continue;

        rowAct[k] = nv;
        camposCambiados++;
      }
    }
  }

  return {
    registro: dest,
    cambio: camposCambiados > 0,
    camposCambiados
  };
}
