// ============================================================================
// rtdb-sync-core.js — Reglas puras de la copia local con sincronización
// incremental (ahorro de descargas RTDB). Sin Firebase ni IndexedDB: se prueba
// en Node (tests/rtdb-sync-core.test.mjs).
// ----------------------------------------------------------------------------
// Una copia guarda { v, uid, mapa, completoEn, revisadoEn, marca }:
// - completoEn: última lectura COMPLETA del nodo (se repite cada ttlCompletoMs;
//   recoge ediciones y borrados de registros antiguos).
// - revisadoEn: última pasada incremental (solo claves o fechas nuevas).
// - marca: para nodos planos, el mayor valor del campo indexado (p. ej. fechaIso).
// La copia de otro usuario o de otra versión del formato se descarta entera.
// ============================================================================

/** Versión del formato de la copia: al cambiarla, todas las copias se descartan. */
export const VERSION_COPIA_SYNC = 1;

/** Vigencias por defecto (ms). */
export const TTL_SYNC = Object.freeze({
  incremental: 6 * 60 * 60 * 1000,      // misma vigencia que tenía la relectura completa
  completo: 7 * 24 * 60 * 60 * 1000     // lectura completa 1 vez por semana por navegador
});

const esObj = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);

/** true si la copia sirve para este usuario y esta versión del formato. */
export function copiaValida(copia, uid = '', version = VERSION_COPIA_SYNC) {
  if (!esObj(copia) || copia.v !== version || !esObj(copia.mapa)) return false;
  if ((copia.uid || '') !== (uid || '')) return false;
  return Number(copia.completoEn) > 0;
}

/**
 * Qué hacer con la copia: 'completa' (leer todo), 'incremental' (solo lo nuevo)
 * o 'ninguna' (la copia está vigente).
 */
export function planSincronizacion({ copia = null, uid = '', ahora = Date.now(), ttlMs = TTL_SYNC.incremental, ttlCompletoMs = TTL_SYNC.completo, forzar = false, version = VERSION_COPIA_SYNC } = {}) {
  if (!copiaValida(copia, uid, version)) return 'completa';
  const completoEn = Number(copia.completoEn) || 0;
  const revisadoEn = Math.max(Number(copia.revisadoEn) || 0, completoEn);
  // Reloj adelantado más de 5 min respecto a la copia: no confiar en ella.
  if (completoEn > ahora + 5 * 60 * 1000) return 'completa';
  if (ahora - completoEn >= ttlCompletoMs) return 'completa';
  if (forzar) return 'incremental';
  if (ahora - revisadoEn >= ttlMs) return 'incremental';
  return 'ninguna';
}

/** Mayor clave de un objeto de registros (orden de claves de la RTDB para textos). */
export function ultimaClave(obj) {
  if (!esObj(obj)) return '';
  let u = '';
  for (const k of Object.keys(obj)) if (k > u) u = k;
  return u;
}

/** Mayor valor de texto de `campo` entre los registros (p. ej. fechaIso ISO). */
export function marcaMaximaCampo(mapa, campo) {
  let m = '';
  if (!esObj(mapa)) return m;
  for (const v of Object.values(mapa)) {
    const x = esObj(v) ? v[campo] : undefined;
    if (typeof x === 'string' && x > m) m = x;
  }
  return m;
}

/**
 * Nodo por equipo (p. ej. moncon_mediciones_tag_v1/{MH}/{registro}): por cada MH,
 * desde qué clave pedir lo nuevo (startAfter). '' = no hay registros: pedir el MH entero.
 * `extras` agrega MH que no estaban en la copia (catálogo de activos).
 */
export function planPorEquipo(mapa, extras = []) {
  const out = {};
  const base = esObj(mapa) ? mapa : {};
  for (const mh of Object.keys(base)) out[mh] = ultimaClave(base[mh]);
  for (const mh of extras || []) {
    const k = String(mh || '');
    if (k.startsWith('MH') && !(k in out)) out[k] = '';
  }
  return out;
}

/** Une lo nuevo de cada MH a la copia sin tocar lo demás. No muta `mapa`. */
export function fusionarDeltaPorEquipo(mapa, deltas) {
  const out = { ...(esObj(mapa) ? mapa : {}) };
  for (const [mh, delta] of Object.entries(esObj(deltas) ? deltas : {})) {
    if (!esObj(delta) || !Object.keys(delta).length) continue;
    out[mh] = { ...(esObj(out[mh]) ? out[mh] : {}), ...delta };
  }
  return out;
}

/** Une registros nuevos de un nodo plano (misma clave = reemplazo). No muta `mapa`. */
export function fusionarDeltaPlano(mapa, delta) {
  if (!esObj(delta) || !Object.keys(delta).length) return esObj(mapa) ? mapa : {};
  return { ...(esObj(mapa) ? mapa : {}), ...delta };
}

