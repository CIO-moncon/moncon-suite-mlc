// ============================================================================
// semana-pms.js — Fuente única de verdad para Semana PMS (MONCON Suite)
// - Calcula fecha y semana PMS en America/Santiago con regla SAP (ISO-8601:
//   lunes a domingo, incluye semana 53, ej. 28-12-2026 al 03-01-2027 = PMS53-2026).
// - Módulo puro (sin DOM ni Firebase).
// ============================================================================

export const ZONA_HORARIA_PLANTA = 'America/Santiago';

// Semanas que la compañía fusionó en el programa PMS (la de la izquierda deja de
// existir y sus días cuentan en la de la derecha). Dic 2026: la 52 y la 53 se
// juntaron como PMS52-2026 (21-12-2026 al 03-01-2027); la PMS01-2027 parte el 04-01-2027.
export const SEMANAS_PMS_FUSIONADAS = Object.freeze({
  'PMS53-2026': 'PMS52-2026'
});

function aplicarFusionPms(code) {
  return SEMANAS_PMS_FUSIONADAS[code] || code;
}

let FORMATO_SANTIAGO = null;
const MEMO_PARTES = new Map();

export function obtenerPartesFechaSantiago(dateOrIso = new Date()) {
  if (typeof dateOrIso === 'string') {
    const clean = dateOrIso.trim();
    const mIso = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (mIso) return { year: Number(mIso[1]), month: Number(mIso[2]), day: Number(mIso[3]) };
    const mCl = clean.match(/^(\d{2})[-/](\d{2})[-/](\d{2,4})$/);
    if (mCl) {
      const y = mCl[3].length === 2 ? 2000 + Number(mCl[3]) : Number(mCl[3]);
      return { year: y, month: Number(mCl[2]), day: Number(mCl[1]) };
    }
  }
  const dt = dateOrIso instanceof Date && !Number.isNaN(dateOrIso.getTime()) ? dateOrIso : new Date();
  // Crear un Intl.DateTimeFormat es caro (~0,1 ms): se reutiliza uno y se recuerda
  // el resultado por hora, porque el día en Santiago no cambia dentro de una hora UTC.
  const hora = Math.floor(dt.getTime() / 3600000);
  const memo = MEMO_PARTES.get(hora);
  if (memo) return { ...memo };
  try {
    if (!FORMATO_SANTIAGO) {
      FORMATO_SANTIAGO = new Intl.DateTimeFormat('en-CA', {
        timeZone: ZONA_HORARIA_PLANTA,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      });
    }
    const parts = FORMATO_SANTIAGO.formatToParts(dt);
    const map = {};
    for (const p of parts) map[p.type] = p.value;
    const res = { year: Number(map.year), month: Number(map.month), day: Number(map.day) };
    if (MEMO_PARTES.size > 5000) MEMO_PARTES.clear();
    MEMO_PARTES.set(hora, res);
    return { ...res };
  } catch (_) {
    return { year: dt.getFullYear(), month: dt.getMonth() + 1, day: dt.getDate() };
  }
}

