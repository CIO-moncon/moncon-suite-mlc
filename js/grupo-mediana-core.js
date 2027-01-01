// @ts-check
// ============================================================================
// grupo-mediana-core.js — «Fuera de su grupo»: compara un punto de vibración
// con la mediana de los equipos iguales medidos en la misma ruta.
// ----------------------------------------------------------------------------
// Sin DOM ni Firebase: testeable en Node con `node --test`.
// Es solo informativo: no cambia el estado ni el veredicto ISO (ALERTA/CRÍTICO)
// de Mediciones TAG.
//
// Grupo = misma familia (clasificarFamiliaEquipo) + mismo «modelo» + mismo
// punto y dirección. Como la app no guarda una ficha de modelo legible, el
// modelo es la configuración de la correa: el juego de poleas de su última
// medición (o los componentes medidos si no tiene poleas).
//
// Reglas (PARAMETROS_GRUPO):
// - Pares del grupo = la medición de cada otro equipo más cercana en fecha,
//   dentro de ±ventanaDias (21 d, una ruta).
// - Se necesitan ≥ minPuntos (5) puntos en la ventana, contando el evaluado.
// - Grupo descartado si su dispersión robusta MAD/mediana > maxDispersion (±15 %).
// - Marca solo si valor > minValor (1,0 mm/s) Y valor > minRazon (1,75) × mediana
//   (1,75× validado con datos reales: ~0,55 % de marcas falsas; 1,5× daba 1,20 %).
//   Los valores bajos nunca se marcan.
// Los puntos se leen con mediciones-tag-graficos-core.js (secciones, columnas,
// lados L/A–L/B y fechas); aquí no se vuelve a interpretar el Excel.
// ============================================================================

import { seriesTodosLosPuntosTag } from './mediciones-tag-graficos-core.js?v=2027-01-01v2';
import { mediana, mad } from './estadistica-robusta-core.js?v=2026-12-31m1';
import { clasificarFamiliaEquipo } from './confiabilidad-core.js?v=2026-12-28c';

export const PARAMETROS_GRUPO = Object.freeze({
  ventanaDias: 21,
  minPuntos: 5,
  maxDispersion: 0.15,
  minValor: 1.0,
  minRazon: 1.75
});

const DIA_MS = 86400000;

/** @param {string} iso */
const msFecha = (iso) => Date.parse(`${iso}T00:00:00Z`);

/** @param {number} x @param {number} [d] */
const redondear = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;

/** @param {number} x */
const coma = (x) => String(redondear(x)).replace('.', ',');

/**
 * @typedef {{
 *   clave: string,
 *   etiqueta: string,
 *   fila: string,
 *   lado: string,
 *   esPolea: boolean,
 *   serie: Array<{ fecha: string, valor: number }>
 * }} SeriePunto
 */

/**
 * Series de vibración (mm/s) por punto de un equipo, leídas con el núcleo de
 * gráficos de Mediciones TAG. Solo fechas ISO conocidas.
 * @param {Array<Record<string, any>>} historyList
 * @returns {SeriePunto[]}
 */
export function seriesVibracionEquipo(historyList) {
  const lista = (historyList || []).filter((r) => r && typeof r === 'object');
  if (!lista.length) return [];
  const { fechas, series } = seriesTodosLosPuntosTag({ historyList: lista, metric: 'vib' });
  /** @type {SeriePunto[]} */
  const out = [];
  for (const { opcion: opt, data } of series) {
    /** @type {Array<{ fecha: string, valor: number }>} */
    const serie = [];
    data.forEach((v, i) => {
      if (v === null || v === undefined || !Number.isFinite(v) || v <= 0) return;
      serie.push({ fecha: fechas[i], valor: v });
    });
    if (!serie.length) continue;
    const lado = String(opt.key.split('::')[2] || '');
    out.push({
      clave: opt.key,
      etiqueta: opt.label,
      fila: opt.rowSuelta,
      lado,
      esPolea: /^L[AB]/.test(lado),
      serie
    });
  }
  return out;
}

/**
 * Configuración de la correa (sustituto del modelo): poleas medidas en su
 * última fecha con datos; sin poleas, los componentes medidos (M, G…).
 * @param {SeriePunto[]} series
 * @returns {string}
 */
export function configuracionEquipo(series) {
  const ult = (series || []).reduce((u, s) => {
    const f = s.serie.length ? s.serie[s.serie.length - 1].fecha : '';
    return f > u ? f : u;
  }, '');
  if (!ult) return '';
  const enUlt = series.filter((s) => s.serie.some((p) => p.fecha === ult));
  const poleas = [...new Set(enUlt.filter((s) => s.esPolea).map((s) => s.fila))].sort();
  if (poleas.length) return `poleas: ${poleas.join(', ')}`;
  const comps = [...new Set(enUlt.map((s) => {
    const m = s.fila.match(/\b([mg])\d+[hva]\b/i);
    return m ? m[1].toUpperCase() : s.fila.split(' ')[0];
  }))].sort();
  return `sin poleas: ${comps.join('')}`;
}

