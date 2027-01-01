// ============================================================================
// ciclos-seguimientos.js — Radar y Ventana Especial de Seguimientos en
// Control de Ciclos (ciclos.html).
// ----------------------------------------------------------------------------
// Reúne en vivo:
//   1) Equipos con ciclo acotado (≠ 28D) o hallazgo activo.
//   2) Seguimientos emergentes post-intervención (4 mediciones) guardados en
//      moncon_fichas_equipo_v1/intervenciones/{mh}/{id}.
// Sin estilos inline; tema único Tremor claro/oscuro.
// ============================================================================

import { db, ref, onValue, update, get } from './firebase-config.js';
import { CONFIG_PLANTA, tenantPath } from './config-planta.js?v=2026-12-30v2';
import { escapeHtml } from './utils.js?v=2026-12-22f';
import {
  rutaIntervencionesBase,
  normalizarIntervencion,
  formatearFechaCortaCL,
  extraerFechasMedicionesVib,
  extraerFechasMedicionesAceite
} from './intervenciones-core.js?v=2026-12-30v3';
import {
  construirPanelSeguimientos,
  formatearWhatsappSeguimientos,
  construirFilasCsvSeguimientos
} from './ciclos-seguimientos-core.js?v=2027-01-01v1';

const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
const NODE_TAG = COL.medicionesTag || 'moncon_mediciones_tag_v1';
const NODE_OIL = COL.analisisAceite || 'moncon_analisis_aceite_v1';
const RUTA_INTERV = tenantPath(rutaIntervencionesBase(COL));

const ETIQUETA_TECNICA = {
  vibraciones: 'Vibraciones',
  aceite: 'Aceite',
  ambas: 'Vib. + Aceite'
};

function hoyIsoLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function usuarioActual() {
  const auth = window.MonconAuth;
  if (!auth) return { nombre: 'Analista', rol: 'usuario' };
  const nombre = (auth.profile && (auth.profile.nombre || auth.profile.name))
    || (auth.user && (auth.user.displayName || auth.user.email))
    || 'Analista';
  const rol = String(auth.role || (auth.profile && auth.profile.rol) || 'usuario').toLowerCase();
  return { nombre: String(nombre).trim(), rol };
}

function puedeEditar() {
  const { rol } = usuarioActual();
  return rol === 'administrador' || rol === 'analista';
}

function notify(msg, type = 'info') {
  if (window.MonconUI && window.MonconUI.toast) window.MonconUI.toast(msg, type);
}

async function confirmar({ title, message, confirmText = 'Confirmar', cancelText = 'Cancelar' }) {
  if (window.MonconUI && typeof window.MonconUI.confirm === 'function') {
    return window.MonconUI.confirm({ title, message, confirmText, cancelText });
  }
  return true;
}

function renderPasos(contadas, meta, fase) {
  const total = Math.min(8, Math.max(1, meta));
  const llenos = Math.min(total, Math.round((contadas / Math.max(1, meta)) * total));
  const colorLleno = fase === 'LISTO_PARA_CERRAR'
    ? 'bg-blue-600 border-blue-600 dark:bg-blue-400 dark:border-blue-400'
    : 'bg-amber-600 border-amber-600 dark:bg-amber-400 dark:border-amber-400';
  const colorVacio = 'bg-transparent border-gray-400 dark:border-gray-500';
  let dots = '';
  for (let i = 0; i < total; i += 1) {
    dots += `<span class="inline-block h-2.5 w-2.5 rounded-full border ${i < llenos ? colorLleno : colorVacio}" aria-hidden="true"></span>`;
  }
  return `<span class="inline-flex items-center gap-1" role="img" aria-label="${contadas} de ${meta} mediciones">${dots}</span>`;
}

function escapeCsvCell(val) {
  return `"${String(val ?? '').replace(/"/g, '""')}"`;
}

/**
 * Monta el controlador del Radar y la Ventana Especial de Seguimientos.
 * @param {{
 *   radarEl: HTMLElement | null,
 *   viewEl: HTMLElement | null,
 *   tabBadgeEl: HTMLElement | null,
 *   headerBadgeEl: HTMLElement | null,
 *   onAbrirVentana?: (opts?: { filtroTipo?: string, busqueda?: string }) => void,
 *   onMedidoHoy?: (mh: string) => void,
 *   onEditarCiclo?: (mh: string) => void,
 *   onVolverA28D?: (mh: string) => void,
 *   onAbrirDetalle?: (mh: string) => void,
 *   onRegistrarEmergente?: () => void,
 *   getFechaCorte?: () => string,
 *   cicloBase?: number
 * }} opts
 */
