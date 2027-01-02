// @ts-check
// ============================================================================
// salud-guardada-core.js — Índice de salud v2 guardado por equipo (etapa 4)
// ----------------------------------------------------------------------------
// Puro: sin Firebase, sin DOM. Arma dos parches chicos:
//   equipos_resumen_v1/{MH}/salud/actual = { indice, banda, descuentos[≤3], version, calculadoEn }
//   moncon_fichas_equipo_v1/saludHistorial/{MH}/{aaaa-mm-dd} = { indice, banda }
//   (día de Chile; el mismo día se pisa; más de DIAS_HISTORIAL_SALUD días → null).
// El historial NO va dentro de equipos_resumen_v1: ese nodo lo baja entero el
// portal (relectura diaria) y la ronda de Pancha, y con 400 días por equipo
// crecería varios MB por lectura. Así el resumen solo suma «actual» (~150 B por
// equipo) y el historial se lee por equipo con orderByKey + limitToLast.
// Nunca set() de los nodos: solo update().
// No cambia el cálculo del índice (lo recibe hecho de saludActivoDe360).
// Si la escritura está apagada (salud-guardada-config.js), no hay parche.
// También da la serie de la tendencia (30/90 d) y los eventos de la línea de
// tiempo: cambio de banda o salto de SALTO_SALUD puntos o más.
// ============================================================================

import { VERSION_SALUD } from './salud-activo-core.js?v=2027-01-01v5';
import { hoySantiagoISO } from './semana-pms.js?v=2026-12-26a';
import { urlModulo } from './enlaces-equipo-core.js?v=2027-01-01v2';
import { normalizarMhLlave } from './import-incremental-core.js?v=2026-12-28c';

/** Días de historial que se conservan por equipo. */
export const DIAS_HISTORIAL_SALUD = 400;
/** Salto mínimo de puntos que entra como evento en la línea de tiempo. */
export const SALTO_SALUD = 10;
/** Espera tras el último cálculo antes de guardar (debounce de la página). */
export const ESPERA_GUARDADO_SALUD_MS = 4000;
/** Descuentos que se guardan en «actual» (los de más puntos). */
export const MAX_DESCUENTOS_GUARDADOS = 3;
/** Días del historial que lee el Centro 360° (limitToLast): tendencia 30/90 d y línea de tiempo. */
export const DIAS_LECTURA_HISTORIAL = 90;
/** Llaves viejas que se borran por escritura como máximo (consulta limitToFirst). */
export const MAX_RECORTE_POR_ESCRITURA = 50;
/** Ancla de la tendencia en el Centro 360°. */
export const ANCLA_TENDENCIA = 'coSaludTendencia';

export const BANDAS_SALUD = Object.freeze(['SALUDABLE', 'PRECAUCION', 'ALERTA', 'CRITICO']);
export const ETIQUETA_BANDA = Object.freeze({ SALUDABLE: 'Saludable', PRECAUCION: 'Precaución', ALERTA: 'Alerta', CRITICO: 'Crítico' });
const NIVEL_BANDA = { SALUDABLE: 'NORMAL', PRECAUCION: 'PRECAUCION', ALERTA: 'ALERTA', CRITICO: 'CRITICO' };
const RE_DIA = /^\d{4}-\d{2}-\d{2}$/;
const DIA_MS = 86400000;

const txt = (v) => String(v == null ? '' : v).trim();
const fechaCl = (iso) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;

/** Resta días a una fecha aaaa-mm-dd (UTC, sin horario de verano). */
function restarDias(iso, n) {
  return new Date(Date.parse(`${iso}T00:00:00Z`) - n * DIA_MS).toISOString().slice(0, 10);
}

/**
 * Ruta de «actual» en el resumen del equipo ('' si el MH no es válido).
 * @param {unknown} mh @param {string} [base]
 */
export function rutaSaludEquipo(mh, base = 'equipos_resumen_v1') {
  const m = normalizarMhLlave(mh);
  return m ? `${base}/${m}/salud` : '';
}

/**
 * Ruta del historial diario del equipo ('' si el MH no es válido).
 * @param {unknown} mh @param {string} [base]
 */
export function rutaHistorialSalud(mh, base = 'moncon_fichas_equipo_v1') {
  const m = normalizarMhLlave(mh);
  return m ? `${base}/saludHistorial/${m}` : '';
}

/**
 * Primer día que se conserva (las llaves anteriores se borran).
 * @param {number} ahora @param {number} [dias]
 */
export function corteHistorialSalud(ahora, dias = DIAS_HISTORIAL_SALUD) {
  return restarDias(hoySantiagoISO(new Date(ahora)), Math.max(1, dias) - 1);
}

/**
 * Punto válido del historial o null.
 * @param {any} v
 * @returns {{indice:number, banda:string}|null}
 */
