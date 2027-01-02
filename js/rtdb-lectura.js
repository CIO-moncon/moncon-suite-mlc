// ============================================================================
// rtdb-lectura.js — Lecturas livianas de Firebase RTDB (etapa de rendimiento)
// ----------------------------------------------------------------------------
// - leerConCache(): muestra al tiro lo último guardado en IndexedDB y solo vuelve
//   a la red cuando la copia venció (stale-while-revalidate con vigencia).
// - suscribirResumenEquipos(): equipos_resumen_v1 en vivo bajando solo las filas
//   cambiadas (orderByChild('actualizadoEn') + startAt) sobre la copia local.
// - escuchar(): registra cada onValue y lo libera en pagehide (vuelve a
//   suscribirse si la página regresa desde la caché atrás/adelante).
// Solo lectura: este módulo nunca escribe en la base.
// ============================================================================

import { db, auth, ref, get, onValue, query, orderByChild, startAt, endAt } from './firebase-config.js';
// orderByKey sale del mismo módulo del SDK que usa firebase-config.js (misma URL =
// misma instancia). Se importa aquí para no tocar firebase-config.js, que no lleva ?v=
// y podría quedar viejo en caché.
import { orderByKey, startAfter } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { leerInstantanea, guardarInstantanea } from './cache-local.js?v=2026-12-22j';
import { CONFIG_PLANTA, tenantPath } from './config-planta.js?v=2026-12-30v2';
import {
  TTL_LECTURA,
  RANGO_CLAVES_MH,
  debeRevalidar,
  aplicarDeltaResumen,
  marcaMaximaResumen,
  PAUSA_OCULTA_MS,
  crearLectorCompartido
} from './rtdb-lectura-core.js?v=2027-01-01v1';
import {
  TTL_SYNC,
  ejecutarSincronizacion
} from './rtdb-sync-core.js?v=2027-01-01v1';

/** query() con solo las claves de equipo MH de un nodo por equipo (sin _ruf_rul ni internas). */
export function consultaClavesMh(ruta) {
  return query(ref(db, ruta), orderByKey(), startAt(RANGO_CLAVES_MH.desde), endAt(RANGO_CLAVES_MH.hasta));
}

export { TTL_LECTURA, RANGO_CLAVES_MH, ESTADO_HALLAZGO_ACTIVO, fusionarHallazgos, unirHistorialOm } from './rtdb-lectura-core.js?v=2027-01-01v1';

const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};

// ---------------------------------------------------------------------------
// Escuchas con liberación en pagehide (#15)
// ---------------------------------------------------------------------------
const escuchas = [];

/**
 * crear: () => unsubscribe (lo que devuelve onValue). Devuelve una función para
 * soltar la escucha a mano.
 */
export function escuchar(crear) {
  const e = { crear, unsub: null, activa: true };
  try { e.unsub = crear(); } catch (err) { console.warn('No se pudo abrir la escucha:', err); }
  escuchas.push(e);
  return () => {
    e.activa = false;
    if (typeof e.unsub === 'function') { try { e.unsub(); } catch (_) {} }
    e.unsub = null;
  };
}

/** Cantidad de escuchas abiertas (diagnóstico y pruebas en navegador). */
export function escuchasAbiertas() {
  return escuchas.filter((e) => typeof e.unsub === 'function').length;
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    escuchas.forEach((e) => {
      if (typeof e.unsub === 'function') { try { e.unsub(); } catch (_) {} }
      e.unsub = null;
    });
  });
  window.addEventListener('pageshow', (ev) => {
    if (!ev.persisted) return;
    escuchas.forEach((e) => {
      if (e.activa && !e.unsub) { try { e.unsub = e.crear(); } catch (_) {} }
    });
  });
  // Pestaña oculta más de PAUSA_OCULTA_MS: se sueltan las escuchas (Firebase deja de
  // enviar cambios) y se reabren al volver; cada onValue reabierto entrega su valor actual.
  let temporizadorPausa = null;
  let enPausa = false;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      clearTimeout(temporizadorPausa);
      temporizadorPausa = setTimeout(() => {
        enPausa = true;
        escuchas.forEach((e) => {
          if (typeof e.unsub === 'function') { try { e.unsub(); } catch (_) {} }
          e.unsub = null;
        });
      }, PAUSA_OCULTA_MS);
    } else {
      clearTimeout(temporizadorPausa);
      if (!enPausa) return;
      enPausa = false;
      escuchas.forEach((e) => {
        if (e.activa && !e.unsub) { try { e.unsub = e.crear(); } catch (_) {} }
      });
    }
  });
  window.MonconEscuchas = { abiertas: escuchasAbiertas };
}

