// ============================================================================
// import-ui.js — Vista previa incremental (antes/después) y Deshacer (FASE 1B)
// ----------------------------------------------------------------------------
// - Regla de Excel históricos: solo se agregan registros nuevos; los que ya
//   existían se omiten y nunca se sobrescriben.
// - Muestra "X nuevas, Y ya existían (omitidas)" antes de grabar.
// - Ofrece botón "Deshacer última importación" por módulo.
// ============================================================================

import { deshacerUltimaImportacion, textoResumenImportacion } from './import-incremental.js?v=2026-12-19a';

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function confirmarVistaPreviaIncremental({ moduloLabel, fileName, diff }) {
  return new Promise((resolve) => {
    const prev = document.getElementById('monconIncrementalPreviewModal');
    if (prev) prev.remove();

    const nuevas = (diff.nuevas || []).length;
    const yaExistian = (diff.yaExistian || diff.sinCambios || []).length;
    const leidas = Number(diff.totalLeidas || (nuevas + yaExistian));

    const modal = document.createElement('div');
    modal.id = 'monconIncrementalPreviewModal';
    modal.className = 'fixed inset-0 z-[10050] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4';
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
          <div class="rounded-xl border border-[var(--mp-border)] bg-[var(--mp-surface-2)] p-3 text-xs font-semibold" role="status">
            ${leidas.toLocaleString('es-CL')} filas leídas:
            <span class="text-[var(--status-ok)] font-bold">${esc(textoResumenImportacion({ nuevas, yaExistian }))}</span>.
          </div>
          <p class="text-[11px] text-[var(--mp-text-muted)]">
            Solo se agregan los registros que no existen en la base. Los que ya existían no se modifican,
            aunque el archivo traiga otros valores para la misma llave.
          </p>

          ${nuevas === 0 ? `
            <p class="text-xs text-[var(--mp-text-muted)]">No hay registros nuevos que agregar. No se realizará ninguna escritura en Firebase.</p>
          ` : ''}
        </div>
        <div class="px-5 py-3 border-t border-[var(--mp-border)] flex items-center justify-end gap-2">
          <button type="button" id="incPrevCancel" class="mp-btn px-3 py-1.5 text-xs">Cancelar</button>
          ${nuevas > 0 ? `
            <button type="button" id="incPrevConfirm" class="mp-btn mp-btn--primary px-4 py-1.5 text-xs font-bold">
              Agregar ${nuevas.toLocaleString('es-CL')} registro(s) nuevo(s)
            </button>
          ` : ''}
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const close = (accepted) => {
      modal.remove();
      resolve(accepted);
    };

    modal.querySelector('#incPrevClose')?.addEventListener('click', () => close(false));
    modal.querySelector('#incPrevCancel')?.addEventListener('click', () => close(false));
    modal.querySelector('#incPrevConfirm')?.addEventListener('click', () => close(true));
  });
}

export async function ejecutarDeshacerConConfirmacion(modulo, moduloLabel, onDone) {
  const ok = window.MonconUI?.confirm
    ? await window.MonconUI.confirm({
      title: `Deshacer última importación (${moduloLabel})`,
      message: 'Se eliminarán los registros que agregó la última importación. Los que ya existían antes no se tocan. ¿Continuar?',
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
