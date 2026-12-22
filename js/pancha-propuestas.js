// ============================================================================
// pancha-propuestas.js — Bandeja de Propuestas de Pancha + Deshacer + Kill Switch
// ----------------------------------------------------------------------------
// - Lee en vivo `pancha_propuestas`, `pancha_acciones`, `pancha_resumen_diario`
//   y `configuracion_ia/pancha/autonomia`.
// - Permite a Administrador / Analista (con Modo edición activo) Aprobar,
//   Rechazar o Deshacer acciones con trazabilidad completa.
// - Incluye interruptor general de autonomía (Kill Switch) para administradores.
// ============================================================================

import { auth, db, ref, onValue, query, orderByChild, equalTo, limitToLast } from './firebase-config.js';
// #15: cada escucha se libera en pagehide (y se reabre si la página vuelve desde bfcache).
import { escuchar } from './rtdb-lectura.js?v=2026-12-22a';
import { hoySantiagoISO } from './semana-pms.js?v=2026-12-22a';
import { obtenerConfigPancha } from './pancha-router.js?v=2026-12-22a';

const PATH_PROPUESTAS = 'pancha_propuestas';
const PATH_ACCIONES = 'pancha_acciones';
const PATH_RESUMEN = 'pancha_resumen_diario';
const PATH_AUTONOMIA = 'configuracion_ia/pancha/autonomia';

const state = {
  propuestas: {},
  acciones: {},
  resumenHoy: null,
  autonomiaActiva: true
};

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