// ---------------------------------------------------------------------------
// «Actualizar ahora»: la próxima carga ignora la vigencia de las copias locales
// ---------------------------------------------------------------------------
const MARCA_FORZAR = 'moncon_forzar_red';
let forzarRed = false;
try {
  if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(MARCA_FORZAR) === '1') {
    forzarRed = true;
    sessionStorage.removeItem(MARCA_FORZAR);
  }
} catch (_) {}

/** Recarga la página pidiendo todo fresco a Firebase (sin usar copias vigentes). */
export function actualizarAhora() {
  try { sessionStorage.setItem(MARCA_FORZAR, '1'); } catch (_) {}
  window.location.reload();
}

// ---------------------------------------------------------------------------
// Lectura única con caché local y vigencia
// ---------------------------------------------------------------------------
/**
 * @param {object} o
 * @param {string} o.clave       nombre de la copia local (compartida entre páginas)
 * @param {object} o.consulta    ref() o query() de RTDB
 * @param {number} o.ttlMs       vigencia de la copia local
 * @param {(valor, info) => void} o.alRecibir  se llama con la copia local y/o la de red
 * @param {(err) => void} [o.alError]
 */
// Lecturas en vuelo por clave compartidas (rtdb-lectura-core.js: crearLectorCompartido).
const getCompartido = crearLectorCompartido(get);

export async function leerConCache({ clave, consulta, ttlMs, alRecibir, alError }) {
  let copia = null;
  try { copia = await leerInstantanea(clave); } catch (_) { copia = null; }
  if (copia && copia.valor !== undefined && copia.valor !== null) {
    try { alRecibir(copia.valor, { fuente: 'cache', edadMs: Date.now() - copia.ts }); } catch (err) { console.warn(err); }
    if (!forzarRed && !debeRevalidar(copia.ts, ttlMs)) return copia.valor;
  }
  try {
    const snap = await getCompartido(clave, consulta, ttlMs);
    const valor = snap.val() || {};
    alRecibir(valor, { fuente: 'red', edadMs: 0 });
    guardarInstantanea(clave, valor).catch(() => {});
    return valor;
  } catch (err) {
    if (typeof alError === 'function') alError(err);
    return copia ? copia.valor : null;
  }
}

// ---------------------------------------------------------------------------
// equipos_resumen_v1 con delta por actualizadoEn (una sola escucha por página)
// ---------------------------------------------------------------------------
const PATH_RESUMEN = tenantPath(COL.equiposResumen || 'equipos_resumen_v1');
const CLAVE_RESUMEN = 'rtdb_equipos_resumen_v1';
const oyentesResumen = new Set();
let resumenActual = null;
let resumenIniciado = false;

function emitirResumen(info) {
  oyentesResumen.forEach((fn) => { try { fn(resumenActual || {}, info); } catch (err) { console.warn(err); } });
}

