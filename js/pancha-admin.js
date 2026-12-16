// ============================================================================
// PanchItA — Panel de Administración de Proveedores en Cascada (Sin API Keys)
// Montado en usuarios.html (solo visible para rol 'administrador').
// Las claves viven exclusivamente en Google Cloud Secret Manager y se consumen
// desde la Cloud Function `panchaIaProxy`. Aquí solo se habilitan/deshabilitan
// proveedores en la cascada y se prueba la conectividad del servicio.
// ============================================================================

import { db, ref, get, update } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-16d';
import { analizarConPancha, getMensajeFalloTotal, purgeLocalAiKeys } from './pancha-router.js?v=2026-12-16e';

const PATH_PANCHA_CFG = (CONFIG_PLANTA.pancha && CONFIG_PLANTA.pancha.rutaFirebaseConfig) || 'configuracion_ia/pancha';

const ADMIN_GROUPS = [
  { key: 'groq', label: 'Groq (Llama 3.1 / 3.3 70B & Visión)', secretName: 'GROQ_API_KEY', ids: ['groq_llama70b', 'groq_qwen', 'groq_vision'] },
  { key: 'cerebras', label: 'Cerebras (Llama 3.1 / 3.3)', secretName: 'CEREBRAS_API_KEY', ids: ['cerebras_llama70b'] },
  { key: 'sambanova', label: 'SambaNova (Llama 3.3 70B)', secretName: 'SAMBANOVA_API_KEY', ids: ['sambanova_llama70b'] },
  { key: 'openrouter', label: 'OpenRouter Free (Modelos Texto & Visión)', secretName: 'OPENROUTER_API_KEY', ids: ['openrouter_llama_free', 'openrouter_qwen_free', 'openrouter_deepseek_free', 'openrouter_mistral_free'] },
  { key: 'huggingface', label: 'HuggingFace Router (Qwen 2.5 72B)', secretName: 'HUGGINGFACE_API_KEY', ids: ['huggingface_qwen'] },
  { key: 'gemini', label: 'Gemini 2.5 Flash (Espectros IA & Respaldo)', secretName: 'GEMINI_API_KEY', ids: ['gemini_free'] }
];

function notify(msg, type = 'info') {
  if (window.MonconUI && typeof window.MonconUI.toast === 'function') {
    window.MonconUI.toast(msg, { type });
  }
}

