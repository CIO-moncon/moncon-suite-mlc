// @ts-check
// ============================================================================
// tribologia-core.js — Motor determinista de análisis tribológico
// ----------------------------------------------------------------------------
// Fuente única de verdad para evaluación de muestras de aceite industrial:
//   - Parseo numérico con preservación de <LD (bajo límite de detección)
//   - Unidades de agua unificadas (ppm y % equivalentes)
//   - Bandas bidireccionales de viscosidad (ISO 3448 / ASTM D7720 ±10% / ±15%)
//   - Escala logarítmica ISO 4406 (base 2: Alerta = C − 1, Crítico = C)
//   - Límites de alerta ASTM D7720 (75% del crítico en lugar del 95%)
//   - Aditivos bidireccionales vs línea base (−20%/−35% y +35%/+50%)
//   - Correlación en 4 pilares (ISO 18436-4) y matriz unívoca de veredicto
// Sin dependencias de DOM ni Firebase.
// ============================================================================

/** @typedef {'normal' | 'alerta' | 'critico'} EstadoVeredicto */
/** @typedef {'desgaste' | 'ferro' | 'contaminacion' | 'iso' | 'particulas' | 'viscosidad' | 'degradacion' | 'aditivos' | 'otra'} CategoriaVariable */
/** @typedef {'upper' | 'band' | 'iso_channel' | 'iso_code' | 'additive_band'} ModoLimite */

/**
 * @typedef {Object} LecturaParseada
 * @property {number | null} value
 * @property {boolean} belowDetection
 * @property {boolean} aboveDetection
 * @property {string} raw
 */

/**
 * @typedef {Object} IdentidadVariable
 * @property {string} canon
 * @property {CategoriaVariable} categoria
 * @property {string} unidad
 * @property {boolean} esPorcentajeAgua
 * @property {boolean} primaria
 */

/**
 * @typedef {Object} CodigoIso4406
 * @property {number} c4
 * @property {number} c6
 * @property {number} c14
 * @property {string} texto
 */

/**
 * @typedef {Object} LimiteResuelto
 * @property {ModoLimite} mode
 * @property {string} source
 * @property {string} unit
 * @property {string} texto
 * @property {number | null} [warn]
 * @property {number | null} [crit]
 * @property {number | null} [nominal]
 * @property {number | null} [warnLow]
 * @property {number | null} [warnHigh]
 * @property {number | null} [critLow]
 * @property {number | null} [critHigh]
 * @property {[number, number, number]} [targetIso]
 * @property {[number, number, number]} [warnIso]
 * @property {[number, number, number]} [critIso]
 */

/**
 * @typedef {Object} EvaluacionVariable
 * @property {0 | 1 | 2 | 3} level
 * @property {'S/D' | 'Normal' | 'Alerta' | 'Crítico'} state
 * @property {'' | 'sev-normal' | 'sev-alerta' | 'sev-critico'} cls
 * @property {number | null} value
 * @property {boolean} belowDetection
 * @property {boolean} aboveDetection
 * @property {string} canon
 * @property {CategoriaVariable} categoria
 * @property {LimiteResuelto | null} limit
 * @property {'normal' | 'alto' | 'bajo'} direction
 * @property {number | null} pctOfLimit
 * @property {number | null} pctDev
 * @property {number | null} waterPpm
 * @property {number | null} isoDelta
 * @property {string} detail
 */

/**
 * @typedef {Object} ContextoLimite
 * @property {Record<string, any>} [meta]
 * @property {number | null} [baselineVal]
 * @property {number | null} [historicMedian]
 */

/**
 * @typedef {Object} EstadisticaVariable
 * @property {number} n
 * @property {number} mean
 * @property {number} sigma
 * @property {boolean} saltoEstadistico
 */

/** @type {Readonly<Record<string, { warn: number, crit: number, unit: string }>>} */
export const DEFAULT_REF_LIMITS = Object.freeze({
  fe: { warn: 70, crit: 100, unit: 'ppm' },
  cr: { warn: 5, crit: 15, unit: 'ppm' },
  ni: { warn: 5, crit: 15, unit: 'ppm' },
  cu: { warn: 35, crit: 50, unit: 'ppm' },
  pb: { warn: 15, crit: 20, unit: 'ppm' },
  sn: { warn: 10, crit: 20, unit: 'ppm' },
  al: { warn: 15, crit: 25, unit: 'ppm' },
  ti: { warn: 5, crit: 15, unit: 'ppm' },
  ag: { warn: 3, crit: 10, unit: 'ppm' },
  si: { warn: 25, crit: 35, unit: 'ppm' },
  na: { warn: 15, crit: 30, unit: 'ppm' },
  k: { warn: 15, crit: 30, unit: 'ppm' },
  agua: { warn: 200, crit: 500, unit: 'ppm' },
  glicol: { warn: 50, crit: 200, unit: 'ppm' },
  pq: { warn: 200, crit: 500, unit: 'PQ' },
  tan: { warn: 1.5, crit: 2.5, unit: 'mg KOH/g' },
  oxidacion: { warn: 15, crit: 25, unit: 'A/cm' },
  nitracion: { warn: 15, crit: 25, unit: 'A/cm' },
  sulfatacion: { warn: 20, crit: 30, unit: 'A/cm' },
  iso_4: { warn: 23, crit: 24, unit: 'ISO' },
  iso_6: { warn: 20, crit: 21, unit: 'ISO' },
  iso_14: { warn: 17, crit: 18, unit: 'ISO' },
  part_gt100: { warn: 10, crit: 30, unit: 'p/ml' },
  part_50_100: { warn: 50, crit: 150, unit: 'p/ml' },
  part_wear: { warn: 100, crit: 300, unit: 'p/ml' },
  part_gen: { warn: 400, crit: 800, unit: 'p/ml' }
});

/** @type {readonly [number, number, number]} */
const DEFAULT_ISO_TRIPLE_TARGET = Object.freeze([22, 19, 16]);
/** @type {readonly [number, number, number]} */
const DEFAULT_ISO_TRIPLE_WARN = Object.freeze([23, 20, 17]);
/** @type {readonly [number, number, number]} */
const DEFAULT_ISO_TRIPLE_CRIT = Object.freeze([24, 21, 18]);

const ISO_VG_VALIDOS = new Set([22, 32, 46, 68, 100, 150, 220, 320, 460, 680, 1000, 1500]);

/** @type {Readonly<Record<string, number>>} */
const MAPA_SHC_VG = Object.freeze({
  '624': 32,
  '625': 46,
  '626': 68,
  '627': 100,
  '629': 150,
  '630': 220,
  '632': 320,
  '634': 460,
  '636': 680,
  '639': 1000
});

const RE_SIN_DATO = /^(?:\?|-|—|sinreg|no\s*se\s*analiza|no\s*se\s*pasa|sin\s*insumos|q\d+|n\/a|n\/d|nd|s\/m|s\/d|trazas?)$/i;

/**
 * Quita tildes, pasa a minúsculas y compacta espacios.
 * @param {unknown} s
 * @returns {string}
 */
function normalizar(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Redondea un número a los decimales indicados.
 * @param {number} n
 * @param {number} [dec=2]
 * @returns {number}
 */
function redondear(n, dec = 2) {
  const f = 10 ** dec;
  return Math.round(n * f) / f;
}

/**
 * Formatea un número con coma decimal chilena.
 * @param {number} n
 * @param {number} [dec=1]
 * @returns {string}
 */
function fmtCl(n, dec = 1) {
  if (!Number.isFinite(n)) return '—';
  const entero = Math.abs(n - Math.round(n)) < 0.005;
  const fixed = entero ? String(Math.round(n)) : n.toFixed(dec).replace(/\.?0+$/, '');
  return fixed.replace('.', ',');
}

/**
 * Formatea una fecha YYYY-MM-DD como dd-mm-aa.
 * @param {string | undefined} ymd
 * @returns {string}
 */
function fmtFechaCorta(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd || 'sin fecha';
  const [y, m, d] = ymd.split('-');
  return `${d}-${m}-${y.slice(-2)}`;
}

/**
 * Escapa texto para inclusión segura en HTML.
 * @param {unknown} s
 * @returns {string}
 */
function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Parsea una lectura de laboratorio preservando indicadores de detección (<LD y >LD).
 * @param {unknown} raw
 * @returns {LecturaParseada}
 */
export function parseLectura(raw) {
  if (raw === null || raw === undefined) {
    return { value: null, belowDetection: false, aboveDetection: false, raw: '' };
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return { value: null, belowDetection: false, aboveDetection: false, raw: '' };
    return { value: redondear(raw, 4), belowDetection: false, aboveDetection: false, raw: String(raw) };
  }
  const s = String(raw).trim();
  if (!s || RE_SIN_DATO.test(s)) {
    return { value: null, belowDetection: false, aboveDetection: false, raw: s };
  }

  let cleaned = s.replace(/\*+$/g, '').trim();
  let belowDetection = false;
  let aboveDetection = false;

  const ltMatch = cleaned.match(/^<\s*=?\s*([0-9.,\s]+)(?:\s*(?:ppm|cst|%|mg\s*koh\/g|mgkoh\/g|mg\/l|a\/cm|abs\/cm|abs\/0\.1mm|p\/ml|um|µm|°c))?$/i);
  if (ltMatch) {
    belowDetection = true;
    cleaned = ltMatch[1].trim();
  } else {
    const gtMatch = cleaned.match(/^>\s*=?\s*([0-9.,\s]+)(?:\s*(?:ppm|cst|%|mg\s*koh\/g|mgkoh\/g|mg\/l|a\/cm|abs\/cm|abs\/0\.1mm|p\/ml|um|µm|°c))?$/i);
    if (gtMatch) {
      aboveDetection = true;
      cleaned = gtMatch[1].trim();
    } else {
      cleaned = cleaned.replace(/\s*(?:ppm|cst|%|mg\s*koh\/g|mgkoh\/g|mg\/l|a\/cm|abs\/cm|abs\/0\.1mm|p\/ml|um|µm|°c)$/i, '').trim();
    }
  }

  cleaned = cleaned.replace(/(?<=\d)\s+(?=\d{3}\b)/g, '');
  if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/,/g, '');
  } else if (/^-?\d+,\d+$/.test(cleaned)) {
    cleaned = cleaned.replace(',', '.');
  }

  const n = Number(cleaned);
  if (!Number.isFinite(n)) {
    return { value: null, belowDetection: false, aboveDetection: false, raw: s };
  }
  return { value: redondear(n, 4), belowDetection, aboveDetection, raw: s };
}

/**
 * Extrae únicamente el valor numérico de una lectura de laboratorio.
 * @param {unknown} raw
 * @returns {number | null}
 */
export function parseNum(raw) {
  return parseLectura(raw).value;
}

/**
 * Parsea un código de limpieza ISO 4406 (ej. "20/18/15").
 * @param {unknown} raw
 * @returns {CodigoIso4406 | null}
 */
export function parsearCodigoIso4406(raw) {
  const s = String(raw ?? '').trim();
  const m = s.match(/(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{1,2})/);
  if (!m) return null;
  const c4 = Number(m[1]);
  const c6 = Number(m[2]);
  const c14 = Number(m[3]);
  if (![c4, c6, c14].every((x) => Number.isFinite(x) && x >= 1 && x <= 30)) return null;
  return { c4, c6, c14, texto: `${c4}/${c6}/${c14}` };
}