async function iniciarResumen() {
  let base = null;
  let marca = 0;
  let marcaLectura = 0;
  try {
    const copia = await leerInstantanea(CLAVE_RESUMEN);
    if (copia && copia.valor && copia.valor.mapa) {
      base = copia.valor.mapa;
      marca = Number(copia.valor.marca) || 0;
      marcaLectura = Number(copia.ts) || 0;
      resumenActual = base;
      emitirResumen({ fuente: 'cache' });
    }
  } catch (_) {}

  if (!base || forzarRed || debeRevalidar(marcaLectura, TTL_LECTURA.resumenCompleto) || marca <= 0) {
    try {
      const snap = await get(ref(db, PATH_RESUMEN));
      base = snap.val() || {};
      marca = marcaMaximaResumen(base);
      resumenActual = base;
      emitirResumen({ fuente: 'red' });
      guardarInstantanea(CLAVE_RESUMEN, { mapa: base, marca }).catch(() => {});
    } catch (err) {
      console.warn('No se pudo leer equipos_resumen_v1:', err);
      if (!base) return;
    }
  }

  // En vivo: solo filas con actualizadoEn >= marca (las que cambian desde ahora).
  const qDelta = query(ref(db, PATH_RESUMEN), orderByChild('actualizadoEn'), startAt(marca || 0));
  escuchar(() => onValue(qDelta, (snap) => {
    const delta = snap.val() || {};
    if (!Object.keys(delta).length) return;
    const r = aplicarDeltaResumen(resumenActual || {}, delta, marca);
    resumenActual = r.base;
    marca = Math.max(marca, r.marca);
    emitirResumen({ fuente: 'delta' });
    guardarInstantanea(CLAVE_RESUMEN, { mapa: resumenActual, marca }).catch(() => {});
  }, () => {}));
}

/** cb(mapaResumen, { fuente }) se llama con la copia local, la lectura completa y cada cambio. */
export function suscribirResumenEquipos(cb) {
  oyentesResumen.add(cb);
  if (resumenActual) { try { cb(resumenActual, { fuente: 'memoria' }); } catch (_) {} }
  if (!resumenIniciado) {
    resumenIniciado = true;
    iniciarResumen();
  }
  return () => oyentesResumen.delete(cb);
}

// ---------------------------------------------------------------------------
// kpis_portal_v1 (una sola escucha compartida por página)
// ---------------------------------------------------------------------------
const PATH_KPIS_PORTAL = tenantPath(COL.kpisPortal || 'kpis_portal_v1');
const oyentesKpisPortal = new Set();
const erroresKpisPortal = new Set();
let kpisPortalActual = undefined;
let kpisPortalIniciado = false;

function iniciarKpisPortal() {
  escuchar(() => onValue(ref(db, PATH_KPIS_PORTAL), (snap) => {
    kpisPortalActual = snap.val();
    oyentesKpisPortal.forEach((fn) => {
      try { fn(kpisPortalActual); } catch (err) { console.warn(err); }
    });
  }, (err) => {
    erroresKpisPortal.forEach((fn) => {
      try { fn(err); } catch (_) {}
    });
  }));
}

/** cb(valor) comparte una única escucha RTDB sobre kpis_portal_v1. */
export function suscribirKpisPortal(cb, alError) {
  if (typeof cb === 'function') oyentesKpisPortal.add(cb);
  if (typeof alError === 'function') erroresKpisPortal.add(alError);
  if (kpisPortalActual !== undefined && typeof cb === 'function') {
    try { cb(kpisPortalActual); } catch (err) { console.warn(err); }
  }
  if (!kpisPortalIniciado) {
    kpisPortalIniciado = true;
    iniciarKpisPortal();
  }
  return () => {
    if (typeof cb === 'function') oyentesKpisPortal.delete(cb);
    if (typeof alError === 'function') erroresKpisPortal.delete(alError);
  };
}

// ---------------------------------------------------------------------------
// Ventana con delta por actualizadoEn (Ciclos): copia local + sólo lo cambiado
// ---------------------------------------------------------------------------
/** Margen bajo la hora de lectura para la marca del delta (relojes de otros equipos). */
const MARGEN_MARCA_MS = 10 * 60 * 1000;

/**
 * Muestra al tiro la copia local de la ventana; relee la ventana completa sólo si
 * venció (ttlCompletoMs), si no hay copia o si se pidió «Actualizar». Luego escucha
 * en vivo sólo los registros con actualizadoEn >= marca y los mezcla sobre la copia.
 * Los borrados se reflejan en la próxima relectura completa.
 * Requiere ".indexOn": ["actualizadoEn"] publicado en el nodo.
 *
 * @param {object} o
 * @param {string} o.clave            copia local (compartida entre páginas)
 * @param {string} o.ruta             nodo RTDB
 * @param {object} o.consultaCompleta la misma consulta de ventana que se usaba en vivo
 * @param {(mapa) => object} o.ventana  replica la ventana en memoria (filtro + límite)
 * @param {number} o.ttlCompletoMs
 * @param {(mapa, info) => void} o.alRecibir
 * @param {(err) => void} [o.alError]
 */
