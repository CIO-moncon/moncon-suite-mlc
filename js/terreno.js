// ============================================================================
// Controlador Principal — PWA Terreno (Sistema CPF)
// Sin distinción de roles internos: todo usuario autenticado y activo puede
// registrar hallazgos en terreno (offline-first, voz, atajos, tips, multimedia)
// ============================================================================

import { db, ref, get, update, query, orderByChild, equalTo } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import {
  saveReportWithMedia,
  listReports,
  deleteReport,
  saveCatalogCache,
  getCatalogCache
} from './terreno-db.js?v=2026-12-30v1';
import { processSelectedFiles, formatBytes, isSlowConnection } from './terreno-media.js?v=2026-12-30v2';
import {
  syncPendingQueue,
  syncSingleReport,
  onSyncChange,
  initAutoSync,
  registerBackgroundSync
} from './terreno-sync.js?v=2027-01-02v2';
import { leerTermografiaUniversal } from './termografia-universal.js?v=2026-12-26r31';
import { ensureLeaflet } from './vendor-loader.js?v=2026-12-30v1';

// Escapa texto que viene del catálogo compartido (Excel/RTDB) o de la cola local antes de usarlo en innerHTML.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

window.MonconTermografiaUniversal = leerTermografiaUniversal;

const MH_REGEX = CONFIG_PLANTA.firebase.reglaMh.expresion || /^MH\d{3,6}[A-Z]?$/;
const CFG_TERRENO = CONFIG_PLANTA.terreno || {};
const DRAFT_KEY = 'moncon_terreno_draft_v1';
const NODE_HALLAZGOS = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones && CONFIG_PLANTA.firebase.colecciones.hallazgos) || 'moncon_hallazgos_v4';

let currentCriticidad = 'ALERTA';
let currentCondOp = 'Plena carga';
let currentSafetyRisk = 'MEDIO';
let safetyMedia = [];
let safetyGps = null;
let safetySpeechRecognition = null;
let isRecordingSafetyVoice = false;
let stagedMedia = [];
let currentGps = null;
let activosMap = {};
let deferredInstallPrompt = null;
let speechRecognition = null;
let isRecordingVoice = false;
let terrenoMap = null;
let leafletLoadingPromise = null;
let wakeLockSentinel = null;
let wakeLockWanted = false;
let draftTimer = null;

const $ = (id) => document.getElementById(id);

function notify(msg, type = 'info') {
  if (window.MonconUI && typeof window.MonconUI.toast === 'function') {
    window.MonconUI.toast(msg, type);
  } else {
    console.log(`[${type}] ${msg}`);
  }
}

function formatLocalDateDDMMYY(date = new Date()) {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yy = String(date.getFullYear()).slice(-2);
  return `${dd}-${mm}-${yy}`;
}

