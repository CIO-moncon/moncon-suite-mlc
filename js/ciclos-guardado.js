// ============================================================================
// ciclos-guardado.js — Qué filas de Ciclos hay que escribir (#14)
// ----------------------------------------------------------------------------
// Lógica pura (sin Firebase): se prueba con node --test.
// saveRecords() de ciclos.js ya no reescribe el arreglo completo con set():
// arma un update() multiruta sobre ciclos_registros_v2 (y su huella en
// ciclos_huellas_v2) solo con las filas nuevas o cuya huella cambió.
// Nunca borra filas: lo que no viene en la lista queda como está.
// ============================================================================

import { llaveCiclos, calcularHuellaRegistro } from './import-incremental-core.js?v=2026-12-26ax';

/** Registro sin los campos de control (llave, huella, actualizadoEn) que no entran a la huella. */
export function registroSinControl(rec = {}) {
  const out = { ...(rec || {}) };
  delete out.llave;
  delete out.huella;
  delete out.actualizadoEn;
  return out;
}

/** Mapa llave → huella desde un snapshot de ciclos_registros_v2 ({ llave: { ..., huella } }). */
export function huellasDesdeSnapshot(dataV2 = {}) {
  const m = new Map();
  Object.entries(dataV2 || {}).forEach(([k, v]) => {
    if (v && typeof v === 'object' && v.huella) m.set(k, String(v.huella));
  });
  return m;
}

/**
 * @param {object[]} registros         filas de Ciclos (en memoria)
 * @param {Map<string,string>} huellas llave → huella conocida en RTDB
 * @param {object} o
 * @param {string} o.nodoRegistros     p. ej. 'ciclos_registros_v2'
 * @param {string} o.nodoHuellas       p. ej. 'ciclos_huellas_v2'
 * @param {number} [o.ahora]
 * @returns {Promise<{ patch: object, nuevas: number, cambiadas: number, iguales: number, huellas: Map }>}
 */
export async function construirPatchRegistrosCiclos(registros = [], huellas = new Map(), { nodoRegistros, nodoHuellas, ahora = Date.now() } = {}) {
  const patch = {};
  const vistas = new Set();
  let nuevas = 0;
  let cambiadas = 0;
  let iguales = 0;
  for (const rec of registros || []) {
    if (!rec || typeof rec !== 'object') continue;
    const base = registroSinControl(rec);
    const llave = rec.llave || llaveCiclos(base);
    if (!llave || vistas.has(llave)) continue; // la primera fila de cada llave manda
    vistas.add(llave);
    const huella = await calcularHuellaRegistro(base);
    const previa = huellas.get(llave);
    if (previa === huella) { iguales += 1; continue; }
    if (previa === undefined) nuevas += 1; else cambiadas += 1;
    patch[`${nodoRegistros}/${llave}`] = { ...base, llave, huella, actualizadoEn: ahora };
    patch[`${nodoHuellas}/${llave}`] = huella;
  }
  const out = new Map(huellas);
  Object.entries(patch).forEach(([ruta, v]) => {
    if (ruta.startsWith(`${nodoHuellas}/`)) out.set(ruta.slice(nodoHuellas.length + 1), v);
  });
  return { patch, nuevas, cambiadas, iguales, huellas: out };
}
