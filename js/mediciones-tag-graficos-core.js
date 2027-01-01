// @ts-check
// ============================================================================
// mediciones-tag-graficos-core.js — Núcleo puro de normalización y gráficos
// para Mediciones por TAG (mediciones-tag.html).
// ----------------------------------------------------------------------------
// Sin DOM ni Firebase: testeable en Node con `node --test`.
// Resuelve:
// - Mapas-objeto RTDB, formatos legados (pulleys/points) y registros planos.
// - Clasificación y corrección de columnas (mm/s vs Rodamiento/CF+, ºC, T°,
//   ejes 1H/1V/1A, columnas numéricas de lado L/A, L/B, L/D, L/I).
// - Limpieza numérica (ºC, mm/s RMS, mm/seg, comas chilenas, NBSP).
// - Agrupación por fecha ISO normalizada, emparejamiento tolerante entre hojas
//   con distinto nombre/título y selección automática cuando faltan datos en
//   la última medición o en la métrica activa.
// ============================================================================

import { fechaOrdenIso, normalizarFechaFlexible } from './import-actualizacion-core.js?v=2026-12-30v1';
import { serialExcelAIso } from './fechas-excel.js?v=2026-12-26by';

/** @typedef {'vib' | 'temp' | 'cf' | 'aviso' | 'obs' | 'text'} TipoColumnaTag */