/**
 * Extrae el grado de viscosidad ISO VG nominal a 40 °C (ISO 3448) desde el nombre del lubricante.
 * @param {unknown} textoLubricante
 * @returns {number | null}
 */
export function parsearGradoIsoVg(textoLubricante) {
  const s = String(textoLubricante ?? '').trim();
  if (!s) return null;

  const vgMatch = s.match(/(?:ISO\s*)?VG\s*[-:]?\s*(\d{2,4})\b/i);
  if (vgMatch) {
    const g = Number(vgMatch[1]);
    if (ISO_VG_VALIDOS.has(g)) return g;
  }

  const shcMatch = s.match(/\bSHC\s*(624|625|626|627|629|630|632|634|636|639)\b/i);
  if (shcMatch && MAPA_SHC_VG[shcMatch[1]]) return MAPA_SHC_VG[shcMatch[1]];

  const matches = s.match(/\b(\d{2,4})\b/g) || [];
  for (let i = matches.length - 1; i >= 0; i--) {
    const g = Number(matches[i]);
    if (ISO_VG_VALIDOS.has(g)) return g;
  }
  return null;
}

/**
 * Identifica la variable tribológica, su categoría, unidad y si es parámetro primario.
 * @param {{ name?: string, group?: string, sublabel?: string, limit?: string | number | null, unidad?: string }} v
 * @returns {IdentidadVariable}
 */
export function identificarVariable(v) {
  const name = normalizar(v && v.name);
  const sub = normalizar(v && v.sublabel);
  const grp = normalizar(v && v.group);
  const lim = normalizar(v && v.limit);
  const uni = normalizar(v && v.unidad);
  const full = `${name} ${sub}`.trim();

  // Partículas por rango antes de canales ISO para que ">100" o "50-100" no se confundan
  if (/>\s*100\b/.test(sub) || (/part/.test(grp) && />\s*100\b/.test(full))) {
    return { canon: 'part_gt100', categoria: 'particulas', unidad: 'p/ml', esPorcentajeAgua: false, primaria: false };
  }
  if (/50\s*[-–]\s*100\b/.test(sub) || (/part/.test(grp) && /50\s*[-–]\s*100\b/.test(full))) {
    return { canon: 'part_50_100', categoria: 'particulas', unidad: 'p/ml', esPorcentajeAgua: false, primaria: false };
  }

  // Ferrocheck / PQ Index
  if (/ferro\s*-?\s*check|ferrograf|\bpq\s*index\b|\bpqi\b|\bpq\b/.test(full) || /ferro/.test(grp)) {
    return { canon: 'pq', categoria: 'ferro', unidad: 'PQ', esPorcentajeAgua: false, primaria: true };
  }

  // Viscosidad e índice de viscosidad
  if (/indice\s+de\s+viscosidad|\bvi\b|\biv\b/.test(name)) {
    return { canon: 'vi', categoria: 'viscosidad', unidad: '', esPorcentajeAgua: false, primaria: false };
  }
  if (/viscosidad|visc\b|\bcst\b/.test(full) || /viscosidad/.test(grp)) {
    if (/\b100\b/.test(full)) {
      return { canon: 'visc100', categoria: 'viscosidad', unidad: 'cSt', esPorcentajeAgua: false, primaria: true };
    }
    if (/\b40\b/.test(full)) {
      return { canon: 'visc40', categoria: 'viscosidad', unidad: 'cSt', esPorcentajeAgua: false, primaria: true };
    }
    return { canon: 'visc', categoria: 'viscosidad', unidad: 'cSt', esPorcentajeAgua: false, primaria: true };
  }

  // Código ISO 4406 (canales individuales y tripleta)
  const enContextoIso = /iso/.test(grp) || /iso/.test(full);
  if (/^>\s*4(?:\s*(?:um|µm|micr))?$/.test(name) || (enContextoIso && /(?:^|\s)>\s*4(?:\D|$)/.test(full))) {
    return { canon: 'iso_4', categoria: 'iso', unidad: 'ISO', esPorcentajeAgua: false, primaria: false };
  }
  if (/^>\s*6(?:\s*(?:um|µm|micr))?$/.test(name) || (enContextoIso && /(?:^|\s)>\s*6(?:\D|$)/.test(full))) {
    return { canon: 'iso_6', categoria: 'iso', unidad: 'ISO', esPorcentajeAgua: false, primaria: false };
  }
  if (/^>\s*14(?:\s*(?:um|µm|micr))?$/.test(name) || (enContextoIso && /(?:^|\s)>\s*14(?:\D|$)/.test(full))) {
    return { canon: 'iso_14', categoria: 'iso', unidad: 'ISO', esPorcentajeAgua: false, primaria: false };
  }
  if (/iso\s*4406|codigo\s*iso/.test(full) || /^iso$/.test(name)) {
    return { canon: 'iso_code', categoria: 'iso', unidad: 'ISO', esPorcentajeAgua: false, primaria: false };
  }

  // Desgaste metálico
  if (/\(fe\)|^(?:fierro|hierro|iron)\b/.test(name)) return { canon: 'fe', categoria: 'desgaste', unidad: 'ppm', esPorcentajeAgua: false, primaria: true };
  if (/\(cr\)|^(?:cromo|chromium)\b/.test(name)) return { canon: 'cr', categoria: 'desgaste', unidad: 'ppm', esPorcentajeAgua: false, primaria: true };
  if (/\(ni\)|^(?:niquel|nickel)\b/.test(name)) return { canon: 'ni', categoria: 'desgaste', unidad: 'ppm', esPorcentajeAgua: false, primaria: true };
  if (/\(cu\)|^(?:cobre|copper)\b/.test(name)) return { canon: 'cu', categoria: 'desgaste', unidad: 'ppm', esPorcentajeAgua: false, primaria: true };
  if (/\(pb\)|^(?:plomo|lead)\b/.test(name)) return { canon: 'pb', categoria: 'desgaste', unidad: 'ppm', esPorcentajeAgua: false, primaria: true };
  if (/\(sn\)|^(?:estano|tin)\b/.test(name)) return { canon: 'sn', categoria: 'desgaste', unidad: 'ppm', esPorcentajeAgua: false, primaria: true };
  if (/\(al\)|^(?:aluminio|aluminum)\b/.test(name)) return { canon: 'al', categoria: 'desgaste', unidad: 'ppm', esPorcentajeAgua: false, primaria: true };
  if (/\(ti\)|^(?:titanio|titanium)\b/.test(name)) return { canon: 'ti', categoria: 'desgaste', unidad: 'ppm', esPorcentajeAgua: false, primaria: true };
  if (/\(ag\)|^(?:plata|silver)\b/.test(name)) return { canon: 'ag', categoria: 'desgaste', unidad: 'ppm', esPorcentajeAgua: false, primaria: true };

  // Contaminación
  if (/\b(?:agua|water|h2o)\b/.test(full)) {
    const esPorcentajeAgua = /%|pct|porcentaje/.test(`${name} ${sub} ${lim} ${uni}`) && !/\bppm\b/.test(`${name} ${sub} ${uni}`);
    return { canon: 'agua', categoria: 'contaminacion', unidad: esPorcentajeAgua ? '%' : 'ppm', esPorcentajeAgua, primaria: true };
  }
  if (/glicol|glycol|refrigerante|coolant/.test(full)) {
    return { canon: 'glicol', categoria: 'contaminacion', unidad: 'ppm', esPorcentajeAgua: false, primaria: true };
  }
  if (/hollin|soot/.test(full)) {
    return { canon: 'hollin', categoria: 'contaminacion', unidad: '%', esPorcentajeAgua: false, primaria: false };
  }
  if (/\(si\)|^(?:silicio|silicon)\b/.test(name)) return { canon: 'si', categoria: 'contaminacion', unidad: 'ppm', esPorcentajeAgua: false, primaria: true };
  if (/\(na\)|^(?:sodio|sodium)\b/.test(name)) return { canon: 'na', categoria: 'contaminacion', unidad: 'ppm', esPorcentajeAgua: false, primaria: true };
  if (/\(k\)|^(?:potasio|potassium)\b/.test(name)) return { canon: 'k', categoria: 'contaminacion', unidad: 'ppm', esPorcentajeAgua: false, primaria: true };
  if (/\(b\)|^(?:boro|boron)\b/.test(name)) return { canon: 'b', categoria: 'contaminacion', unidad: 'ppm', esPorcentajeAgua: false, primaria: false };

  // Degradación físico-química
  if (/\btan\b|acidez|numero\s+acido/.test(full)) return { canon: 'tan', categoria: 'degradacion', unidad: 'mg KOH/g', esPorcentajeAgua: false, primaria: true };
  if (/\btbn\b|alcalinidad/.test(full)) return { canon: 'tbn', categoria: 'degradacion', unidad: 'mg KOH/g', esPorcentajeAgua: false, primaria: false };
  if (/oxidaci/.test(full)) return { canon: 'oxidacion', categoria: 'degradacion', unidad: 'A/cm', esPorcentajeAgua: false, primaria: true };
  if (/nitraci/.test(full)) return { canon: 'nitracion', categoria: 'degradacion', unidad: 'A/cm', esPorcentajeAgua: false, primaria: true };
  if (/sulfataci/.test(full)) return { canon: 'sulfatacion', categoria: 'degradacion', unidad: 'A/cm', esPorcentajeAgua: false, primaria: true };

  // Aditivos
  if (/\(zn\)|^(?:zinc)\b/.test(name)) return { canon: 'zn', categoria: 'aditivos', unidad: 'ppm', esPorcentajeAgua: false, primaria: false };
  if (/\(p\)|^(?:fosforo|phosphorus)\b/.test(name)) return { canon: 'p', categoria: 'aditivos', unidad: 'ppm', esPorcentajeAgua: false, primaria: false };
  if (/\(ca\)|^(?:calcio|calcium)\b/.test(name)) return { canon: 'ca', categoria: 'aditivos', unidad: 'ppm', esPorcentajeAgua: false, primaria: false };
  if (/\(mg\)|^(?:magnesio|magnesium)\b/.test(name)) return { canon: 'mg', categoria: 'aditivos', unidad: 'ppm', esPorcentajeAgua: false, primaria: false };
  if (/\(ba\)|^(?:bario|barium)\b/.test(name)) return { canon: 'ba', categoria: 'aditivos', unidad: 'ppm', esPorcentajeAgua: false, primaria: false };
  if (/\(mo\)|^(?:molibdeno|molybdenum)\b/.test(name)) return { canon: 'mo', categoria: 'aditivos', unidad: 'ppm', esPorcentajeAgua: false, primaria: false };

  // Otras partículas
  if (/desgaste\s+(?:severo|fatiga|corte|desliz)|no\s+met|fibra|oxido|p\s*\/\s*ml/.test(full) || /part/.test(grp)) {
    const esDesgaste = /desgaste\s+(?:severo|fatiga|corte|desliz)|severo/.test(full);
    return {
      canon: esDesgaste ? 'part_wear' : (/no\s+met|fibra|oxido/.test(full) ? 'part_non_metal' : 'part_gen'),
      categoria: 'particulas',
      unidad: 'p/ml',
      esPorcentajeAgua: false,
      primaria: false
    };
  }

  return { canon: name || 'otra', categoria: 'otra', unidad: '', esPorcentajeAgua: false, primaria: false };
}