/**
 * Familia del equipo: de la descripción del catálogo (activos_criticos) o,
 * sin descripción, de su configuración (poleas → correa).
 * @param {{ descripcion?: string, area?: string } | null | undefined} activo
 * @param {string} configuracion
 * @returns {string}
 */
export function familiaEquipo(activo, configuracion) {
  const desc = activo && activo.descripcion ? String(activo.descripcion) : '';
  if (desc) {
    const f = clasificarFamiliaEquipo(desc, '', '');
    if (f !== 'Otros') return f;
  }
  return clasificarFamiliaEquipo(configuracion.startsWith('poleas:') ? 'correa polea' : '', '', '');
}

/**
 * Firma de grupo de un equipo (familia · modelo).
 * @param {{ activo?: { descripcion?: string } | null, series: SeriePunto[] }} o
 * @returns {{ familia: string, modelo: string, firma: string }}
 */
export function firmaEquipo({ activo = null, series }) {
  const modelo = configuracionEquipo(series);
  const familia = familiaEquipo(activo, modelo);
  return { familia, modelo, firma: modelo ? `${familia} · ${modelo}` : '' };
}

/**
 * Valor de la serie más cercano a `fecha` dentro de ±ventanaDias.
 * @param {Array<{ fecha: string, valor: number }>} serie
 * @param {string} fecha
 * @param {number} ventanaDias
 * @returns {{ fecha: string, valor: number } | null}
 */
export function valorCercano(serie, fecha, ventanaDias) {
  const t = msFecha(fecha);
  let mejor = null;
  let dMejor = Infinity;
  for (const p of serie || []) {
    const d = Math.abs(msFecha(p.fecha) - t);
    if (d <= ventanaDias * DIA_MS && (d < dMejor || (d === dMejor && mejor && p.fecha > mejor.fecha))) {
      mejor = p;
      dMejor = d;
    }
  }
  return mejor;
}

/**
 * @typedef {{
 *   aplica: boolean,
 *   fuera: boolean,
 *   valor: number | null,
 *   mediana: number | null,
 *   n: number,
 *   razon: number | null,
 *   dispersion: number | null,
 *   motivo: string
 * }} ResultadoGrupo
 */

/**
 * Compara un valor con la mediana de los demás miembros del grupo.
 * `pares`: valores de los OTROS equipos del mismo grupo y punto, ya en la ventana.
 * `aplica` es falso cuando no hay grupo válido (menos de 5 puntos o dispersión
 * alta): en ese caso la página no muestra nada.
 * @param {{ valor: number | null | undefined, pares: number[], parametros?: Partial<typeof PARAMETROS_GRUPO> }} o
 * @returns {ResultadoGrupo}
 */
export function evaluarValorContraGrupo({ valor, pares, parametros = {} }) {
  const P = { ...PARAMETROS_GRUPO, ...parametros };
  const otros = (pares || []).filter((x) => Number.isFinite(x) && x > 0);
  const n = otros.length + 1;
  const v = Number.isFinite(valor) && /** @type {number} */ (valor) > 0 ? /** @type {number} */ (valor) : null;
  const base = { aplica: false, fuera: false, valor: v, mediana: null, n, razon: null, dispersion: null };
  if (v === null) return { ...base, n: otros.length, motivo: 'Sin valor medido' };
  if (n < P.minPuntos) return { ...base, motivo: `Grupo con ${n} punto(s) en la ventana; se necesitan ${P.minPuntos}` };
  const med = /** @type {number} */ (mediana(otros));
  if (!(med > 0)) return { ...base, motivo: 'Mediana del grupo sin valor' };
  const dispersion = redondear(/** @type {number} */ (mad(otros)) / med, 3);
  const razon = redondear(v / med, 2);
  const conDatos = { ...base, mediana: redondear(med, 3), razon, dispersion };
  if (dispersion > P.maxDispersion) {
    return { ...conDatos, motivo: `Grupo disperso (±${Math.round(dispersion * 100)} % > ±${Math.round(P.maxDispersion * 100)} %)` };
  }
  const aplica = { ...conDatos, aplica: true };
  if (v <= P.minValor) return { ...aplica, motivo: `Valor ${coma(v)} mm/s no supera ${coma(P.minValor)} mm/s` };
  if (razon <= P.minRazon) return { ...aplica, motivo: `${coma(razon)}× la mediana del grupo (no supera ${coma(P.minRazon)}×)` };
  return {
    ...aplica,
    fuera: true,
    motivo: `${coma(razon)}× la mediana de su grupo (${coma(med)} mm/s, ${n} equipos en ±${P.ventanaDias} d)`
  };
}

