// @ts-check
// ============================================================================
// enlaces-equipo-core.js — Navegación común por equipo (MH) entre módulos
// ----------------------------------------------------------------------------
// Etapa 2 de «todos los módulos en función de la salud del activo». Es la ÚNICA
// fuente de las URLs «este equipo en otro módulo» y de la lectura del
// parámetro ?mh= en la suite:
// - urlModulo('hallazgos', { mh: 'mh-2704', id: 'H1' }) → './hallazgos.html?mh=MH2704&id=H1'
// - leerMhDeUrl('?mh=mh 2704') → 'MH2704' (misma normalización que el resto:
//   normalizarMh de equipos-maestro.js); '' si no hay un MH reconocible.
// - urlSinFiltroMh(href) → la misma URL sin ?mh= (y sin ?om=), conservando ?id=,
//   ?tab=, ?orden= y el resto, para «Quitar filtro» con history.replaceState.
// - enlacesEquipo(mh, { actual, excluir }) → la lista del menú «Ir a…».
// - htmlIrA / htmlChipFiltroMh → el marcado Tremor del menú y del aviso
//   «Filtrado por MHxxxx» (sin DOM: lo monta js/enlaces-equipo.js).
//
// Puro: sin Firebase, sin DOM ni window. No escribe en la base. No cambia el
// índice de salud, estados ni alarmas: solo arma enlaces.
// ============================================================================

import { normalizarMh } from './equipos-maestro.js?v=2027-01-01v1';

/**
 * @typedef {'centro'|'ciclos'|'hallazgos'|'seguimientos'|'tag'|'aceite'|'dynamox'|'sap'|'informes'|'paradas'|'fichas'|'espectros'|'mapa'} ModuloEquipo
 * @typedef {{ pagina: string, etiqueta: string, icono: string, id?: boolean, om?: boolean }} MetaModulo
 */

/** Cada módulo que abre un equipo por ?mh= (id: acepta ?id=; om: acepta ?om=). */
export const MODULOS_EQUIPO = Object.freeze(/** @type {Record<ModuloEquipo, MetaModulo>} */ ({
  centro: { pagina: './centro-operaciones.html', etiqueta: 'Centro 360°', icono: 'fa-satellite-dish' },
  ciclos: { pagina: './ciclos.html', etiqueta: 'Ciclos', icono: 'fa-rotate' },
  hallazgos: { pagina: './hallazgos.html', etiqueta: 'Hallazgos', icono: 'fa-triangle-exclamation', id: true },
  seguimientos: { pagina: './seguimientos.html', etiqueta: 'Seguimientos', icono: 'fa-notes-medical' },
  tag: { pagina: './mediciones-tag.html', etiqueta: 'Mediciones TAG', icono: 'fa-wave-square' },
  aceite: { pagina: './analisis-aceite.html', etiqueta: 'Aceite', icono: 'fa-oil-can' },
  dynamox: { pagina: './sensores-dynamox.html', etiqueta: 'Sensores Dynamox', icono: 'fa-tower-broadcast' },
  sap: { pagina: './control-sap.html', etiqueta: 'Control SAP', icono: 'fa-clipboard-list', om: true },
  informes: { pagina: './informes-om.html', etiqueta: 'Informes OM', icono: 'fa-file-signature', om: true },
  paradas: { pagina: './paradas.html', etiqueta: 'Paradas', icono: 'fa-power-off' },
  fichas: { pagina: './fichas-equipo.html', etiqueta: 'Ficha técnica', icono: 'fa-id-card' },
  espectros: { pagina: './espectros-ia.html', etiqueta: 'Espectros IA', icono: 'fa-chart-line' },
  mapa: { pagina: './mapa-planta.html', etiqueta: 'Mapa de planta', icono: 'fa-map-location-dot' }
}));

/** Orden del menú «Ir a…» (Centro 360° va aparte, como «Salud del activo»). */
export const ORDEN_IR_A = Object.freeze(/** @type {ModuloEquipo[]} */ (['hallazgos', 'seguimientos', 'ciclos', 'tag', 'aceite', 'dynamox', 'sap', 'informes', 'paradas', 'fichas', 'espectros', 'mapa']));

/** Ancla del bloque «¿Por qué este puntaje?» del índice de salud en el Centro 360°. */
export const ANCLA_SALUD = 'coSaludPorQue';

const txt = (v) => String(v == null ? '' : v).trim();

/**
 * URL del módulo con el equipo cargado. El MH se normaliza (mh-2704, 2704 y
 * «MH2704 - Correa» → MH2704); si no es un MH válido, la URL va sin ?mh=.
 * ?id= solo en los módulos que lo leen (Hallazgos) y ?om= en Control SAP e
 * Informes OM. Módulo desconocido → Centro 360°.
 * @param {ModuloEquipo | string} modulo
 * @param {{ mh?: string, id?: string|number, om?: string|number, hash?: string }} [p]
 * @returns {string}
 */