function formatLocalTimeHHMM(date = new Date()) {
  const hh = String(date.getHours()).padStart(2, '0');
  const mi = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mi}`;
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('No se pudo registrar sw.js:', err);
    });
  }
}

function setupInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const btn = $('tInstallBtn');
    if (btn) btn.classList.remove('hidden');
  });

  const btn = $('tInstallBtn');
  if (btn) {
    btn.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      btn.classList.add('hidden');
    });
  }
}

function updateNetworkBadge() {
  const badge = $('tNetBadge');
  if (!badge) return;
  if (navigator.onLine) {
    badge.className = 'inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30';
    badge.innerHTML = '<span class="w-2 h-2 rounded-full bg-emerald-400"></span><span>En línea</span>';
  } else {
    badge.className = 'inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30';
    badge.innerHTML = '<span class="w-2 h-2 rounded-full bg-amber-400"></span><span>Sin conexión</span>';
  }
}

function populateAreas() {
  const targets = [$('tArea'), $('tRouteArea'), $('sArea')].filter(Boolean);
  targets.forEach((sel) => {
    sel.innerHTML = '<option value="">Seleccionar área...</option>';
    (CONFIG_PLANTA.areas || []).forEach((a) => {
      const opt = document.createElement('option');
      opt.value = a.codigo;
      opt.textContent = `${a.etiqueta} — ${a.proceso}`;
      sel.appendChild(opt);
    });
  });
}

function populateModosFalla() {
  const sel = $('tModoFalla');
  if (!sel) return;
  sel.innerHTML = '<option value="">Sin especificar</option>';
  const modos = Array.isArray(CONFIG_PLANTA.modosFallaIso14224) ? CONFIG_PLANTA.modosFallaIso14224 : [];
  modos.forEach((m) => {
    const opt = document.createElement('option');
    const code = typeof m === 'string' ? m : (m.codigo || m.id || m.nombre || '');
    const label = typeof m === 'string' ? m : (m.etiqueta || m.nombre || code);
    opt.value = code;
    opt.textContent = label;
    sel.appendChild(opt);
  });
}

function saveDraftDebounced() {
  if (draftTimer) clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    try {
      const payload = {
        equipo: ($('tEquipo')?.value || '').trim(),
        tipoEquipo: ($('tTipoEquipo')?.value || '').trim(),
        area: $('tArea')?.value || '',
        tecnica: $('tTecnica')?.value || 'Inspección Visual',
        componente: ($('tComponente')?.value || '').trim(),
        criticidad: currentCriticidad,
        condicionOperacional: currentCondOp,
        modoFalla: $('tModoFalla')?.value || '',
        valorAntes: ($('tValorAntes')?.value || '').trim(),
        descripcion: ($('tDescripcion')?.value || '').trim(),
        savedAt: Date.now()
      };
      const hasData = Boolean(payload.equipo || payload.descripcion || payload.valorAntes || payload.componente);
      if (hasData) {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
      } else {
        localStorage.removeItem(DRAFT_KEY);
      }
    } catch (e) {}
  }, 350);
}

function clearDraft(resetForm = false) {
  try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
  const banner = $('tDraftBanner');
  if (banner) banner.classList.add('hidden');
  if (resetForm && $('terrenoForm')) {
    $('terrenoForm').reset();
    currentCriticidad = 'ALERTA';
    currentCondOp = 'Plena carga';
    document.querySelectorAll('#tCritGroup .crit-btn').forEach((b) => {
      b.dataset.active = b.dataset.crit === 'ALERTA' ? 'true' : 'false';
    });
    document.querySelectorAll('#tCondOpGroup .cond-btn').forEach((b) => {
      b.dataset.active = b.dataset.condOp === 'Plena carga' ? 'true' : 'false';
    });
    updateContextualTip();
  }
}

function restoreDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return;
    const d = JSON.parse(raw);
    if (!d || (!d.equipo && !d.descripcion && !d.valorAntes)) return;
    if ($('tEquipo') && d.equipo) $('tEquipo').value = d.equipo;
    if ($('tTipoEquipo') && d.tipoEquipo) $('tTipoEquipo').value = d.tipoEquipo;
    if ($('tArea') && d.area) $('tArea').value = d.area;
    if ($('tTecnica') && d.tecnica) $('tTecnica').value = d.tecnica;
    if ($('tComponente') && d.componente) $('tComponente').value = d.componente;
    if ($('tModoFalla') && d.modoFalla) $('tModoFalla').value = d.modoFalla;
    if ($('tValorAntes') && d.valorAntes) $('tValorAntes').value = d.valorAntes;
    if ($('tDescripcion') && d.descripcion) $('tDescripcion').value = d.descripcion;
    if (d.criticidad) {
      currentCriticidad = d.criticidad;
      document.querySelectorAll('#tCritGroup .crit-btn').forEach((b) => {
        b.dataset.active = b.dataset.crit === currentCriticidad ? 'true' : 'false';
      });
    }
    if (d.condicionOperacional) {
      currentCondOp = d.condicionOperacional;
      document.querySelectorAll('#tCondOpGroup .cond-btn').forEach((b) => {
        b.dataset.active = b.dataset.condOp === currentCondOp ? 'true' : 'false';
      });
    }
    const banner = $('tDraftBanner');
    if (banner) banner.classList.remove('hidden');
  } catch (e) {}
}

function updateWakeLockBtn() {
  const btn = $('tWakeLockBtn');
  if (!btn) return;
  const active = Boolean(wakeLockSentinel && !wakeLockSentinel.released);
  btn.dataset.active = active ? 'true' : 'false';
  btn.classList.toggle('bg-emerald-600/30', active);
  btn.classList.toggle('text-emerald-300', active);
  btn.classList.toggle('border-emerald-500/50', active);
  btn.title = active ? 'Pantalla siempre encendida (activa)' : 'Mantener pantalla encendida en ruta';
}

async function toggleWakeLock() {
  if (!('wakeLock' in navigator)) {
    notify('Tu navegador no soporta mantener la pantalla encendida.', 'info');
    return;
  }
  if (wakeLockSentinel && !wakeLockSentinel.released) {
    wakeLockWanted = false;
    try { await wakeLockSentinel.release(); } catch (e) {}
    wakeLockSentinel = null;
    updateWakeLockBtn();
    notify('Pantalla siempre encendida desactivada.', 'info');
    return;
  }
  try {
    wakeLockWanted = true;
    wakeLockSentinel = await navigator.wakeLock.request('screen');
    wakeLockSentinel.addEventListener('release', () => { updateWakeLockBtn(); });
    updateWakeLockBtn();
    notify('Pantalla siempre encendida activada para ruta en terreno.', 'success');
  } catch (e) {
    wakeLockWanted = false;
    notify('No se pudo activar pantalla encendida.', 'warning');
  }
}

async function updateStorageBar(reports = []) {
  const infoEl = $('tStorageInfo');
  const netEl = $('tNetTypeInfo');
  if (netEl) {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const eff = conn && conn.effectiveType ? String(conn.effectiveType).toUpperCase() : (navigator.onLine ? 'Online' : 'Offline');
    netEl.textContent = isSlowConnection() ? `Red: ${eff} (compresión alta)` : `Red: ${eff}`;
  }
  if (!infoEl) return;
  const pendingBytes = reports
    .filter((r) => r.status !== 'sent')
    .reduce((acc, r) => acc + (Number(r.totalMediaBytes) || 0), 0);
  try {
    if (navigator.storage && typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      const usedMB = ((est.usage || 0) / (1024 * 1024)).toFixed(1);
      const quotaMB = est.quota ? ((est.quota || 0) / (1024 * 1024)).toFixed(0) : '—';
      infoEl.innerHTML = `<i class="fa-solid fa-database mr-1.5 text-sky-400"></i>Cola: <strong>${formatBytes(pendingBytes)}</strong> · Uso local: ${usedMB} / ${quotaMB} MB`;
      return;
    }
  } catch (e) {}
  infoEl.innerHTML = `<i class="fa-solid fa-database mr-1.5 text-sky-400"></i>Peso pendiente en cola: <strong>${formatBytes(pendingBytes)}</strong>`;
}

async function openAsLeftModal() {
  const modal = $('tAsLeftModal');
  const sel = $('tAsLeftSelect');
  if (!modal || !sel) return;
  modal.classList.remove('hidden');
  if (!navigator.onLine) {
    sel.innerHTML = '<option value="">Requiere conexión para cargar hallazgos activos</option>';
    return;
  }
  sel.innerHTML = '<option value="">Cargando hallazgos activos...</option>';
  try {
    const snap = await get(query(ref(db, NODE_HALLAZGOS), orderByChild('estado'), equalTo('ACTIVO')));
    const data = snap.exists() ? snap.val() : {};
    const activos = Object.entries(data || {})
      .map(([id, h]) => ({ id, ...h }))
      .filter((h) => h.equipo && String(h.estado || 'ACTIVO').toUpperCase() !== 'RESUELTO')
      .sort((a, b) => (b.creadoEn || 0) - (a.creadoEn || 0));
    if (!activos.length) {
      sel.innerHTML = '<option value="">No hay hallazgos activos pendientes</option>';
      return;
    }
    sel.innerHTML = '<option value="">Seleccionar hallazgo activo...</option>';
    activos.forEach((h) => {
      const opt = document.createElement('option');
      opt.value = h.id;
      const desc = String(h.descripcion || h.sintoma || '').slice(0, 48);
      opt.textContent = `${h.equipo} (${h.criticidad || 'ALERTA'}) — ${desc}`;
      sel.appendChild(opt);
    });
  } catch (err) {
    sel.innerHTML = '<option value="">Error al cargar hallazgos activos</option>';
  }
}

async function handleAsLeftSubmit(e) {
  e.preventDefault();
  const id = ($('tAsLeftSelect')?.value || '').trim();
  const valorDespues = ($('tAsLeftValor')?.value || '').trim();
  const resultadoIntervencion = $('tAsLeftResultado')?.value || 'confirmada';
  const fallaEvitada = Boolean($('tAsLeftFallaEvitada')?.checked);
  const horasEvitadas = Number($('tAsLeftHoras')?.value || 0) || 0;
  const notaCierre = ($('tAsLeftNota')?.value || '').trim();

  if (!id || !valorDespues) {
    notify('Selecciona un hallazgo e ingresa la lectura As-Left.', 'warning');
    return;
  }
  if (!navigator.onLine) {
    notify('Necesitas conexión para guardar la certificación Post-Partida.', 'warning');
    return;
  }
  const btn = $('tAsLeftSubmitBtn');
  if (btn) btn.disabled = true;
  try {
    const authApi = window.MonconAuth || {};
    const user = authApi.user || {};
    const profile = authApi.profile || {};
    const ahora = new Date();
    await update(ref(db, `${NODE_HALLAZGOS}/${id}`), {
      estado: 'RESUELTO',
      condicion: 'RESUELTO',
      valorDespues,
      resultadoIntervencion,
      fallaEvitada,
      horasEvitadas,
      comentarioCierre: notaCierre,
      fechaCierre: formatLocalDateDDMMYY(ahora),
      resueltoEn: ahora.getTime(),
      resueltoPor: profile.nombre || user.displayName || user.email || 'Técnico Terreno',
      origenCierre: 'pwa_terreno'
    });
    notify('Certificación Post-Partida (As-Left) guardada.', 'success');
    $('tAsLeftForm')?.reset();
    $('tAsLeftModal')?.classList.add('hidden');
  } catch (err) {
    console.error(err);
    notify('No se pudo guardar la certificación As-Left.', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function saveQuickOkInspection(mh, area, tipoEquipo) {
  const now = new Date();
  const authApi = window.MonconAuth || {};
  const user = authApi.user || {};
  const profile = authApi.profile || {};
  const report = {
    id: `TER-${now.getTime()}-${mh}`,
    equipo: mh,
    tipoEquipo: tipoEquipo || '',
    area,
    tecnica: 'Inspección Visual',
    componente: 'Conjunto completo',
    criticidad: 'NORMAL',
    condicion: 'ACTIVO',
    fecha: formatLocalDateDDMMYY(now),
    hora: formatLocalTimeHHMM(now),
    descripcion: 'Inspección de ruta en terreno: equipo operando en condición NORMAL, sin novedad.',
    ubicacion: currentGps,
    autor: profile.nombre || user.displayName || user.email || 'Técnico Terreno',
    autorEmail: user.email || profile.email || '',
    autorUid: user.uid || '',
    mediaCount: 0,
    status: 'offline',
    progress: 0,
    retries: 0,
    lastError: '',
    createdAt: now.getTime()
  };
  await saveReportWithMedia(report, []);
  await renderQueue();
  registerBackgroundSync();
  if (navigator.onLine) {
    syncPendingQueue();
    notify(`Ruta OK registrada para ${mh}. Sincronizando...`, 'success');
  } else {
    notify(`Ruta OK guardada sin conexión para ${mh}.`, 'success');
  }
}

function renderRouteEquipos() {
  const listEl = $('tRouteList');
  const selArea = $('tRouteArea') ? $('tRouteArea').value : '';
  if (!listEl) return;
  if (!selArea) {
    listEl.innerHTML = '<div class="terreno-card rounded-2xl border border-slate-700/70 p-5 text-center text-xs text-slate-400">Elige un área arriba para ver sus equipos MH de ruta.</div>';
    return;
  }

  const mhs = Object.keys(activosMap)
    .filter((mh) => {
      if (!MH_REGEX.test(mh)) return false;
      const act = activosMap[mh] || {};
      const areaNorm = normalizeAreaCode(act.area || act.areaReal || '');
      return areaNorm === selArea;
    })
    .sort();

  if (!mhs.length) {
    listEl.innerHTML = '<div class="terreno-card rounded-2xl border border-slate-700/70 p-5 text-center text-xs text-slate-400">No hay equipos MH registrados en esta área en el catálogo.</div>';
    return;
  }

  listEl.innerHTML = '';
  mhs.forEach((mh) => {
    const act = activosMap[mh] || {};
    const tipo = getEquipoTipo(act, mh);
    const card = document.createElement('div');
    card.className = 'terreno-card rounded-2xl border border-slate-700/70 p-3 flex items-center justify-between gap-2';
    card.innerHTML = `
      <div class="min-w-0">
        <div class="font-bold text-sm text-white">${esc(mh)}</div>
        <div class="text-[11px] text-slate-300 truncate">${esc(tipo || 'Equipo MH')}</div>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        <button type="button" data-route-ok class="px-2.5 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/40 text-xs font-bold">
          <i class="fa-solid fa-check mr-1"></i>OK
        </button>
        <button type="button" data-route-find class="px-2.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-500/40 text-xs font-bold">
          <i class="fa-solid fa-triangle-exclamation mr-1"></i>Hallazgo
        </button>
      </div>
    `;
    card.querySelector('[data-route-ok]').addEventListener('click', async (ev) => {
      ev.currentTarget.disabled = true;
      ev.currentTarget.innerHTML = '<i class="fa-solid fa-check-double mr-1"></i>Listo';
      await saveQuickOkInspection(mh, selArea, tipo);
    });
    card.querySelector('[data-route-find]').addEventListener('click', () => {
      selectActivo(mh);
      switchTab('new');
      $('tDescripcion').focus();
    });
    listEl.appendChild(card);
  });
}

function renderShortcuts() {
  const box = $('tShortcutsContainer');
  if (!box) return;
  box.innerHTML = '';
  const list = CFG_TERRENO.atajosSintomas || [];
  list.forEach((txt) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip-btn text-[11px] px-2.5 py-1.5 rounded-full bg-slate-800 hover:bg-blue-600/30 text-slate-200 border border-slate-700 hover:border-blue-500/50';
    btn.textContent = `+ ${txt}`;
    btn.addEventListener('click', () => {
      const ta = $('tDescripcion');
      const cur = (ta.value || '').trim();
      ta.value = cur ? `${cur}. ${txt}` : txt;
      ta.focus();
    });
    box.appendChild(btn);
  });
}

function updateContextualTip() {
  const tipEl = $('tTipText');
  if (!tipEl) return;
  const tecnica = $('tTecnica') ? $('tTecnica').value : '';
  const critTip = (CFG_TERRENO.tipsCriticidad || {})[currentCriticidad] || '';
  const tecTip = (CFG_TERRENO.tipsTecnica || {})[tecnica] || '';
  const mh = ($('tEquipo').value || '').trim().toUpperCase();
  const activo = activosMap[mh];

  const parts = [];
  if (activo && activo.descripcion) {
    parts.push(`Equipo detectado: ${activo.descripcion}${activo.area ? ` (${activo.area})` : ''}.`);
  }
  if (critTip) parts.push(critTip);
  if (tecTip) parts.push(tecTip);
  tipEl.textContent = parts.join(' ') || 'Completa equipo MH, descripción y agrega foto o video de respaldo.';
}

async function loadActivosCatalog() {
  // 1. Cargar primero desde caché offline (instantáneo)
  const cached = await getCatalogCache('activos_criticos');
  if (cached && typeof cached === 'object') {
    activosMap = cached;
    fillEquiposDatalist();
  }

  // 2. Si hay conexión, refrescar desde Firebase RTDB
  if (navigator.onLine) {
    try {
      const snap = await get(ref(db, CONFIG_PLANTA.firebase.colecciones.activosCriticos || 'activos_criticos'));
      const val = snap.val();
      if (val && typeof val === 'object') {
        activosMap = val;
        await saveCatalogCache('activos_criticos', val);
        fillEquiposDatalist();
      }
    } catch (e) {
      console.warn('Usando catálogo de equipos en caché offline:', e);
    }
  }
}

function normalizeAreaCode(rawArea) {
  if (!rawArea) return '';
  const target = String(rawArea).trim().toUpperCase();
  const areas = CONFIG_PLANTA.areas || [];
  for (const a of areas) {
    if (String(a.codigo).toUpperCase() === target || String(a.etiqueta).toUpperCase() === target) return a.codigo;
    if (Array.isArray(a.alias) && a.alias.some((al) => String(al).trim().toUpperCase() === target)) return a.codigo;
  }
  return '';
}

function getEquipoTipo(act, mhCode = '') {
  if (!act || typeof act !== 'object') return '';
  const GENERIC = new Set(['ACTIVO', 'EQUIPO', 'SIN DATO', 'N/A', 'NA', '-', '—']);
  const mhUpper = String(mhCode || act.codigo || act.mh || '').trim().toUpperCase();
  const candidates = [act.tipoEquipo, act.equipoTipo, act.descripcion, act.nombre, act.tipo];
  for (const raw of candidates) {
    let txt = String(raw || '').trim();
    if (!txt) continue;
    if (GENERIC.has(txt.toUpperCase())) continue;
    if (mhUpper) {
      const esc = mhUpper.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      txt = txt.replace(new RegExp(`^${esc}\\s*[-–—:|/]*\\s*`, 'i'), '').trim();
    }
    if (!txt || txt.toUpperCase() === mhUpper || GENERIC.has(txt.toUpperCase())) continue;
    return txt;
  }
  return '';
}

function selectActivo(mh) {
  const act = activosMap[mh] || {};
  $('tEquipo').value = mh;
  const tipo = getEquipoTipo(act, mh);
  if ($('tTipoEquipo') && tipo) $('tTipoEquipo').value = tipo;
  const areaNorm = normalizeAreaCode(act.area || act.areaReal || act.ubicacion || '');
  if ($('tArea') && areaNorm) $('tArea').value = areaNorm;

  const hint = $('tEquipoHint');
  if (hint) {
    hint.textContent = tipo ? `✓ ${mh} · ${tipo}${areaNorm ? ` (${areaNorm})` : ''}` : `✓ ${mh} seleccionado`;
    hint.className = 'text-[11px] text-emerald-400 mt-1';
  }
  const resultsEl = $('tEquipoResults');
  if (resultsEl) resultsEl.classList.add('hidden');
  updateContextualTip();
}

function renderEquipoSuggestions(rawQuery) {
  const resultsEl = $('tEquipoResults');
  if (!resultsEl) return;
  const q = String(rawQuery || '').trim().toUpperCase();
  if (q.length < 2) {
    resultsEl.classList.add('hidden');
    return;
  }

  const matches = Object.keys(activosMap)
    .filter((mh) => {
      if (!MH_REGEX.test(mh)) return false;
      const act = activosMap[mh] || {};
      const desc = `${mh} ${getEquipoTipo(act)} ${act.area || ''}`.toUpperCase();
      return desc.includes(q);
    })
    .sort()
    .slice(0, 12);

  if (!matches.length) {
    resultsEl.classList.add('hidden');
    return;
  }

  resultsEl.innerHTML = '';
  matches.forEach((mh) => {
    const act = activosMap[mh] || {};
    const tipo = getEquipoTipo(act);
    const area = normalizeAreaCode(act.area || act.areaReal || '') || act.area || '';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'w-full text-left px-3.5 py-2.5 hover:bg-blue-600/25 active:bg-blue-600/40 flex items-center justify-between gap-2';
    btn.innerHTML = `
      <div class="min-w-0">
        <div class="text-sm font-bold text-white">${esc(mh)}</div>
        <div class="text-[11px] text-slate-300 truncate">${esc(tipo || 'Sin descripción')}</div>
      </div>
      <span class="shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-sm bg-slate-800 text-blue-300 border border-slate-700">${esc(area || 'Área')}</span>
    `;
    btn.addEventListener('click', () => selectActivo(mh));
    resultsEl.appendChild(btn);
  });
  resultsEl.classList.remove('hidden');
}

function fillEquiposDatalist() {
  // Mantiene el catálogo listo para el buscador inteligente por subcadena
  const cur = $('tEquipo') ? $('tEquipo').value : '';
  if (cur && cur.trim().length >= 2) renderEquipoSuggestions(cur);
}

function setupVoiceDictation() {
  const btn = $('tVoiceBtn');
  const lbl = $('tVoiceLabel');
  if (!btn) return;

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    btn.addEventListener('click', () => {
      notify('Tu navegador no soporta dictado integrado. Usa el micrófono del teclado de tu teléfono.', 'info');
    });
    return;
  }

  speechRecognition = new SR();
  speechRecognition.lang = 'es-CL';
  speechRecognition.continuous = false;
  speechRecognition.interimResults = false;

  speechRecognition.onstart = () => {
    isRecordingVoice = true;
    btn.classList.add('mic-recording');
    if (lbl) lbl.textContent = 'Escuchando...';
  };

  speechRecognition.onend = () => {
    isRecordingVoice = false;
    btn.classList.remove('mic-recording');
    if (lbl) lbl.textContent = 'Dictar por voz';
  };

  speechRecognition.onerror = () => {
    isRecordingVoice = false;
    btn.classList.remove('mic-recording');
    if (lbl) lbl.textContent = 'Dictar por voz';
    notify('No se pudo usar el dictado por voz (puede requerir conexión). Usa el micrófono del teclado o los atajos.', 'warning');
  };

  speechRecognition.onresult = (event) => {
    const transcript = Array.from(event.results || [])
      .map((r) => r[0] && r[0].transcript)
      .filter(Boolean)
      .join(' ')
      .trim();
    if (transcript) {
      const ta = $('tDescripcion');
      const cur = (ta.value || '').trim();
      ta.value = cur ? `${cur} ${transcript}` : transcript;
    }
  };

  btn.addEventListener('click', () => {
    if (isRecordingVoice) {
      try { speechRecognition.stop(); } catch (e) {}
    } else {
      try { speechRecognition.start(); } catch (e) {}
    }
  });
}

function renderMediaPreviews() {
  const container = $('tMediaPreviewList');
  const counter = $('tMediaCount');
  const maxAdj = CFG_TERRENO.maxAdjuntos || 5;
  if (counter) counter.textContent = `${stagedMedia.length} / ${maxAdj} adjuntos`;
  if (!container) return;

  container.innerHTML = '';
  stagedMedia.forEach((m, idx) => {
    const card = document.createElement('div');
    card.className = 'relative rounded-xl overflow-hidden border border-slate-700 bg-slate-950 aspect-square';
    const thumb = m.thumbDataUrl && /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(String(m.thumbDataUrl))
      ? `<img src="${esc(m.thumbDataUrl)}" alt="Adjunto" class="w-full h-full object-cover" />`
      : `<div class="w-full h-full flex items-center justify-center text-slate-400"><i class="fa-solid fa-film text-2xl"></i></div>`;

    const badge = m.tipo === 'video'
      ? `<span class="absolute bottom-1 left-1 text-[10px] font-bold px-1.5 py-0.5 rounded-sm bg-black/75 text-purple-300"><i class="fa-solid fa-video mr-1"></i>${m.durationSec ? esc(m.durationSec) + 's' : 'Video'}</span>`
      : `<span class="absolute bottom-1 left-1 text-[10px] font-bold px-1.5 py-0.5 rounded-sm bg-black/75 ${m.etiqueta ? 'text-amber-300' : 'text-blue-300'}">${esc(m.etiqueta || formatBytes(m.sizeBytes))}</span>`;

    card.innerHTML = `
      ${thumb}
      ${badge}
      <button type="button" data-remove="${idx}" class="absolute top-1 right-1 w-6 h-6 rounded-full bg-rose-600 text-white text-xs flex items-center justify-center shadow-sm">
        <i class="fa-solid fa-xmark"></i>
      </button>
    `;
    card.querySelector('[data-remove]').addEventListener('click', () => {
      stagedMedia.splice(idx, 1);
      renderMediaPreviews();
    });
    container.appendChild(card);
  });
}

async function handleFileInput(e, etiqueta = '') {
  const files = e.target.files;
  if (!files || !files.length) return;
  const { processed, errors } = await processSelectedFiles(files, stagedMedia.length);
  e.target.value = '';
  if (processed.length) {
    if (etiqueta) processed.forEach((p) => { p.etiqueta = etiqueta; });
    stagedMedia = stagedMedia.concat(processed);
    renderMediaPreviews();
  }
  if (errors.length) {
    notify(errors[0], 'warning');
  }
}

function captureGps() {
  const statusEl = $('tGpsStatus');
  if (!('geolocation' in navigator)) {
    notify('Este dispositivo no soporta geolocalización.', 'warning');
    return;
  }
  if (statusEl) statusEl.textContent = 'Obteniendo ubicación GPS...';
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      currentGps = {
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
        accuracyM: Math.round(pos.coords.accuracy || 0)
      };
      if (statusEl) statusEl.textContent = `${currentGps.lat}, ${currentGps.lng} (±${currentGps.accuracyM} m)`;
      notify('Ubicación GPS capturada.', 'success');
    },
    () => {
      if (statusEl) statusEl.textContent = 'No se pudo obtener GPS (puedes continuar igual)';
      notify('No se pudo obtener GPS. El reporte se guardará sin coordenadas.', 'info');
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
  );
}

function statusBadgeHtml(rep) {
  if (rep.status === 'sent') {
    return '<span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"><i class="fa-solid fa-check mr-1"></i>Enviado</span>';
  }
  if (rep.status === 'syncing') {
    const pct = Math.max(0, Math.min(100, Number(rep.progress) || 0));
    return `<span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-300 border border-blue-500/30"><i class="fa-solid fa-spinner fa-spin mr-1"></i>Sincronizando ${pct}%</span>`;
  }
  if (rep.status === 'error') {
    return '<span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30"><i class="fa-solid fa-triangle-exclamation mr-1"></i>Error</span>';
  }
  return '<span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30"><i class="fa-solid fa-wifi mr-1"></i>Guardado sin conexión</span>';
}