export async function suscribirVentanaDelta({ clave, ruta, consultaCompleta, ventana, ttlCompletoMs, alRecibir, alError }) {
  const recortar = (m) => { try { return ventana(m || {}) || {}; } catch (_) { return m || {}; } };
  let mapa = null;
  let marca = 0;
  let tsCopia = 0;
  const emitir = (fuente) => { try { alRecibir(mapa || {}, { fuente }); } catch (err) { console.warn(err); } };

  try {
    const copia = await leerInstantanea(clave);
    if (copia && copia.valor && copia.valor.mapa) {
      mapa = recortar(copia.valor.mapa);
      marca = Number(copia.valor.marca) || 0;
      tsCopia = Number(copia.ts) || 0;
      emitir('cache');
    }
  } catch (_) {}

  if (!mapa || forzarRed || marca <= 0 || debeRevalidar(tsCopia, ttlCompletoMs)) {
    try {
      const ahora = Date.now();
      const snap = await get(consultaCompleta);
      mapa = snap.val() || {};
      marca = Math.max(marcaMaximaResumen(mapa), ahora - MARGEN_MARCA_MS);
      emitir('red');
      guardarInstantanea(clave, { mapa, marca }).catch(() => {});
    } catch (err) {
      if (typeof alError === 'function') alError(err);
      if (!mapa) return;
    }
  }

  const qDelta = query(ref(db, ruta), orderByChild('actualizadoEn'), startAt(marca));
  escuchar(() => onValue(qDelta, (snap) => {
    const delta = snap.val() || {};
    if (!Object.keys(delta).length) return;
    const r = aplicarDeltaResumen(mapa || {}, delta, marca);
    mapa = recortar(r.base);
    marca = Math.max(marca, r.marca);
    emitir('delta');
    guardarInstantanea(clave, { mapa, marca }).catch(() => {});
  }, (err) => { if (typeof alError === 'function') alError(err); }));
}

// ---------------------------------------------------------------------------
// activos_criticos para módulos que también escriben ahí (Espectros IA,
// Informes OM, Mapa de Planta): copia local de 15 min en vez de escucha del
// nodo completo. Tras guardar, refrescarActivo(mh) relee solo ese equipo.
// ---------------------------------------------------------------------------
const copiasActivos = new Map();

function emitirActivos(e, info) {
  e.oyentes.forEach((fn) => { try { fn(e.raw || {}, info); } catch (err) { console.warn(err); } });
}

/** alRecibir(mapaActivos, { fuente }) con la copia local, la de red y cada refresco propio. Devuelve cómo dejar de escuchar. */
export function escucharActivosCriticos(ruta, alRecibir, alError) {
  let e = copiasActivos.get(ruta);
  if (!e) {
    e = { raw: null, oyentes: new Set() };
    copiasActivos.set(ruta, e);
    e.oyentes.add(alRecibir);
    leerConCache({
      clave: `rtdb_${ruta}`,
      consulta: ref(db, ruta),
      ttlMs: TTL_LECTURA.activosEdicion,
      alRecibir: (val, info) => { e.raw = val || {}; emitirActivos(e, info); },
      alError
    });
    return () => e.oyentes.delete(alRecibir);
  }
  e.oyentes.add(alRecibir);
  if (e.raw) alRecibir(e.raw, { fuente: 'cache' });
  return () => e.oyentes.delete(alRecibir);
}

/** Relee un equipo después de escribirlo y avisa a la página (una lectura chica). */
export async function refrescarActivo(ruta, mh) {
  const e = copiasActivos.get(ruta);
  if (!e || !mh) return;
  try {
    const snap = await get(ref(db, `${ruta}/${mh}`));
    const v = snap.val();
    const raw = { ...e.raw };
    if (v === null || v === undefined) delete raw[mh]; else raw[mh] = v;
    e.raw = raw;
    emitirActivos(e, { fuente: 'propio' });
    guardarInstantanea(`rtdb_${ruta}`, raw).catch(() => {});
  } catch (err) {
    console.warn('No se pudo refrescar el activo', mh, err);
  }
}

