// @ts-check
// ============================================================================
// hallazgos-orden.js — Orden, agrupación y KPI de Hallazgos (pantalla y PDF)
// ----------------------------------------------------------------------------
// Una sola fuente para el orden de las tarjetas de hallazgos.html y de los PDF
// (Boletín, Presentación, Corporativo y Seguridad), para que lo que se ve en
// pantalla salga igual en el informe.
//
// Orden «Prioridad» (por defecto):
//   1. Abiertos (incluye «en seguimiento») antes que cerrados.
//   2. Abiertos por criticidad: crítico > alto > medio > bajo > sin dato.
//   3. A igual criticidad, el más antiguo primero (fecha de detección).
//   4. Cerrados al final, el de cierre más reciente primero.
//   5. Empates: equipo (MH) y luego id, para que el orden sea estable.
// Solo presentación: no lee ni escribe la base. «En seguimiento» se marca a
// mano (enSeguimiento); la edad en días se calcula; lo que falta queda vacío.
// Pruebas: tests/hallazgos-orden.test.mjs.
// ============================================================================

import { esHallazgoAbierto, estadoHallazgoNorm, normalizarSeveridadHallazgo } from './umbrales-norma.js?v=2026-12-26r31';

/** Modos de orden visibles (valor de URL/localStorage → etiqueta). */
export const MODOS_ORDEN = Object.freeze({
  prioridad: 'Prioridad',
  recientes: 'Más recientes',
  antiguos: 'Más antiguos',
  equipo: 'Equipo',
  area: 'Área'
});

/** Agrupaciones visibles. */
export const AGRUPACIONES = Object.freeze({
  ninguno: 'Sin agrupar',
  area: 'Área',
  equipo: 'Equipo'
});

export const CLAVE_ORDEN = 'moncon_hallazgos_orden';
export const CLAVE_AGRUPAR = 'moncon_hallazgos_agrupar';

// Valores antiguos del selector (#sortFilter de main) → modo nuevo.
const ALIAS_ORDEN = { CRITICIDAD: 'prioridad', RECIENTES: 'recientes', SEGUIMIENTO: 'prioridad', PRIORIDAD: 'prioridad', ANTIGUOS: 'antiguos', EQUIPO: 'equipo', AREA: 'area' };

/**
 * @param {unknown} v
 * @returns {'prioridad'|'recientes'|'antiguos'|'equipo'|'area'}
 */
export function normalizarModoOrden(v) {
  const s = String(v == null ? '' : v).trim();
  if (Object.prototype.hasOwnProperty.call(MODOS_ORDEN, s.toLowerCase())) return /** @type {any} */ (s.toLowerCase());
  const alias = /** @type {Record<string,string>} */ (ALIAS_ORDEN)[s.toUpperCase()];
  return /** @type {any} */ (alias || 'prioridad');
}

/**
 * @param {unknown} v
 * @returns {'ninguno'|'area'|'equipo'}
 */
export function normalizarAgrupacion(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  return s === 'area' || s === 'equipo' ? s : 'ninguno';
}

const ISO_RE = /^\d{4}-\d{2}-\d{2}/;

/** @param {unknown} v */
function iso(v) {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return new Date(v).toISOString().slice(0, 10);
  const s = String(v || '').trim();
  if (ISO_RE.test(s)) return s.slice(0, 10);
  // Seguridad guarda dd/mm/aa (formatHoyDDMMYY); también dd-mm-aaaa
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/);
  if (!m) return '';
  const y = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

/**
 * Rango de criticidad: 4 crítico, 3 alto, 2 medio, 1 bajo, 0 sin dato.
 * Acepta severidad (CRITICA/ALTA/MEDIA), criticidad ISA (CRITICO/ALERTA/…) y
 * riesgo de Seguridad (ALTO/MEDIO/BAJO).
 * @param {any} f
 */
export function rangoCriticidad(f) {
  if (!f) return 0;
  const riesgo = String(f.riesgo || '').trim().toUpperCase();
  if (!f.severidad && !f.criticidad && riesgo) return riesgo === 'ALTO' ? 3 : riesgo === 'MEDIO' ? 2 : riesgo === 'BAJO' ? 1 : 0;
  const n = normalizarSeveridadHallazgo(f.severidad || f.criticidad || '');
  return n === 'CRITICO' ? 4 : n === 'ALERTA' ? 3 : n === 'PRECAUCION' ? 2 : n === 'NORMAL' ? 1 : 0;
}