async function renderQueue() {
  // La cola de fotos pendientes de la web (hallazgos.html) comparte IndexedDB; no es un reporte de Terreno
  const reports = (await listReports()).filter((r) => r.origen !== 'web_hallazgos');
  updateStorageBar(reports);
  const pendingCount = reports.filter((r) => r.status === 'offline' || r.status === 'error' || r.status === 'syncing').length;

  const badge = $('tPendingCountBadge');
  const banner = $('tQueueBanner');
  const bannerText = $('tQueueBannerText');

  if (badge) {
    badge.textContent = String(pendingCount);
    badge.classList.toggle('hidden', pendingCount === 0);
  }
  if (banner) {
    banner.classList.toggle('hidden', pendingCount === 0);
    if (bannerText) {
      bannerText.textContent = pendingCount === 1
        ? 'Tienes 1 reporte pendiente de sincronizar.'
        : `Tienes ${pendingCount} reportes pendientes de sincronizar.`;
    }
  }

  const listEl = $('tQueueList');
  if (!listEl) return;

  if (!reports.length) {
    listEl.innerHTML = '<div class="rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center text-xs text-slate-400">Aún no hay reportes guardados en este dispositivo.</div>';
    return;
  }

  listEl.innerHTML = '';
  reports.forEach((rep) => {
    const card = document.createElement('div');
    card.className = 'rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-2';
    const pct = Math.max(0, Math.min(100, Number(rep.progress) || 10));
    const progressBar = rep.status === 'syncing'
      ? `<div class="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden"><div class="h-full bg-blue-500 transition-all" style="width:${pct}%"></div></div>`
      : '';
    const errBox = rep.status === 'error' && rep.lastError
      ? `<p class="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-lg px-2.5 py-1.5">${esc(rep.lastError)}</p>`
      : '';
    const nLocales = rep.status === 'sent' ? Number(rep.originalesLocales) || 0 : 0;
    const localesBox = nLocales
      ? `<p class="text-[11px] text-amber-300"><i class="fa-solid fa-mobile-screen-button mr-1"></i>${nLocales === 1 ? '1 original guardado' : `${nLocales} originales guardados`} solo en este teléfono; la base tiene la miniatura.</p>`
      : '';
    const esSeguridad = rep.tipoReporte === 'SEGURIDAD';
    const retryBtn = (rep.status === 'error' || rep.status === 'offline')
      ? `<button type="button" data-retry="${esc(rep.id)}" class="text-xs font-semibold px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white"><i class="fa-solid fa-rotate mr-1"></i>Reintentar</button>`
      : '';
    const waBtn = esSeguridad
      ? `<button type="button" data-wa="${esc(rep.id)}" class="text-xs font-semibold px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white"><i class="fa-brands fa-whatsapp mr-1"></i>WhatsApp</button>`
      : '';
    const delBtn = rep.status === 'sent'
      ? `<button type="button" data-del="${esc(rep.id)}" class="text-xs text-slate-400 hover:text-rose-400 px-2 py-1">Limpiar</button>`
      : '';
    const headerTitle = esSeguridad
      ? `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded-sm bg-rose-600 text-white"><i class="fa-solid fa-shield-halved mr-1"></i>SEGURIDAD ${esc(rep.riesgo || 'MEDIO')}</span><span class="font-bold text-sm text-white">${esc(rep.area)}</span>${rep.lugar ? `<span class="text-[11px] text-slate-400">· ${esc(rep.lugar)}</span>` : ''}`
      : `<span class="font-bold text-sm text-white">${esc(rep.equipo)}</span><span class="text-[11px] text-slate-400">${esc(rep.area)}</span>`;
    const metaLinea = esSeguridad
      ? `${esc(rep.fecha)} ${esc(rep.hora || '')} · ${esc(rep.tipoCondicion || 'Condición insegura')}${rep.equipo ? ` · ${esc(rep.equipo)}` : ''} · ${Number(rep.mediaCount) || 0} adj.`
      : `${esc(rep.fecha)} ${esc(rep.hora || '')} · ${esc(rep.criticidad)} · ${Number(rep.mediaCount) || 0} adj.${rep.totalMediaBytes ? ` (${esc(formatBytes(rep.totalMediaBytes))})` : ''}`;

    card.innerHTML = `
      <div class="flex items-start justify-between gap-2">
        <div>
          <div class="flex flex-wrap items-center gap-1.5">
            ${headerTitle}
          </div>
          <p class="text-[11px] text-slate-400">${metaLinea}</p>
        </div>
        ${statusBadgeHtml(rep)}
      </div>
      <p class="text-xs text-slate-200 line-clamp-2">${esc(rep.descripcion || '')}</p>
      ${progressBar}
      ${errBox}
      ${localesBox}
      <div class="flex items-center justify-end gap-2 pt-1">${waBtn}${retryBtn}${delBtn}</div>
    `;

    const wBtn = card.querySelector('[data-wa]');
    if (wBtn) {
      wBtn.addEventListener('click', () => abrirAlertaWhatsAppSeguridad(rep));
    }

    const rBtn = card.querySelector('[data-retry]');
    if (rBtn) {
      rBtn.addEventListener('click', async () => {
        if (!navigator.onLine) {
          notify('Sigues sin conexión. Se enviará automáticamente al recuperar señal.', 'info');
          return;
        }
        await syncSingleReport(rep.id);
        renderQueue();
      });
    }
    const dBtn = card.querySelector('[data-del]');
    if (dBtn) {
      dBtn.addEventListener('click', async () => {
        if (nLocales) {
          const msg = `Este reporte guarda ${nLocales === 1 ? '1 foto o video original' : `${nLocales} fotos o videos originales`} solo en este teléfono (en la base queda la miniatura). Si limpias, el original se pierde.`;
          const ok = window.MonconUI && typeof window.MonconUI.confirm === 'function'
            ? await window.MonconUI.confirm(msg, { title: 'Limpiar reporte', confirmText: 'Limpiar igual' })
            : window.confirm(msg);
          if (!ok) return;
        }
        await deleteReport(rep.id);
        renderQueue();
      });
    }

    listEl.appendChild(card);
  });
}

