// @ts-check
// ============================================================================
// js/formato-cl.js — Formato chileno común para informes PDF y textos WhatsApp
// ----------------------------------------------------------------------------
// Módulo puro (sin DOM ni Firebase). Úsalo en toda salida de reporte para que
// fechas y números se vean igual en todos los módulos:
//   fechaCL('2026-12-26') / fechaCL('26-12-26') / fechaCL(new Date()) → '26-12-2026'
//   fechaHoraCL(new Date())  → '26-12-2026 · 14:42'   (hora de America/Santiago)
//   fechaArchivo(new Date()) → '2026-12-26'            (nombres de archivo ordenables)
//   fechaRef(new Date())     → '20261226'              (referencias PREFIJO-aaaammdd)
//   numCL(7.834, 2) → '7,83' · numCL(1234.5) → '1.234,5' · numCL(NaN) → 's/i'
//   pctCL(87.234)   → '87,2%'
//   conUnidad(78.4, '°C') → '78,4 °C'
// La interfaz de cada módulo puede seguir usando dd-mm-aa; los informes no.
// ============================================================================

export const SIN_INFO = 's/i';
const ZONA = 'America/Santiago';
const p2 = (n) => String(n).padStart(2, '0');

function partesZona(date) {
  try {
    const partes = new Intl.DateTimeFormat('en-GB', {
      timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(date);
    const v = Object.fromEntries(partes.map((x) => [x.type, x.value]));
    return { y: v.year, m: v.month, d: v.day, hh: v.hour === '24' ? '00' : v.hour, mi: v.minute };
  } catch (_) {
    return { y: String(date.getFullYear()), m: p2(date.getMonth() + 1), d: p2(date.getDate()), hh: p2(date.getHours()), mi: p2(date.getMinutes()) };
  }
}

/** Fecha en cualquier formato habitual → { y, m, d } o null. */
export function partesFecha(valor) {
  if (valor === null || valor === undefined || valor === '') return null;
  if (valor instanceof Date || typeof valor === 'number') {
    const dt = valor instanceof Date ? valor : new Date(valor);
    if (Number.isNaN(dt.getTime())) return null;
    const z = partesZona(dt);
    return { y: z.y, m: z.m, d: z.d };
  }
  const s = String(valor).trim();
  // ISO con hora y zona (2026-12-26T03:00:00Z): se lleva a la hora de Chile.
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(Z|[+-]\d{2}:?\d{2})$/.test(s)) return partesFecha(new Date(s));
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return { y: m[1], m: p2(m[2]), d: p2(m[3]) };
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?!\d)/);
  if (m) return { y: m[3].length === 2 ? `20${m[3]}` : m[3], m: p2(m[2]), d: p2(m[1]) };
  if (/^\d{10,13}$/.test(s)) return partesFecha(Number(s.length === 10 ? Number(s) * 1000 : s));
  return null;
}

/** dd-mm-aaaa. Sin fecha válida → respaldo ('s/i'). */
export function fechaCL(valor, respaldo = SIN_INFO) {
  const p = partesFecha(valor);
  return p ? `${p.d}-${p.m}-${p.y}` : respaldo;
}

/** dd-mm-aaaa · hh:mm en hora de Chile. */
export function fechaHoraCL(valor = new Date(), respaldo = SIN_INFO) {
  const dt = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(dt.getTime())) return respaldo;
  const z = partesZona(dt);
  return `${z.d}-${z.m}-${z.y} · ${z.hh}:${z.mi}`;
}

/** Sólo la hora (hh:mm) en hora de Chile. */
export function horaCL(valor = new Date()) {
  const dt = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(dt.getTime())) return '';
  const z = partesZona(dt);
  return `${z.hh}:${z.mi}`;
}

/**
 * aaaa-mm-dd para nombres de archivo (se ordenan bien).
 * @param {Date|string|number} [valor]
 * @returns {string}
 */
export function fechaArchivo(valor = new Date()) {
  const p = partesFecha(valor) || partesFecha(new Date());
  return `${p.y}-${p.m}-${p.d}`;
}

/** aaaammdd para referencias (HAL-20261226). */
export function fechaRef(valor = new Date()) {
  return fechaArchivo(valor).replace(/-/g, '');
}

const NF = {};
function formateador(min, max) {
  const k = `${min}-${max}`;
  if (!NF[k]) {
    try {
      NF[k] = new Intl.NumberFormat('es-CL', { minimumFractionDigits: min, maximumFractionDigits: max });
    } catch (_) {
      NF[k] = { format: (x) => x.toFixed(max).replace('.', ',') };
    }
  }
  return NF[k];
}

