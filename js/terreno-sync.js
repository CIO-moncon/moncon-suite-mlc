// ============================================================================
// Motor de Sincronización Offline -> Firebase — PWA Terreno (Sistema CPF)
// Sube multimedia con progreso resumible, escribe en moncon_hallazgos_v4 y
// maneja reintentos automáticos al recuperar conexión.
// ============================================================================

import {
  db,
  ref,
  set,
  get,
  update
} from './firebase-config.js';
import { cargarStorage } from './storage-diferido.js?v=2026-12-22a';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import { sincronizarEventoCicloPorArea } from './ciclos-sync.js?v=2027-01-01v3';
import { guardarPlacasTerreno } from './fichas-fotos.js?v=2026-12-30v2';
import { avisoPlacasTerreno } from './fichas-fotos-core.js?v=2026-12-28c';
import { parcheOriginalSubido } from './terreno-media-core.js?v=2027-01-02v1';
import { adjuntoPendiente, adjuntoSubido, miniaturaDe, sinBase64 } from './fotos-rtdb-core.js?v=2027-01-02v2';
import { subirACloudinary, cloudinaryConfigurado } from './cloudinary-core.js?v=2026-12-30v1';
import {
  getPendingReports,
  recoverStuckSyncingReports,
  getReport,
  updateReport,
  listReports,
  getMediaByReport,
  deleteMediaByReport,
  conservarMediaLocal,
  updateMedia,
  deleteMediaById
} from './terreno-db.js?v=2026-12-30v1';