async function mountPanchaAdminPanel() {
  purgeLocalAiKeys();
  if (!window.MonconAuth || window.MonconAuth.role !== 'administrador') return;
  if (document.getElementById('panchaAdminSection')) return;

  const main = document.querySelector('main') || document.body;
  const sec = document.createElement('section');
  sec.id = 'panchaAdminSection';
  sec.className = 'glass-card mp-card rounded-2xl p-5 space-y-4 mt-6';

  sec.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-sm font-extrabold text-[var(--mp-text)]">
          <i class="fa-solid fa-robot text-[var(--mp-accent)] mr-1.5"></i>PanchItA · Cascada de Proveedores IA (Cloud Function + Secret Manager)
        </h2>
        <p class="text-xs text-[var(--mp-text-muted)]">
          Las API keys se almacenan únicamente en <strong>Google Cloud Secret Manager</strong> y nunca viajan al navegador. Activa o desactiva aquí qué proveedores participan en el failover automático.
        </p>
      </div>
      <div class="flex items-center gap-2">
        <button id="panchaAdminTestBtn" type="button" class="px-3 py-1.5 rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] hover:border-[var(--mp-accent-border)] text-xs font-bold text-[var(--mp-text)] transition">
          <i class="fa-solid fa-vial mr-1.5 text-[var(--mp-accent)]"></i>Probar PanchItA
        </button>
        <button id="panchaAdminSaveBtn" type="button" class="px-3.5 py-1.5 rounded-xl bg-[var(--mp-accent)] hover:opacity-90 text-white text-xs font-bold transition">
          <i class="fa-solid fa-floppy-disk mr-1.5"></i>Guardar Estado Cascada
        </button>
      </div>
    </div>

    <div id="panchaAdminStatus" class="hidden text-xs font-semibold px-3 py-2 rounded-xl border"></div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
      ${ADMIN_GROUPS.map((g) => `
        <label for="panchaEnable_${g.key}" class="rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] p-3 flex items-center justify-between gap-3 cursor-pointer">
          <div class="space-y-0.5">
            <span class="block text-xs font-bold text-[var(--mp-text)]">${g.label}</span>
            <span class="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--mp-text-muted)] mono">
              <i class="fa-solid fa-lock text-emerald-600"></i>Secret Manager: ${g.secretName}
            </span>
          </div>
          <input id="panchaEnable_${g.key}" type="checkbox" checked
            class="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
        </label>
      `).join('')}
    </div>
  `;

  main.appendChild(sec);

  // Cargar únicamente la bandera `habilitado` de cada proveedor (nunca claves)
  try {
    const gSnap = await Promise.all(
      ADMIN_GROUPS.map((g) => get(ref(db, `${PATH_PANCHA_CFG}/proveedores/${g.ids[0]}/habilitado`)).catch(() => null))
    );
    ADMIN_GROUPS.forEach((g, idx) => {
      const chk = document.getElementById(`panchaEnable_${g.key}`);
      const snap = gSnap[idx];
      if (!chk || !snap || !snap.exists()) return;
      chk.checked = snap.val() !== false;
    });
  } catch (_e) {}

  const statusEl = document.getElementById('panchaAdminStatus');
  const saveBtn = document.getElementById('panchaAdminSaveBtn');
  const testBtn = document.getElementById('panchaAdminTestBtn');

  function showStatus(msg, ok = true) {
    if (!statusEl) return;
    statusEl.textContent = msg;
    statusEl.className = ok
      ? 'text-xs font-semibold px-3 py-2 rounded-xl border bg-[var(--status-ok-bg)] border-[var(--status-ok-border)] text-[var(--status-ok)]'
      : 'text-xs font-semibold px-3 py-2 rounded-xl border bg-[var(--status-warn-bg)] border-[var(--status-warn-border)] text-[var(--status-warn)]';
  }

  saveBtn.addEventListener('click', async () => {
    saveBtn.disabled = true;
    try {
      const updatesPayload = {};
      ADMIN_GROUPS.forEach((g) => {
        const enabled = Boolean(document.getElementById(`panchaEnable_${g.key}`)?.checked);
        g.ids.forEach((id) => {
          updatesPayload[`${id}/habilitado`] = enabled;
        });
      });

      await update(ref(db, `${PATH_PANCHA_CFG}/proveedores`), updatesPayload);

      if (window.MonconAudit && typeof window.MonconAudit.log === 'function') {
        window.MonconAudit.log('pancha_ia', 'configurar_cascada', PATH_PANCHA_CFG, 'Estado habilitado/deshabilitado de proveedores IA actualizado');
      }
      showStatus('Estado de proveedores guardado correctamente (las claves permanecen en Secret Manager).', true);
      notify('Cascada de PanchItA actualizada.', 'success');
    } catch (_err) {
      showStatus('No se pudo guardar en Firebase. Verifica tus permisos de administrador.', false);
    } finally {
      saveBtn.disabled = false;
    }
  });

  testBtn.addEventListener('click', async () => {
    testBtn.disabled = true;
    showStatus('Probando Cloud Function panchaIaProxy...', true);
    try {
      const res = await analizarConPancha(
        {
          equipo: 'MH2709',
          tecnica: 'Vibraciones',
          descripcion: 'Prueba rápida de conectividad: vibración estable 2.1 mm/s RMS.'
        },
        { especialista: 'vibraciones', forceRefreshConfig: true }
      );
      if (res && res.ok) {
        showStatus(`Cloud Function operativa (severidad de prueba: ${res.data.severidadSugerida}).`, true);
      } else {
        showStatus(getMensajeFalloTotal(), false);
      }
    } catch (_e) {
      showStatus(getMensajeFalloTotal(), false);
    } finally {
      testBtn.disabled = false;
    }
  });
}

if (window.MonconAuth && window.MonconAuth.user) {
  mountPanchaAdminPanel();
} else {
  document.addEventListener('moncon-auth-ready', mountPanchaAdminPanel, { once: true });
}
