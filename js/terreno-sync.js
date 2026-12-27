// ============================================================================
// Motor de Sincronización Offline -> Firebase — PWA Terreno (Sistema CPF)
// Sube multimedia con progreso resumible, escribe en moncon_hallazgos_v4 y
// maneja reintentos automáticos al recuperar conexión.
// ============================================================================

import {
  db,
  ref,
  set
} from './firebase-config.js';
import { cargarStorage } from './storage-diferido.js?v=2026-12-22a';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-22l';
import { sincronizarEventoCicloPorArea } from './ciclos-sync.js?v=2026-12-26ez';
import { guardarPlacasTerreno } from './fichas-fotos.js?v=2026-12-27b';
import { avisoPlacasTerreno } from './fichas-fotos-core.js?v=2026-12-27b';
import {
  getPendingReports,
  recoverStuckSyncingReports,
  getReport,
  updateReport,
  getMediaByReport,
  deleteMediaByReport
} from './terreno-db.js?v=2026-12-19w';

const NODE_HALLAZGOS = CONFIG_PLANTA.firebase.colecciones.hallazgos || 'moncon_hallazgos_v4';
const STORAGE_ROOT = CONFIG_PLANTA.firebase.colecciones.hallazgosMediaStorage || 'hallazgos_media';
const SANITIZE_RE = CONFIG_PLANTA.firebase.saneamientoId || /[.#$\[\]\/]/g;
const TERRENO_CFG = CONFIG_PLANTA.terreno || {};

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
    reader.readAsDataURL(blob);
  });
}

function uploadToCloudinary(blob, fileName, resourceType, onProgress) {
  const cld = TERRENO_CFG.cloudinary || {};
  if (!cld.cloudName || !cld.uploadPreset) {
    return Promise.reject(new Error('CLOUDINARY_NOT_CONFIGURED'));
  }
  return new Promise((resolve, reject) => {
    const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cld.cloudName)}/${resourceType}/upload`;
    const form = new FormData();
    form.append('file', blob, fileName);
    form.append('upload_preset', cld.uploadPreset);
    form.append('folder', 'cpf_terreno_hallazgos');

    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const json = JSON.parse(xhr.responseText);
          resolve(json.secure_url || json.url);
        } catch (e) {
          reject(new Error('Respuesta inválida de Cloudinary'));
        }
      } else {
        reject(new Error(`Error Cloudinary (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error('Error de red al subir a Cloudinary'));
    xhr.send(form);
  });
}

let isSyncing = false;
const listeners = new Set();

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
    const hasCloudinary = Boolean(TERRENO_CFG.cloudinary && TERRENO_CFG.cloudinary.cloudName && TERRENO_CFG.cloudinary.uploadPreset);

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

      if (useSparkFree) {
        if (hasCloudinary) {
          const resType = m.tipo === 'video' ? 'video' : 'image';
          url = await uploadToCloudinary(m.blob, m.fileName, resType, reportProgress);
          if (m.tipo === 'image') thumbUrl = url;
        } else {
          // Prohibido guardar Base64 en la RTDB (dispara el consumo de ancho de banda).
          // Deja el reporte en cola local para reintentar cuando Storage/Cloudinary esté disponible.
          const err = new Error('STORAGE_NO_DISPONIBLE: Se requiere Firebase Storage o Cloudinary para subir adjuntos (no se guarda Base64 en RTDB).');
          err.code = 'STORAGE_NO_DISPONIBLE';
          throw err;
        }
      } else {
        const mainPath = `${STORAGE_ROOT}/${cleanId}/${m.fileName}`;
        url = await uploadBlobWithProgress(mainPath, m.blob, m.mimeType, reportProgress);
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
      }

      uploadedMedia.push({
        id: m.id,
        tipo: m.tipo,
        etiqueta: m.etiqueta || '',
        url,
        thumbUrl,
        sizeBytes: m.sizeBytes || 0,
        durationSec: m.durationSec || null,
        mimeType: m.mimeType || ''
      });
    }

    report.progress = 92;
    emitChange({ type: 'progress', reportId: report.id, status: 'syncing', progress: 92 });

    // Payload 100% compatible con hallazgos.html (moncon_hallazgos_v4)
    // Si solo hay video, usa su poster/miniatura como portada clickeable en hallazgos.html
    const firstPhoto = uploadedMedia.find((x) => x.tipo === 'image');
    const firstThumb = uploadedMedia.find((x) => x.thumbUrl);
    const coverPhoto = firstPhoto
      ? (firstPhoto.thumbUrl || firstPhoto.url)
      : (firstThumb ? firstThumb.thumbUrl : '');
    const findingPayload = {
      id: cleanId,
      equipo: report.equipo,
      tipoEquipo: report.tipoEquipo || '',
      area: report.area,
      componente: report.componente || '',
      tecnica: report.tecnica || 'Inspección Visual',
      criticidad: report.criticidad || 'ALERTA',
      condicion: report.condicion || 'ACTIVO',
      condicionOperacional: report.condicionOperacional || 'Plena carga',
      modoFalla: report.modoFalla || '',
      valorAntes: report.valorAntes || '',
      estado: 'ACTIVO',
      fecha: report.fecha,
      hora: report.hora || '',
      descripcion: report.descripcion || '',
      sintoma: report.descripcion || '',
      recomendacion: report.recomendacion || '',
      autor: report.autor || '',
      autorEmail: report.autorEmail || '',
      autorUid: report.autorUid || '',
      ubicacion: report.ubicacion || null,
      foto: coverPhoto,
      media: uploadedMedia,
      origen: 'pwa_terreno',
      creadoEn: report.createdAt || Date.now(),
      sincronizadoEn: Date.now()
    };

    await set(ref(db, `${NODE_HALLAZGOS}/${cleanId}`), findingPayload);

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

    // Liberar blobs pesados de IndexedDB una vez confirmado en Firebase
    await deleteMediaByReport(report.id);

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