// ---------------------------------------------------------------------------
// Copia local con sincronización incremental (ahorro de descargas RTDB)
// ---------------------------------------------------------------------------
// Historiales grandes que solo crecen: la primera vez (y 1 vez por semana) se leen
// completos; entre medio solo se piden las claves o fechas nuevas. La copia lleva el
// uid y la versión del formato (rtdb-sync-core.js): la de otro usuario no se usa.
// Si IndexedDB falla (modo privado), cache-local.js guarda en memoria y todo sigue
// igual que antes (lectura completa en cada carga).
const syncEnVuelo = new Map();
const uidActual = () => { try { return (auth && auth.currentUser && auth.currentUser.uid) || ''; } catch (_) { return ''; } };

async function leerCopiaSync(clave) {
  try { const c = await leerInstantanea(clave); return c ? c.valor : null; } catch (_) { return null; }
}

/**
 * Nodo por equipo ({MH}/{clave de registro}), p. ej. moncon_mediciones_tag_v1.
 * Incremental: por cada MH, solo las claves posteriores a la última que hay en la copia
 * (las llaves IMP_{MH}_{fecha}_… ordenan por fecha). Ediciones y borrados de registros
 * ya copiados llegan con la lectura completa semanal.
 * @param {{ clave: string, ruta: string, ttlMs?: number, ttlCompletoMs?: number, mhsExtra?: () => Promise<string[]>|string[], alRecibir: (valor: object, info: object) => void, alError?: (err: any) => void }} o
 */
export function sincronizarPorEquipo(o) {
  return sincronizarCopia({ ...o, modo: 'equipo' });
}

/**
 * Nodo plano con un campo de fecha indexado (.indexOn), p. ej. dynamox_lecturas_v2 / fechaIso.
 * Incremental: orderByChild(campo).startAt(marca): los registros del último día se vuelven
 * a pedir (pueden haberse reimportado) y los nuevos se agregan.
 */
export function sincronizarPlano(o) {
  return sincronizarCopia({ ...o, modo: 'plano' });
}

function sincronizarCopia(o) {
  const previa = syncEnVuelo.get(o.clave);
  if (previa) return previa.then((v) => { try { o.alRecibir(v || {}, { fuente: 'memoria' }); } catch (e) { console.warn(e); } return v; });
  const p = ejecutarSync(o).finally(() => { setTimeout(() => syncEnVuelo.delete(o.clave), 0); });
  syncEnVuelo.set(o.clave, p);
  return p;
}

async function ejecutarSync({ modo, clave, ruta, campo = 'fechaIso', ttlMs = TTL_SYNC.incremental, ttlCompletoMs = TTL_SYNC.completo, mhsExtra, alRecibir, alError }) {
  const avisar = (v, info) => { try { alRecibir(v, info); } catch (e) { console.warn(e); } };
  try {
    const r = await ejecutarSincronizacion({
      leerCopia: () => leerCopiaSync(clave),
      guardarCopia: (c) => guardarInstantanea(clave, c),
      leerCompleto: async () => (await get(modo === 'equipo' ? consultaClavesMh(ruta) : ref(db, ruta))).val() || {},
      leerDeltaEquipo: async (mh, desde) => {
        const r0 = ref(db, `${ruta}/${mh}`);
        return (await get(desde ? query(r0, orderByKey(), startAfter(desde)) : r0)).val();
      },
      leerDeltaPlano: async (marca) => (await get(marca ? query(ref(db, ruta), orderByChild(campo), startAt(marca)) : ref(db, ruta))).val() || {},
      mhsExtra,
      avisar
    }, { modo, campo, uid: uidActual(), forzar: forzarRed, ttlMs, ttlCompletoMs });
    if (r.error && typeof alError === 'function') alError(r.error);
    return r.mapa;
  } catch (err) {
    if (typeof alError === 'function') alError(err);
    return null;
  }
}