/** Número con coma decimal y punto de miles. NaN/vacío → 's/i'. */
export function numCL(valor, decimales = 1, respaldo = SIN_INFO, { fijo = false } = {}) {
  if (valor === null || valor === undefined || valor === '' || typeof valor === 'boolean') return respaldo;
  const x = typeof valor === 'number' ? valor : Number(String(valor).trim().replace(/\s/g, '').replace(',', '.'));
  if (!Number.isFinite(x)) return respaldo;
  const r = Object.is(Math.round(x * 10 ** decimales), -0) ? 0 : x;
  return formateador(fijo ? decimales : 0, decimales).format(r);
}

/** Porcentaje con coma decimal: 87,2%. */
export function pctCL(valor, decimales = 1, respaldo = SIN_INFO) {
  const s = numCL(valor, decimales, '');
  return s ? `${s}%` : respaldo;
}

/** Número + unidad con espacio: 78,4 °C · 7,83 mm/s. */
export function conUnidad(valor, unidad, decimales = 1, respaldo = SIN_INFO) {
  const s = numCL(valor, decimales, '');
  return s ? `${s}${unidad ? ` ${unidad}` : ''}` : respaldo;
}

/** Monto en dólares sin confundirse con pesos: USD 1.234.567. */
export function usdCL(valor, respaldo = SIN_INFO) {
  const s = numCL(valor, 0, '');
  return s ? `USD ${s}` : respaldo;
}

const MES_OK = (d, m) => Number(d) >= 1 && Number(d) <= 31 && Number(m) >= 1 && Number(m) <= 12;

/**
 * Pasa a dd-mm-aaaa las fechas sueltas dentro de un texto: ISO (2026-12-26),
 * dd-mm-aa (26-12-26) y dd/mm/aaaa (26/12/2026). No toca fechas con hora ISO
 * (2026-12-26T..), semanas (2026-S52) ni códigos más largos.
 */
export function fechasCL(valor) {
  return String(valor ?? '')
    .replace(/(^|[^\d\w-])(\d{4})-(\d{2})-(\d{2})(?![\d\wT:-])/g, (t, pre, y, m, d) => (MES_OK(d, m) ? `${pre}${d}-${m}-${y}` : t))
    .replace(/(^|[^\d\w/-])(\d{1,2})\/(\d{1,2})\/(\d{4})(?![\d\w/])/g, (t, pre, d, m, y) => (MES_OK(d, m) ? `${pre}${p2(d)}-${p2(m)}-${y}` : t))
    .replace(/(^|[^\d\w-])(\d{2})-(\d{2})-(\d{2})(?![\d\w-])/g, (t, pre, d, m, y) => (MES_OK(d, m) ? `${pre}${d}-${m}-20${y}` : t));
}

/**
 * Reescribe dentro de un texto los decimales con punto (7.83 → 7,83) y las fechas
 * ISO (2026-12-26 → 26-12-2026). Para textos que ya vienen armados (DOM, IA).
 * No toca números de versión ni IPs (a.b.c.d) ni miles con punto ya chilenos.
 */
export function textoCL(valor) {
  return fechasCL(valor)
    .replace(/(^|[^\d.,\w])(\d+)\.(\d+)(?![\d.])/g, (t, pre, ent, dec) => (dec.length === 3 && !ent.startsWith('0') && ent.length <= 3 ? t : `${pre}${ent},${dec}`));
}

/** Texto apto para nombre de archivo: sin tildes, sin espacios ni símbolos. */
export function slugArchivo(valor) {
  return String(valor ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[°º]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
}

/**
 * Nombre común de los PDF: MONCON_<Modulo>_<detalle>_<aaaa-mm-dd>.pdf
 * @param {string} modulo
 * @param {string|string[]} [detalle]  uno o varios tramos
 * @param {Date|string|number} [fecha]
 * @returns {string}
 */
export function nombreArchivoPdf(modulo, detalle = '', fecha = new Date()) {
  const partes = ['MONCON', slugArchivo(modulo) || 'Reporte', ...[].concat(detalle).map(slugArchivo).filter(Boolean), fechaArchivo(fecha)];
  return `${partes.join('_')}.pdf`;
}

/** Referencia común: PREFIJO-aaaammdd[-detalle] (el prefijo puede traer o no el guion final). */
export function referenciaPdf(prefijo, fecha = new Date(), detalle = '') {
  const pre = String(prefijo || 'MON').replace(/-+$/, '');
  const extra = slugArchivo(detalle).toUpperCase();
  return `${pre}-${fechaRef(fecha)}${extra ? `-${extra}` : ''}`;
}