/** Etiqueta y tono de la criticidad (para Badge y PDF). */
export const CRITICIDAD_META = Object.freeze({
  4: { clave: 'critico', etiqueta: 'Crítico', tono: 'critical' },
  3: { clave: 'alto', etiqueta: 'Alto', tono: 'high' },
  2: { clave: 'medio', etiqueta: 'Medio', tono: 'medium' },
  1: { clave: 'bajo', etiqueta: 'Bajo', tono: 'low' },
  0: { clave: 'sin-dato', etiqueta: 'Sin criticidad', tono: 'neutral' }
});

/** @param {any} f */
export function metaCriticidad(f) {
  return CRITICIDAD_META[/** @type {0|1|2|3|4} */ (rangoCriticidad(f))];
}

/**
 * ¿Abierto? Hallazgos: lista única de estados cerrados de la suite.
 * Seguridad: estado CERRADO.
 * @param {any} f
 */
export function estaAbierto(f) {
  if (!f) return false;
  if (String(f.tipoReporte || '').toUpperCase() === 'SEGURIDAD') return String(f.estado || 'ABIERTO').toUpperCase() !== 'CERRADO';
  return esHallazgoAbierto(f);
}

/**
 * Estado visible: 'abierto' | 'seguimiento' | 'cerrado'.
 * «En seguimiento» se marca a mano (campo `enSeguimiento: true` del formulario).
 * Compatibilidad al leer (solo presentación, sin migrar la base): un registro
 * antiguo con estado EN_SEGUIMIENTO/SEGUIMIENTO sigue «En seguimiento»; uno que
 * antes salía «En seguimiento» solo por tener seguimientos escritos ahora es
 * «Abierto» hasta que alguien lo marque.
 * @param {any} f
 * @returns {'abierto'|'seguimiento'|'cerrado'}
 */
export function estadoVisible(f) {
  if (!estaAbierto(f)) return 'cerrado';
  if (f && f.enSeguimiento === true) return 'seguimiento';
  const e = estadoHallazgoNorm(f);
  return e === 'EN_SEGUIMIENTO' || e === 'SEGUIMIENTO' || e === 'EN SEGUIMIENTO' ? 'seguimiento' : 'abierto';
}

export const ESTADO_META = Object.freeze({
  abierto: { etiqueta: 'Abierto', tono: 'neutral' },
  seguimiento: { etiqueta: 'En seguimiento', tono: 'info' },
  cerrado: { etiqueta: 'Cerrado', tono: 'success' }
});

/** Fecha ISO de detección (o de reporte en Seguridad); '' si no hay. @param {any} f */
export function fechaDeteccionIso(f) {
  if (!f) return '';
  return iso(f.fechaDeteccion) || iso(f.fecha) || iso(f.creadoEn) || '';
}

/** Fecha ISO de cierre; '' si no hay. @param {any} f */
export function fechaCierreIso(f) {
  if (!f) return '';
  return iso(f.fechaResuelto) || iso(f.fechaCierre) || iso(f.cerradoEn) || '';
}

/** @param {string} a @param {string} b */
function diasEntre(a, b) {
  if (!a || !b) return null;
  const t1 = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10));
  const t2 = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10));
  const d = Math.round((t2 - t1) / 86400000);
  return d >= 0 ? d : 0;
}

/**
 * Edad en días: abierto → desde la detección hasta hoy; cerrado → cuánto
 * estuvo abierto (detección → cierre). null si falta la fecha.
 * @param {any} f @param {string} hoy ISO
 * @returns {number|null}
 */
export function edadDias(f, hoy) {
  const det = fechaDeteccionIso(f);
  if (!det) return null;
  if (!estaAbierto(f)) return diasEntre(det, fechaCierreIso(f) || iso(hoy));
  return diasEntre(det, iso(hoy));
}

/** Marca de tiempo de alta para «más recientes» (creadoEn o fecha). @param {any} f */
function marcaAlta(f) {
  const n = Number(f && (f.creadoEn || f.sincronizadoEn || f.createdAt || f.timestamp));
  if (Number.isFinite(n) && n > 0) return n;
  const d = fechaDeteccionIso(f);
  return d ? Date.parse(d + 'T00:00:00Z') : 0;
}