function switchTab(tab) {
  const isNew = tab === 'new';
  const isSafety = tab === 'safety';
  const isRoute = tab === 'route';
  const isQueue = tab === 'queue';
  $('viewNewReport').classList.toggle('hidden', !isNew);
  if ($('viewSafety')) $('viewSafety').classList.toggle('hidden', !isSafety);
  if ($('viewRoute')) $('viewRoute').classList.toggle('hidden', !isRoute);
  $('viewQueue').classList.toggle('hidden', !isQueue);

  const activeCls = 'flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-xl text-[10px] leading-tight font-semibold bg-blue-600 text-white transition';
  const activeSafetyCls = 'flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-xl text-[10px] leading-tight font-semibold bg-rose-600 text-white transition';
  const idleCls = 'flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-xl text-[10px] leading-tight font-semibold text-slate-300 hover:bg-slate-800 transition';
  $('tabBtnNew').className = isNew ? activeCls : idleCls;
  if ($('tabBtnSafety')) $('tabBtnSafety').className = isSafety ? activeSafetyCls : idleCls;
  if ($('tabBtnRoute')) $('tabBtnRoute').className = isRoute ? activeCls : idleCls;
  $('tabBtnQueue').className = (isQueue ? activeCls : idleCls) + ' relative';

  if (isRoute) renderRouteEquipos();
  if (isQueue) renderQueue();
}

