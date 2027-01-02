// @ts-check
// ============================================================================
// salud-guardada-core.js — Índice de salud v2 guardado por equipo (etapa 4)
// ----------------------------------------------------------------------------
// Puro: sin Firebase, sin DOM. Arma el parche de equipos_resumen_v1/{MH}/salud:
//   actual: { indice, banda, descuentos[], version, calculadoEn }
//   historial/{aaaa-mm-dd}: { indice, banda }   (día de Chile; el mismo día se pisa)
// con historial acotado a DIAS_HISTORIAL_SALUD días (los más viejos se borran con
// null en el mismo parche). Nunca set() del nodo: solo update() de «salud».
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
export const MAX_DESCUENTOS_GUARDADOS = 5;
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
 * Ruta del nodo salud de un equipo ('' si el MH no es válido).
 * @param {unknown} mh @param {string} [base]
 */
export function rutaSaludEquipo(mh, base = 'equipos_resumen_v1') {
  const m = normalizarMhLlave(mh);
  return m ? `${base}/${m}/salud` : '';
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
    .map((f) => ({ clave: txt(f.clave) || txt(f.fuente), factor: txt(f.factor || f.fuente).slice(0, 60), puntos: Number(f.puntos) }));
  return { ...p, descuentos, version: Number(salud.version) || VERSION_SALUD, calculadoEn: ahora };
}

/** @param {any} previo */
function historialDe(previo) {
  const h = previo && typeof previo === 'object' && previo.historial && typeof previo.historial === 'object' ? previo.historial : {};
  return /** @type {Record<string, any>} */ (h);
}

/**
 * Parche para update(ref(db, ruta), parche) o null si no hay nada que escribir:
 * escritura apagada, MH o índice inválido, o el mismo día ya guardó lo mismo.
 * @param {unknown} mh
 * @param {any} salud resultado de saludActivoDe360
 * @param {any} previo lo que hoy hay en equipos_resumen_v1/{MH}/salud (o null)
 * @param {{ahora?: number, habilitado?: boolean, base?: string, dias?: number}} [op]
 * @returns {{ruta: string, dia: string, parche: Record<string, any>}|null}
 */
export function planGuardadoSalud(mh, salud, previo, { ahora = Date.now(), habilitado = false, base = 'equipos_resumen_v1', dias = DIAS_HISTORIAL_SALUD } = {}) {
  if (habilitado !== true) return null;
  const ruta = rutaSaludEquipo(mh, base);
  const actual = resumenSaludActual(salud, { ahora });
  if (!ruta || !actual) return null;
  const dia = hoySantiagoISO(new Date(ahora));
  const hist = historialDe(previo);
  const prevActual = previo && typeof previo === 'object' ? previo.actual : null;
  const hoyPrev = puntoValido(hist[dia]);
  const mismoActual = prevActual && typeof prevActual === 'object'
    && prevActual.indice === actual.indice && prevActual.banda === actual.banda && Number(prevActual.version) === actual.version
    && JSON.stringify(prevActual.descuentos || []) === JSON.stringify(actual.descuentos)
    && Number.isFinite(Number(prevActual.calculadoEn)) && hoySantiagoISO(new Date(Number(prevActual.calculadoEn))) === dia;
  /** @type {Record<string, any>} */
  const parche = {};
  // Recorte: fuera de la ventana de «dias» días y, si aún sobran, los más viejos.
  const corte = restarDias(dia, Math.max(1, dias) - 1);
  const claves = Object.keys(hist).filter((k) => RE_DIA.test(k)).sort();
  const quedan = [];
  claves.forEach((k) => { if (k < corte) parche[`historial/${k}`] = null; else if (k !== dia) quedan.push(k); });
  const sobra = quedan.length + 1 - Math.max(1, dias);
  if (sobra > 0) quedan.slice(0, sobra).forEach((k) => { parche[`historial/${k}`] = null; });
  const hayRecorte = Object.keys(parche).length > 0;
  if (mismoActual && hoyPrev && hoyPrev.indice === actual.indice && hoyPrev.banda === actual.banda && !hayRecorte) return null;
  parche.actual = actual;
  parche[`historial/${dia}`] = { indice: actual.indice, banda: actual.banda };
  return { ruta, dia, parche };
}

/**
 * Aplica un parche (el mismo que recibe update) sobre el nodo salud en memoria.
 * @param {any} previo @param {Record<string, any>} parche
 */
export function aplicarParcheSalud(previo, parche) {
  const out = { actual: previo && previo.actual ? { ...previo.actual } : null, historial: { ...historialDe(previo) } };
  Object.entries(parche || {}).forEach(([k, v]) => {
    if (k === 'actual') out.actual = v;
    else if (k.startsWith('historial/')) {
      const d = k.slice('historial/'.length);
      if (v === null) delete out.historial[d]; else out.historial[d] = v;
    }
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
