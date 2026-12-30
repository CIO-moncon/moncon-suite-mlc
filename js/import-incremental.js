// ============================================================================
// import-incremental.js — Motor de importación incremental RTDB (FASE 1B)
// ----------------------------------------------------------------------------
// - Parsea Excel en Web Worker (SheetJS CE, Apache 2.0).
// - Deduplica archivos por SHA-256 contra `importaciones/`.
// - Descarga solo el índice `*_huellas_v2`; las llaves nuevas se suben
//   completas y en las existentes solo los campos que cambiaron (un vacío
//   nunca borra), con `update()` multiruta en lotes de máximo 500.
// - Guarda bitácora en `importaciones/{id}` con estado anterior para Deshacer.
// - Actualiza `equipos_resumen_v1/{mh}` solo para los equipos afectados.
// ============================================================================

import {
  db,
  auth,
  ref,
  get,
  update,
  query,
  orderByChild,
  equalTo,
  startAt,
  endAt,
  limitToLast
} from './firebase-config.js';
// orderByKey/limitToFirst no los reexporta firebase-config.js; mismo SDK 10.12.0 (como rtdb-lectura.js).
import { orderByKey, limitToFirst } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import { clavesDelNodo } from './archivos-subidos.js?v=2026-12-30v1';
import { ensureXLSX } from './vendor-loader.js?v=2026-12-30v1';
import { pasarLibroFecha1904A1900 } from './fechas-excel.js?v=2026-12-26by';
import {
  sanearLlaveRtdb,
  normalizarTextoLlave,
  normalizarMhLlave,
  normalizarFechaIso,
  calcularSha256Hex,
  calcularHuellaRegistro,
  llaveCiclos,
  llaveSap,
  llaveDynamox,
  llaveAceite,
  compararRegistrosIncrementales,
  descartarLlavesExistentes,
  resolverLlavesAlternativas,
  rutasSoloNuevas,
  camposCambiados,
  cambiosDeCandidata,
  rutasCambios,
  rutasHuellasRefrescar,
  textoResumenImportacion,
  hashCortoDeterminista,
  llaveMedicionTag,
  fusionarResumenEquipo,
  partirEnLotes,
  planLecturaLlaves,
  construirResumenEquipoPatch
} from './import-incremental-core.js?v=2026-12-28c';

export {
  sanearLlaveRtdb,
  normalizarTextoLlave,
  normalizarMhLlave,
  normalizarFechaIso,
  calcularSha256Hex,
  calcularHuellaRegistro,
  llaveCiclos,
  llaveSap,
  llaveDynamox,
  llaveAceite,
  compararRegistrosIncrementales,
  descartarLlavesExistentes,
  rutasSoloNuevas,
  camposCambiados,
  cambiosDeCandidata,
  rutasCambios,
  rutasHuellasRefrescar,
  textoResumenImportacion,
  hashCortoDeterminista,
  llaveMedicionTag,
  fusionarResumenEquipo,
  partirEnLotes,
  construirResumenEquipoPatch
};

const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
const NODE_IMPORTACIONES = COL.importaciones || 'importaciones';
const NODE_RESUMEN = COL.equiposResumen || 'equipos_resumen_v1';
const NODE_KPIS_PORTAL = COL.kpisPortal || 'kpis_portal_v1';
const NODE_HEATMAP_8SEM = COL.heatmap8Sem || 'heatmap_8sem_v1';

let workerSeq = 0;
const LIMITE_WORKER_MS = 120000;
const RESPALDO_WORKER_MS = 25000;
const WORKER_EXCEL_URL = './js/workers/excel-import.worker.js?v=2026-12-28a';

async function leerExcelEnHiloPrincipal(buffer, { cellDates = false, raw = true } = {}) {
  const XLSX = await ensureXLSX();
  const archivoSha256 = await calcularSha256Hex(buffer);
  const workbook = XLSX.read(new Uint8Array(buffer), {
    type: 'array',
    cellDates: Boolean(cellDates),
    raw: Boolean(raw),
    cellNF: true,
    cellFormula: false,
    cellStyles: false,
    cellHTML: false
  });
  pasarLibroFecha1904A1900(workbook, XLSX);
  const sheets = {};
  for (const name of workbook.SheetNames) {
    sheets[name] = XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: '', raw: Boolean(raw) });
  }
  return {
    archivoSha256,
    sheetNames: workbook.SheetNames,
    sheets
  };
}