/**
 * @typedef {{ mh: string, activo?: { descripcion?: string } | null, historyList?: Array<Record<string, any>>, series?: SeriePunto[] }} EquipoGrupo
 */

/**
 * Prepara series y firma de un equipo una sola vez (para reutilizar como par).
 * @param {EquipoGrupo} eq
 * @returns {{ mh: string, series: SeriePunto[], familia: string, modelo: string, firma: string }}
 */
export function prepararEquipo(eq) {
  const series = eq.series || seriesVibracionEquipo(eq.historyList || []);
  return { mh: String(eq.mh || ''), series, ...firmaEquipo({ activo: eq.activo || null, series }) };
}

/**
 * Evalúa todos los puntos de un equipo en una fecha contra los equipos de su grupo.
 * Devuelve solo lo necesario para el aviso; `fuera` lista los puntos marcados.
 * @param {{
 *   equipo: ReturnType<typeof prepararEquipo>,
 *   pares: Array<ReturnType<typeof prepararEquipo>>,
 *   fecha?: string,
 *   parametros?: Partial<typeof PARAMETROS_GRUPO>
 * }} o
 * @returns {{ firma: string, fecha: string, miembros: number, puntos: Array<ResultadoGrupo & { clave: string, etiqueta: string }>, fuera: Array<ResultadoGrupo & { clave: string, etiqueta: string }> }}
 */
export function evaluarEquipoContraGrupo({ equipo, pares, fecha = '', parametros = {} }) {
  const P = { ...PARAMETROS_GRUPO, ...parametros };
  const f = fecha || equipo.series.reduce((u, s) => {
    const x = s.serie.length ? s.serie[s.serie.length - 1].fecha : '';
    return x > u ? x : u;
  }, '');
  const iguales = (pares || []).filter((p) => p && p.mh !== equipo.mh && equipo.firma && p.firma === equipo.firma);
  const puntos = [];
  if (f && equipo.firma) {
    for (const s of equipo.series) {
      const propio = s.serie.find((p) => p.fecha === f);
      if (!propio) continue;
      const vals = [];
      for (const par of iguales) {
        const sp = par.series.find((x) => x.clave === s.clave);
        const c = sp ? valorCercano(sp.serie, f, P.ventanaDias) : null;
        if (c) vals.push(c.valor);
      }
      puntos.push({ clave: s.clave, etiqueta: s.etiqueta, ...evaluarValorContraGrupo({ valor: propio.valor, pares: vals, parametros: P }) });
    }
  }
  return { firma: equipo.firma, fecha: f, miembros: iguales.length + 1, puntos, fuera: puntos.filter((p) => p.fuera) };
}

/**
 * Familia que dice el catálogo (activos_criticos) o '' si no la dice (sin
 * descripción u «Otros»). Sirve para no preparar equipos que no pueden ser del grupo.
 * @param {{ descripcion?: string } | null | undefined} activo
 * @returns {string}
 */
export function familiaCatalogo(activo) {
  const desc = activo && activo.descripcion ? String(activo.descripcion) : '';
  if (!desc) return '';
  const f = clasificarFamiliaEquipo(desc, '', '');
  return f === 'Otros' ? '' : f;
}

/**
 * ¿Vale la pena preparar este equipo como par? Solo se descarta cuando el catálogo
 * dice una familia distinta; sin familia en el catálogo, decide su configuración.
 * @param {string} familia familia del equipo evaluado
 * @param {{ descripcion?: string } | null | undefined} activoPar
 * @returns {boolean}
 */
export function puedeSerDelGrupo(familia, activoPar) {
  const f = familiaCatalogo(activoPar);
  return !f || f === familia;
}

/**
 * Línea del aviso (pantalla y PDF) para un punto marcado.
 * @param {{ etiqueta: string, valor: number | null, mediana: number | null, n: number, razon: number | null }} p
 * @returns {string}
 */
export function lineaAvisoGrupo(p) {
  const v = p.valor === null ? '—' : coma(p.valor);
  const med = p.mediana === null ? '—' : coma(p.mediana);
  const raz = p.razon === null ? '—' : coma(p.razon);
  return `${p.etiqueta}: ${v} mm/s, ${raz}× la mediana del grupo (${med} mm/s · n = ${p.n})`;
}

/**
 * Nota al pie del aviso: con quiénes se comparó y que no cambia el estado.
 * @param {{ firma: string, miembros: number }} r
 * @param {Partial<typeof PARAMETROS_GRUPO>} [parametros]
 * @returns {string}
 */
export function notaAvisoGrupo(r, parametros = {}) {
  const P = { ...PARAMETROS_GRUPO, ...parametros };
  return `Comparado con los equipos iguales (${r.firma}) medidos dentro de ±${P.ventanaDias} días. Marca solo sobre ${coma(P.minValor)} mm/s y sobre ${coma(P.minRazon)}× la mediana. Es informativo: no cambia el estado ISO ni los avisos A1/A2.`;
}