export function urlModulo(modulo, { mh = '', id = '', om = '', hash = '' } = {}) {
  const meta = MODULOS_EQUIPO[/** @type {ModuloEquipo} */ (modulo)] || MODULOS_EQUIPO.centro;
  const q = new URLSearchParams();
  const m = normalizarMh(mh);
  if (m) q.set('mh', m);
  if (meta.id && txt(id)) q.set('id', txt(id));
  if (meta.om && txt(om)) q.set('om', txt(om));
  const s = q.toString();
  const h = txt(hash).replace(/^#/, '');
  return `${meta.pagina}${s ? `?${s}` : ''}${h ? `#${encodeURIComponent(h)}` : ''}`;
}

/**
 * MH pedido por la URL (?mh=, o ?equipo= de los enlaces antiguos), normalizado.
 * @param {string} [search] location.search (con o sin «?»)
 * @returns {string} 'MH2704' o ''
 */
export function leerMhDeUrl(search = '') {
  let q;
  try { q = new URLSearchParams(String(search || '').replace(/^\?/, '')); } catch { return ''; }
  return normalizarMh(q.get('mh') || q.get('equipo') || '');
}

/**
 * Un parámetro de la URL, recortado ('' si no está).
 * @param {string} search
 * @param {string} nombre
 */
export function leerParametro(search, nombre) {
  try { return txt(new URLSearchParams(String(search || '').replace(/^\?/, '')).get(nombre)); } catch { return ''; }
}

/**
 * La misma URL sin el filtro de equipo (?mh=, ?equipo= y ?om=), conservando el
 * resto (?id=, ?tab=, ?orden=…) y el #hash. Acepta una URL absoluta o relativa
 * y devuelve ruta + búsqueda + hash (apta para history.replaceState).
 * @param {string} href
 * @returns {string}
 */
export function urlSinFiltroMh(href) {
  const s = String(href || '');
  const iHash = s.indexOf('#');
  const hash = iHash >= 0 ? s.slice(iHash) : '';
  const sinHash = iHash >= 0 ? s.slice(0, iHash) : s;
  const iQ = sinHash.indexOf('?');
  let ruta = iQ >= 0 ? sinHash.slice(0, iQ) : sinHash;
  const q = new URLSearchParams(iQ >= 0 ? sinHash.slice(iQ + 1) : '');
  ['mh', 'equipo', 'om'].forEach((k) => q.delete(k));
  ruta = ruta.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]+/i, '');
  const r = q.toString();
  return `${ruta}${r ? `?${r}` : ''}${hash}`;
}

/**
 * Enlaces del menú «Ir a…» para un equipo: todos los módulos menos el actual y
 * los que la página ya muestra con su propio botón (excluir).
 * @param {string} mh
 * @param {{ actual?: ModuloEquipo|string, excluir?: Array<ModuloEquipo|string> }} [op]
 * @returns {Array<{ modulo: ModuloEquipo, etiqueta: string, icono: string, href: string }>}
 */
export function enlacesEquipo(mh, { actual = '', excluir = [] } = {}) {
  const m = normalizarMh(mh);
  if (!m) return [];
  const fuera = new Set([actual, ...excluir].map(String));
  return ORDEN_IR_A.filter((k) => !fuera.has(k)).map((k) => ({ modulo: k, etiqueta: MODULOS_EQUIPO[k].etiqueta, icono: MODULOS_EQUIPO[k].icono, href: urlModulo(k, { mh: m }) }));
}

/** Enlace «Salud del activo» al índice de salud del equipo en el Centro 360°. */
export function urlSaludActivo(mh) {
  return urlModulo('centro', { mh, hash: ANCLA_SALUD });
}

const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] || c);

// Clases Tremor (mismas familias que los chips de filtro de Hallazgos).
const CLS_CHIP = 'inline-flex min-h-11 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold ring-1 ring-inset sm:min-h-8';
const CLS_BOTON = `${CLS_CHIP} bg-white text-gray-900 ring-gray-300 hover:bg-gray-50 dark:bg-gray-950 dark:text-gray-50 dark:ring-gray-700 dark:hover:bg-gray-900`;
const CLS_SALUD = `${CLS_CHIP} bg-blue-50 text-blue-800 ring-blue-600/30 hover:bg-blue-100 dark:bg-blue-400/10 dark:text-blue-300 dark:ring-blue-400/30 dark:hover:bg-blue-400/20`;
const CLS_ITEM = 'flex min-h-11 items-center gap-2 rounded px-2 text-xs font-medium text-gray-900 hover:bg-gray-100 focus-visible:bg-gray-100 dark:text-gray-50 dark:hover:bg-gray-800 dark:focus-visible:bg-gray-800 sm:min-h-8';