const RE_SIN_DATO = /^(?:s\/m|sm|s\/d|sd|-|–|—|n\/a|na|n\/d|nd|sin\s*reg|\?|\.+)$/i;
const RE_COL_REDUNDANTE = /^(?:[aá]rea|equipo|tag)$/i;
const RE_UNIDAD_TEMP = /(?:°\s*c|º\s*c|\bt\s*[°º](?![a-z0-9])|temp(?:eratura)?|\bcelsius\b)/i;
const RE_UNIDAD_VIB = /(?:mm\s*\/\s*seg|mm\s*\/\s*s|\bips\b|\brms\b|vibraci[oó]n|\bvib\b|\bvel(?:ocidad)?\b|valor\s*global|\bv\.?\s*g\.?\b)/i;
const RE_UNIDAD_CF = /(?:cf\+|cf\b|\bcrest\b|\bge\b|g\s*rms|acel(?:eraci[oó]n)?|envolvente|peakvue|\bhdf\b)/i;
const RE_COJINETE = /(?:cojinete|rodamiento)/i;
const RE_AVISO = /(?:aviso|\bsap\b|severidad)/i;
const RE_OBS = /(?:\bobs\b|observaci|comentario|\bnota)/i;
const RE_EJE_LABEL = /^(?:(?:l\s*\/\s*[abdi]|lado\s*[abdi]|m\d*|g\d*|p\d*|d\d*)\s*[-_ ]?)?(?:\d+\s*)?(?:h|v|a|horiz(?:ontal)?|vert(?:ical)?|axial|radial)$/i;
const RE_ID_TEXTO = /^(?:n°|nro|#|items?|id|c[oó]d(?:igo)?|[aá]rea|equipo|tag|mh|elemento|componente|punto|posici[oó]n|descanso|pulley|polea|om|pms|rpm|rodamiento|cojinete|modelo|serie|marca|fecha|hora|observaci|nota|aviso|sap|estado|severidad|tipo|nombre)\b/i;
const RE_CAND_LECTURA = /^(?:l\s*\/\s*[abdi]\b|lado\b|lectura|medici[oó]n|valor\b|izq|der|libre|acopl|motriz|m[oó]vil|fijo|\d+\s*[hva]\b)/i;
const RE_NOMBRE_TEXTO_RODAMIENTO = /^(?:rodamiento|cojinete|descanso|elemento|componente|modelo|serie|tipo)$/i;
const RE_ESTADO_TEXTO = /(?:estado|condici[oó]n)/i;

/** @type {Record<string, number>} */
const MESES_FECHA = {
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

/** Último año (2 dígitos) que se acepta en «MES YY» sin día; fijo, no depende del reloj. */
export const ANIO_2D_MES_MAX = 26;

/**
 * Extrae una fecha ISO `YYYY-MM-DD` desde un valor directo o embebido en texto libre
 * (`Date.toString()`, `April 27, 2025`, `15_08_2025`, `2025.08.15`, `15 ago 25`, `ago 2025`, etc.).
 * Evita confundir días (`Abr 27`, `Ago 29`, `Abr 30`) con años 2027–2030 y evita confundir
 * números de OM de 5 dígitos con seriales Excel cuando `permitirSerial` es `false`.
 * @param {unknown} raw
 * @param {{ permitirSerial?: boolean }} [opciones]
 * @returns {string}
 */
export function extraerFechaDeTexto(raw, { permitirSerial = true } = {}) {
  if (raw === null || raw === undefined) return '';
  const anioActual = new Date().getFullYear();
  const anioMax = anioActual + 1;
  const esAnioValido = (/** @type {string} */ iso) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
    const y = Number(iso.slice(0, 4));
    return y >= 2010 && y <= anioMax;
  };

  const directo = fechaOrdenIso(raw);
  if (directo && esAnioValido(directo)) return directo;

  const s = String(raw).replace(/[\u00a0\u200b\ufeff]/g, ' ').trim();
  if (!s) return '';

  const normMes = (/** @type {string} */ tok) => MESES_FECHA[tok.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')];

  // 1) MES DD YYYY (ANTES que MES AA para que "Tue Apr 30 2024" no se lea como "Apr 30" → 2030!)
  const mMesDiaAnio = s.match(/(?:^|[^a-zA-Z0-9])([a-zA-ZáéíóúñÁÉÍÓÚÑ]{3,10})[.,]?[-/._\s]+(\d{1,2})(?:st|nd|rd|th)?,?\s+(?:de\s+)?(\d{4})(?=$|[^0-9])/i);
  if (mMesDiaAnio) {
    const mm = normMes(mMesDiaAnio[1]);
    const y = Number(mMesDiaAnio[3]);
    if (mm && y >= 2010 && y <= anioMax) {
      const iso = fechaOrdenIso(`${mMesDiaAnio[3]}-${String(mm).padStart(2, '0')}-${mMesDiaAnio[2].padStart(2, '0')}`);
      if (iso && esAnioValido(iso)) return iso;
    }
  }

  // 2) DD MES YY(YY) (ej. "30 Apr 2024", "15 ago 2025", "29 de diciembre de 2025", "03-dic-25")
  const mDiaMes = s.match(/(?:^|[^a-zA-Z0-9])(\d{1,2})[-/._\s]+(?:de\s+)?([a-zA-ZáéíóúñÁÉÍÓÚÑ]{3,10})[.,]?[-/._\s]+(?:de(?:l)?\s+)?(\d{2}|\d{4})(?=$|[^0-9])/i);
  if (mDiaMes) {
    const mm = normMes(mDiaMes[2]);
    if (mm) {
      const yStr = mDiaMes[3].length === 2 ? `20${mDiaMes[3]}` : mDiaMes[3];
      const y = Number(yStr);
      if (y >= 2010 && y <= anioMax) {
        const iso = fechaOrdenIso(`${yStr}-${String(mm).padStart(2, '0')}-${mDiaMes[1].padStart(2, '0')}`);
        if (iso && esAnioValido(iso)) return iso;
      }
    }
  }

  // 3) Fecha ISO embebida con -, /, . o _ (ej. 2025-08-15, 2025_08_15, 2025.08.15)
  const mIso = s.match(/(?:^|[^0-9])(\d{4})[-/._\s](\d{1,2})[-/._\s](\d{1,2})(?=$|[^0-9])/);
  if (mIso) {
    const iso = fechaOrdenIso(`${mIso[1]}-${mIso[2].padStart(2, '0')}-${mIso[3].padStart(2, '0')}`);
    if (iso && esAnioValido(iso)) return iso;
  }

  // 4) DD-MM-YYYY / DD_MM_YY / DD.MM.YY / DD MM YYYY
  const mDmy = s.match(/(?:^|[^0-9])(\d{1,2})[-/._\s](\d{1,2})[-/._\s](\d{2}|\d{4})(?=$|[^0-9])/);
  if (mDmy) {
    const yStr = mDmy[3].length === 2 ? `20${mDmy[3]}` : mDmy[3];
    const y = Number(yStr);
    if (y >= 2010 && y <= anioMax) {
      const iso = fechaOrdenIso(`${mDmy[1].padStart(2, '0')}-${mDmy[2].padStart(2, '0')}-${yStr}`);
      if (iso && esAnioValido(iso)) return iso;
    }
  }

  // 5) MES YYYY (4 dígitos) o MES YY (2 dígitos SOLO si no hay año de 4 dígitos y 18 <= yy <= ANIO_2D_MES_MAX)
  const tieneAnio4 = /\b20\d{2}\b/.test(s);
  const mMesAnio4 = s.match(/(?:^|[^a-zA-Z0-9])([a-zA-ZáéíóúñÁÉÍÓÚÑ]{3,10})[-/._\s]+(?:de\s+)?(20\d{2})(?=$|[^0-9])/i);
  if (mMesAnio4) {
    const mm = normMes(mMesAnio4[1]);
    const y = Number(mMesAnio4[2]);
    if (mm && y >= 2010 && y <= anioMax) {
      const iso = fechaOrdenIso(`${mMesAnio4[2]}-${String(mm).padStart(2, '0')}-01`);
      if (iso && esAnioValido(iso)) return iso;
    }
  }
  if (!tieneAnio4) {
    // «MES YY» es ambiguo con «MES DD» («Abr 27» = 27 de abril). Se acepta solo el rango fijo
    // del formato histórico (2018–2026), sin mirar el reloj: así «Abr 27» sigue siendo '' en 2027,
    // 2028 o 2031. Desde 2027 las etiquetas deben traer año de 4 dígitos o día.
    const anio2Max = ANIO_2D_MES_MAX;
    const mMesAnio2 = s.match(/(?:^|[^a-zA-Z0-9])([a-zA-ZáéíóúñÁÉÍÓÚÑ]{3,10})[-/._\s]+(\d{2})(?=$|[^0-9])/i);
    if (mMesAnio2) {
      const mm = normMes(mMesAnio2[1]);
      const yy = Number(mMesAnio2[2]);
      if (mm && yy >= 18 && yy <= anio2Max) {
        const yStr = `20${mMesAnio2[2]}`;
        const iso = fechaOrdenIso(`${yStr}-${String(mm).padStart(2, '0')}-01`);
        if (iso && esAnioValido(iso)) return iso;
      }
    }
  }

  // 6) Serial Excel de 5 dígitos entre separadores (40000..60000)
  if (permitirSerial) {
    const mSerial = s.match(/(?:^|[^0-9])([45]\d{4})(?:\.\d+)?(?=$|[^0-9])/);
    if (mSerial) {
      const n = Number(mSerial[1]);
      if (Number.isFinite(n) && n >= 40000 && n <= 60000) {
        const iso = serialExcelAIso(n);
        if (esAnioValido(iso)) return iso;
      }
    }
  }

  // Último intento con normalizarFechaFlexible sobre texto limpio sin prefijo "Fecha:"
  const sinPrefijo = s.replace(/^fecha(?:\s+medici[oó]n)?\s*[:=-]\s*/i, '').trim();
  if (sinPrefijo !== s) {
    const norm = normalizarFechaFlexible(sinPrefijo);
    if (esAnioValido(norm)) return norm;
  }

  return '';
}

/**
 * Extrae `fechaIso` (recuperándola de `fecha`, `id` o títulos de sección) y una
 * etiqueta legible para el eje X cuando no existe fecha calendario válida.
 * @param {Record<string, any> | null | undefined} rec
 * @returns {{ fechaIso: string, etiquetaSinFecha: string }}
 */
export function extraerFechaYEtiquetaRegistro(rec) {
  if (!rec || typeof rec !== 'object') {
    return { fechaIso: '', etiquetaSinFecha: 'Sin fecha' };
  }

  const camposFecha = [rec.fecha, rec.date, rec.fechaMedicion, rec.fechaIso];
  for (const val of camposFecha) {
    const iso = extraerFechaDeTexto(val, { permitirSerial: true });
    if (iso) return { fechaIso: iso, etiquetaSinFecha: '' };
  }

  if (rec.id) {
    const idStr = String(rec.id);
    // En llaves IMP_MHxxxx_<fecha>_..., revisar únicamente el segmento de fecha
    const mImp = idStr.match(/^IMP_MH\d+[A-Z]?_([^_]+)_/i);
    if (mImp) {
      const isoSeg = extraerFechaDeTexto(mImp[1], { permitirSerial: true });
      if (isoSeg) return { fechaIso: isoSeg, etiquetaSinFecha: '' };
    } else {
      const isoId = extraerFechaDeTexto(idStr, { permitirSerial: false });
      if (isoId) return { fechaIso: isoId, etiquetaSinFecha: '' };
    }
  }

  const secs = aListaSeguro(rec.sections).filter((s) => s && typeof s === 'object');
  let sufijoHoja = '';
  for (const sec of secs) {
    const t = String(sec.title || '').trim();
    if (!t) continue;
    const isoSec = extraerFechaDeTexto(t, { permitirSerial: false });
    if (isoSec) return { fechaIso: isoSec, etiquetaSinFecha: '' };
    if (!sufijoHoja) {
      const mPar = t.match(/\(([^)]+)\)\s*$/);
      if (mPar && mPar[1].trim() && !/^excel$/i.test(mPar[1].trim())) {
        sufijoHoja = mPar[1].trim();
      }
    }
  }

  const rawFecha = String(rec.fecha || '').trim();
  if (rawFecha) return { fechaIso: '', etiquetaSinFecha: rawFecha };

  const prog = String(rec.programa || '').trim();
  if (prog) {
    return {
      fechaIso: '',
      etiquetaSinFecha: /^pms\b/i.test(prog) ? prog : `PMS ${prog}`
    };
  }

  const om = String(rec.om || '').trim();
  if (om) return { fechaIso: '', etiquetaSinFecha: `OM ${om}` };

  if (sufijoHoja) return { fechaIso: '', etiquetaSinFecha: sufijoHoja };

  return { fechaIso: '', etiquetaSinFecha: 'Sin fecha' };
}

/**
 * Normaliza un texto para comparación: sin tildes, minúsculas y espacios simples.
 * @param {unknown} v
 * @returns {string}
 */
function normTexto(v) {
  return String(v == null ? '' : v)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9/+\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Convierte un Array o un mapa-objeto RTDB (`{ "0": ... }`) a un Array seguro.
 * @template T
 * @param {T[] | Record<string, T> | null | undefined} v
 * @returns {T[]}
 */
export function aListaSeguro(v) {
  if (Array.isArray(v)) {
    return v.filter((x) => x !== null && x !== undefined);
  }
  if (v && typeof v === 'object') {
    const entries = Object.entries(v).filter(([, val]) => val !== null && val !== undefined);
    entries.sort(([a], [b]) => {
      const na = /^\d+$/.test(a);
      const nb = /^\d+$/.test(b);
      if (na && nb) return Number(a) - Number(b);
      if (na) return -1;
      if (nb) return 1;
      return a.localeCompare(b, 'es', { numeric: true });
    });
    return entries.map(([, val]) => val);
  }
  return [];
}

/**
 * true si el valor está vacío o representa "sin medición" (`S/M`, `-`, `N/A`, etc.).
 * @param {unknown} v
 * @returns {boolean}
 */
function esVacioOSinDato(v) {
  if (v === null || v === undefined) return true;
  if (typeof v === 'number') return !Number.isFinite(v);
  const s = String(v).replace(/[\u00a0\u200b\ufeff]/g, ' ').trim();
  return !s || RE_SIN_DATO.test(s);
}

/**
 * Parsea un valor numérico tolerando unidades (`ºC`, `°C`, `mm/s RMS`, `mm/seg`),
 * separadores de miles/decimales es-CL y espacios no separables (NBSP).
 * @param {unknown} v
 * @returns {number | null}
 */
export function parseNumTag(v) {
  if (v === null || v === undefined || typeof v === 'boolean') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 10000) / 10000 : null;
  let s = String(v).replace(/[\u00a0\u200b\ufeff]/g, ' ').trim();
  if (!s || RE_SIN_DATO.test(s)) return null;
  // Quitar unidades al final (repetibles por si viene "4,2 mm/s RMS")
  for (let i = 0; i < 2; i++) {
    s = s.replace(/\s*(?:mm\s*\/\s*seg|mm\s*\/\s*s\s*rms|mm\s*\/\s*s|ips|rms|[°º]\s*c|[°º]|c|ge|cf\+|cf)\s*$/i, '').trim();
  }
  if (!s || RE_SIN_DATO.test(s)) return null;
  s = s.replace(/(?<=\d)\s+(?=\d{3}\b)/g, '');
  if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
    s = s.replace(/,/g, '');
  } else if (/^-?\d+,\d+$/.test(s)) {
    s = s.replace(',', '.');
  }
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 10000) / 10000 : null;
}

