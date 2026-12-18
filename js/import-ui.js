// ============================================================================
// import-ui.js — Vista previa incremental (antes/después) y Deshacer (FASE 1B)
// ----------------------------------------------------------------------------
// - Muestra conteos exactos: leídas, sin cambios, nuevas y modificadas.
// - Lista antes/después de filas modificadas antes de grabar.
// - Ofrece botón "Deshacer última importación" por módulo.
// ============================================================================

import { deshacerUltimaImportacion } from './import-incremental.js?v=2026-12-18a';

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function resumirCambios(antes, despues) {
  if (!antes || typeof antes !== 'object') return 'Registro nuevo';
  const diffs = [];
  const keys = new Set([...Object.keys(antes), ...Object.keys(despues || {})]);
  for (const k of keys) {
    if (k === 'huella' || k === 'actualizadoEn' || k === '_raw') continue;
    const va = antes[k] == null ? '' : String(antes[k]);
    const vd = despues && despues[k] != null ? String(despues[k]) : '';
    if (va !== vd) {
      diffs.push(`${k}: "${va || '—'}" → "${vd || '—'}"`);
    }
  }
  return diffs.slice(0, 4).join(' · ') || 'Actualización menor';
}

export function confirmarVistaPreviaIncremental({ moduloLabel, fileName, diff }) {
  return new Promise((resolve) => {
    const prev = document.getElementById('monconIncrementalPreviewModal');
    if (prev) prev.remove();

    const nuevas = (diff.nuevas || []).length;
    const modificadas = (diff.modificadas || []).length;
    const sinCambios = (diff.sinCambios || []).length;
    const leidas = Number(diff.totalLeidas || (nuevas + modificadas + sinCambios));

    const modsHtml = (diff.modificadas || []).slice(0, 25).map((m) => `
      <tr class="border-t border-[var(--mp-border)]">
        <td class="px-2 py-1.5 font-mono text-[11px] font-bold text-[var(--mp-accent-text)]">${esc(m.llave)}</td>
        <td class="px-2 py-1.5 text-[11px] text-[var(--mp-text)]">${esc(resumirCambios(m.antes, m.registro))}</td>
      </tr>
    `).join('');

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
          <button type="button" id="incPrevClose" class="mp-btn px-2.5 py-1 text-xs">✕</button>
        </div>
        <div class="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
          <div class="rounded-xl border border-[var(--mp-border)] bg-[var(--mp-surface-2)] p-3 text-xs font-semibold">
            ${leidas.toLocaleString('es-CL')} filas leídas:
            <span class="text-[var(--mp-text-muted)]">${sinCambios.toLocaleString('es-CL')} sin cambios</span>,
            <span class="text-[var(--status-ok)] font-bold">${nuevas.toLocaleString('es-CL')} nuevas</span>,
            <span class="text-[var(--status-warn)] font-bold">${modificadas.toLocaleString('es-CL')} modificadas</span>.
          </div>

          ${modificadas > 0 ? `
            <div class="space-y-1.5">
              <div class="text-[11px] font-bold uppercase text-[var(--mp-text-muted)]">Detalle antes / después (máx. 25)</div>
              <div class="overflow-x-auto rounded-xl border border-[var(--mp-border)]">
                <table class="w-full text-left border-collapse">
                  <thead class="bg-[var(--mp-surface-2)] text-[10px] uppercase text-[var(--mp-text-muted)]">
                    <tr><th class="px-2 py-1.5">Llave</th><th class="px-2 py-1.5">Cambios</th></tr>
                  </thead>
                  <tbody>${modsHtml}</tbody>
                </table>
              </div>
            </div>
          ` : ''}

          ${nuevas + modificadas === 0 ? `
            <p class="text-xs text-[var(--mp-text-muted)]">No hay cambios nuevos que grabar. No se realizará ninguna escritura en Firebase.</p>
          ` : ''}
        </div>
        <div class="px-5 py-3 border-t border-[var(--mp-border)] flex items-center justify-end gap-2">
          <button type="button" id="incPrevCancel" class="mp-btn px-3 py-1.5 text-xs">Cancelar</button>
          ${nuevas + modificadas > 0 ? `
            <button type="button" id="incPrevConfirm" class="mp-btn mp-btn--primary px-4 py-1.5 text-xs font-bold">
              Grabar ${nuevas + modificadas} cambio(s)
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
      message: 'Se revertirán los registros modificados y se eliminarán los registros nuevos de la última importación. ¿Continuar?',
      confirmText: 'Deshacer importación',
      tone: 'warning'
    })
    : true;
  if (!ok) return;

  try {
    const res = await deshacerUltimaImportacion(modulo);
    window.MonconUI?.toast(`Importación revertida (${res.revertidas} llaves restauradas).`, { type: 'info' });
    if (typeof onDone === 'function') onDone(res);
  } catch (err) {
    window.MonconUI?.toast(`No se pudo deshacer: ${err.message}`, { type: 'error' });
  }
}
