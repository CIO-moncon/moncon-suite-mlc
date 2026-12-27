// @ts-check
// ============================================================================
// informes-om-core.js — Lógica PURA del historial de Informes OM
// ----------------------------------------------------------------------------
// Sin Firebase ni DOM: lo usan js/informes-om.js y tests/.
//
// Causa raíz del historial vacío (corregida aquí y en informes-om.js):
// los informes se guardan con clave `${MH}_${OM}_${fecha}_xxxx`, así que
// `limitToLast(400)` por CLAVE traía los 400 informes de los MH con número
// más alto, no los más recientes. Los equipos con número bajo (ej. MH2712)
// quedaban fuera aunque tuvieran informes nuevos. Ahora la ventana se pide
// por `fechaInspeccion` (indexado en firebase-rules.json) y, al elegir un
// equipo, se consulta además su historial completo por `mh` (también
// indexado).
// ============================================================================

import { CONFIG_PLANTA, normalizarAreaPlanta, resolverAreaRealEquipo, obtenerReglasArea } from './config-planta.js?v=2026-12-22l';
import { normalizarCodigoEquipo } from './dynamox-core.js?v=2026-12-26ez';

export const VENTANA_HISTORIAL_OM = 400;
export const CAMPO_ORDEN_HISTORIAL = 'fechaInspeccion';
export const CAMPO_EQUIPO_HISTORIAL = 'mh';

const SIN_AREA = '__SIN_AREA__';
export { SIN_AREA };

/** Fecha de negocio de un informe como YYYY-MM-DD (acepta dd-mm-aa y dd/mm/aaaa). */
export function fechaInformeIso(rec) {
  const raw = String((rec && (rec.fechaInspeccion || rec.fecha || rec.fechaIso)) || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const m = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return raw;
}

/**
 * Lista de informes lista para la tabla: MH en mayúsculas, fecha ISO y área
 * real resuelta con la misma regla de Ciclos (activos_criticos > informe > catálogo).
 */
export function normalizarHistorialInformes(historialMap = {}, activosMap = {}) {
  return Object.entries(historialMap || {})
    .filter(([, r]) => r && typeof r === 'object')
    .map(([id, rec]) => {
      const mh = String(rec.mh || rec.equipo || rec.codigoMh || '').trim().toUpperCase();
      const area = mh ? resolverAreaRealEquipo(mh, rec.area || '', activosMap) : normalizarAreaPlanta(rec.area || '');
      return { id, ...rec, mh, fechaInspeccion: fechaInformeIso(rec), areaReal: area || '' };
    })
    .filter((r) => r.mh)
    .sort((a, b) => {
      if (a.fechaInspeccion !== b.fechaInspeccion) return String(b.fechaInspeccion).localeCompare(String(a.fechaInspeccion));
      return Number(b.timestamp || 0) - Number(a.timestamp || 0);
    });
}

/**
 * Opciones del filtro de área construidas DESDE LOS DATOS (informes y activos),
 * con la etiqueta del catálogo de planta cuando existe.
 * Devuelve [{ codigo, etiqueta, total }] ordenado por código.
 */
export function areasDesdeDatos(reportes = [], activosMap = {}) {
  const etiquetas = new Map((CONFIG_PLANTA.areas || []).map((a) => [normalizarAreaPlanta(a.codigo), a.etiqueta || a.codigo]));
  const conteo = new Map();
  const sumar = (codigo, n) => {
    const key = codigo || SIN_AREA;
    conteo.set(key, (conteo.get(key) || 0) + n);
  };
  (reportes || []).forEach((r) => sumar(r.areaReal || '', 1));
  Object.entries(activosMap || {}).forEach(([mh, a]) => {
    const area = resolverAreaRealEquipo(mh, (a && a.area) || '', activosMap);
    if (!conteo.has(area || SIN_AREA)) sumar(area, 0);
  });
  return Array.from(conteo.entries())
    .map(([codigo, total]) => ({
      codigo,
      etiqueta: codigo === SIN_AREA ? 'Sin área asignada' : (etiquetas.get(codigo) || codigo),
      total
    }))
    .sort((a, b) => {
      if (a.codigo === SIN_AREA) return 1;
      if (b.codigo === SIN_AREA) return -1;
      return a.codigo.localeCompare(b.codigo, 'es', { numeric: true });
    });
}

/** Aplica los filtros de la tabla de historial. area 'ALL' o vacío = todas. */
export function filtrarHistorial(reportes = [], { mh = '', area = 'ALL' } = {}) {
  const mhUp = String(mh || '').trim().toUpperCase();
  const areaSel = String(area || 'ALL');
  return (reportes || []).filter((r) => {
    if (mhUp && r.mh !== mhUp) return false;
    if (areaSel !== 'ALL') {
      const a = r.areaReal || SIN_AREA;
      if (a !== areaSel) return false;
    }
    return true;
  });
}

/** Une la ventana reciente con el historial completo del equipo elegido (sin duplicar ids). */
export function combinarHistorial(ventana = {}, delEquipo = {}) {
  return { ...(delEquipo || {}), ...(ventana || {}) };
}

// ============================================================================
// Filtro "Ciclo" de los activos registrados (Pendiente / Medido / No medido)
// ----------------------------------------------------------------------------
// Antes el selector existía en informes-om.html pero no estaba conectado. Un
// equipo está en su ciclo actual si tiene un Informe OM con fecha dentro de
// los últimos N días (N = ciclo objetivo de su área real, 28 d por defecto),
// con la misma regla de "medido" que usa Ciclos (js/ciclos-indice.js):
// medido si tiene puntos medidos o si el informe no declara puntos.
// ============================================================================

export const ESTADOS_CICLO_INFORME = Object.freeze({
  PENDIENTE: 'PENDIENTE_EN_CICLO',
  MEDIDO: 'MEDIDO_EN_CICLO',
  NO_MEDIDO: 'NO_MEDIDO'
});

/** Días del ciclo objetivo del área real (regla de config-planta). */
export function cicloDiasArea(area) {
  const reglas = obtenerReglasArea(area || '');
  return Number(reglas && reglas.cicloObjetivoDias)
    || Number(CONFIG_PLANTA.operativo && CONFIG_PLANTA.operativo.cicloEstandarDias)
    || 28;
}

/** true si el informe cuenta como medición (misma regla que Ciclos). */
export function informeFueMedido(rep = {}) {
  const total = Number(rep.puntosTotales) || (Array.isArray(rep.lecturas) ? rep.lecturas.length : 0);
  const medidos = Number(rep.puntosMedidos) || 0;
  return total === 0 ? true : medidos > 0;
}

/**
 * «Hoy» en Chile (YYYY-MM-DD). toISOString() da el día UTC: entre las 21:00 y
 * las 24:00 de Chile (20:00 en invierno) ya es mañana y corría el ciclo un día.
 * @param {Date|number} [ahora]
 * @returns {string}
 */
export function hoyChileIso(ahora = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora instanceof Date ? ahora : new Date(ahora));
}