/**
 * Marcado del menú «Ir a…» (Tremor, accesible, cabe en 390 px): un enlace
 * visible «Salud del activo» al Centro 360° (salvo en el propio Centro) y un
 * <details> con el resto de los módulos filtrados por el mismo MH.
 * @param {string} mh
 * @param {{ actual?: ModuloEquipo|string, excluir?: Array<ModuloEquipo|string>, salud?: number|null }} [op]
 * @returns {string} '' si el MH no es válido
 */
export function htmlIrA(mh, { actual = '', excluir = [], salud = null } = {}) {
  const m = normalizarMh(mh);
  if (!m) return '';
  const lista = enlacesEquipo(m, { actual, excluir });
  const conSalud = actual !== 'centro' && !excluir.includes('centro');
  const puntaje = Number.isFinite(Number(salud)) && salud !== null ? ` <span class="mono">${Math.round(Number(salud))}/100</span>` : '';
  const saludHtml = conSalud
    ? `<a href="${esc(urlSaludActivo(m))}" data-ir-a-modulo="centro" class="${CLS_SALUD}"><i class="fa-solid fa-heart-pulse" aria-hidden="true"></i>Salud del activo${puntaje}<span class="sr-only"> de ${esc(m)} en el Centro 360°</span></a>`
    : '';
  const menu = lista.length
    ? `<details class="w-full sm:w-auto" data-ir-a-menu><summary class="${CLS_BOTON} cursor-pointer select-none" aria-label="Ir a ${esc(m)} en otro módulo"><i class="fa-solid fa-diagram-project" aria-hidden="true"></i>Ir a…<i class="fa-solid fa-chevron-down text-[10px] text-gray-500 dark:text-gray-400" aria-hidden="true"></i></summary>`
      + `<ul class="mt-1.5 grid grid-cols-2 gap-1 rounded-lg border border-gray-200 bg-white p-1.5 shadow-xs dark:border-gray-800 dark:bg-gray-950 sm:grid-cols-3" role="list">`
      + lista.map((e) => `<li><a href="${esc(e.href)}" data-ir-a-modulo="${esc(e.modulo)}" class="${CLS_ITEM}"><i class="fa-solid ${esc(e.icono)} w-4 text-center text-gray-500 dark:text-gray-400" aria-hidden="true"></i><span class="min-w-0 truncate">${esc(e.etiqueta)}</span></a></li>`).join('')
      + '</ul></details>'
    : '';
  return `<nav class="flex flex-wrap items-start gap-2" aria-label="Este equipo (${esc(m)}) en otros módulos" data-ir-a="${esc(m)}">${saludHtml}${menu}</nav>`;
}

/**
 * Aviso visible «Filtrado por MHxxxx» con el botón para quitar el filtro.
 * @param {string} mh
 * @param {{ detalle?: string }} [op] texto corto extra («todas las semanas»)
 * @returns {string}
 */
export function htmlChipFiltroMh(mh, { detalle = '' } = {}) {
  const m = normalizarMh(mh);
  if (!m) return '';
  return `<div role="status" class="inline-flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 rounded-md bg-blue-50 py-1 pl-2.5 pr-1 text-xs font-medium text-blue-900 ring-1 ring-inset ring-blue-600/30 dark:bg-blue-400/10 dark:text-blue-200 dark:ring-blue-400/30 sm:min-h-8" data-filtro-mh="${esc(m)}">`
    + `<i class="fa-solid fa-filter" aria-hidden="true"></i><span>Filtrado por <strong class="mono">${esc(m)}</strong>${detalle ? ` · ${esc(detalle)}` : ''}</span>`
    + `<button type="button" data-quitar-filtro-mh class="inline-flex min-h-11 items-center gap-1 rounded px-2 font-semibold text-blue-800 hover:bg-blue-100 dark:text-blue-200 dark:hover:bg-blue-400/20 sm:min-h-7" aria-label="Quitar filtro ${esc(m)}"><i class="fa-solid fa-xmark" aria-hidden="true"></i>Quitar filtro</button></div>`;
}

/**
 * ¿El equipo de un registro es el MH del filtro? (misma normalización: «MH-2704» y
 * «2704» cuentan; MH27041 no es MH2704). Sin filtro → true.
 * @param {unknown} equipo
 * @param {string} filtroMh
 */
export function coincideMh(equipo, filtroMh) {
  if (!filtroMh) return true;
  return normalizarMh(/** @type {any} */ (equipo)) === filtroMh;
}
