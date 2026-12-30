// ============================================================================
// Pancha — Panel de Administración (Usuarios > Pancha)
// - Cero API keys en navegador o Firebase: solo configura URL del Worker
//   (moncon-pancha-proxy) y Ollama local opcional.
// - "Probar Pancha" prueba cada ruta por separado y muestra estado
//   (OK, 401, 402, 404, 429, timeout o CORS), modelo y tiempo en ms.
// ============================================================================

import { auth, db, ref, get, update } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v1';
import { obtenerConfigPancha, diagnosticarPancha } from './pancha-router.js?v=2026-12-30v1';
import { escapeHtml, fetchWithTimeout } from './utils.js?v=2026-12-22f';

const PATH_PANCHA_CFG = (CONFIG_PLANTA.pancha && CONFIG_PLANTA.pancha.rutaFirebaseConfig) || 'configuracion_ia/pancha';

function notify(msg, type = 'info') {
  if (window.MonconUI && window.MonconUI.toast) window.MonconUI.toast(msg, type);
}

// escapeHtml centralizado en ./utils.js

function badgeClaseEstado(estado) {
  const s = String(estado || '').toUpperCase();
  if (s === 'OK') return 'mp-chip mp-chip--ok';
  if (s === 'DESHABILITADO') return 'mp-chip mp-chip--neutral';
  if (s === '429' || s === 'TIMEOUT') return 'mp-chip mp-chip--warn';
  return 'mp-chip mp-chip--crit';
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
          <i class="fa-solid fa-robot text-[var(--mp-accent)] mr-1.5"></i>Pancha · Proxy Open-Source y Diagnóstico de Rutas
        </h2>
        <p class="text-xs text-[var(--mp-text-muted)]">
          Cascada 100 % open source: Ollama local (opcional) → Groq (gpt-oss / Qwen) → Cloudflare Workers AI → OpenRouter (:free).
          Las API keys viven solo como secrets del Worker <code class="mono">moncon-pancha-proxy</code>.
        </p>
      </div>
      <div class="flex items-center gap-2">
        <button id="panchaAdminTestBtn" type="button" class="px-3 py-1.5 rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] hover:border-[var(--mp-accent-border)] text-xs font-bold text-[var(--mp-text)] transition">
          <i class="fa-solid fa-vial mr-1.5 text-[var(--mp-accent)]"></i>Probar Pancha
        </button>
        <button id="panchaAdminSaveBtn" type="button" data-write-action="1" class="px-3.5 py-1.5 rounded-xl bg-[var(--mp-accent)] hover:opacity-90 text-white text-xs font-bold transition">
          <i class="fa-solid fa-floppy-disk mr-1.5"></i>Guardar Configuración
        </button>
      </div>
    </div>

    <div id="panchaAdminStatus" class="hidden text-xs font-semibold px-3 py-2 rounded-xl border"></div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
      <div class="rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] p-3 space-y-1.5 md:col-span-2">
        <label for="panchaWorkerUrl" class="block text-xs font-bold text-[var(--mp-text)]">
          URL del Cloudflare Worker (<code class="mono">moncon-pancha-proxy</code>)
        </label>
        <input id="panchaWorkerUrl" type="url" autocomplete="off"
          placeholder="https://moncon-pancha-proxy.<tu-subdominio>.workers.dev"
          class="w-full rounded-lg bg-[var(--mp-surface)] border border-[var(--mp-border)] focus:border-[var(--mp-accent)] focus:outline-hidden px-2.5 py-1.5 text-xs text-[var(--mp-text)] mono" />
      </div>

      <div class="rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] p-3 space-y-2">
        <label class="flex items-center gap-2 text-xs font-bold text-[var(--mp-text)] cursor-pointer">
          <input id="panchaOllamaEnabled" type="checkbox" class="rounded-sm border-[var(--mp-border)]" />
          <span>Habilitar Ollama local (opcional)</span>
        </label>
        <input id="panchaOllamaEndpoint" type="url" autocomplete="off"
          placeholder="http://127.0.0.1:11434/v1/chat/completions"
          class="w-full rounded-lg bg-[var(--mp-surface)] border border-[var(--mp-border)] focus:border-[var(--mp-accent)] focus:outline-hidden px-2.5 py-1.5 text-xs text-[var(--mp-text)] mono" />
      </div>

      <div class="rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] p-3 space-y-2">
        <label for="panchaOllamaModel" class="block text-xs font-bold text-[var(--mp-text)]">Modelo Ollama local</label>
        <input id="panchaOllamaModel" type="text" autocomplete="off"
          placeholder="qwen2.5:7b-instruct"
          class="w-full rounded-lg bg-[var(--mp-surface)] border border-[var(--mp-border)] focus:border-[var(--mp-accent)] focus:outline-hidden px-2.5 py-1.5 text-xs text-[var(--mp-text)] mono" />
        <p class="text-[11px] text-[var(--mp-text-muted)]">Requiere <code class="mono">OLLAMA_ORIGINS=https://cio-moncon.github.io</code>.</p>
      </div>
    </div>

    <div class="rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] p-3 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-bold text-[var(--mp-text)]">Niveles de autonomía por herramienta y rol (0=Leer · 1=Sugerir · 2=Preparar · 3=Aprobar · 4=Auto)</span>
        <button id="panchaSaveMatrixBtn" type="button" data-write-action="1" class="mp-btn py-1 px-2.5 text-[11px]">Guardar Matriz</button>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse text-[11px]">
          <thead class="text-[var(--mp-text-muted)] uppercase text-[10px] border-b border-[var(--mp-border)]">
            <tr>
              <th class="py-1.5 pr-3">Herramienta MCP</th>
              <th class="py-1.5 px-2">Analista</th>
              <th class="py-1.5 px-2">Administrador</th>
            </tr>
          </thead>
          <tbody id="panchaAutonomiaMatrixBody" class="divide-y divide-[var(--mp-border)]"></tbody>
        </table>
      </div>
    </div>

    <div class="rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] p-3 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-bold text-[var(--mp-text)]">Métricas de autonomía ganada y precisión en terreno</span>
        <span id="panchaAutonomiaStateBadge" class="mp-chip mp-chip--neutral">Cargando…</span>
      </div>
      <div id="panchaMetricasAutonomiaWrap" class="text-[11px] text-[var(--mp-text-muted)]">Cargando métricas…</div>
    </div>

    <div id="panchaDiagTableWrap" class="hidden overflow-x-auto rounded-xl border border-[var(--mp-border)]">
      <table class="w-full text-left border-collapse text-xs">
        <thead class="bg-[var(--mp-surface-2)] text-[var(--mp-text-muted)] uppercase text-[10px]">
          <tr>
            <th class="px-3 py-2 font-bold">Ruta</th>
            <th class="px-3 py-2 font-bold">Modelo</th>
            <th class="px-3 py-2 font-bold">Estado</th>
            <th class="px-3 py-2 font-bold text-right">Tiempo</th>
            <th class="px-3 py-2 font-bold">Detalle</th>
          </tr>
        </thead>
        <tbody id="panchaDiagTableBody" class="divide-y divide-[var(--mp-border)]"></tbody>
      </table>
    </div>
  `;

  main.appendChild(sec);

  const workerUrlInput = document.getElementById('panchaWorkerUrl');
  const ollamaEnabledInput = document.getElementById('panchaOllamaEnabled');
  const ollamaEndpointInput = document.getElementById('panchaOllamaEndpoint');
  const ollamaModelInput = document.getElementById('panchaOllamaModel');
  const statusEl = document.getElementById('panchaAdminStatus');
  const saveBtn = document.getElementById('panchaAdminSaveBtn');
  const testBtn = document.getElementById('panchaAdminTestBtn');
  const diagWrap = document.getElementById('panchaDiagTableWrap');
  const diagBody = document.getElementById('panchaDiagTableBody');
  const matrixBody = document.getElementById('panchaAutonomiaMatrixBody');
  const saveMatrixBtn = document.getElementById('panchaSaveMatrixBtn');

  const MATRIX_TOOLS = [
    { name: 'leerEquipo', defAnalista: 0, defAdmin: 0 },
    { name: 'modosFallaEquipo', defAnalista: 0, defAdmin: 0 },
    { name: 'crearBorradorHallazgo', defAnalista: 2, defAdmin: 2 },
    { name: 'crearBorradorInforme', defAnalista: 2, defAdmin: 2 },
    { name: 'proponerCambio', defAnalista: 2, defAdmin: 3 }
  ];

  async function renderAutonomiaMatrix() {
    if (!matrixBody) return;
    const snap = await get(ref(db, `${PATH_PANCHA_CFG}/autonomiaConfig`)).catch(() => null);
    const cur = (snap && snap.exists() && snap.val()) || {};
    matrixBody.innerHTML = MATRIX_TOOLS.map((t) => {
      const vA = Number(cur.analista && cur.analista[t.name] != null ? cur.analista[t.name] : t.defAnalista);
      const vD = Number(cur.administrador && cur.administrador[t.name] != null ? cur.administrador[t.name] : t.defAdmin);
      const opts = (sel) => [0, 1, 2, 3, 4].map((n) => `<option value="${n}" ${n === sel ? 'selected' : ''}>Nivel ${n}</option>`).join('');
      return `
        <tr>
          <td class="py-1.5 pr-3 mono font-semibold">${t.name}</td>
          <td class="py-1.5 px-2"><select data-mat-role="analista" data-mat-tool="${t.name}" aria-label="Nivel de ${t.name} para analista" class="rounded-sm border border-[var(--mp-border)] bg-[var(--mp-surface)] px-1.5 py-0.5 text-[11px]">${opts(vA)}</select></td>
          <td class="py-1.5 px-2"><select data-mat-role="administrador" data-mat-tool="${t.name}" aria-label="Nivel de ${t.name} para administrador" class="rounded-sm border border-[var(--mp-border)] bg-[var(--mp-surface)] px-1.5 py-0.5 text-[11px]">${opts(vD)}</select></td>
        </tr>
      `;
    }).join('');
  }
  renderAutonomiaMatrix().catch(() => {});

  saveMatrixBtn?.addEventListener('click', async () => {
    const payload = { usuario: {}, analista: {}, administrador: {} };
    MATRIX_TOOLS.forEach((t) => { payload.usuario[t.name] = 0; });
    matrixBody?.querySelectorAll('select[data-mat-role]').forEach((sel) => {
      const r = sel.getAttribute('data-mat-role');
      const tool = sel.getAttribute('data-mat-tool');
      if (r && tool) payload[r][tool] = Number(sel.value);
    });
    await update(ref(db, `${PATH_PANCHA_CFG}/autonomiaConfig`), payload);
    notify('Matriz de autonomía guardada.', 'success');
  });

  try {
    const cfg = await obtenerConfigPancha(true);
    if (workerUrlInput) workerUrlInput.value = cfg.workerUrl || '';
    if (ollamaEnabledInput) ollamaEnabledInput.checked = Boolean(cfg.ollamaLocal.habilitado);
    if (ollamaEndpointInput) ollamaEndpointInput.value = cfg.ollamaLocal.endpoint || 'http://127.0.0.1:11434/v1/chat/completions';
    if (ollamaModelInput) ollamaModelInput.value = cfg.ollamaLocal.modelo || 'qwen2.5:7b-instruct';
  } catch (_) {}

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
      const workerUrl = String(workerUrlInput?.value || '').trim().replace(/\/+$/, '');
      if (workerUrl && !/^https?:\/\/.+/i.test(workerUrl)) {
        showStatus('La URL del Worker debe comenzar con https:// (o http://127.0.0.1 en local).', false);
        return;
      }
      await update(ref(db, PATH_PANCHA_CFG), {
        workerUrl,
        ollamaLocal: {
          habilitado: Boolean(ollamaEnabledInput?.checked),
          endpoint: String(ollamaEndpointInput?.value || 'http://127.0.0.1:11434/v1/chat/completions').trim(),
          modelo: String(ollamaModelInput?.value || 'qwen2.5:7b-instruct').trim(),
          timeoutMs: 2500
        },
        actualizadoEn: Date.now()
      });
      await obtenerConfigPancha(true);
      if (window.MonconAudit && typeof window.MonconAudit.log === 'function') {
        window.MonconAudit.log('pancha_ia', 'configurar_proxy', PATH_PANCHA_CFG, 'Configuración pública de proxy Pancha actualizada (sin claves)');
      }
      showStatus('Configuración guardada en Firebase (sin API keys).', true);
      notify('Configuración de Pancha actualizada.', 'success');
    } catch (_) {
      showStatus('No se pudo guardar en Firebase. Verifica permisos y reglas.', false);
    } finally {
      saveBtn.disabled = false;
    }
  });

  testBtn.addEventListener('click', async () => {
    testBtn.disabled = true;
    showStatus('Probando cada ruta de Pancha por separado…', true);
    if (diagWrap) diagWrap.classList.add('hidden');
    try {
      const res = await diagnosticarPancha({ includeVision: true });
      if (diagBody && diagWrap) {
        diagBody.innerHTML = res.rutas.map((r) => `
          <tr>
            <td class="px-3 py-2 font-semibold text-[var(--mp-text)]">${escapeHtml(r.id)}<span class="block text-[10px] text-[var(--mp-text-muted)]">${escapeHtml(r.proveedor)}${r.soportaVision ? ' · Visión' : ''}</span></td>
            <td class="px-3 py-2 mono text-[11px] text-[var(--mp-text)]">${escapeHtml(r.modelo)}</td>
            <td class="px-3 py-2"><span class="${badgeClaseEstado(r.estado)}">${escapeHtml(r.estado)}</span></td>
            <td class="px-3 py-2 text-right mono text-[11px] text-[var(--mp-text)]">${r.latenciaMs ? `${r.latenciaMs} ms` : '—'}</td>
            <td class="px-3 py-2 text-[11px] text-[var(--mp-text-muted)]">${escapeHtml(r.detalle || '')}</td>
          </tr>
        `).join('');
        diagWrap.classList.remove('hidden');
      }
      showStatus(res.ok ? `Diagnóstico completado: ${res.operativas} de ${res.total} rutas operativas.` : `Ninguna ruta respondió OK (0/${res.total}). Revisa la tabla y la consola.`, res.ok);
    } catch (e) {
      showStatus(`Error al diagnosticar: ${e && e.message ? e.message : 'desconocido'}`, false);
    } finally {
      testBtn.disabled = false;
    }
  });

  // Panel de certeza: % de aciertos por especialista y por modelo (pancha_feedback)
  const renderCertezaPanel = async () => {
    const snap = await get(ref(db, 'pancha_feedback')).catch(() => null);
    const all = snap && snap.exists() ? Object.values(snap.val() || {}) : [];
    const byEsp = {};
    const byMod = {};
    for (const f of all) {
      if (!f || typeof f !== 'object') continue;
      const ok = f.voto === 'util' || f.voto === 'confirmado_terreno' || f.confirmadoTerreno === true;
      const esp = String(f.especialista || 'general');
      const mod = String(f.modelo || 'cascada');
      if (!byEsp[esp]) byEsp[esp] = { ok: 0, total: 0 };
      if (!byMod[mod]) byMod[mod] = { ok: 0, total: 0 };
      byEsp[esp].total += 1;
      byMod[mod].total += 1;
      if (ok) { byEsp[esp].ok += 1; byMod[mod].ok += 1; }
    }
    let box = document.getElementById('panchaCertezaPanel');
    if (!box && testBtn && testBtn.parentElement) {
      box = document.createElement('div');
      box.id = 'panchaCertezaPanel';
      box.className = 'mt-3 rounded-xl border border-[var(--mp-border)] bg-[var(--mp-surface-2)] p-3 text-xs';
      testBtn.parentElement.appendChild(box);
    }
    if (box) {
      const fmt = (m) => Object.entries(m).map(([k, v]) => `${escapeHtml(k)}: ${v.total ? Math.round((v.ok / v.total) * 100) : 0}% (${v.ok}/${v.total})`).join(' · ') || 'Sin feedback aún';
      box.innerHTML = `<strong>Certeza reportada:</strong> Especialistas: ${fmt(byEsp)} | Modelos: ${fmt(byMod)}`;
    }
  };
  renderCertezaPanel().catch(() => {});

  const metricasWrap = document.getElementById('panchaMetricasAutonomiaWrap');
  const autoBadge = document.getElementById('panchaAutonomiaStateBadge');

  async function cambiarNivelAutonomia(tipo, nivel) {
    const cfg = await obtenerConfigPancha();
    const workerUrl = String((cfg && cfg.workerUrl) || '').trim().replace(/\/+$/, '');
    if (!workerUrl) {
      notify('Configura primero la URL del Worker de Pancha.', 'warning');
      return;
    }
    const user = auth.currentUser || (window.MonconAuth && window.MonconAuth.user);
    if (!user || typeof user.getIdToken !== 'function') {
      notify('Sesión no válida para cambiar nivel.', 'error');
      return;
    }
    const token = await user.getIdToken();
    const res = await fetchWithTimeout(`${workerUrl}/api/pancha/autonomia/nivel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ tipo, nivel })
    }, 10000);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      notify(`No se pudo actualizar nivel: ${data.errorCode || res.status}`, 'error');
      return;
    }
    notify(`Nivel de "${tipo}" actualizado a N${nivel}.`, 'success');
    await renderMetricasAutonomia();
  }

  async function renderMetricasAutonomia() {
    if (!metricasWrap) return;
    const [autoSnap, metSnap] = await Promise.all([
      get(ref(db, `${PATH_PANCHA_CFG}/autonomia`)).catch(() => null),
      get(ref(db, 'pancha_metricas_autonomia_v1')).catch(() => null)
    ]);
    const autoVal = (autoSnap && autoSnap.exists() && autoSnap.val()) || {};
    const activa = typeof autoVal.autonomiaActiva === 'boolean' ? autoVal.autonomiaActiva : true;
    if (autoBadge) {
      autoBadge.textContent = activa ? 'Autonomía activa' : 'Autonomía pausada';
      autoBadge.className = activa ? 'mp-chip mp-chip--ok' : 'mp-chip mp-chip--warn';
    }
    const metricas = (metSnap && metSnap.exists() && metSnap.val()) || {};
    const entries = Object.entries(metricas).filter(([, v]) => v && typeof v === 'object');
    if (!entries.length) {
      metricasWrap.textContent = 'Sin decisiones evaluadas aún en los últimos 30 días.';
      return;
    }
    metricasWrap.innerHTML = `
      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse text-[11px]">
          <thead class="text-[var(--mp-text-muted)] uppercase text-[10px] border-b border-[var(--mp-border)]">
            <tr>
              <th class="py-1.5 pr-3">Tipo</th>
              <th class="py-1.5 px-2">Nivel</th>
              <th class="py-1.5 px-2">Casos 30d</th>
              <th class="py-1.5 px-2">Aprobación</th>
              <th class="py-1.5 px-2">Terreno</th>
              <th class="py-1.5 pl-2 text-right">Acción</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[var(--mp-border)]">
            ${entries.map(([tipo, m]) => {
              const nivel = Number(m.nivelActual ?? 2);
              const pt = m.precisionTerreno || {};
              const terrenoTxt = pt.total ? `${pt.tasaAciertoPct ?? 0}% (${pt.confirmadas || 0}/${pt.total})` : '—';
              const puedeSubir = Boolean(m.propuestaSubidaNivel) && nivel < 4;
              return `
                <tr>
                  <td class="py-1.5 pr-3 mono font-semibold text-[var(--mp-text)]">${escapeHtml(tipo)}</td>
                  <td class="py-1.5 px-2"><span class="mp-chip ${nivel >= 4 ? 'mp-chip--ok' : 'mp-chip--neutral'}">N${nivel}</span></td>
                  <td class="py-1.5 px-2 mono">${Number(m.aprobados30d || 0)} / ${Number(m.casos30d || 0)}</td>
                  <td class="py-1.5 px-2 mono">${Number(m.tasaAprobacion || 0)}%</td>
                  <td class="py-1.5 px-2">${escapeHtml(terrenoTxt)}</td>
                  <td class="py-1.5 pl-2 text-right space-x-1">
                    ${puedeSubir ? `<button type="button" data-set-nivel="4" data-nivel-tipo="${escapeHtml(tipo)}" class="mp-btn mp-btn--primary py-0.5 px-2 text-[10px]">Subir a N4</button>` : ''}
                    ${nivel > 2 ? `<button type="button" data-set-nivel="2" data-nivel-tipo="${escapeHtml(tipo)}" class="mp-btn py-0.5 px-2 text-[10px]">Bajar a N2</button>` : ''}
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
    metricasWrap.querySelectorAll('[data-set-nivel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tipo = btn.getAttribute('data-nivel-tipo');
        const nivel = Number(btn.getAttribute('data-set-nivel'));
        if (tipo && nivel) cambiarNivelAutonomia(tipo, nivel).catch(() => {});
      });
    });
  }
  renderMetricasAutonomia().catch(() => {});
}

if (window.MonconAuth && window.MonconAuth.user) {
  mountPanchaAdminPanel();
} else {
  document.addEventListener('moncon-auth-ready', mountPanchaAdminPanel, { once: true });
}
