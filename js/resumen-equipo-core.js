// @ts-check
// ============================================================================
// resumen-equipo-core.js — Escritura campo por campo de equipos_resumen_v1/{MH}
// ----------------------------------------------------------------------------
// Puro. ciclos-sync reemplazaba el nodo completo del equipo en su update()
// multi-ruta, lo que borraría el índice guardado (equipos_resumen_v1/{MH}/salud,
// etapa 4). Con estas entradas los campos del resumen se reemplazan igual (los que
// no vienen quedan en null) y lo demás del nodo no se toca.
// ============================================================================

/** Campos de equipos_resumen_v1/{mh} que arma construirResumenEquipoPatch. */
export const CAMPOS_RESUMEN_EQUIPO = Object.freeze(['mh', 'area', 'critico', 'ultimaMedicion', 'diasSinMedir', 'estadoCiclo', 'ultimaOm', 'estadoSap', 'ultimoNivel', 'actualizadoEn']);

/**
 * Entradas de un update() multi-ruta que reemplazan los campos del resumen de un
 * equipo campo por campo (los que no trae el parche quedan en null, igual que el
 * reemplazo del nodo completo), sin borrar lo que no es del resumen, como el
 * índice guardado (equipos_resumen_v1/{mh}/salud, etapa 4).
 * @param {string} base ruta de equipos_resumen_v1
 * @param {string} mh llave del equipo
 * @param {Record<string, any>|null} patch resultado de construirResumenEquipoPatch
 * @returns {Record<string, any>}
 */
export function entradasResumenEquipo(base, mh, patch) {
  /** @type {Record<string, any>} */
  const out = {};
  if (!base || !mh || !patch || typeof patch !== 'object') return out;
  CAMPOS_RESUMEN_EQUIPO.forEach((k) => { out[`${base}/${mh}/${k}`] = patch[k] === undefined ? null : patch[k]; });
  Object.entries(patch).forEach(([k, v]) => { if (k !== 'salud' && v !== undefined) out[`${base}/${mh}/${k}`] = v; });
  return out;
}