const NODE_HALLAZGOS = CONFIG_PLANTA.firebase.colecciones.hallazgos || 'moncon_hallazgos_v4';
const NODE_SEGURIDAD = CONFIG_PLANTA.firebase.colecciones.seguridadTerreno || 'moncon_seguridad_v1';
const STORAGE_ROOT = CONFIG_PLANTA.firebase.colecciones.hallazgosMediaStorage || 'hallazgos_media';
const SANITIZE_RE = CONFIG_PLANTA.firebase.saneamientoId || /[.#$[\]/]/g;
const TERRENO_CFG = CONFIG_PLANTA.terreno || {};

// Sin dataURL: la RTDB guarda solo URLs (js/fotos-rtdb-core.js).

// Subida sin firma (preset unsigned, sin public_id) con la carpeta del preset: js/cloudinary-core.js
function uploadToCloudinary(blob, fileName, resourceType, onProgress) {
  const cfg = { carpeta: 'cpf_terreno_hallazgos', ...TERRENO_CFG.cloudinary };
  return subirACloudinary(blob, fileName, resourceType, { cfg, onProgress });
}

let isSyncing = false;
let storageFalloEnSesion = false;
const listeners = new Set();

// Sin nube (Cloudinary caído, sin red o sin configurar): NUNCA Base64 en la RTDB.
// El adjunto va «pendiente» (url vacía, originalLocal) y la foto o el video queda
// en la cola local (IndexedDB); subirOriginalesPendientes lo sube al volver la
// conexión y parcha solo la URL (js/fotos-rtdb-core.js).
async function prepararAdjuntoRtdb(m, report, reportProgress) {
  if (reportProgress) reportProgress(100);
  emitChange({
    type: 'ficha',
    reportId: report.id,
    nivel: 'info',
    mensaje: m.tipo === 'video'
      ? 'El video queda guardado en este teléfono y se sube solo cuando vuelva la conexión; el reporte ya se envió.'
      : 'La foto queda guardada en este teléfono y se sube sola cuando vuelva la conexión; el reporte ya se envió.'
  });
  return adjuntoPendiente(m);
}

// Tras confirmar el registro en Firebase: borra de IndexedDB lo que ya está en la nube
// y conserva los originales que solo quedaron como miniatura en la RTDB.
async function liberarMediaEnviada(report, uploadedMedia, nodo, cleanId) {
  const locales = uploadedMedia.filter((x) => x && x.originalLocal === true).map((x) => x.id);
  if (!locales.length) {
    await deleteMediaByReport(report.id);
    report.originalesLocales = 0;
    return;
  }
  report.originalesLocales = await conservarMediaLocal(report.id, locales, { nodo, registroId: cleanId });
}

// Guardia final antes de escribir: ninguna dataURL llega a la RTDB.
function registroSinBase64(payload, id) {
  const { valor, quitadas } = sinBase64(payload);
  if (quitadas.length) console.warn(`[terreno-sync] ${id}: se quitaron ${quitadas.length} campo(s) en Base64 antes de escribir:`, quitadas.join(', '));
  return valor;
}

function tieneCloudinary() {
  return cloudinaryConfigurado(TERRENO_CFG.cloudinary);
}

/**
 * Sube a Cloudinary/Storage los originales que quedaron solo en este teléfono
 * (Plan Spark) y cambia la miniatura del registro por la URL remota. No hace nada
 * mientras no haya Cloudinary configurado ni modoStorage distinto de spark_free.
 */
export async function subirOriginalesPendientes() {
  const hasCloudinary = tieneCloudinary();
  const conStorage = (TERRENO_CFG.modoStorage || 'spark_free') !== 'spark_free' && !storageFalloEnSesion;
  if (!navigator.onLine || (!hasCloudinary && !conStorage)) return 0;
  const enviados = (await listReports()).filter((r) => r.status === 'sent' && Number(r.originalesLocales) > 0);
  let subidos = 0;
  for (const rep of enviados) {
    const media = (await getMediaByReport(rep.id)).filter((m) => m.conservado && !m.sinVinculo);
    // registroId: el hallazgo destino (las fotos pendientes de la web usan la cola WEB-<id>)
    const cleanId = sanitizeId((media[0] && media[0].registroId) || rep.id);
    const nodo = (media[0] && media[0].nodo) || (rep.tipoReporte === 'SEGURIDAD' ? NODE_SEGURIDAD : NODE_HALLAZGOS);
    if (!media.length) { rep.originalesLocales = 0; await updateReport(rep); continue; }
    const snap = await get(ref(db, `${nodo}/${cleanId}`));
    const registro = snap && snap.exists() ? snap.val() : null;
    if (!registro) continue; // borrado en la web: el original se conserva en el teléfono
    let restantes = media.length;
    for (const m of media) {
      try {
        const url = hasCloudinary
          ? await uploadToCloudinary(m.blob, m.fileName, m.tipo === 'video' ? 'video' : 'image')
          : await uploadBlobWithProgress(`${STORAGE_ROOT}/${cleanId}/${m.fileName}`, m.blob, m.mimeType);
        // Miniatura por transformación de Cloudinary (foto w_400, portada del video); sin Base64
        const parche = parcheOriginalSubido(registro, m.id, url, miniaturaDe(url, m.tipo));
        if (!parche) { await updateMedia({ ...m, sinVinculo: true }); continue; }
        await update(ref(db, `${nodo}/${cleanId}`), parche);
        await deleteMediaById(m.id);
        restantes -= 1;
        subidos += 1;
      } catch (e) {
        console.warn('[terreno-sync] Original local sin subir:', e && e.message);
        if (!hasCloudinary) storageFalloEnSesion = true;
        break;
      }
    }
    rep.originalesLocales = restantes;
    await updateReport(rep);
  }
  if (subidos) emitChange({ type: 'originales-subidos', count: subidos });
  return subidos;
}

export function onSyncChange(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

// Terreno sube fotos: deja Storage listo (y en caché del service worker) apenas hay red.
if (typeof navigator !== 'undefined' && navigator.onLine) {
  setTimeout(() => { cargarStorage().catch(() => {}); }, 1500);
}

function emitChange(detail = {}) {
  listeners.forEach((cb) => {
    try { cb(detail); } catch (e) {}
  });
}

function sanitizeId(id) {
  return String(id || '').replace(SANITIZE_RE, '-');
}

async function uploadBlobWithProgress(path, blob, mimeType, onProgress) {
  const { storage, storageRef, uploadBytesResumable, getDownloadURL } = await cargarStorage();
  return new Promise((resolve, reject) => {
    const sRef = storageRef(storage, path);
    const task = uploadBytesResumable(sRef, blob, {
      contentType: mimeType || 'application/octet-stream',
      cacheControl: 'public, max-age=31536000'
    });
    task.on(
      'state_changed',
      (snap) => {
        const pct = snap.totalBytes > 0 ? Math.round((snap.bytesTransferred / snap.totalBytes) * 100) : 0;
        if (onProgress) onProgress(pct);
      },
      (err) => reject(err),
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve(url);
        } catch (err) {
          reject(err);
        }
      }
    );
  });
}

