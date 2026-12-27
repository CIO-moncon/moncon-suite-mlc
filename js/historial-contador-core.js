// @ts-check
// ============================================================================
// historial-contador-core.js — Total de historial_informes sin bajar el nodo
// ----------------------------------------------------------------------------
// El portal necesitaba el historial completo solo para (1) contar los informes
// y (2) la criticidad del último informe de cada equipo (respaldo cuando el
// activo no trae criticidad propia). Ambos datos viven ahora en un nodo chico:
//
//   kpis_portal_v1/historial_informes = {
//     v: 1,
//     total: <número de informes>,
//     actualizadoEn: <ms>,
//     recalculadoEn: <ms, último recálculo completo>,
//     ultimoPorMh: { MH1234: { c: criticidadGlobal, f: fechaInspeccion, t: timestamp, k: llave } }
//   }
//
// - Altas: solo llaves realmente nuevas (transacción "crear si no existe" sobre
//   el informe); nunca se sobrescribe uno existente. Reimportar no cambia el total.
// - Bajas: solo cuentan las llaves que existían en el servidor.
// - Si el nodo no existe o no es válido, el contador NO lo inventa (no parte de
//   0): el portal recurre una vez a la lectura completa y un administrador
//   recalcula desde Informes OM.
// Sin imports de red: se prueba con node --test (tests/historial-contador.test.mjs).
// ============================================================================

export const VERSION_AGREGADO_HISTORIAL = 1;
export const SUBNODO_AGREGADO_HISTORIAL = 'historial_informes';

const RE_MH = /^MH\d{3,6}[A-Z]?$/;

/** Llave de equipo para ultimoPorMh (misma normalización que el portal: trim + mayúsculas). */
export function llaveMhAgregado(raw) {
  const s = String(raw == null ? '' : raw).trim().toUpperCase();
  return RE_MH.test(s) ? s : '';
}

/** true si el valor sirve como total del contador. */
export function esTotalValido(n) {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0;
}

/** true si el nodo agregado se puede usar en lugar del historial completo. */
export function agregadoHistorialValido(nodo) {
  if (!nodo || typeof nodo !== 'object') return false;
  if (Number(nodo.v) !== VERSION_AGREGADO_HISTORIAL) return false;
  if (!esTotalValido(nodo.total)) return false;
  if (nodo.ultimoPorMh !== undefined && nodo.ultimoPorMh !== null && typeof nodo.ultimoPorMh !== 'object') return false;
  return true;
}

/**
 * Orden "más reciente primero" del portal (index.html, criticidad de respaldo):
 * fechaInspeccion descendente y, a igual fecha, timestamp descendente.
 */
export function compararInformesRecientes(a, b) {
  const fa = String((a && a.fechaInspeccion) || '');
  const fb = String((b && b.fechaInspeccion) || '');
  if (fa !== fb) return fb.localeCompare(fa);
  return Number((b && b.timestamp) || 0) - Number((a && a.timestamp) || 0);
}

/** Resumen compacto de un informe para ultimoPorMh. */
export function resumenInforme(llave, informe = {}) {
  const c = informe.criticidadGlobal;
  return {
    c: c === undefined || c === null ? '' : String(c),
    f: String(informe.fechaInspeccion || ''),
    t: Number(informe.timestamp || 0),
    k: String(llave)
  };
}

/** Resumen compacto → forma de informe que entiende compararInformesRecientes. */
export function informeDesdeResumen(r) {
  if (!r || typeof r !== 'object') return null;
  return { criticidadGlobal: r.c, fechaInspeccion: r.f, timestamp: r.t, id: r.k };
}

/** true si el resumen `nuevo` es más reciente que `actual` (a igualdad gana el actual). */
export function esMasReciente(nuevo, actual) {
  if (!actual || typeof actual !== 'object') return true;
  return compararInformesRecientes(informeDesdeResumen(nuevo), informeDesdeResumen(actual)) < 0;
}

/** Último informe (resumen) de un mapa {llave: informe} para cada equipo MH. */
export function ultimosPorMh(historial = {}) {
  const out = {};
  Object.entries(historial || {}).forEach(([llave, rep]) => {
    if (!rep || typeof rep !== 'object') return;
    const mh = llaveMhAgregado(rep.mh);
    if (!mh) return;
    const r = resumenInforme(llave, rep);
    if (esMasReciente(r, out[mh])) out[mh] = r;
  });
  return out;
}

/** Recálculo completo del nodo agregado desde historial_informes. */
export function construirAgregadoHistorial(historial = {}, { ahora = Date.now() } = {}) {
  let total = 0;
  Object.values(historial || {}).forEach((rep) => { if (rep && typeof rep === 'object') total += 1; });
  const ts = Number(ahora) || Date.now();
  return {
    v: VERSION_AGREGADO_HISTORIAL,
    total,
    actualizadoEn: ts,
    recalculadoEn: ts,
    ultimoPorMh: ultimosPorMh(historial)
  };
}

/** Updater de transacción del total: si no es válido se deja tal cual (no se inventa). */
export function sumarAlTotal(actual, delta) {
  if (!esTotalValido(actual)) return actual === undefined ? null : actual;
  return Math.max(0, actual + Number(delta || 0));
}

/** Llaves candidatas que no están en `existentes` (sin repetir ni vacías). */
export function llavesRealmenteNuevas(candidatas = [], existentes = []) {
  const ya = existentes instanceof Set ? existentes : new Set(existentes || []);
  const vistas = new Set();
  const out = [];
  (candidatas || []).forEach((k) => {
    const llave = String(k == null ? '' : k);
    if (!llave || ya.has(llave) || vistas.has(llave)) return;
    vistas.add(llave);
    out.push(llave);
  });
  return out;
}