export function parsearExcelEnWorker(file, { cellDates = false, raw = true } = {}) {
  avisarFaseImport('paso', { texto: `Leyendo hojas de «${file && file.name ? file.name : 'Excel'}»…`, fraccion: 0.18 });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.onload = () => {
      const bufferOrig = reader.result;
      let terminado = false;
      let worker = null;
      let reloj = null;
      let relojRespaldo = null;
      const limpiar = () => {
        clearTimeout(reloj);
        clearTimeout(relojRespaldo);
        if (worker) { try { worker.terminate(); } catch (_) { /* nada */ } worker = null; }
      };
      const usarRespaldo = (motivo) => {
        if (terminado) return;
        terminado = true;
        limpiar();
        console.warn('[import-incremental] Worker de Excel no disponible, usando hilo principal:', motivo);
        avisarFaseImport('paso', { texto: `Leyendo «${file && file.name ? file.name : 'Excel'}» (modo compatible)…`, fraccion: 0.22 });
        leerExcelEnHiloPrincipal(bufferOrig, { cellDates, raw }).then(resolve, reject);
      };
      if (typeof Worker === 'undefined') {
        usarRespaldo('Web Workers no soportados');
        return;
      }
      try {
        worker = new Worker(WORKER_EXCEL_URL);
      } catch (err) {
        usarRespaldo(err && err.message || 'error creando worker');
        return;
      }
      // Tiempo límite: si SheetJS no carga desde el CDN dentro del worker, la promesa no queda colgada.
      reloj = setTimeout(() => {
        if (terminado) return;
        terminado = true;
        limpiar();
        reject(new Error('La lectura del Excel tardó demasiado (más de 2 minutos). Revisa tu conexión e inténtalo de nuevo.'));
      }, LIMITE_WORKER_MS);
      // Si el worker no responde en 25 s, se lee en hilo principal con ensureXLSX().
      relojRespaldo = setTimeout(() => usarRespaldo('tiempo de espera en worker'), RESPALDO_WORKER_MS);
      const id = ++workerSeq;
      worker.onmessage = (ev) => {
        if (terminado) return;
        const data = ev.data || {};
        if (!data.ok) {
          usarRespaldo(data.error || 'Error en web worker');
          return;
        }
        terminado = true;
        limpiar();
        resolve({
          archivoSha256: data.archivoSha256,
          sheetNames: data.sheetNames || [],
          sheets: data.sheets || {}
        });
      };
      worker.onerror = (err) => {
        usarRespaldo(err && err.message || 'Fallo en web worker de Excel');
      };
      try {
        const copia = bufferOrig.slice(0);
        worker.postMessage({ id, buffer: copia, cellDates, raw }, [copia]);
      } catch (err) {
        usarRespaldo(err && err.message || 'no se pudo enviar archivo al worker');
      }
    };
    reader.readAsArrayBuffer(file);
  });
}