async function copiarPlacasAFichaSinBloquear(report, cleanId, mediaRecords) {
  const auth = (typeof window !== 'undefined' && window.MonconAuth) || {};
  const user = auth.user || {};
  const audit = (accion, detalle) => {
    try {
      if (window.MonconAudit && typeof window.MonconAudit.log === 'function') {
        window.MonconAudit.log('terreno_pwa', accion, report.equipo, detalle);
      }
    } catch (e) {}
  };
  try {
    const r = await guardarPlacasTerreno({
      reporteId: cleanId,
      mh: report.equipo,
      media: mediaRecords,
      rol: auth.role,
      subidoPor: user.displayName || user.email || report.autor || ''
    });
    if (r.fallidas) {
      console.warn('[terreno-sync] Fotos de placa sin copiar a la ficha:', r.errores);
      audit('placa_ficha_error', `${r.fallidas} de ${r.total} fotos de placa no se copiaron a la ficha (${cleanId}): ${r.errores.join(' | ').slice(0, 300)}`);
    }
    if (r.guardadas) audit('placa_a_ficha', `${r.guardadas} foto(s) de placa del reporte ${cleanId} agregadas a la ficha técnica`);
    const aviso = avisoPlacasTerreno(r);
    if (aviso) emitChange({ type: 'ficha', reportId: report.id, nivel: aviso.nivel, mensaje: aviso.mensaje });
    return r;
  } catch (err) {
    const msg = (err && err.message) || String(err);
    console.warn('[terreno-sync] No se pudieron copiar las fotos de placa a la ficha:', err);
    audit('placa_ficha_error', `Fotos de placa del reporte ${cleanId} sin copiar a la ficha: ${msg.slice(0, 300)}`);
    emitChange({ type: 'ficha', reportId: report.id, nivel: 'warning', mensaje: `El reporte se envió, pero la foto de placa no se pudo agregar a la ficha técnica de ${report.equipo}. Queda en el reporte.` });
    return null;
  }
}

