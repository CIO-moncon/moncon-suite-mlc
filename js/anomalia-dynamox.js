// @ts-check
// ============================================================================
// anomalia-dynamox.js — Lector del comportamiento anómalo Dynamox (fase 4)
// ----------------------------------------------------------------------------
// scripts/anomalia_dynamox.py (nightly de Actions) publica en
// resultados_predictivos_v1/{mh} los campos anomaliaScore, anomaliaDesde
// (YYYY-MM-DD), anomaliaVariables y anomaliaDetalle. Estas funciones son las
// únicas que los leen y los pasan a texto: Centro 360° y las herramientas
// resumenEquipo y pendientesHoy de PanchItA. Solo lectura.
// ============================================================================

const DIA = 86400000;
/** Una anomalía de un nightly más viejo que esto no se muestra (días). */
export const MAX_ANTIGUEDAD_ANOMALIA_DIAS = 7;

const NOMBRES = { rms: 'vibración (rms)', temperatura: 'temperatura', aceleracion: 'aceleración' };

/**
 * @typedef {Object} AnomaliaDynamox
 * @property {number} score       z robusto del último día (mayor de los sensores)
 * @property {string} desde       YYYY-MM-DD del primer día anómalo
 * @property {string[]} variables ['rms', 'temperatura', 'aceleracion']
 * @property {boolean} cruzaIso   el rms ya está sobre la frontera B/C ISO
 * @property {string} metodo
 * @property {number} antiguedadDias  días desde la corrida nocturna
 */

/**
 * Anomalía vigente del equipo o null (sin campos, sin anomalía o corrida vieja).
 * @param {any} pred  resultados_predictivos_v1/{mh}
 * @param {{ahora?: number}} [opciones]
 * @returns {AnomaliaDynamox|null}
 */
export function anomaliaDePrediccion(pred, { ahora = Date.now() } = {}) {
  if (!pred || typeof pred !== 'object') return null;
  const desde = String(pred.anomaliaDesde || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde)) return null;
  const corrida = Date.parse(String(pred.actualizadoEn || ''));
  if (!Number.isFinite(corrida)) return null;
  const antig = Math.max(0, Math.floor((ahora - corrida) / DIA));
  if (antig > MAX_ANTIGUEDAD_ANOMALIA_DIAS) return null;
  const vars = (Array.isArray(pred.anomaliaVariables) ? pred.anomaliaVariables : Object.values(pred.anomaliaVariables || {}))
    .map((v) => String(v || '')).filter(Boolean);
  const score = Number(pred.anomaliaScore);
  const det = pred.anomaliaDetalle && typeof pred.anomaliaDetalle === 'object' ? pred.anomaliaDetalle : {};
  return {
    score: Number.isFinite(score) ? Math.round(score * 10) / 10 : 0,
    desde,
    variables: vars,
    cruzaIso: det.cruzaIsoBC === true,
    metodo: String(det.metodo || ''),
    antiguedadDias: antig
  };
}

/** «2026-12-20» → «20-12-2026». */
export function fechaClAnomalia(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
}

/**
 * «Comportamiento anómalo desde 20-12-2026 en vibración (rms) y temperatura, sin cruzar ISO todavía».
 * @param {AnomaliaDynamox|null} a
 * @returns {string}
 */
export function textoAnomalia(a) {
  if (!a) return '';
  const nombres = a.variables.map((v) => NOMBRES[v] || v);
  const lista = nombres.length > 1 ? `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}` : (nombres[0] || '');
  const iso = a.cruzaIso ? 'ya sobre la frontera B/C ISO' : 'sin cruzar ISO todavía';
  return `Comportamiento anómalo desde ${fechaClAnomalia(a.desde)}${lista ? ` en ${lista}` : ''}, ${iso}`;
}

/** Texto corto para tarjetas: «Anómalo desde 20-12-2026 (z 4,2)». */
export function textoAnomaliaCorto(a) {
  if (!a) return '';
  return `Anómalo desde ${fechaClAnomalia(a.desde)} (z ${String(a.score).replace('.', ',')})`;
}
