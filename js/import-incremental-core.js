// @ts-check
// ============================================================================
// import-incremental-core.js — Núcleo puro de carga incremental (FASE 1B)
// ----------------------------------------------------------------------------
// - Cero dependencias externas ni de DOM/Firebase (testeable directo en Node).
// - Normaliza MH, fechas ISO, decimales con punto y espacios.
// - Calcula llaves deterministas por datos (Ciclos, SAP, Dynamox, Aceite).
// - Calcula huellas SHA-256 canónicas y compara contra índice de huellas.
// ============================================================================

import { serialExcelAPartes, esFechaValida } from './fechas-excel.js?v=2026-12-26by';

/**
 * Llave válida en RTDB (sin . # $ [ ] /).
 * @param {unknown} raw
 * @returns {string}
 */
export function sanearLlaveRtdb(raw) {
  return String(raw == null ? '' : raw)
    .trim()
    .replace(/[.#$\[\]\/]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Texto en mayúsculas, sin tildes ni espacios repetidos, para armar llaves.
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizarTextoLlave(raw) {
  return String(raw == null ? '' : raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

/**
 * MH normalizado para llaves ("mh 2709" → "MH2709"); '' si no es MH.
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizarMhLlave(raw) {
  const s = normalizarTextoLlave(raw).replace(/[\s\-_]+/g, '');
  const m = s.match(/^MH0*(\d{3,6}[A-Z]?)$/) || s.match(/(MH\d{3,6}[A-Z]?)/);
  if (!m) return '';
  return m[1].startsWith('MH') ? m[1] : `MH${m[1]}`;
}

/**
 * Fecha (y hora si viene) a `YYYY-MM-DD` / `YYYY-MM-DDTHH:mm:ss`.
 * - Serial de Excel (número o texto de 5 dígitos entre 30000 y 70000) → fecha, en UTC.
 * - dd-mm-aaaa / dd/mm/aa: lo ambiguo (≤12/≤12) se lee como día-mes, como escribe
 *   Excel es-CL; mm/dd solo cuando el segundo número es > 12.
 * - Una fecha con forma de fecha pero imposible (31-02-2026) devuelve ''.
 * - Un texto que no parece fecha se devuelve tal cual (compatibilidad con llaves
 *   antiguas que lo incluían).
 */
export function normalizarFechaIso(raw) {
  if (raw == null || raw === '') return '';
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof raw === 'number') {
    const p = Number.isFinite(raw) ? serialExcelAPartes(raw) : null;
    return p ? `${p.y}-${dosDig(p.mo)}-${dosDig(p.d)}` : String(raw);
  }
  const s = String(raw).trim();
  if (/^\d{5}(?:[.,]\d+)?$/.test(s)) {
    const p = serialExcelAPartes(s);
    if (p) return `${p.y}-${dosDig(p.mo)}-${dosDig(p.d)}`;
  }
  const horaIso = (h, mi, se) => {
    const hh = Number(h); const mm = Number(mi); const ss = Number(se || 0);
    if (hh > 23 || mm > 59 || ss > 59) return null;
    return `T${dosDig(hh)}:${dosDig(mm)}:${dosDig(ss)}`;
  };
  // ISO con o sin hora
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (iso) {
    if (!esFechaValida(Number(iso[1]), Number(iso[2]), Number(iso[3]))) return '';
    const datePart = `${iso[1]}-${dosDig(Number(iso[2]))}-${dosDig(Number(iso[3]))}`;
    if (iso[4] !== undefined) {
      const h = horaIso(iso[4], iso[5], iso[6]);
      return h ? `${datePart}${h}` : datePart;
    }
    return datePart;
  }
  // DD-MM-YYYY o DD/MM/YYYY o DD-MM-YY
  const cl = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (cl) {
    const p1 = Number(cl[1]);
    const p2 = Number(cl[2]);
    const yyyy = cl[3].length === 2 ? `20${cl[3]}` : cl[3];
    let dd = p1;
    let mm = p2;
    if (p2 > 12 && p1 <= 12) {
      mm = p1;
      dd = p2;
    }
    if (cl[3].length === 3 || !esFechaValida(Number(yyyy), mm, dd)) return '';
    const datePart = `${yyyy}-${dosDig(mm)}-${dosDig(dd)}`;
    if (cl[4] !== undefined) {
      const h = horaIso(cl[4], cl[5], cl[6]);
      return h ? `${datePart}${h}` : datePart;
    }
    return datePart;
  }
  return s;
}

function dosDig(n) {
  return String(n).padStart(2, '0');
}

/**
 * Número escrito como texto → number, o null si no es un número.
 * Acepta "1234,5" y "1,5" (coma decimal), "1.234,5" y "1.234.567" (miles es-CL),
 * "1,234.5" (miles en inglés) y "1.5". Un "1.234" solo se lee como decimal 1,234
 * (lo ambiguo no se trata como miles: hay mediciones con 3 decimales).
 */
export function numeroDesdeTexto(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (raw == null) return null;
  const s = String(raw).replace(/[\s\u00a0]/g, '');
  if (!s) return null;
  let t = null;
  if (/^-?\d{1,3}(?:\.\d{3})+,\d+$/.test(s) || /^-?\d{1,3}(?:\.\d{3}){2,}$/.test(s)) t = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(?:,\d{3})+\.\d+$/.test(s)) t = s.replace(/,/g, '');
  else if (/^-?\d+,\d+$/.test(s)) t = s.replace(',', '.');
  else if (/^-?\d+(?:\.\d+)?$/.test(s)) t = s;
  if (t === null) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function normalizarNumeroOString(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? Number(val.toFixed(6)) : 0;
  if (typeof val === 'boolean') return val;
  if (val == null) return '';
  const s = String(val).trim().replace(/\s+/g, ' ');
  // Solo textos con decimales o separador de miles; un entero ("4001") sigue siendo texto.
  if (/[.,]/.test(s)) {
    const n = numeroDesdeTexto(s);
    if (n !== null) return Number(n.toFixed(6));
  }
  return s;
}

/**
 * Valor con llaves ordenadas y fechas/números normalizados, para comparar y sacar huellas.
 * @param {unknown} val
 * @returns {any}
 */
export function canonicalizarValor(val) {
  if (Array.isArray(val)) {
    return val.map((v) => canonicalizarValor(v));
  }
  if (val && typeof val === 'object' && !(val instanceof Date)) {
    const out = {};
    const keys = Object.keys(val).sort();
    for (const k of keys) {
      if (k === 'huella' || k === 'actualizadoEn' || k === '_raw') continue;
      const v = val[k];
      if (v === undefined) continue;
      out[k] = canonicalizarValor(v);
    }
    return out;
  }
  if (val instanceof Date) return normalizarFechaIso(val);
  return normalizarNumeroOString(val);
}

/**
 * SHA-256 en hexadecimal (Web Crypto).
 * @param {string|ArrayLike<number>} input
 * @returns {Promise<string>}
 */
export async function calcularSha256Hex(input) {
  const bytes = typeof input === 'string'
    ? new TextEncoder().encode(input)
    : (input instanceof Uint8Array ? input : new Uint8Array(input));
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (!subtle) throw new Error('WEB_CRYPTO_UNAVAILABLE');
  const digest = await subtle.digest('SHA-256', /** @type {BufferSource} */ (bytes));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// Marcas de quién/cuándo importó: no son datos del Excel. No entran en la huella
// ni cuentan como cambio (si no, toda orden existente salía "con cambios").
export const CAMPOS_SELLO = ['updatedAt', 'updatedBy', 'importadoPor', 'archivo'];

/**
 * Huella corta (20 hex) del registro canonicalizado.
 * @param {unknown} registro
 * @returns {Promise<string>}
 */
export async function calcularHuellaRegistro(registro) {
  let base = registro;
  if (registro && typeof registro === 'object' && !Array.isArray(registro) && !(registro instanceof Date)) {
    base = { ...registro };
    CAMPOS_SELLO.forEach((k) => { delete base[k]; });
  }
  const canon = JSON.stringify(canonicalizarValor(base));
  const hex = await calcularSha256Hex(canon);
  return hex.slice(0, 20);
}

// --- Llaves únicas por módulo (FASE 1B, ítem 10) ---

/**
 * Llave determinista de un registro de Ciclos: MH_fecha_OM_punto.
 * @param {Record<string, any>} [rec]
 * @returns {string}
 */
export function llaveCiclos(rec = {}) {
  const mh = normalizarMhLlave(rec.e || rec.equipo || rec.mh || '');
  const fechaIso = normalizarFechaIso(rec.fechaIso || rec.fe || rec.fp || '').slice(0, 10) || `SEM${String(rec.s || '00').padStart(2, '0')}`;
  const om = normalizarTextoLlave(rec.om || 'SIN-OM').replace(/\s+/g, '') || 'SIN-OM';
  const punto = normalizarTextoLlave(rec.ac || rec.punto || 'GENERAL').replace(/\s+/g, '_').slice(0, 40) || 'GENERAL';
  return sanearLlaveRtdb(`${mh}_${fechaIso}_${om}_${punto}`);
}

/**
 * Llave determinista de una orden SAP: OM_operación.
 * @param {Moncon.OrdenSap} [rec]
 * @returns {string}
 */
export function llaveSap(rec = {}) {
  const om = normalizarTextoLlave(rec.numeroOrden || rec.om || '').replace(/\s+/g, '');
  const op = normalizarTextoLlave(rec.operacion || rec.op || '0000').replace(/\s+/g, '') || '0000';
  return sanearLlaveRtdb(`${om}_${op}`);
}

/**
 * LEGADO: llave antigua de dynamox_lecturas_v2. Solo sirve para registros que
 * traen dyid/serial y lastCollection; el Excel de estado no los trae y todas sus
 * filas caían en `_ESTADO`. Las importaciones usan llaveLecturaDynamox
 * (dynamox-core.js). Se conserva para reconocer las llaves antiguas.
 */
export function llaveDynamox(rec = {}) {
  const sensor = normalizarTextoLlave(rec.dyid || rec.spotId || rec.serial || rec.sensor || '').replace(/\s+/g, '');
  const fechaHora = normalizarFechaIso(rec.fechaIso || rec.lastCollection || rec.fechaHora || '') || 'ESTADO';
  return sanearLlaveRtdb(`${sensor}_${fechaHora.replace(/[:]/g, '')}`);
}

/**
 * Llave determinista de una muestra de aceite: idMuestra o MH_componente_fecha.
 * @param {Record<string, any>} [rec]
 * @returns {string}
 */
export function llaveAceite(rec = {}) {
  const idMuestra = normalizarTextoLlave(rec.idMuestra || rec.sampleId || rec.nroMuestra || '').replace(/\s+/g, '');
  if (idMuestra) return sanearLlaveRtdb(idMuestra);
  const mh = normalizarMhLlave(rec.mh || rec.equipo || '');
  const comp = normalizarTextoLlave(rec.compId || rec.componente || 'ACEITE').replace(/\s+/g, '_');
  const fecha = normalizarFechaIso(rec.fechaIso || rec.fechaMuestra || rec.fecha || '').slice(0, 10) || 'SIN_FECHA';
  return sanearLlaveRtdb(`${mh}_${comp}_${fecha}`);
}

// ============================================================================
// REGLA DE IMPORTACIÓN DE EXCEL HISTÓRICOS (todas: Dynamox, Ciclos, SAP,
// Aceite, Mediciones TAG, Hallazgos): llave determinista. Las llaves que NO
// existen se agregan completas; en las que ya existen solo se escriben los
// campos que cambiaron (camposCambiados / cambiosDeCandidata), y un vacío del
// Excel nunca borra un dato. Nunca se hace set() de un nodo completo: se
// escribe con update() multiruta solo en esas rutas.
// ============================================================================

/**
 * Clasifica las filas de un Excel en `nuevas` (llave inexistente en el índice
 * de huellas), `yaExistian` (misma huella) y `modificadas` (huella distinta:
 * candidatas a actualizar campo por campo tras leer el registro guardado).
 */
export async function compararRegistrosIncrementales(items = [], huellasExistentes = {}) {
  const nuevas = [];
  const yaExistian = [];
  const mapaExistente = huellasExistentes && typeof huellasExistentes === 'object' ? huellasExistentes : {};

  // Deduplicar dentro del mismo archivo: la PRIMERA ocurrencia de una llave gana
  const dedup = new Map();
  for (const item of items) {
    if (!item || !item.llave || !item.registro) continue;
    const llave = sanearLlaveRtdb(item.llave);
    if (!llave || dedup.has(llave)) continue;
    dedup.set(llave, item);
  }

  const modificadas = [];
  for (const [llave, item] of dedup.entries()) {
    const registro = item.registro;
    const huella = await calcularHuellaRegistro(registro);
    const previa = mapaExistente[llave];
    // cambiosContra(actual): opcional; arma lo que se compara contra el registro
    // guardado (solo lo que trae el Excel), para que los valores por defecto de
    // una fila nueva nunca pisen datos de una existente.
    const extra = typeof item.cambiosContra === 'function' ? { cambiosContra: item.cambiosContra } : {};
    if (Array.isArray(item.llavesAlternativas) && item.llavesAlternativas.length) {
      extra.llavesAlternativas = item.llavesAlternativas.map((k) => sanearLlaveRtdb(k)).filter((k) => k && k !== llave);
    }
    if (previa === undefined || previa === null) {
      nuevas.push({ llave, registro, huella, ...extra });
    } else if (previa === huella) {
      yaExistian.push({ llave, huella });
    } else {
      // Ya existía con otros valores: candidata a actualizar solo los campos que cambiaron.
      modificadas.push({ llave, registro, huella, huellaAnterior: previa, ...extra });
    }
  }

  return {
    totalLeidas: items.length,
    totalUnicas: dedup.size,
    nuevas,
    yaExistian,
    modificadas,
    sinCambios: yaExistian
  };
}

/**
 * Segunda barrera: las candidatas cuya llave sí existe en el nodo de registros
 * aunque falte en el índice de huellas (registros antiguos o escritos por otra
 * vía) dejan de ser nuevas y pasan a revisarse campo por campo.
 */
export function descartarLlavesExistentes(diff, existentes) {
  const set = existentes instanceof Set ? existentes : new Set(existentes || []);
  if (!set.size) return diff;
  const nuevas = [];
  const modificadas = [...(diff.modificadas || [])];
  (diff.nuevas || []).forEach((n) => {
    if (set.has(n.llave)) modificadas.push({ ...n, huellaAnterior: null });
    else nuevas.push(n);
  });
  return { ...diff, nuevas, modificadas };
}

/**
 * Candidatas nuevas cuya llave no existe pero sí una de sus `llavesAlternativas`
 * (p. ej. en Ciclos, la misma OM guardada con su fecha programada antes de
 * ejecutarse): pasan a revisarse campo por campo EN esa llave existente, en vez
 * de crear un duplicado. `existentes` = llaves alternativas presentes en el
 * nodo; `huellas` = índice llave → huella. Las llaves nunca cambian.
 */
export function resolverLlavesAlternativas(diff, huellas = {}, existentes = new Set()) {
  const set = existentes instanceof Set ? existentes : new Set(existentes || []);
  const mapa = huellas && typeof huellas === 'object' ? huellas : {};
  const usadas = new Set([...(diff.modificadas || []), ...(diff.yaExistian || [])].map((x) => x && x.llave));
  const nuevas = [];
  const modificadas = [...(diff.modificadas || [])];
  const yaExistian = [...(diff.yaExistian || [])];
  (diff.nuevas || []).forEach((n) => {
    const alt = (n.llavesAlternativas || []).find((k) => set.has(k) || (mapa[k] !== undefined && mapa[k] !== null));
    if (!alt) { nuevas.push(n); return; }
    if (usadas.has(alt)) { yaExistian.push({ llave: alt, huella: n.huella }); return; }
    usadas.add(alt);
    modificadas.push({ ...n, llave: alt, llaveOriginal: n.llave, huellaAnterior: mapa[alt] === undefined ? null : mapa[alt] });
  });
  return { ...diff, nuevas, modificadas, yaExistian, sinCambios: yaExistian };
}

const CAMPOS_NO_COMPARABLES = new Set(['huella', 'actualizadoEn', 'llave', '_raw', 'importacionId', ...CAMPOS_SELLO]);

/**
 * true si el valor trae dato: ni vacío, ni solo espacios/NBSP (típico de
 * exports SAP), ni un número no finito (NaN haría fallar el update del lote).
 */
export function valorConDato(valor) {
  if (valor === undefined || valor === null) return false;
  if (typeof valor === 'string') return valor.replace(/[\s\u00a0\u200b\ufeff]/g, '') !== '';
  if (typeof valor === 'number') return Number.isFinite(valor);
  return true;
}

/**
 * Campos del registro del Excel que difieren del registro guardado. Un valor
 * vacío en el Excel nunca borra un dato existente. Devuelve { campo: valorNuevo }.
 */
export function camposCambiados(actual = {}, registro = {}) {
  const out = {};
  const base = actual && typeof actual === 'object' ? actual : {};
  Object.entries(registro || {}).forEach(([campo, valor]) => {
    if (CAMPOS_NO_COMPARABLES.has(campo)) return;
    if (!valorConDato(valor)) return;
    const a = JSON.stringify(canonicalizarValor(valor));
    const b = base[campo] === undefined ? undefined : JSON.stringify(canonicalizarValor(base[campo]));
    if (a !== b) out[campo] = valor;
  });
  return out;
}

/**
 * Cambios de una candidata contra el registro guardado (leído de la base por
 * su llave). Si la candidata trae `cambiosContra(actual)`, se compara lo que
 * esa función devuelve (solo campos del Excel, derivados contra lo guardado);
 * si no, el registro completo.
 */
export function cambiosDeCandidata(candidata = {}, actual = {}) {
  const base = actual && typeof actual === 'object' ? actual : {};
  const objetivo = candidata && typeof candidata.cambiosContra === 'function'
    ? candidata.cambiosContra(base)
    : (candidata && candidata.registro);
  return camposCambiados(base, objetivo || {});
}

/**
 * Rutas multiruta de los registros que cambiaron: solo `${nodo}/${llave}/${campo}`
 * de cada campo distinto, más la huella nueva. Nunca el registro completo.
 */
export function rutasCambios(diff, nodoRegistros, nodoHuellas, ahora = Date.now()) {
  const entries = [];
  (diff.modificadas || []).forEach((item) => {
    if (!item || !item.llave || !item.cambios) return;
    const campos = Object.entries(item.cambios);
    if (!campos.length) return;
    campos.forEach(([campo, valor]) => entries.push([`${nodoRegistros}/${item.llave}/${campo}`, valor]));
    entries.push([`${nodoRegistros}/${item.llave}/actualizadoEn`, ahora]);
    // Actualizado en una llave alternativa (su fecha ya no coincide con la llave): se
    // guarda la llave en el registro para que quien lo reescriba (saveRecords de Ciclos
    // usa rec.llave) no lo duplique en otra.
    if (item.llaveOriginal) entries.push([`${nodoRegistros}/${item.llave}/llave`, item.llave]);
    // updatedAt/updatedBy solo cuando hubo un cambio real.
    const reg = item.registro || {};
    ['updatedAt', 'updatedBy'].forEach((k) => {
      if (reg[k] !== undefined && reg[k] !== null && reg[k] !== '') entries.push([`${nodoRegistros}/${item.llave}/${k}`, reg[k]]);
    });
    if (nodoHuellas) entries.push([`${nodoHuellas}/${item.llave}`, item.huella]);
  });
  return entries;
}

/**
 * Huellas de registros sin cambios cuya huella guardada quedó vieja (por
 * ejemplo, calculada con importadoPor/updatedAt). Se reescriben al grabar una
 * importación para que la próxima no vuelva a leerlos uno por uno.
 */
export function rutasHuellasRefrescar(diff, nodoHuellas) {
  if (!nodoHuellas) return [];
  return (diff.huellasRefrescar || [])
    .filter((h) => h && h.llave && h.huella)
    .map((h) => [`${nodoHuellas}/${h.llave}`, h.huella]);
}

/**
 * Rutas multiruta de una importación: SOLO las llaves nuevas (registro + su
 * huella). Nunca la raíz de un nodo ni una llave que ya existía.
 */
export function rutasSoloNuevas(diff, nodoRegistros, nodoHuellas, ahora = Date.now()) {
  const entries = [];
  (diff.nuevas || []).forEach((item) => {
    if (!item || !item.llave) return;
    // actualizadoEn: sin él, las pantallas que leen sólo cambios (delta) no ven las filas nuevas.
    entries.push([`${nodoRegistros}/${item.llave}`, { ...item.registro, huella: item.huella, actualizadoEn: ahora }]);
    if (nodoHuellas) entries.push([`${nodoHuellas}/${item.llave}`, item.huella]);
  });
  return entries;
}

/** Texto para el usuario: "X nuevas, Z actualizadas, Y sin cambios" (o "X nuevas, Y ya existían (omitidas)"). */
export function textoResumenImportacion(diff = {}) {
  const cuenta = (v) => (typeof v === 'number' ? v : (Array.isArray(v) ? v.length : 0));
  const n = cuenta(diff.nuevas);
  const m = cuenta(diff.modificadas);
  const y = cuenta(diff.yaExistian !== undefined ? diff.yaExistian : diff.sinCambios);
  const fmt = (v) => v.toLocaleString('es-CL');
  if (m > 0) {
    return `${fmt(n)} ${n === 1 ? 'nueva' : 'nuevas'}, ${fmt(m)} ${m === 1 ? 'actualizada' : 'actualizadas'}, ${fmt(y)} sin cambios`;
  }
  return `${fmt(n)} ${n === 1 ? 'nueva' : 'nuevas'}, ${fmt(y)} ya ${y === 1 ? 'existía (omitida)' : 'existían (omitidas)'}`;
}

/** Hash corto determinista (FNV-1a 32 bits en base 36, 7 caracteres). No es aleatorio. */
export function hashCortoDeterminista(texto) {
  let h = 0x811c9dc5;
  const s = String(texto == null ? '' : texto);
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36).padStart(7, '0');
}

/**
 * Llave determinista de un bloque de Mediciones por TAG importado desde
 * Excel: MH + fecha + OM + hash de su identidad (programa, evento y títulos
 * de las tablas). Los VALORES medidos no entran en la llave: si el Excel trae
 * otros valores para la misma medición, la llave es la misma y se omite.
 */
export function llaveMedicionTag(bloque = {}) {
  const mh = normalizarMhLlave(bloque.equipo || bloque.mh || '') || 'SIN-MH';
  const fecha = normalizarFechaIso(bloque.fecha || '').slice(0, 10) || 'SIN-FECHA';
  const om = normalizarTextoLlave(bloque.om || '').replace(/\s+/g, '') || 'SIN-OM';
  const identidad = [
    normalizarTextoLlave(bloque.programa || ''),
    normalizarTextoLlave(bloque.evento || ''),
    ...((Array.isArray(bloque.sections) ? bloque.sections : []).map((sec) => normalizarTextoLlave((sec && (sec.title || sec.id)) || '')))
  ].join('|');
  return sanearLlaveRtdb(`IMP_${mh}_${fecha}_${om}_${hashCortoDeterminista(identidad)}`);
}

/**
 * Parche del resumen por equipo que nunca hace retroceder `ultimaMedicion`:
 * si lo importado es más antiguo que lo guardado, solo completa campos vacíos.
 * Devuelve { campo: valor } con los campos a escribir (rutas por campo).
 * @param {Record<string, any>} [actual]
 * @param {Record<string, any>} [patch]
 * @returns {Record<string, any>}
 */
export function fusionarResumenEquipo(actual = {}, patch = {}) {
  /** @type {Record<string, any>} */
  const prev = actual && typeof actual === 'object' ? actual : {};
  /** @type {Record<string, any>} */
  const out = {};
  if (!patch || typeof patch !== 'object') return out;
  const masAntiguo = Boolean(prev.ultimaMedicion && patch.ultimaMedicion && String(patch.ultimaMedicion) < String(prev.ultimaMedicion));
  const sinFechaNueva = !patch.ultimaMedicion && Boolean(prev.ultimaMedicion);
  Object.entries(patch).forEach(([k, v]) => {
    if (v === undefined || k === 'actualizadoEn') return;
    if (k === 'mh') {
      if (!prev.mh) out.mh = v;
      return;
    }
    if (masAntiguo || sinFechaNueva) {
      if (prev[k] === undefined || prev[k] === null || prev[k] === '') out[k] = v;
      return;
    }
    if (prev[k] !== v) out[k] = v;
  });
  if (Object.keys(out).length) out.actualizadoEn = Date.now();
  return out;
}

/**
 * Plan para confirmar qué llaves existen sin un get() por llave: las llaves que
 * comparten prefijo (lo que va antes del primer "_": el MH en Ciclos, el sensor
 * en Dynamox) y son al menos `minGrupo` se leen con UNA consulta por rango de
 * llave; el resto, de a una. `limite` acota cada consulta: si se alcanza, ese
 * grupo se vuelve a revisar llave por llave.
 */
export function planLecturaLlaves(llaves = [], { minGrupo = 20, maxLimite = 5000 } = {}) {
  const lista = Array.from(new Set((llaves || []).filter(Boolean))).sort();
  const porPrefijo = new Map();
  lista.forEach((k) => {
    const i = k.indexOf('_');
    const pre = i > 0 ? k.slice(0, i) : k;
    if (!porPrefijo.has(pre)) porPrefijo.set(pre, []);
    porPrefijo.get(pre).push(k);
  });
  const grupos = [];
  const sueltas = [];
  porPrefijo.forEach((ks) => {
    if (ks.length >= minGrupo) {
      grupos.push({ desde: ks[0], hasta: ks[ks.length - 1], llaves: ks, limite: Math.min(maxLimite, ks.length * 3 + 50) });
    } else {
      sueltas.push(...ks);
    }
  });
  return { grupos, sueltas };
}

/**
 * Parte las escrituras en lotes de a lo más `maxPorLote` rutas.
 * @param {Array<[string, any]>} [entries]  [ruta, valor]
 * @param {number} [maxPorLote]
 * @returns {Array<Record<string, any>>}  un objeto { ruta: valor } por lote
 */
export function partirEnLotes(entries = [], maxPorLote = 500) {
  const lotes = [];
  let actual = {};
  let count = 0;
  for (const [k, v] of entries) {
    actual[k] = v;
    count++;
    if (count >= maxPorLote) {
      lotes.push(actual);
      actual = {};
      count = 0;
    }
  }
  if (count > 0) lotes.push(actual);
  return lotes;
}

/**
 * Resumen por equipo (equipos_resumen_v1/{mh}) con lo importado; null si no es MH.
 * @param {unknown} mh
 * @param {Record<string, any>} [datos]
 * @param {Record<string, any>} [prev]
 * @returns {Record<string, any>|null}
 */
export function construirResumenEquipoPatch(mh, datos = {}, prev = {}) {
  const mhNorm = normalizarMhLlave(mh);
  if (!mhNorm) return null;
  return {
    ...prev,
    mh: mhNorm,
    ...(datos.area ? { area: String(datos.area).trim() } : {}),
    ...(datos.critico !== undefined ? { critico: Boolean(datos.critico) } : {}),
    ...(datos.ultimaMedicion !== undefined ? { ultimaMedicion: datos.ultimaMedicion } : {}),
    ...(datos.diasSinMedir !== undefined ? { diasSinMedir: datos.diasSinMedir } : {}),
    ...(datos.estadoCiclo !== undefined ? { estadoCiclo: datos.estadoCiclo } : {}),
    ...(datos.ultimaOm !== undefined ? { ultimaOm: datos.ultimaOm } : {}),
    ...(datos.estadoSap !== undefined ? { estadoSap: datos.estadoSap } : {}),
    ...(datos.ultimoNivel !== undefined ? { ultimoNivel: datos.ultimoNivel } : {}),
    actualizadoEn: Date.now()
  };
}
