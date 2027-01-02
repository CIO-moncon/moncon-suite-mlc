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
import { escuchar } from './rtdb-lectura.js?v=2027-01-02v1';
import { hoySantiagoISO } from './semana-pms.js?v=2026-12-26a';
import { obtenerConfigPancha } from './pancha-router.js?v=2026-12-30v2';
import { escapeHtml as esc, fetchWithTimeout } from './utils.js?v=2026-12-22f';
import { FAENA_ACTIVA } from './faena-context.js?v=2026-12-22g';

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

// escapeHtml importado desde utils.js como esc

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
  const res = await fetchWithTimeout(`${workerUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(payload)
  }, 12000);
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

export function formatearResumenConfianza(p = {}) {
  const num = p.confianzaPct !== undefined && p.confianzaPct !== null ? Number(p.confianzaPct) : NaN;
  if (Number.isFinite(num)) {
    const pct = Math.max(0, Math.min(100, Math.round(num)));
    return { texto: `Confianza ${pct}%`, clase: pct >= 80 ? 'mp-chip--ok' : (pct >= 55 ? 'mp-chip--caution' : 'mp-chip--neutral') };
  }
  const c = String(p.confianza || '').trim().toUpperCase();
  if (c === 'ALTA') return { texto: 'Confianza alta', clase: 'mp-chip--ok' };
  if (c === 'MEDIA') return { texto: 'Confianza media', clase: 'mp-chip--caution' };
  if (c === 'BAJA') return { texto: 'Confianza baja', clase: 'mp-chip--neutral' };
  return null;
}

function getFaenaId() {
  return String((FAENA_ACTIVA && FAENA_ACTIVA.id) || 'mlc').toLowerCase();
}

function extraerMhAccion(a = {}) {
  if (a.mh) return String(a.mh).trim().toUpperCase();
  const match = String(a.rutaDestino || '').toUpperCase().match(/\b[A-Z]{2,4}[-_]?\d{3,6}[A-Z]?\b/);
  return match ? match[0] : '';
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
    ? pendientes.slice(0, 5).map((p) => {
      const confChip = formatearResumenConfianza(p);
      const nivel = p.nivelAutonomia || 'N2';
      const esConvergente = Boolean(p.correlacion && p.correlacion.esConvergente);
      const evidenciaList = Array.isArray(p.evidencia) ? p.evidencia.slice(0, 3) : [];
      return `
      <div class="rounded-lg border border-[var(--mp-border)] bg-[var(--mp-surface-2)] p-2.5 space-y-1.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="font-extrabold text-xs mono text-[var(--mp-accent-text)]">${esc(p.mh || 'PLANTA')}</span>
          <span class="text-[10px] text-[var(--mp-text-muted)]">${esc(p.norma || 'ISO 13374')}</span>
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="mp-chip mp-chip--neutral text-[10px]"><i class="fa-solid fa-shield-halved mr-1"></i>${esc(nivel)} · Requiere aprobación</span>
          ${confChip ? `<span class="mp-chip ${confChip.clase} text-[10px]">${esc(confChip.texto)}</span>` : ''}
          ${esConvergente ? '<span class="mp-chip mp-chip--crit text-[10px]"><i class="fa-solid fa-layer-group mr-1"></i>Convergencia</span>' : ''}
        </div>
        <div class="text-[11px] text-[var(--mp-text)]">${esc(p.motivo || p.tipo)}</div>
        ${evidenciaList.length ? `
          <ul class="text-[10px] text-[var(--mp-text-muted)] space-y-0.5 pl-3 list-disc">
            ${evidenciaList.map((e) => `<li>${esc(e.dato || 'Evidencia')}: <strong>${esc(e.valor || '')}</strong></li>`).join('')}
          </ul>
        ` : ''}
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
    `;
    }).join('')
    : '<p class="text-[11px] text-[var(--mp-text-muted)]">Sin propuestas pendientes de aprobación. Los agentes de Nivel 2 dejarán aquí sus borradores con citas de norma.</p>';

  const undoHtml = aplicadas.length && canApprove() ? `
    <div class="pt-2 mt-2 border-t border-[var(--mp-border)] space-y-2">
      <div class="text-[10px] font-bold uppercase text-[var(--mp-text-muted)]">Últimas acciones aplicadas · Resultado en terreno</div>
      ${aplicadas.map((a) => {
        const mhAcc = extraerMhAccion(a);
        const tipoAcc = a.tipo || 'general';
        return `
        <div class="rounded-sm border border-[var(--mp-border)] bg-[var(--mp-surface-2)] p-2 space-y-1.5">
          <div class="flex items-center justify-between gap-2 text-[11px]">
            <span class="truncate text-[var(--mp-text)]">${esc(a.rutaDestino)}</span>
            <button type="button" data-acc-undo="${esc(a.id)}" data-write-action="1" class="mp-btn py-0.5 px-2 text-[10px]"><i class="fa-solid fa-rotate-left mr-1"></i>Deshacer</button>
          </div>
          <div class="flex flex-wrap items-center gap-1">
            <button type="button" data-acc-outcome="confirmada" data-acc-id="${esc(a.id)}" data-acc-mh="${esc(mhAcc)}" data-acc-tipo="${esc(tipoAcc)}" class="mp-btn py-0.5 px-1.5 text-[10px]"><i class="fa-solid fa-circle-check mr-1"></i>Confirmada</button>
            <button type="button" data-acc-outcome="falsa_alarma" data-acc-id="${esc(a.id)}" data-acc-mh="${esc(mhAcc)}" data-acc-tipo="${esc(tipoAcc)}" class="mp-btn py-0.5 px-1.5 text-[10px]"><i class="fa-solid fa-triangle-exclamation mr-1"></i>Falsa alarma</button>
            <button type="button" data-acc-outcome="otro_modo_falla" data-acc-id="${esc(a.id)}" data-acc-mh="${esc(mhAcc)}" data-acc-tipo="${esc(tipoAcc)}" class="mp-btn py-0.5 px-1.5 text-[10px]"><i class="fa-solid fa-wrench mr-1"></i>Otro modo</button>
          </div>
        </div>
      `;
      }).join('')}
    </div>
  ` : '';

  host.innerHTML = `${killSwitchHtml}${resumenHtml}<div class="space-y-2">${listHtml}</div>${undoHtml}`;
}

function bindBandejaDelegation(host) {
  if (!host || host.dataset.delegated) return;
  host.dataset.delegated = '1';
  host.addEventListener('click', async (ev) => {
    const ksBtn = ev.target.closest('#btnPanchaKillSwitch');
    if (ksBtn) {
      const next = !state.autonomiaActiva;
      try {
        await postWorkerPancha('/api/pancha/autonomia', { autonomiaActiva: next });
        window.MonconUI?.toast(next ? 'Autonomía de Pancha reactivada.' : 'Autonomía de Pancha apagada al instante.', { type: next ? 'success' : 'warning' });
      } catch (err) {
        window.MonconUI?.toast(`Error actualizando autonomía: ${err.message}`, { type: 'error' });
      }
      return;
    }

    const rejBtn = ev.target.closest('[data-prop-reject]');
    if (rejBtn) {
      const id = rejBtn.getAttribute('data-prop-reject');
      try {
        await postWorkerPancha('/api/pancha/propuestas/rechazar', { id });
        window.MonconUI?.toast('Propuesta rechazada.', { type: 'info' });
      } catch (err) {
        window.MonconUI?.toast(`No se pudo rechazar: ${err.message}`, { type: 'error' });
      }
      return;
    }

    const appBtn = ev.target.closest('[data-prop-approve]');
    if (appBtn) {
      const id = appBtn.getAttribute('data-prop-approve');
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
      return;
    }

    const fbBtn = ev.target.closest('[data-prop-fb]');
    if (fbBtn) {
      const voto = fbBtn.getAttribute('data-prop-fb');
      const tipo = fbBtn.getAttribute('data-prop-tipo') || 'general';
      const mh = fbBtn.getAttribute('data-prop-mh') || '';
      let correccion = '';
      if (voto === 'corregir') {
        const val = window.MonconUI?.prompt
          ? await window.MonconUI.prompt({ title: 'Corregir criterio de PanchItA', message: `Corrección para memoria de ${mh || 'planta'}:`, placeholder: 'Describe el criterio correcto…', confirmText: 'Guardar' })
          : '';
        correccion = val || '';
        if (!correccion.trim()) return;
      }
      try {
        await postWorkerPancha('/api/pancha/feedback', { voto, tipo, mh, correccion, faenaId: getFaenaId() });
        window.MonconUI?.toast('Feedback registrado para aprendizaje de Panchita.', { type: 'success' });
      } catch (err) {
        window.MonconUI?.toast(`Error registrando feedback: ${err.message}`, { type: 'error' });
      }
      return;
    }

    const outBtn = ev.target.closest('[data-acc-outcome]');
    if (outBtn) {
      const resultadoIntervencion = outBtn.getAttribute('data-acc-outcome');
      const accionId = outBtn.getAttribute('data-acc-id') || '';
      const mh = outBtn.getAttribute('data-acc-mh') || '';
      const tipo = outBtn.getAttribute('data-acc-tipo') || 'general';
      let modoFallaReal = '';
      let correccion = '';
      if (resultadoIntervencion === 'otro_modo_falla') {
        const val = window.MonconUI?.prompt
          ? await window.MonconUI.prompt({
              title: 'Registrar modo de falla real',
              message: `Describe el modo de falla encontrado en ${mh || 'terreno'}:`,
              placeholder: 'Ej. Desalineamiento en acople, fuga de sello…',
              confirmText: 'Guardar'
            })
          : '';
        modoFallaReal = (val || '').trim();
        if (!modoFallaReal) return;
        correccion = `Modo real en terreno: ${modoFallaReal}`;
      }
      try {
        await postWorkerPancha('/api/pancha/feedback', {
          tipo,
          voto: resultadoIntervencion === 'confirmada' ? 'util' : 'no_util',
          resultadoIntervencion,
          mh,
          accionId,
          modoFallaReal,
          correccion,
          faenaId: getFaenaId()
        });
        window.MonconUI?.toast('Resultado post-intervención registrado en la memoria de PanchItA.', { type: 'success' });
      } catch (err) {
        window.MonconUI?.toast(`Error registrando resultado: ${err.message}`, { type: 'error' });
      }
      return;
    }

    const undoBtn = ev.target.closest('[data-acc-undo]');
    if (undoBtn) {
      const id = undoBtn.getAttribute('data-acc-undo');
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
    }
  });
}

function initPanchaPropuestas() {
  const host = document.getElementById('portalPanchaPropuestas');
  if (!host) return;
  bindBandejaDelegation(host);

  // Escucha liviana siempre activa: solo propuestas PENDIENTE (para mantener al día el contador del <summary>).
  escuchar(() => onValue(query(ref(db, PATH_PROPUESTAS), orderByChild('estado'), equalTo('PENDIENTE')), (s) => {
    state.propuestas = s.val() || {};
    renderBandeja();
  }, () => {}));

  let detalleIniciado = false;
  const iniciarDetalle = () => {
    if (detalleIniciado) return;
    detalleIniciado = true;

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
  };

  const detalle = document.getElementById('portalDetalleOperativo');
  const esTv = document.documentElement.classList.contains('tv-mode');
  if (!detalle || detalle.open || esTv) {
    iniciarDetalle();
  } else {
    detalle.addEventListener('toggle', () => {
      if (detalle.open) iniciarDetalle();
    });
  }
}

if (window.MonconAuth && window.MonconAuth.user) {
  initPanchaPropuestas();
} else {
  document.addEventListener('moncon-auth-ready', initPanchaPropuestas, { once: true });
}
