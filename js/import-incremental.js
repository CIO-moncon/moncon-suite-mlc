// ============================================================================
// import-incremental.js — Motor de importación incremental RTDB (FASE 1B)
// ----------------------------------------------------------------------------
// - Parsea Excel en Web Worker (SheetJS CE, Apache 2.0).
// - Deduplica archivos por SHA-256 contra `importaciones/`.
// - Descarga solo el índice `*_huellas_v2`, compara y sube únicamente
//   filas nuevas y modificadas con `update()` en lotes de máximo 500.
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
  partirEnLotes,
  construirResumenEquipoPatch
} from './import-incremental-core.js?v=2026-12-18a';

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

export async function prepararVistaPreviaIncremental(items, nodoHuellas, nodoRegistros) {
  const huellas = await descargarHuellas(nodoHuellas);
  const diff = await compararRegistrosIncrementales(items, huellas);

  // Cargar valores anteriores únicamente de las filas modificadas (máx 100 en vista previa)
  const modificadasConAntes = [];
  for (const mod of diff.modificadas) {
    let antes = null;
    if (modificadasConAntes.length < 100) {
      const snap = await get(ref(db, `${nodoRegistros}/${mod.llave}`)).catch(() => null);
      antes = snap && snap.exists() ? snap.val() : null;
    }
    modificadasConAntes.push({ ...mod, antes });
  }

  return {
    ...diff,
    modificadas: modificadasConAntes
  };
}

export async function ejecutarImportacionIncremental({
  modulo,
  nodoRegistros,
  nodoHuellas,
  fileName,
  archivoSha256,
  diff,
  resumenPorEquipo = null
}) {
  const cambios = [...(diff.nuevas || []), ...(diff.modificadas || [])];
  if (cambios.length === 0) {
    return { escritas: 0, importacionId: null };
  }

  // Asegurar estado anterior completo para poder Deshacer cualquier fila modificada
  const anteriores = {};
  for (const item of diff.nuevas || []) {
    anteriores[item.llave] = null;
  }
  for (const mod of diff.modificadas || []) {
    if (mod.antes !== undefined) {
      anteriores[mod.llave] = mod.antes;
    } else {
      const snap = await get(ref(db, `${nodoRegistros}/${mod.llave}`)).catch(() => null);
      anteriores[mod.llave] = snap && snap.exists() ? snap.val() : null;
    }
  }

  // Construir mapa multiruta único y partir en lotes de máximo 500
  const entries = [];
  for (const item of cambios) {
    entries.push([`${nodoRegistros}/${item.llave}`, { ...item.registro, huella: item.huella }]);
    entries.push([`${nodoHuellas}/${item.llave}`, item.huella]);
  }

  if (resumenPorEquipo && typeof resumenPorEquipo === 'object') {
    for (const [mh, patch] of Object.entries(resumenPorEquipo)) {
      if (!mh || !patch) continue;
      entries.push([`${NODE_RESUMEN}/${sanearLlaveRtdb(mh)}`, patch]);
    }
  }

  entries.push([
    `${NODE_KPIS_PORTAL}/ultimaImportacion`,
    { modulo, nuevas: (diff.nuevas || []).length, modificadas: (diff.modificadas || []).length, actualizadoEn: Date.now() }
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
      sinCambios: Number((diff.sinCambios || []).length),
      nuevas: Number((diff.nuevas || []).length),
      modificadas: Number((diff.modificadas || []).length)
    },
    anteriores,
    deshecha: false
  });

  return { escritas: cambios.length, importacionId, lotes: lotes.length };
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