/**
 * Criticidad de respaldo de un equipo: el más reciente entre los informes de la
 * ventana en vivo y el resumen guardado en el agregado. Con `agregado` nulo se
 * comporta igual que antes sobre el mapa que se le pase (historial completo).
 * Devuelve el informe ganador o null.
 */
export function ultimoInformeDeMh(mh, { informes = {}, agregado = null } = {}) {
  const clave = String(mh || '').trim().toUpperCase();
  const lista = Object.values(informes || {})
    .filter((r) => r && String(r.mh || '').trim().toUpperCase() === clave);
  const res = agregado && agregado.ultimoPorMh ? agregado.ultimoPorMh[clave] : null;
  const desdeAgregado = informeDesdeResumen(res);
  if (desdeAgregado) lista.push(desdeAgregado);
  if (!lista.length) return null;
  lista.sort(compararInformesRecientes);
  return lista[0];
}

/** Total de informes que muestra el portal. */
export function totalInformesPortal({ agregado = null, informes = {} } = {}) {
  if (agregadoHistorialValido(agregado)) return agregado.total;
  return Object.keys(informes || {}).length;
}

// ----------------------------------------------------------------------------
// Operaciones sobre un "store" inyectable (Firebase en el navegador, memoria en
// las pruebas). El store expone:
//   transaccion(ruta, fn) → { committed, valor }   (fn puede devolver undefined = abortar)
//   leer(ruta) → valor | null
//   escribir(ruta, valor)
//   informesDeMh(mhOriginal) → { llave: informe }   (consulta indexada por "mh")
// ----------------------------------------------------------------------------

function rutas(nodoHistorial, nodoKpis) {
  const agg = `${nodoKpis}/${SUBNODO_AGREGADO_HISTORIAL}`;
  return { agg, total: `${agg}/total`, ultimo: (mh) => `${agg}/ultimoPorMh/${mh}` };
}

async function ajustarTotal(store, r, delta, ahora) {
  if (!delta) return null;
  const res = await store.transaccion(r.total, (actual) => sumarAlTotal(actual, delta));
  if (res && res.committed && esTotalValido(res.valor)) {
    await store.escribir(`${r.agg}/actualizadoEn`, ahora);
    return res.valor;
  }
  return null;
}

/**
 * Alta de informes: graba SOLO las llaves que no existen (transacción "crear si
 * no existe": nunca sobrescribe) y suma al total exactamente las grabadas.
 * entradas: [{ llave, informe }]
 */
export async function registrarAltasHistorial(store, entradas = [], { nodoHistorial = 'historial_informes', nodoKpis = 'kpis_portal_v1', ahora = Date.now() } = {}) {
  const r = rutas(nodoHistorial, nodoKpis);
  const unicas = new Map();
  (entradas || []).forEach((e) => {
    if (e && e.llave && e.informe && typeof e.informe === 'object' && !unicas.has(String(e.llave))) unicas.set(String(e.llave), e.informe);
  });
  const nuevas = [];
  const omitidas = [];
  for (const [llave, informe] of unicas) {
    const res = await store.transaccion(`${nodoHistorial}/${llave}`, (actual) => (actual === null || actual === undefined ? informe : undefined));
    if (res && res.committed) nuevas.push(llave);
    else omitidas.push(llave);
  }
  const total = await ajustarTotal(store, r, nuevas.length, ahora);
  for (const llave of nuevas) {
    const informe = unicas.get(llave);
    const mh = llaveMhAgregado(informe.mh);
    if (!mh) continue;
    const resumen = resumenInforme(llave, informe);
    await store.transaccion(r.ultimo(mh), (actual) => (esMasReciente(resumen, actual) ? resumen : actual));
  }
  return { nuevas, omitidas, total };
}

/**
 * Baja de informes: borra cada llave y resta solo las que existían en el
 * servidor. Si el informe borrado era el último de su equipo, recalcula ese
 * equipo con la consulta indexada por "mh" (no baja el historial completo).
 */
export async function registrarBajasHistorial(store, llaves = [], { nodoHistorial = 'historial_informes', nodoKpis = 'kpis_portal_v1', ahora = Date.now() } = {}) {
  const r = rutas(nodoHistorial, nodoKpis);
  const borradas = [];
  const mhsAfectados = new Map();
  for (const llave of llavesRealmenteNuevas(llaves)) {
    /** @type {any} lo asigna la transacción */
    let previo = null;
    const res = await store.transaccion(`${nodoHistorial}/${llave}`, (actual) => { previo = actual; return null; });
    if (res && res.committed && previo && typeof previo === 'object') {
      borradas.push(llave);
      const mh = llaveMhAgregado(previo.mh);
      if (mh) mhsAfectados.set(mh, previo.mh);
    }
  }
  const total = await ajustarTotal(store, r, -borradas.length, ahora);
  const borradasSet = new Set(borradas);
  for (const [mh, mhOriginal] of mhsAfectados) {
    const actual = await store.leer(r.ultimo(mh));
    if (!actual || !borradasSet.has(String(actual.k))) continue;
    const restantes = (await store.informesDeMh(mhOriginal)) || {};
    const nuevo = ultimosPorMh(restantes)[mh] || null;
    await store.escribir(r.ultimo(mh), nuevo);
  }
  return { borradas, total };
}

/** Recálculo explícito (solo administradores): lee el historial completo una vez y corrige el nodo. */
export async function recalcularAgregadoHistorial(store, { nodoHistorial = 'historial_informes', nodoKpis = 'kpis_portal_v1', ahora = Date.now() } = {}) {
  const r = rutas(nodoHistorial, nodoKpis);
  const historial = (await store.leer(nodoHistorial)) || {};
  const agregado = construirAgregadoHistorial(historial, { ahora });
  await store.escribir(r.agg, agregado);
  return agregado;
}
