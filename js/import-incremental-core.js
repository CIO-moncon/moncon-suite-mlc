// ============================================================================
// import-incremental-core.js — Núcleo puro de carga incremental (FASE 1B)
// ----------------------------------------------------------------------------
// - Cero dependencias externas ni de DOM/Firebase (testeable directo en Node).
// - Normaliza MH, fechas ISO, decimales con punto y espacios.
// - Calcula llaves deterministas por datos (Ciclos, SAP, Dynamox, Aceite).
// - Calcula huellas SHA-256 canónicas y compara contra índice de huellas.
// ============================================================================

export function sanearLlaveRtdb(raw) {
  return String(raw == null ? '' : raw)
    .trim()
    .replace(/[.#$\[\]\/]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function normalizarTextoLlave(raw) {
  return String(raw == null ? '' : raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

export function normalizarMhLlave(raw) {
  const s = normalizarTextoLlave(raw).replace(/[\s\-_]+/g, '');
  const m = s.match(/^MH0*(\d{3,6}[A-Z]?)$/) || s.match(/(MH\d{3,6}[A-Z]?)/);
  if (!m) return '';
  return m[1].startsWith('MH') ? m[1] : `MH${m[1]}`;
}

export function normalizarFechaIso(raw) {
  if (raw == null || raw === '') return '';
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = String(raw).trim();
  // ISO con o sin hora
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (iso) {
    const datePart = `${iso[1]}-${String(Number(iso[2])).padStart(2, '0')}-${String(Number(iso[3])).padStart(2, '0')}`;
    if (iso[4] !== undefined) {
      const hh = String(Number(iso[4])).padStart(2, '0');
      const mm = String(Number(iso[5])).padStart(2, '0');
      const ss = String(Number(iso[6] || 0)).padStart(2, '0');
      return `${datePart}T${hh}:${mm}:${ss}`;
    }
    return datePart;
  }
  // DD-MM-YYYY o DD/MM/YYYY o DD-MM-YY
  const cl = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (cl) {
    let p1 = Number(cl[1]);
    let p2 = Number(cl[2]);
    const yyyy = cl[3].length === 2 ? `20${cl[3]}` : cl[3];
    let dd = p1;
    let mm = p2;
    if (p2 > 12 && p1 <= 12) {
      mm = p1;
      dd = p2;
    }
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      const datePart = `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
      if (cl[4] !== undefined) {
        const hh = String(Number(cl[4])).padStart(2, '0');
        const min = String(Number(cl[5])).padStart(2, '0');
        const sec = String(Number(cl[6] || 0)).padStart(2, '0');
        return `${datePart}T${hh}:${min}:${sec}`;
      }
      return datePart;
    }
  }
  return s;
}

function normalizarNumeroOString(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? Number(val.toFixed(6)) : 0;
  if (typeof val === 'boolean') return val;
  if (val == null) return '';
  const s = String(val).trim().replace(/\s+/g, ' ');
  if (/^-?\d+,\d+$/.test(s)) {
    const n = Number(s.replace(',', '.'));
    if (Number.isFinite(n)) return Number(n.toFixed(6));
  }
  if (/^-?\d+\.\d+$/.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n)) return Number(n.toFixed(6));
  }
  return s;
}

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

export async function calcularSha256Hex(input) {
  const bytes = typeof input === 'string'
    ? new TextEncoder().encode(input)
    : (input instanceof Uint8Array ? input : new Uint8Array(input));
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (!subtle) throw new Error('WEB_CRYPTO_UNAVAILABLE');
  const digest = await subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function calcularHuellaRegistro(registro) {
  const canon = JSON.stringify(canonicalizarValor(registro));
  const hex = await calcularSha256Hex(canon);
  return hex.slice(0, 20);
}

// --- Llaves únicas por módulo (FASE 1B, ítem 10) ---

export function llaveCiclos(rec = {}) {
  const mh = normalizarMhLlave(rec.e || rec.equipo || rec.mh || '');
  const fechaIso = normalizarFechaIso(rec.fechaIso || rec.fe || rec.fp || '').slice(0, 10) || `SEM${String(rec.s || '00').padStart(2, '0')}`;
  const om = normalizarTextoLlave(rec.om || 'SIN-OM').replace(/\s+/g, '') || 'SIN-OM';
  const punto = normalizarTextoLlave(rec.ac || rec.punto || 'GENERAL').replace(/\s+/g, '_').slice(0, 40) || 'GENERAL';
  return sanearLlaveRtdb(`${mh}_${fechaIso}_${om}_${punto}`);
}

export function llaveSap(rec = {}) {
  const om = normalizarTextoLlave(rec.numeroOrden || rec.om || '').replace(/\s+/g, '');
  const op = normalizarTextoLlave(rec.operacion || rec.op || '0000').replace(/\s+/g, '') || '0000';
  return sanearLlaveRtdb(`${om}_${op}`);
}

export function llaveDynamox(rec = {}) {
  const sensor = normalizarTextoLlave(rec.dyid || rec.spotId || rec.serial || rec.sensor || '').replace(/\s+/g, '');
  const fechaHora = normalizarFechaIso(rec.fechaIso || rec.lastCollection || rec.fechaHora || '') || 'ESTADO';
  return sanearLlaveRtdb(`${sensor}_${fechaHora.replace(/[:]/g, '')}`);
}

export function llaveAceite(rec = {}) {
  const idMuestra = normalizarTextoLlave(rec.idMuestra || rec.sampleId || rec.nroMuestra || '').replace(/\s+/g, '');
  if (idMuestra) return sanearLlaveRtdb(idMuestra);
  const mh = normalizarMhLlave(rec.mh || rec.equipo || '');
  const comp = normalizarTextoLlave(rec.compId || rec.componente || 'ACEITE').replace(/\s+/g, '_');
  const fecha = normalizarFechaIso(rec.fechaIso || rec.fechaMuestra || rec.fecha || '').slice(0, 10) || 'SIN_FECHA';
  return sanearLlaveRtdb(`${mh}_${comp}_${fecha}`);
}

export async function compararRegistrosIncrementales(items = [], huellasExistentes = {}) {
  const nuevas = [];
  const modificadas = [];
  const sinCambios = [];
  const mapaExistente = huellasExistentes && typeof huellasExistentes === 'object' ? huellasExistentes : {};

  // Deduplicar dentro del mismo archivo (última ocurrencia gana)
  const dedup = new Map();
  for (const item of items) {
    if (!item || !item.llave || !item.registro) continue;
    dedup.set(sanearLlaveRtdb(item.llave), item.registro);
  }

  for (const [llave, registro] of dedup.entries()) {
    const huella = await calcularHuellaRegistro(registro);
    const huellaAnterior = mapaExistente[llave];
    if (!huellaAnterior) {
      nuevas.push({ llave, registro, huella });
    } else if (huellaAnterior !== huella) {
      modificadas.push({ llave, registro, huella, huellaAnterior });
    } else {
      sinCambios.push({ llave, huella });
    }
  }

  return {
    totalLeidas: items.length,
    totalUnicas: dedup.size,
    nuevas,
    modificadas,
    sinCambios
  };
}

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

export function construirResumenEquipoPatch(mh, datos = {}, prev = {}) {
  const mhNorm = normalizarMhLlave(mh);
  if (!mhNorm) return null;
  return {
    ...prev,
    mh: mhNorm,
    ...(datos.ultimaMedicion !== undefined ? { ultimaMedicion: datos.ultimaMedicion } : {}),
    ...(datos.diasSinMedir !== undefined ? { diasSinMedir: datos.diasSinMedir } : {}),
    ...(datos.estadoCiclo !== undefined ? { estadoCiclo: datos.estadoCiclo } : {}),
    ...(datos.ultimaOm !== undefined ? { ultimaOm: datos.ultimaOm } : {}),
    ...(datos.estadoSap !== undefined ? { estadoSap: datos.estadoSap } : {}),
    ...(datos.ultimoNivel !== undefined ? { ultimoNivel: datos.ultimoNivel } : {}),
    actualizadoEn: Date.now()
  };
}
