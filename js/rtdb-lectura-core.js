// ============================================================================
// rtdb-lectura-core.js — Lógica pura para leer menos de Firebase RTDB
// ----------------------------------------------------------------------------
// Sin imports de red: se prueba con node --test (tests/etapa-velocidad.test.mjs).
// Lo usa js/rtdb-lectura.js (caché local + consultas acotadas).
// ============================================================================

/** Vigencia de cada lectura cacheada (ms). Catálogos casi fijos viven más. */
export const TTL_LECTURA = Object.freeze({
  activosCriticos: 6 * 60 * 60 * 1000,      // catálogo de equipos: cambia muy poco
  hallazgosHistorico: 6 * 60 * 60 * 1000,   // solo para conteo histórico; los activos van en vivo
  sensoresDynamox: 15 * 60 * 1000,          // inventario Dynamox leído desde Ciclos
  resumenCompleto: 24 * 60 * 60 * 1000      // equipos_resumen_v1: relectura completa 1 vez al día
});

/** Rango de claves de equipo MH en nodos por equipo (excluye claves internas como _ruf_rul). */
export const RANGO_CLAVES_MH = Object.freeze({ desde: 'MH', hasta: 'MH\uf8ff' });

/** Estado que marca un hallazgo abierto (índice .indexOn "estado" ya publicado). */
export const ESTADO_HALLAZGO_ACTIVO = 'ACTIVO';

/** true si hay que volver a leer de la red. */
export function debeRevalidar(marcaGuardado, ttlMs, ahora = Date.now()) {
  const ts = Number(marcaGuardado) || 0;
  if (ts <= 0) return true;
  if (ts > ahora + 5 * 60 * 1000) return true; // reloj adelantado: no confiar
  return (ahora - ts) >= Number(ttlMs || 0);
}

/**
 * Une el histórico de hallazgos (caché, puede tener horas) con los activos en vivo.
 * - Del histórico se toman solo los que ya no están activos (resueltos/cerrados).
 * - Los activos salen siempre de la consulta en vivo, así un hallazgo resuelto
 *   o borrado después de guardar la caché no se cuenta como activo.
 */
export function fusionarHallazgos(historico = {}, activosVivo = {}) {
  const porId = new Map();
  Object.entries(historico || {}).forEach(([id, h]) => {
    if (!h || typeof h !== 'object') return;
    if (String(h.estado || '').toUpperCase() === ESTADO_HALLAZGO_ACTIVO) return;
    porId.set(String(h.id || id), h);
  });
  Object.entries(activosVivo || {}).forEach(([id, h]) => {
    if (!h || typeof h !== 'object') return;
    porId.set(String(h.id || id), h);
  });
  return Array.from(porId.values());
}

/**
 * Aplica sobre la base cacheada de equipos_resumen_v1 las filas cambiadas
 * (consulta orderByChild('actualizadoEn').startAt(marca)). Devuelve la base nueva
 * y la marca máxima vista, que se usa en la siguiente consulta delta.
 */
export function aplicarDeltaResumen(base = {}, delta = {}, marcaPrevia = 0) {
  const out = { ...(base || {}) };
  let marca = Number(marcaPrevia) || 0;
  Object.entries(delta || {}).forEach(([k, v]) => {
    if (v === null || v === undefined) {
      delete out[k];
      return;
    }
    out[k] = v;
    const ts = Number(v && v.actualizadoEn) || 0;
    if (ts > marca) marca = ts;
  });
  return { base: out, marca };
}

/** Marca máxima de actualizadoEn en un mapa completo de equipos_resumen_v1. */
export function marcaMaximaResumen(mapa = {}) {
  let marca = 0;
  Object.values(mapa || {}).forEach((v) => {
    const ts = Number(v && v.actualizadoEn) || 0;
    if (ts > marca) marca = ts;
  });
  return marca;
}
