// ============================================================================
// import-ui.js — Vista previa incremental (antes/después) y Deshacer (FASE 1B)
// ----------------------------------------------------------------------------
// - Regla de Excel históricos: solo se agregan registros nuevos; los que ya
//   existían se omiten y nunca se sobrescriben.
// - Muestra "X nuevas, Y ya existían (omitidas)" antes de grabar.
// - Ofrece botón "Deshacer última importación" por módulo.
// ============================================================================

import { deshacerUltimaImportacion, textoResumenImportacion } from './import-incremental.js?v=2026-12-30v2';
import { escapeHtml as esc } from './utils.js?v=2026-12-22f';

// esc centralizado en ./utils.js

function avisarFase(fase, datos = {}) {
  try { window.dispatchEvent(new CustomEvent('moncon-import-fase', { detail: { fase, ...datos } })); } catch { /* nada */ }
}

export function confirmarVistaPreviaIncremental({ moduloLabel, fileName, diff }) {
  avisarFase('vista-previa');
  return new Promise((resolve) => {
    const prev = document.getElementById('monconIncrementalPreviewModal');
    if (prev) prev.remove();

    const nuevas = (diff.nuevas || []).length;
    const modificadas = (diff.modificadas || []).length;
    const yaExistian = (diff.yaExistian || diff.sinCambios || []).length;
    const leidas = Number(diff.totalLeidas || (nuevas + modificadas + yaExistian));
    const total = nuevas + modificadas;
    const equiposSet = new Set();
    [...(diff.nuevas || []), ...(diff.modificadas || [])].forEach((item) => {
      const r = item && item.registro;
      if (!r || typeof r !== 'object') return;
      const cand = String(r.mh || r.equipo || r.tagEquipo || r.e || '').trim().toUpperCase();
      if (/^MH\d{3,6}[A-Z]?$/.test(cand)) equiposSet.add(cand);
    });
    const equiposLista = Array.from(equiposSet).sort();
    const equiposHtml = equiposLista.length
      ? `<div class="flex flex-wrap items-center gap-1.5 text-[11px]"><span class="text-[var(--mp-text-muted)] font-semibold">Equipos afectados:</span>${equiposLista.slice(0, 6).map((eq) => `<span class="px-1.5 py-0.5 rounded-sm bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-500/40 font-bold mono">${esc(eq)}</span>`).join('')}${equiposLista.length > 6 ? `<span class="text-[var(--mp-text-muted)]">+${equiposLista.length - 6} más</span>` : ''}</div>`
      : '';

    const modal = document.createElement('div');
    modal.id = 'monconIncrementalPreviewModal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', `Vista previa incremental · ${moduloLabel}`);
    modal.className = 'fixed inset-0 z-[10050] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4';
    modal.innerHTML = `
      <div class="w-full max-w-2xl rounded-2xl border border-[var(--mp-border)] bg-[var(--mp-surface)] text-[var(--mp-text)] shadow-2xl overflow-hidden">
        <div class="px-5 py-3.5 border-b border-[var(--mp-border)] flex items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-extrabold">Vista previa incremental · ${esc(moduloLabel)}</h3>
            <p class="text-[11px] text-[var(--mp-text-muted)]">${esc(fileName)}</p>
          </div>
          <button type="button" id="incPrevClose" class="mp-btn px-2.5 py-1 text-xs" aria-label="Cerrar vista previa">✕</button>
        </div>
        <div class="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
          <div class="grid grid-cols-3 gap-2 text-center" role="status">
            <div class="rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2">
              <div class="text-lg font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400">${nuevas.toLocaleString('es-CL')}</div>
              <div class="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">Nuevos</div>
            </div>
            <div class="rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-950/30 px-3 py-2">
              <div class="text-lg font-extrabold tabular-nums text-blue-700 dark:text-blue-400">${modificadas.toLocaleString('es-CL')}</div>
              <div class="text-[11px] font-semibold text-blue-800 dark:text-blue-300">Con cambios</div>
            </div>
            <div class="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 px-3 py-2">
              <div class="text-lg font-extrabold tabular-nums text-slate-700 dark:text-slate-300">${yaExistian.toLocaleString('es-CL')}</div>
              <div class="text-[11px] font-semibold text-slate-600 dark:text-slate-400">Ya existían</div>
            </div>
          </div>
          ${equiposHtml}
          <div class="rounded-xl border border-[var(--mp-border)] bg-[var(--mp-surface-2)] p-3 text-xs font-semibold">
            ${leidas.toLocaleString('es-CL')} filas leídas:
            <span class="text-[var(--status-ok)] font-bold">${esc(textoResumenImportacion({ nuevas, modificadas, yaExistian }))}</span>.
          </div>
          <p class="text-[11px] text-[var(--mp-text-muted)]">
            Se agregan los registros que no existen. En los que ya existían solo se actualizan los campos
            que cambiaron (por ejemplo, un estado SAP que pasó de LIB a CTEC). Un campo vacío en el archivo
            nunca borra un dato, y la importación se puede deshacer.
          </p>

          ${total === 0 ? `
            <p class="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Todos los registros leídos (${leidas.toLocaleString('es-CL')}) ya están actualizados en la base. No se requiere guardar cambios.</p>
          ` : ''}
        </div>
        <div class="px-5 py-3 border-t border-[var(--mp-border)] flex items-center justify-end gap-2">
          ${total > 0 ? `
            <button type="button" id="incPrevCancel" class="mp-btn px-3 py-1.5 text-xs">Cancelar</button>
            <button type="button" id="incPrevConfirm" class="mp-btn mp-btn--primary px-4 py-1.5 text-xs font-bold">
              Guardar ${nuevas.toLocaleString('es-CL')} nuevo(s) y ${modificadas.toLocaleString('es-CL')} con cambios
            </button>
          ` : `
            <button type="button" id="incPrevCancel" class="mp-btn mp-btn--primary px-4 py-1.5 text-xs font-bold">Entendido</button>
          `}
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const alTecla = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(false);
      }
    };
    const close = (accepted) => {
      document.removeEventListener('keydown', alTecla);
      modal.remove();
      avisarFase(accepted ? 'confirmado' : 'cancelado', { sinCambios: total === 0, leidos: leidas, yaExistian });
      resolve(accepted);
    };

    document.addEventListener('keydown', alTecla);
    modal.querySelector('#incPrevClose')?.addEventListener('click', () => close(false));
    modal.querySelector('#incPrevCancel')?.addEventListener('click', () => close(false));
    modal.querySelector('#incPrevConfirm')?.addEventListener('click', () => close(true));
    const foco = modal.querySelector('#incPrevConfirm') || modal.querySelector('#incPrevCancel');
    if (foco instanceof HTMLElement) setTimeout(() => foco.focus(), 0);
  });
}

export async function ejecutarDeshacerConConfirmacion(modulo, moduloLabel, onDone) {
  const ok = window.MonconUI?.confirm
    ? await window.MonconUI.confirm({
      title: `Deshacer última importación (${moduloLabel})`,
      message: 'Se eliminarán los registros que agregó la última importación y los que actualizó vuelven a sus valores anteriores. ¿Continuar?',
      confirmText: 'Deshacer importación',
      tone: 'warning'
    })
    : true;
  if (!ok) return;

  try {
    const res = await deshacerUltimaImportacion(modulo);
    window.MonconUI?.toast(`Importación revertida (${res.revertidas} registros quitados).`, { type: 'info' });
    if (typeof onDone === 'function') onDone(res);
  } catch (err) {
    window.MonconUI?.toast(`No se pudo deshacer: ${err.message}`, { type: 'error' });
  }
}