function restarDiasIso(iso, dias) {
  const dt = new Date(`${iso}T00:00:00`);
  dt.setDate(dt.getDate() - dias);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

/**
 * Estado del equipo en su ciclo actual a partir de los informes (lista de
 * normalizarHistorialInformes): MEDIDO_EN_CICLO, NO_MEDIDO o PENDIENTE_EN_CICLO.
 * @param {Array<Record<string, any>>} reportes
 * @param {unknown} mhRaw
 * @param {{hoyIso?:string, area?:string, cicloDias?:number, ahora?:Date|number}} [opciones]  sin hoyIso: hoy en Chile
 * @returns {string}
 */
export function estadoCicloInformeOm(reportes = [], mhRaw, { hoyIso, area = '', cicloDias, ahora = new Date() } = {}) {
  const mh = normalizarCodigoEquipo(mhRaw);
  const hoy = /^\d{4}-\d{2}-\d{2}$/.test(String(hoyIso || '')) ? hoyIso : hoyChileIso(ahora);
  const dias = Number(cicloDias) || cicloDiasArea(area);
  const desde = restarDiasIso(hoy, dias);
  const enCiclo = (reportes || []).filter((r) => {
    if (!r || normalizarCodigoEquipo(r.mh) !== mh) return false;
    const f = String(r.fechaInspeccion || '').slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(f) && f >= desde && f <= hoy;
  });
  if (!enCiclo.length) return ESTADOS_CICLO_INFORME.PENDIENTE;
  return enCiclo.some(informeFueMedido) ? ESTADOS_CICLO_INFORME.MEDIDO : ESTADOS_CICLO_INFORME.NO_MEDIDO;
}

/**
 * Filtra los MH de activos por estado de ciclo. filtro 'ALL' o vacío = todos.
 * @param {string[]} [mhs]
 * @param {Array<Record<string, any>>} [reportes]
 * @param {Record<string, Moncon.Equipo>} [activosMap]
 * @param {string} [filtro]
 * @param {{hoyIso?:string}} [opciones]
 * @returns {string[]}
 */
export function filtrarActivosPorCiclo(mhs = [], reportes = [], activosMap = {}, filtro = 'ALL', { hoyIso } = {}) {
  const sel = String(filtro || 'ALL');
  if (sel === 'ALL') return (mhs || []).slice();
  return (mhs || []).filter((mh) => {
    const area = resolverAreaRealEquipo(mh, (activosMap[mh] && activosMap[mh].area) || '', activosMap);
    return estadoCicloInformeOm(reportes, mh, { hoyIso, area }) === sel;
  });
}

/**
 * Conteo por estado de ciclo para las etiquetas del selector.
 * @param {string[]} [mhs]
 * @param {Array<Record<string, any>>} [reportes]
 * @param {Record<string, Moncon.Equipo>} [activosMap]
 * @param {{hoyIso?:string}} [opciones]
 * @returns {Record<string, number>}
 */
export function contarActivosPorCiclo(mhs = [], reportes = [], activosMap = {}, { hoyIso } = {}) {
  const out = { ALL: (mhs || []).length };
  Object.values(ESTADOS_CICLO_INFORME).forEach((estado) => {
    out[estado] = filtrarActivosPorCiclo(mhs, reportes, activosMap, estado, { hoyIso }).length;
  });
  return out;
}