export async function verificarArchivoDuplicado(archivoSha256, modulo, { timeoutMs = 15000 } = {}) {
  if (!archivoSha256) return null;
  avisarFaseImport('paso', { texto: 'Verificando si el archivo ya fue importado…', fraccion: 0.30 });
  const q = query(ref(db, NODE_IMPORTACIONES), orderByChild('archivoSha256'), equalTo(archivoSha256));
  let timer = null;
  try {
    const snap = await Promise.race([
      get(q),
      new Promise((_, rej) => {
        timer = setTimeout(() => rej(new Error('Tiempo agotado verificando duplicado')), timeoutMs);
      })
    ]);
    if (!snap || !snap.exists()) return null;
    const val = snap.val() || {};
    const match = Object.values(val).find((item) => item && !item.deshecha && (!modulo || item.modulo === modulo));
    return match || null;
  } catch (err) {
    console.warn('[import-incremental] No se pudo verificar duplicado por SHA-256; se continúa por llave:', err && err.message || err);
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function descargarHuellas(nodoHuellas) {
  const snap = await get(ref(db, nodoHuellas));
  return snap.exists() ? (snap.val() || {}) : {};
}

/**
 * Llaves (de la lista dada) que YA existen en `nodo`. Para listas grandes usa
 * una sola consulta REST `?shallow=true` (clavesDelNodo); si falla o son pocas,
 * agrupa por rango y/o consulta por llave. Nunca baja el nodo completo.
 */
export async function llavesExistentesEnNodo(nodo, llaves = [], concurrencia = 40, { clavesPrecargadas = null } = {}) {
  const existentes = new Set();
  if (!llaves || !llaves.length) return existentes;
  if (clavesPrecargadas instanceof Set) {
    llaves.forEach((k) => { if (k && clavesPrecargadas.has(k)) existentes.add(k); });
    return existentes;
  }
  if (llaves.length > 40) {
    try {
      const todas = new Set(await clavesDelNodo(nodo, { timeoutMs: 15000 }));
      llaves.forEach((k) => { if (k && todas.has(k)) existentes.add(k); });
      return existentes;
    } catch (err) {
      console.warn('[import-incremental] clavesDelNodo no disponible, usando lectura por rango:', err && err.message || err);
    }
  }
  const plan = planLecturaLlaves(llaves);
  const lista = [...plan.sueltas];
  // Grupos con el mismo prefijo (MH, sensor): una consulta por rango de llave en vez
  // de un get() por fila. Si la consulta llega a su límite, el grupo se revisa de a una.
  for (const g of plan.grupos) {
    try {
      const q = query(ref(db, nodo), orderByKey(), startAt(g.desde), endAt(g.hasta), limitToFirst(g.limite));
      const snap = await get(q);
      const val = snap.exists() ? (snap.val() || {}) : {};
      const encontradas = Object.keys(val);
      if (encontradas.length >= g.limite) { lista.push(...g.llaves); continue; }
      const set = new Set(encontradas);
      g.llaves.forEach((k) => { if (set.has(k)) existentes.add(k); });
    } catch (err) {
      lista.push(...g.llaves);
    }
  }
  for (let i = 0; i < lista.length; i += concurrencia) {
    const tramo = lista.slice(i, i + concurrencia);
    const res = await Promise.all(tramo.map(async (llave) => {
      const snap = await get(ref(db, `${nodo}/${llave}`));
      return snap.exists() ? llave : null;
    }));
    res.forEach((llave) => { if (llave) existentes.add(llave); });
  }
  return existentes;
}

/**
 * Vista previa de una importación de Excel histórico. Se lee el índice de
 * huellas (llave → huella) y, para las candidatas a nuevas, se confirma en el
 * nodo de registros (solo esas llaves o vía `?shallow=true`). Las existentes con
 * otra huella se leen por llave y quedan en `modificadas` con solo los campos
 * que cambiaron; las iguales, en `yaExistian`.
 */
export async function prepararVistaPreviaIncremental(items, nodoHuellas, nodoRegistros) {
  avisarFaseImport('paso', { texto: 'Descargando índice de registros existentes…', fraccion: 0.40 });
  const huellas = await descargarHuellas(nodoHuellas);
  avisarFaseImport('paso', { texto: `Comparando ${items.length.toLocaleString('es-CL')} filas con la base…`, fraccion: 0.52 });
  const diff = await compararRegistrosIncrementales(items, huellas);
  const tieneAlt = diff.nuevas.some((n) => n.llavesAlternativas && n.llavesAlternativas.length);
  const totalPorRevisar = diff.nuevas.length + (tieneAlt ? diff.nuevas.reduce((acc, n) => acc + ((n.llavesAlternativas && n.llavesAlternativas.length) || 0), 0) : 0);
  let clavesPrecargadas = null;
  if (totalPorRevisar > 40) {
    avisarFaseImport('paso', { texto: 'Verificando registros en la base…', fraccion: 0.64 });
    clavesPrecargadas = await clavesDelNodo(nodoRegistros, { timeoutMs: 15000 })
      .then((ks) => new Set(ks))
      .catch(() => null);
  }
  const existentes = await llavesExistentesEnNodo(nodoRegistros, diff.nuevas.map((n) => n.llave), 40, { clavesPrecargadas });
  let conExistentes = descartarLlavesExistentes(diff, existentes);
  // Llaves alternativas (Ciclos: la OM guardada con su fecha programada): si existe, se
  // actualiza ese registro en vez de crear un duplicado con la fecha de ejecución.
  const alternativas = conExistentes.nuevas.flatMap((n) => n.llavesAlternativas || []).filter((k) => huellas[k] === undefined);
  if (conExistentes.nuevas.some((n) => n.llavesAlternativas && n.llavesAlternativas.length)) {
    const altExistentes = alternativas.length ? await llavesExistentesEnNodo(nodoRegistros, alternativas, 40, { clavesPrecargadas }) : new Set();
    conExistentes = resolverLlavesAlternativas(conExistentes, huellas, altExistentes);
  }
  if (conExistentes.modificadas && conExistentes.modificadas.length) {
    avisarFaseImport('paso', { texto: `Revisando ${conExistentes.modificadas.length.toLocaleString('es-CL')} registro(s) con cambios…`, fraccion: 0.76 });
  }
  return revisarModificadas(conExistentes, nodoRegistros);
}

/**
 * Lee SOLO los registros candidatos a cambio (por llave) y deja en cada uno
 * `cambios` (campos distintos) y `anterior` (sus valores previos, para Deshacer).
 * Los que no cambian en ningún campo con dato pasan a "sin cambios".
 */
async function revisarModificadas(diff, nodoRegistros, concurrencia = 40) {
  const candidatas = (diff.modificadas || []).filter((m) => m && m.llave);
  if (!candidatas.length) return { ...diff, modificadas: [] };
  const modificadas = [];
  const yaExistian = [...(diff.yaExistian || [])];
  const huellasRefrescar = [];
  for (let i = 0; i < candidatas.length; i += concurrencia) {
    const tramo = candidatas.slice(i, i + concurrencia);
    const res = await Promise.all(tramo.map(async (m) => {
      const snap = await get(ref(db, `${nodoRegistros}/${m.llave}`));
      return { m, actual: snap.exists() ? snap.val() : null };
    }));
    res.forEach(({ m, actual }) => {
      const cambios = cambiosDeCandidata(m, actual || {});
      if (!Object.keys(cambios).length) {
        yaExistian.push({ llave: m.llave, huella: m.huella });
        if (actual && m.huella && m.huellaAnterior !== m.huella) huellasRefrescar.push({ llave: m.llave, huella: m.huella });
        return;
      }
      const anterior = {};
      Object.keys(cambios).forEach((campo) => {
        const v = actual ? actual[campo] : undefined;
        anterior[campo] = v === undefined ? null : v;
      });
      modificadas.push({ ...m, cambios, anterior });
    });
  }
  return { ...diff, modificadas, yaExistian, sinCambios: yaExistian, huellasRefrescar };
}

async function escribirResumenSinSobrescribir(resumenPorEquipo, entries) {
  const mhs = Object.keys(resumenPorEquipo || {}).filter((mh) => mh && resumenPorEquipo[mh]);
  for (const mh of mhs) {
    const llave = sanearLlaveRtdb(mh);
    const snap = await get(ref(db, `${NODE_RESUMEN}/${llave}`)).catch(() => null);
    const actual = snap && snap.exists() ? snap.val() : {};
    const campos = fusionarResumenEquipo(actual, resumenPorEquipo[mh]);
    Object.entries(campos).forEach(([campo, valor]) => {
      entries.push([`${NODE_RESUMEN}/${llave}/${campo}`, valor]);
    });
  }
}

/**
 * Actualiza equipos_resumen_v1/{MH}/ultimaMedicion sin retroceder nunca la fecha
 * (lo usa Mediciones TAG, que no pasa por ejecutarImportacionIncremental).
 * @param {Record<string, string>} fechasPorMh  { MH2703: '2026-12-07', ... }
 */
export async function actualizarUltimaMedicionResumen(fechasPorMh = {}) {
  const resumen = {};
  Object.entries(fechasPorMh || {}).forEach(([mh, f]) => {
    const fecha = String(f || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return;
    const p = construirResumenEquipoPatch(mh, { ultimaMedicion: fecha });
    if (p) resumen[mh] = p;
  });
  const entries = [];
  await escribirResumenSinSobrescribir(resumen, entries);
  if (!entries.length) return 0;
  for (const lote of partirEnLotes(entries, 500)) {
    await update(ref(db), lote);
  }
  return entries.length;
}

/**
 * Graba las filas nuevas completas y, en las existentes, solo los campos que
 * cambiaron, con update() multiruta en lotes de máximo 500.
 * Las llaves que ya existían no se tocan. Nunca se hace set() de un nodo.
 */
export function avisarFaseImport(fase, datos = {}) {
  try { window.dispatchEvent(new CustomEvent('moncon-import-fase', { detail: { fase, ...datos } })); } catch { /* nada */ }
}

/** Igual que antes, pero avisa "guardando / guardado / error" (lo usa la página Importar). */
export async function ejecutarImportacionIncremental(opciones) {
  avisarFaseImport('guardando');
  try {
    const res = await ejecutarImportacionIncrementalBase(opciones);
    const d = opciones && opciones.diff ? opciones.diff : {};
    avisarFaseImport('guardado', {
      resumen: {
        leidos: Number(d.totalLeidas || 0),
        nuevos: Number(res.escritas || 0),
        actualizados: Number(res.actualizadas || 0),
        yaEstaban: Number(res.yaExistian || (d.yaExistian || d.sinCambios || []).length || 0)
      }
    });
    return res;
  } catch (err) {
    avisarFaseImport('error', { texto: String(err && err.message || err) });
    throw err;
  }
}

async function ejecutarImportacionIncrementalBase({
  modulo,
  nodoRegistros,
  nodoHuellas,
  fileName,
  archivoSha256,
  diff,
  resumenPorEquipo = null
}) {
  const nuevas = (diff.nuevas || []).filter((n) => n && n.llave);
  const modificadas = (diff.modificadas || []).filter((m) => m && m.llave && m.cambios && Object.keys(m.cambios).length);
  if (nuevas.length === 0 && modificadas.length === 0) {
    return { escritas: 0, actualizadas: 0, importacionId: null, lotes: 0 };
  }

  // Barrera final: si alguna llave nueva apareció entre la vista previa y la grabación, se omite.
  const aparecidas = await llavesExistentesEnNodo(nodoRegistros, nuevas.map((n) => n.llave));
  const definitivo = descartarLlavesExistentes({ ...diff, nuevas, modificadas: [] }, aparecidas);
  definitivo.modificadas = modificadas;

  // Para Deshacer: las nuevas se borran; las actualizadas vuelven a sus valores previos.
  const anteriores = {};
  definitivo.nuevas.forEach((item) => { anteriores[item.llave] = null; });
  const anterioresCampos = {};
  modificadas.forEach((m) => {
    anterioresCampos[m.llave] = { campos: m.anterior || {}, huella: m.huellaAnterior || null };
  });

  const entries = [
    ...rutasSoloNuevas(definitivo, nodoRegistros, nodoHuellas, Date.now()),
    ...rutasCambios(definitivo, nodoRegistros, nodoHuellas),
    ...rutasHuellasRefrescar(diff, nodoHuellas)
  ];
  if (!entries.length) {
    return { escritas: 0, actualizadas: 0, importacionId: null, lotes: 0, yaExistian: definitivo.yaExistian.length };
  }

  if (resumenPorEquipo && typeof resumenPorEquipo === 'object') {
    await escribirResumenSinSobrescribir(resumenPorEquipo, entries);
  }

  entries.push([
    `${NODE_KPIS_PORTAL}/ultimaImportacion`,
    {
      modulo,
      nuevas: definitivo.nuevas.length,
      actualizadas: modificadas.length,
      yaExistian: definitivo.yaExistian.length,
      actualizadoEn: Date.now()
    }
  ]);
  if (modulo === 'ciclos') {
    entries.push([`${NODE_HEATMAP_8SEM}/ultimaActualizacion`, Date.now()]);
  }

  const lotes = partirEnLotes(entries, 500);
  for (let idx = 0; idx < lotes.length; idx++) {
    avisarFaseImport('paso', {
      texto: `Guardando lote ${idx + 1} de ${lotes.length}…`,
      fraccion: 0.80 + 0.16 * ((idx + 1) / Math.max(1, lotes.length))
    });
    await update(ref(db), lotes[idx]);
  }

  const importacionId = sanearLlaveRtdb(`imp_${modulo}_${Date.now()}`);
  const usuario =
    (auth && auth.currentUser && auth.currentUser.email) ||
    (window.MonconAuth && window.MonconAuth.profile && window.MonconAuth.profile.nombre) ||
    'analista';

  await update(ref(db, `${NODE_IMPORTACIONES}/${importacionId}`), {
    id: importacionId,
    modulo,
    nodoRegistros,
    nodoHuellas,
    usuario,
    cuando: { '.sv': 'timestamp' },
    archivoNombre: String(fileName || ''),
    archivoSha256: String(archivoSha256 || ''),
    conteos: {
      leidas: Number(diff.totalLeidas || 0),
      nuevas: Number(definitivo.nuevas.length),
      actualizadas: Number(modificadas.length),
      yaExistian: Number(definitivo.yaExistian.length)
    },
    anteriores,
    anterioresCampos,
    deshecha: false
  });

  return {
    escritas: definitivo.nuevas.length,
    actualizadas: modificadas.length,
    yaExistian: definitivo.yaExistian.length,
    importacionId,
    lotes: lotes.length
  };
}

export async function deshacerUltimaImportacion(modulo) {
  const q = query(ref(db, NODE_IMPORTACIONES), orderByChild('modulo'), equalTo(modulo), limitToLast(10));
  const snap = await get(q);
  if (!snap.exists()) throw new Error('No hay importaciones registradas para deshacer.');

  const list = Object.values(snap.val() || {})
    .filter((i) => i && !i.deshecha)
    .sort((a, b) => Number(b.cuando || 0) - Number(a.cuando || 0));

  const ultima = list[0];
  if (!ultima) throw new Error('No quedan importaciones activas para deshacer.');

  const entries = [];
  const anteriores = ultima.anteriores || {};
  for (const [llave, prevVal] of Object.entries(anteriores)) {
    if (prevVal === null || prevVal === undefined) {
      entries.push([`${ultima.nodoRegistros}/${llave}`, null]);
      entries.push([`${ultima.nodoHuellas}/${llave}`, null]);
    } else {
      entries.push([`${ultima.nodoRegistros}/${llave}`, prevVal]);
      const prevHuella = prevVal.huella || await calcularHuellaRegistro(prevVal);
      entries.push([`${ultima.nodoHuellas}/${llave}`, prevHuella]);
    }
  }

  const anterioresCampos = ultima.anterioresCampos || {};
  for (const [llave, info] of Object.entries(anterioresCampos)) {
    const campos = (info && info.campos) || {};
    Object.entries(campos).forEach(([campo, prev]) => {
      entries.push([`${ultima.nodoRegistros}/${llave}/${campo}`, prev === undefined ? null : prev]);
    });
    if (ultima.nodoHuellas) entries.push([`${ultima.nodoHuellas}/${llave}`, (info && info.huella) || null]);
  }

  const lotes = partirEnLotes(entries, 500);
  for (let idx = 0; idx < lotes.length; idx++) {
    avisarFaseImport('paso', {
      texto: `Guardando lote ${idx + 1} de ${lotes.length}…`,
      fraccion: 0.80 + 0.16 * ((idx + 1) / Math.max(1, lotes.length))
    });
    await update(ref(db), lotes[idx]);
  }

  await update(ref(db, `${NODE_IMPORTACIONES}/${ultima.id}`), {
    deshecha: true,
    deshechaEn: { '.sv': 'timestamp' }
  });

  return { importacionId: ultima.id, revertidas: Object.keys(anteriores).length + Object.keys(anterioresCampos).length };
}

export async function consultarHistorialEquipo(nodoRegistros, campoEquipo, mh, { campoFecha, desdeIso, hastaIso } = {}) {
  const mhNorm = normalizarMhLlave(mh);
  if (!mhNorm) return [];
  const q = query(ref(db, nodoRegistros), orderByChild(campoEquipo), equalTo(mhNorm));
  const snap = await get(q);
  if (!snap.exists()) return [];
  let rows = Object.values(snap.val() || {});
  if (campoFecha && (desdeIso || hastaIso)) {
    rows = rows.filter((r) => {
      const f = normalizarFechaIso(r && r[campoFecha]).slice(0, 10);
      if (!f) return false;
      if (desdeIso && f < desdeIso) return false;
      if (hastaIso && f > hastaIso) return false;
      return true;
    });
  }
  return rows;
}

export async function consultarPorRangoFechas(nodoRegistros, campoFecha, desdeIso, hastaIso) {
  if (!campoFecha || !desdeIso || !hastaIso) return [];
  const q = query(ref(db, nodoRegistros), orderByChild(campoFecha), startAt(desdeIso), endAt(`${hastaIso}\uf8ff`));
  const snap = await get(q);
  return snap.exists() ? Object.values(snap.val() || {}) : [];
}
