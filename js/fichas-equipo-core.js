// @ts-check
// ============================================================================
// js/fichas-equipo-core.js — Ficha técnica por equipo (funciones puras)
// ----------------------------------------------------------------------------
// - leerPlaca(texto): extrae datos de una placa (texto OCR) para prellenar.
// - normalizarCodigoRodamiento / frecuenciasRodamiento: cruza el código con la
//   base NTN de la Biblioteca y calcula BPFO, BPFI, BSF y FTF a la rpm dada.
// - sanearFicha: deja solo campos conocidos y textos acotados antes de guardar.
// ============================================================================

export const MARCAS_CONOCIDAS = [
  'WEG', 'SIEMENS', 'ABB', 'TECO', 'BALDOR', 'TOSHIBA', 'NIDEC', 'US MOTORS', 'MARATHON', 'HYUNDAI',
  'LEROY-SOMER', 'LEROY SOMER', 'BROOK CROMPTON', 'VEM', 'LAFERT', 'WOLONG', 'GE', 'RELIANCE', 'REGAL',
  'SEW', 'SEW-EURODRIVE', 'FALK', 'FLENDER', 'REXNORD', 'HANSEN', 'SUMITOMO', 'NORD', 'BONFIGLIOLI',
  'DODGE', 'DAVID BROWN', 'BREVINI', 'ROSSI', 'METSO', 'FLSMIDTH', 'KSB', 'WARMAN', 'WEIR', 'GOULDS'
];

export const PUNTOS_RODAMIENTO = [
  'Motor LA', 'Motor LOA', 'Reductor entrada', 'Reductor intermedio', 'Reductor salida',
  'Descanso LA', 'Descanso LOA', 'Polea motriz', 'Polea conducida', 'Bomba LA', 'Bomba LOA', 'Otro'
];