export async function syncSingleReport(reportId) {
  const report = await getReport(reportId);
  if (!report || report.status === 'sent') return false;
  if (!navigator.onLine) return false;

  const cleanId = sanitizeId(report.id);
  report.status = 'syncing';
  report.progress = 5;
  report.lastError = '';
  await updateReport(report);
  emitChange({ type: 'progress', reportId: report.id, status: 'syncing', progress: 5 });

  try {
    const mediaRecords = await getMediaByReport(report.id);
    const uploadedMedia = [];
    const totalFiles = mediaRecords.length;

    const useSparkFree = (TERRENO_CFG.modoStorage || 'spark_free') === 'spark_free';
    const hasCloudinary = tieneCloudinary();

    let respaldoLocal = null;
    for (let i = 0; i < totalFiles; i++) {
      const m = mediaRecords[i];
      const basePct = 10 + Math.round((i / Math.max(1, totalFiles)) * 75);
      const slicePct = Math.round(75 / Math.max(1, totalFiles));
      const reportProgress = (filePct) => {
        const totalPct = Math.min(88, basePct + Math.round((filePct / 100) * slicePct));
        report.progress = totalPct;
        emitChange({ type: 'progress', reportId: report.id, status: 'syncing', progress: totalPct });
      };

      let url = '';
      let thumbUrl = '';
      let tipoFinal = m.tipo;
      let etiquetaFinal = m.etiqueta || '';
      let sizeFinal = m.sizeBytes || 0;
      let mimeFinal = m.mimeType || '';

      if (hasCloudinary) {
        try {
          const resType = m.tipo === 'video' ? 'video' : 'image';
          url = await uploadToCloudinary(m.blob, m.fileName, resType, reportProgress);
          // Sin Base64 en la RTDB: la miniatura es la misma foto con w_400 en la URL de
          // Cloudinary y la del video, su portada generada por Cloudinary.
          thumbUrl = miniaturaDe(url, m.tipo);
        } catch (cldErr) {
          console.warn('[terreno-sync] Cloudinary falló; la foto queda en el teléfono hasta que vuelva la conexión:', cldErr && cldErr.message);
          respaldoLocal = await prepararAdjuntoRtdb(m, report, reportProgress);
        }
      } else if (useSparkFree || storageFalloEnSesion) {
        respaldoLocal = await prepararAdjuntoRtdb(m, report, reportProgress);
      } else {
        try {
          const mainPath = `${STORAGE_ROOT}/${cleanId}/${m.fileName}`;
          url = await Promise.race([
            uploadBlobWithProgress(mainPath, m.blob, m.mimeType, reportProgress),
            new Promise((_, rej) => setTimeout(() => rej(new Error('Storage no responde')), 15000))
          ]);
          if (m.thumbBlob) {
            const thumbPath = `${STORAGE_ROOT}/${cleanId}/thumb-${m.id}.jpg`;
            try {
              thumbUrl = await uploadBlobWithProgress(thumbPath, m.thumbBlob, 'image/jpeg');
            } catch (e) {
              thumbUrl = m.tipo === 'image' ? url : '';
            }
          } else if (m.tipo === 'image') {
            thumbUrl = url;
          }
        } catch (stErr) {
          console.warn('[terreno-sync] Storage no disponible; la foto queda en el teléfono:', stErr && stErr.message);
          storageFalloEnSesion = true;
          respaldoLocal = await prepararAdjuntoRtdb(m, report, reportProgress);
        }
      }

      if (respaldoLocal) {
        uploadedMedia.push(respaldoLocal);
        respaldoLocal = null;
        continue;
      }
      uploadedMedia.push({
        ...adjuntoSubido({ id: m.id, tipo: tipoFinal, etiqueta: etiquetaFinal, sizeBytes: sizeFinal, durationSec: m.durationSec, mimeType: mimeFinal }, url),
        thumbUrl: thumbUrl || miniaturaDe(url, tipoFinal)
      });
    }

    report.progress = 92;
    emitChange({ type: 'progress', reportId: report.id, status: 'syncing', progress: 92 });

    // Reportes de Seguridad (Condiciones Inseguras) → moncon_seguridad_v1
    if (report.tipoReporte === 'SEGURIDAD') {
      return await syncSeguridadReport(report, cleanId, uploadedMedia);
    }

    // Payload 100% compatible con hallazgos.html (moncon_hallazgos_v4)
    // Si solo hay video, usa su poster/miniatura como portada clickeable en hallazgos.html
    const firstPhoto = uploadedMedia.find((x) => x.tipo === 'image');
    const firstThumb = uploadedMedia.find((x) => x.thumbUrl);
    const coverPhoto = firstPhoto
      ? (firstPhoto.thumbUrl || firstPhoto.url)
      : (firstThumb ? firstThumb.thumbUrl : '');
    const critUpper = String(report.criticidad || 'ALERTA').toUpperCase();
    const severidad = (critUpper === 'CRITICO' || critUpper === 'DETENIDO')
      ? 'CRITICA'
      : (critUpper === 'NORMAL' ? 'MEDIA' : 'ALTA');
    const findingPayload = {
      id: cleanId,
      equipo: report.equipo,
      tipoEquipo: report.tipoEquipo || '',
      area: report.area,
      componente: report.componente || '',
      tecnica: report.tecnica || 'Inspección Visual',
      criticidad: report.criticidad || 'ALERTA',
      severidad,
      condicion: report.condicion || 'ACTIVO',
      condicionOperacional: report.condicionOperacional || 'Plena carga',
      modoFalla: report.modoFalla || '',
      valorAntes: report.valorAntes || '',
      estado: 'ACTIVO',
      fecha: report.fecha,
      fechaDeteccion: report.fecha,
      hora: report.hora || '',
      descripcion: report.descripcion || '',
      sintoma: report.descripcion || '',
      recomendacion: report.recomendacion || '',
      accion: report.recomendacion || '',
      autor: report.autor || '',
      autorEmail: report.autorEmail || '',
      autorUid: report.autorUid || '',
      ubicacion: report.ubicacion || null,
      foto: coverPhoto,
      media: uploadedMedia,
      adjuntos: uploadedMedia,
      origen: 'pwa_terreno',
      creadoEn: report.createdAt || Date.now(),
      sincronizadoEn: Date.now()
    };

    await set(ref(db, `${NODE_HALLAZGOS}/${cleanId}`), registroSinBase64(findingPayload, cleanId));

    // Sincronizar fila incremental en ciclos_registros_v2 + equipos_resumen_v1 + kpis_portal_v1
    try {
      await sincronizarEventoCicloPorArea({
        mh: report.equipo,
        area: report.area,
        fecha: report.fecha,
        realizado: true,
        motivo: report.descripcion || '',
        om: 'TERRENO',
        actividad: `INSPECCIÓN TERRENO (${report.tecnica || 'GENERAL'})`,
        fuente: 'terreno',
        critico: String(report.criticidad || '').toUpperCase() === 'CRITICO'
      });
    } catch (syncErr) {
      console.warn('[terreno-sync] No se pudo actualizar ciclo incremental:', syncErr);
    }

    // Auditoría (permitida para todo usuario activo en firebase-rules.json)
    if (window.MonconAudit && typeof window.MonconAudit.log === 'function') {
      try {
        window.MonconAudit.log(
          'terreno_pwa',
          'crear_hallazgo',
          report.equipo,
          `Hallazgo ${report.criticidad} en ${report.area} (${uploadedMedia.length} adjuntos)`
        );
      } catch (e) {}
    }

    // Fotos de placa → ficha técnica del equipo (solo administrador/analista).
    // Va antes de liberar los blobs locales; si falla, el reporte igual queda enviado.
    await copiarPlacasAFichaSinBloquear(report, cleanId, mediaRecords);

    // Liberar blobs ya subidos a la nube; los originales sin nube quedan en el teléfono
    await liberarMediaEnviada(report, uploadedMedia, NODE_HALLAZGOS, cleanId);

    report.status = 'sent';
    report.progress = 100;
    report.syncedAt = Date.now();
    report.lastError = '';
    report.mediaCount = uploadedMedia.length;
    await updateReport(report);
    emitChange({ type: 'sent', reportId: report.id, status: 'sent', progress: 100 });
    return true;
  } catch (err) {
    console.error('Error sincronizando reporte:', err);
    report.status = 'error';
    report.retries = (report.retries || 0) + 1;
    report.lastError = err && err.message ? err.message : 'Error de red al sincronizar';
    await updateReport(report);
    emitChange({ type: 'error', reportId: report.id, status: 'error', error: report.lastError });
    return false;
  }
}

