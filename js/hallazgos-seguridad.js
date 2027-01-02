// ============================================================================
// hallazgos-seguridad.js — Vista exclusiva de Seguridad (Condiciones Inseguras)
// ----------------------------------------------------------------------------
// Lee y gestiona ÚNICAMENTE el nodo `moncon_seguridad_v1`. Nunca mezcla
// condiciones inseguras con fallas operativas de `moncon_hallazgos_v4`,
// KPIs de confiabilidad, ciclos ni RUL de equipos.
// ============================================================================

import { db, ref, onValue, set, update, remove } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import { miniaturaCloudinary, visorCloudinary } from './cloudinary-core.js?v=2026-12-30v1';
import { escuchar } from './rtdb-lectura.js?v=2027-01-02v1';
import { escapeHtml as esc } from './utils.js?v=2026-12-22f';
import { fechaCL, nombreArchivoPdf, referenciaPdf } from './formato-cl.js?v=2026-12-28c';
import { generateCorporatePdf, subtituloPdf } from './pdf-diferido.js?v=2027-01-01v1';
import { planFotosSeguridad } from './hallazgos-pdf-core.js?v=2027-01-02v1';
import { cargarFotosPdf, usarOriginalesLocalesPdf } from './pdf-fotos.js?v=2027-01-02v1';
import { textoSeguridadWa } from './reportes-wa.js?v=2027-01-01v3';
import { ordenarHallazgos, edadDias } from './hallazgos-orden.js?v=2026-12-31h3';

