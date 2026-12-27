// ============================================================================
// fechas-excel.js — Fechas y horas que vienen de Excel/CSV (módulo PURO)
// ----------------------------------------------------------------------------
// Un solo lugar para convertir lo que entrega SheetJS (serial, Date o texto)
// a `YYYY-MM-DD` / `YYYY-MM-DDTHH:mm:ss` sin depender de la zona horaria del
// navegador:
//   - El serial se convierte con aritmética UTC (el día del cambio de hora en
//     Chile la medianoche no existe y `new Date(1899,11,30)` + setDate corría
//     la hora). La hora que trae la celda se conserva tal cual.
//   - Libros con sistema de fechas 1904 (Excel Mac antiguo): se suman 1462 días.
//   - Texto: dd-mm-aaaa (lo ambiguo, ≤12/≤12, se lee como día-mes, que es como
//     escribe Excel es-CL), mm/dd solo cuando el segundo número es > 12,
//     aaaa-mm-dd, mes en texto (4-mar-26, 04 Mar 2026), hora opcional con
//     AM/PM. Las fechas imposibles (31-02) se rechazan.
// No importa Firebase ni toca el DOM.
// ============================================================================

export const DIAS_1904 = 1462;
const SERIAL_MIN = 30000; // ~1982
const SERIAL_MAX = 70000; // ~2091

const MESES = {
  ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7,
  ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12
};

const dos = (n) => String(n).padStart(2, '0');

/** true si y-m-d es un día real del calendario (31-02 no lo es). */
export function esFechaValida(y, m, d) {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Partes de un serial de Excel: { y, mo, d, h, mi, s, conHora } o null si el
 * número no parece una fecha (fuera de ~1982-2091).
 */
export function serialExcelAPartes(serial, { date1904 = false } = {}) {
  const n = typeof serial === 'number' ? serial : Number(String(serial).trim().replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  const base = date1904 ? n + DIAS_1904 : n;
  if (!(base > SERIAL_MIN && base < SERIAL_MAX)) return null;
  const totalSeg = Math.round(base * 86400);
  const dias = Math.floor(totalSeg / 86400);
  const seg = totalSeg - dias * 86400;
  const dt = new Date(Date.UTC(1899, 11, 30) + dias * 86400000);
  return {
    y: dt.getUTCFullYear(),
    mo: dt.getUTCMonth() + 1,
    d: dt.getUTCDate(),
    h: Math.floor(seg / 3600),
    mi: Math.floor((seg % 3600) / 60),
    s: seg % 60,
    conHora: seg > 0
  };
}

function partesAIso(p, conHora) {
  const fecha = `${p.y}-${dos(p.mo)}-${dos(p.d)}`;
  if (!conHora) return fecha;
  return `${fecha}T${dos(p.h || 0)}:${dos(p.mi || 0)}:${dos(p.s || 0)}`;
}

/** Serial de Excel → `YYYY-MM-DD` ('' si no es fecha). */
export function serialExcelAIso(serial, opciones) {
  const p = serialExcelAPartes(serial, opciones);
  return p ? partesAIso(p, false) : '';
}

/** Serial de Excel → `YYYY-MM-DDTHH:mm:ss` (o solo la fecha si no trae hora). */
export function serialExcelAIsoHora(serial, opciones) {
  const p = serialExcelAPartes(serial, opciones);
  return p ? partesAIso(p, p.conHora) : '';
}

function horaDesde(resto) {
  const h = String(resto || '').match(/^(?:[T\s,]+|\s*)(\d{1,2}):(\d{2})(?::(\d{2}))?(?:[.,]\d+)?\s*(a\.?\s*m\.?|p\.?\s*m\.?|am|pm)?/i);
  if (!h) return null;
  let hh = Number(h[1]);
  const mi = Number(h[2]);
  const ss = Number(h[3] || 0);
  const ampm = h[4] ? h[4].replace(/[.\s]/g, '').toLowerCase() : '';
  if (ampm) {
    if (hh < 1 || hh > 12) return null;
    if (ampm === 'pm' && hh < 12) hh += 12;
    if (ampm === 'am' && hh === 12) hh = 0;
  }
  if (hh > 23 || mi > 59 || ss > 59) return null;
  return { h: hh, mi, s: ss };
}

/**
 * Texto de fecha → { y, mo, d, h?, mi?, s?, conHora } o null.
 * Acepta un prefijo de día de la semana ("Tue 2024-12-31 9:00 PM").
 * @param {unknown} raw
 * @returns {{y:number, mo:number, d:number, h?:number, mi?:number, s?:number, conHora:boolean}|null}
 */
export function textoFechaAPartes(raw) {
  let s = String(raw == null ? '' : raw).replace(/\u00a0/g, ' ').trim();
  if (!s) return null;
  s = s.replace(/^(?:[A-Za-zÁÉÍÓÚáéíóú]{2,9}\.?,?\s+)(?=\d)/, '');
  let y; let mo; let d; let resto = '';
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(.*)$/);
  if (m) {
    y = Number(m[1]); mo = Number(m[2]); d = Number(m[3]); resto = m[4];
  } else if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(.*)$/))) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    y = Number(m[3].length === 2 ? `20${m[3]}` : m[3]);
    if (m[3].length === 3) return null;
    d = a; mo = b;
    if (b > 12 && a <= 12) { d = b; mo = a; }
    resto = m[4];
  } else if ((m = s.match(/^(\d{1,2})[-/.\s]+([A-Za-z]{3,})\.?[-/.\s]+(\d{2,4})(.*)$/))) {
    const mes = MESES[m[2].slice(0, 3).toLowerCase()];
    if (!mes) return null;
    d = Number(m[1]); mo = mes; y = Number(m[3].length === 2 ? `20${m[3]}` : m[3]); resto = m[4];
  } else {
    return null;
  }
  if (!esFechaValida(y, mo, d)) return null;
  const hora = horaDesde(resto);
  if (hora) return { y, mo, d, ...hora, conHora: true };
  return { y, mo, d, conHora: false };
}