/** @param {any} f */
function equipoDe(f) { return String((f && (f.equipo || f.lugar)) || '').trim().toUpperCase(); }
/** @param {any} f */
function areaDe(f) { return String((f && f.area) || '').trim().toUpperCase() || 'SIN ÁREA'; }

/** Comparación natural (MH2704 antes que MH27204; AREA 9 antes que AREA 10). */
const natural = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

/** Desempate estable: equipo, luego id. @param {any} a @param {any} b */
function desempate(a, b) {
  return natural.compare(equipoDe(a), equipoDe(b)) || natural.compare(String(a && a.id || ''), String(b && b.id || ''));
}

/**
 * Comparador «Prioridad».
 * @param {any} a @param {any} b
 */
export function compararPrioridad(a, b) {
  const aa = estaAbierto(a) ? 0 : 1;
  const ab = estaAbierto(b) ? 0 : 1;
  if (aa !== ab) return aa - ab;
  if (aa === 0) {
    return (rangoCriticidad(b) - rangoCriticidad(a)) ||
      // más antiguo primero; sin fecha al final de su criticidad
      (fechaDeteccionIso(a) || '9999').localeCompare(fechaDeteccionIso(b) || '9999') ||
      desempate(a, b);
  }
  // cerrados: cierre más reciente primero; sin fecha de cierre al final
  return (fechaCierreIso(b) || '0000').localeCompare(fechaCierreIso(a) || '0000') ||
    (rangoCriticidad(b) - rangoCriticidad(a)) ||
    desempate(a, b);
}

/**
 * Devuelve una copia ordenada. En todos los modos los abiertos van antes que
 * los cerrados; dentro de cada bloque manda el modo y desempata «Prioridad».
 * @template T
 * @param {T[]} lista
 * @param {string} [modo]
 * @returns {T[]}
 */
export function ordenarHallazgos(lista, modo = 'prioridad') {
  const m = normalizarModoOrden(modo);
  const arr = (Array.isArray(lista) ? lista : []).filter(Boolean).slice();
  const bloque = (/** @type {any} */ x) => (estaAbierto(x) ? 0 : 1);
  /** @type {(a:any,b:any)=>number} */
  let cmp;
  if (m === 'recientes') cmp = (a, b) => bloque(a) - bloque(b) || (marcaAlta(b) - marcaAlta(a)) || compararPrioridad(a, b);
  else if (m === 'antiguos') cmp = (a, b) => bloque(a) - bloque(b) || (marcaAlta(a) - marcaAlta(b)) || compararPrioridad(a, b);
  else if (m === 'equipo') cmp = (a, b) => bloque(a) - bloque(b) || natural.compare(equipoDe(a), equipoDe(b)) || compararPrioridad(a, b);
  else if (m === 'area') cmp = (a, b) => bloque(a) - bloque(b) || natural.compare(areaDe(a), areaDe(b)) || compararPrioridad(a, b);
  else cmp = compararPrioridad;
  return arr.sort(cmp);
}

/**
 * Agrupa una lista ya filtrada. Cada grupo conserva el orden del modo; los
 * grupos van en el orden de su primer elemento (con «Prioridad», primero el
 * grupo con el abierto más urgente). Con 'ninguno' devuelve un solo grupo.
 * @template T
 * @param {T[]} lista
 * @param {string} [por]
 * @param {string} [modo]
 * @returns {Array<{ clave: string, titulo: string, total: number, abiertos: number, criticos: number, items: T[] }>}
 */
export function agruparHallazgos(lista, por = 'ninguno', modo = 'prioridad') {
  const g = normalizarAgrupacion(por);
  const ordenados = ordenarHallazgos(lista, modo);
  const resumen = (/** @type {string} */ clave, /** @type {string} */ titulo, /** @type {T[]} */ items) => ({
    clave,
    titulo,
    total: items.length,
    abiertos: items.filter((x) => estaAbierto(x)).length,
    criticos: items.filter((x) => estaAbierto(x) && rangoCriticidad(x) === 4).length,
    items
  });
  if (g === 'ninguno') return ordenados.length ? [resumen('todos', 'Todos', ordenados)] : [];
  const llave = g === 'area' ? areaDe : equipoDe;
  /** @type {Map<string, T[]>} */
  const mapa = new Map();
  for (const f of ordenados) {
    const k = llave(f) || '—';
    if (!mapa.has(k)) mapa.set(k, []);
    /** @type {T[]} */ (mapa.get(k)).push(f);
  }
  return Array.from(mapa.entries()).map(([k, items]) => resumen(k, k, items));
}

