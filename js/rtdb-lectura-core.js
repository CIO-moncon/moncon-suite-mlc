// @ts-check
// ============================================================================
// rtdb-lectura-core.js — Lógica pura para leer menos de Firebase RTDB
// ----------------------------------------------------------------------------
// Sin imports de red: se prueba con node --test (tests/etapa-velocidad.test.mjs).
// Lo usa js/rtdb-lectura.js (caché local + consultas acotadas).
// ============================================================================

/** Vigencia de cada lectura cacheada (ms). Catálogos casi fijos viven más. */
export const TTL_LECTURA = Object.freeze({
  activosCriticos: 6 * 60 * 60 * 1000,      // catálogo de equipos: cambia muy poco
  activosEdicion: 15 * 60 * 1000,          // módulos que editan activos (Espectros, Informes OM, Mapa): copia más fresca
  hallazgosHistorico: 6 * 60 * 60 * 1000,   // solo para conteo histórico; los activos van en vivo
  sensoresDynamox: 15 * 60 * 1000,          // inventario Dynamox leído desde Ciclos y el portal
  historialCompleto: 6 * 60 * 60 * 1000,    // historial_informes completo: solo conteo y criticidad de respaldo en el portal
  resumenCompleto: 24 * 60 * 60 * 1000,     // equipos_resumen_v1: relectura completa 1 vez al día
  portalVentanas: 10 * 60 * 1000,           // portal: ventanas de SAP e informes (antes en vivo en cada visita)
  ciclosVentanaCompleta: 6 * 60 * 60 * 1000, // ciclos_registros_v2: relectura completa de la ventana; entre medio sólo cambios
  sapVentanaCompleta: 6 * 60 * 60 * 1000,    // sap_ordenes_v2: igual que Ciclos (últimas 600 por clave)
  saludHistorial: 6 * 60 * 60 * 1000         // saludHistorial/{MH} (últimos 90 días, ~4 KB): cambia a lo más 1 vez al día
});

/**
 * Pestaña oculta más de este tiempo: se sueltan las escuchas en vivo y se reabren al volver.
 * Reabrir una escucha vuelve a bajar TODO el resultado de su consulta, mientras que una
 * escucha abierta solo recibe los cambios; por eso la pausa es larga (30 min, antes 5):
 * cambiar de app un rato en el teléfono ya no vuelve a bajar los hallazgos activos.
 */
export const PAUSA_OCULTA_MS = 30 * 60 * 1000;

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
 * historial_informes para el portal: copia local del histórico (puede tener horas)
 * más la ventana en vivo (los `limite` más recientes por `campo`). La ventana en vivo
 * siempre gana, y cuando está llena se descartan de la copia local los informes que
 * quedarían dentro de ella sin estar en el servidor (borrados o con fecha cambiada),
 * así ventanaHistorialOm() sobre el resultado devuelve exactamente la ventana en vivo.
 */
export function unirHistorialOm(historico = {}, ventanaVivo = {}, { campo = 'fechaInspeccion', limite = 0 } = {}) {
  const vivo = {};
  Object.entries(ventanaVivo || {}).forEach(([k, v]) => { if (v && typeof v === 'object') vivo[k] = v; });
  const clavesVivo = Object.keys(vivo);
  let piso = null;
  if (limite > 0 && clavesVivo.length >= limite) {
    clavesVivo.forEach((k) => {
      const f = String(vivo[k][campo] ?? '');
      if (piso === null || f < piso) piso = f;
    });
  }
  const out = {};
  Object.entries(historico || {}).forEach(([k, v]) => {
    if (!v || typeof v !== 'object' || k in vivo) return;
    if (piso !== null && String(v[campo] ?? '') >= piso) return;
    out[k] = v;
  });
  return Object.assign(out, vivo);
}

/**
 * Aplica sobre la base cacheada de equipos_resumen_v1 las filas cambiadas
 * (consulta orderByChild('actualizadoEn').startAt(marca)). Devuelve la base nueva
 * y la marca máxima vista, que se usa en la siguiente consulta delta.
 */
export function aplicarDeltaResumen(base = {}, delta = {}, marcaPrevia = 0) {
  const out = { ...base };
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

/**
 * get() compartido por clave dentro de la página: si dos módulos piden la misma copia
 * (p. ej. hallazgos.js y el puente de Terreno con rtdb_hallazgos_historico), la segunda
 * usa la descarga de la primera, esté en vuelo o recién llegada y dentro de la vigencia
 * (ttlMs), igual que si la hubiera encontrado vigente en IndexedDB. Se comparte el
 * snapshot; cada llamador arma su propio objeto con snap.val(), como con dos get()
 * separados. Un error libera la clave para que la próxima lectura vuelva a la red.
 */
export function crearLectorCompartido(getFn, ahora = () => Date.now()) {
  const lecturas = new Map();
  return function getCompartido(clave, consulta, ttlMs = 0) {
    const previa = lecturas.get(clave);
    if (previa && (previa.enVuelo || ahora() - previa.ts < (Number(ttlMs) || 0))) return previa.p;
    const e = { enVuelo: true, ts: 0, p: null };
    e.p = Promise.resolve().then(() => getFn(consulta));
    e.p.then(() => { e.enVuelo = false; e.ts = ahora(); }, () => { if (lecturas.get(clave) === e) lecturas.delete(clave); });
    lecturas.set(clave, e);
    return e.p;
  };
}