/**
 * Clasifica el tipo de columna dando prioridad a las unidades explícitas del encabezado
 * (`°C`/`ºC`, `mm/s`, `mm/seg`, `CF+`) antes que términos generales como `rodamiento`.
 * @param {unknown} groupText
 * @param {unknown} labelText
 * @returns {TipoColumnaTag}
 */
export function clasificarTipoColumnaTag(groupText, labelText) {
  const g = String(groupText ?? '').replace(/[\u00a0\u200b\ufeff]/g, ' ').trim();
  const l = String(labelText ?? '').replace(/[\u00a0\u200b\ufeff]/g, ' ').trim();
  const combined = `${g} ${l}`.trim();

  // 0) Columnas de texto identificador (ej. "Punto", "Componente", "Elemento")
  // bajo un grupo como "VIBRACIONES" NUNCA deben clasificarse como métrica.
  if (l && RE_ID_TEXTO.test(l) && !RE_UNIDAD_TEMP.test(l) && !RE_UNIDAD_VIB.test(l) && !RE_UNIDAD_CF.test(l)) {
    if (RE_AVISO.test(l)) return 'aviso';
    if (RE_OBS.test(l)) return 'obs';
    return 'text';
  }

  // 1) Unidad explícita en la etiqueta de la columna (siempre gana)
  if (l) {
    if (RE_UNIDAD_TEMP.test(l)) return 'temp';
    if (RE_UNIDAD_VIB.test(l)) return 'vib';
    if (RE_UNIDAD_CF.test(l)) return 'cf';
    if (RE_AVISO.test(l)) return 'aviso';
    if (RE_OBS.test(l)) return 'obs';
    if (/\bglobal\b/i.test(l)) return 'vib';
  }

  // 2) Eje de vibración explícito en la etiqueta (ej. H, V, A, 1H, M1V, 2A, L/A H)
  if (l && RE_EJE_LABEL.test(l)) {
    if (RE_UNIDAD_TEMP.test(g)) return 'temp';
    if (RE_UNIDAD_CF.test(g)) return 'cf';
    return 'vib';
  }

  // 3) Unidad o tipo explícito en el grupo (cabecera superior)
  if (g) {
    if (RE_UNIDAD_TEMP.test(g)) return 'temp';
    if (RE_UNIDAD_VIB.test(g)) return 'vib';
    if (RE_UNIDAD_CF.test(g)) return 'cf';
    if (RE_AVISO.test(g)) return 'aviso';
    if (RE_OBS.test(g)) return 'obs';
    if (/\bglobal\b/i.test(g)) return 'vib';
  }

  // 4) Términos secundarios (cojinete/rodamiento solo si no parece columna de texto descriptivo)
  if (RE_COJINETE.test(combined) && !RE_NOMBRE_TEXTO_RODAMIENTO.test(l)) {
    return 'cf';
  }
  if (RE_ESTADO_TEXTO.test(combined)) return 'aviso';
  return 'text';
}

/**
 * Calcula estadísticas numéricas sobre los valores de una columna en `rows`.
 * @param {Array<Record<string, any>>} rows
 * @param {string} key
 * @returns {{ totalConDato: number, numericos: number, ratio: number, esSecuencia: boolean }}
 */
function estadisticasColumna(rows, key) {
  let totalConDato = 0;
  let numericos = 0;
  /** @type {number[]} */
  const nums = [];
  for (const r of rows || []) {
    if (!r || typeof r !== 'object') continue;
    const raw = r[key];
    if (esVacioOSinDato(raw)) continue;
    totalConDato++;
    const n = parseNumTag(raw);
    if (n !== null) {
      numericos++;
      nums.push(n);
    }
  }
  const ratio = totalConDato > 0 ? numericos / totalConDato : 0;
  let esSecuencia = false;
  if (nums.length >= 2 && nums.every((n) => Number.isInteger(n) && n >= 1)) {
    const ordenados = [...nums].sort((a, b) => a - b);
    esSecuencia = ordenados[0] === 1 && ordenados.every((n, i) => i === 0 || n === ordenados[i - 1] + 1);
  }
  return { totalConDato, numericos, ratio, esSecuencia };
}

/**
 * Corrige/infiere el tipo efectivo de una columna usando su encabezado y sus valores reales.
 * @param {Record<string, any>} col
 * @param {Array<Record<string, any>>} [rows]
 * @returns {TipoColumnaTag}
 */