async function postWorkerPancha(path, payload) {
  const cfg = await obtenerConfigPancha();
  const workerUrl = String(cfg && cfg.workerUrl || '').trim().replace(/\/+$/, '');
  if (!workerUrl) {
    throw new Error('Falta configurar la URL del Worker de Pancha en Usuarios > Pancha.');
  }
  const user = auth.currentUser || (window.MonconAuth && window.MonconAuth.user);
  if (!user || typeof user.getIdToken !== 'function') {
    throw new Error('Sesión no válida para autorizar la acción.');
  }
  const token = await user.getIdToken();
  const res = await fetch(`${workerUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.errorCode || `HTTP_${res.status}`);
  }
  return data;
}

function getRole() {
  return String((window.MonconAuth && window.MonconAuth.role) || '').toLowerCase();
}

function canApprove() {
  const r = getRole();
  return r === 'administrador' || r === 'analista';
}

function renderBandeja() {
  const host = document.getElementById('portalPanchaPropuestas');
  const badge = document.getElementById('panchaPropuestasCount');
  if (!host) return;

  const pendientes = Object.values(state.propuestas || {})
    .filter((p) => p && p.estado === 'PENDIENTE')
    .sort((a, b) => (b.creadoEn || 0) - (a.creadoEn || 0));

  const aplicadas = Object.values(state.acciones || {})
    .filter((a) => a && a.estado === 'APLICADA')
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
    .slice(0, 3);

  if (badge) {
    badge.textContent = `${pendientes.length} pendiente${pendientes.length === 1 ? '' : 's'}`;
    badge.className = pendientes.length > 0 ? 'mp-chip mp-chip--caution' : 'mp-chip mp-chip--neutral';
  }

  const isAdmin = getRole() === 'administrador';
  const killSwitchHtml = isAdmin ? `
    <div class="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-[var(--mp-border)]">
      <span class="text-[11px] font-semibold text-[var(--mp-text-muted)]">Autonomía de agentes:</span>
      <button type="button" id="btnPanchaKillSwitch" data-write-action="1" class="mp-btn py-1 px-2 text-[11px] ${state.autonomiaActiva ? 'mp-btn--danger' : 'mp-btn--primary'}">
        <i class="fa-solid ${state.autonomiaActiva ? 'fa-power-off' : 'fa-play'}"></i>
        <span>${state.autonomiaActiva ? 'Apagar autonomía' : 'Reactivar autonomía'}</span>
      </button>
    </div>
  ` : (!state.autonomiaActiva ? '<div class="mp-chip mp-chip--nodata mb-2">Autonomía pausada por administrador</div>' : '');

  const resumenHtml = state.resumenHoy && state.resumenHoy.prioridades ? `
    <div class="rounded-lg border border-[var(--mp-border)] bg-[var(--mp-surface-2)] p-2.5 text-[11px] space-y-1">
      <div class="font-bold text-[var(--mp-text)]"><i class="fa-solid fa-sun mr-1 text-[var(--mp-accent-text)]"></i>Resumen matinal (${esc(state.resumenHoy.semanaPms || '')})</div>
      <div class="text-[var(--mp-text-muted)]">
        Fuera 28 d: <strong>${state.resumenHoy.prioridades.fueraCiclo28d ?? 0}</strong> ·
        Sin NOTI: <strong>${state.resumenHoy.prioridades.sapFaltaNoti ?? 0}</strong> ·
        Sin CTEC: <strong>${state.resumenHoy.prioridades.sapFaltaCtecAnexo ?? 0}</strong>
      </div>
    </div>
  ` : '';

  const listHtml = pendientes.length
    ? pendientes.slice(0, 5).map((p) => `
      <div class="rounded-lg border border-[var(--mp-border)] bg-[var(--mp-surface-2)] p-2.5 space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <span class="font-extrabold text-xs mono text-[var(--mp-accent-text)]">${esc(p.mh || 'PLANTA')}</span>
          <span class="text-[10px] text-[var(--mp-text-muted)]">${esc(p.norma || 'ISO 13374')}</span>
        </div>
        <div class="text-[11px] text-[var(--mp-text)]">${esc(p.motivo || p.tipo)}</div>
        ${canApprove() ? `
          <div class="flex flex-wrap items-center gap-1.5 pt-1">
            <button type="button" data-prop-approve="${esc(p.id)}" data-write-action="1" class="mp-btn mp-btn--primary py-1 px-2 text-[11px]">Aprobar</button>
            <button type="button" data-prop-reject="${esc(p.id)}" data-write-action="1" class="mp-btn py-1 px-2 text-[11px]">Rechazar</button>
            <button type="button" data-prop-fb="util" data-prop-tipo="${esc(p.tipo || 'general')}" data-prop-mh="${esc(p.mh || '')}" class="mp-btn py-0.5 px-2 text-[10px]">Útil</button>
            <button type="button" data-prop-fb="no_util" data-prop-tipo="${esc(p.tipo || 'general')}" data-prop-mh="${esc(p.mh || '')}" class="mp-btn py-0.5 px-2 text-[10px]">No útil</button>
            <button type="button" data-prop-fb="corregir" data-prop-tipo="${esc(p.tipo || 'general')}" data-prop-mh="${esc(p.mh || '')}" class="mp-btn py-0.5 px-2 text-[10px]">Corregir</button>
          </div>
        ` : ''}
      </div>
    `).join('')
    : '<p class="text-[11px] text-[var(--mp-text-muted)]">Sin propuestas pendientes de aprobación. Los agentes de Nivel 2 dejarán aquí sus borradores con citas de norma.</p>';

  const undoHtml = aplicadas.length && canApprove() ? `
    <div class="pt-2 mt-2 border-t border-[var(--mp-border)] space-y-1.5">
      <div class="text-[10px] font-bold uppercase text-[var(--mp-text-muted)]">Últimas acciones aplicadas</div>
      ${aplicadas.map((a) => `
        <div class="flex items-center justify-between gap-2 text-[11px]">
          <span class="truncate text-[var(--mp-text)]">${esc(a.rutaDestino)}</span>
          <button type="button" data-acc-undo="${esc(a.id)}" data-write-action="1" class="mp-btn py-0.5 px-2 text-[10px]">Deshacer</button>
        </div>
      `).join('')}
    </div>
  ` : '';

  host.innerHTML = `${killSwitchHtml}${resumenHtml}<div class="space-y-2">${listHtml}</div>${undoHtml}`;

  host.querySelector('#btnPanchaKillSwitch')?.addEventListener('click', async () => {
    const next = !state.autonomiaActiva;
    try {
      await postWorkerPancha('/api/pancha/autonomia', { autonomiaActiva: next });
      window.MonconUI?.toast(next ? 'Autonomía de Pancha reactivada.' : 'Autonomía de Pancha apagada al instante.', { type: next ? 'success' : 'warning' });
    } catch (err) {
      window.MonconUI?.toast(`Error actualizando autonomía: ${err.message}`, { type: 'error' });
    }
  });

  host.querySelectorAll('[data-prop-reject]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-prop-reject');
      try {
        await postWorkerPancha('/api/pancha/propuestas/rechazar', { id });
        window.MonconUI?.toast('Propuesta rechazada.', { type: 'info' });
      } catch (err) {
        window.MonconUI?.toast(`No se pudo rechazar: ${err.message}`, { type: 'error' });
      }
    });
  });

  host.querySelectorAll('[data-prop-approve]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-prop-approve');
      const ok = window.MonconUI?.confirm
        ? await window.MonconUI.confirm({ title: 'Aprobar propuesta de Pancha', message: '¿Confirmas aprobar esta propuesta? Quedará trazada en pancha_acciones con opción de Deshacer.', confirmText: 'Aprobar', tone: 'warning' })
        : true;
      if (!ok) return;
      try {
        await postWorkerPancha('/api/pancha/propuestas/aprobar', { id });
        window.MonconUI?.toast('Propuesta aprobada y trazada en el servidor.', { type: 'success' });
      } catch (err) {
        window.MonconUI?.toast(`No se pudo aprobar: ${err.message}`, { type: 'error' });
      }
    });
  });

  host.querySelectorAll('[data-prop-fb]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const voto = btn.getAttribute('data-prop-fb');
      const tipo = btn.getAttribute('data-prop-tipo') || 'general';
      const mh = btn.getAttribute('data-prop-mh') || '';
      let correccion = '';
      if (voto === 'corregir') {
        correccion = window.prompt(`Corrección para memoria de ${mh || 'planta'}:`, '') || '';
        if (!correccion.trim()) return;
      }
      try {
        await postWorkerPancha('/api/pancha/feedback', { voto, tipo, mh, correccion });
        window.MonconUI?.toast('Feedback registrado para aprendizaje de Panchita.', { type: 'success' });
      } catch (err) {
        window.MonconUI?.toast(`Error registrando feedback: ${err.message}`, { type: 'error' });
      }
    });
  });

  host.querySelectorAll('[data-acc-undo]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-acc-undo');
      const ok = window.MonconUI?.confirm
        ? await window.MonconUI.confirm({ title: 'Deshacer acción de Pancha', message: '¿Confirmas revertir esta acción aplicada?', confirmText: 'Deshacer', tone: 'warning' })
        : true;
      if (!ok) return;
      try {
        await postWorkerPancha('/api/pancha/acciones/deshacer', { id });
        window.MonconUI?.toast('Acción deshecha correctamente.', { type: 'info' });
      } catch (err) {
        window.MonconUI?.toast(`No se pudo deshacer: ${err.message}`, { type: 'error' });
      }
    });
  });
}

function initPanchaPropuestas() {
  if (!document.getElementById('portalPanchaPropuestas')) return;

  // Solo las pendientes (índice estado) y las últimas 20 acciones (índice timestamp):
  // la bandeja no muestra más que eso y los nodos crecen con cada ronda de Pancha.
  escuchar(() => onValue(query(ref(db, PATH_PROPUESTAS), orderByChild('estado'), equalTo('PENDIENTE')), (s) => {
    state.propuestas = s.val() || {};
    renderBandeja();
  }, () => {}));

  escuchar(() => onValue(query(ref(db, PATH_ACCIONES), orderByChild('timestamp'), limitToLast(20)), (s) => {
    state.acciones = s.val() || {};
    renderBandeja();
  }, () => {}));

  escuchar(() => onValue(ref(db, `${PATH_RESUMEN}/${hoySantiagoISO()}`), (s) => {
    state.resumenHoy = s.val() || null;
    renderBandeja();
  }, () => {}));

  escuchar(() => onValue(ref(db, PATH_AUTONOMIA), (s) => {
    const val = s.val();
    state.autonomiaActiva = val && typeof val.autonomiaActiva === 'boolean' ? val.autonomiaActiva : true;
    renderBandeja();
  }, () => {}));
}

if (window.MonconAuth && window.MonconAuth.user) {
  initPanchaPropuestas();
} else {
  document.addEventListener('moncon-auth-ready', initPanchaPropuestas, { once: true });
}