/** Copia nueva tras una lectura completa. */
export function copiaCompleta(mapa, { uid = '', ahora = Date.now(), campoMarca = '', version = VERSION_COPIA_SYNC } = {}) {
  const m = esObj(mapa) ? mapa : {};
  return { v: version, uid: uid || '', mapa: m, completoEn: ahora, revisadoEn: ahora, marca: campoMarca ? marcaMaximaCampo(m, campoMarca) : '' };
}

/** Copia tras una pasada incremental (conserva completoEn). */
export function copiaIncremental(copia, mapa, { ahora = Date.now(), campoMarca = '' } = {}) {
  return { ...copia, mapa, revisadoEn: ahora, marca: campoMarca ? marcaMaximaCampo(mapa, campoMarca) : (copia.marca || '') };
}

/** Parte una lista en tandas (para no abrir cientos de consultas a la vez). */
export function enTandas(lista, n = 40) {
  const out = [];
  for (let i = 0; i < lista.length; i += n) out.push(lista.slice(i, i + n));
  return out;
}

/**
 * Una pasada de sincronización con dependencias inyectadas (el navegador pasa
 * Firebase + IndexedDB; las pruebas, dobles en memoria).
 * @param {{
 *   leerCopia: () => Promise<any>, guardarCopia: (c: any) => Promise<any>,
 *   leerCompleto: () => Promise<any>,
 *   leerDeltaEquipo?: (mh: string, desde: string) => Promise<any>,
 *   leerDeltaPlano?: (marca: string) => Promise<any>,
 *   mhsExtra?: () => Promise<string[]>|string[],
 *   avisar: (valor: any, info: any) => void,
 *   ahora?: () => number
 * }} d
 * @param {{ modo: 'equipo'|'plano', campo?: string, uid?: string, forzar?: boolean, ttlMs?: number, ttlCompletoMs?: number }} o
 */
export async function ejecutarSincronizacion(d, { modo, campo = 'fechaIso', uid = '', forzar = false, ttlMs = TTL_SYNC.incremental, ttlCompletoMs = TTL_SYNC.completo }) {
  const ahora = d.ahora || (() => Date.now());
  let copia = null;
  try { copia = await d.leerCopia(); } catch (_) { copia = null; }
  const plan = planSincronizacion({ copia, uid, ahora: ahora(), ttlMs, ttlCompletoMs, forzar });
  const campoMarca = modo === 'plano' ? campo : '';
  const guardar = (c) => { try { Promise.resolve(d.guardarCopia(c)).catch(() => {}); } catch (_) { /* sin copia local */ } };
  if (plan !== 'completa') d.avisar(copia.mapa, { fuente: 'cache', plan });
  if (plan === 'ninguna') return { plan, mapa: copia.mapa, nuevos: 0 };
  if (plan === 'completa') {
    let mapa;
    try {
      mapa = (await d.leerCompleto()) || {};
    } catch (err) {
      // Sin red y con una copia vencida del mismo usuario: se usa la copia (modo sin conexión).
      if (copiaValida(copia, uid)) { d.avisar(copia.mapa, { fuente: 'cache', plan, vencida: true }); return { plan, mapa: copia.mapa, nuevos: 0, error: err }; }
      throw err;
    }
    d.avisar(mapa, { fuente: 'red', plan });
    guardar(copiaCompleta(mapa, { uid, ahora: ahora(), campoMarca }));
    return { plan, mapa, nuevos: Object.keys(mapa).length };
  }
  let mapa;
  let nuevos = 0;
  try {
    if (modo === 'equipo') {
      let extras = [];
      try { extras = (typeof d.mhsExtra === 'function' ? await d.mhsExtra() : d.mhsExtra) || []; } catch (_) { extras = []; }
      const desde = planPorEquipo(copia.mapa, extras);
      const deltas = {};
      for (const tanda of enTandas(Object.keys(desde), 40)) {
        await Promise.all(tanda.map(async (mh) => {
          const v = await d.leerDeltaEquipo(mh, desde[mh]);
          if (esObj(v) && Object.keys(v).length) { deltas[mh] = v; nuevos += Object.keys(v).length; }
        }));
      }
      mapa = fusionarDeltaPorEquipo(copia.mapa, deltas);
    } else {
      const delta = (await d.leerDeltaPlano(copia.marca || '')) || {};
      nuevos = Object.keys(delta).length;
      mapa = copia.marca ? fusionarDeltaPlano(copia.mapa, delta) : delta;
    }
  } catch (err) {
    // Sin red: queda la copia (ya entregada) y se reintenta en la próxima carga.
    return { plan, mapa: copia.mapa, nuevos: 0, error: err };
  }
  if (nuevos) d.avisar(mapa, { fuente: 'red', plan, nuevos });
  guardar(copiaIncremental(copia, mapa, { ahora: ahora(), campoMarca }));
  return { plan, mapa, nuevos };
}