export function inferirTipoColumnaEfectivo(col, rows = []) {
  if (!col || typeof col !== 'object') return 'text';
  const orig = /** @type {TipoColumnaTag} */ (col.type || 'text');
  const grp = String(col.group || '');
  const lbl = String(col.label || '').trim();
  const key = String(col.key || '');
  const clasif = clasificarTipoColumnaTag(grp, lbl);
  const stats = key && Array.isArray(rows) && rows.length ? estadisticasColumna(rows, key) : null;

  if (orig === 'vib' || orig === 'temp' || orig === 'cf') {
    // Si es columna identificadora (Punto/Componente/Elemento…) sin unidad explícita y con texto real → text
    if (lbl && RE_ID_TEXTO.test(lbl) && !RE_UNIDAD_TEMP.test(lbl) && !RE_UNIDAD_VIB.test(lbl) && !RE_UNIDAD_CF.test(lbl)
      && stats && stats.totalConDato > 0 && stats.ratio < 0.3) {
      return 'text';
    }
    // Corregir contradicciones explícitas de unidad en label (ej. guardado como cf por "Rodamiento", label = "mm/s")
    if (lbl && RE_UNIDAD_TEMP.test(lbl)) return 'temp';
    if (lbl && RE_UNIDAD_VIB.test(lbl)) return 'vib';
    if (lbl && RE_UNIDAD_CF.test(lbl)) return 'cf';
    // Columna de nombre de rodamiento guardada erróneamente como CF+
    if (orig === 'cf' && RE_NOMBRE_TEXTO_RODAMIENTO.test(lbl) && stats && stats.totalConDato > 0 && stats.ratio < 0.7) {
      return 'text';
    }
    // Si venía como cf pero el clasificador corregido dice vib/temp (sin contradicción en label), respetar el corregido
    if (orig === 'cf' && (clasif === 'vib' || clasif === 'temp')) return clasif;
    return orig;
  }

  if (orig === 'aviso' || orig === 'obs') return orig;

  // orig === 'text' o ausente: re-evaluar (nunca promover si tiene mayormente texto no numérico)
  if (clasif === 'vib' || clasif === 'temp' || clasif === 'cf') {
    if (stats && stats.totalConDato > 0 && stats.ratio < 0.5) {
      return 'text';
    }
    return clasif;
  }
  if (clasif === 'aviso' || clasif === 'obs') return clasif;

  // Respaldo por contenido: columnas de lado/lectura/valor con ≥ 70 % números reales (no numeración 1,2,3…)
  if (stats && stats.totalConDato > 0 && stats.ratio >= 0.7 && !stats.esSecuencia) {
    if (!RE_ID_TEXTO.test(lbl) && RE_CAND_LECTURA.test(lbl)) {
      if (RE_UNIDAD_TEMP.test(grp)) return 'temp';
      if (RE_UNIDAD_CF.test(grp)) return 'cf';
      return 'vib';
    }
  }

  return 'text';
}

/**
 * Construye una sección estándar de pulleys/descansos desde un arreglo legado `pulleys`.
 * @param {any[]} pulleys
 */
function seccionDesdePulleys(pulleys) {
  return {
    id: 'sec-pulleys',
    title: 'Registro vibraciones y temperaturas — pulleys / descansos',
    columns: [
      { key: 'item', group: '', label: 'N°', type: /** @type {TipoColumnaTag} */ ('text'), width: 'w-12' },
      { key: 'elemento', group: '', label: 'Elemento', type: /** @type {TipoColumnaTag} */ ('text') },
      { key: 'laVib', group: 'L/A (Der)', label: 'mm/s', type: /** @type {TipoColumnaTag} */ ('vib') },
      { key: 'laTemp', group: 'L/A (Der)', label: '°C', type: /** @type {TipoColumnaTag} */ ('temp') },
      { key: 'laCf', group: 'L/A (Der)', label: 'CF+', type: /** @type {TipoColumnaTag} */ ('cf') },
      { key: 'lbVib', group: 'L/B (Izq)', label: 'mm/s', type: /** @type {TipoColumnaTag} */ ('vib') },
      { key: 'lbTemp', group: 'L/B (Izq)', label: '°C', type: /** @type {TipoColumnaTag} */ ('temp') },
      { key: 'lbCf', group: 'L/B (Izq)', label: 'CF+', type: /** @type {TipoColumnaTag} */ ('cf') },
      { key: 'aviso', group: '', label: 'Aviso SAP', type: /** @type {TipoColumnaTag} */ ('aviso') },
      { key: 'obs', group: '', label: 'Observaciones', type: /** @type {TipoColumnaTag} */ ('obs') }
    ],
    rows: pulleys.map((p, idx) => ({
      item: String(p && p.item != null ? p.item : idx + 1),
      elemento: (p && p.elemento) || '',
      laVib: (p && p.laVib) ?? '',
      laTemp: (p && p.laTemp) ?? '',
      laCf: (p && p.laCf) ?? '',
      lbVib: (p && p.lbVib) ?? '',
      lbTemp: (p && p.lbTemp) ?? '',
      lbCf: (p && p.lbCf) ?? '',
      aviso: (p && p.aviso) || '',
      obs: (p && p.obs) || ''
    }))
  };
}

/**
 * Construye una sección estándar de puntos desde un arreglo legado `points`.
 * @param {any[]} points
 */
function seccionDesdePoints(points) {
  return {
    id: 'sec-points',
    title: 'Registro por puntos — motor y reductor',
    columns: [
      { key: 'componente', group: '', label: 'Componente', type: /** @type {TipoColumnaTag} */ ('text') },
      { key: 'punto', group: '', label: 'Punto', type: /** @type {TipoColumnaTag} */ ('text') },
      { key: 'vib', group: '', label: 'Valor global (mm/s)', type: /** @type {TipoColumnaTag} */ ('vib') },
      { key: 'temp', group: '', label: 'Temperatura (°C)', type: /** @type {TipoColumnaTag} */ ('temp') },
      { key: 'cf', group: '', label: 'CF+', type: /** @type {TipoColumnaTag} */ ('cf') },
      { key: 'aviso', group: '', label: 'Aviso SAP', type: /** @type {TipoColumnaTag} */ ('aviso') },
      { key: 'obs', group: '', label: 'Observaciones', type: /** @type {TipoColumnaTag} */ ('obs') }
    ],
    rows: points.map((pt) => ({
      componente: (pt && pt.componente) || '',
      punto: (pt && pt.punto) || '',
      vib: (pt && (pt.vib ?? pt.vel ?? pt.rms)) ?? '',
      temp: (pt && pt.temp) ?? '',
      cf: (pt && (pt.cf ?? pt.cfPlus)) ?? '',
      aviso: (pt && pt.aviso) || '',
      obs: (pt && pt.obs) || ''
    }))
  };
}

/**
 * Normaliza las secciones de cualquier registro de `moncon_mediciones_tag_v1`,
 * tolerando arreglos, mapas-objeto RTDB (`{ "0": ... }`), formatos legados
 * (`pulleys`/`points`) y registros planos (`{ fecha, punto, vib, temp, cf }`).
 * También corrige tipos de columna erróneos o perdidos.
 * @param {Record<string, any> | null | undefined} rec
 * @returns {Array<{ id: string, title: string, columns: Array<Record<string, any>>, rows: Array<Record<string, any>> }>}
 */