// ============================================================================
// Sección Seguridad: reporte offline de condiciones inseguras + alerta WhatsApp
// ============================================================================
function armarTextoAlertaSeguridad(rep) {
  const lineas = [
    `*ALERTA DE SEGURIDAD — ${String(rep.riesgo || 'MEDIO').toUpperCase()}*`,
    `Planta: ${CONFIG_PLANTA.identidad.planta || ''}`,
    `Fecha: ${rep.fecha || formatLocalDateDDMMYY()} ${rep.hora || ''}`.trim(),
    `Área: ${rep.area || '—'}${rep.lugar ? ` · ${rep.lugar}` : ''}`,
    rep.equipo ? `Equipo cercano: ${rep.equipo}` : '',
    rep.tipoCondicion ? `Condición: ${rep.tipoCondicion}` : '',
    `Detalle: ${rep.descripcion || '—'}`,
    rep.accionInmediata ? `Acción inmediata: ${rep.accionInmediata}` : '',
    rep.autor ? `Reporta: ${rep.autor}` : '',
    rep.ubicacion && Number.isFinite(rep.ubicacion.lat) ? `GPS: https://maps.google.com/?q=${rep.ubicacion.lat},${rep.ubicacion.lng}` : ''
  ].filter(Boolean);
  return lineas.join('\n');
}

function abrirAlertaWhatsAppSeguridad(rep) {
  const txt = armarTextoAlertaSeguridad(rep);
  const url = `https://wa.me/?text=${encodeURIComponent(txt)}`;
  window.open(url, '_blank', 'noopener');
}

function renderSafetyMediaPreviews() {
  const container = $('sMediaPreviewList');
  const counter = $('sMediaCount');
  const maxAdj = CFG_TERRENO.maxAdjuntos || 5;
  if (counter) counter.textContent = `${safetyMedia.length} / ${maxAdj} adjuntos`;
  if (!container) return;
  container.innerHTML = '';
  safetyMedia.forEach((m, idx) => {
    const card = document.createElement('div');
    card.className = 'relative rounded-xl overflow-hidden border border-slate-700 bg-slate-950 aspect-square';
    const thumb = m.thumbDataUrl && /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(String(m.thumbDataUrl))
      ? `<img src="${esc(m.thumbDataUrl)}" alt="Evidencia de seguridad" class="w-full h-full object-cover" />`
      : `<div class="w-full h-full flex items-center justify-center text-slate-400"><i class="fa-solid fa-image text-2xl"></i></div>`;
    card.innerHTML = `
      ${thumb}
      <span class="absolute bottom-1 left-1 text-[10px] font-bold px-1.5 py-0.5 rounded-sm bg-black/75 text-rose-300">${esc(formatBytes(m.sizeBytes))}</span>
      <button type="button" data-sremove="${idx}" aria-label="Quitar foto" class="absolute top-1 right-1 w-6 h-6 rounded-full bg-rose-600 text-white text-xs flex items-center justify-center shadow-sm">
        <i class="fa-solid fa-xmark"></i>
      </button>
    `;
    card.querySelector('[data-sremove]').addEventListener('click', () => {
      safetyMedia.splice(idx, 1);
      renderSafetyMediaPreviews();
    });
    container.appendChild(card);
  });
}