export function hoySantiagoISO(date = new Date()) {
  const { year, month, day } = obtenerPartesFechaSantiago(date);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatearFechaCL(dateOrIso = new Date()) {
  if (!dateOrIso) return '—';
  const { year, month, day } = obtenerPartesFechaSantiago(dateOrIso);
  if (!year || !month || !day) return '—';
  return `${String(day).padStart(2, '0')}-${String(month).padStart(2, '0')}-${year}`;
}

/**
 * Semana PMS de una fecha (Date o texto aaaa-mm-dd / dd-mm-aaaa), en hora de Santiago.
 * @param {Date|string} [dateOrIso]
 * @param {string} [prefijo]
 */
export function calcularSemanaPms(dateOrIso = new Date(), prefijo = 'PMS') {
  const { year, month, day } = obtenerPartesFechaSantiago(dateOrIso);
  const utc = new Date(Date.UTC(year, month - 1, day));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const isoYear = utc.getUTCFullYear();
  const yearStart = Date.UTC(isoYear, 0, 1);
  const weekNumber = Math.ceil((((utc.getTime() - yearStart) / 86400000) + 1) / 7);
  const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const fusion = aplicarFusionPms(`PMS${String(weekNumber).padStart(2, '0')}-${isoYear}`).match(/^PMS(\d{2})-(\d{4})$/);
  const wn = Number(fusion[1]);
  const yr = Number(fusion[2]);
  const week = String(wn).padStart(2, '0');
  return { week, weekNumber: wn, year: yr, code: `${prefijo}${week}-${yr}`, isoDate };
}

export function semanaPmsActiva(dateOrIso = new Date(), prefijo = 'PMS') {
  return calcularSemanaPms(dateOrIso, prefijo).code;
}

export function inicioSemanaPmsISO(pmsCode) {
  const m = String(pmsCode || '').trim().toUpperCase().match(/^PMS(\d{1,2})-(\d{4})$/);
  if (!m) return '';
  const week = Number(m[1]);
  const year = Number(m[2]);
  if (week < 1 || week > 53) return '';
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const mondayWeek1 = new Date(Date.UTC(year, 0, 4 - (jan4Day - 1)));
  mondayWeek1.setUTCDate(mondayWeek1.getUTCDate() + (week - 1) * 7);
  return `${mondayWeek1.getUTCFullYear()}-${String(mondayWeek1.getUTCMonth() + 1).padStart(2, '0')}-${String(mondayWeek1.getUTCDate()).padStart(2, '0')}`;
}

/** Último día (domingo) de una semana PMS, considerando semanas fusionadas. */
export function finSemanaPmsISO(pmsCode) {
  const code = String(pmsCode || '').trim().toUpperCase();
  const inicio = inicioSemanaPmsISO(code);
  if (!inicio) return '';
  const extra = Object.entries(SEMANAS_PMS_FUSIONADAS).filter(([, destino]) => destino === code).length;
  const [y, m, d] = inicio.split('-').map(Number);
  const fin = new Date(Date.UTC(y, m - 1, d + 6 + extra * 7));
  return `${fin.getUTCFullYear()}-${String(fin.getUTCMonth() + 1).padStart(2, '0')}-${String(fin.getUTCDate()).padStart(2, '0')}`;
}

export function normalizarCodigoPms(raw, fallbackDate = new Date()) {
  const txt = String(raw == null ? '' : raw).trim().toUpperCase();
  if (!txt) return semanaPmsActiva(fallbackDate);
  const mFull = txt.match(/PMS\s*0?(\d{1,2})\s*[-/]\s*(\d{4})/);
  if (mFull) {
    const w = Number(mFull[1]);
    if (w >= 1 && w <= 53) return aplicarFusionPms(`PMS${String(w).padStart(2, '0')}-${mFull[2]}`);
  }
  const mShort = txt.match(/^(?:PMS|SEM|S|W)\s*0?(\d{1,2})$/) || txt.match(/^0?(\d{1,2})$/);
  if (mShort) {
    const w = Number(mShort[1]);
    if (w >= 1 && w <= 53) return aplicarFusionPms(`PMS${String(w).padStart(2, '0')}-${calcularSemanaPms(fallbackDate).year}`);
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(txt) || /^\d{2}[-/]\d{2}[-/]\d{2,4}$/.test(txt)) return semanaPmsActiva(txt);
  return txt;
}

export function compararSemanasPms(a, b) {
  const parse = (s) => {
    const m = String(s || '').toUpperCase().match(/PMS(\d{1,2})-(\d{4})/);
    return m ? { y: Number(m[2]), w: Number(m[1]) } : { y: 0, w: 0 };
  };
  const pa = parse(a);
  const pb = parse(b);
  return pa.y !== pb.y ? pa.y - pb.y : pa.w - pb.w;
}

export function ultimasSemanasPms(cantidad = 8, dateOrIso = new Date()) {
  const { year, month, day } = obtenerPartesFechaSantiago(dateOrIso);
  const refUtc = new Date(Date.UTC(year, month - 1, day));
  const out = [];
  const seen = new Set();
  for (let i = cantidad - 1; i >= 0; i--) {
    const d = new Date(refUtc.getTime() - i * 7 * 86400000);
    const iso = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
    const code = calcularSemanaPms(iso).code;
    if (!seen.has(code)) { seen.add(code); out.push(code); }
  }
  return out;
}