export function normalizarSeccionesRegistro(rec) {
  if (!rec || typeof rec !== 'object') return [];

  const secRaw = aListaSeguro(rec.sections).filter((s) => s && typeof s === 'object');
  if (secRaw.length) {
    return secRaw.map((sec, sIdx) => {
      const rows = aListaSeguro(sec.rows).filter((r) => r && typeof r === 'object');
      const cols = aListaSeguro(sec.columns)
        .filter((c) => c && typeof c === 'object')
        .map((c) => ({
          ...c,
          type: inferirTipoColumnaEfectivo(c, rows)
        }));
      return {
        ...sec,
        id: String(sec.id || `sec-${sIdx}`),
        title: String(sec.title || `Sección ${sIdx + 1}`),
        columns: cols,
        rows
      };
    });
  }

  /** @type {Array<{ id: string, title: string, columns: Array<Record<string, any>>, rows: Array<Record<string, any>> }>} */
  const out = [];
  const pulleys = aListaSeguro(rec.pulleys).filter((p) => p && typeof p === 'object');
  if (pulleys.length) out.push(seccionDesdePulleys(pulleys));

  const points = aListaSeguro(rec.points).filter((p) => p && typeof p === 'object');
  if (points.length) {
    const tieneCf = points.some((pt) => !esVacioOSinDato(pt.cf ?? pt.cfPlus));
    const secPt = seccionDesdePoints(points);
    if (!tieneCf) {
      secPt.columns = secPt.columns.filter((c) => c.key !== 'cf');
    }
    out.push(secPt);
  }

  if (out.length) return out;

  // Registro plano: { fecha, componente?, punto?, vib/vel/rms, temp, cf, equipoDetenido? }
  const detenido = rec.equipoDetenido === true;
  const valVib = rec.vib ?? rec.vel ?? (detenido ? undefined : rec.rms);
  const valTemp = rec.temp;
  const valCf = rec.cf ?? rec.cfPlus;
  if (parseNumTag(valVib) !== null || parseNumTag(valTemp) !== null || parseNumTag(valCf) !== null) {
    return [seccionDesdePoints([{
      componente: rec.componente || '',
      punto: rec.punto || 'General',
      vib: valVib ?? '',
      temp: valTemp ?? '',
      cf: valCf ?? '',
      aviso: rec.aviso || '',
      obs: rec.obs || ''
    }])];
  }

  return [];
}

/**
 * Clave normalizada del título de una sección, eliminando sufijos variables
 * entre paréntesis al final (ej. `(12-03-2025)` o `(Excel)`).
 * @param {unknown} title
 * @returns {string}
 */
export function claveTituloSeccion(title) {
  let s = String(title ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  // Quitar sufijo variable final entre paréntesis (fecha, nombre de hoja, "excel")
  while (/\s*\([^)]*(?:\d|excel|hoja|sheet|pms|om)[^)]*\)\s*$/i.test(s)) {
    s = s.replace(/\s*\([^)]*(?:\d|excel|hoja|sheet|pms|om)[^)]*\)\s*$/i, '').trim();
  }
  return s.replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Calcula identidad visible y claves de emparejamiento de una fila TAG,
 * ignorando columnas redundantes de `Área`/`Equipo`/`Tag`.
 * @param {{ columns?: Array<Record<string, any>> }} sec
 * @param {Record<string, any>} row
 * @param {number} idx
 * @returns {{ etiqueta: string, claveExacta: string, claveSuelta: string }}
 */
export function identidadFilaTagVisible(sec, row, idx) {
  const cols = Array.isArray(sec && sec.columns) ? sec.columns : [];
  const textCols = cols.filter((c) => {
    if (!c || c.type !== 'text') return false;
    if (!c.group && RE_COL_REDUNDANTE.test(String(c.label || '').trim())) return false;
    return true;
  });
  const partes = textCols
    .map((c) => String((row && row[c.key]) ?? '').replace(/[\u00a0\u200b\ufeff]/g, ' ').trim())
    .filter(Boolean);
  const etiqueta = partes.length ? partes.join(' — ') : `Fila ${idx + 1}`;
  const claveExacta = normTexto(partes.join(' '));
  const sinItem = partes.filter((p) => !/^\d+$/.test(p));
  const claveSuelta = normTexto((sinItem.length ? sinItem : partes).join(' ')) || `fila ${idx + 1}`;
  return { etiqueta, claveExacta: claveExacta || claveSuelta, claveSuelta };
}

/**
 * Cuenta valores numéricos válidos de un registro (total o de una métrica específica).
 * @param {Record<string, any> | null | undefined} rec
 * @param {'vib' | 'temp' | 'cf' | ''} [metricOpcional]
 * @returns {number}
 */
export function contarValoresNumericosRegistro(rec, metricOpcional = '') {
  if (!rec || typeof rec !== 'object') return 0;
  const secs = normalizarSeccionesRegistro(rec);
  let count = 0;
  for (const sec of secs) {
    const metricCols = (sec.columns || []).filter((c) => {
      if (metricOpcional) return c.type === metricOpcional;
      return c.type === 'vib' || c.type === 'temp' || c.type === 'cf';
    });
    for (const row of sec.rows || []) {
      for (const col of metricCols) {
        if (parseNumTag(row[col.key]) !== null) count++;
      }
    }
  }
  return count;
}

/**
 * Elige la métrica a graficar: mantiene `preferida` si tiene datos en el equipo;
 * si no, prueba `vib`, `temp`, `cf` en orden y devuelve la primera con datos.
 * @param {Array<Record<string, any>>} historyList
 * @param {Record<string, any> | null | undefined} activeRecord
 * @param {'vib' | 'temp' | 'cf'} [preferida]
 * @returns {'vib' | 'temp' | 'cf'}
 */
export function elegirMetricaConDatos(historyList, activeRecord, preferida = 'vib') {
  /** @type {Array<'vib' | 'temp' | 'cf'>} */
  const candidatas = [preferida, 'vib', 'temp', 'cf'];
  const orden = candidatas.filter((m, i, arr) => (m === 'vib' || m === 'temp' || m === 'cf') && arr.indexOf(m) === i);
  const todos = [...(activeRecord ? [activeRecord] : []), ...(historyList || [])];
  for (const m of orden) {
    if (todos.some((rec) => contarValoresNumericosRegistro(rec, m) > 0)) {
      return m;
    }
  }
  return preferida;
}

/**
 * Extrae token de lado/eje normalizado para emparejar columnas entre Excel distintos.
 * @param {unknown} group
 * @param {unknown} label
 * @returns {string}
 */
function tokenLadoOEje(group, label) {
  const l = normTexto(label);
  const g = normTexto(group);
  const ambos = `${g} ${l}`.trim();

  if (/(?:^|\s)(?:l\s*\/\s*[ad]|lado\s*[ad]|lado\s*derech\w*|der\.?)(?:\s|$)/.test(ambos)) {
    const eje = l.match(/\b([hva])\b/);
    return eje ? `LA_${eje[1].toUpperCase()}` : 'LA';
  }
  if (/(?:^|\s)(?:l\s*\/\s*[bi]|lado\s*[bi]|lado\s*izquierd\w*|izq\.?)(?:\s|$)/.test(ambos)) {
    const eje = l.match(/\b([hva])\b/);
    return eje ? `LB_${eje[1].toUpperCase()}` : 'LB';
  }
  const mEje = l.match(/^(?:\d+\s*)?(h|v|a|horiz\w*|vert\w*|axial|radial)$/);
  if (mEje) {
    const ch = mEje[1][0].toUpperCase();
    return ch === 'R' ? 'H' : ch;
  }
  return '';
}

/**
 * @typedef {{
 *   key: string,
 *   label: string,
 *   secKey: string,
 *   secTitle: string,
 *   rowExacta: string,
 *   rowSuelta: string,
 *   rowIdx: number,
 *   colKey: string,
 *   colGroup: string,
 *   colLabel: string,
 *   metric: 'vib' | 'temp' | 'cf'
 * }} OpcionPuntoGrafico
 */

/**
 * Genera la unión ordenada y sin duplicados de todos los puntos/columnas disponibles
 * para la métrica indicada en `[activeRecord, ...historyList]`.
 * @param {{
 *   historyList?: Array<Record<string, any>>,
 *   activeRecord?: Record<string, any> | null,
 *   metric?: 'vib' | 'temp' | 'cf'
 * }} o
 * @returns {OpcionPuntoGrafico[]}
 */
