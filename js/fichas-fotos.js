// ============================================================================
// js/fichas-fotos.js — Subida de fotos/archivos a la ficha técnica (navegador)
// ----------------------------------------------------------------------------
// Compresión con canvas, Firebase Storage con respaldo en RTDB y la copia de las
// fotos de placa de Terreno a la ficha. La lógica pura está en fichas-fotos-core.js.
// La usan js/fichas-equipo.js y js/terreno-sync.js (una sola implementación).
// ============================================================================
import { db, ref, get, update } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v1';
import { cargarStorage } from './storage-diferido.js?v=2026-12-22a';
import {
  NODO_FICHAS, LIMITE_RTDB_BYTES, COMPRESION, planPlacasTerreno, copiarPlacasAFicha
} from './fichas-fotos-core.js?v=2026-12-28c';

const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
export const NODO = COL.fichasEquipo || NODO_FICHAS;

// Si Storage falla una vez (bucket inexistente), el resto de la sesión va directo a la base.
let sinStorage = false;

export const blobADataUrl = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(new Error('No se pudo leer el archivo.'));
  r.readAsDataURL(blob);
});

/** Redimensiona (lado mayor ≤ max) y pasa a jpeg. Acepta File o Blob. */
export function comprimirImagen(fuente, max = COMPRESION.normal.max, calidad = COMPRESION.normal.calidad) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(fuente);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo comprimir la imagen.'))), 'image/jpeg', calidad);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('El archivo no es una imagen válida.')); };
    img.src = url;
  });
}

async function subirStorage(path, blob, contentType) {
  const { storage, storageRef, uploadBytesResumable, getDownloadURL } = await cargarStorage();
  const sRef = storageRef(storage, path);
  await new Promise((resolve, reject) => {
    const task = uploadBytesResumable(sRef, blob, { contentType });
    task.on('state_changed', null, reject, resolve);
  });
  return getDownloadURL(sRef);
}

/** Storage si responde; si no, dataURL para guardar en la base. → { url } | { url: '', data } */
export async function subirConRespaldo(path, blob, contentType) {
  if (!sinStorage) {
    try {
      return { url: await Promise.race([
        subirStorage(path, blob, contentType),
        new Promise((_, rej) => setTimeout(() => rej(new Error('Storage no responde')), 20000))
      ]) };
    } catch (err) {
      console.warn('Storage no disponible, se guarda en la base:', err && err.message);
      sinStorage = true;
    }
  }
  return { url: '', data: await blobADataUrl(blob) };
}

/**
 * Comprime y sube una foto de ficha. → { url, path, data, kb, blob }
 * Guardada en la base: se recomprime más liviana si supera 350 KB.
 */
export async function prepararFotoFicha(fuente, mh, id) {
  let blob = await comprimirImagen(fuente);
  const path = `fichas_equipo/${mh}/fotos/${id}.jpg`;
  let r = await subirConRespaldo(path, blob, 'image/jpeg');
  if (r.data && blob.size > LIMITE_RTDB_BYTES) {
    blob = await comprimirImagen(fuente, COMPRESION.rtdb.max, COMPRESION.rtdb.calidad);
    r = { url: '', data: await blobADataUrl(blob) };
  }
  return { url: r.url || '', path: r.url ? path : '', data: r.data || '', kb: Math.round(blob.size / 1024), blob };
}

/**
 * Terreno: copia a la ficha las fotos de placa de un reporte ya sincronizado.
 * Solo administrador/analista (las reglas de RTDB no cambian); idempotente.
 */
export async function guardarPlacasTerreno({ reporteId, mh, media, rol, subidoPor }) {
  const plan = planPlacasTerreno({ reporteId, mh, media, rol });
  return copiarPlacasAFicha({
    plan,
    reporteId,
    nodo: NODO,
    subidoPor,
    leerFotos: async (m) => (await get(ref(db, `${NODO}/fichas/${m}/fotos`))).val(),
    preparar: (foto) => prepararFotoFicha(foto.media.blob, plan.mh, foto.id),
    escribir: (cambios) => update(ref(db), cambios)
  });
}