async function handleSafetyFileInput(e) {
  const files = e.target.files;
  if (!files || !files.length) return;
  const { processed, errors } = await processSelectedFiles(files, safetyMedia.length);
  e.target.value = '';
  if (processed.length) {
    processed.forEach((p) => safetyMedia.push({ ...p, etiqueta: 'Seguridad' }));
    renderSafetyMediaPreviews();
  }
  if (errors && errors.length) notify(errors[0], 'warning');
}

function captureSafetyGps() {
  const statusEl = $('sGpsStatus');
  if (!navigator.geolocation) {
    if (statusEl) statusEl.textContent = 'GPS no disponible en este dispositivo';
    return;
  }
  if (statusEl) statusEl.textContent = 'Obteniendo ubicación GPS...';
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      safetyGps = {
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
        accuracy: Math.round(pos.coords.accuracy || 0)
      };
      if (statusEl) statusEl.textContent = `${safetyGps.lat}, ${safetyGps.lng} (±${safetyGps.accuracy} m)`;
    },
    () => {
      if (statusEl) statusEl.textContent = 'No se pudo obtener ubicación GPS';
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
  );
}

function setupSafetyVoiceDictation() {
  const btn = $('sVoiceBtn');
  const lbl = $('sVoiceLabel');
  if (!btn) return;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    btn.classList.add('hidden');
    return;
  }
  safetySpeechRecognition = new SR();
  safetySpeechRecognition.lang = 'es-CL';
  safetySpeechRecognition.continuous = false;
  safetySpeechRecognition.interimResults = false;
  safetySpeechRecognition.onstart = () => {
    isRecordingSafetyVoice = true;
    btn.classList.add('mic-recording');
    if (lbl) lbl.textContent = 'Escuchando...';
  };
  safetySpeechRecognition.onend = () => {
    isRecordingSafetyVoice = false;
    btn.classList.remove('mic-recording');
    if (lbl) lbl.textContent = 'Dictar por voz';
  };
  safetySpeechRecognition.onerror = () => {
    isRecordingSafetyVoice = false;
    btn.classList.remove('mic-recording');
    if (lbl) lbl.textContent = 'Dictar por voz';
    notify('No se pudo usar el dictado por voz. Escribe o usa el micrófono del teclado.', 'warning');
  };
  safetySpeechRecognition.onresult = (event) => {
    const transcript = Array.from(event.results || [])
      .map((r) => r[0] && r[0].transcript)
      .filter(Boolean)
      .join(' ')
      .trim();
    if (transcript && $('sDescripcion')) {
      const cur = ($('sDescripcion').value || '').trim();
      $('sDescripcion').value = cur ? `${cur} ${transcript}` : transcript;
    }
  };
  btn.addEventListener('click', () => {
    if (isRecordingSafetyVoice) {
      try { safetySpeechRecognition.stop(); } catch (e) {}
    } else {
      try { safetySpeechRecognition.start(); } catch (e) {}
    }
  });
}

async function handleSafetySubmit(e) {
  e.preventDefault();
  const area = ($('sArea')?.value || '').trim();
  const lugar = ($('sLugar')?.value || '').trim();
  const equipo = ($('sEquipo')?.value || '').trim().toUpperCase();
  const tipoCondicion = ($('sTipoCondicion')?.value || '').trim() || 'Condición insegura';
  const descripcion = ($('sDescripcion')?.value || '').trim();
  const accionInmediata = ($('sAccionInmediata')?.value || '').trim();

  if (!area) {
    notify('Selecciona el área operativa de la condición insegura.', 'warning');
    $('sArea')?.focus();
    return;
  }
  if (!lugar) {
    notify('Indica el sector o lugar exacto.', 'warning');
    $('sLugar')?.focus();
    return;
  }
  if (!descripcion) {
    notify('Describe la condición insegura.', 'warning');
    $('sDescripcion')?.focus();
    return;
  }

  const now = new Date();
  const authApi = window.MonconAuth || {};
  const user = authApi.user || {};
  const profile = authApi.profile || {};
  const reportId = `SEG-${now.getTime()}-${area.replace(/[^A-Z0-9]/gi, '').slice(0, 8) || 'PLANTA'}`;
  const totalMediaBytes = safetyMedia.reduce((acc, m) => acc + (Number(m.sizeBytes) || 0), 0);
  const report = {
    id: reportId,
    tipoReporte: 'SEGURIDAD',
    riesgo: currentSafetyRisk,
    tipoCondicion,
    area,
    lugar,
    equipo,
    criticidad: currentSafetyRisk === 'ALTO' ? 'CRITICO' : (currentSafetyRisk === 'BAJO' ? 'NORMAL' : 'ALERTA'),
    condicion: 'ABIERTO',
    fecha: formatLocalDateDDMMYY(now),
    hora: formatLocalTimeHHMM(now),
    descripcion,
    accionInmediata,
    ubicacion: safetyGps,
    autor: profile.nombre || user.displayName || user.email || 'Técnico Terreno',
    autorEmail: user.email || profile.email || '',
    autorUid: user.uid || '',
    mediaCount: safetyMedia.length,
    totalMediaBytes,
    status: 'offline',
    progress: 0,
    retries: 0,
    lastError: '',
    createdAt: now.getTime()
  };

  if ($('sSubmitBtn')) $('sSubmitBtn').disabled = true;
  try {
    await saveReportWithMedia(report, safetyMedia);
    if ($('safetyForm')) $('safetyForm').reset();
    currentSafetyRisk = 'MEDIO';
    document.querySelectorAll('#sRiskGroup .crit-btn').forEach((b) => {
      b.dataset.active = b.dataset.risk === 'MEDIO' ? 'true' : 'false';
    });
    safetyMedia = [];
    safetyGps = null;
    if ($('sGpsStatus')) $('sGpsStatus').textContent = 'Sin coordenadas capturadas';
    renderSafetyMediaPreviews();
    await renderQueue();
    registerBackgroundSync();
    if (navigator.onLine) {
      notify('Reporte de seguridad guardado. Enviando a sala de monitoreo...', 'info');
      syncPendingQueue();
    } else {
      notify('Sin conexión: reporte de seguridad guardado en tu teléfono. Puedes alertar por WhatsApp ahora.', 'success');
    }
    switchTab('queue');
  } catch (err) {
    console.error(err);
    notify('No se pudo guardar el reporte de seguridad.', 'error');
  } finally {
    if ($('sSubmitBtn')) $('sSubmitBtn').disabled = false;
  }
}