export function listarOpcionesPuntoGrafico({ historyList = [], activeRecord = null, metric = 'vib' } = {}) {
  const recs = [];
  const vistosRec = new Set();
  const agregarRec = (/** @type {any} */ r) => {
    if (!r || typeof r !== 'object') return;
    const rid = r.id ? String(r.id) : '';
    if (rid) {
      if (vistosRec.has(rid)) return;
      vistosRec.add(rid);
    }
    recs.push(r);
  };
  agregarRec(activeRecord);
  (historyList || []).forEach(agregarRec);

  /** @type {Map<string, OpcionPuntoGrafico>} */
  const mapa = new Map();

  for (const rec of recs) {
    const secs = normalizarSeccionesRegistro(rec);
    secs.forEach((sec) => {
      const secKey = claveTituloSeccion(sec.title);
      const metricCols = (sec.columns || []).filter((c) => c.type === metric);
      if (!metricCols.length) return;

      // Contar cuántas columnas comparten grupo dentro de la misma sección
      /** @type {Record<string, number>} */
      const countPorGrupo = {};
      metricCols.forEach((c) => {
        const gk = normTexto(c.group);
        countPorGrupo[gk] = (countPorGrupo[gk] || 0) + 1;
      });

      (sec.rows || []).forEach((row, rIdx) => {
        const id = identidadFilaTagVisible(sec, row, rIdx);
        metricCols.forEach((col) => {
          const gNorm = normTexto(col.group);
          const lNorm = normTexto(col.label);
          const tok = tokenLadoOEje(col.group, col.label);
          const canonCol = tok || (metricCols.length === 1 ? 'SINGLE' : `${gNorm}|${lNorm}`);
          const key = `PT::${id.claveSuelta}::${canonCol}::${metric}`;
          if (mapa.has(key)) return;

          const multiEnGrupo = (countPorGrupo[gNorm] || 0) > 1;
          const colGroup = String(col.group || '').trim();
          const colLabel = String(col.label || '').trim();
          let sufijo = '';
          if (colGroup && multiEnGrupo && colLabel) {
            sufijo = `${colGroup} · ${colLabel}`;
          } else if (colGroup) {
            sufijo = colGroup;
          } else if (multiEnGrupo && colLabel) {
            sufijo = colLabel;
          }
          const label = sufijo ? `${id.etiqueta} — ${sufijo}` : id.etiqueta;

          mapa.set(key, {
            key,
            label,
            secKey,
            secTitle: sec.title,
            rowExacta: id.claveExacta,
            rowSuelta: id.claveSuelta,
            rowIdx: rIdx,
            colKey: String(col.key || ''),
            colGroup,
            colLabel,
            metric
          });
        });
      });
    });
  }

  return Array.from(mapa.values());
}

/**
 * Busca la columna de una métrica que mejor coincida con el descriptor.
 * @param {{ columns?: Array<Record<string, any>> }} sec
 * @param {{ colKey?: string, colGroup?: string, colLabel?: string }} desc
 * @param {'vib' | 'temp' | 'cf'} metric
 * @returns {Record<string, any> | null}
 */
function buscarColumnaMetrica(sec, desc, metric) {
  const cols = (sec.columns || []).filter((c) => c.type === metric);
  if (!cols.length) return null;

  const gDesc = normTexto(desc.colGroup);
  const lDesc = normTexto(desc.colLabel);
  const tokDesc = tokenLadoOEje(desc.colGroup, desc.colLabel);

  // 1) Coincidencia exacta (grupo, etiqueta)
  const exacta = cols.find((c) => normTexto(c.group) === gDesc && normTexto(c.label) === lDesc);
  if (exacta) return exacta;

  // 2) Misma etiqueta y grupo compatible
  if (lDesc) {
    const porLabel = cols.find((c) => normTexto(c.label) === lDesc && (!gDesc || !normTexto(c.group) || normTexto(c.group) === gDesc));
    if (porLabel) return porLabel;
  }

  // 3) Misma clave de columna si tiene la misma métrica y no contradice el lado/eje
  if (desc.colKey) {
    const porKey = cols.find((c) => String(c.key || '') === String(desc.colKey));
    if (porKey) {
      const tokCand = tokenLadoOEje(porKey.group, porKey.label);
      if (!tokDesc || !tokCand || tokDesc === tokCand) return porKey;
    }
  }

  // 4) Mismo token de lado/eje (ej. L/D ↔ L/A, L/I ↔ L/B, H ↔ H)
  if (tokDesc) {
    const porTok = cols.find((c) => tokenLadoOEje(c.group, c.label) === tokDesc);
    if (porTok) return porTok;
  }

  // 5) Única columna de la métrica en el mismo grupo
  if (gDesc) {
    const delGrupo = cols.filter((c) => normTexto(c.group) === gDesc);
    if (delGrupo.length === 1) return delGrupo[0];
  }

  // 6) Única columna de la métrica en toda la sección sin conflicto de lado/eje
  if (cols.length === 1) {
    const tokCand = tokenLadoOEje(cols[0].group, cols[0].label);
    if (!tokDesc || !tokCand || tokDesc === tokCand) return cols[0];
  }

  return null;
}

/**
 * Extrae el valor numérico de un punto desde una sección específica.
 * Cuando `permitirIndice` es `false`, exige coincidencia de identidad de fila.
 * @param {{ title: string, columns: Array<Record<string, any>>, rows: Array<Record<string, any>> }} sec
 * @param {{ rowExacta?: string, rowSuelta?: string, rowIdx?: number, colKey?: string, colGroup?: string, colLabel?: string }} desc
 * @param {'vib' | 'temp' | 'cf'} metric
 * @param {boolean} [permitirIndice]
 * @returns {number | null}
 */
function extraerDeSeccion(sec, desc, metric, permitirIndice = true) {
  const col = buscarColumnaMetrica(sec, desc, metric);
  if (!col) return null;
  const rows = sec.rows || [];
  let row = null;
  if (desc.rowExacta) {
    row = rows.find((r, i) => identidadFilaTagVisible(sec, r, i).claveExacta === desc.rowExacta) || null;
  }
  if (!row && desc.rowSuelta) {
    row = rows.find((r, i) => identidadFilaTagVisible(sec, r, i).claveSuelta === desc.rowSuelta) || null;
  }
  if (!row && permitirIndice && typeof desc.rowIdx === 'number' && rows[desc.rowIdx]) {
    const cand = rows[desc.rowIdx];
    const idCand = identidadFilaTagVisible(sec, cand, desc.rowIdx);
    // Fallback por índice solo si la fila no contradice claramente la identidad buscada
    if (!desc.rowSuelta || idCand.claveSuelta === desc.rowSuelta || /^fila \d+$/.test(idCand.claveSuelta)) {
      row = cand;
    }
  }
  return row ? parseNumTag(row[col.key]) : null;
}

/**
 * Extrae el valor numérico de un punto dentro de todos los registros de una misma fecha.
 * Pasada 1: secciones con el mismo `secKey`.
 * Pasada 2: otras secciones exigiendo coincidencia estricta de identidad de fila.
 * @param {Array<{ secs: ReturnType<typeof normalizarSeccionesRegistro> }>} recsDelDia
 * @param {OpcionPuntoGrafico} opt
 * @returns {number | null}
 */