function fechaDesdeDate(dt, conHora) {
  if (!(dt instanceof Date) || Number.isNaN(dt.getTime())) return '';
  const p = { y: dt.getFullYear(), mo: dt.getMonth() + 1, d: dt.getDate(), h: dt.getHours(), mi: dt.getMinutes(), s: dt.getSeconds() };
  return partesAIso(p, conHora && (p.h + p.mi + p.s > 0));
}

const VACIO_RE = /^(?:-|n\/a|sin\s*fecha|null|nan)$/i;

/**
 * Cualquier celda de fecha (serial, texto con serial, Date o texto) →
 * `YYYY-MM-DD`. '' si no es una fecha válida.
 */
export function fechaExcelAIso(val, opciones = {}) {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean') return '';
  if (val instanceof Date) return fechaDesdeDate(val, false);
  if (typeof val === 'number') return serialExcelAIso(val, opciones);
  const s = String(val).replace(/\u00a0/g, ' ').trim();
  if (!s || VACIO_RE.test(s)) return '';
  if (/^\d{5}(?:[.,]\d+)?$/.test(s)) return serialExcelAIso(s, opciones);
  const p = textoFechaAPartes(s);
  return p ? partesAIso(p, false) : '';
}

/**
 * Igual que fechaExcelAIso pero conserva la hora:
 * `YYYY-MM-DDTHH:mm:ss` si la celda trae hora, `YYYY-MM-DD` si no.
 */
export function fechaHoraExcelAIso(val, opciones = {}) {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean') return '';
  if (val instanceof Date) return fechaDesdeDate(val, true);
  if (typeof val === 'number') return serialExcelAIsoHora(val, opciones);
  const s = String(val).replace(/\u00a0/g, ' ').trim();
  if (!s || VACIO_RE.test(s)) return '';
  if (/^\d{5}(?:[.,]\d+)?$/.test(s)) return serialExcelAIsoHora(s, opciones);
  const p = textoFechaAPartes(s);
  return p ? partesAIso(p, p.conHora) : '';
}

/** Libro con sistema de fechas 1904 (lo que devuelve XLSX.read en Workbook.WBProps). */
export function libroUsaFecha1904(wb) {
  return Boolean(wb && wb.Workbook && wb.Workbook.WBProps && wb.Workbook.WBProps.date1904);
}

/**
 * Libro con sistema de fechas 1904: suma 1462 días a las celdas numéricas con
 * formato de fecha (necesita XLSX.read con cellNF:true) y deja el libro en el
 * sistema 1900. Devuelve true si convirtió. Lo mismo hacen los workers de Excel.
 */
export function pasarLibroFecha1904A1900(wb, XLSX) {
  if (!libroUsaFecha1904(wb)) return false;
  const esFecha = (z) => Boolean(XLSX && XLSX.SSF && typeof XLSX.SSF.is_date === 'function' && XLSX.SSF.is_date(z));
  (wb.SheetNames || []).forEach((n) => {
    const ws = wb.Sheets && wb.Sheets[n];
    if (!ws) return;
    Object.keys(ws).forEach((k) => {
      if (k.charAt(0) === '!') return;
      const c = ws[k];
      if (c && c.t === 'n' && typeof c.v === 'number' && c.z && esFecha(c.z)) c.v += DIAS_1904;
    });
  });
  wb.Workbook.WBProps.date1904 = false;
  return true;
}
