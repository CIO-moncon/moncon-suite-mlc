// ============================================================================
// import-incremental.js — Motor de importación incremental RTDB (FASE 1B)
// ----------------------------------------------------------------------------
// - Parsea Excel en Web Worker (SheetJS CE, Apache 2.0).
// - Deduplica archivos por SHA-256 contra `importaciones/`.
// - Descarga solo el índice `*_huellas_v2` y sube ÚNICAMENTE las filas cuya
//   llave no existe, con `update()` multiruta en lotes de máximo 500. Las
//   llaves existentes nunca se sobrescriben (regla de Excel históricos).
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
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-18b';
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
  rutasSoloNuevas,
  textoResumenImportacion,
  hashCortoDeterminista,
  llaveMedicionTag,
  fusionarResumenEquipo,
  partirEnLotes,
  construirResumenEquipoPatch
} from './import-incremental-core.js?v=2026-12-20a';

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

export function parsearExcelEnWorker(file, { cellDates = false, raw = true } = {}) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.onload = () => {
      const buffer = reader.result;
      if (typeof Worker === 'undefined') {
        reject(new Error('Web Workers no soportados en este navegador.'));
        return;
      }
      const worker = new Worker('./js/workers/excel-import.worker.js?v=2026-12-18a');
      const id = ++workerSeq;
      worker.onmessage = (ev) => {
        worker.terminate();
        const data = ev.data || {};
        if (!data.ok) {
          reject(new Error(data.error || 'Error en Web Worker'));
          return;
        }
        resolve({
          archivoSha256: data.archivoSha256,
          sheetNames: data.sheetNames || [],
          sheets: data.sheets || {}
        });
      };
      worker.onerror = (err) => {
        worker.terminate();
        reject(new Error(err.message || 'Fallo en Web Worker de Excel'));
      };
      worker.postMessage({ id, buffer, cellDates, raw }, [buffer]);
    };
    reader.readAsArrayBuffer(file);
  });
}

export async function verificarArchivoDuplicado(archivoSha256, modulo) {
  if (!archivoSha256) return null;
  const q = query(ref(db, NODE_IMPORTACIONES), orderByChild('archivoSha256'), equalTo(archivoSha256));
  const snap = await get(q);
  if (!snap.exists()) return null;
  const val = snap.val() || {};
  const match = Object.values(val).find((item) => item && !item.deshecha && (!modulo || item.modulo === modulo));
  return match || null;
}

export async function descargarHuellas(nodoHuellas) {
  const snap = await get(ref(db, nodoHuellas));
  return snap.exists() ? (snap.val() || {}) : {};
}

/**
 * Llaves (de la lista dada) que YA existen en `nodo`. Lee solo esas llaves,
 * nunca el nodo completo. Concurrencia acotada para no saturar la conexión.
 */
export async function llavesExistentesEnNodo(nodo, llaves = [], concurrencia = 40) {
  const existentes = new Set();
  const lista = Array.from(new Set((llaves || []).filter(Boolean)));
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
 * Vista previa de una importación de Excel histórico. Regla: solo se agregan
 * las llaves que NO existen. Se lee el índice de huellas (llave → huella) y,
 * para las candidatas a nuevas, se confirma una por una en el nodo de
 * registros (solo esas llaves). Lo que ya existe queda en `yaExistian` y no
 * se escribe nunca.
 */
export async function prepararVistaPreviaIncremental(items, nodoHuellas, nodoRegistros) {
  const huellas = await descargarHuellas(nodoHuellas);
  const diff = await compararRegistrosIncrementales(items, huellas);
  const existentes = await llavesExistentesEnNodo(nodoRegistros, diff.nuevas.map((n) => n.llave));
  return descartarLlavesExistentes(diff, existentes);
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
 * Graba SOLO las filas nuevas con update() multiruta en lotes de máximo 500.
 * Las llaves que ya existían no se tocan. Nunca se hace set() de un nodo.
 */
export async function ejecutarImportacionIncremental({
  modulo,
  nodoRegistros,
  nodoHuellas,
  fileName,
  archivoSha256,
  diff,
  resumenPorEquipo = null
}) {
  const nuevas = (diff.nuevas || []).filter((n) => n && n.llave);
  if (nuevas.length === 0) {
    return { escritas: 0, importacionId: null, lotes: 0 };
  }

  // Barrera final: si alguna llave apareció entre la vista previa y la grabación, se omite.
  const aparecidas = await llavesExistentesEnNodo(nodoRegistros, nuevas.map((n) => n.llave));
  const definitivo = descartarLlavesExistentes({ ...diff, nuevas }, aparecidas);
  if (!definitivo.nuevas.length) {
    return { escritas: 0, importacionId: null, lotes: 0, yaExistian: definitivo.yaExistian.length };
  }

  // Para Deshacer: todas las llaves escritas eran nuevas (antes = null)
  const anteriores = {};
  definitivo.nuevas.forEach((item) => { anteriores[item.llave] = null; });

  const entries = rutasSoloNuevas(definitivo, nodoRegistros, nodoHuellas);

  if (resumenPorEquipo && typeof resumenPorEquipo === 'object') {
    await escribirResumenSinSobrescribir(resumenPorEquipo, entries);
  }

  entries.push([
    `${NODE_KPIS_PORTAL}/ultimaImportacion`,
    { modulo, nuevas: definitivo.nuevas.length, yaExistian: definitivo.yaExistian.length, actualizadoEn: Date.now() }
  ]);
  if (modulo === 'ciclos') {
    entries.push([`${NODE_HEATMAP_8SEM}/ultimaActualizacion`, Date.now()]);
  }

  const lotes = partirEnLotes(entries, 500);
  for (const lote of lotes) {
    await update(ref(db), lote);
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
      yaExistian: Number(definitivo.yaExistian.length)
    },
    anteriores,
    deshecha: false
  });

  return {
    escritas: definitivo.nuevas.length,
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

  const lotes = partirEnLotes(entries, 500);
  for (const lote of lotes) {
    await update(ref(db), lote);
  }

  await update(ref(db, `${NODE_IMPORTACIONES}/${ultima.id}`), {
    deshecha: true,
    deshechaEn: { '.sv': 'timestamp' }
  });

  return { importacionId: ultima.id, revertidas: Object.keys(anteriores).length };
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