function extraerDeCubo(recsDelDia, opt) {
  // Pasada 1: misma sección lógica
  for (const item of recsDelDia) {
    const secs = item.secs;
    if (!secs.length) continue;
    const candidatos = opt.secKey
      ? secs.filter((s) => claveTituloSeccion(s.title) === opt.secKey)
      : secs;
    for (const sec of candidatos) {
      const val = extraerDeSeccion(sec, opt, opt.metric, true);
      if (val !== null) return val;
    }
  }
  // Pasada 2: otra sección (por título distinto entre hojas), exigiendo identidad estricta de fila
  for (const item of recsDelDia) {
    for (const sec of item.secs) {
      if (opt.secKey && claveTituloSeccion(sec.title) === opt.secKey) continue;
      const val = extraerDeSeccion(sec, opt, opt.metric, false);
      if (val !== null) return val;
    }
  }
  return null;
}

/**
 * Resuelve un selector legado `SEC::sIdx::rIdx::grpName` a una opción válida si existe.
 * @param {string} legacyKey
 * @param {Record<string, any> | null} activeRecord
 * @param {'vib' | 'temp' | 'cf'} metric
 * @returns {OpcionPuntoGrafico | null}
 */
function resolverLegacyKey(legacyKey, activeRecord, metric) {
  if (!legacyKey || !legacyKey.startsWith('SEC::') || !activeRecord) return null;
  const [, sIdxStr, rIdxStr, grpName] = legacyKey.split('::');
  const sIdx = Number(sIdxStr);
  const rIdx = Number(rIdxStr);
  const secs = normalizarSeccionesRegistro(activeRecord);
  const sec = secs[sIdx];
  const row = sec && sec.rows && sec.rows[rIdx];
  if (!sec || !row) return null;
  const col = (sec.columns || []).find((c) => c.type === metric && (!grpName || normTexto(c.group) === normTexto(grpName)));
  if (!col) return null;
  const id = identidadFilaTagVisible(sec, row, rIdx);
  return {
    key: legacyKey,
    label: col.group ? `${id.etiqueta} — ${col.group}` : id.etiqueta,
    secKey: claveTituloSeccion(sec.title),
    secTitle: sec.title,
    rowExacta: id.claveExacta,
    rowSuelta: id.claveSuelta,
    rowIdx: rIdx,
    colKey: String(col.key || ''),
    colGroup: String(col.group || ''),
    colLabel: String(col.label || ''),
    metric
  };
}

/**
 * Nivel simple de severidad respecto a `rules` (`{ bueno, satisf, insat }`).
 * @param {number} val
 * @param {{ bueno?: number, satisf?: number, insat?: number } | null | undefined} rules
 * @returns {number}
 */
function nivelSeveridadSimple(val, rules) {
  if (!rules) return 0;
  if (rules.insat != null && val > rules.insat) return 4;
  if (rules.satisf != null && val > rules.satisf) return 3;
  if (rules.bueno != null && val > rules.bueno) return 2;
  return 1;
}

/**
 * Agrupa los registros por fecha ISO (fuera los que no tienen ningún valor numérico) y los
 * ordena: sin fecha primero, luego cronológico ascendente. Base común de
 * `construirDatosGraficoTag` y `seriesTodosLosPuntosTag`.
 * @param {Array<Record<string, any>>} historyList
 * @param {Record<string, any> | null} activeRecord
 * @param {'vib' | 'temp' | 'cf'} metric
 */
function cubosPorFechaTag(historyList, activeRecord, metric) {
  const todosRaw = [];
  const idsVistos = new Set();
  const incluir = (/** @type {any} */ r) => {
    if (!r || typeof r !== 'object') return;
    const rid = r.id ? String(r.id) : '';
    if (rid) {
      if (idsVistos.has(rid)) return;
      idsVistos.add(rid);
    }
    todosRaw.push(r);
  };
  (historyList || []).forEach(incluir);
  incluir(activeRecord);

  // Agrupar por fecha ISO normalizada (excluyendo registros completamente vacíos)
  /** @type {Map<string, { fechaIso: string, etiquetaSinFecha: string, recs: Array<{ rec: Record<string, any>, secs: ReturnType<typeof normalizarSeccionesRegistro> }>, evento: string, esLineaBase: boolean, tieneMetrica: boolean }>} */
  const porFecha = new Map();

  todosRaw.forEach((rec) => {
    const secs = normalizarSeccionesRegistro(rec);
    const tieneAlguno = contarValoresNumericosRegistro(rec) > 0;
    if (!tieneAlguno) return;
    const { fechaIso: fIso, etiquetaSinFecha } = extraerFechaYEtiquetaRegistro(rec);
    const bucketKey = fIso || `__sinfecha__${String(rec.id || porFecha.size)}`;
    if (!porFecha.has(bucketKey)) {
      porFecha.set(bucketKey, {
        fechaIso: fIso,
        etiquetaSinFecha,
        recs: [],
        evento: '',
        esLineaBase: false,
        tieneMetrica: false
      });
    }
    const b = /** @type {NonNullable<ReturnType<typeof porFecha.get>>} */ (porFecha.get(bucketKey));
    b.recs.push({ rec, secs });
    if (!b.etiquetaSinFecha && etiquetaSinFecha) b.etiquetaSinFecha = etiquetaSinFecha;
    if (!b.evento && rec.evento) b.evento = String(rec.evento).trim();
    if (rec.esLineaBase) b.esLineaBase = true;
    if (contarValoresNumericosRegistro(rec, metric) > 0) b.tieneMetrica = true;
  });

  // Ordenar cronológicamente ascendente (sin fecha ANTES de las fechas conocidas,
  // para que la medición fechada más reciente quede en el extremo derecho).
  return Array.from(porFecha.values()).sort((a, b) => {
    if (a.fechaIso && b.fechaIso) return a.fechaIso.localeCompare(b.fechaIso);
    if (!a.fechaIso && b.fechaIso) return -1;
    if (a.fechaIso && !b.fechaIso) return 1;
    return 0;
  });
}

/**
 * Construye los datos listos para graficar en Chart.js para cualquier equipo TAG.
 * @param {{
 *   historyList?: Array<Record<string, any>>,
 *   activeRecord?: Record<string, any> | null,
 *   prevRecord?: Record<string, any> | null,
 *   selectedKey?: string,
 *   metric?: 'vib' | 'temp' | 'cf',
 *   rules?: { bueno?: number, satisf?: number, insat?: number } | null,
 *   chartFrom?: string,
 *   chartTo?: string,
 *   rangeLimit?: number,
 *   corteFecha?: string,
 *   formatFecha?: (fechaIso: string) => string
 * }} o
 * @returns {{
 *   labels: string[],
 *   series: Array<{ label: string, data: Array<number | null>, diff: number }>,
 *   opciones: OpcionPuntoGrafico[],
 *   tieneDatos: boolean,
 *   mensajeVacio: string,
 *   totalFechas: number,
 *   metricaUsada: 'vib' | 'temp' | 'cf'
 * }}
 */
