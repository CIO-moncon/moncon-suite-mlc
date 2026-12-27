// @ts-check
// ============================================================================
// umbrales-norma.js — Evaluación técnica de severidad según normas (MONCON)
// ----------------------------------------------------------------------------
// - Vibración: ISO 20816-3 (por grupo y soporte) e ISO 20816-9 (reductores/HPGR)
// - Aceite: ISO 4406 (limpieza) + ASTM D7720 (límites estadísticos por historial)
// - Termografía: ISO 18434-1 + criterios ΔT NETA
// - Semáforo único de 4 niveles + Sin dato:
//   NORMAL (✔️), PRECAUCION (◆), ALERTA (▲), CRITICO (●), SIN_DATO (■)
// ============================================================================

export const NIVELES_SEMAFORO = {
  NORMAL:     { codigo: 'NORMAL',     forma: '✔️', etiqueta: 'Normal',     chipClass: 'mp-chip--ok',      dataSeverity: 'normal',     peso: 1 },
  PRECAUCION: { codigo: 'PRECAUCION', forma: '◆',  etiqueta: 'Precaución', chipClass: 'mp-chip--caution', dataSeverity: 'precaucion', peso: 2 },
  ALERTA:     { codigo: 'ALERTA',     forma: '▲',  etiqueta: 'Alerta',     chipClass: 'mp-chip--warn',    dataSeverity: 'alerta',     peso: 3 },
  CRITICO:    { codigo: 'CRITICO',    forma: '●',  etiqueta: 'Crítico',    chipClass: 'mp-chip--crit',    dataSeverity: 'critico',    peso: 4 },
  SIN_DATO:   { codigo: 'SIN_DATO',   forma: '■',  etiqueta: 'Sin dato',   chipClass: 'mp-chip--nodata',  dataSeverity: 'sin-dato',   peso: 0 }
};

export const LIMITES_ISO_20816 = {
  grupo2: {
    rigido:   { ab: 1.4, bc: 2.8, cd: 4.5, norma: 'ISO 20816-3 (grupo 2 · soporte rígido)' },
    flexible: { ab: 2.3, bc: 4.5, cd: 7.1, norma: 'ISO 20816-3 (grupo 2 · soporte flexible)' }
  },
  grupo1: {
    rigido:   { ab: 2.3, bc: 4.5, cd: 7.1, norma: 'ISO 20816-3 (grupo 1 · soporte rígido)' },
    flexible: { ab: 3.5, bc: 7.1, cd: 11.0, norma: 'ISO 20816-3 (grupo 1 · soporte flexible)' }
  },
  reductor: {
    rigido:   { ab: 2.8, bc: 4.5, cd: 7.5, norma: 'ISO 20816-9 (reductor / caja de engranajes)' },
    flexible: { ab: 2.8, bc: 4.5, cd: 7.5, norma: 'ISO 20816-9 (reductor / HPGR)' }
  }
};

// Umbrales propios del equipo (roadmap fase 4): activos_criticos/{mh}/limitesIsoEquipo
// = { bc, cd (mm/s), autor, fecha, activo? }. Los edita solo un Administrador
// desde la ficha técnica (js/limites-equipo-core.js). Mandan sobre el grupo y el
// soporte (de la ficha o del selector manual del Centro 360°). Sin el campo, o
// con valores inválidos o activo === false, todo sigue igual. Copia exacta en
// scripts/rul_compartido.py (normalizar_limites_iso_equipo).
export const LIMITE_ISO_EQUIPO_MAX = 50;