/**
 * Calcula la mediana de un arreglo de números no vacío.
 * @param {number[]} vals
 * @returns {number | null}
 */
function mediana(vals) {
  if (!vals.length) return null;
  const s = vals.slice().sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Resuelve el límite normativo (unilateral, banda de viscosidad, ISO 4406 log o aditivos).
 * @param {{ name?: string, group?: string, sublabel?: string, limit?: string | number | null, base?: string | number | null, unidad?: string }} v
 * @param {ContextoLimite} [ctx]
 * @returns {LimiteResuelto | null}
 */
export function resolverLimiteVariable(v, ctx = {}) {
  const id = identificarVariable(v);
  const rawLim = String((v && v.limit) ?? '').trim();
  const baseNum = parseNum(v && v.base);

  // 1. Viscosidad bidireccional (±10% Alerta / ±15% Crítico, ISO 3448 / ASTM D7720)
  if (id.canon === 'visc40' || id.canon === 'visc100' || id.canon === 'visc') {
    // 1a. Rango explícito: "288 - 352" o "288–352"
    const mRango = rawLim.match(/^(\d+(?:[.,]\d+)?)\s*[-–a]\s*(\d+(?:[.,]\d+)?)(?:\s*cst)?$/i);
    if (mRango) {
      const lo = Number(mRango[1].replace(',', '.'));
      const hi = Number(mRango[2].replace(',', '.'));
      if (Number.isFinite(lo) && Number.isFinite(hi) && hi > lo && lo > 0) {
        const nominal = redondear((lo + hi) / 2, 1);
        const critLow = redondear(lo * 0.94, 1);
        const critHigh = redondear(hi * 1.06, 1);
        return {
          mode: 'band',
          source: 'Excel',
          unit: 'cSt',
          nominal,
          warnLow: lo,
          warnHigh: hi,
          critLow,
          critHigh,
          texto: `${fmtCl(lo)}–${fmtCl(hi)} cSt`
        };
      }
    }
    // 1b. Nominal con tolerancia: "320 ± 10%" o "320 +/- 10%"
    const mTol = rawLim.match(/^(\d+(?:[.,]\d+)?)\s*(?:±|\+\/-)\s*(\d+(?:[.,]\d+)?)\s*%?$/i);
    if (mTol) {
      const nominal = Number(mTol[1].replace(',', '.'));
      const pct = Number(mTol[2].replace(',', '.'));
      if (Number.isFinite(nominal) && nominal > 0 && Number.isFinite(pct) && pct > 0 && pct <= 50) {
        const warnLow = redondear(nominal * (1 - pct / 100), 1);
        const warnHigh = redondear(nominal * (1 + pct / 100), 1);
        const critLow = redondear(nominal * (1 - (pct + 5) / 100), 1);
        const critHigh = redondear(nominal * (1 + (pct + 5) / 100), 1);
        return {
          mode: 'band',
          source: 'Excel',
          unit: 'cSt',
          nominal,
          warnLow,
          warnHigh,
          critLow,
          critHigh,
          texto: `${fmtCl(warnLow)}–${fmtCl(warnHigh)} cSt (±${fmtCl(pct)}%/±${fmtCl(pct + 5)}%)`
        };
      }
    }
    // 1c. Nominal desde L. Base, grado ISO VG del lubricante (solo 40 °C / genérica), línea base o mediana histórica
    let nominal = null;
    let source = '';
    if (baseNum !== null && baseNum > 0) {
      nominal = baseNum;
      source = 'L.Base';
    } else if (id.canon !== 'visc100') {
      const vg = parsearGradoIsoVg(ctx && ctx.meta && ctx.meta.lubricante);
      if (vg !== null) {
        nominal = vg;
        source = `ISO VG ${vg}`;
      }
    }
    if (nominal === null && ctx && typeof ctx.baselineVal === 'number' && ctx.baselineVal > 0) {
      nominal = ctx.baselineVal;
      source = 'Línea base';
    }
    if (nominal === null && ctx && typeof ctx.historicMedian === 'number' && ctx.historicMedian > 0) {
      nominal = ctx.historicMedian;
      source = 'Mediana hist.';
    }
    if (nominal === null) {
      const excelSolo = parseNum(rawLim);
      if (excelSolo !== null && excelSolo > 0) {
        nominal = excelSolo;
        source = 'Excel';
      }
    }
    if (nominal !== null && nominal > 0) {
      const warnLow = redondear(nominal * 0.90, 1);
      const warnHigh = redondear(nominal * 1.10, 1);
      const critLow = redondear(nominal * 0.85, 1);
      const critHigh = redondear(nominal * 1.15, 1);
      return {
        mode: 'band',
        source,
        unit: 'cSt',
        nominal,
        warnLow,
        warnHigh,
        critLow,
        critHigh,
        texto: `${fmtCl(warnLow)}–${fmtCl(warnHigh)} cSt (±10%/±15%)`
      };
    }
    return null;
  }

  // 2. ISO 4406 — canal individual (escala logarítmica base 2 sobre objetivo permisible:
  // Normal <= objetivo, Alerta = objetivo + 1 [~2×], Crítico >= objetivo + 2 [~4×])
  if (id.canon === 'iso_4' || id.canon === 'iso_6' || id.canon === 'iso_14') {
    const excelLim = parseNum(rawLim);
    if (excelLim !== null && excelLim > 0) {
      const target = Math.round(excelLim);
      const warn = target + 1;
      const crit = target + 2;
      return {
        mode: 'iso_channel',
        source: 'Excel',
        unit: 'ISO',
        nominal: target,
        warn,
        crit,
        texto: `${warn} / ${crit} (obj. ${target})`
      };
    }
    const def = DEFAULT_REF_LIMITS[id.canon];
    const target = def.warn - 1;
    return {
      mode: 'iso_channel',
      source: 'Ref',
      unit: 'ISO',
      nominal: target,
      warn: def.warn,
      crit: def.crit,
      texto: `${def.warn} / ${def.crit} (obj. ${target})`
    };
  }

  // 3. ISO 4406 — tripleta "XX/YY/ZZ" (objetivo permisible → +1 Alerta / +2 Crítico)
  if (id.canon === 'iso_code') {
    const parsed = parsearCodigoIso4406(rawLim);
    if (parsed) {
      /** @type {[number, number, number]} */
      const targetIso = [parsed.c4, parsed.c6, parsed.c14];
      /** @type {[number, number, number]} */
      const warnIso = [parsed.c4 + 1, parsed.c6 + 1, parsed.c14 + 1];
      /** @type {[number, number, number]} */
      const critIso = [parsed.c4 + 2, parsed.c6 + 2, parsed.c14 + 2];
      return {
        mode: 'iso_code',
        source: 'Excel',
        unit: 'ISO',
        targetIso,
        warnIso,
        critIso,
        texto: `${warnIso.join('/')} / ${critIso.join('/')} (obj. ${targetIso.join('/')})`
      };
    }
    /** @type {[number, number, number]} */
    const targetIso = [DEFAULT_ISO_TRIPLE_TARGET[0], DEFAULT_ISO_TRIPLE_TARGET[1], DEFAULT_ISO_TRIPLE_TARGET[2]];
    /** @type {[number, number, number]} */
    const warnIso = [DEFAULT_ISO_TRIPLE_WARN[0], DEFAULT_ISO_TRIPLE_WARN[1], DEFAULT_ISO_TRIPLE_WARN[2]];
    /** @type {[number, number, number]} */
    const critIso = [DEFAULT_ISO_TRIPLE_CRIT[0], DEFAULT_ISO_TRIPLE_CRIT[1], DEFAULT_ISO_TRIPLE_CRIT[2]];
    return {
      mode: 'iso_code',
      source: 'Ref',
      unit: 'ISO',
      targetIso,
      warnIso,
      critIso,
      texto: `${warnIso.join('/')} / ${critIso.join('/')} (obj. ${targetIso.join('/')})`
    };
  }

  // 4. Agua — siempre normalizada internamente a ppm (0,02% = 200 ppm; 0,05% = 500 ppm)
  if (id.canon === 'agua') {
    const excelLim = parseNum(rawLim);
    if (excelLim !== null && excelLim > 0) {
      let critPpm;
      if (rawLim.includes('%')) {
        critPpm = Math.round(excelLim * 10000);
      } else if (excelLim <= 0.005) {
        // Fracción cruda de celda Excel con formato % (ej. 0,0005 = 0,05% = 500 ppm)
        critPpm = Math.round(excelLim * 1000000);
      } else if (excelLim <= 5) {
        // Porcentaje escrito sin símbolo % (ej. 0,05 = 500 ppm; 0,1 = 1000 ppm)
        critPpm = Math.round(excelLim * 10000);
      } else {
        critPpm = Math.round(excelLim);
      }
      if (critPpm >= 50) {
        const warnPpm = critPpm === 500 ? 200 : Math.max(1, Math.round(critPpm * 0.75));
        const txtPct = id.esPorcentajeAgua ? ` (${fmtCl(critPpm / 10000, 3)}%)` : '';
        return {
          mode: 'upper',
          source: 'Excel',
          unit: 'ppm',
          warn: warnPpm,
          crit: critPpm,
          texto: `${warnPpm} / ${critPpm} ppm${txtPct}`
        };
      }
    }
    const def = DEFAULT_REF_LIMITS.agua;
    const txtPct = id.esPorcentajeAgua ? ' (0,02%/0,05%)' : '';
    return {
      mode: 'upper',
      source: 'Ref',
      unit: 'ppm',
      warn: def.warn,
      crit: def.crit,
      texto: `${def.warn} / ${def.crit} ppm${txtPct}`
    };
  }

  // 5. Aditivos bidireccionales vs línea base (−20%/−35% agotamiento, +35%/+50% mezcla)
  // Solo aplica cuando el elemento forma parte real del paquete de aditivos (>= 20 ppm),
  // evitando bandas degeneradas tipo "1–1 ppm (base 1)" sobre trazas ICP.
  if (id.categoria === 'aditivos') {
    const MIN_BASE_ADITIVO_PPM = 20;
    const refBase = (baseNum !== null && baseNum > 0)
      ? baseNum
      : (ctx && typeof ctx.baselineVal === 'number' && ctx.baselineVal > 0 ? ctx.baselineVal : null);
    const refSrc = (baseNum !== null && baseNum > 0) ? 'L.Base' : 'Línea base';
    if (refBase !== null && refBase >= MIN_BASE_ADITIVO_PPM) {
      const warnLow = Math.min(Math.round(refBase) - 1, Math.round(refBase * 0.80));
      const critLow = Math.min(warnLow - 1, Math.round(refBase * 0.65));
      const warnHigh = Math.max(Math.round(refBase) + 1, Math.round(refBase * 1.35));
      const critHigh = Math.max(warnHigh + 1, Math.round(refBase * 1.50));
      return {
        mode: 'additive_band',
        source: refSrc,
        unit: 'ppm',
        nominal: refBase,
        warnLow,
        warnHigh,
        critLow,
        critHigh,
        texto: `${warnLow}–${warnHigh} ppm (base ${Math.round(refBase)})`
      };
    }
    return null;
  }

  // 6. TAN relativo a L. Base si no hay límite Excel explícito
  if (id.canon === 'tan') {
    const excelLim = parseNum(rawLim);
    if (excelLim !== null && excelLim > 0) {
      const warn = redondear(excelLim * 0.75, 2);
      return {
        mode: 'upper',
        source: 'Excel',
        unit: 'mg KOH/g',
        warn,
        crit: excelLim,
        texto: `${fmtCl(warn, 2)} / ${fmtCl(excelLim, 2)} mg KOH/g`
      };
    }
    if (baseNum !== null && baseNum > 0) {
      const warn = redondear(baseNum + 1.0, 2);
      const crit = redondear(baseNum + 2.0, 2);
      return {
        mode: 'upper',
        source: 'L.Base',
        unit: 'mg KOH/g',
        warn,
        crit,
        texto: `${fmtCl(warn, 2)} / ${fmtCl(crit, 2)} mg KOH/g`
      };
    }
    const def = DEFAULT_REF_LIMITS.tan;
    return {
      mode: 'upper',
      source: 'Ref',
      unit: def.unit,
      warn: def.warn,
      crit: def.crit,
      texto: `${fmtCl(def.warn, 2)} / ${fmtCl(def.crit, 2)} mg KOH/g`
    };
  }

  // 7. Límites superiores generales (metales, contaminantes, PQ, partículas, degradación)
  const excelLim = parseNum(rawLim);
  if (excelLim !== null && excelLim > 0) {
    const dec = excelLim < 1 ? 3 : (excelLim < 10 ? 2 : 1);
    const warn = redondear(excelLim * 0.75, dec);
    if (warn > 0) {
      return {
        mode: 'upper',
        source: 'Excel',
        unit: id.unidad || '',
        warn,
        crit: excelLim,
        texto: `${fmtCl(warn)} / ${fmtCl(excelLim)}${id.unidad ? ` ${id.unidad}` : ''}`
      };
    }
  }

  const def = DEFAULT_REF_LIMITS[id.canon];
  if (def) {
    return {
      mode: 'upper',
      source: 'Ref',
      unit: def.unit,
      warn: def.warn,
      crit: def.crit,
      texto: `${fmtCl(def.warn)} / ${fmtCl(def.crit)}${def.unit ? ` ${def.unit}` : ''}`
    };
  }

  return null;
}

/**
 * Texto compacto de límite para tablas y PDF.
 * @param {LimiteResuelto | null} lim
 * @returns {string}
 */
export function formatearLimiteCorto(lim) {
  if (!lim) return '—';
  return lim.texto || '—';
}

/**
 * Evalúa una variable individual según su límite y unidad normalizada.
 * @param {{ name?: string, group?: string, sublabel?: string, limit?: string | number | null, base?: string | number | null, unidad?: string }} v
 * @param {unknown} rawVal
 * @param {ContextoLimite} [ctx]
 * @returns {EvaluacionVariable}
 */
export function evaluarVariableTribologia(v, rawVal, ctx = {}) {
  const id = identificarVariable(v);
  const lim = resolverLimiteVariable(v, ctx);

  // Caso especial: código ISO 4406 en formato tripleta "XX/YY/ZZ"
  if (id.canon === 'iso_code') {
    const parsedIso = parsearCodigoIso4406(rawVal);
    if (!parsedIso) {
      return {
        level: 0, state: 'S/D', cls: '', value: null, belowDetection: false, aboveDetection: false,
        canon: id.canon, categoria: id.categoria, limit: lim, direction: 'normal',
        pctOfLimit: null, pctDev: null, waterPpm: null, isoDelta: null, detail: ''
      };
    }
    const targetIso = (lim && lim.targetIso) || DEFAULT_ISO_TRIPLE_TARGET;
    const critIso = (lim && lim.critIso) || DEFAULT_ISO_TRIPLE_CRIT;
    const warnIso = (lim && lim.warnIso) || DEFAULT_ISO_TRIPLE_WARN;
    const deltas = [parsedIso.c4 - targetIso[0], parsedIso.c6 - targetIso[1], parsedIso.c14 - targetIso[2]];
    const maxDelta = Math.max(...deltas);
    const hitCrit = parsedIso.c4 >= critIso[0] || parsedIso.c6 >= critIso[1] || parsedIso.c14 >= critIso[2];
    const hitWarn = parsedIso.c4 >= warnIso[0] || parsedIso.c6 >= warnIso[1] || parsedIso.c14 >= warnIso[2];
    if (hitCrit) {
      return {
        level: 3, state: 'Crítico', cls: 'sev-critico', value: parsedIso.c14, belowDetection: false, aboveDetection: false,
        canon: id.canon, categoria: id.categoria, limit: lim, direction: 'alto',
        pctOfLimit: null, pctDev: null, waterPpm: null, isoDelta: maxDelta,
        detail: `ISO ${parsedIso.texto} (+${maxDelta} sobre obj. ${targetIso.join('/')}, ~${2 ** Math.max(0, maxDelta)}× partículas)`
      };
    }
    if (hitWarn) {
      return {
        level: 2, state: 'Alerta', cls: 'sev-alerta', value: parsedIso.c14, belowDetection: false, aboveDetection: false,
        canon: id.canon, categoria: id.categoria, limit: lim, direction: 'alto',
        pctOfLimit: null, pctDev: null, waterPpm: null, isoDelta: maxDelta,
        detail: `ISO ${parsedIso.texto} (+1 sobre obj. ${targetIso.join('/')}, ~2× partículas)`
      };
    }
    return {
      level: 1, state: 'Normal', cls: 'sev-normal', value: parsedIso.c14, belowDetection: false, aboveDetection: false,
      canon: id.canon, categoria: id.categoria, limit: lim, direction: 'normal',
      pctOfLimit: null, pctDev: null, waterPpm: null, isoDelta: maxDelta,
      detail: `ISO ${parsedIso.texto}`
    };
  }

  const lectura = parseLectura(rawVal);
  if (lectura.value === null) {
    return {
      level: 0, state: 'S/D', cls: '', value: null, belowDetection: false, aboveDetection: false,
      canon: id.canon, categoria: id.categoria, limit: lim, direction: 'normal',
      pctOfLimit: null, pctDev: null, waterPpm: null, isoDelta: null, detail: ''
    };
  }

  const val = lectura.value;
  const waterPpm = id.canon === 'agua'
    ? Math.round(id.esPorcentajeAgua ? val * 10000 : val)
    : null;

  if (!lim) {
    return {
      level: 1, state: 'Normal', cls: '', value: val,
      belowDetection: lectura.belowDetection, aboveDetection: lectura.aboveDetection,
      canon: id.canon, categoria: id.categoria, limit: null, direction: 'normal',
      pctOfLimit: null, pctDev: null, waterPpm, isoDelta: null, detail: ''
    };
  }

  // Banda bidireccional (Viscosidad o Aditivos)
  if (lim.mode === 'band' || lim.mode === 'additive_band') {
    const nominal = lim.nominal || null;
    const pctDev = nominal ? redondear(((val - nominal) / nominal) * 100, 1) : null;
    const warnLow = /** @type {number} */ (lim.warnLow);
    const warnHigh = /** @type {number} */ (lim.warnHigh);
    const critLow = /** @type {number} */ (lim.critLow);
    const critHigh = /** @type {number} */ (lim.critHigh);
    if (val <= critLow) {
      return {
        level: 3, state: 'Crítico', cls: 'sev-critico', value: val,
        belowDetection: lectura.belowDetection, aboveDetection: lectura.aboveDetection,
        canon: id.canon, categoria: id.categoria, limit: lim, direction: 'bajo',
        pctOfLimit: null, pctDev, waterPpm, isoDelta: null,
        detail: `${fmtCl(val)} ${lim.unit} (${pctDev !== null ? `${fmtCl(pctDev)}%` : 'bajo'} vs. nominal ${fmtCl(nominal || 0)})`
      };
    }
    if (val >= critHigh) {
      return {
        level: 3, state: 'Crítico', cls: 'sev-critico', value: val,
        belowDetection: lectura.belowDetection, aboveDetection: lectura.aboveDetection,
        canon: id.canon, categoria: id.categoria, limit: lim, direction: 'alto',
        pctOfLimit: null, pctDev, waterPpm, isoDelta: null,
        detail: `${fmtCl(val)} ${lim.unit} (+${pctDev !== null ? `${fmtCl(pctDev)}%` : 'alto'} vs. nominal ${fmtCl(nominal || 0)})`
      };
    }
    if (val < warnLow) {
      return {
        level: 2, state: 'Alerta', cls: 'sev-alerta', value: val,
        belowDetection: lectura.belowDetection, aboveDetection: lectura.aboveDetection,
        canon: id.canon, categoria: id.categoria, limit: lim, direction: 'bajo',
        pctOfLimit: null, pctDev, waterPpm, isoDelta: null,
        detail: `${fmtCl(val)} ${lim.unit} (${pctDev !== null ? `${fmtCl(pctDev)}%` : 'bajo'} vs. nominal ${fmtCl(nominal || 0)})`
      };
    }
    if (val > warnHigh) {
      return {
        level: 2, state: 'Alerta', cls: 'sev-alerta', value: val,
        belowDetection: lectura.belowDetection, aboveDetection: lectura.aboveDetection,
        canon: id.canon, categoria: id.categoria, limit: lim, direction: 'alto',
        pctOfLimit: null, pctDev, waterPpm, isoDelta: null,
        detail: `${fmtCl(val)} ${lim.unit} (+${pctDev !== null ? `${fmtCl(pctDev)}%` : 'alto'} vs. nominal ${fmtCl(nominal || 0)})`
      };
    }
    return {
      level: 1, state: 'Normal', cls: 'sev-normal', value: val,
      belowDetection: lectura.belowDetection, aboveDetection: lectura.aboveDetection,
      canon: id.canon, categoria: id.categoria, limit: lim, direction: 'normal',
      pctOfLimit: null, pctDev, waterPpm, isoDelta: null, detail: ''
    };
  }

  // Canal ISO 4406 (escala logarítmica base 2 sobre objetivo permisible)
  if (lim.mode === 'iso_channel') {
    const crit = /** @type {number} */ (lim.crit);
    const warn = /** @type {number} */ (lim.warn);
    const target = typeof lim.nominal === 'number' ? lim.nominal : Math.max(1, warn - 1);
    const isoDelta = val - target;
    if (val >= crit) {
      return {
        level: 3, state: 'Crítico', cls: 'sev-critico', value: val,
        belowDetection: lectura.belowDetection, aboveDetection: lectura.aboveDetection,
        canon: id.canon, categoria: id.categoria, limit: lim, direction: 'alto',
        pctOfLimit: null, pctDev: null, waterPpm, isoDelta,
        detail: `código ${val} (+${isoDelta} sobre obj. ${target}, ~${2 ** Math.max(0, isoDelta)}× partículas)`
      };
    }
    if (val >= warn) {
      return {
        level: 2, state: 'Alerta', cls: 'sev-alerta', value: val,
        belowDetection: lectura.belowDetection, aboveDetection: lectura.aboveDetection,
        canon: id.canon, categoria: id.categoria, limit: lim, direction: 'alto',
        pctOfLimit: null, pctDev: null, waterPpm, isoDelta,
        detail: `código ${val} (+1 sobre obj. ${target}, ~2× partículas)`
      };
    }
    return {
      level: 1, state: 'Normal', cls: 'sev-normal', value: val,
      belowDetection: lectura.belowDetection, aboveDetection: lectura.aboveDetection,
      canon: id.canon, categoria: id.categoria, limit: lim, direction: 'normal',
      pctOfLimit: null, pctDev: null, waterPpm, isoDelta, detail: ''
    };
  }

  // Límite superior estándar (agua comparada siempre en ppm)
  const cmpVal = id.canon === 'agua' && waterPpm !== null ? waterPpm : val;
  const warn = /** @type {number} */ (lim.warn);
  const crit = /** @type {number} */ (lim.crit);
  if (!(crit > 0)) {
    return {
      level: 1, state: 'Normal', cls: 'sev-normal', value: val,
      belowDetection: lectura.belowDetection, aboveDetection: lectura.aboveDetection,
      canon: id.canon, categoria: id.categoria, limit: lim, direction: 'normal',
      pctOfLimit: null, pctDev: null, waterPpm, isoDelta: null, detail: ''
    };
  }
  if (cmpVal <= 0) {
    return {
      level: 1, state: 'Normal', cls: 'sev-normal', value: val,
      belowDetection: lectura.belowDetection, aboveDetection: lectura.aboveDetection,
      canon: id.canon, categoria: id.categoria, limit: lim, direction: 'normal',
      pctOfLimit: 0, pctDev: null, waterPpm, isoDelta: null, detail: ''
    };
  }
  const pctOfLimit = Math.round((cmpVal / crit) * 100);

  // <LD cuyo umbral de detección está bajo la banda de alerta: siempre Normal
  if (lectura.belowDetection && cmpVal < warn) {
    return {
      level: 1, state: 'Normal', cls: 'sev-normal', value: val,
      belowDetection: true, aboveDetection: false,
      canon: id.canon, categoria: id.categoria, limit: lim, direction: 'normal',
      pctOfLimit, pctDev: null, waterPpm, isoDelta: null, detail: `bajo límite de detección (${lectura.raw})`
    };
  }

  const aguaTxt = id.canon === 'agua' && waterPpm !== null
    ? `${waterPpm} ppm (${fmtCl(waterPpm / 10000, 3)}%)`
    : `${fmtCl(val)}${lim.unit ? ` ${lim.unit}` : ''}`;

  if (cmpVal >= crit) {
    return {
      level: 3, state: 'Crítico', cls: 'sev-critico', value: val,
      belowDetection: lectura.belowDetection, aboveDetection: lectura.aboveDetection,
      canon: id.canon, categoria: id.categoria, limit: lim, direction: 'alto',
      pctOfLimit, pctDev: null, waterPpm, isoDelta: null,
      detail: `${aguaTxt} (${pctOfLimit !== null ? `${pctOfLimit}% del límite` : 'sobre límite'} ${fmtCl(crit)}${lim.unit ? ` ${lim.unit}` : ''})`
    };
  }
  if (warn > 0 && cmpVal >= warn) {
    return {
      level: 2, state: 'Alerta', cls: 'sev-alerta', value: val,
      belowDetection: lectura.belowDetection, aboveDetection: lectura.aboveDetection,
      canon: id.canon, categoria: id.categoria, limit: lim, direction: 'alto',
      pctOfLimit, pctDev: null, waterPpm, isoDelta: null,
      detail: `${aguaTxt} (${pctOfLimit !== null ? `${pctOfLimit}% del límite` : 'en alerta'} ${fmtCl(crit)}${lim.unit ? ` ${lim.unit}` : ''})`
    };
  }
  return {
    level: 1, state: 'Normal', cls: 'sev-normal', value: val,
    belowDetection: lectura.belowDetection, aboveDetection: lectura.aboveDetection,
    canon: id.canon, categoria: id.categoria, limit: lim, direction: 'normal',
    pctOfLimit, pctDev: null, waterPpm, isoDelta: null, detail: ''
  };
}

/**
 * Construye el contexto de referencia (línea base + mediana histórica) para una variable.
 * @param {any} comp
 * @param {number} sampleIdx
 * @param {string} varKey
 * @returns {ContextoLimite}
 */
export function contextoLimiteParaVariable(comp, sampleIdx, varKey) {
  const samples = (comp && Array.isArray(comp.samples)) ? comp.samples : [];
  let baselineVal = null;
  const histVals = [];
  for (let i = Math.min(sampleIdx, samples.length - 1); i >= 0; i--) {
    const s = samples[i];
    if (!s || !s.values) continue;
    const lec = parseLectura(s.values[varKey]);
    if (s.esLineaBase && i !== sampleIdx) {
      if (lec.value !== null) baselineVal = lec.value;
      break;
    }
    if (i < sampleIdx && lec.value !== null && !lec.belowDetection) {
      histVals.push(lec.value);
    }
  }
  return {
    meta: (comp && comp.meta) || {},
    baselineVal,
    historicMedian: histVals.length >= 3 ? mediana(histVals) : null
  };
}

/**
 * Evalúa una muestra completa de aceite en los 4 pilares ISO 18436-4 y emite
 * un veredicto unívoco, sin contradicciones ni redacción ambigua.
 *
 * @param {Moncon.ComponenteAceite} comp
 * @param {number} sampleIdx
 * @param {{ componentLabel?: string }} [opts]
 */
export function evaluarMuestraTribologia(comp, sampleIdx, opts = {}) {
  const samples = (comp && Array.isArray(comp.samples)) ? comp.samples : [];
  const variables = (comp && Array.isArray(comp.variables)) ? comp.variables : [];
  const sample = samples[sampleIdx];
  const empty = {
    autoState: /** @type {EstadoVeredicto} */ ('normal'),
    tipoAvisoSugerido: 'SIN AVISO',
    reglaAplicada: 'Sin muestra activa.',
    subtitulo: 'Carga o selecciona una muestra para evaluar.',
    critCount: 0,
    warnCount: 0,
    findings: /** @type {string[]} */ ([]),
    findingsPlain: /** @type {string[]} */ ([]),
    pilares: {
      desgaste: /** @type {string[]} */ ([]),
      contaminacion: /** @type {string[]} */ ([]),
      lubricante: /** @type {string[]} */ ([]),
      calidadMuestra: /** @type {string[]} */ ([])
    },
    analysisText: '',
    recommendationText: '',
    hechosNormativos: /** @type {Record<string, any>} */ ({})
  };
  if (!comp || !sample) return empty;

  const esLineaBase = Boolean(sample.esLineaBase);
  const fechaTxt = fmtFechaCorta(sample.fecha);
  const compTxt = opts.componentLabel || comp.label || comp.id || 'Componente';

  /** @type {Array<{ v: any, id: IdentidadVariable, raw: any, lec: LecturaParseada, ev: EvaluacionVariable, prev: { value: number | null, belowDetection: boolean, fecha: string }, stats: EstadisticaVariable | null, seq: number[], isSteadyRise: boolean, isDropping: boolean, isJump: boolean, deltaPct: number | null }>} */
  const analizadas = [];
  /** @type {Record<string, typeof analizadas[0]>} */
  const porCanon = {};

  const getPrev = (varKey) => {
    if (esLineaBase) return { value: null, belowDetection: false, fecha: '' };
    for (let i = sampleIdx - 1; i >= 0; i--) {
      const s = samples[i];
      if (!s) continue;
      const lec = parseLectura(s.values && s.values[varKey]);
      if (lec.value !== null) {
        return { value: lec.value, belowDetection: lec.belowDetection, fecha: s.fecha || '' };
      }
      if (s.esLineaBase) break;
    }
    return { value: null, belowDetection: false, fecha: '' };
  };

  const getHistorialDesdeBase = (varKey) => {
    if (esLineaBase) return [];
    const vals = [];
    for (let i = sampleIdx - 1; i >= 0; i--) {
      const s = samples[i];
      if (!s) continue;
      const lec = parseLectura(s.values && s.values[varKey]);
      if (lec.value !== null) vals.unshift(lec.value);
      if (s.esLineaBase) break;
    }
    return vals;
  };

  for (const v of variables) {
    if (!v || !v.key) continue;
    const raw = sample.values ? sample.values[v.key] : '';
    const id = identificarVariable(v);
    const lec = parseLectura(raw);
    const ctx = contextoLimiteParaVariable(comp, sampleIdx, v.key);
    const ev = evaluarVariableTribologia(v, raw, ctx);
    if (ev.level === 0) continue;

    const prev = getPrev(v.key);
    const hist = getHistorialDesdeBase(v.key);
    const valActual = id.canon === 'agua' && ev.waterPpm !== null ? ev.waterPpm : ev.value;
    const prevValComp = id.canon === 'agua' && id.esPorcentajeAgua && prev.value !== null
      ? Math.round(prev.value * 10000)
      : prev.value;

    // Variación porcentual evitando falsos +100% desde <LD
    let deltaPct = null;
    if (!esLineaBase && valActual !== null && prevValComp !== null && prevValComp > 0) {
      const ambosLdBajo = lec.belowDetection && prev.belowDetection;
      const bajaDesdeLd = prev.belowDetection && valActual <= prevValComp;
      if (!ambosLdBajo && !bajaDesdeLd && !(lec.belowDetection && ev.level === 1)) {
        deltaPct = Math.round(((valActual - prevValComp) / prevValComp) * 100);
      }
    }

    // Estadística ASTM D7720 (media + 3σ sobre >= 4 lecturas previas desde la última línea base)
    /** @type {EstadisticaVariable | null} */
    let stats = null;
    if (!esLineaBase && hist.length >= 4 && valActual !== null && id.categoria !== 'iso' && id.categoria !== 'aditivos' && id.categoria !== 'viscosidad') {
      const histNorm = id.canon === 'agua' && id.esPorcentajeAgua ? hist.map((x) => x * 10000) : hist;
      const mean = histNorm.reduce((a, b) => a + b, 0) / histNorm.length;
      const variance = histNorm.reduce((a, b) => a + (b - mean) ** 2, 0) / histNorm.length;
      const sigma = Math.sqrt(variance);
      const crit = ev.limit && typeof ev.limit.crit === 'number' ? ev.limit.crit : null;
      const saltoEstadistico = sigma > 0
        && valActual > mean + 3 * sigma
        && (crit === null || valActual >= crit * 0.5)
        && !lec.belowDetection;
      stats = { n: histNorm.length, mean: redondear(mean, 2), sigma: redondear(sigma, 2), saltoEstadistico };
    }

    // Secuencia de hasta 4 muestras recientes (respetando línea base):
    // exige al menos 2 incrementos reales para no confundir [5, 5, 60] con una tendencia sostenida.
    const seq = hist.slice(-3);
    if (valActual !== null) seq.push(id.canon === 'agua' && id.esPorcentajeAgua ? valActual / 10000 : valActual);
    const numSubidas = seq.length >= 2
      ? seq.slice(1).filter((val, idx) => val > seq[idx]).length
      : 0;
    const isSteadyRise = !esLineaBase
      && id.categoria !== 'aditivos'
      && id.categoria !== 'viscosidad'
      && seq.length >= 3
      && numSubidas >= 2
      && seq[seq.length - 1] > seq[0]
      && seq.every((val, idx) => idx === 0 || val >= seq[idx - 1])
      && !lec.belowDetection;

    const isDropping = !esLineaBase
      && deltaPct !== null
      && deltaPct <= -25
      && id.categoria !== 'aditivos'
      && id.categoria !== 'viscosidad';

    // Salto brusco aislado respecto a la muestra previa
    const isJump = !esLineaBase
      && id.categoria !== 'aditivos'
      && id.categoria !== 'viscosidad'
      && id.categoria !== 'iso'
      && prevValComp !== null
      && valActual !== null
      && !lec.belowDetection
      && !isSteadyRise
      && (
        (prevValComp > 0 && valActual >= prevValComp * 3 && (valActual - prevValComp) >= 15)
        || (prevValComp === 0 && valActual >= 25 && id.categoria !== 'particulas')
      );

    const item = { v, id, raw, lec, ev, prev, stats, seq, isSteadyRise, isDropping, isJump, deltaPct };
    analizadas.push(item);

    // Conservar la evaluación más severa por clave canónica
    if (!porCanon[id.canon] || item.ev.level > porCanon[id.canon].ev.level) {
      porCanon[id.canon] = item;
    }
  }

  let critCount = 0;
  let warnCount = 0;
  const critItems = [];
  const warnItems = [];
  const findingsPairs = /** @type {Array<{ sev: number, html: string, plain: string }>} */ ([]);

  for (const it of analizadas) {
    const fullName = it.v.sublabel ? `${it.v.name} (${it.v.sublabel})` : String(it.v.name || '');
    const limTxt = it.ev.limit ? it.ev.limit.texto : '';
    const prevTxt = it.prev.value !== null
      ? ` · Ant.: ${it.prev.belowDetection ? '<' : ''}${fmtCl(it.prev.value)}${it.deltaPct !== null && it.deltaPct !== 0 ? ` (${it.deltaPct > 0 ? '+' : ''}${it.deltaPct}%)` : ''}`
      : '';
    const valStr = it.id.canon === 'agua' && it.ev.waterPpm !== null
      ? `${it.ev.waterPpm} ppm (${fmtCl(it.ev.waterPpm / 10000, 3)}%)`
      : (it.id.canon === 'iso_code' ? String(it.raw) : `${it.lec.belowDetection ? '<' : ''}${fmtCl(it.ev.value ?? 0)}`);

    if (it.ev.level === 3) {
      critCount++;
      critItems.push(it);
      const tag = it.ev.direction === 'bajo' ? 'BAJO LÍMITE CRÍTICO' : 'CRÍTICO';
      const detail = `${valStr}${limTxt ? ` | Lím.: ${limTxt}` : ''}${it.ev.pctOfLimit !== null ? ` (${it.ev.pctOfLimit}%)` : it.ev.pctDev !== null ? ` (${it.ev.pctDev > 0 ? '+' : ''}${fmtCl(it.ev.pctDev)}%)` : ''}${prevTxt}`;
      findingsPairs.push({
        sev: 4,
        html: `<strong class="text-rose-700 dark:text-rose-400">[${tag}] ${escHtml(fullName)}:</strong> ${escHtml(detail)}.`,
        plain: `[${tag}] ${fullName}: ${detail}.`
      });
    } else if (it.ev.level === 2) {
      warnCount++;
      warnItems.push(it);
      const tag = it.ev.direction === 'bajo' ? 'BAJO LÍMITE ALERTA' : 'ALERTA';
      const detail = `${valStr}${limTxt ? ` | Lím.: ${limTxt}` : ''}${it.ev.pctOfLimit !== null ? ` (${it.ev.pctOfLimit}%)` : it.ev.pctDev !== null ? ` (${it.ev.pctDev > 0 ? '+' : ''}${fmtCl(it.ev.pctDev)}%)` : ''}${prevTxt}`;
      findingsPairs.push({
        sev: 3,
        html: `<strong class="text-amber-700 dark:text-amber-400">[${tag}] ${escHtml(fullName)}:</strong> ${escHtml(detail)}.`,
        plain: `[${tag}] ${fullName}: ${detail}.`
      });
    } else if (it.stats && it.stats.saltoEstadistico) {
      const detail = `${valStr} supera media+3σ (${fmtCl(it.stats.mean)} ± ${fmtCl(it.stats.sigma)}, n=${it.stats.n})${prevTxt}`;
      findingsPairs.push({
        sev: 2,
        html: `<strong class="text-sky-700 dark:text-sky-400">[ANOMALÍA ESTADÍSTICA] ${escHtml(fullName)}:</strong> ${escHtml(detail)}.`,
        plain: `[ANOMALÍA ESTADÍSTICA] ${fullName}: ${detail}.`
      });
    } else if (it.deltaPct !== null && it.deltaPct >= 50 && (it.ev.value ?? 0) >= 10 && (it.ev.pctOfLimit === null || it.ev.pctOfLimit >= 40) && it.id.categoria !== 'aditivos' && it.id.categoria !== 'iso') {
      const detail = `subió de ${fmtCl(it.prev.value ?? 0)} a ${valStr} (+${it.deltaPct}%) vs. ${fmtFechaCorta(it.prev.fecha)}`;
      findingsPairs.push({
        sev: 1,
        html: `<strong class="text-blue-700 dark:text-blue-400">[ALZA +${it.deltaPct}%] ${escHtml(fullName)}:</strong> ${escHtml(detail)}.`,
        plain: `[ALZA +${it.deltaPct}%] ${fullName}: ${detail}.`
      });
    }
  }

  findingsPairs.sort((a, b) => b.sev - a.sev);
  const findings = findingsPairs.map((x) => x.html);
  const findingsPlain = findingsPairs.map((x) => x.plain);

  // ==========================================================================
  // Evaluación de los 4 Pilares Tribológicos (ISO 18436-4)
  // ==========================================================================
  const itemFe = porCanon.fe;
  const itemCr = porCanon.cr;
  const itemNi = porCanon.ni;
  const itemCu = porCanon.cu;
  const itemPb = porCanon.pb;
  const itemSn = porCanon.sn;
  const itemAl = porCanon.al;
  const itemPq = porCanon.pq;
  const itemSi = porCanon.si;
  const itemNa = porCanon.na;
  const itemK = porCanon.k;
  const itemAgua = porCanon.agua;
  const itemGlicol = porCanon.glicol;

  const isAlto = (it) => Boolean(it && (
    it.ev.level >= 2
    || (it.deltaPct !== null && it.deltaPct >= 50 && (it.ev.value ?? 0) >= 10 && (it.ev.pctOfLimit === null || it.ev.pctOfLimit >= 50))
  ));
  const isCrit = (it) => Boolean(it && it.ev.level === 3);

  const isoItems = analizadas.filter((x) => x.id.categoria === 'iso' && x.ev.level >= 2);
  const isoCritItems = isoItems.filter((x) => x.ev.level === 3);
  const partItems = analizadas.filter((x) => x.id.categoria === 'particulas' && x.ev.level >= 2);
  const partCritItems = partItems.filter((x) => x.ev.level === 3);
  const aditCritLow = analizadas.filter((x) => x.id.categoria === 'aditivos' && x.ev.level === 3 && x.ev.direction === 'bajo');
  const aditWarnLow = analizadas.filter((x) => x.id.categoria === 'aditivos' && x.ev.level === 2 && x.ev.direction === 'bajo');
  const aditCritHigh = analizadas.filter((x) => x.id.categoria === 'aditivos' && x.ev.level === 3 && x.ev.direction === 'alto');
  const aditWarnHigh = analizadas.filter((x) => x.id.categoria === 'aditivos' && x.ev.level === 2 && x.ev.direction === 'alto');
  const viscItems = analizadas.filter((x) => (x.id.canon === 'visc40' || x.id.canon === 'visc100' || x.id.canon === 'visc') && x.ev.level >= 2);
  const viscCrit = viscItems.filter((x) => x.ev.level === 3);
  const degItems = analizadas.filter((x) => x.id.categoria === 'degradacion' && x.ev.level >= 2);
  const degCrit = degItems.filter((x) => x.ev.level === 3);
  const risingItems = analizadas.filter((x) => x.isSteadyRise && (x.ev.level >= 2 || (x.stats && x.stats.saltoEstadistico)));
  const droppingCrit = analizadas.filter((x) => x.isDropping && x.ev.level >= 2);

  const hasFe = isAlto(itemFe);
  const hasPq = isAlto(itemPq);
  const hasCrNi = isAlto(itemCr) || isAlto(itemNi);
  const hasAl = isAlto(itemAl);
  const hasSi = isAlto(itemSi);
  const hasAgua = Boolean(itemAgua && (itemAgua.ev.level >= 2 || (itemAgua.ev.waterPpm !== null && itemAgua.ev.waterPpm >= 200)));
  const hasAguaCrit = Boolean(itemAgua && itemAgua.ev.waterPpm !== null && itemAgua.ev.waterPpm >= 500);
  const hasRefrigerante = (isAlto(itemNa) && isAlto(itemK)) || isAlto(itemGlicol);
  const hasRefrigeranteCrit = (isCrit(itemNa) && isCrit(itemK)) || isCrit(itemGlicol);
  const hasCuPbSn = isAlto(itemCu) || isAlto(itemPb) || isAlto(itemSn);
  const hasBroncePar = isAlto(itemCu) && (isAlto(itemPb) || isAlto(itemSn));
  const hasPolvoAbrasivo = hasSi && (hasAl || hasFe || isoItems.length > 0 || partItems.length > 0);
  const hasSiliconaAislada = hasSi && !hasPolvoAbrasivo;

  const pilaresDesgaste = [];
  const pilaresContam = [];
  const pilaresLub = [];
  const pilaresCalidad = [];
  const acciones = [];
  let plazoAccion = '';

  // Pilar 1: Desgaste metálico y régimen (>5 µm vs <5 µm)
  if (hasFe && (hasPq || partCritItems.length > 0)) {
    const pqTxt = itemPq ? `, Ferrocheck/PQ=${fmtCl(itemPq.ev.value ?? 0)}` : '';
    pilaresDesgaste.push(`Desgaste ferroso severo (>5 µm): Fierro=${fmtCl(itemFe.ev.value ?? 0)} ppm${pqTxt}. Régimen compatible con fatiga superficial, pitting o abrasión activa en engranajes/pistas de rodamiento.`);
    acciones.push('Inspeccionar tapón magnético / filtros, cruzar con espectros de vibración y temperatura, y planificar intervención o cambio de aceite según hallazgo.');
  } else if (hasFe && itemPq && itemPq.ev.level === 1) {
    pilaresDesgaste.push(`Desgaste ferroso fino (<5 µm): Fierro=${fmtCl(itemFe.ev.value ?? 0)} ppm con Ferrocheck/PQ normal (${fmtCl(itemPq.ev.value ?? 0)}). Compatible con frotamiento fino o corrosión química, no con fatiga macroscópica.`);
    acciones.push('Monitorear tendencia de Fe y PQ, verificar humedad/acidez (TAN) y revisar vibraciones del conjunto.');
  } else if (hasFe) {
    pilaresDesgaste.push(`Desgaste ferroso en evolución: Fierro=${fmtCl(itemFe.ev.value ?? 0)} ppm${itemFe.ev.limit ? ` (lím. ${fmtCl(itemFe.ev.limit.crit ?? 0)} ppm)` : ''}. Sin dato elevado de Ferrocheck para confirmar tamaño de partícula.`);
    acciones.push('Solicitar ensayo PQ/Ferrocheck en la próxima muestra y cruzar con vibraciones/temperatura del componente.');
  } else if (hasPq) {
    pilaresDesgaste.push(`Partículas ferrosas grandes detectadas: Ferrocheck/PQ=${fmtCl(itemPq.ev.value ?? 0)} (Fe ICP normal). Sugiere desprendimiento localizado >5 µm que el ICP no detecta.`);
    acciones.push('Inspeccionar tapón magnético y solicitar ferrografía analítica o revisión mecánica de pistas/dientes.');
  }

  if (hasCrNi && (hasFe || hasPq || isCrit(itemCr) || isCrit(itemNi))) {
    const det = [itemCr ? `Cr=${fmtCl(itemCr.ev.value ?? 0)}` : '', itemNi ? `Ni=${fmtCl(itemNi.ev.value ?? 0)}` : ''].filter(Boolean).join(', ');
    pilaresDesgaste.push(`Compromiso de aceros endurecidos (${det} ppm): compatible con rodamientos (rodillos/pistas), ejes endurecidos o dientes cementados.`);
    acciones.push('Priorizar inspección dinámica de rodamientos (envolvente/BPFO/BPFI) y holguras en próxima detención.');
  }

  if (hasBroncePar) {
    const det = [itemCu ? `Cu=${fmtCl(itemCu.ev.value ?? 0)}` : '', itemPb ? `Pb=${fmtCl(itemPb.ev.value ?? 0)}` : '', itemSn ? `Sn=${fmtCl(itemSn.ev.value ?? 0)}` : ''].filter(Boolean).join(', ');
    pilaresDesgaste.push(`Desgaste de aleaciones de bronce/bimetales (${det} ppm): compatible con jaulas de rodamiento, bujes, coronas o cojinetes.`);
    acciones.push('Revisar temperatura de descansos, alineación y estado de jaulas/bujes.');
  } else if (hasCuPbSn) {
    const det = [itemCu ? `Cu=${fmtCl(itemCu.ev.value ?? 0)}` : '', itemPb ? `Pb=${fmtCl(itemPb.ev.value ?? 0)}` : '', itemSn ? `Sn=${fmtCl(itemSn.ev.value ?? 0)}` : ''].filter(Boolean).join(', ');
    pilaresDesgaste.push(`Metal blando elevado (${det} ppm): posible desgaste incipiente en bujes/jaulas o reacción aditiva (en ausencia de par Cu+Pb/Sn).`);
    acciones.push('Verificar evolución en el próximo muestreo y confirmar temperatura de operación.');
  }

  if (hasAl && !hasSi) {
    pilaresDesgaste.push(`Aluminio elevado sin Silicio (Al=${fmtCl(itemAl.ev.value ?? 0)} ppm): origen interno probable (carcasa, sellos o pistones/cojinetes).`);
    acciones.push('Inspeccionar rozamientos mecánicos, sellos y holguras internas.');
  }

  // Pilar 2: Contaminación
  if (hasPolvoAbrasivo) {
    const cols = [
      `Si=${fmtCl(itemSi.ev.value ?? 0)} ppm`,
      hasAl && itemAl ? `Al=${fmtCl(itemAl.ev.value ?? 0)} ppm` : '',
      hasFe && itemFe ? `Fe=${fmtCl(itemFe.ev.value ?? 0)} ppm` : ''
    ].filter(Boolean).join(', ');
    pilaresContam.push(`Ingreso de polvo mineral abrasivo confirmado (${cols}): correlación típica de contaminación externa por respiradero, sellos o tapa de inspección.`);
    acciones.push('Revisar/reemplazar respiradero desecante, inspeccionar sellos y tapas, y ejecutar filtración/diálisis o cambio de aceite.');
  } else if (hasSiliconaAislada) {
    pilaresContam.push(`Silicio aislado (Si=${fmtCl(itemSi.ev.value ?? 0)} ppm) sin alza de Aluminio, Fierro ni partículas/ISO 4406: NO corresponde a polvo abrasivo confirmado; compatible con sellante/silicona, antiespumante o contaminación de toma.`);
    acciones.push('Confirmar si hubo destape/mantención reciente y tomar seguimiento o contramuestra antes de intervenir.');
  }

  if (hasAgua && itemAgua) {
    const ppm = itemAgua.ev.waterPpm ?? 0;
    const pct = fmtCl(ppm / 10000, 3);
    pilaresContam.push(`Contaminación por agua ${hasAguaCrit ? 'CRÍTICA' : 'en alerta'}: ${ppm} ppm (${pct}%). Reduce resistencia de película y acelera corrosión/fatiga.`);
    acciones.push(hasAguaCrit
      ? 'Drenar agua libre, revisar sellos/enfriador y ejecutar cambio de aceite o deshidratación al vacío de inmediato.'
      : 'Inspeccionar respiraderos/sellos, drenar condensado si existe y verificar evolución en próximo muestreo.');
  }

  if (hasRefrigerante) {
    const det = [
      itemNa ? `Na=${fmtCl(itemNa.ev.value ?? 0)}` : '',
      itemK ? `K=${fmtCl(itemK.ev.value ?? 0)}` : '',
      itemGlicol ? `Glicol=${fmtCl(itemGlicol.ev.value ?? 0)}` : ''
    ].filter(Boolean).join(', ');
    pilaresContam.push(`Ingreso de refrigerante detectado (${det} ppm): alta severidad tribológica por formación de lodos y corrosión.`);
    acciones.push('Ejecutar prueba de estanqueidad del enfriador/intercambiador y programar cambio de aceite completo.');
  } else if (isAlto(itemNa) && !hasAgua) {
    pilaresContam.push(`Sodio elevado aislado (Na=${fmtCl(itemNa.ev.value ?? 0)} ppm): posible ingreso de humedad o aditivo/agua industrial.`);
    acciones.push('Confirmar hermeticidad de tapas y monitorear agua (Karl Fischer) en siguiente muestra.');
  }

  if (isoItems.length || partItems.length) {
    const isoDesc = isoItems.map((x) => x.ev.detail || `${x.v.name}=${x.raw}`).slice(0, 3).join('; ');
    const partDesc = partItems.map((x) => `${x.v.sublabel || x.v.name}=${fmtCl(x.ev.value ?? 0)}`).slice(0, 3).join('; ');
    if (isoItems.length && !partItems.length && !hasFe && !hasPq && !hasPolvoAbrasivo) {
      pilaresContam.push(`Limpieza ISO 4406 fuera de objetivo (${isoDesc}), sin alza en metales de desgaste ni en conteo morfológico de partículas (p/ml): sugiere particulado fino en suspensión más que desgaste mecánico activo.`);
    } else {
      pilaresContam.push(`Limpieza fuera de objetivo: ${[isoDesc, partDesc].filter(Boolean).join(' · ')}.`);
    }
    if (!hasFe && !hasPolvoAbrasivo) {
      acciones.push('Programar filtración / diálisis fuera de línea para restaurar código ISO 4406 objetivo antes de generar desgaste.');
    }
  }

  // Pilar 3: Salud del lubricante
  for (const vi of viscItems) {
    const nom = vi.ev.limit && vi.ev.limit.nominal ? fmtCl(vi.ev.limit.nominal) : 'nominal';
    const pct = vi.ev.pctDev !== null ? `${vi.ev.pctDev > 0 ? '+' : ''}${fmtCl(vi.ev.pctDev)}%` : '';
    if (vi.ev.direction === 'bajo') {
      pilaresLub.push(`Baja viscosidad (${vi.v.name}=${fmtCl(vi.ev.value ?? 0)} cSt, ${pct} vs. ${nom} cSt): riesgo de pérdida de película lubricante por dilución, cizallamiento o mezcla con menor ISO VG.`);
      acciones.push(vi.ev.level === 3
        ? 'Verificar tipo de lubricante cargado, descartar dilución/cizallamiento y ejecutar cambio de aceite al grado correcto.'
        : 'Confirmar lubricante en planilla de rellenos y re-muestrear viscosidad en el siguiente ciclo.');
    } else if (vi.ev.direction === 'alto') {
      pilaresLub.push(`Alta viscosidad (${vi.v.name}=${fmtCl(vi.ev.value ?? 0)} cSt, ${pct} vs. ${nom} cSt): compatible con oxidación térmica, espesamiento o mezcla con mayor ISO VG.`);
      acciones.push(vi.ev.level === 3
        ? 'Revisar temperatura de operación/enfriamiento, confirmar producto cargado y ejecutar cambio de aceite.'
        : 'Controlar temperatura de trabajo y validar evolución de TAN/oxidación.');
    }
  }

  if (degItems.length) {
    const det = degItems.map((x) => `${x.v.name}=${fmtCl(x.ev.value ?? 0)}${x.ev.limit && x.ev.limit.unit ? ` ${x.ev.limit.unit}` : ''}`).join(', ');
    pilaresLub.push(`Degradación química del lubricante (${det}): agotamiento de vida útil química y pérdida de protección anticorrosiva.`);
    acciones.push(degCrit.length
      ? 'Programar cambio de aceite y limpieza/flushing del cárter; revisar puntos calientes o enfriamiento.'
      : 'Acortar intervalo de muestreo y verificar temperatura de trabajo del aceite.');
  }

  if (aditCritLow.length || aditWarnLow.length) {
    const det = [...aditCritLow, ...aditWarnLow].map((x) => `${x.v.name}=${fmtCl(x.ev.value ?? 0)} (${x.ev.pctDev !== null ? `${fmtCl(x.ev.pctDev)}%` : 'bajo'})`).join(', ');
    pilaresLub.push(`Agotamiento de paquete de aditivos vs. línea base (${det}).`);
    acciones.push('Evaluar reposición/cambio de aceite si se acompaña de alta oxidación o desgaste.');
  }
  if (aditCritHigh.length || aditWarnHigh.length) {
    const det = [...aditCritHigh, ...aditWarnHigh].map((x) => `${x.v.name}=${fmtCl(x.ev.value ?? 0)}${x.ev.pctDev !== null ? ` (+${fmtCl(x.ev.pctDev)}%)` : ''}`).join(', ');
    pilaresLub.push(`Exceso de aditivos vs. línea base (${det}): compatible con mezcla de lubricantes distintos o contaminación química.`);
    acciones.push('Auditar producto usado en rellenos/top-up; si se confirma mezcla incompatible, programar cambio de aceite.');
  }

  // Pilar 4: Calidad de muestra y tendencia
  if (esLineaBase) {
    pilaresCalidad.push('Muestra marcada como LÍNEA BASE: no se calculan variaciones ni saltos contra el aceite anterior.');
  }
  if (risingItems.length) {
    pilaresCalidad.push(`Tendencia sostenida al alza en: ${risingItems.slice(0, 3).map((x) => `${x.v.name} (${x.seq.map((n) => fmtCl(n)).join(' → ')})`).join('; ')}.`);
  }
  if (droppingCrit.length) {
    pilaresCalidad.push(`En recuperación respecto a muestra previa: ${droppingCrit.slice(0, 3).map((x) => `${x.v.name} (${x.deltaPct}%)`).join(', ')}.`);
  }

  // Regla de calidad de dato: salto aislado ≥3× sin correlación (NO aplica a seguridad inmediata)
  let saltoAisladoContramuestra = false;
  if (!esLineaBase && critItems.length === 1) {
    const unico = critItems[0];
    const esSeguridadInmediata = (
      (unico.id.canon === 'agua' && (unico.ev.waterPpm ?? 0) >= 500)
      || (unico.id.categoria === 'viscosidad' && Math.abs(unico.ev.pctDev ?? 0) >= 20)
      || (unico.id.canon === 'pq' && unico.ev.limit && typeof unico.ev.limit.crit === 'number' && (unico.ev.value ?? 0) >= unico.ev.limit.crit * 1.5)
      || unico.id.canon === 'tan'
      || unico.id.canon === 'oxidacion'
      || unico.id.canon === 'glicol'
    );
    const otrasAfectadas = analizadas.some((it) => (
      it !== unico
      && it.id.categoria !== 'aditivos'
      && (it.ev.level >= 2 || (it.deltaPct !== null && it.deltaPct >= 25))
    ));
    if (unico.isJump && !otrasAfectadas && !esSeguridadInmediata) {
      saltoAisladoContramuestra = true;
      pilaresCalidad.push(`Posible anomalía de muestreo: salto brusco aislado en ${unico.v.name} (${fmtCl(unico.prev.value ?? 0)} → ${fmtCl(unico.ev.value ?? 0)}) sin variables correlacionadas.`);
      acciones.unshift('Tomar contramuestra inmediata bajo protocolo limpio antes de intervenir o cambiar aceite, para confirmar si el salto es real.');
    }
  }

  // ==========================================================================
  // Matriz determinista de Veredicto y Aviso SAP (sin ambigüedad)
  // ==========================================================================
  /** @type {EstadoVeredicto} */
  let autoState = 'normal';
  let tipoAvisoSugerido = 'SIN AVISO';
  let reglaAplicada = '';

  const critNoIsoCount = critItems.filter((x) => x.id.categoria !== 'iso').length;
  const isoCritSevero = isoCritItems.some((x) => (
    ((x.id.canon === 'iso_14' || x.id.canon === 'iso_code') && (x.ev.isoDelta ?? 0) >= 3)
    || (x.ev.isoDelta ?? 0) >= 4
  ));
  const desgasteCritConfirmado = critItems.some((x) => x.id.categoria === 'desgaste' || x.id.categoria === 'ferro');
  const siCritCorrelacionado = isCrit(itemSi) && hasPolvoAbrasivo;
  const cambioAceiteCrit = hasAguaCrit || hasRefrigeranteCrit || viscCrit.length > 0 || degCrit.length > 0 || aditCritHigh.length > 0;
  const soloLimpiezaCrit = critItems.length > 0 && critItems.every((x) => x.id.categoria === 'iso' || x.id.categoria === 'particulas');
  const soloLimpiezaWarn = warnItems.length > 0 && warnItems.every((x) => x.id.categoria === 'iso' || x.id.categoria === 'particulas');
  const soloSiliconaAislada = critItems.length === 1 && critItems[0].id.canon === 'si' && hasSiliconaAislada && !warnItems.length;
  const tieneAnomaliaEst = analizadas.some((x) => x.stats && x.stats.saltoEstadistico);

  if (saltoAisladoContramuestra) {
    autoState = 'alerta';
    tipoAvisoSugerido = 'CONTRAMUESTRA';
    reglaAplicada = 'Calidad de dato: 1 variable crítica con salto aislado ≥3× sin correlación → verificar con contramuestra.';
    plazoAccion = 'Plazo: 48–72 h para contramuestra.';
  } else if (soloSiliconaAislada) {
    autoState = 'alerta';
    tipoAvisoSugerido = 'SEGUIMIENTO';
    reglaAplicada = 'Silicio elevado aislado sin Al, Fe ni ISO/partículas altas → no clasifica como polvo abrasivo crítico.';
    plazoAccion = 'Plazo: confirmar en próximo muestreo o contramuestra.';
  } else if (
    desgasteCritConfirmado
    || cambioAceiteCrit
    || siCritCorrelacionado
    || (isoCritItems.length > 0 && (hasFe || hasPq || hasSi || hasCuPbSn || partItems.length > 0 || isoCritSevero))
    || critNoIsoCount >= 2
  ) {
    autoState = 'critico';
    if (cambioAceiteCrit) {
      tipoAvisoSugerido = 'CAMBIO DE ACEITE';
      reglaAplicada = hasAguaCrit
        ? `Agua crítica ≥ 500 ppm (${itemAgua && itemAgua.ev.waterPpm} ppm).`
        : hasRefrigeranteCrit
          ? 'Contaminación crítica por refrigerante (Na+K/glicol).'
          : viscCrit.length
            ? `Viscosidad fuera de banda crítica ±15% (${viscCrit[0].ev.pctDev !== null ? `${fmtCl(viscCrit[0].ev.pctDev)}%` : 'fuera de rango'}).`
            : degCrit.length
              ? `Degradación química crítica (${degCrit[0].v.name}).`
              : 'Exceso crítico de aditivos (posible mezcla de lubricantes).';
      plazoAccion = 'Plazo: acción inmediata / próxima oportunidad ≤ 7 días (emitir Aviso A2 + orden cambio de aceite).';
    } else if (soloLimpiezaCrit) {
      tipoAvisoSugerido = 'FILTRACIÓN';
      reglaAplicada = `Limpieza ISO 4406 severa (exceso extremo sobre objetivo o correlacionado con partículas p/ml).`;
      plazoAccion = 'Plazo: programar diálisis/filtración en ≤ 7 días.';
    } else {
      tipoAvisoSugerido = 'AVISO A2';
      reglaAplicada = desgasteCritConfirmado
        ? `${critItems.filter((x) => x.id.categoria === 'desgaste' || x.id.categoria === 'ferro').length} parámetro(s) de desgaste/ferrocheck sobre límite crítico.`
        : siCritCorrelacionado
          ? 'Polvo abrasivo crítico correlacionado (Si + Al/Fe/partículas).'
          : `${critCount} parámetros simultáneamente sobre límite crítico.`;
      plazoAccion = 'Plazo: emitir Aviso A2 e inspeccionar en ≤ 7 días (cruzar con vibración/temperatura).';
    }
  } else if (critCount > 0 || warnCount > 0 || tieneAnomaliaEst) {
    autoState = 'alerta';
    if (soloLimpiezaCrit || soloLimpiezaWarn) {
      tipoAvisoSugerido = 'FILTRACIÓN';
      reglaAplicada = soloLimpiezaCrit
        ? 'Limpieza ISO 4406 fuera de objetivo sin desgaste metálico ni alza en partículas (p/ml) → programar filtración/diálisis.'
        : 'Código ISO 4406 o conteo de partículas fuera de objetivo sin desgaste metálico elevado.';
      plazoAccion = 'Plazo: programar filtración/diálisis en próxima ventana de mantención.';
    } else if (droppingCrit.length && !risingItems.length) {
      tipoAvisoSugerido = 'SEGUIMIENTO';
      reglaAplicada = 'Parámetro(s) en rango de alerta con tendencia descendente ≥ 25% respecto a muestra previa.';
      plazoAccion = 'Plazo: confirmar normalización en el siguiente muestreo programado.';
    } else if (critCount === 0 && warnCount === 0 && tieneAnomaliaEst) {
      tipoAvisoSugerido = 'SEGUIMIENTO';
      reglaAplicada = 'Anomalía estadística temprana (> media + 3σ, ASTM D7720) sin cruzar todavía límite de alerta.';
      plazoAccion = 'Plazo: acortar monitoreo o validar en siguiente muestreo.';
    } else {
      tipoAvisoSugerido = 'AVISO A1';
      reglaAplicada = `${warnCount + critCount} parámetro(s) en banda de alerta / seguimiento.`;
      plazoAccion = 'Plazo: emitir Aviso A1 y revisar en próxima mantención programada.';
    }
  } else {
    autoState = 'normal';
    tipoAvisoSugerido = 'SIN AVISO';
    reglaAplicada = 'Todos los parámetros evaluados se encuentran dentro de límites normales y sin anomalía estadística.';
    plazoAccion = 'Plazo: continuar ciclo normal de muestreo.';
  }

  // Construcción clara del Análisis Técnico (4 pilares)
  const bloquesAnalisis = [
    `VEREDICTO (${fechaTxt} · ${compTxt}): ${autoState.toUpperCase()} — ${tipoAvisoSugerido}. ${reglaAplicada}`,
    pilaresDesgaste.length ? `1. Desgaste: ${pilaresDesgaste.join(' ')}` : '1. Desgaste: sin alertas de metales ni partículas ferrosas severas.',
    pilaresContam.length ? `2. Contaminación: ${pilaresContam.join(' ')}` : '2. Contaminación: sin ingreso relevante de polvo, agua ni refrigerante.',
    pilaresLub.length ? `3. Lubricante: ${pilaresLub.join(' ')}` : '3. Lubricante: viscosidad, degradación y aditivos en rango evaluable normal.',
    pilaresCalidad.length ? `4. Tendencia y muestreo: ${pilaresCalidad.join(' ')}` : '4. Tendencia y muestreo: muestra consistente sin saltos aislados ni alzas sostenidas.'
  ];

  // Plan de acción numerado y concreto
  const accionesUnicas = Array.from(new Set(acciones));
  if (!accionesUnicas.length) {
    accionesUnicas.push('Mantener programa regular de muestreo y monitoreo de condición.');
  }
  const recommendationText = [
    `Acción sugerida: ${tipoAvisoSugerido} (${plazoAccion.replace(/^Plazo:\s*/i, '')})`,
    ...accionesUnicas.map((a, i) => `${i + 1}. ${a}`)
  ].join('\n');

  const subtitulo = `${reglaAplicada}${critCount || warnCount ? ` (${critCount} crít., ${warnCount} alerta)` : ''}`;

  const hechosNormativos = {
    veredicto: autoState.toUpperCase(),
    tipo_aviso: tipoAvisoSugerido,
    regla: reglaAplicada,
    criticos: critCount,
    alertas: warnCount,
    muestra_fecha: sample.fecha || '',
    es_linea_base: esLineaBase,
    lubricante: (comp.meta && comp.meta.lubricante) || '',
    viscosidad_iso_vg_40: parsearGradoIsoVg(comp.meta && comp.meta.lubricante),
    agua_ppm: itemAgua ? itemAgua.ev.waterPpm : null,
    salto_aislado_contramuestra: saltoAisladoContramuestra,
    hallazgos_clave: findingsPlain.slice(0, 8),
    pilares: {
      desgaste: pilaresDesgaste,
      contaminacion: pilaresContam,
      lubricante: pilaresLub,
      calidad_muestra: pilaresCalidad
    }
  };

  return {
    autoState,
    tipoAvisoSugerido,
    reglaAplicada,
    subtitulo,
    critCount,
    warnCount,
    findings,
    findingsPlain,
    pilares: {
      desgaste: pilaresDesgaste,
      contaminacion: pilaresContam,
      lubricante: pilaresLub,
      calidadMuestra: pilaresCalidad
    },
    analysisText: bloquesAnalisis.join('\n'),
    recommendationText,
    hechosNormativos
  };
}