export function construirDatosGraficoTag({
  historyList = [],
  activeRecord = null,
  selectedKey = '__changed__',
  metric = 'vib',
  rules = null,
  chartFrom = '',
  chartTo = '',
  rangeLimit = 0,
  corteFecha = '',
  formatFecha = (f) => f || 'Sin fecha'
} = {}) {
  const opciones = listarOpcionesPuntoGrafico({ historyList, activeRecord, metric });
  const activeId = activeRecord && activeRecord.id ? String(activeRecord.id) : '';
  const activeFechaIso = activeRecord ? extraerFechaYEtiquetaRegistro(activeRecord).fechaIso : '';
  let buckets = cubosPorFechaTag(historyList, activeRecord, metric);

  if (!buckets.length) {
    return {
      labels: [],
      series: [],
      opciones,
      tieneDatos: false,
      mensajeVacio: 'Este equipo no tiene mediciones numéricas para graficar.',
      totalFechas: 0,
      metricaUsada: metric
    };
  }

  const fromNorm = fechaOrdenIso(chartFrom);
  const toNorm = fechaOrdenIso(chartTo);
  if (fromNorm || toNorm) {
    buckets = buckets.filter((b) => {
      if (!b.fechaIso) return false;
      if (fromNorm && b.fechaIso < fromNorm) return false;
      if (toNorm && b.fechaIso > toNorm) return false;
      return true;
    });
  } else if (corteFecha) {
    const corteNorm = fechaOrdenIso(corteFecha);
    if (corteNorm) {
      const post = buckets.filter((b) => b.fechaIso && b.fechaIso >= corteNorm);
      // Aplicar el corte solo si los registros posteriores realmente traen datos de esta métrica
      if (post.some((b) => b.tieneMetrica)) {
        buckets = post;
      }
    }
  }

  if (!buckets.length) {
    return {
      labels: [],
      series: [],
      opciones,
      tieneDatos: false,
      mensajeVacio: 'No hay mediciones dentro del rango de fechas seleccionado.',
      totalFechas: 0,
      metricaUsada: metric
    };
  }

  if (rangeLimit > 0 && buckets.length > rangeLimit) {
    if (!fromNorm && !toNorm) {
      let activeBucketIdx = -1;
      if (activeId) {
        activeBucketIdx = buckets.findIndex((b) => b.recs.some((item) => item.rec && String(item.rec.id || '') === activeId));
      }
      if (activeBucketIdx < 0 && activeFechaIso) {
        activeBucketIdx = buckets.findIndex((b) => b.fechaIso === activeFechaIso);
      }
      if (activeBucketIdx >= 0) {
        if (activeBucketIdx + 1 >= Math.min(rangeLimit, buckets.length)) {
          buckets = buckets.slice(Math.max(0, activeBucketIdx + 1 - rangeLimit), activeBucketIdx + 1);
        } else if (activeBucketIdx === 0 && buckets.length > 1) {
          // Evitar colapsar a 1 solo punto aislado cuando hay más mediciones
          buckets = buckets.slice(0, Math.min(buckets.length, rangeLimit));
        } else {
          buckets = buckets.slice(0, activeBucketIdx + 1);
        }
      } else {
        buckets = buckets.slice(-rangeLimit);
      }
    } else {
      buckets = buckets.slice(-rangeLimit);
    }
  }

  const labels = buckets.map((b) => {
    const fTxt = b.fechaIso ? formatFecha(b.fechaIso) : (b.etiquetaSinFecha || 'Sin fecha');
    return `${b.esLineaBase ? '[BASE] ' : ''}${b.evento ? `${fTxt} (${b.evento.slice(0, 14)})` : fTxt}`;
  });

  const nombreMetrica = metric === 'temp' ? 'Temperatura (°C)' : metric === 'cf' ? 'CF+' : 'Vibración (mm/s)';

  /** @type {Array<{ label: string, data: Array<number | null>, diff: number }>} */
  const series = [];

  if (!selectedKey || selectedKey === '__changed__') {
    /** @type {Array<{ opt: OpcionPuntoGrafico, data: Array<number | null>, diff: number, score: number, maxVal: number, hasChange: boolean }>} */
    const candidatos = [];
    for (const opt of opciones) {
      const data = buckets.map((b) => extraerDeCubo(b.recs, opt));
      const noNulos = data
        .map((v, idx) => ({ v, idx }))
        .filter((x) => x.v !== null);
      if (!noNulos.length) continue;

      const maxVal = Math.max(...noNulos.map((x) => /** @type {number} */ (x.v)));
      const ult = /** @type {number} */ (noNulos[noNulos.length - 1].v);
      const ev = nivelSeveridadSimple(ult, rules);
      let diff = 0;
      let hasChange = false;
      let score = maxVal + ev * 10;

      if (noNulos.length >= 2) {
        const prev = /** @type {number} */ (noNulos[noNulos.length - 2].v);
        if (ult !== prev) {
          hasChange = true;
          diff = Math.round((ult - prev) * 100) / 100;
          const absDiff = Math.abs(ult - prev);
          const pctDiff = prev !== 0 ? Math.abs((ult - prev) / prev) : absDiff;
          score = (absDiff + pctDiff * 5) * (ev >= 3 ? 2 : 1);
        }
      }

      candidatos.push({ opt, data, diff, score, maxVal, hasChange });
    }

    const deduplicar = (/** @type {typeof candidatos} */ lista) => {
      const vistos = new Set();
      return lista.filter((c) => {
        const firma = `${c.opt.rowSuelta}::${c.data.join(',')}`;
        if (vistos.has(firma)) return false;
        vistos.add(firma);
        return true;
      });
    };

    const cambiaron = deduplicar(candidatos.filter((c) => c.hasChange).sort((a, b) => b.score - a.score));
    const seleccionados = cambiaron.length
      ? cambiaron.slice(0, 6)
      : deduplicar(candidatos.sort((a, b) => b.score - a.score)).slice(0, 6);

    for (const item of seleccionados) {
      const diffTxt = item.diff > 0 ? ` (▲+${item.diff})` : item.diff < 0 ? ` (▼${item.diff})` : '';
      series.push({
        label: `${item.opt.label}${diffTxt}`,
        data: item.data,
        diff: item.diff
      });
    }
  } else {
    const opt = opciones.find((o) => o.key === selectedKey) || resolverLegacyKey(selectedKey, activeRecord, metric);
    if (opt) {
      const data = buckets.map((b) => extraerDeCubo(b.recs, opt));
      if (data.some((v) => v !== null)) {
        series.push({
          label: opt.label,
          data,
          diff: 0
        });
      }
    }
  }

  return {
    labels,
    series,
    opciones,
    tieneDatos: series.length > 0,
    mensajeVacio: series.length > 0
      ? ''
      : `Sin datos numéricos de ${nombreMetrica} para la selección actual.`,
    totalFechas: buckets.length,
    metricaUsada: metric
  };
}

/**
 * Serie de TODOS los puntos de un equipo en una sola pasada: la misma lectura que
 * `construirDatosGraficoTag` con `selectedKey` = cada opción (mismas secciones, lados y
 * fechas), pero normalizando cada registro una vez. Solo fechas ISO conocidas; cada serie
 * trae un valor por fecha (null si ese día no tiene el punto). Para análisis de muchos
 * equipos a la vez (p. ej. «Fuera de su grupo»); no reemplaza al gráfico.
 * @param {{ historyList?: Array<Record<string, any>>, metric?: 'vib' | 'temp' | 'cf' }} o
 * @returns {{ fechas: string[], series: Array<{ opcion: OpcionPuntoGrafico, data: Array<number | null> }> }}
 */
export function seriesTodosLosPuntosTag({ historyList = [], metric = 'vib' } = {}) {
  const opciones = listarOpcionesPuntoGrafico({ historyList, activeRecord: null, metric });
  const buckets = cubosPorFechaTag(historyList, null, metric).filter((b) => b.fechaIso);
  const fechas = buckets.map((b) => b.fechaIso);
  const series = [];
  for (const opcion of opciones) {
    const data = buckets.map((b) => extraerDeCubo(b.recs, opcion));
    if (data.some((v) => v !== null)) series.push({ opcion, data });
  }
  return { fechas, series };
}