const NODE_SEGURIDAD = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones && CONFIG_PLANTA.firebase.colecciones.seguridadTerreno) || 'moncon_seguridad_v1';
const SANITIZE_RE = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.saneamientoId) || /[.#$[\]/]/g;
const MH_RE = /^MH\d{3,6}[A-Z]?$/;

let reportes = [];
let iniciado = false;

const $ = (id) => document.getElementById(id);

function setText(id, val) {
  const el = $(id);
  if (el) el.textContent = String(val);
}

function notify(msg, type = 'info') {
  if (window.MonconUI && typeof window.MonconUI.toast === 'function') {
    window.MonconUI.toast(msg, type);
  } else {
    console.log(`[seguridad/${type}] ${msg}`);
  }
}

function getRole() {
  return String((window.MonconAuth && window.MonconAuth.role) || '').toLowerCase();
}

function canWrite() {
  const r = getRole();
  return r === 'administrador' || r === 'analista';
}

function isAdmin() {
  return getRole() === 'administrador';
}

function sanitizeId(id) {
  return String(id || '').replace(SANITIZE_RE, '-');
}

function formatHoyDDMMYY(d = new Date()) {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(-2);
  return `${dd}-${mm}-${yy}`;
}

function formatHoraHHMM(d = new Date()) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function extraerFotos(rep) {
  const adj = rep.adjuntos ? (Array.isArray(rep.adjuntos) ? rep.adjuntos : Object.values(rep.adjuntos)) : [];
  const urls = [];
  for (const a of adj) {
    if (!a || typeof a !== 'object') continue;
    if (String(a.tipo || '').toLowerCase() === 'video') continue;
    // Solo URLs remotas (Cloudinary/Storage); un Base64 antiguo o un adjunto pendiente no se usa
    const full = /^https:\/\//i.test(String(a.url || '')) ? a.url : '';
    const u = /^https:\/\//i.test(String(a.thumbUrl || '')) ? a.thumbUrl : full;
    if (u) urls.push({ thumb: u, full: full || u });
  }
  if (!urls.length && rep.foto && /^https:\/\//i.test(rep.foto)) {
    urls.push({ thumb: rep.foto, full: rep.foto });
  }
  return urls;
}

function poblarAreas() {
  const areas = CONFIG_PLANTA.areas || [];
  const filtro = $('segAreaFilter');
  const formSel = $('segArea');
  if (filtro) {
    filtro.innerHTML = '<option value="ALL">Todas las áreas</option>'
      + areas.map((a) => `<option value="${esc(a.codigo)}">${esc(a.etiqueta)} — ${esc(a.proceso)}</option>`).join('');
  }
  if (formSel) {
    formSel.innerHTML = '<option value="">Seleccionar área...</option>'
      + areas.map((a) => `<option value="${esc(a.codigo)}">${esc(a.etiqueta)} — ${esc(a.proceso)}</option>`).join('');
  }
}

function riesgoMeta(riesgo) {
  const r = String(riesgo || 'MEDIO').toUpperCase();
  if (r === 'ALTO') {
    return {
      codigo: 'ALTO',
      badge: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/35',
      borde: 'border-l-rose-600'
    };
  }
  if (r === 'BAJO') {
    return {
      codigo: 'BAJO',
      badge: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35',
      borde: 'border-l-emerald-500'
    };
  }
  return {
    codigo: 'MEDIO',
    badge: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/35',
    borde: 'border-l-amber-500'
  };
}

function filtrarReportes() {
  const q = ($('segSearchInput')?.value || '').trim().toLowerCase();
  const est = $('segEstadoFilter')?.value || 'ABIERTO';
  const ries = $('segRiesgoFilter')?.value || 'ALL';
  const area = $('segAreaFilter')?.value || 'ALL';

  const visibles = reportes
    .filter((r) => {
      const estadoNorm = String(r.estado || 'ABIERTO').toUpperCase() === 'CERRADO' ? 'CERRADO' : 'ABIERTO';
      if (est !== 'ALL' && estadoNorm !== est) return false;
      if (ries !== 'ALL' && String(r.riesgo || 'MEDIO').toUpperCase() !== ries) return false;
      if (area !== 'ALL' && String(r.area || '') !== area) return false;
      if (q) {
        const hay = [r.area, r.lugar, r.equipo, r.tipoCondicion, r.descripcion, r.accionInmediata, r.autor].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  // Mismo orden que Hallazgos y su PDF (js/hallazgos-orden.js): abiertas por riesgo
  // (alto > medio > bajo) y la más antigua primero; controladas al final por cierre.
  return ordenarHallazgos(visibles.map((r) => ({ ...r, tipoReporte: 'SEGURIDAD', riesgo: r.riesgo || 'MEDIO', __ref: r })), 'prioridad').map((x) => x.__ref);
}

function abrirWhatsapp(rep) {
  const planta = (CONFIG_PLANTA.identidad && CONFIG_PLANTA.identidad.planta) || '';
  const msg = textoSeguridadWa(rep, planta);
  window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
}

function abrirFoto(fullUrl, caption) {
  const modal = $('segPhotoModal');
  const img = $('segPhotoImg');
  const cap = $('segPhotoCaption');
  if (!modal || !img) return;
  img.src = fullUrl;
  if (cap) cap.textContent = caption || 'Evidencia de seguridad';
  modal.classList.remove('hidden');
}

function renderSeguridad() {
  const abiertos = reportes.filter((r) => String(r.estado || 'ABIERTO').toUpperCase() !== 'CERRADO');
  const cerrados = reportes.filter((r) => String(r.estado || 'ABIERTO').toUpperCase() === 'CERRADO');
  const alto = abiertos.filter((r) => String(r.riesgo || '').toUpperCase() === 'ALTO').length;
  const medio = abiertos.filter((r) => String(r.riesgo || 'MEDIO').toUpperCase() === 'MEDIO').length;

  setText('badgeSeguridadCount', abiertos.length);
  setText('segKpiAbiertos', abiertos.length);
  setText('segKpiAlto', alto);
  setText('segKpiMedio', medio);
  setText('segKpiCerrados', cerrados.length);

  const listEl = $('seguridadList');
  if (!listEl) return;

  const visibles = filtrarReportes();
  if (!visibles.length) {
    listEl.innerHTML = `<div class="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 p-6 text-center text-xs text-gray-600 dark:text-gray-400">
      No hay condiciones inseguras para los filtros seleccionados.
    </div>`;
    return;
  }

  const editable = canWrite();
  const admin = isAdmin();
  listEl.innerHTML = '';

  visibles.forEach((rep) => {
    const cerrado = String(rep.estado || 'ABIERTO').toUpperCase() === 'CERRADO';
    const rm = riesgoMeta(rep.riesgo);
    const fotos = extraerFotos(rep);
    const card = document.createElement('article');
    card.className = `rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#090E1A] p-4 border-l-4 ${cerrado ? 'border-l-emerald-500' : rm.borde} space-y-2.5`;

    const eqVal = String(rep.equipo || '').trim().toUpperCase();
    const eqHtml = eqVal && MH_RE.test(eqVal)
      ? `<a href="./centro-operaciones.html?mh=${encodeURIComponent(eqVal)}" class="px-2 py-0.5 rounded-sm bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 font-semibold mono hover:underline">${esc(eqVal)}</a>`
      : (eqVal ? `<span class="px-2 py-0.5 rounded-sm bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 mono">${esc(eqVal)}</span>` : '');

    const fotosHtml = fotos.length
      ? `<div class="flex flex-wrap gap-2 pt-1">${fotos.map((f, i) => `
          <button type="button" data-seg-foto="${i}" class="w-16 h-16 rounded-md overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 hover:border-rose-400">
            <img src="${esc(miniaturaCloudinary(f.thumb))}" loading="lazy" decoding="async" alt="Foto seguridad ${i + 1}" class="w-full h-full object-cover" />
          </button>`).join('')}</div>`
      : '';

    const estadoBadge = cerrado
      ? '<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35">CONTROLADA</span>'
      : '<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-800 border border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30">ABIERTA</span>';

    const accionesHtml = [
      `<button type="button" data-seg-wa="1" class="px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white"><i class="fa-brands fa-whatsapp mr-1" aria-hidden="true"></i>WhatsApp</button>`,
      editable && !cerrado
        ? `<button type="button" data-seg-cerrar="1" class="px-2.5 py-1 rounded-md text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white"><i class="fa-solid fa-check mr-1" aria-hidden="true"></i>Controlada</button>`
        : '',
      editable && cerrado
        ? `<button type="button" data-seg-reabrir="1" class="px-2.5 py-1 rounded-md text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700"><i class="fa-solid fa-rotate-left mr-1" aria-hidden="true"></i>Reabrir</button>`
        : '',
      admin
        ? `<button type="button" data-seg-del="1" class="px-2.5 py-1 rounded-md text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15"><i class="fa-solid fa-trash mr-1" aria-hidden="true"></i>Eliminar</button>`
        : ''
    ].filter(Boolean).join('');

    card.innerHTML = `
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2 text-xs">
          <span class="px-2 py-0.5 rounded-full text-[11px] font-bold border ${rm.badge}">RIESGO ${esc(rm.codigo)}</span>
          ${estadoBadge}
          <span class="font-bold text-gray-900 dark:text-gray-50">${esc(rep.area || 'SIN ÁREA')}</span>
          ${rep.lugar ? `<span class="text-gray-600 dark:text-gray-400">· ${esc(rep.lugar)}</span>` : ''}
          ${eqHtml}
        </div>
        <span class="text-[11px] text-gray-600 dark:text-gray-400 mono">${esc(rep.fecha || '')} ${esc(rep.hora || '')}</span>
      </div>
      <div class="space-y-1">
        <p class="text-xs font-semibold text-rose-800 dark:text-rose-300">${esc(rep.tipoCondicion || 'Condición insegura')}</p>
        <p class="text-xs text-gray-800 dark:text-gray-200">${esc(rep.descripcion || '')}</p>
        ${rep.accionInmediata ? `<p class="text-xs text-gray-600 dark:text-gray-400"><strong class="text-gray-800 dark:text-gray-200">Acción inmediata:</strong> ${esc(rep.accionInmediata)}</p>` : ''}
        ${rep.notaCierre ? `<p class="text-xs text-emerald-800 dark:text-emerald-300"><strong>Cierre (${esc(rep.fechaCierre || '')}):</strong> ${esc(rep.notaCierre)}</p>` : ''}
      </div>
      ${fotosHtml}
      <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-200 dark:border-gray-800">
        <span class="text-[11px] text-gray-600 dark:text-gray-400">Reporta: <strong class="text-gray-800 dark:text-gray-200">${esc(rep.autor || '—')}</strong></span>
        <div class="flex flex-wrap items-center gap-1.5">${accionesHtml}</div>
      </div>
    `;

    card.querySelectorAll('[data-seg-foto]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const f = fotos[Number(btn.dataset.segFoto)];
        if (f) abrirFoto(visorCloudinary(f.full), `${rep.area || ''} · ${rep.tipoCondicion || 'Seguridad'} (${rep.fecha || ''})`);
      });
    });
    card.querySelector('[data-seg-wa]')?.addEventListener('click', () => abrirWhatsapp(rep));
    card.querySelector('[data-seg-cerrar]')?.addEventListener('click', async () => {
      const nota = window.MonconUI && typeof window.MonconUI.prompt === 'function'
        ? await window.MonconUI.prompt('¿Qué acción de control se realizó para cerrar esta condición insegura?', { title: 'Marcar como controlada', defaultValue: rep.accionInmediata || '' })
        : '';
      if (nota === null) return;
      try {
        const fc = formatHoyDDMMYY();
        await update(ref(db, `${NODE_SEGURIDAD}/${sanitizeId(rep.id)}`), {
          estado: 'CERRADO',
          notaCierre: String(nota || 'Condición controlada').trim(),
          fechaCierre: fc,
          cerradoPor: (window.MonconAuth && window.MonconAuth.user && (window.MonconAuth.user.displayName || window.MonconAuth.user.email)) || '',
          cerradoEn: Date.now()
        });
        window.MonconAudit?.log('seguridad', 'cerrar_condicion_insegura', rep.area || rep.id, `Cerrada: ${String(nota || '').slice(0, 120)}`);
        notify('Condición insegura marcada como controlada.', 'success');
      } catch (err) {
        notify(`No se pudo cerrar: ${err.message || err}`, 'error');
      }
    });
    card.querySelector('[data-seg-reabrir]')?.addEventListener('click', async () => {
      try {
        await update(ref(db, `${NODE_SEGURIDAD}/${sanitizeId(rep.id)}`), { estado: 'ABIERTO' });
        window.MonconAudit?.log('seguridad', 'reabrir_condicion_insegura', rep.area || rep.id, 'Reabierta');
        notify('Condición insegura reabierta.', 'info');
      } catch (err) {
        notify(`No se pudo reabrir: ${err.message || err}`, 'error');
      }
    });
    card.querySelector('[data-seg-del]')?.addEventListener('click', async () => {
      const ok = window.MonconUI && typeof window.MonconUI.confirm === 'function'
        ? await window.MonconUI.confirm('¿Eliminar permanentemente este reporte de seguridad?', { title: 'Eliminar condición insegura', confirmText: 'Eliminar' })
        : true;
      if (!ok) return;
      try {
        await remove(ref(db, `${NODE_SEGURIDAD}/${sanitizeId(rep.id)}`));
        window.MonconAudit?.log('seguridad', 'eliminar_condicion_insegura', rep.area || rep.id, rep.descripcion || '');
        notify('Reporte eliminado.', 'success');
      } catch (err) {
        notify(`No se pudo eliminar: ${err.message || err}`, 'error');
      }
    });

    listEl.appendChild(card);
  });
}

async function guardarNuevaSeguridad(e) {
  e.preventDefault();
  const area = ($('segArea')?.value || '').trim();
  const lugar = ($('segLugar')?.value || '').trim();
  const descripcion = ($('segDescripcion')?.value || '').trim();
  if (!area || !lugar || !descripcion) {
    notify('Completa área, sector/lugar y descripción.', 'warning');
    return;
  }
  const now = new Date();
  const user = (window.MonconAuth && window.MonconAuth.user) || {};
  const profile = (window.MonconAuth && window.MonconAuth.profile) || {};
  const id = sanitizeId(`SEG-${now.getTime()}-${area.replace(/[^A-Z0-9]/gi, '').slice(0, 8) || 'PLANTA'}`);
  const payload = {
    id,
    tipoReporte: 'SEGURIDAD',
    riesgo: ($('segRiesgo')?.value || 'MEDIO').toUpperCase(),
    tipoCondicion: ($('segTipo')?.value || '').trim() || 'Condición insegura',
    area,
    lugar,
    equipo: ($('segEquipo')?.value || '').trim().toUpperCase(),
    descripcion,
    accionInmediata: ($('segAccion')?.value || '').trim(),
    estado: 'ABIERTO',
    fecha: formatHoyDDMMYY(now),
    hora: formatHoraHHMM(now),
    autor: profile.nombre || user.displayName || user.email || '',
    autorEmail: user.email || '',
    autorUid: user.uid || '',
    origen: 'web_hallazgos',
    creadoEn: now.getTime()
  };

  if ($('segSubmitBtn')) $('segSubmitBtn').disabled = true;
  try {
    await set(ref(db, `${NODE_SEGURIDAD}/${id}`), payload);
    window.MonconAudit?.log('seguridad', 'crear_condicion_insegura', payload.equipo || payload.area, `Seguridad ${payload.riesgo} · ${payload.tipoCondicion}`);
    $('segForm')?.reset();
    $('segModal')?.classList.add('hidden');
    notify('Condición insegura registrada en la bandeja de Seguridad.', 'success');
  } catch (err) {
    notify(`No se pudo guardar: ${err.message || err}`, 'error');
  } finally {
    if ($('segSubmitBtn')) $('segSubmitBtn').disabled = false;
  }
}

async function exportarPdfSeguridad() {
  const visibles = filtrarReportes();
  if (!visibles.length) {
    notify('No hay condiciones inseguras visibles para exportar.', 'warning');
    return;
  }
  const abiertos = visibles.filter((r) => String(r.estado || 'ABIERTO').toUpperCase() !== 'CERRADO');
  const altos = abiertos.filter((r) => String(r.riesgo || '').toUpperCase() === 'ALTO').length;
  const medios = abiertos.filter((r) => String(r.riesgo || 'MEDIO').toUpperCase() === 'MEDIO').length;
  const cerrados = visibles.length - abiertos.length;

  // jsPDF solo dibuja dataURL: cada foto se baja antes (derivado de Cloudinary para
  // PDF, original local si quedó en este teléfono, si no la miniatura guardada).
  const btnPdf = $('btnSeguridadPdf');
  if (btnPdf) btnPdf.disabled = true;
  const plan = planFotosSeguridad(visibles);
  await usarOriginalesLocalesPdf(plan.items, 'fuente', 'localId');
  const galleryItems = plan.items.length ? await cargarFotosPdf(plan.items, 820, 0.75) : [];
  const fallidas = galleryItems.filter((it) => !it.dataUrl).length;

  const ahora = new Date();
  const hoyLocal = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-${String(ahora.getDate()).padStart(2, '0')}`;
  const sections = [
    {
      heading: `Condiciones inseguras (${visibles.length})`,
      note: 'Registro exclusivo de Seguridad (moncon_seguridad_v1), separado de fallas y hallazgos operativos. Mismo orden que la pantalla: abiertas por riesgo y antigüedad, controladas al final por fecha de cierre.',
      table: {
        headers: ['Fecha', 'Riesgo', 'Estado', 'Edad', 'Área / Sector', 'Tipo', 'Descripción', 'Acción inmediata'],
        widths: [0.9, 0.75, 0.85, 0.6, 1.4, 1.2, 2.0, 1.4],
        rows: visibles.map((r) => [
          r.fecha || '—',
          String(r.riesgo || 'MEDIO').toUpperCase(),
          String(r.estado || 'ABIERTO').toUpperCase() === 'CERRADO' ? 'Controlada' : 'Abierta',
          (() => { const d = edadDias({ ...r, tipoReporte: 'SEGURIDAD' }, hoyLocal); return d == null ? '—' : `${d} d`; })(),
          `${r.area || '—'}${r.lugar ? ` · ${r.lugar}` : ''}`,
          r.tipoCondicion || '—',
          r.descripcion || '—',
          r.notaCierre ? `Cierre: ${r.notaCierre}` : (r.accionInmediata || '—')
        ])
      }
    }
  ];
  if (galleryItems.length) {
    sections.push({
      heading: 'Evidencia fotográfica de Seguridad',
      gallery: {
        columns: plan.columnas,
        ratio: 0.75,
        items: galleryItems,
        ...(fallidas ? { note: `${fallidas} foto(s) no se pudieron cargar (sin conexión o enlace vencido).` } : {})
      }
    });
  }

  try {
    await generateCorporatePdf({
      title: `Reporte de Condiciones Inseguras · Seguridad · ${fechaCL(new Date())}`,
      subtitle: subtituloPdf('Registro exclusivo de Seguridad (separado de fallas operativas)'),
      reference: referenciaPdf('SEG'),
      kpis: [
        { label: 'Abiertas', value: String(abiertos.length), tone: abiertos.length > 0 ? 'critical' : 'normal' },
        { label: 'Riesgo ALTO', value: String(altos), tone: altos > 0 ? 'critical' : 'normal' },
        { label: 'Riesgo MEDIO', value: String(medios), tone: medios > 0 ? 'warning' : 'normal' },
        { label: 'Controladas', value: String(cerrados), tone: 'normal' }
      ],
      sections,
      fileName: nombreArchivoPdf('Seguridad-Condiciones-Inseguras')
    });
  } catch (err) {
    notify(`No se pudo generar el PDF de Seguridad: ${err.message || err}`, 'error');
  } finally {
    if (btnPdf) btnPdf.disabled = false;
  }
}

function enlazarEventos() {
  ['segSearchInput', 'segEstadoFilter', 'segRiesgoFilter', 'segAreaFilter'].forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener(id === 'segSearchInput' ? 'input' : 'change', renderSeguridad);
  });
  $('btnNuevaSeguridad')?.addEventListener('click', () => $('segModal')?.classList.remove('hidden'));
  $('segCloseBtn')?.addEventListener('click', () => $('segModal')?.classList.add('hidden'));
  $('segCancelBtn')?.addEventListener('click', () => $('segModal')?.classList.add('hidden'));
  $('segForm')?.addEventListener('submit', guardarNuevaSeguridad);
  $('btnSeguridadPdf')?.addEventListener('click', exportarPdfSeguridad);
  $('segPhotoCloseBtn')?.addEventListener('click', () => $('segPhotoModal')?.classList.add('hidden'));
  $('segPhotoModal')?.addEventListener('click', (e) => {
    if (e.target === $('segPhotoModal')) $('segPhotoModal').classList.add('hidden');
  });
}

function iniciarSeguridad() {
  if (iniciado) return;
  iniciado = true;
  poblarAreas();
  enlazarEventos();
  escuchar(() => onValue(ref(db, NODE_SEGURIDAD), (snap) => {
    const val = snap.val() || {};
    reportes = Object.entries(val)
      .filter(([, v]) => v && typeof v === 'object')
      .map(([id, v]) => ({ id, ...v }));
    renderSeguridad();
  }, (err) => {
    const listEl = $('seguridadList');
    if (listEl) {
      listEl.innerHTML = `<div class="rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200">
        No se pudo leer <code class="mono">${esc(NODE_SEGURIDAD)}</code> (${esc(err && err.message || 'sin permisos')}). Publica <code class="mono">firebase-rules.json</code> en Firebase Console para activar la bandeja de Seguridad.
      </div>`;
    }
  }));
}

if (window.MonconAuth && window.MonconAuth.user) {
  iniciarSeguridad();
} else {
  document.addEventListener('moncon-auth-ready', iniciarSeguridad, { once: true });
}