/**
 * KPI de la cabecera.
 * @param {any[]} lista todos los hallazgos válidos (abiertos y cerrados)
 * @param {string} hoy ISO
 */
export function resumenKpis(lista, hoy) {
  const validos = (Array.isArray(lista) ? lista : []).filter(Boolean);
  const abiertos = validos.filter((f) => estaAbierto(f));
  const mes = iso(hoy).slice(0, 7);
  const edades = abiertos.map((f) => edadDias(f, hoy)).filter((d) => d != null);
  return {
    abiertos: abiertos.length,
    criticosAbiertos: abiertos.filter((f) => rangoCriticidad(f) === 4).length,
    enSeguimiento: abiertos.filter((f) => estadoVisible(f) === 'seguimiento').length,
    cerradosMes: validos.filter((f) => !estaAbierto(f) && mes && fechaCierreIso(f).slice(0, 7) === mes).length,
    edadPromedio: edades.length ? Math.round(/** @type {number[]} */ (edades).reduce((s, d) => s + d, 0) / edades.length) : null
  };
}

/** Filtros rápidos que activan los KPI. */
export const FILTROS_KPI = Object.freeze({
  ABIERTOS: 'Abiertos',
  CRITICOS: 'Críticos abiertos',
  SEGUIMIENTO: 'En seguimiento',
  CERRADOS_MES: 'Cerrados este mes',
  SEGUIMIENTO_HOY: 'Control vencido / hoy'
});

/**
 * ¿El hallazgo entra en el filtro rápido? 'ALL' o desconocido = solo abiertos
 * (la vista de tarjetas muestra condiciones activas, como antes).
 * @param {any} f @param {string} modo @param {string} hoy
 */
export function pasaFiltroKpi(f, modo, hoy) {
  const abierto = estaAbierto(f);
  switch (modo) {
    case 'CERRADOS_MES': return !abierto && !!iso(hoy) && fechaCierreIso(f).slice(0, 7) === iso(hoy).slice(0, 7);
    case 'CRITICOS': return abierto && rangoCriticidad(f) === 4;
    case 'SEGUIMIENTO': return abierto && estadoVisible(f) === 'seguimiento';
    case 'SEGUIMIENTO_HOY': return abierto && !!iso(f && f.proximoSeg) && iso(f.proximoSeg) <= iso(hoy);
    default: return abierto;
  }
}

/**
 * Lee orden y agrupación: la URL manda; si no trae, lo guardado; si no, el
 * valor por defecto.
 * @param {string} search location.search
 * @param {{ getItem(k:string): string|null }|null} [almacen]
 */
export function leerVistaGuardada(search, almacen) {
  const q = new URLSearchParams(String(search || '').replace(/^\?/, ''));
  /** @param {string} k */
  const guardado = (k) => { try { return almacen ? almacen.getItem(k) : null; } catch { return null; } };
  const o = q.get('orden') ?? guardado(CLAVE_ORDEN);
  const a = q.get('agrupar') ?? guardado(CLAVE_AGRUPAR);
  return { orden: normalizarModoOrden(o), agrupar: normalizarAgrupacion(a) };
}

/**
 * Query con orden y agrupación, conservando el resto (?tab, ?id…). Los valores
 * por defecto no se escriben (URL limpia).
 * @param {string} search @param {{ orden?: string, agrupar?: string }} vista
 */
export function escribirVistaEnUrl(search, { orden = 'prioridad', agrupar = 'ninguno' } = {}) {
  const q = new URLSearchParams(String(search || '').replace(/^\?/, ''));
  const o = normalizarModoOrden(orden);
  const a = normalizarAgrupacion(agrupar);
  if (o === 'prioridad') q.delete('orden'); else q.set('orden', o);
  if (a === 'ninguno') q.delete('agrupar'); else q.set('agrupar', a);
  const s = q.toString();
  return s ? `?${s}` : '';
}