const num = (s) => {
  const n = Number(String(s).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

const RE_ROD = /\b((?:NU|NJ|NUP|N|QJ)\s?\d{3,4}[A-Z]{0,3}|2[2-4]\d{3}[A-Z]{0,4}|23\d\/\d{3}[A-Z]{0,3}|1[0-3]\d{2}[A-Z]{0,2}|7[23]\d{2}[A-Z]{0,4}|6[0-4]\d{2})(?:[-\s.]?(?:2ZR?|ZZ|2RS1?|2Z|C3|C4|ECP|EK|K|MB|CC|E|W33))*\b/gi;

/**
 * Código de rodamiento sin marca ni espacios ("SKF 22211 E" → "22211E").
 * @param {unknown} codigo
 * @returns {string}
 */
export function normalizarCodigoRodamiento(codigo) {
  let c = String(codigo || '').toUpperCase().replace(/\s+/g, '').trim();
  if (!c) return '';
  c = c.replace(/[-.](?=[A-Z0-9])/g, '');
  // Quitar sufijos de juego, sello y jaula que no cambian la geometría
  let prev;
  do {
    prev = c;
    c = c.replace(/(2ZR|2RS1|2RS|ZZ|2Z|C3|C4|ECP|EK|W33|MB|CC|JEM|TVP|TN9|M|K)$/, '');
  } while (c !== prev && c.length > 4);
  return c;
}

/** Busca el código en la base (lista de filas NTN) y calcula frecuencias. */
export function frecuenciasRodamiento(codigo, rpm, rodamientos = []) {
  const base = normalizarCodigoRodamiento(codigo);
  if (!base) return null;
  // Exacto, luego variantes de diseño que no cambian la designación (E, B, CA, EA...):
  // NTN lista 22211 como 22211B; SKF/Dodge lo venden como 22211 o 22211E.
  const sinSufijo = base.replace(/(E|B|CA|EA|CD|CC)$/, '');
  const candidatos = [base, `${base}E`, `${base}B`, sinSufijo, `${sinSufijo}E`, `${sinSufijo}B`, `${sinSufijo}CA`, `${sinSufijo}EA`];
  const fila = candidatos.map((c) => rodamientos.find((r) => String(r[0]).toUpperCase() === c)).find(Boolean);
  if (!fila) return { codigo: base, encontrado: false };
  const [cod, , nBolas, , , , fBpfo, fBpfi, fFtf, fBsf] = fila;
  const f1 = num(rpm) && num(rpm) > 0 ? num(rpm) / 60 : null;
  const r2 = (x) => (f1 ? Math.round(x * f1 * 100) / 100 : null);
  return {
    codigo: cod,
    encontrado: true,
    nBolas,
    factores: { bpfo: fBpfo, bpfi: fBpfi, ftf: fFtf, bsf: fBsf },
    hz: f1 ? { f1x: Math.round(f1 * 100) / 100, bpfo: r2(fBpfo), bpfi: r2(fBpfi), ftf: r2(fFtf), bsf: r2(fBsf) } : null
  };
}

/** Lee el texto de una placa (OCR) y devuelve los datos que reconoce. */
export function leerPlaca(texto) {
  const t = String(texto || '').replace(/\r/g, '');
  const T = t.toUpperCase();
  const out = {};

  const marca = MARCAS_CONOCIDAS.find((m) => new RegExp(`(^|[^A-Z])${m.replace(/[-\s]/g, '[-\\s]?')}([^A-Z]|$)`).test(T));
  if (marca) out.marca = marca.replace('LEROY SOMER', 'LEROY-SOMER');

  const kw = t.match(/(\d+(?:[.,]\d+)?)\s*kW\b/i);
  const hp = t.match(/(\d+(?:[.,]\d+)?)\s*(?:HP|CV)\b/i);
  if (kw) out.potenciaKw = num(kw[1]);
  else if (hp && num(hp[1])) out.potenciaKw = Math.round(num(hp[1]) * 0.7457 * 10) / 10;
  if (hp) out.potenciaHp = num(hp[1]);

  const rpm = t.match(/(\d[\d.,]{2,5})\s*(?:RPM|R\.?P\.?M|r\/min|min-1|min⁻¹|1\/min)/i);
  if (rpm) {
    const v = num(rpm[1].replace(/[.,](?=\d{3}\b)/, ''));
    if (v && v >= 100 && v <= 4000) out.rpm = v;
  }

  const volt = t.match(/(\d{3,5}(?:\s*[\/ΔY∆-]\s*\d{3,5})?)\s*V(?![A-Z])/i);
  if (volt) out.voltaje = `${volt[1].replace(/\s+/g, '')} V`;

  const amp = t.match(/(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+(?:[.,]\d+)?)?)\s*A(?![A-Z])/);
  if (amp) out.corriente = `${amp[1].replace(/\s+/g, '')} A`;

  const hz = t.match(/\b(50|60)\s*Hz\b/i);
  if (hz) out.frecuenciaHz = Number(hz[1]);

  const frame = t.match(/(?:FRAME|CARCASA|CARC\.?|FR\.?)\s*[:.]?\s*([0-9]{2,3}[A-Z0-9\/-]{0,6})/i)
    || t.match(/\b((?:IEC\s*)?[0-9]{2,3}(?:S|M|L|SM|ML|S\/M|M\/L)|[0-9]{3,4}T{1,2}S?)\b/);
  if (frame) out.frame = frame[1].replace(/^IEC\s*/i, '').toUpperCase();

  const serie = t.match(/(?:S\/N|SN|N[º°O]\.?\s*(?:DE\s*)?SERIE|SERIAL(?:\s*NO\.?)?|SERIE)\s*[:.]?\s*([A-Z0-9][A-Z0-9\-\/]{3,})/i);
  if (serie) out.serie = serie[1].toUpperCase();

  const modelo = t.match(/(?:MODEL[O]?|MOD\.?|TYPE|TIPO)\s*[:.]?\s*([A-Z0-9][A-Z0-9\-\/. ]{2,24})/i);
  if (modelo) out.modelo = modelo[1].trim().replace(/\s{2,}.*/, '').toUpperCase();

  const ratio = t.match(/(?:\bi\b|RATIO|RELACI[OÓ]N|RED\.?)\s*[=:]?\s*(\d+(?:[.,]\d+)?)\s*(?::\s*1)?/i);
  if (ratio && num(ratio[1]) && num(ratio[1]) > 1 && num(ratio[1]) < 1000) out.razon = num(ratio[1]);

  // Rodamientos con su lado si la placa lo indica (DE/NDE, LA/LOA)
  const rodamientos = [];
  const ladoDe = (previo) => {
    const P = previo.toUpperCase();
    const iLoa = Math.max(P.lastIndexOf('NDE'), P.lastIndexOf('LOA'), P.lastIndexOf('N.D.E'), P.lastIndexOf('REAR'), P.lastIndexOf('TRAS'));
    const m = [...P.matchAll(/(?:^|[^A-Z])(DE|LA|D\.E|DRIVE|FRONT|DEL)(?=[^A-Z]|$)/g)];
    const iLa = m.length ? m[m.length - 1].index + m[m.length - 1][0].length : -1;
    if (iLoa < 0 && iLa < 0) return '';
    return iLoa >= iLa - 1 && iLoa >= 0 ? 'Motor LOA' : 'Motor LA';
  };
  t.split('\n').forEach((linea) => {
    let desde = 0;
    for (const m of linea.matchAll(RE_ROD)) {
      const cod = m[0].toUpperCase().replace(/\s+/g, '');
      const previo = linea.slice(desde, m.index);
      desde = m.index + m[0].length;
      // Evitar confundir voltajes, rpm o años con códigos de rodamiento
      if (/^\d{4}$/.test(cod) && (Number(cod) === out.rpm || /V|RPM|MIN|HZ|20\d\d/i.test(linea.slice(m.index + cod.length, m.index + cod.length + 5)))) continue;
      if (!/^6[0-4]\d{2}/.test(cod) && /^\d{4}$/.test(cod)) continue;
      if (!rodamientos.some((r) => r.codigo === cod)) rodamientos.push({ punto: ladoDe(previo), codigo: cod });
    }
  });
  if (rodamientos.length === 2 && !rodamientos[0].punto && !rodamientos[1].punto) {
    rodamientos[0].punto = 'Motor LA';
    rodamientos[1].punto = 'Motor LOA';
  }
  if (rodamientos.length) out.rodamientos = rodamientos;
  return out;
}

const txt = (v, max = 80) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const numOrNull = (v) => {
  const n = num(v);
  return n === null ? null : n;
};

export const CAMPOS_MOTOR = ['marca', 'modelo', 'potenciaKw', 'rpm', 'voltaje', 'corriente', 'frecuenciaHz', 'frame', 'serie'];
export const CAMPOS_REDUCTOR = ['marca', 'modelo', 'razon', 'rpmSalida', 'aceite', 'litros', 'serie'];
const NUMERICOS = new Set(['potenciaKw', 'rpm', 'frecuenciaHz', 'razon', 'rpmSalida', 'litros']);

function bloque(obj, campos) {
  const o = {};
  for (const c of campos) {
    const v = obj ? obj[c] : undefined;
    if (v === undefined || v === null || v === '') continue;
    if (NUMERICOS.has(c)) { const n = numOrNull(v); if (n !== null) o[c] = n; } else o[c] = txt(v);
  }
  return o;
}

/**
 * Ficha técnica (moncon_fichas_equipo_v1/{mh}) con los campos conocidos y tipos limpios.
 * @param {Record<string, any>} [f]
 * @returns {Record<string, any>}
 */
export function sanearFicha(f = {}) {
  return {
    descripcion: txt(f.descripcion, 160),
    motor: bloque(f.motor, CAMPOS_MOTOR),
    reductor: bloque(f.reductor, CAMPOS_REDUCTOR),
    rodamientos: (Array.isArray(f.rodamientos) ? f.rodamientos : [])
      .map((r) => ({ punto: txt(r.punto, 40), codigo: txt(r.codigo, 30).toUpperCase(), rpm: numOrNull(r.rpm), nota: txt(r.nota, 120) }))
      .filter((r) => r.codigo)
      .slice(0, 30),
    notas: txt(f.notas, 2000)
  };
}

/** Línea de resumen para el índice de equipos con ficha. */
export function resumenFicha(f = {}, extra = {}) {
  const m = (f && f.motor) || {};
  return {
    marca: m.marca || '',
    potenciaKw: m.potenciaKw ?? null,
    rpm: m.rpm ?? null,
    nRodamientos: Array.isArray(f.rodamientos) ? f.rodamientos.length : 0,
    ...extra
  };
}