function puntoValido(v) {
  if (!v || typeof v !== 'object') return null;
  const indice = Number(v.indice);
  const banda = txt(v.banda).toUpperCase();
  if (!Number.isFinite(indice) || !BANDAS_SALUD.includes(banda)) return null;
  return { indice: Math.round(indice), banda };
}

/**
 * «actual» compacto desde el resultado de saludActivoDe360 (null si no sirve).
 * @param {any} salud @param {{ahora?: number}} [op]
 */
export function resumenSaludActual(salud, { ahora = Date.now() } = {}) {
  const p = puntoValido({ indice: salud && salud.score, banda: salud && salud.banda });
  if (!p) return null;
  const descuentos = (Array.isArray(salud.factores) ? salud.factores : [])
    .filter((f) => f && Number(f.puntos) < 0)
    .sort((a, b) => Number(a.puntos) - Number(b.puntos))
    .slice(0, MAX_DESCUENTOS_GUARDADOS)
    .map((f) => ({ clave: (txt(f.clave) || txt(f.fuente)).slice(0, 30), puntos: Number(f.puntos) }));
  return { ...p, descuentos, version: Number(salud.version) || VERSION_SALUD, calculadoEn: ahora };
}

/** @param {any} previo */
function historialDe(previo) {
  const h = previo && typeof previo === 'object' && previo.historial && typeof previo.historial === 'object' ? previo.historial : {};
  return /** @type {Record<string, any>} */ (h);
}

/**
 * Escrituras del día o null si no hay nada que escribir: escritura apagada, MH o
 * índice inválido, o el mismo día ya guardó lo mismo (y no hay llaves viejas).
 * previo = { actual, historial (lo leído con limitToLast), viejos (llaves anteriores
 * al corte, leídas con endBefore + limitToFirst) }.
 * @param {unknown} mh
 * @param {any} salud resultado de saludActivoDe360
 * @param {any} previo
 * @param {{ahora?: number, habilitado?: boolean, base?: string, baseHistorial?: string, dias?: number}} [op]
 * @returns {{dia: string, rutaActual: string, actual: Record<string, any>, rutaHistorial: string, historial: Record<string, any>}|null}
 */
export function planGuardadoSalud(mh, salud, previo, { ahora = Date.now(), habilitado = false, base = 'equipos_resumen_v1', baseHistorial = 'moncon_fichas_equipo_v1', dias = DIAS_HISTORIAL_SALUD } = {}) {
  if (habilitado !== true) return null;
  const rutaActual = rutaSaludEquipo(mh, base);
  const rutaHistorial = rutaHistorialSalud(mh, baseHistorial);
  const actual = resumenSaludActual(salud, { ahora });
  if (!rutaActual || !rutaHistorial || !actual) return null;
  const dia = hoySantiagoISO(new Date(ahora));
  const hist = historialDe(previo);
  const prevActual = previo && typeof previo === 'object' ? previo.actual : null;
  const hoyPrev = puntoValido(hist[dia]);
  const mismoActual = prevActual && typeof prevActual === 'object'
    && prevActual.indice === actual.indice && prevActual.banda === actual.banda && Number(prevActual.version) === actual.version
    && JSON.stringify(prevActual.descuentos || []) === JSON.stringify(actual.descuentos)
    && Number.isFinite(Number(prevActual.calculadoEn)) && hoySantiagoISO(new Date(Number(prevActual.calculadoEn))) === dia;
  /** @type {Record<string, any>} */
  const historial = {};
  // Recorte: fuera de la ventana de «dias» días y, si aún sobran (llaves futuras), las más viejas.
  const corte = corteHistorialSalud(ahora, dias);
  const viejos = Array.isArray(previo && previo.viejos) ? previo.viejos : [];
  const claves = [...new Set([...Object.keys(hist), ...viejos])].filter((k) => RE_DIA.test(k)).sort();
  const quedan = [];
  claves.forEach((k) => { if (k < corte) historial[k] = null; else if (k !== dia) quedan.push(k); });
  const sobra = quedan.length + 1 - Math.max(1, dias);
  if (sobra > 0) quedan.slice(0, sobra).forEach((k) => { historial[k] = null; });
  const hayRecorte = Object.keys(historial).length > 0;
  if (mismoActual && hoyPrev && hoyPrev.indice === actual.indice && hoyPrev.banda === actual.banda && !hayRecorte) return null;
  historial[dia] = { indice: actual.indice, banda: actual.banda };
  return { dia, rutaActual, actual, rutaHistorial, historial };
}