async function handleSubmit(e) {
  e.preventDefault();
  const equipo = ($('tEquipo').value || '').trim().toUpperCase();
  const tipoEquipo = ($('tTipoEquipo') ? $('tTipoEquipo').value : '').trim();
  const area = ($('tArea').value || '').trim();
  const tecnica = ($('tTecnica').value || 'Inspección Visual').trim();
  const componente = ($('tComponente').value || '').trim();
  const descripcion = ($('tDescripcion').value || '').trim();

  if (!MH_REGEX.test(equipo)) {
    notify('Ingresa un código de equipo válido (ej: MH5101).', 'warning');
    $('tEquipo').focus();
    return;
  }
  if (!area) {
    notify('Selecciona el área operativa.', 'warning');
    $('tArea').focus();
    return;
  }
  if (!descripcion) {
    notify('Describe brevemente el hallazgo o usa un atajo/voz.', 'warning');
    $('tDescripcion').focus();
    return;
  }

  const now = new Date();
  const authApi = window.MonconAuth || {};
  const user = authApi.user || {};
  const profile = authApi.profile || {};

  const reportId = `TER-${now.getTime()}-${equipo}`;
  const totalMediaBytes = stagedMedia.reduce((acc, m) => acc + (Number(m.sizeBytes) || 0), 0);
  const report = {
    id: reportId,
    equipo,
    tipoEquipo,
    area,
    tecnica,
    componente,
    criticidad: currentCriticidad,
    condicion: 'ACTIVO',
    condicionOperacional: currentCondOp,
    modoFalla: ($('tModoFalla')?.value || '').trim(),
    valorAntes: ($('tValorAntes')?.value || '').trim(),
    fecha: formatLocalDateDDMMYY(now),
    hora: formatLocalTimeHHMM(now),
    descripcion,
    ubicacion: currentGps,
    autor: profile.nombre || user.displayName || user.email || 'Técnico Terreno',
    autorEmail: user.email || profile.email || '',
    autorUid: user.uid || '',
    mediaCount: stagedMedia.length,
    totalMediaBytes,
    status: 'offline',
    progress: 0,
    retries: 0,
    lastError: '',
    createdAt: now.getTime()
  };

  $('tSubmitBtn').disabled = true;
  try {
    await saveReportWithMedia(report, stagedMedia);

    // Reset formulario y limpiar borrador
    clearDraft(true);
    stagedMedia = [];
    currentGps = null;
    $('tGpsStatus').textContent = 'Sin coordenadas capturadas';
    renderMediaPreviews();
    updateContextualTip();

    await renderQueue();
    registerBackgroundSync();

    if (navigator.onLine) {
      notify('Reporte guardado. Sincronizando con Sala de Monitoreo...', 'info');
      syncPendingQueue();
    } else {
      notify('Sin conexión: reporte guardado en tu teléfono. Se enviará automáticamente al recuperar señal.', 'success');
    }
    switchTab('queue');
  } catch (err) {
    console.error(err);
    notify('No se pudo guardar el reporte localmente.', 'error');
  } finally {
    $('tSubmitBtn').disabled = false;
  }
}

function loadLeafletOnDemand() {
  if (window.L) return Promise.resolve(window.L);
  if (leafletLoadingPromise) return leafletLoadingPromise;
  // Leaflet con SRI y crossorigin vía loadVendor (antes <script> sin integrity: respuesta
  // opaca que el SW guardaba aunque fuera un error y dejaba el mapa roto).
  leafletLoadingPromise = ensureLeaflet()
    .catch((err) => {
      leafletLoadingPromise = null;
      throw new Error('No se pudo cargar el mapa (requiere conexión).', { cause: err });
    });
  return leafletLoadingPromise;
}

async function openEquipoMapModal() {
  const modal = $('tMapModal');
  if (!modal) return;
  const mh = ($('tEquipo').value || '').trim().toUpperCase();
  const act = activosMap[mh] || {};
  const ub = act.ubicacion || {};
  const rawLat = Number(ub.lat ?? act.lat);
  const rawLng = Number(ub.lng ?? ub.lon ?? act.lng ?? act.lon);
  const hasExact = Number.isFinite(rawLat) && Number.isFinite(rawLng) && rawLat !== 0 && rawLng !== 0;

  const defaultCenter = (CONFIG_PLANTA.mapa && Array.isArray(CONFIG_PLANTA.mapa.centro))
    ? CONFIG_PLANTA.mapa.centro
    : [-28.29083, -70.81222];
  const lat = hasExact ? rawLat : Number(defaultCenter[0]);
  const lng = hasExact ? rawLng : Number(defaultCenter[1]);

  $('tMapTitle').textContent = mh ? `${mh} — ${getEquipoTipo(act) || 'Equipo'}` : 'Mapa Mina Los Colorados';
  $('tMapSub').textContent = hasExact
    ? `${act.area || 'Planta'}${ub.nivel != null ? ` · Nivel ${ub.nivel}` : ''} (coordenada exacta)`
    : `${act.area || 'Centro de planta'} (sin coordenada exacta cargada en catálogo)`;
  $('tMapCoordText').textContent = `Lat ${lat.toFixed(5)} · Lng ${lng.toFixed(5)}`;
  $('tMapGmapsLink').href = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

  modal.classList.remove('hidden');

  if (!navigator.onLine) {
    $('tMapCanvas').innerHTML = '<div class="h-full flex items-center justify-center p-4 text-center text-xs text-slate-400">El mapa satelital requiere conexión a internet. Coordenadas: ' + lat.toFixed(5) + ', ' + lng.toFixed(5) + '</div>';
    return;
  }

  try {
    const L = await loadLeafletOnDemand();
    if (terrenoMap) {
      terrenoMap.remove();
      terrenoMap = null;
    }
    $('tMapCanvas').innerHTML = '';
    terrenoMap = L.map('tMapCanvas').setView([lat, lng], hasExact ? 18 : 16);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
      attribution: 'Esri satellite'
    }).addTo(terrenoMap);

    L.marker([lat, lng]).addTo(terrenoMap)
      .bindPopup(`<strong>${esc(mh || 'Mina Los Colorados')}</strong><br/>${esc(act.area || '')}`)
      .openPopup();

    if (currentGps && currentGps.lat && currentGps.lng) {
      L.circleMarker([currentGps.lat, currentGps.lng], {
        radius: 7,
        color: '#10b981',
        fillColor: '#34d399',
        fillOpacity: 0.9
      }).addTo(terrenoMap).bindPopup('Tu ubicación GPS');
    }

    setTimeout(() => { if (terrenoMap) terrenoMap.invalidateSize(); }, 120);
  } catch (err) {
    notify(err.message || 'No se pudo abrir el mapa.', 'warning');
  }
}

