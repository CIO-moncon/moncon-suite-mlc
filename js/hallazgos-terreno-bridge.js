// ============================================================================
// Puente Tiempo Real & Visor Multimedia — Hallazgos Web / Sala TV
// Escucha reportes entrantes desde PWA Terreno, dispara notificaciones en vivo
// y provee galería de fotos + reproductor de video con carga bajo demanda.
// ============================================================================

import {
  db,
  ref,
  onValue,
  query,
  orderByChild,
  equalTo,
  update
} from './firebase-config.js';
import { cargarStorage } from './storage-diferido.js?v=2026-12-22a';
import { visorCloudinary } from './cloudinary-core.js?v=2026-12-30v1';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import { leerConCache, escuchar, TTL_LECTURA, ESTADO_HALLAZGO_ACTIVO } from './rtdb-lectura.js?v=2027-01-02v1';
import {
  enriquecerHallazgoAsync,
  getMensajeFalloTotal
} from './pancha-router.js?v=2026-12-30v2';
import { resolverEspecialista } from './pancha-especialistas.js?v=2026-12-30v2';

const NODE_HALLAZGOS = CONFIG_PLANTA.firebase.colecciones.hallazgos || 'moncon_hallazgos_v4';
const STORAGE_ROOT = CONFIG_PLANTA.firebase.colecciones.hallazgosMediaStorage || 'hallazgos_media';
const MUTE_KEY = 'moncon_terreno_notif_mute';

let latestFindingsMap = {};
let knownIds = new Set();
let panchaInFlight = new Set();
let initialized = false;
let soundMuted = localStorage.getItem(MUTE_KEY) === '1';

function playSoftBeep() {
  if (soundMuted) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch (e) {}
}