async function syncSeguridadReport(report, cleanId, uploadedMedia) {
  const firstPhoto = uploadedMedia.find((x) => x.tipo === 'image');
  const coverPhoto = firstPhoto ? (firstPhoto.thumbUrl || firstPhoto.url) : '';
  const safetyPayload = {
    id: cleanId,
    tipoReporte: 'SEGURIDAD',
    riesgo: String(report.riesgo || 'MEDIO').toUpperCase(),
    tipoCondicion: report.tipoCondicion || 'Condición insegura',
    area: report.area,
    lugar: report.lugar || '',
    equipo: report.equipo || '',
    fecha: report.fecha,
    hora: report.hora || '',
    descripcion: report.descripcion || '',
    accionInmediata: report.accionInmediata || '',
    estado: 'ABIERTO',
    autor: report.autor || '',
    autorEmail: report.autorEmail || '',
    autorUid: report.autorUid || '',
    ubicacion: report.ubicacion || null,
    foto: coverPhoto,
    media: uploadedMedia,
    adjuntos: uploadedMedia,
    origen: 'pwa_terreno',
    creadoEn: report.createdAt || Date.now(),
    sincronizadoEn: Date.now()
  };

  try {
    await set(ref(db, `${NODE_SEGURIDAD}/${cleanId}`), registroSinBase64(safetyPayload, cleanId));
  } catch (secErr) {
    const esPermiso = /permission|denied/i.test(String((secErr && (secErr.code || secErr.message)) || ''));
    if (esPermiso) {
      throw new Error('Publica firebase-rules.json en Firebase Console para habilitar moncon_seguridad_v1 (puedes alertar por WhatsApp ahora).');
    }
    throw secErr;
  }

  if (window.MonconAudit && typeof window.MonconAudit.log === 'function') {
    try {
      window.MonconAudit.log(
        'terreno_pwa',
        'crear_condicion_insegura',
        report.equipo || report.area,
        `Seguridad ${safetyPayload.riesgo} · ${safetyPayload.tipoCondicion} en ${report.area}${report.lugar ? ` (${report.lugar})` : ''}`
      );
    } catch (e) {}
  }

  await liberarMediaEnviada(report, uploadedMedia, NODE_SEGURIDAD, cleanId);
  report.status = 'sent';
  report.progress = 100;
  report.syncedAt = Date.now();
  report.lastError = '';
  report.mediaCount = uploadedMedia.length;
  await updateReport(report);
  emitChange({ type: 'sent', reportId: report.id, status: 'sent', progress: 100 });
  return true;
}