export function crearControladorSeguimientosCiclos(opts) {
  const {
    radarEl,
    viewEl,
    tabBadgeEl,
    headerBadgeEl,
    onAbrirVentana,
    onMedidoHoy,
    onEditarCiclo,
    onVolverA28D,
    onAbrirDetalle,
    onRegistrarEmergente,
    getFechaCorte,
    cicloBase = 28
  } = opts;

  let equiposCiclo = [];
  let activosMap = {};
  let intervencionesPorMh = {};
  let fechasPorMh = {};
  let cargasEnCurso = new Set();
  let filtroTipo = 'todos';
  let filtroArea = 'ALL';
  let busqueda = '';
  let destruido = false;

  async function asegurarFechasMh(mh, needVib, needOil) {
    if (!mh || destruido) return;
    if (!fechasPorMh[mh]) fechasPorMh[mh] = {};
    const tareas = [];

    if (needVib && !Array.isArray(fechasPorMh[mh].fechasVib) && !cargasEnCurso.has(`vib:${mh}`)) {
      cargasEnCurso.add(`vib:${mh}`);
      tareas.push(
        get(ref(db, `${NODE_TAG}/${mh}`))
          .then((snap) => { fechasPorMh[mh].fechasVib = extraerFechasMedicionesVib(snap.val() || {}); })
          .catch(() => { fechasPorMh[mh].fechasVib = []; })
          .finally(() => { cargasEnCurso.delete(`vib:${mh}`); })
      );
    }
    if (needOil && !Array.isArray(fechasPorMh[mh].fechasAceite) && !cargasEnCurso.has(`oil:${mh}`)) {
      cargasEnCurso.add(`oil:${mh}`);
      tareas.push(
        get(ref(db, `${NODE_OIL}/${mh}`))
          .then((snap) => { fechasPorMh[mh].fechasAceite = extraerFechasMedicionesAceite(snap.val() || {}); })
          .catch(() => { fechasPorMh[mh].fechasAceite = []; })
          .finally(() => { cargasEnCurso.delete(`oil:${mh}`); })
      );
    }

    if (tareas.length) {
      await Promise.all(tareas);
      if (!destruido) render();
    }
  }

  function precargarFechasActivas() {
    Object.entries(intervencionesPorMh).forEach(([mhRaw, mapMh]) => {
      const mh = String(mhRaw || '').trim().toUpperCase();
      if (!mh || !mapMh || typeof mapMh !== 'object') return;
      let needVib = false;
      let needOil = false;
      Object.values(mapMh).forEach((raw) => {
        const reg = normalizarIntervencion(raw);
        if (!reg.seguimiento.activo || reg.seguimiento.estado === 'VALIDADO') return;
        if (reg.seguimiento.tecnica === 'vibraciones' || reg.seguimiento.tecnica === 'ambas') needVib = true;
        if (reg.seguimiento.tecnica === 'aceite' || reg.seguimiento.tecnica === 'ambas') needOil = true;
      });
      if (needVib || needOil) asegurarFechasMh(mh, needVib, needOil);
    });
  }

  function obtenerPanel() {
    return construirPanelSeguimientos({
      equiposCiclo,
      activosMap,
      intervencionesPorMh,
      fechasPorMh,
      filtroTipo,
      filtroArea,
      busqueda,
      cicloBase
    });
  }

  async function registrarManual(evItem) {
    const reg = evItem.intervencion;
    const fecha = hoyIsoLocal();
    const ok = await confirmar({
      title: `Sumar medición manual — ${evItem.mh}`,
      message: `Se agregará una medición manual con fecha ${formatearFechaCortaCL(fecha)} para "${evItem.tipo.etiqueta}". ¿Confirmar?`,
      confirmText: 'Sumar +1'
    });
    if (!ok) return;
    const manuales = Array.from(new Set([...(reg.seguimiento.medicionesManuales || []), fecha])).sort();
    try {
      await update(ref(db, `${RUTA_INTERV}/${evItem.mh}/${reg.id}/seguimiento`), {
        medicionesManuales: manuales
      });
      if (window.MonconAudit && window.MonconAudit.log) {
        window.MonconAudit.log('intervenciones', 'contar_manual', evItem.mh, `${evItem.tipo.etiqueta} · ${fecha}`);
      }
      notify(`Medición manual sumada en ${evItem.mh}.`, 'success');
    } catch (err) {
      notify(`No se pudo actualizar: ${(err && err.message) || 'error'}`, 'error');
    }
  }

  async function validarCierre(evItem) {
    const reg = evItem.intervencion;
    const ok = await confirmar({
      title: `Validar falla corregida — ${evItem.mh}`,
      message: `Se archivará "${evItem.tipo.etiqueta}" como falla corregida (${evItem.contadas}/${evItem.meta} mediciones) en el historial permanente.`,
      confirmText: 'Confirmar cierre'
    });
    if (!ok) return;
    const { nombre } = usuarioActual();
    try {
      await update(ref(db, `${RUTA_INTERV}/${evItem.mh}/${reg.id}/seguimiento`), {
        estado: 'VALIDADO',
        cerradoEn: hoyIsoLocal(),
        cerradoPor: nombre,
        notaCierre: `Validado desde Ciclos con ${evItem.contadas}/${evItem.meta} mediciones.`
      });
      if (window.MonconAudit && window.MonconAudit.log) {
        window.MonconAudit.log('intervenciones', 'validar_seguimiento', evItem.mh, `${evItem.tipo.etiqueta} · ${evItem.contadas}/${evItem.meta}`);
      }
      notify(`Seguimiento de ${evItem.mh} archivado como falla corregida.`, 'success');
    } catch (err) {
      notify(`No se pudo validar: ${(err && err.message) || 'error'}`, 'error');
    }
  }

  async function extenderMeta(evItem) {
    const reg = evItem.intervencion;
    const nuevaMeta = Math.min(20, evItem.meta + 2);
    try {
      await update(ref(db, `${RUTA_INTERV}/${evItem.mh}/${reg.id}/seguimiento`), {
        meta: nuevaMeta,
        estado: 'EN_SEGUIMIENTO'
      });
      notify(`Seguimiento de ${evItem.mh} extendido a ${nuevaMeta} mediciones.`, 'info');
    } catch (err) {
      notify(`No se pudo extender: ${(err && err.message) || 'error'}`, 'error');
    }
  }

  function actualizarBadges(kpis) {
    const hayUrgentes = kpis.urgentesTotal > 0;
    const clsUrg = 'rounded-full bg-rose-600 px-1.5 py-0.5 text-[11px] font-bold text-white mono';
    const clsNorm = 'rounded-full bg-purple-100 px-1.5 py-0.5 text-[11px] font-bold text-purple-900 dark:bg-purple-950/70 dark:text-purple-200 mono';

    if (tabBadgeEl) {
      tabBadgeEl.textContent = String(kpis.totalUnicos);
      tabBadgeEl.className = hayUrgentes ? clsUrg : clsNorm;
    }
    if (headerBadgeEl) {
      headerBadgeEl.textContent = String(hayUrgentes ? kpis.urgentesTotal : kpis.totalUnicos);
      headerBadgeEl.className = `ml-1.5 ${hayUrgentes ? clsUrg : clsNorm}`;
    }
  }

  function renderRadar(panel) {
    if (!radarEl) return;
    const { kpis, radarUrgentes } = panel;
    if (kpis.totalUnicos === 0) {
      radarEl.classList.add('hidden');
      radarEl.innerHTML = '';
      return;
    }
    radarEl.classList.remove('hidden');

    const borde = kpis.urgentesTotal > 0
      ? 'border-amber-400 bg-amber-50/90 dark:border-amber-600/70 dark:bg-amber-950/35'
      : 'border-purple-300 bg-purple-50/80 dark:border-purple-700/60 dark:bg-purple-950/30';

    const chipsHtml = radarUrgentes.map((c) => {
      const cls = c.tono === 'critico'
        ? 'border-rose-300 bg-rose-100 text-rose-900 hover:bg-rose-200 dark:border-rose-700 dark:bg-rose-950/70 dark:text-rose-200'
        : (c.tono === 'alerta'
          ? 'border-amber-400 bg-amber-100 text-amber-950 hover:bg-amber-200 dark:border-amber-600 dark:bg-amber-950/70 dark:text-amber-200'
          : 'border-blue-300 bg-blue-100 text-blue-950 hover:bg-blue-200 dark:border-blue-700 dark:bg-blue-950/70 dark:text-blue-200');
      return `<button type="button" data-radar-mh="${escapeHtml(c.mh)}" class="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition mono ${cls}">${escapeHtml(c.etiqueta)}</button>`;
    }).join('');

    radarEl.innerHTML = `
      <section class="rounded-lg border ${borde} px-4 py-3 shadow-2xs space-y-2.5" aria-label="Radar de seguimientos activos">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <span class="inline-flex items-center gap-1.5 font-bold uppercase tracking-wide text-gray-900 dark:text-gray-50">
              <i class="fa-solid fa-crosshairs text-purple-700 dark:text-purple-400" aria-hidden="true"></i>
              Radar de seguimientos activos (${kpis.totalUnicos} equipos)
            </span>
            ${kpis.vencidosCiclo ? `<span class="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white mono">${kpis.vencidosCiclo} vencido${kpis.vencidosCiclo === 1 ? '' : 's'}</span>` : ''}
            ${kpis.proximosCiclo ? `<span class="rounded-full bg-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-950 dark:bg-amber-900/70 dark:text-amber-100 mono">${kpis.proximosCiclo} próximo${kpis.proximosCiclo === 1 ? '' : 's'} ≤7d</span>` : ''}
            ${kpis.emergentesActivos ? `<span class="rounded-full border border-amber-400 bg-white/80 px-2 py-0.5 text-[11px] font-bold text-amber-950 dark:border-amber-600 dark:bg-gray-950/60 dark:text-amber-200 mono">${kpis.emergentesActivos} emergente${kpis.emergentesActivos === 1 ? '' : 's'} (4 med.)</span>` : ''}
            ${kpis.emergentesListos ? `<span class="rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-bold text-white mono">${kpis.emergentesListos} listo${kpis.emergentesListos === 1 ? '' : 's'} para cerrar</span>` : ''}
          </div>
          <button type="button" data-radar-abrir="1" class="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-blue-700">
            <i class="fa-solid fa-crosshairs" aria-hidden="true"></i>
            <span>Abrir ventana de seguimientos</span>
          </button>
        </div>
        ${chipsHtml ? `<div class="flex flex-wrap items-center gap-1.5">${chipsHtml}</div>` : ''}
      </section>
    `;

    const abrirBtn = radarEl.querySelector('[data-radar-abrir]');
    if (abrirBtn) {
      abrirBtn.addEventListener('click', () => {
        if (typeof onAbrirVentana === 'function') onAbrirVentana({ filtroTipo: 'todos', busqueda: '' });
      });
    }
    radarEl.querySelectorAll('[data-radar-mh]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mh = btn.dataset.radarMh || '';
        busqueda = mh;
        filtroTipo = 'todos';
        if (typeof onAbrirVentana === 'function') onAbrirVentana({ filtroTipo: 'todos', busqueda: mh });
        renderView(obtenerPanel());
      });
    });
  }

  function renderView(panel) {
    if (!viewEl) return;
    const editor = puedeEditar();
    const { kpis, emergentesVisibles, cicloVisibles, emergentesTodos, cicloTodos } = panel;

    const areasSet = new Set();
    emergentesTodos.forEach((x) => { if (x.area && x.area !== '—') areasSet.add(x.area); });
    cicloTodos.forEach((x) => { if (x.area && x.area !== '—') areasSet.add(x.area); });
    const areas = Array.from(areasSet).sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));

    const pillCls = (activo) => (activo
      ? 'border-blue-600 bg-blue-600 text-white'
      : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800');

    const kpiCard = (label, value, sub, bordeCls, valCls) => `
      <div class="rounded-lg border border-gray-200 bg-white p-4 shadow-2xs dark:border-gray-800 dark:bg-gray-950 border-l-4 ${bordeCls}">
        <div class="text-xs font-semibold text-gray-600 dark:text-gray-400">${escapeHtml(label)}</div>
        <div class="mp-tabular mono mt-1 text-2xl font-bold ${valCls}">${escapeHtml(value)}</div>
        <div class="mt-0.5 text-[11px] text-gray-600 dark:text-gray-400">${escapeHtml(sub)}</div>
      </div>
    `;

    const mostrarEmerg = filtroTipo === 'todos' || filtroTipo === 'urgentes' || filtroTipo === 'emergentes' || filtroTipo === 'listos';
    const mostrarCiclo = filtroTipo === 'todos' || filtroTipo === 'urgentes' || filtroTipo === 'ciclo';

    const bloqueEmergentes = mostrarEmerg ? `
      <div class="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-2xs dark:border-gray-800 dark:bg-gray-950">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 bg-amber-50/70 px-4 py-3 dark:border-gray-800 dark:bg-amber-950/30">
          <div>
            <h3 class="text-xs font-bold uppercase tracking-wide text-amber-950 dark:text-amber-200">
              <i class="fa-solid fa-bell mr-1.5 text-amber-700 dark:text-amber-400" aria-hidden="true"></i>
              Seguimientos emergentes post-intervención (4 mediciones) — ${emergentesVisibles.length}
            </h3>
            <p class="mt-0.5 text-[11px] text-amber-900 dark:text-amber-200/90">Cambios de rodamiento, preventivas, cambios de aceite o componente con conteo automático desde Vibraciones y/o Aceite.</p>
          </div>
          <a href="./mediciones-tag.html" class="inline-flex items-center gap-1 rounded-md border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-600 dark:bg-gray-900 dark:text-amber-200">
            <i class="fa-solid fa-screwdriver-wrench" aria-hidden="true"></i>
            <span>Registrar intervención</span>
          </a>
        </div>
        <div class="divide-y divide-gray-200 dark:divide-gray-800">
          ${emergentesVisibles.length ? emergentesVisibles.map((it) => {
            const reg = it.intervencion;
            const listo = it.fase === 'LISTO_PARA_CERRAR';
            const badgeCls = listo
              ? 'border-blue-400 bg-blue-100 text-blue-950 dark:border-blue-600 dark:bg-blue-950/70 dark:text-blue-200'
              : 'border-amber-400 bg-amber-100 text-amber-950 dark:border-amber-600 dark:bg-amber-950/70 dark:text-amber-200';
            const fechasTxt = it.fechasContadas.length
              ? `Contadas: ${it.fechasContadas.map(formatearFechaCortaCL).join(' · ')}`
              : 'Sin mediciones posteriores todavía';
            return `
              <div class="flex flex-col gap-2.5 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
                <div class="min-w-0 space-y-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <button type="button" data-seg-det="${escapeHtml(it.mh)}" class="mono text-sm font-bold text-blue-700 hover:underline dark:text-blue-400">${escapeHtml(it.mh)}</button>
                    <span class="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-semibold text-gray-700 dark:bg-gray-800 dark:text-gray-300">${escapeHtml(it.area)}</span>
                    <span class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badgeCls}">
                      ${renderPasos(it.contadas, it.meta, it.fase)}
                      <span>${listo ? `Listo ${it.contadas}/${it.meta}` : `Emergente ${it.contadas}/${it.meta}`}</span>
                    </span>
                    <span class="text-xs font-semibold text-gray-900 dark:text-gray-50">
                      <i class="fa-solid ${escapeHtml(it.tipo.icono)} mr-1 text-gray-500 dark:text-gray-400" aria-hidden="true"></i>${escapeHtml(it.tipo.etiqueta)}
                    </span>
                  </div>
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-gray-600 dark:text-gray-400">
                    <span><strong>Fecha interv.:</strong> <span class="mono">${escapeHtml(formatearFechaCortaCL(reg.fecha))}</span></span>
                    ${reg.componente ? `<span><strong>Comp.:</strong> ${escapeHtml(reg.componente)}</span>` : ''}
                    ${reg.otSap ? `<span class="mono"><strong>OT:</strong> ${escapeHtml(reg.otSap)}</span>` : ''}
                    <span><strong>Técnica:</strong> ${escapeHtml(ETIQUETA_TECNICA[reg.seguimiento.tecnica] || 'Ambas')}</span>
                    <span class="mono">${escapeHtml(fechasTxt)}</span>
                  </div>
                  ${reg.nota ? `<p class="text-xs text-gray-700 dark:text-gray-300">${escapeHtml(reg.nota)}</p>` : ''}
                </div>
                <div class="flex shrink-0 flex-wrap items-center gap-1.5">
                  <a href="./mediciones-tag.html?mh=${encodeURIComponent(it.mh)}" class="rounded-md border border-gray-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-gray-800 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800" title="Abrir Mediciones TAG">
                    <i class="fa-solid fa-wave-square mr-1 text-blue-600 dark:text-blue-400" aria-hidden="true"></i>TAG
                  </a>
                  <a href="./analisis-aceite.html?mh=${encodeURIComponent(it.mh)}" class="rounded-md border border-gray-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-gray-800 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800" title="Abrir Análisis de Aceite">
                    <i class="fa-solid fa-oil-can mr-1 text-amber-600 dark:text-amber-400" aria-hidden="true"></i>Aceite
                  </a>
                  <a href="./centro-operaciones.html?mh=${encodeURIComponent(it.mh)}" class="rounded-md border border-gray-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-gray-800 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800" title="Abrir Centro 360°">
                    <i class="fa-solid fa-satellite-dish mr-1 text-emerald-600 dark:text-emerald-400" aria-hidden="true"></i>360°
                  </a>
                  ${editor && !listo ? `<button type="button" data-seg-int-act="manual" data-seg-mh="${escapeHtml(it.mh)}" data-seg-id="${escapeHtml(reg.id)}" class="rounded-md border border-amber-400 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-950 hover:bg-amber-100 dark:border-amber-600 dark:bg-amber-950/60 dark:text-amber-200">+1 manual</button>` : ''}
                  ${editor ? `<button type="button" data-seg-int-act="validar" data-seg-mh="${escapeHtml(it.mh)}" data-seg-id="${escapeHtml(reg.id)}" class="rounded-md ${listo ? 'bg-emerald-700 text-white hover:bg-emerald-800 dark:bg-emerald-600' : 'border border-emerald-400 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200'} px-2.5 py-1 text-[11px] font-semibold">${listo ? 'Confirmar falla corregida' : 'Cerrar'}</button>` : ''}
                  ${editor && listo ? `<button type="button" data-seg-int-act="extender" data-seg-mh="${escapeHtml(it.mh)}" data-seg-id="${escapeHtml(reg.id)}" class="rounded-md border border-blue-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-900 hover:bg-blue-50 dark:border-blue-600 dark:bg-gray-900 dark:text-blue-200">+2 med.</button>` : ''}
                </div>
              </div>
            `;
          }).join('') : '<p class="px-4 py-5 text-center text-xs text-gray-500 dark:text-gray-400">No hay seguimientos emergentes post-intervención en este filtro.</p>'}
        </div>
      </div>
    ` : '';

    const bloqueCiclo = mostrarCiclo ? `
      <div class="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-2xs dark:border-gray-800 dark:bg-gray-950">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 bg-gray-50 px-4 py-3 dark:border-gray-800 dark:bg-gray-900/60">
          <div>
            <h3 class="text-xs font-bold uppercase tracking-wide text-gray-900 dark:text-gray-50">
              <i class="fa-solid fa-crosshairs mr-1.5 text-purple-700 dark:text-purple-400" aria-hidden="true"></i>
              Equipos en seguimiento de ciclo (≠ 28D o con hallazgo activo) — ${cicloVisibles.length}
            </h3>
            <p class="mt-0.5 text-[11px] text-gray-600 dark:text-gray-400">Ordenados por urgencia: primero los vencidos con mayor atraso, luego próximos (≤7d), al día y Stand By.</p>
          </div>
        </div>
        <div class="mp-table-wrap overflow-x-auto max-h-[540px]">
          <table class="mp-table mp-table--compact w-full border-collapse text-left">
            <thead class="sticky top-0 z-10 border-b border-gray-200 bg-white text-xs uppercase tracking-wider text-gray-600 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-400">
              <tr>
                <th class="px-3 py-2.5">Estado</th>
                <th class="px-2.5 py-2.5">Área</th>
                <th class="px-2.5 py-2.5">Equipo</th>
                <th class="px-2.5 py-2.5 text-center">Ciclo</th>
                <th class="px-2.5 py-2.5">Últ. medición</th>
                <th class="px-2.5 py-2.5 text-center">Rest. / atraso</th>
                <th class="px-2.5 py-2.5">Próx. fecha</th>
                <th class="px-2.5 py-2.5">Motivo / nota</th>
                <th class="px-3 py-2.5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-200 text-xs dark:divide-gray-800">
              ${cicloVisibles.length ? cicloVisibles.map((eq) => {
                const rem = Number(eq.daysRemaining);
                let estadoBadge = '<span class="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">Al día</span>';
                if (eq.isStandBy) estadoBadge = '<span class="rounded-full bg-gray-200 px-2 py-0.5 text-[11px] font-bold text-gray-700 dark:bg-gray-800 dark:text-gray-300">Stand By</span>';
                else if (eq.prioridad === 0) estadoBadge = '<span class="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white">Vencido</span>';
                else if (eq.prioridad === 1) estadoBadge = '<span class="rounded-full bg-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-950 dark:bg-amber-900/70 dark:text-amber-100">Próximo</span>';
                else if (eq.status === 'SIN_MEDICION') estadoBadge = '<span class="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-sky-800 dark:bg-sky-950/60 dark:text-sky-300">Sin med.</span>';

                const remTxt = !Number.isFinite(rem)
                  ? '—'
                  : (rem < 0 ? `${Math.round(rem)}d` : (rem === 0 ? 'HOY' : `+${Math.round(rem)}d`));
                const remCls = eq.isStandBy
                  ? 'text-gray-500 dark:text-gray-400'
                  : (rem < 0 ? 'font-bold text-rose-700 dark:text-rose-400' : (rem <= 7 ? 'font-bold text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'));

                const extras = [
                  eq.findingId ? `<span class="ml-1 rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-900 dark:bg-purple-950/70 dark:text-purple-200">Hall. ${escapeHtml(eq.findingId)}</span>` : '',
                  eq.emergentesActivos ? `<span class="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-950 dark:bg-amber-950/70 dark:text-amber-200">+${eq.emergentesActivos} emerg.</span>` : ''
                ].filter(Boolean).join('');

                return `
                  <tr class="hover:bg-gray-50 dark:hover:bg-gray-900/50">
                    <td class="px-3 py-2 whitespace-nowrap">${estadoBadge}</td>
                    <td class="px-2.5 py-2 text-gray-700 dark:text-gray-300 whitespace-nowrap">${escapeHtml(eq.area)}</td>
                    <td class="px-2.5 py-2 whitespace-nowrap">
                      <button type="button" data-seg-det="${escapeHtml(eq.mh)}" class="mono font-bold text-blue-700 hover:underline dark:text-blue-400">${escapeHtml(eq.mh)}</button>
                      ${extras}
                    </td>
                    <td class="px-2.5 py-2 text-center mono font-bold text-purple-700 dark:text-purple-300 whitespace-nowrap">${escapeHtml(eq.cycleDays || cicloBase)}D</td>
                    <td class="px-2.5 py-2 mono text-gray-700 dark:text-gray-300 whitespace-nowrap">${eq.lastDate ? escapeHtml(formatearFechaCortaCL(eq.lastDate)) : '—'}</td>
                    <td class="px-2.5 py-2 text-center mono whitespace-nowrap ${remCls}">${escapeHtml(remTxt)}</td>
                    <td class="px-2.5 py-2 mono text-gray-700 dark:text-gray-300 whitespace-nowrap">${eq.nextDueDate ? escapeHtml(formatearFechaCortaCL(eq.nextDueDate)) : '—'}</td>
                    <td class="px-2.5 py-2 max-w-[260px] truncate text-gray-700 dark:text-gray-300" title="${escapeHtml(eq.note || eq.lastActivity || '')}">${escapeHtml(eq.note || eq.lastActivity || '—')}</td>
                    <td class="px-3 py-2 text-right whitespace-nowrap">
                      <div class="inline-flex items-center gap-1">
                        ${editor ? `<button type="button" data-seg-ciclo-act="medido" data-seg-mh="${escapeHtml(eq.mh)}" title="Marcar medido hoy" aria-label="Marcar ${escapeHtml(eq.mh)} medido hoy" class="rounded-md border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"><i class="fa-solid fa-check" aria-hidden="true"></i></button>` : ''}
                        ${editor ? `<button type="button" data-seg-ciclo-act="editar" data-seg-mh="${escapeHtml(eq.mh)}" title="Editar seguimiento" aria-label="Editar ciclo de ${escapeHtml(eq.mh)}" class="rounded-md border border-gray-300 bg-white px-2 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"><i class="fa-solid fa-pen-to-square" aria-hidden="true"></i></button>` : ''}
                        ${editor && Number(eq.cycleDays) !== cicloBase ? `<button type="button" data-seg-ciclo-act="28d" data-seg-mh="${escapeHtml(eq.mh)}" title="Volver a ciclo estándar ${cicloBase}D" class="rounded-md border border-purple-300 bg-purple-50 px-2 py-1 text-[11px] font-semibold text-purple-900 hover:bg-purple-100 dark:border-purple-700 dark:bg-purple-950/60 dark:text-purple-200">${cicloBase}D</button>` : ''}
                        <a href="./mediciones-tag.html?mh=${encodeURIComponent(eq.mh)}" title="Abrir Mediciones TAG" aria-label="Abrir mediciones TAG de ${escapeHtml(eq.mh)}" class="rounded-md border border-gray-300 bg-white px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 dark:border-gray-700 dark:bg-gray-900 dark:text-blue-400"><i class="fa-solid fa-wave-square" aria-hidden="true"></i></a>
                        <a href="./centro-operaciones.html?mh=${encodeURIComponent(eq.mh)}" title="Abrir Centro 360°" aria-label="Abrir Centro 360 de ${escapeHtml(eq.mh)}" class="rounded-md border border-gray-300 bg-white px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-gray-700 dark:bg-gray-900 dark:text-emerald-400"><i class="fa-solid fa-satellite-dish" aria-hidden="true"></i></a>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('') : '<tr><td colspan="9" class="px-4 py-6 text-center text-xs text-gray-500 dark:text-gray-400">No hay equipos en seguimiento de ciclo para este filtro.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    ` : '';

    viewEl.innerHTML = `
      <div class="rounded-lg border border-gray-200 bg-white p-4 shadow-2xs dark:border-gray-800 dark:bg-gray-950 space-y-4">
        <div class="flex flex-wrap items-start justify-between gap-3 border-b border-gray-200 pb-3 dark:border-gray-800">
          <div>
            <h2 class="text-sm font-bold text-gray-900 dark:text-gray-50 flex items-center gap-2">
              <i class="fa-solid fa-crosshairs text-purple-700 dark:text-purple-400" aria-hidden="true"></i>
              <span>Ventana Especial de Seguimientos — Control de Foco Operativo</span>
            </h2>
            <p class="mt-0.5 text-xs text-gray-600 dark:text-gray-400">
              Todo en un solo lugar para no perder de vista ningún equipo: ciclos acotados (≠${cicloBase}D / hallazgos) y seguimientos emergentes post-intervención (4 mediciones).
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            ${typeof onRegistrarEmergente === 'function' && puedeEditar() ? `<button type="button" id="segBtnEmergente" class="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300" title="Registrar qué puntos se midieron en una orden emergente o medición puntual (no cierra el ciclo)">
              <i class="fa-solid fa-bolt" aria-hidden="true"></i>
              <span>Registrar emergente</span>
            </button>` : ''}
            <button type="button" id="segBtnCopyWa" class="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              <i class="fa-solid fa-copy" aria-hidden="true"></i>
              <span>Copiar WhatsApp</span>
            </button>
            <button type="button" id="segBtnCsv" class="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700">
              <i class="fa-solid fa-download" aria-hidden="true"></i>
              <span>Exportar CSV</span>
            </button>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
          ${kpiCard('Total en seguimiento', kpis.totalUnicos, 'Equipos únicos activos', 'border-l-purple-500', 'text-purple-700 dark:text-purple-300')}
          ${kpiCard('Vencidos / urgentes', kpis.urgentesTotal, `${kpis.vencidosCiclo} ciclo venc. + ${kpis.emergentesActivos} emerg.`, 'border-l-rose-500', 'text-rose-700 dark:text-rose-400')}
          ${kpiCard('Próximos (≤ 7 días)', kpis.proximosCiclo, 'Ciclos acotados por vencer', 'border-l-amber-500', 'text-amber-700 dark:text-amber-400')}
          ${kpiCard('Emergentes 4 med.', kpis.emergentesActivos, `${kpis.emergentesListos} listo(s) para cerrar`, 'border-l-blue-500', 'text-blue-700 dark:text-blue-400')}
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar tipo de seguimiento">
            <button type="button" data-seg-filtro="todos" aria-pressed="${filtroTipo === 'todos'}" class="rounded-full border px-3 py-1 text-xs font-semibold transition ${pillCls(filtroTipo === 'todos')}">Todos</button>
            <button type="button" data-seg-filtro="urgentes" aria-pressed="${filtroTipo === 'urgentes'}" class="rounded-full border px-3 py-1 text-xs font-semibold transition ${pillCls(filtroTipo === 'urgentes')}">Vencidos y urgentes (${kpis.urgentesTotal + kpis.proximosCiclo})</button>
            <button type="button" data-seg-filtro="ciclo" aria-pressed="${filtroTipo === 'ciclo'}" class="rounded-full border px-3 py-1 text-xs font-semibold transition ${pillCls(filtroTipo === 'ciclo')}">Ciclo acotado (${kpis.totalCicloActivos})</button>
            <button type="button" data-seg-filtro="emergentes" aria-pressed="${filtroTipo === 'emergentes'}" class="rounded-full border px-3 py-1 text-xs font-semibold transition ${pillCls(filtroTipo === 'emergentes')}">Emergentes 4 med. (${kpis.emergentesActivos + kpis.emergentesListos})</button>
            <button type="button" data-seg-filtro="listos" aria-pressed="${filtroTipo === 'listos'}" class="rounded-full border px-3 py-1 text-xs font-semibold transition ${pillCls(filtroTipo === 'listos')}">Listos para cerrar (${kpis.emergentesListos})</button>
          </div>
          <div class="flex flex-1 flex-wrap items-center justify-end gap-2 min-w-[240px]">
            <div class="relative min-w-[180px] flex-1 max-w-xs">
              <i class="fa-solid fa-magnifying-glass pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-gray-500 dark:text-gray-400" aria-hidden="true"></i>
              <input id="segSearchInput" type="text" aria-label="Buscar equipo en seguimientos" value="${escapeHtml(busqueda)}" placeholder="Buscar MH, nota, OT..." class="w-full rounded-md border border-gray-300 bg-white py-1.5 pl-7 pr-2.5 text-xs text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-hidden dark:border-gray-700 dark:bg-gray-900 dark:text-gray-50" />
            </div>
            <select id="segAreaFilter" aria-label="Filtrar seguimientos por área" class="rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900 focus:border-blue-500 focus:outline-hidden dark:border-gray-700 dark:bg-gray-900 dark:text-gray-50">
              <option value="ALL">Todas las áreas</option>
              ${areas.map((a) => `<option value="${escapeHtml(a)}"${a === filtroArea ? ' selected' : ''}>${escapeHtml(a)}</option>`).join('')}
            </select>
          </div>
        </div>
      </div>
      ${bloqueEmergentes}
      ${bloqueCiclo}
    `;

    const emgBtn = viewEl.querySelector('#segBtnEmergente');
    if (emgBtn && typeof onRegistrarEmergente === 'function') emgBtn.addEventListener('click', () => onRegistrarEmergente());

    const waBtn = viewEl.querySelector('#segBtnCopyWa');
    if (waBtn) {
      waBtn.addEventListener('click', async () => {
        const fecha = typeof getFechaCorte === 'function' ? getFechaCorte() : hoyIsoLocal();
        const texto = formatearWhatsappSeguimientos(panel, fecha);
        try {
          await navigator.clipboard.writeText(texto);
          notify('Resumen de seguimientos copiado para WhatsApp.', 'success');
        } catch {
          notify('No se pudo copiar automáticamente al portapapeles.', 'warning');
        }
      });
    }

    const csvBtn = viewEl.querySelector('#segBtnCsv');
    if (csvBtn) {
      csvBtn.addEventListener('click', () => {
        const { headers, rows } = construirFilasCsvSeguimientos(panel);
        const csv = `\uFEFF${[headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))].join('\n')}`;
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Seguimientos_MONCON_${(typeof getFechaCorte === 'function' ? getFechaCorte() : hoyIsoLocal()) || hoyIsoLocal()}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        notify(`Exportadas ${rows.length} fila(s) de seguimientos.`, 'success');
      });
    }

    viewEl.querySelectorAll('[data-seg-filtro]').forEach((btn) => {
      btn.addEventListener('click', () => {
        filtroTipo = btn.dataset.segFiltro || 'todos';
        renderView(obtenerPanel());
      });
    });

    const searchInp = viewEl.querySelector('#segSearchInput');
    if (searchInp) {
      searchInp.addEventListener('input', () => {
        busqueda = searchInp.value;
        const pos = searchInp.selectionStart || busqueda.length;
        renderView(obtenerPanel());
        const nextInp = viewEl.querySelector('#segSearchInput');
        if (nextInp) {
          nextInp.focus();
          try { nextInp.setSelectionRange(pos, pos); } catch { /* noop */ }
        }
      });
    }

    const areaSel = viewEl.querySelector('#segAreaFilter');
    if (areaSel) {
      areaSel.addEventListener('change', () => {
        filtroArea = areaSel.value || 'ALL';
        renderView(obtenerPanel());
      });
    }

    viewEl.querySelectorAll('[data-seg-det]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (typeof onAbrirDetalle === 'function') onAbrirDetalle(btn.dataset.segDet || '');
      });
    });

    viewEl.querySelectorAll('[data-seg-int-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mh = btn.dataset.segMh || '';
        const id = btn.dataset.segId || '';
        const evItem = panel.emergentesTodos.find((x) => x.mh === mh && x.intervencion.id === id);
        if (!evItem) return;
        const act = btn.dataset.segIntAct;
        if (act === 'manual') registrarManual(evItem);
        else if (act === 'validar') validarCierre(evItem);
        else if (act === 'extender') extenderMeta(evItem);
      });
    });

    viewEl.querySelectorAll('[data-seg-ciclo-act]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const mh = btn.dataset.segMh || '';
        if (!mh) return;
        const act = btn.dataset.segCicloAct;
        if (act === 'medido' && typeof onMedidoHoy === 'function') onMedidoHoy(mh);
        else if (act === 'editar' && typeof onEditarCiclo === 'function') onEditarCiclo(mh);
        else if (act === '28d' && typeof onVolverA28D === 'function') {
          const ok = await confirmar({
            title: `Volver ${mh} a ciclo estándar ${cicloBase}D`,
            message: `¿Confirmas que ${mh} ya no requiere seguimiento acotado y vuelve al ciclo normal de ${cicloBase} días?`,
            confirmText: `Volver a ${cicloBase}D`
          });
          if (ok) onVolverA28D(mh);
        }
      });
    });
  }

  function render() {
    if (destruido) return;
    const panel = obtenerPanel();
    actualizarBadges(panel.kpis);
    renderRadar(panel);
    renderView(panel);
  }

  const unsub = onValue(
    ref(db, RUTA_INTERV),
    (snap) => {
      intervencionesPorMh = snap.val() || {};
      precargarFechasActivas();
      render();
    },
    (err) => {
      console.warn('No se pudo leer intervenciones para seguimientos:', err && err.message);
      render();
    }
  );

  render();

  return {
    actualizarEquipos(nuevaLista, nuevoActivosMap) {
      equiposCiclo = Array.isArray(nuevaLista) ? nuevaLista : [];
      if (nuevoActivosMap && typeof nuevoActivosMap === 'object') activosMap = nuevoActivosMap;
      render();
    },
    aplicarFiltro({ filtroTipo: ft, busqueda: b } = {}) {
      if (typeof ft === 'string') filtroTipo = ft;
      if (typeof b === 'string') busqueda = b;
      render();
    },
    refrescar() {
      render();
    },
    destruir() {
      destruido = true;
      if (typeof unsub === 'function') unsub();
    }
  };
}