function showBrowserNotification(finding) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const mediaCount = Array.isArray(finding.media) ? finding.media.length : (finding.foto ? 1 : 0);
    const body = `${finding.area || ''} · ${finding.criticidad || 'ALERTA'} · ${finding.descripcion || ''}${mediaCount ? ` (${mediaCount} adj.)` : ''}`;
    const n = new Notification(`Nuevo Hallazgo Terreno: ${finding.equipo}`, {
      body: body.slice(0, 180),
      icon: './assets/icons/icon-192.png',
      tag: `hallazgo-${finding.id}`
    });
    n.onclick = () => {
      window.focus();
      openTerrenoMediaModal(finding);
      n.close();
    };
  } catch (e) {}
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatBytes(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function mountUiElements() {
  if (document.getElementById('terrenoMediaModal')) return;

  // Modal visor multimedia (fotos + video streaming preload="metadata")
  const modal = document.createElement('div');
  modal.id = 'terrenoMediaModal';
  modal.className = 'fixed inset-0 z-[70] hidden bg-gray-950/75 backdrop-blur-xs flex items-center justify-center p-4';
  modal.innerHTML = `
    <div class="tr-legado bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-gray-900 dark:text-gray-50 rounded-lg max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl" onclick="event.stopPropagation()">
      <div class="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-gray-200 dark:border-gray-800">
        <div class="min-w-0">
          <h3 id="tmTitle" class="text-base font-semibold truncate">Evidencia multimedia</h3>
          <p id="tmMeta" class="text-xs text-gray-600 dark:text-gray-400 truncate"></p>
        </div>
        <button id="tmCloseBtn" type="button" aria-label="Cerrar" class="w-8 h-8 rounded-md border border-gray-300 dark:border-gray-800 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-200 flex items-center justify-center">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>
      <div id="tmBody" class="p-5 overflow-y-auto space-y-4"></div>
    </div>
  `;
  modal.addEventListener('click', () => modal.classList.add('hidden'));
  document.body.appendChild(modal);
  document.getElementById('tmCloseBtn').addEventListener('click', () => modal.classList.add('hidden'));

  // Controles discretos de alertas en tiempo real (separados de PanchItA)
  const dock = document.createElement('div');
  dock.id = 'terrenoNotifDock';
  dock.className = 'fixed bottom-[4.75rem] right-5 sm:bottom-4 sm:right-44 z-40 flex items-center gap-2 print:hidden';
  dock.innerHTML = `
    <button id="tmMigrateBtn" type="button" class="hidden text-xs font-semibold px-3 py-2 rounded-md bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-500/40 shadow-sm" title="Migrar fotos Base64 antiguas a Firebase Storage para acelerar la carga">
      <i class="fa-solid fa-cloud-arrow-up mr-1.5"></i><span id="tmMigrateLabel">Optimizar fotos</span>
    </button>
    <button id="tmSoundBtn" type="button" aria-label="Activar o silenciar sonido de alertas de terreno" class="text-xs px-3 py-2 rounded-md bg-white dark:bg-gray-950 hover:bg-gray-50 dark:hover:bg-gray-900 text-gray-800 dark:text-gray-200 border border-gray-300 dark:border-gray-800 shadow-sm" title="Activar/silenciar sonido de alertas de terreno">
      <i class="fa-solid ${soundMuted ? 'fa-volume-xmark text-gray-500 dark:text-gray-400' : 'fa-volume-high text-emerald-600 dark:text-emerald-400'}"></i>
    </button>
    <button id="tmPermBtn" type="button" class="hidden text-xs font-semibold px-3 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white shadow-sm">
      <i class="fa-solid fa-bell mr-1.5"></i>Activar alertas navegador
    </button>
  `;
  document.body.appendChild(dock);

  const soundBtn = document.getElementById('tmSoundBtn');
  soundBtn.addEventListener('click', () => {
    soundMuted = !soundMuted;
    localStorage.setItem(MUTE_KEY, soundMuted ? '1' : '0');
    soundBtn.innerHTML = `<i class="fa-solid ${soundMuted ? 'fa-volume-xmark text-gray-500 dark:text-gray-400' : 'fa-volume-high text-emerald-600 dark:text-emerald-400'}"></i>`;
    if (window.MonconUI && window.MonconUI.toast) {
      window.MonconUI.toast(soundMuted ? 'Sonido de alertas silenciado.' : 'Sonido de alertas activado.', 'info');
    }
  });

  const permBtn = document.getElementById('tmPermBtn');
  if ('Notification' in window && Notification.permission === 'default') {
    permBtn.classList.remove('hidden');
    permBtn.addEventListener('click', async () => {
      const res = await Notification.requestPermission();
      if (res === 'granted') {
        permBtn.classList.add('hidden');
        if (window.MonconUI && window.MonconUI.toast) {
          window.MonconUI.toast('Alertas de navegador activadas para nuevos reportes de terreno.', 'success');
        }
      }
    });
  }

  const migBtn = document.getElementById('tmMigrateBtn');
  if (migBtn) {
    migBtn.addEventListener('click', migrateLegacyBase64Photos);
  }
}

function dataUrlToBlob(dataUrl) {
  const parts = dataUrl.split(',');
  const mime = (parts[0].match(/:(.*?);/) || [])[1] || 'image/jpeg';
  const bin = atob(parts[1]);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

function updateMigrateButtonVisibility() {
  const migBtn = document.getElementById('tmMigrateBtn');
  const migLbl = document.getElementById('tmMigrateLabel');
  if (!migBtn) return;
  const isSparkFree = ((CONFIG_PLANTA.terreno && CONFIG_PLANTA.terreno.modoStorage) || 'spark_free') === 'spark_free';
  const isAdmin = window.MonconAuth && window.MonconAuth.role === 'administrador';
  if (!isAdmin || isSparkFree) {
    migBtn.classList.add('hidden');
    return;
  }
  const legacyIds = Object.keys(latestFindingsMap).filter((id) => {
    const f = latestFindingsMap[id];
    return f && typeof f.foto === 'string' && f.foto.startsWith('data:image/');
  });
  if (legacyIds.length > 0) {
    migBtn.classList.remove('hidden');
    if (migLbl) migLbl.textContent = `Optimizar ${legacyIds.length} foto${legacyIds.length > 1 ? 's' : ''} Base64`;
  } else {
    migBtn.classList.add('hidden');
  }
}

async function migrateLegacyBase64Photos() {
  const legacyIds = Object.keys(latestFindingsMap).filter((id) => {
    const f = latestFindingsMap[id];
    return f && typeof f.foto === 'string' && f.foto.startsWith('data:image/');
  });
  if (!legacyIds.length) return;

  const ok = window.MonconUI && typeof window.MonconUI.confirm === 'function'
    ? await window.MonconUI.confirm(
        `Se migrarán ${legacyIds.length} fotos antiguas en Base64 a Firebase Storage para acelerar la carga de la página. No se perderá ninguna foto.`,
        { title: 'Optimizar fotos históricas', confirmText: 'Migrar ahora' }
      )
    : true;
  if (!ok) return;

  const migBtn = document.getElementById('tmMigrateBtn');
  const migLbl = document.getElementById('tmMigrateLabel');
  if (migBtn) migBtn.disabled = true;

  const BATCH_SIZE = 5;
  const totalBatches = Math.ceil(legacyIds.length / BATCH_SIZE);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let done = 0;
  let failed = 0;

  for (let b = 0; b < totalBatches; b++) {
    const start = b * BATCH_SIZE;
    const chunk = legacyIds.slice(start, start + BATCH_SIZE);
    for (let j = 0; j < chunk.length; j++) {
      const id = chunk[j];
      const idxGlobal = start + j + 1;
      const f = latestFindingsMap[id];
      if (migLbl) migLbl.textContent = `Lote ${b + 1}/${totalBatches} (${idxGlobal}/${legacyIds.length})...`;
      try {
        const blob = dataUrlToBlob(f.foto);
        const { storage, storageRef, uploadBytesResumable, getDownloadURL } = await cargarStorage();
        const sRef = storageRef(storage, `${STORAGE_ROOT}/${id}/legacy.jpg`);
        await new Promise((resolve, reject) => {
          const task = uploadBytesResumable(sRef, blob, { contentType: blob.type || 'image/jpeg', cacheControl: 'public, max-age=31536000' });
          task.on('state_changed', null, reject, resolve);
        });
        const url = await getDownloadURL(sRef);
        if (!url || !/^https:\/\//i.test(url)) {
          throw new Error(`URL de Storage inválida para ${id}`);
        }
        await update(ref(db, `${NODE_HALLAZGOS}/${id}`), { foto: url });
        done++;
      } catch (err) {
        failed++;
        console.error('Error migrando foto (se conserva la original):', id, err);
      }
      await sleep(400);
    }
  }
  if (migBtn) migBtn.disabled = false;
  updateMigrateButtonVisibility();
  if (window.MonconUI && window.MonconUI.toast) {
    const sufijo = failed > 0 ? ` (${failed} fallaron y se conservaron)` : '';
    window.MonconUI.toast(`Optimización completada: ${done}/${legacyIds.length} fotos movidas a Firebase Storage${sufijo}.`, failed > 0 ? 'warning' : 'success');
  }
}

function renderPanchaCardHtml(finding) {
  const p = finding && finding.pancha ? finding.pancha : null;
  const espAuto = resolverEspecialista(finding);
  const canRun = window.MonconAuth && (window.MonconAuth.role === 'administrador' || window.MonconAuth.role === 'analista');

  let contentHtml = '';
  if (p && p.estado === 'listo') {
    const sev = String(p.severidadSugerida || 'ALERTA').toUpperCase();
    const sevCls = sev === 'CRITICO' || sev === 'DETENIDO'
      ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-200 border-rose-300 dark:border-rose-400/40'
      : (sev === 'NORMAL'
          ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-200 border-emerald-300 dark:border-emerald-400/40'
          : 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-400/40');
    const causas = Array.isArray(p.causasProbables) ? p.causasProbables : [];
    const puntos = Array.isArray(p.puntosVerificar) ? p.puntosVerificar : [];

    contentHtml = `
      <div class="space-y-2.5 text-xs">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-2 py-0.5 rounded-md border font-bold ${sevCls}">Severidad sugerida: ${escapeHtml(sev)}</span>
          <span class="px-2 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 font-semibold">${escapeHtml(p.especialistaNombre || espAuto.nombre)}</span>
        </div>
        ${causas.length ? `
          <div>
            <div class="font-semibold text-gray-700 dark:text-gray-300 mb-1">Causas probables</div>
            <ul class="list-disc pl-4 space-y-0.5 text-gray-800 dark:text-gray-200">
              ${causas.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}
            </ul>
          </div>` : ''}
        ${puntos.length ? `
          <div>
            <div class="font-semibold text-gray-700 dark:text-gray-300 mb-1">Puntos a verificar</div>
            <ul class="list-disc pl-4 space-y-0.5 text-gray-800 dark:text-gray-200">
              ${puntos.map((pt) => `<li>${escapeHtml(pt)}</li>`).join('')}
            </ul>
          </div>` : ''}
        ${p.recomendacion ? `
          <div class="rounded-md bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-2.5 text-gray-800 dark:text-gray-200">
            <span class="font-semibold text-blue-700 dark:text-blue-400">Recomendación: </span>${escapeHtml(p.recomendacion)}
          </div>` : ''}
      </div>
    `;
  } else if (p && p.estado === 'error') {
    contentHtml = `<p class="text-xs text-amber-800 dark:text-amber-200 font-medium">${escapeHtml(getMensajeFalloTotal())}</p>`;
  } else {
    contentHtml = `<p class="text-xs text-gray-600 dark:text-gray-400">Apoyo diagnóstico disponible (${escapeHtml(espAuto.etiquetaCorta)}).</p>`;
  }

  const actionsHtml = canRun && finding && finding.id
    ? `
      <div class="flex items-center gap-1.5">
        <button type="button" data-pancha-run="vibraciones" class="px-2 py-1 rounded-md border border-gray-300 dark:border-gray-800 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-800 dark:text-gray-200 text-[11px] font-semibold">
          <i class="fa-solid fa-wave-square mr-1"></i>Vibraciones
        </button>
        <button type="button" data-pancha-run="lubricantes" class="px-2 py-1 rounded-md border border-gray-300 dark:border-gray-800 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-800 dark:text-gray-200 text-[11px] font-semibold">
          <i class="fa-solid fa-oil-can mr-1"></i>Lubricantes
        </button>
      </div>
    `
    : '';

  return `
    <div id="tmPanchaCard" class="rounded-lg bg-gray-50 dark:bg-gray-900/60 border border-blue-200 dark:border-blue-500/30 p-3.5 space-y-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="text-xs font-semibold text-blue-700 dark:text-blue-400 flex items-center gap-1.5">
          <i class="fa-solid fa-robot"></i>
          <span>Pancha · Asistente de Diagnóstico CPF</span>
        </div>
        ${actionsHtml}
      </div>
      <div id="tmPanchaContent">${contentHtml}</div>
    </div>
  `;
}

export function openTerrenoMediaModal(finding) {
  mountUiElements();
  const modal = document.getElementById('terrenoMediaModal');
  const title = document.getElementById('tmTitle');
  const meta = document.getElementById('tmMeta');
  const body = document.getElementById('tmBody');

  const mediaList = Array.isArray(finding.media) ? finding.media : [];
  const tipoTxt = finding.tipoEquipo ? ` · ${finding.tipoEquipo}` : '';
  title.textContent = `${finding.equipo || 'Hallazgo'}${tipoTxt} — ${finding.area || ''} (${finding.criticidad || ''})`;
  const gpsTxt = finding.ubicacion && finding.ubicacion.lat
    ? ` · GPS: ${finding.ubicacion.lat}, ${finding.ubicacion.lng}`
    : '';
  meta.textContent = `${finding.fecha || ''} ${finding.hora || ''} · ${finding.autor || 'Terreno'}${gpsTxt}`;

  let html = '';
  if (finding.descripcion) {
    html += `<div class="rounded-md bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-3.5 text-sm text-gray-900 dark:text-gray-100">${escapeHtml(finding.descripcion)}</div>`;
  }

  // Asistencia Pancha (apoyo diagnóstico no bloqueante)
  html += renderPanchaCardHtml(finding);

  // Control Valor MONCON: Falla Evitada (visible para analistas y administradores)
  const canEditMoncon = window.MonconAuth && (window.MonconAuth.role === 'administrador' || window.MonconAuth.role === 'analista');
  if (canEditMoncon && finding.id) {
    const checked = finding.fallaEvitada === true ? 'checked' : '';
    const hrs = Number(finding.horasEvitadas) || (String(finding.criticidad || '').toUpperCase() === 'CRITICO' ? 8 : 4);
    html += `
      <div class="rounded-md bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/30 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <label class="inline-flex items-center gap-2 font-semibold text-emerald-800 dark:text-emerald-200 cursor-pointer">
          <input id="tmAvoidedCheck" type="checkbox" ${checked} class="rounded-sm border-emerald-400" />
          <span><i class="fa-solid fa-shield-halved mr-1"></i>Marcar como falla evitada (valor MONCON)</span>
        </label>
        <div class="flex items-center gap-2">
          <span class="text-gray-700 dark:text-gray-300">Horas prevenidas:</span>
          <input id="tmAvoidedHours" type="number" min="1" max="500" value="${hrs}" class="w-16 rounded-md bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-700 px-2 py-1 text-xs text-gray-900 dark:text-gray-50 text-center" />
          <button id="tmAvoidedSave" type="button" class="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold">Guardar</button>
        </div>
      </div>
    `;
  }

  if (mediaList.length) {
    const photos = mediaList.filter((m) => m && (m.tipo === 'image' || (m.pendiente === true && !m.url)));
    const videos = mediaList.filter((m) => m && m.tipo === 'video' && m.url);

    if (videos.length) {
      html += `<div class="space-y-3"><h4 class="text-xs font-semibold uppercase tracking-wider text-gray-700 dark:text-gray-300"><i class="fa-solid fa-video mr-1.5"></i>Videos (${videos.length}) — carga bajo demanda</h4>`;
      videos.forEach((v, i) => {
        const posterAttr = v.thumbUrl ? ` poster="${escapeHtml(v.thumbUrl)}"` : '';
        html += `
          <div class="rounded-md overflow-hidden bg-black border border-gray-200 dark:border-gray-800">
            <video controls preload="metadata" playsinline${posterAttr} class="w-full max-h-[55vh] mx-auto">
              <source src="${escapeHtml(v.url)}" type="${escapeHtml(v.mimeType || 'video/mp4')}" />
              Tu navegador no soporta reproducción de video.
            </video>
            <div class="px-3 py-2 bg-gray-900 text-[11px] text-gray-300 flex items-center justify-between">
              <span>Video ${i + 1}${v.durationSec ? ` · ${v.durationSec} s` : ''}</span>
              <span>${formatBytes(v.sizeBytes)}</span>
            </div>
          </div>
        `;
      });
      html += `</div>`;
    }

    if (photos.length) {
      html += `<div class="space-y-2"><h4 class="text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-400"><i class="fa-solid fa-images mr-1.5"></i>Fotos (${photos.length})</h4>`;
      html += `<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">`;
      photos.forEach((p, i) => {
        const tag = p.etiqueta
          ? `<div class="px-2.5 py-1 bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[11px] font-semibold border-b border-gray-200 dark:border-gray-800"><i class="fa-solid fa-id-card mr-1"></i>${escapeHtml(p.etiqueta)}</div>`
          : '';
        const local = p.originalLocal === true && p.id
          ? ` data-original-local="${escapeHtml(p.id)}"${p.tipoOriginal === 'video' ? ' data-tipo-original="video"' : ''}`
          : '';
        if (!p.url) {
          // Pendiente de subir (sin URL ni Base64): si este dispositivo la tomó, se muestra el original local
          html += `
          <div${local} class="block rounded-md overflow-hidden border border-dashed border-amber-300 bg-amber-50 dark:bg-amber-500/10">
            ${tag}
            <img src="" alt="${escapeHtml(p.etiqueta || 'Foto ' + (i + 1))}" class="hidden w-full max-h-80 object-contain bg-black" />
            <p data-pendiente-txt="1" class="p-4 text-center text-xs text-amber-900 dark:text-amber-200"><i class="fa-solid fa-cloud-arrow-up mr-1.5"></i>Foto pendiente de subir: está en el teléfono que la tomó y se sube sola al volver la conexión.</p>
          </div>
        `;
          return;
        }
        html += `
          <a href="${escapeHtml(p.url)}"${local} target="_blank" rel="noopener" class="block rounded-md overflow-hidden border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 hover:border-blue-500 transition">
            ${tag}
            <img src="${escapeHtml(visorCloudinary(p.url))}" loading="lazy" alt="${escapeHtml(p.etiqueta || 'Foto ' + (i + 1))}" class="w-full max-h-80 object-contain bg-black" />
          </a>
        `;
      });
      html += `</div></div>`;
    }
  } else if (finding.foto) {
    html += `<img src="${escapeHtml(visorCloudinary(finding.foto))}" alt="Evidencia" class="max-h-[70vh] mx-auto rounded-md border border-gray-200 dark:border-gray-800" />`;
  } else {
    html += `<p class="text-xs text-gray-600 dark:text-gray-400">Este hallazgo no tiene archivos multimedia adjuntos.</p>`;
  }

  body.innerHTML = html;
  // Adjuntos de Plan Spark: si el original está en este teléfono, se muestra ese
  if (body.querySelector('[data-original-local]')) {
    import('./terreno-originales.js?v=2027-01-02v1').then((m) => m.mejorarVistaConOriginales(body)).catch(() => {});
  }

  const saveAvoidedBtn = document.getElementById('tmAvoidedSave');
  if (saveAvoidedBtn && finding.id) {
    saveAvoidedBtn.addEventListener('click', async () => {
      const isAvoided = Boolean(document.getElementById('tmAvoidedCheck')?.checked);
      const hours = Math.max(0, Number(document.getElementById('tmAvoidedHours')?.value || 0));
      try {
        await update(ref(db, `${NODE_HALLAZGOS}/${finding.id}`), {
          fallaEvitada: isAvoided,
          horasEvitadas: isAvoided ? hours : 0
        });
        if (window.MonconUI && window.MonconUI.toast) {
          window.MonconUI.toast(isAvoided ? `Falla evitada registrada (${hours} h prevenidas).` : 'Marca de falla evitada removida.', 'success');
        }
      } catch (e) {
        if (window.MonconUI && window.MonconUI.toast) {
          window.MonconUI.toast('No se pudo guardar el valor de falla evitada.', 'error');
        }
      }
    });
  }

  // Botones manuales de Pancha (Lubricantes / Vibraciones)
  body.querySelectorAll('[data-pancha-run]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const esp = btn.getAttribute('data-pancha-run') || '';
      const box = document.getElementById('tmPanchaContent');
      if (box) box.innerHTML = `<p class="text-xs text-cyan-300"><i class="fa-solid fa-spinner fa-spin mr-1.5"></i>Consultando asistente...</p>`;
      const res = await enriquecerHallazgoAsync(finding.id, finding, { especialista: esp });
      const updatedFinding = { ...finding, pancha: res.pancha };
      openTerrenoMediaModal(updatedFinding);
    });
  });

  modal.classList.remove('hidden');
}