export async function syncPendingQueue() {
  if (isSyncing || !navigator.onLine) return { synced: 0, failed: 0 };
  isSyncing = true;
  emitChange({ type: 'sync-start' });

  let synced = 0;
  let failed = 0;
  try {
    const pending = await getPendingReports();
    for (const rep of pending) {
      if (!navigator.onLine) break;
      const ok = await syncSingleReport(rep.id);
      if (ok) synced++;
      else failed++;
    }
    if (navigator.onLine) {
      try { await subirOriginalesPendientes(); } catch (e) { console.warn('[terreno-sync] Originales locales sin subir:', e && e.message); }
    }
  } finally {
    isSyncing = false;
    emitChange({ type: 'sync-end', synced, failed });
  }
  return { synced, failed };
}

export function registerBackgroundSync() {
  if ('serviceWorker' in navigator && 'SyncManager' in window) {
    navigator.serviceWorker.ready
      .then((reg) => reg.sync.register('cpf-terreno-sync'))
      .catch(() => {});
  }
}

export function initAutoSync() {
  // Recupera cualquier reporte interrumpido a mitad de subida tras cierre/recarga brusca
  recoverStuckSyncingReports().then((recovered) => {
    if (recovered > 0) emitChange({ type: 'recovered', count: recovered });
    if (navigator.onLine) syncPendingQueue();
  }).catch(() => {});

  window.addEventListener('online', () => {
    syncPendingQueue();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && navigator.onLine) {
      syncPendingQueue();
    }
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data && event.data.type === 'TRIGGER_TERRENO_SYNC') {
        syncPendingQueue();
      }
    });
  }
}