/** Número de un campo de límites ('4,5' o 4.5); null si no es un número finito. */
function numeroLimite(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * Valida limitesIsoEquipo: 0 < B/C < C/D ≤ 50 mm/s, redondeados a 2 decimales.
 * @param {unknown} raw
 * @returns {Moncon.LimitesIsoEquipo|null}
 */
export function normalizarLimitesIsoEquipo(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = /** @type {Record<string, any>} */ (raw);
  if (r.activo === false) return null;
  const bc0 = numeroLimite(r.bc);
  const cd0 = numeroLimite(r.cd);
  if (bc0 === null || cd0 === null) return null;
  const bc = Math.round(bc0 * 100) / 100;
  const cd = Math.round(cd0 * 100) / 100;
  if (!(bc > 0) || !(cd > bc) || cd > LIMITE_ISO_EQUIPO_MAX) return null;
  return { bc, cd, autor: String(r.autor || ''), fecha: String(r.fecha || '') };
}

/**
 * Límites ISO 20816 del equipo (grupo y soporte de la ficha, o inferidos del tipo).
 * Con limitesIsoEquipo válido, B/C y C/D son los del equipo (porEquipo: true).
 * @param {Moncon.Equipo|null} [fichaEquipo]
 * @returns {Moncon.LimitesIso & {norma:string, grupo:string, soporte:string}}
 */
export function resolverLimitesVibracionEquipo(fichaEquipo = {}) {
  const base = limitesIsoPorGrupo(fichaEquipo || {});
  return aplicarLimitesIsoEquipo(base, fichaEquipo && fichaEquipo.limitesIsoEquipo);
}

/** B/C y C/D del equipo sobre unos límites de grupo; A/B se conserva si queda bajo B/C. */
function aplicarLimitesIsoEquipo(base, raw) {
  const propio = normalizarLimitesIsoEquipo(raw);
  if (!propio) return base;
  const ab = base.ab < propio.bc ? base.ab : Math.round(propio.bc * 50) / 100;
  return {
    ...base,
    ab,
    bc: propio.bc,
    cd: propio.cd,
    norma: `${base.norma} · B/C y C/D propios del equipo`,
    porEquipo: true,
    autorLimites: propio.autor,
    fechaLimites: propio.fecha
  };
}

function limitesIsoPorGrupo(fichaEquipo) {
  const txt = `${fichaEquipo.tipo || ''} ${fichaEquipo.tipoEquipo || ''} ${fichaEquipo.descripcion || ''} ${fichaEquipo.nombre || ''}`.toLowerCase();
  const isReductor = /reductor|planetario|hpgr|engranaj|caja\s+de\s+eng/.test(txt);
  if (isReductor) return { ...LIMITES_ISO_20816.reductor.rigido, grupo: 'reductor', soporte: 'rigido' };

  const grupoRaw = String(fichaEquipo.grupoIso || fichaEquipo.isoGrupo || '').toLowerCase();
  const soporteRaw = String(fichaEquipo.soporteIso || fichaEquipo.isoSoporte || '').toLowerCase();

  let grupo = grupoRaw.includes('1') ? 'grupo1' : (grupoRaw.includes('2') ? 'grupo2' : '');
  if (!grupo) {
    grupo = /chancad|molino|hpgr|correa\s+principal|harnero\s+prim/.test(txt) ? 'grupo1' : 'grupo2';
  }
  const soporte = soporteRaw.includes('flex') ? 'flexible' : 'rigido';
  return { ...LIMITES_ISO_20816[grupo][soporte], grupo, soporte };
}

// Límites ISO únicos para toda la suite (2026-12-26): el Centro 360°, el
// dictamen, la línea de tiempo, el heatmap y el nocturno (copia en
// scripts/rul_compartido.py) parten de resolverLimitesVibracionEquipo. El
// selector manual del Centro solo sobrescribe grupo o soporte.
function normGrupoIso(v) {
  const s = String(v || '').toLowerCase();
  if (!s || s === 'auto') return '';
  if (/reduct/.test(s)) return 'reductor';
  if (/1/.test(s)) return 'grupo1';
  if (/2/.test(s)) return 'grupo2';
  return '';
}
function normSoporteIso(v) {
  const s = String(v || '').toLowerCase();
  if (/flex/.test(s)) return 'flexible';
  if (/rig/.test(s)) return 'rigido';
  return '';
}

/**
 * Límites de vibración del equipo según su ficha, con sobrescritura manual opcional.
 * @param {object} fichaEquipo   activo (tipo, descripcion, grupoIso, soporteIso…)
 * @param {{grupo?:string, soporte?:string}} [manual]  'auto' o vacío = según ficha
 * @returns {{ab,bc,cd,norma,grupo,soporte,origen:'ficha'|'manual'|'equipo'}}  'equipo' = limitesIsoEquipo (manda sobre el selector)
 */
export function limitesVibracionEquipo(fichaEquipo = {}, manual = {}) {
  const base = resolverLimitesVibracionEquipo(fichaEquipo || {});
  if (base.porEquipo) return { ...base, origen: 'equipo' };
  const g = normGrupoIso(manual && manual.grupo);
  const sop = normSoporteIso(manual && manual.soporte);
  if (!g && !sop) return { ...base, origen: 'ficha' };
  const grupo = g || base.grupo;
  const soporte = sop || base.soporte;
  const tabla = LIMITES_ISO_20816[grupo] && LIMITES_ISO_20816[grupo][soporte];
  return tabla ? { ...tabla, grupo, soporte, origen: 'manual' } : { ...base, origen: 'ficha' };
}

/** Zona ISO de un valor con límites ya resueltos (mismo comparador en toda la suite). */
export function evaluarVibracionConLimites(valorMmS, lim) {
  const val = Number(valorMmS);
  if (valorMmS === null || valorMmS === undefined || valorMmS === '' || !Number.isFinite(val) || val < 0) {
    return { nivel: 'SIN_DATO', zona: '—', valor: null, unidad: 'mm/s', limites: lim, norma: lim.norma, detalle: 'Sin medición de vibración' };
  }
  return evaluarVibracionIso(val, null, lim);
}

/**
 * Zona ISO 20816 y nivel del semáforo para un valor mm/s RMS.
 * @param {unknown} valorMmS
 * @param {Moncon.Equipo|null} [fichaEquipo]
 * @param {Moncon.LimitesIso|null} [limites]  si viene, manda sobre la ficha
 * @returns {{nivel:Moncon.Nivel, zona:string, valor:number|null, unidad:string, limites:Moncon.LimitesIso, norma:string, detalle:string}}
 */
export function evaluarVibracionIso(valorMmS, fichaEquipo = {}, limites = null) {
  const lim = limites || resolverLimitesVibracionEquipo(fichaEquipo || {});
  const val = Number(valorMmS);
  if (!Number.isFinite(val) || val < 0) {
    return { nivel: 'SIN_DATO', zona: '—', valor: null, unidad: 'mm/s', limites: lim, norma: lim.norma, detalle: 'Sin medición de vibración' };
  }
  if (val > lim.cd) {
    return { nivel: 'CRITICO', zona: 'Zona D', valor: val, unidad: 'mm/s', limites: lim, norma: lim.norma, detalle: `${val.toFixed(2)} mm/s > ${lim.cd} mm/s (Zona D)` };
  }
  if (val > lim.bc) {
    return { nivel: 'ALERTA', zona: 'Zona C', valor: val, unidad: 'mm/s', limites: lim, norma: lim.norma, detalle: `${val.toFixed(2)} mm/s > ${lim.bc} mm/s (Zona C)` };
  }
  if (val > lim.ab) {
    return { nivel: 'PRECAUCION', zona: 'Zona B', valor: val, unidad: 'mm/s', limites: lim, norma: lim.norma, detalle: `${val.toFixed(2)} mm/s > ${lim.ab} mm/s (Zona B)` };
  }
  return { nivel: 'NORMAL', zona: 'Zona A', valor: val, unidad: 'mm/s', limites: lim, norma: lim.norma, detalle: `${val.toFixed(2)} mm/s ≤ ${lim.ab} mm/s (Zona A)` };
}

/**
 * Código ISO 4406 "18/16/13" → [18, 16, 13]; null si no calza.
 * @param {unknown} raw
 * @returns {[number, number, number]|null}
 */
export function parseCodigoIso4406(raw) {
  const m = String(raw || '').trim().match(/(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{1,2})/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/**
 * Nivel del aceite por ISO 4406 contra el objetivo y por tendencia del parámetro.
 * @param {{codigoIso?:string, objetivoIso?:string, valorParametro?:number|null, historialValores?:number[]}} [entrada]
 * @returns {Record<string, any>}
 */
export function evaluarAceiteNorma({ codigoIso = '', objetivoIso = '18/16/13', valorParametro = null, historialValores = [] } = {}) {
  const actual = parseCodigoIso4406(codigoIso);
  const objetivo = parseCodigoIso4406(objetivoIso) || [18, 16, 13];
  let nivelIso = 'SIN_DATO';
  let detalleIso = '';

  if (actual) {
    const maxDelta = Math.max(actual[0] - objetivo[0], actual[1] - objetivo[1], actual[2] - objetivo[2]);
    if (maxDelta >= 3) { nivelIso = 'CRITICO'; detalleIso = `ISO 4406 ${actual.join('/')} (+${maxDelta} sobre objetivo ${objetivo.join('/')})`; }
    else if (maxDelta === 2) { nivelIso = 'ALERTA'; detalleIso = `ISO 4406 ${actual.join('/')} (+2 sobre objetivo ${objetivo.join('/')})`; }
    else if (maxDelta === 1) { nivelIso = 'PRECAUCION'; detalleIso = `ISO 4406 ${actual.join('/')} (+1 sobre objetivo ${objetivo.join('/')})`; }
    else { nivelIso = 'NORMAL'; detalleIso = `ISO 4406 ${actual.join('/')} dentro de objetivo ${objetivo.join('/')}`; }
  }

  let nivelAstm = 'SIN_DATO';
  let detalleAstm = '';
  const nums = (historialValores || []).map(Number).filter(Number.isFinite);
  const valNum = Number(valorParametro);
  if (Number.isFinite(valNum) && nums.length >= 4) {
    const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
    const variance = nums.reduce((a, b) => a + (b - mean) ** 2, 0) / nums.length;
    const sd = Math.sqrt(variance) || 0.0001;
    const z = (valNum - mean) / sd;
    if (z > 3) { nivelAstm = 'CRITICO'; detalleAstm = `ASTM D7720: ${valNum} (> media + 3σ)`; }
    else if (z > 2) { nivelAstm = 'ALERTA'; detalleAstm = `ASTM D7720: ${valNum} (> media + 2σ)`; }
    else if (z > 1) { nivelAstm = 'PRECAUCION'; detalleAstm = `ASTM D7720: ${valNum} (> media + 1σ)`; }
    else { nivelAstm = 'NORMAL'; detalleAstm = `ASTM D7720: ${valNum} en banda normal`; }
  }

  const peor = NIVELES_SEMAFORO[nivelIso].peso >= NIVELES_SEMAFORO[nivelAstm].peso ? nivelIso : nivelAstm;
  return {
    nivel: peor,
    norma: actual && nivelAstm !== 'SIN_DATO' ? 'ISO 4406 + ASTM D7720' : (actual ? 'ISO 4406' : 'ASTM D7720'),
    detalle: [detalleIso, detalleAstm].filter(Boolean).join(' · ') || 'Sin muestra de aceite evaluable'
  };
}

/**
 * Prioridad NETA / ISO 18434-1 por ΔT (°C).
 * @param {unknown} deltaT
 * @returns {{nivel:Moncon.Nivel, valor:number|null, unidad:string, norma:string, detalle:string}}
 */
export function evaluarTermografiaNeta(deltaT) {
  const dt = Number(deltaT);
  if (!Number.isFinite(dt)) {
    return { nivel: 'SIN_DATO', valor: null, unidad: '°C', norma: 'ISO 18434-1 / NETA ΔT', detalle: 'Sin medición termográfica' };
  }
  if (dt > 40) return { nivel: 'CRITICO', valor: dt, unidad: '°C', norma: 'ISO 18434-1 / NETA prioridad 1', detalle: `ΔT ${dt.toFixed(1)} °C (> 40 °C · Acción inmediata)` };
  if (dt > 20) return { nivel: 'ALERTA', valor: dt, unidad: '°C', norma: 'ISO 18434-1 / NETA prioridad 2', detalle: `ΔT ${dt.toFixed(1)} °C (21–40 °C · Reparar pronto)` };
  if (dt >= 10) return { nivel: 'PRECAUCION', valor: dt, unidad: '°C', norma: 'ISO 18434-1 / NETA prioridad 3', detalle: `ΔT ${dt.toFixed(1)} °C (10–20 °C · Monitorear)` };
  return { nivel: 'NORMAL', valor: dt, unidad: '°C', norma: 'ISO 18434-1 / NETA normal', detalle: `ΔT ${dt.toFixed(1)} °C (< 10 °C)` };
}

/**
 * Severidad de hallazgo (CRITICA/ALTA/MEDIA, A1/A2…) → nivel del semáforo.
 * @param {unknown} raw
 * @returns {Moncon.Nivel}
 */
export function normalizarSeveridadHallazgo(raw) {
  const s = String(raw || '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (s === 'CRITICO' || s === 'CRITICA' || s === 'A2') return 'CRITICO';
  if (s === 'ALERTA' || s === 'ALTA' || s === 'A1') return 'ALERTA';
  if (s === 'PRECAUCION' || s === 'MEDIA' || s === 'MEDIO' || s === 'MODERADA') return 'PRECAUCION';
  if (s === 'NORMAL' || s === 'BAJA' || s === 'OK') return 'NORMAL';
  return 'SIN_DATO';
}

// Estados de hallazgo que cuentan como cerrados (2026-12-26): UNA lista para
// toda la suite (antes había 6 distintas). Acepta masculino y femenino.
export const ESTADOS_HALLAZGO_CERRADOS = Object.freeze(['RESUELTO', 'CERRADO', 'MITIGADO', 'DESCARTADO', 'ATENDIDO', 'EJECUTADO', 'NORMALIZADO']);

/**
 * Estado del hallazgo en mayúsculas, sin tildes y en masculino (RESUELTA → RESUELTO).
 * @param {Moncon.Hallazgo|string|null|undefined} h
 * @returns {string}
 */
export function estadoHallazgoNorm(h) {
  const raw = h && typeof h === 'object' ? (h.estado ?? h.status ?? h.condicion) : h;
  const s = String(raw || 'ACTIVO').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return s.replace(/^(RESUELT|CERRAD|MITIGAD|DESCARTAD|ATENDID|EJECUTAD|NORMALIZAD)A$/, '$1O');
}

/** ¿El hallazgo sigue abierto? (no está en ESTADOS_HALLAZGO_CERRADOS) */
export function esHallazgoAbierto(h) {
  return !ESTADOS_HALLAZGO_CERRADOS.includes(estadoHallazgoNorm(h));
}

/** Cerrado por descarte (no fue una falla real). */
export function esHallazgoDescartado(h) {
  return estadoHallazgoNorm(h) === 'DESCARTADO' || Boolean(h && h.resultadoIntervencion === 'falsa_alarma');
}

/** Cerrado con intervención (resuelto, mitigado, atendido…), sin contar los descartados. */
export function esHallazgoResuelto(h) {
  return !esHallazgoAbierto(h) && estadoHallazgoNorm(h) !== 'DESCARTADO';
}

/**
 * HTML del chip del semáforo.
 * @param {string} nivel
 * @param {{texto?:string, noReconocida?:boolean}} [opciones]
 * @returns {string}
 */
export function renderChipSemaforo(nivel, { texto = '', noReconocida = false } = {}) {
  const meta = NIVELES_SEMAFORO[nivel] || NIVELES_SEMAFORO.SIN_DATO;
  const unackCls = nivel === 'CRITICO' && noReconocida ? ' mp-alarm--unack' : '';
  const label = texto || meta.etiqueta;
  return `<span class="mp-chip ${meta.chipClass}${unackCls}" data-severity="${meta.dataSeverity}">${label}</span>`;
}