function bindEvents() {
  $('tabBtnNew').addEventListener('click', () => switchTab('new'));
  if ($('tabBtnSafety')) $('tabBtnSafety').addEventListener('click', () => switchTab('safety'));
  if ($('tabBtnRoute')) $('tabBtnRoute').addEventListener('click', () => switchTab('route'));
  $('tabBtnQueue').addEventListener('click', () => switchTab('queue'));
  if ($('tRouteArea')) $('tRouteArea').addEventListener('change', renderRouteEquipos);
  $('terrenoForm').addEventListener('submit', handleSubmit);
  if ($('safetyForm')) $('safetyForm').addEventListener('submit', handleSafetySubmit);
  if ($('sInputPhotoCam')) $('sInputPhotoCam').addEventListener('change', handleSafetyFileInput);
  if ($('sInputGallery')) $('sInputGallery').addEventListener('change', handleSafetyFileInput);
  if ($('sGpsBtn')) $('sGpsBtn').addEventListener('click', captureSafetyGps);
  if ($('sWhatsappBtn')) {
    $('sWhatsappBtn').addEventListener('click', () => {
      const area = ($('sArea')?.value || '').trim();
      const lugar = ($('sLugar')?.value || '').trim();
      const descripcion = ($('sDescripcion')?.value || '').trim();
      if (!area || !descripcion) {
        notify('Completa al menos Área y Descripción para enviar la alerta por WhatsApp.', 'warning');
        return;
      }
      const now = new Date();
      const authApi = window.MonconAuth || {};
      const user = authApi.user || {};
      const profile = authApi.profile || {};
      abrirAlertaWhatsAppSeguridad({
        riesgo: currentSafetyRisk,
        area,
        lugar,
        equipo: ($('sEquipo')?.value || '').trim().toUpperCase(),
        tipoCondicion: ($('sTipoCondicion')?.value || '').trim() || 'Condición insegura',
        descripcion,
        accionInmediata: ($('sAccionInmediata')?.value || '').trim(),
        fecha: formatLocalDateDDMMYY(now),
        hora: formatLocalTimeHHMM(now),
        autor: profile.nombre || user.displayName || user.email || 'Técnico Terreno',
        ubicacion: safetyGps
      });
    });
  }
  document.querySelectorAll('#sRiskGroup .crit-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentSafetyRisk = btn.dataset.risk || 'MEDIO';
      document.querySelectorAll('#sRiskGroup .crit-btn').forEach((b) => {
        b.dataset.active = b === btn ? 'true' : 'false';
      });
    });
  });
  document.querySelectorAll('#sTipoChips [data-stipo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if ($('sTipoCondicion')) $('sTipoCondicion').value = btn.dataset.stipo || '';
    });
  });
  document.querySelectorAll('#sAccionChips [data-saccion]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const inp = $('sAccionInmediata');
      if (!inp) return;
      const val = btn.dataset.saccion || '';
      const cur = (inp.value || '').trim();
      inp.value = cur ? (cur.includes(val) ? cur : `${cur} · ${val}`) : val;
    });
  });

  $('tInputPhotoCam').addEventListener('change', (e) => handleFileInput(e));
  $('tInputVideoCam').addEventListener('change', (e) => handleFileInput(e));
  $('tInputGallery').addEventListener('change', (e) => handleFileInput(e));
  if ($('tInputPlacaMotor')) $('tInputPlacaMotor').addEventListener('change', (e) => handleFileInput(e, 'Placa Motor'));
  if ($('tInputPlacaReductor')) $('tInputPlacaReductor').addEventListener('change', (e) => handleFileInput(e, 'Placa Reductor'));
  if ($('tInputPlacaRodamiento')) $('tInputPlacaRodamiento').addEventListener('change', (e) => handleFileInput(e, 'Placa Caja Rodam.'));
  if ($('tOpenMapBtn')) $('tOpenMapBtn').addEventListener('click', openEquipoMapModal);
  if ($('tMapCloseBtn')) $('tMapCloseBtn').addEventListener('click', () => $('tMapModal').classList.add('hidden'));
  if ($('tMapModal')) $('tMapModal').addEventListener('click', () => $('tMapModal').classList.add('hidden'));
  $('tGpsBtn').addEventListener('click', captureGps);

  $('tSyncNowBtn').addEventListener('click', () => syncPendingQueue());
  if ($('tLogoutBtn')) {
    $('tLogoutBtn').addEventListener('click', async () => {
      const ok = window.MonconUI && typeof window.MonconUI.confirm === 'function'
        ? await window.MonconUI.confirm('¿Deseas cerrar tu sesión en CPF Terreno?', { title: 'Cerrar sesión', confirmText: 'Cerrar sesión' })
        : true;
      if (ok && window.MonconAuth && typeof window.MonconAuth.logout === 'function') {
        await window.MonconAuth.logout();
      }
    });
  }
  $('tSyncQueueBtn').addEventListener('click', () => {
    if (!navigator.onLine) {
      notify('Sin conexión. Se sincronizará automáticamente al volver la señal.', 'info');
      return;
    }
    syncPendingQueue();
  });

  $('tEquipo').addEventListener('input', () => {
    const val = ($('tEquipo').value || '').trim().toUpperCase();
    renderEquipoSuggestions(val);
    const hint = $('tEquipoHint');
    if (MH_REGEX.test(val)) {
      const act = activosMap[val];
      if (act) {
        const tipo = getEquipoTipo(act);
        if ($('tTipoEquipo') && tipo) $('tTipoEquipo').value = tipo;
        const areaNorm = normalizeAreaCode(act.area || act.areaReal || '');
        if ($('tArea') && areaNorm) $('tArea').value = areaNorm;
      }
      if (hint) {
        hint.textContent = act && getEquipoTipo(act) ? `✓ ${getEquipoTipo(act)}` : '✓ Código MH válido';
        hint.className = 'text-[11px] text-emerald-400 mt-1';
      }
    } else if (hint) {
      hint.textContent = 'Escribe parte del número (ej. 09) para ver coincidencias y cargar tipo y área automáticamente.';
      hint.className = 'text-[11px] text-slate-400 mt-1';
    }
    updateContextualTip();
  });

  document.addEventListener('click', (e) => {
    const res = $('tEquipoResults');
    if (res && !$('tEquipo').contains(e.target) && !res.contains(e.target)) {
      res.classList.add('hidden');
    }
  });

  $('tTecnica').addEventListener('change', updateContextualTip);

  document.querySelectorAll('#tCompChips [data-comp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.comp;
      $('tComponente').value = val;
      document.querySelectorAll('#tCompChips [data-comp]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('bg-blue-600', active);
        b.classList.toggle('border-blue-400', active);
        b.classList.toggle('text-white', active);
        b.classList.toggle('bg-slate-800', !active);
      });
    });
  });

  document.querySelectorAll('#tCritGroup .crit-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentCriticidad = btn.dataset.crit;
      document.querySelectorAll('#tCritGroup .crit-btn').forEach((b) => {
        b.dataset.active = b === btn ? 'true' : 'false';
      });
      updateContextualTip();
      saveDraftDebounced();
    });
  });

  document.querySelectorAll('#tCondOpGroup .cond-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentCondOp = btn.dataset.condOp || 'Plena carga';
      document.querySelectorAll('#tCondOpGroup .cond-btn').forEach((b) => {
        b.dataset.active = b === btn ? 'true' : 'false';
      });
      saveDraftDebounced();
    });
  });

  if ($('terrenoForm')) {
    $('terrenoForm').addEventListener('input', saveDraftDebounced);
    $('terrenoForm').addEventListener('change', saveDraftDebounced);
  }
  if ($('tClearDraftBtn')) $('tClearDraftBtn').addEventListener('click', () => clearDraft(true));
  if ($('tWakeLockBtn')) $('tWakeLockBtn').addEventListener('click', toggleWakeLock);
  if ($('tOpenAsLeftBtn')) $('tOpenAsLeftBtn').addEventListener('click', openAsLeftModal);
  if ($('tAsLeftCloseBtn')) $('tAsLeftCloseBtn').addEventListener('click', () => $('tAsLeftModal').classList.add('hidden'));
  if ($('tAsLeftModal')) $('tAsLeftModal').addEventListener('click', () => $('tAsLeftModal').classList.add('hidden'));
  if ($('tAsLeftForm')) $('tAsLeftForm').addEventListener('submit', handleAsLeftSubmit);

  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible' && wakeLockWanted && (!wakeLockSentinel || wakeLockSentinel.released)) {
      try {
        wakeLockSentinel = await navigator.wakeLock.request('screen');
        updateWakeLockBtn();
      } catch (e) {}
    }
  });

  window.addEventListener('online', () => {
    updateNetworkBadge();
    notify('Conexión recuperada. Sincronizando reportes pendientes...', 'info');
  });
  window.addEventListener('offline', () => {
    updateNetworkBadge();
    notify('Modo sin conexión activo. Puedes seguir registrando hallazgos.', 'warning');
  });

  onSyncChange((ev) => {
    renderQueue();
    if (ev.type === 'sent') {
      notify('Reporte enviado a sala de monitoreo.', 'success');
    }
    // Fotos de placa → ficha técnica (js/fichas-fotos-core.js avisoPlacasTerreno)
    if (ev.type === 'ficha' && ev.mensaje) {
      notify(ev.mensaje, ev.nivel || 'info');
    }
  });
}

function startApp(authDetail) {
  const userLabel = $('tUserLabel');
  if (userLabel) {
    const nombre = (authDetail && authDetail.profile && authDetail.profile.nombre) || (authDetail && authDetail.user && authDetail.user.email) || 'Personal de Terreno';
    userLabel.textContent = `${nombre} · ${CONFIG_PLANTA.identidad.planta}`;
  }
  populateAreas();
  populateModosFalla();
  restoreDraft();
  renderShortcuts();
  updateContextualTip();
  updateNetworkBadge();
  setupVoiceDictation();
  setupSafetyVoiceDictation();
  setupInstallPrompt();
  registerServiceWorker();
  bindEvents();
  initAutoSync();
  loadActivosCatalog();
  renderQueue();
  try {
    const tabParam = new URLSearchParams(location.search).get('tab');
    if (tabParam === 'route' || tabParam === 'queue' || tabParam === 'new' || tabParam === 'safety') {
      switchTab(tabParam);
    }
  } catch (e) {}
  if (navigator.onLine) {
    syncPendingQueue();
  }
}

let appStarted = false;
function bootApp(detail) {
  if (appStarted) return;
  appStarted = true;
  startApp(detail);
}

if (window.MonconAuth && window.MonconAuth.user) {
  bootApp({
    user: window.MonconAuth.user,
    profile: window.MonconAuth.profile || null
  });
} else {
  document.addEventListener('moncon-auth-ready', (e) => bootApp(e.detail), { once: true });
}