function patchOpenPhotoViewer() {
  const original = window.openPhotoViewer;
  window.openPhotoViewer = function patchedOpenPhotoViewer(id, ...resto) {
    const f = latestFindingsMap[id];
    if (f && Array.isArray(f.media) && f.media.length > 0) {
      openTerrenoMediaModal(f);
      return;
    }
    if (typeof original === 'function') {
      original(id, ...resto);
    }
  };
  window.openTerrenoMediaModal = openTerrenoMediaModal;
}

function startRealtimeBridge() {
  mountUiElements();
  patchOpenPhotoViewer();

  // Antes bajaba el nodo completo de hallazgos en cada visita. Ahora: histórico
  // desde la copia local de 6 h (la misma de la bitácora) y en vivo solo los
  // ACTIVOS, que es donde llega todo reporte nuevo de terreno.
  let historico = {};
  leerConCache({
    clave: 'rtdb_hallazgos_historico',
    consulta: ref(db, NODE_HALLAZGOS),
    ttlMs: TTL_LECTURA.hallazgosHistorico,
    alRecibir: (val) => {
      historico = val || {};
      latestFindingsMap = { ...historico, ...activosVivo };
      updateMigrateButtonVisibility();
    }
  });
  let activosVivo = {};

  escuchar(() => onValue(query(ref(db, NODE_HALLAZGOS), orderByChild('estado'), equalTo(ESTADO_HALLAZGO_ACTIVO)), (snap) => {
    const data = snap.val() || {};
    activosVivo = data;
    latestFindingsMap = { ...historico, ...data };
    updateMigrateButtonVisibility();
    const ids = Object.keys(data);

    if (!initialized) {
      ids.forEach((id) => knownIds.add(id));
      initialized = true;
      return;
    }

    const newIds = ids.filter((id) => !knownIds.has(id));
    newIds.forEach((id) => {
      knownIds.add(id);
      const f = data[id];
      if (!f) return;
      if (f.origen === 'pwa_terreno') {
        playSoftBeep();
        if (window.MonconUI && window.MonconUI.toast) {
          window.MonconUI.toast(
            `Nuevo reporte de terreno: ${f.equipo} (${f.area || ''}) — ${f.criticidad || 'ALERTA'}`,
            f.criticidad === 'CRITICO' ? 'error' : 'info'
          );
        }
        showBrowserNotification(f);

        const canEnrich = window.MonconAuth && (window.MonconAuth.role === 'administrador' || window.MonconAuth.role === 'analista');
        if (canEnrich && !f.pancha && !panchaInFlight.has(id)) {
          panchaInFlight.add(id);
          enriquecerHallazgoAsync(id, f)
            .catch(() => {})
            .finally(() => panchaInFlight.delete(id));
        }
      }
    });
  }, () => {}));
}

if (window.MonconAuth && window.MonconAuth.user) {
  startRealtimeBridge();
} else {
  document.addEventListener('moncon-auth-ready', startRealtimeBridge, { once: true });
}
