// ============================================================================
// Pancha — Panel de Administración de Proveedores Gratuitos / Open-Source
// Montado en usuarios.html (solo visible para rol 'administrador').
// Permite configurar claves gratuitas opcionales en configuracion_ia/pancha
// para maximizar disponibilidad con failover silencioso.
// ============================================================================

import { db, ref, get, set } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-16g';
import { analizarConPancha, getMensajeFalloTotal } from './pancha-router.js?v=2026-12-14ad';

const PATH_PANCHA_CFG = (CONFIG_PLANTA.pancha && CONFIG_PLANTA.pancha.rutaFirebaseConfig) || 'configuracion_ia/pancha';
const PATH_GEMINI_KEY = (CONFIG_PLANTA.pancha && CONFIG_PLANTA.pancha.rutaFirebaseGeminiKey) || 'configuracion_ia/gemini_api_key';

const ADMIN_GROUPS = [
  { key: 'groq', label: 'Groq Free (Llama 3.3 70B / Qwen)', ids: ['groq_llama70b', 'groq_qwen'], placeholder: 'gsk_... (opcional, gratis en console.groq.com)' },
  { key: 'cerebras', label: 'Cerebras Free (Llama 3.3 70B)', ids: ['cerebras_llama70b'], placeholder: 'csk-... (opcional, gratis en cloud.cerebras.ai)' },
  { key: 'sambanova', label: 'SambaNova Free (Llama 3.3 70B)', ids: ['sambanova_llama70b'], placeholder: 'API key opcional (cloud.sambanova.ai)' },
  { key: 'openrouter', label: 'OpenRouter Free (Llama / Qwen / DeepSeek / Mistral)', ids: ['openrouter_llama_free', 'openrouter_qwen_free', 'openrouter_deepseek_free', 'openrouter_mistral_free'], placeholder: 'sk-or-v1-... (opcional, gratis en openrouter.ai)' },
  { key: 'huggingface', label: 'HuggingFace Router Free (Qwen 2.5 72B)', ids: ['huggingface_qwen'], placeholder: 'hf_... (opcional, gratis en huggingface.co)' },
  { key: 'gemini', label: 'Gemini 2.5 Flash Free (Respaldo compartido)', ids: ['gemini_free'], placeholder: 'AIza... (compartida con Espectros IA)' }
];

function notify(msg, type = 'info') {
  if (window.MonconUI && window.MonconUI.toast) window.MonconUI.toast(msg, type);
}

async function mountPanchaAdminPanel() {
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
          <i class="fa-solid fa-robot text-[var(--mp-accent)] mr-1.5"></i>Pancha · Cascada de Proveedores IA Gratuitos / Open-Source
        </h2>
        <p class="text-xs text-[var(--mp-text-muted)]">
          Nivel 1 (rutas gratuitas sin clave + locales) se intenta siempre primero. Agrega aquí claves gratuitas de respaldo para garantizar disponibilidad continua con failover silencioso.
        </p>
      </div>
      <div class="flex items-center gap-2">
        <button id="panchaAdminTestBtn" type="button" class="px-3 py-1.5 rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] hover:border-[var(--mp-accent-border)] text-xs font-bold text-[var(--mp-text)] transition">
          <i class="fa-solid fa-vial mr-1.5 text-[var(--mp-accent)]"></i>Probar Pancha
        </button>
        <button id="panchaAdminSaveBtn" type="button" class="px-3.5 py-1.5 rounded-xl bg-[var(--mp-accent)] hover:opacity-90 text-white text-xs font-bold transition">
          <i class="fa-solid fa-floppy-disk mr-1.5"></i>Guardar Cascada
        </button>
      </div>
    </div>

    <div id="panchaAdminStatus" class="hidden text-xs font-semibold px-3 py-2 rounded-xl border"></div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
      ${ADMIN_GROUPS.map((g) => `
        <div class="rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] p-3 space-y-1.5">
          <label for="panchaKey_${g.key}" class="block text-xs font-bold text-[var(--mp-text)]">${g.label}</label>
          <input id="panchaKey_${g.key}" type="password" autocomplete="off" placeholder="${g.placeholder}"
            class="w-full rounded-lg bg-[var(--mp-surface)] border border-[var(--mp-border)] focus:border-[var(--mp-accent)] focus:outline-none px-2.5 py-1.5 text-xs text-[var(--mp-text)]" />
        </div>
      `).join('')}
    </div>
  `;

  main.appendChild(sec);

  // Cargar claves actuales
  try {
    const [pSnap, gSnap] = await Promise.all([
      get(ref(db, PATH_PANCHA_CFG)).catch(() => null),
      get(ref(db, PATH_GEMINI_KEY)).catch(() => null)
    ]);
    const provs = (pSnap && pSnap.exists() && pSnap.val().proveedores) || {};
    ADMIN_GROUPS.forEach((g) => {
      const inp = document.getElementById(`panchaKey_${g.key}`);
      if (!inp) return;
      if (g.key === 'gemini' && gSnap && gSnap.exists()) {
        inp.value = String(gSnap.val() || '');
        return;
      }
      const firstId = g.ids[0];
      if (provs[firstId] && provs[firstId].apiKey) {
        inp.value = String(provs[firstId].apiKey);
      }
    });
  } catch (e) {}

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
      const proveedoresPayload = {};
      let geminiKey = '';
      ADMIN_GROUPS.forEach((g) => {
        const val = (document.getElementById(`panchaKey_${g.key}`)?.value || '').trim();
        if (g.key === 'gemini') {
          geminiKey = val;
        }
        g.ids.forEach((id) => {
          proveedoresPayload[id] = { apiKey: val, habilitado: true };
        });
      });

      await set(ref(db, `${PATH_PANCHA_CFG}/proveedores`), proveedoresPayload);
      if (geminiKey && geminiKey.length >= 20) {
        await set(ref(db, PATH_GEMINI_KEY), geminiKey).catch(() => {});
        try { localStorage.setItem('moncon_gemini_api_key', geminiKey); } catch (e) {}
      }

      if (window.MonconAudit && typeof window.MonconAudit.log === 'function') {
        window.MonconAudit.log('pancha_ia', 'configurar_cascada', PATH_PANCHA_CFG, 'Cascada de proveedores IA actualizada');
      }
      showStatus('Cascada de proveedores guardada correctamente en Firebase.', true);
      notify('Cascada de Pancha actualizada.', 'success');
    } catch (err) {
      showStatus('No se pudo guardar en Firebase. Verifica que las reglas firebase-rules.json estén publicadas.', false);
    } finally {
      saveBtn.disabled = false;
    }
  });

  testBtn.addEventListener('click', async () => {
    testBtn.disabled = true;
    showStatus('Probando conectividad de Pancha...', true);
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
        showStatus(`Pancha operativa (severidad de prueba: ${res.data.severidadSugerida}).`, true);
      } else {
        showStatus(getMensajeFalloTotal(), false);
      }
    } catch (e) {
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