/**
 * Historial leído de la copia local (puede tener horas) completado con «actual»:
 * si «actual» se calculó hoy (día de Chile), hoy ya tiene punto en la base, porque
 * los dos update() van juntos. Así una copia de ayer no provoca reescribir el día.
 * @param {Record<string, any>|null|undefined} historial @param {any} actual @param {number} [ahora]
 * @returns {Record<string, any>}
 */
export function historialConActual(historial, actual, ahora = Date.now()) {
  const h = historial && typeof historial === 'object' ? { ...historial } : {};
  if (!actual || typeof actual !== 'object' || !Number.isFinite(Number(actual.calculadoEn))) return h;
  const dia = hoySantiagoISO(new Date(Number(actual.calculadoEn)));
  if (dia !== hoySantiagoISO(new Date(ahora)) || puntoValido(h[dia])) return h;
  if (!Number.isFinite(Number(actual.indice)) || typeof actual.banda !== 'string') return h;
  h[dia] = { indice: Number(actual.indice), banda: actual.banda };
  return h;
}

/**
 * Aplica un plan (lo mismo que se escribió) sobre lo que la página tiene en memoria.
 * @param {any} previo @param {{actual: any, historial: Record<string, any>}} plan
 */
export function aplicarPlanSalud(previo, plan) {
  const out = { actual: plan ? plan.actual : (previo && previo.actual) || null, historial: { ...historialDe(previo) }, viejos: [] };
  Object.entries((plan && plan.historial) || {}).forEach(([d, v]) => {
    if (v === null) delete out.historial[d]; else out.historial[d] = v;
  });
  return out;
}

/**
 * Serie ordenada (más antigua primero) del historial; con «dias», solo los
 * últimos «dias» días hasta «hoy».
 * @param {any} historial @param {{dias?: number, hoy?: string}} [op]
 * @returns {Array<{fecha:string, indice:number, banda:string}>}
 */
export function serieSalud(historial, { dias = 0, hoy = hoySantiagoISO() } = {}) {
  const h = historial && typeof historial === 'object' ? historial : {};
  const desde = dias > 0 ? restarDias(hoy, dias - 1) : '';
  return Object.keys(h).filter((k) => RE_DIA.test(k) && (!desde || k >= desde) && k <= hoy).sort()
    .map((k) => { const p = puntoValido(h[k]); return p ? { fecha: k, ...p } : null; })
    .filter(/** @returns {x is {fecha:string, indice:number, banda:string}} */ (x) => x !== null);
}

/**
 * Eventos de la línea de tiempo: cambio de banda o salto ≥ SALTO_SALUD puntos
 * entre dos días guardados seguidos. Forma { fecha, titulo, detalle, nivel, enlace }.
 * @param {any} historial @param {{mh?: unknown, salto?: number}} [op]
 */
export function eventosCambioSalud(historial, { mh = '', salto = SALTO_SALUD } = {}) {
  const s = serieSalud(historial, { hoy: '9999-12-31' });
  const m = normalizarMhLlave(mh) || txt(mh).toUpperCase();
  const enlace = urlModulo('centro', { mh: m, hash: ANCLA_TENDENCIA });
  /** @type {Array<{fecha:string, titulo:string, detalle:string, nivel:string, enlace:string}>} */
  const ev = [];
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1];
    const b = s[i];
    const d = b.indice - a.indice;
    const cambioBanda = a.banda !== b.banda;
    if (!cambioBanda && Math.abs(d) < salto) continue;
    const banda = cambioBanda ? ` · ${ETIQUETA_BANDA[a.banda]} → ${ETIQUETA_BANDA[b.banda]}` : '';
    ev.push({
      fecha: b.fecha,
      titulo: `Índice ${a.indice} → ${b.indice}${banda}`,
      detalle: `${d > 0 ? 'Sube' : (d < 0 ? 'Baja' : 'Igual')} ${Math.abs(d)} puntos respecto del ${fechaCl(a.fecha)}`,
      nivel: NIVEL_BANDA[b.banda] || 'SIN_DATO',
      enlace
    });
  }
  return ev;
}

/**
 * Texto corto de la tendencia: «Hoy 72 (Alerta) · hace 30 d: 85 · −13 puntos».
 * @param {Array<{fecha:string, indice:number, banda:string}>} serie
 */
export function textoTendenciaSalud(serie) {
  if (!serie.length) return 'Sin historial aún';
  const u = serie[serie.length - 1];
  const p = serie[0];
  const base = `Último ${u.indice} (${ETIQUETA_BANDA[u.banda]}) el ${fechaCl(u.fecha)}`;
  if (serie.length === 1) return `${base} · 1 día guardado`;
  const d = u.indice - p.indice;
  return `${base} · desde el ${fechaCl(p.fecha)}: ${p.indice} · ${d > 0 ? '+' : (d < 0 ? '−' : '±')}${Math.abs(d)} puntos · ${serie.length} días guardados`;
}
