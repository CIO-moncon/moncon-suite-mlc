// ============================================================================
// historial-contador.js — Contador de historial_informes en kpis_portal_v1
// ----------------------------------------------------------------------------
// Envoltura Firebase de js/historial-contador-core.js. Altas y bajas de
// Informes OM pasan por aquí para mantener al día kpis_portal_v1/historial_informes
// ({ v, total, actualizadoEn, ultimoPorMh }) con transacciones sobre el nodo chico.
// El portal lee ese nodo en vez de bajar historial_informes completo.
// ============================================================================

import { db, ref, get, set, query, orderByChild, equalTo } from './firebase-config.js';
// runTransaction sale del mismo módulo del SDK que usa firebase-config.js (misma URL =
// misma instancia). Se importa aquí para no tocar firebase-config.js.
import { runTransaction } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import {
  registrarAltasHistorial,
  registrarBajasHistorial,
  recalcularAgregadoHistorial
} from './historial-contador-core.js?v=2026-12-26a';

const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
const NODOS = {
  nodoHistorial: COL.historialInformes || 'historial_informes',
  nodoKpis: COL.kpisPortal || 'kpis_portal_v1'
};

const storeFirebase = {
  async transaccion(ruta, fn) {
    const res = await runTransaction(ref(db, ruta), (actual) => fn(actual), { applyLocally: false });
    return { committed: Boolean(res && res.committed), valor: res && res.snapshot ? res.snapshot.val() : null };
  },
  async leer(ruta) {
    const snap = await get(ref(db, ruta));
    return snap.exists() ? snap.val() : null;
  },
  async escribir(ruta, valor) {
    await set(ref(db, ruta), valor);
  },
  async informesDeMh(mh) {
    const snap = await get(query(ref(db, NODOS.nodoHistorial), orderByChild('mh'), equalTo(mh)));
    return snap.exists() ? snap.val() : {};
  }
};

/** Alta de informes OM: graba solo llaves nuevas y suma solo esas al total. */
export function altaInformesHistorial(entradas) {
  return registrarAltasHistorial(storeFirebase, entradas, { ...NODOS, ahora: Date.now() });
}

/** Baja de informes OM: borra y resta solo los que existían. */
export function bajaInformesHistorial(llaves) {
  return registrarBajasHistorial(storeFirebase, llaves, { ...NODOS, ahora: Date.now() });
}

/** Recálculo explícito (botón de administrador en Informes OM). Lee historial_informes completo una vez. */
export function recalcularTotalHistorial() {
  return recalcularAgregadoHistorial(storeFirebase, { ...NODOS, ahora: Date.now() });
}
