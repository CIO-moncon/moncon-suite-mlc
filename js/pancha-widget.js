// ============================================================================
// Pancha — Chat flotante de PanchItA (Asistente CPF)
// - Chat libre: campo de texto, historial en pantalla y envío a
//   /api/pancha/agente del Worker (herramientas MCP de solo lectura).
// - Las cifras (fuera de ciclo, sensores Dynamox, etc.) las calcula el Worker
//   con las mismas funciones que cada módulo (js/ciclos-indice.js,
//   js/dynamox-core.js); el chat no inventa ni recalcula números.
// - Accesible: historial con role="log" + aria-live, estado con role="status",
//   foco en el campo al abrir, Escape cierra y devuelve el foco al botón.
// - Detecta el equipo MH que el usuario está mirando y ofrece analizarlo.
// - Se adapta a los temas claro/oscuro de css/theme.css (--mp-* / --status-*).
// ============================================================================

import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-20a';
import { consultarAgentePancha } from './pancha-router.js?v=2026-12-20e';
import {
  CHAT_STORAGE_KEY,
  CHAT_MAX_CARACTERES,
  MENSAJE_BIENVENIDA,
  agregarMensaje,
  leerHistorial,
  construirHistorialParaAgente,
  detectarMhEnTexto,
  moduloDesdeRuta,
  formatearRespuestaAgente,
  mensajeErrorChat,
  construirPanelChatHtml
} from './pancha-chat-core.js?v=2026-12-20e';

const FAB_ID = 'panchaFloatingRoot';
const MH_REGEX = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.reglaMh && CONFIG_PLANTA.firebase.reglaMh.expresion) || /^MH\d{3,6}[A-Z]?$/;
const MH_FIND_REGEX = /\b(MH\d{3,6}[A-Z]?)\b/i;

let isBusy = false;
let currentDetectedMh = '';
let historial = [];
const dismissedPrompts = new Set();

const PANCHA_AVATAR_SVG = `
<svg viewBox="0 0 64 64" class="w-7 h-7 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <!-- Antena -->
  <line x1="32" y1="6" x2="32" y2="14" stroke="var(--mp-accent)" stroke-width="3" stroke-linecap="round"/>
  <circle cx="32" cy="5" r="3.2" fill="#EC4899"/>
  <!-- Moños laterales (niña robot) -->
  <circle cx="11" cy="27" r="7" fill="var(--mp-accent)" stroke="var(--mp-surface)" stroke-width="2"/>
  <circle cx="53" cy="27" r="7" fill="var(--mp-accent)" stroke="var(--mp-surface)" stroke-width="2"/>
  <!-- Lazo superior -->
  <path d="M24 14L32 18L40 14L38 20L32 18L26 20L24 14Z" fill="#EC4899"/>
  <!-- Cabeza -->
  <rect x="14" y="16" width="36" height="32" rx="12" fill="var(--mp-surface)" stroke="var(--mp-accent)" stroke-width="2.5"/>
  <!-- Visor facial -->
  <rect x="19" y="22" width="26" height="19" rx="7" fill="var(--mp-surface-2)"/>
  <!-- Ojos brillantes con pestañas -->
  <circle cx="26.5" cy="30.5" r="3" fill="var(--mp-accent)"/>
  <circle cx="37.5" cy="30.5" r="3" fill="var(--mp-accent)"/>
  <path d="M22.5 27.5L24.5 28.8M39.5 28.8L41.5 27.5" stroke="var(--mp-accent)" stroke-width="1.6" stroke-linecap="round"/>
  <!-- Mejillas y sonrisa -->
  <circle cx="22.5" cy="35" r="1.8" fill="#EC4899" fill-opacity="0.7"/>
  <circle cx="41.5" cy="35" r="1.8" fill="#EC4899" fill-opacity="0.7"/>
  <path d="M28 36.2C29.5 38 34.5 38 36 36.2" stroke="var(--mp-text)" stroke-width="2" stroke-linecap="round"/>
  <!-- Cuello / hombros -->
  <path d="M23 50C23 47.5 27 46 32 46C37 46 41 47.5 41 50V55H23V50Z" fill="var(--mp-accent)" stroke="var(--mp-accent-border)" stroke-width="2"/>
</svg>
`;

function guardarHistorial() {
  try { sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(historial)); } catch (e) {}
}

function cargarHistorial() {
  try { historial = leerHistorial(sessionStorage.getItem(CHAT_STORAGE_KEY)); } catch (e) { historial = []; }
}

function paginaTieneIaIntegrada() {
  const path = (typeof window !== 'undefined' && window.location && window.location.pathname) || '';
  return /analisis-aceite|mediciones-tag|centro-operaciones|espectros-ia/i.test(path);
}

function crearBurbuja(msg) {
  const esUsuario = msg.autor === 'usuario';
  const fila = document.createElement('div');
  fila.className = esUsuario ? 'flex justify-end' : 'flex';

  const burbuja = document.createElement('div');
  burbuja.className = esUsuario
    ? 'max-w-[19rem] rounded-xl px-3 py-2 bg-[var(--mp-accent)] text-white'
    : (msg.error
        ? 'max-w-[19rem] rounded-xl px-3 py-2 bg-[var(--status-warn-bg)] border border-[var(--status-warn-border)] text-[var(--status-warn)] font-semibold'
        : 'max-w-[19rem] rounded-xl px-3 py-2 bg-[var(--mp-surface-2)] border border-[var(--mp-border)] text-[var(--mp-text)]');

  const quien = document.createElement('span');
  quien.className = 'sr-only';
  quien.textContent = esUsuario ? 'Tú dijiste: ' : 'PanchItA respondió: ';
  burbuja.appendChild(quien);

  const texto = document.createElement('p');
  texto.className = 'whitespace-pre-line leading-snug';
  texto.textContent = msg.texto;
  burbuja.appendChild(texto);

  if (!esUsuario && Array.isArray(msg.fuentes) && msg.fuentes.length) {
    const fuentes = document.createElement('p');
    fuentes.className = 'mt-1 text-[10px] text-[var(--mp-text-muted)]';
    fuentes.textContent = `Fuente: ${msg.fuentes.join(', ')}`;
    burbuja.appendChild(fuentes);
  }

  fila.appendChild(burbuja);
  return fila;
}

export function mountPanchaFloatingWidget() {
  if (typeof document === 'undefined' || !document.body) return;
  if (document.getElementById(FAB_ID)) return;
  if (document.documentElement.classList.contains('tv-mode')) return;

  cargarHistorial();

  const root = document.createElement('div');
  root.id = FAB_ID;
  root.className = 'fixed bottom-4 right-5 z-50 flex flex-col items-end gap-2.5 print:hidden';

  root.innerHTML = `
    <div id="panchaAutoPrompt" class="hidden max-w-[19rem] rounded-2xl bg-[var(--mp-surface)] border border-[var(--mp-accent-border)] text-[var(--mp-text)] shadow-xl p-3 space-y-2" role="status" aria-live="polite">
      <div class="flex items-start gap-2">
        <span class="shrink-0 mt-0.5">${PANCHA_AVATAR_SVG}</span>
        <p id="panchaAutoPromptText" class="text-xs leading-snug text-[var(--mp-text)]"></p>
      </div>
      <div class="flex items-center justify-end gap-1.5">
        <button id="panchaAutoDismiss" type="button" class="px-2.5 py-1 rounded-lg bg-[var(--mp-surface-2)] border border-[var(--mp-border)] text-[11px] font-semibold text-[var(--mp-text-muted)] hover:text-[var(--mp-text)]">Ahora no</button>
        <button id="panchaAutoAccept" type="button" class="px-2.5 py-1 rounded-lg bg-[var(--mp-accent)] text-white text-[11px] font-bold hover:opacity-90">Sí, analizar</button>
      </div>
    </div>

    ${construirPanelChatHtml(PANCHA_AVATAR_SVG)}

    <button id="panchaFabBtn" type="button" aria-expanded="false" aria-controls="panchaPanel" class="group flex items-center gap-2 px-3.5 py-2 rounded-full bg-[var(--mp-surface)] hover:bg-[var(--mp-surface-2)] text-[var(--mp-text)] font-bold text-xs shadow-xl border-2 border-[var(--mp-accent)] transition-all" title="Abrir chat de PanchItA · Asistente CPF" aria-label="Abrir chat de PanchItA">
      ${PANCHA_AVATAR_SVG}
      <span class="pr-1">Panch<span class="panchita-ia">I</span>t<span class="panchita-ia">A</span></span>
    </button>
  `;

  document.body.appendChild(root);

  const panel = document.getElementById('panchaPanel');
  const fabBtn = document.getElementById('panchaFabBtn');
  const closeBtn = document.getElementById('panchaCloseBtn');
  const clearBtn = document.getElementById('panchaClearBtn');
  const form = document.getElementById('panchaChatForm');
  const input = document.getElementById('panchaChatInput');
  const sendBtn = document.getElementById('panchaSendBtn');
  const log = document.getElementById('panchaChatLog');
  const estado = document.getElementById('panchaChatEstado');
  const autoPrompt = document.getElementById('panchaAutoPrompt');
  const autoPromptText = document.getElementById('panchaAutoPromptText');
  const autoAccept = document.getElementById('panchaAutoAccept');
  const autoDismiss = document.getElementById('panchaAutoDismiss');

  function scrollAlFinal() {
    log.scrollTop = log.scrollHeight;
  }

  function renderHistorialCompleto() {
    log.textContent = '';
    if (!historial.length) {
      log.appendChild(crearBurbuja({ autor: 'pancha', texto: MENSAJE_BIENVENIDA }));
    }
    historial.forEach((m) => log.appendChild(crearBurbuja(m)));
    scrollAlFinal();
  }

  function publicar(msg) {
    historial = agregarMensaje(historial, msg);
    guardarHistorial();
    // Se agrega solo la burbuja nueva para que role="log" anuncie únicamente lo nuevo
    log.appendChild(crearBurbuja(historial[historial.length - 1]));
    scrollAlFinal();
  }

  function setBusy(busy) {
    isBusy = busy;
    sendBtn.disabled = busy;
    log.setAttribute('aria-busy', busy ? 'true' : 'false');
    estado.textContent = busy ? 'PanchItA está consultando los datos de la suite…' : '';
  }

  function abrirPanel() {
    autoPrompt.classList.add('hidden');
    panel.classList.remove('hidden');
    fabBtn.setAttribute('aria-expanded', 'true');
    renderHistorialCompleto();
    input.focus();
  }

  function cerrarPanel() {
    panel.classList.add('hidden');
    fabBtn.setAttribute('aria-expanded', 'false');
    fabBtn.focus();
  }

  async function enviarPregunta(textoCrudo, { mh = '' } = {}) {
    const texto = String(textoCrudo || '').trim().slice(0, CHAT_MAX_CARACTERES);
    if (!texto || isBusy) return;
    // Turnos previos (sin la pregunta actual), solo en memoria/sessionStorage
    const historialPrevio = construirHistorialParaAgente(historial);
    publicar({ autor: 'usuario', texto });
    setBusy(true);
    try {
      const json = await consultarAgentePancha({
        prompt: texto,
        modulo: moduloDesdeRuta(window.location && window.location.pathname),
        mh: mh || detectarMhEnTexto(texto),
        historial: historialPrevio
      });
      publicar(formatearRespuestaAgente(json));
    } catch (err) {
      publicar({ autor: 'pancha', texto: mensajeErrorChat(err), error: true });
    } finally {
      setBusy(false);
      if (!panel.classList.contains('hidden')) input.focus();
    }
  }

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const val = input.value;
    if (!String(val || '').trim()) {
      estado.textContent = 'Escribe una pregunta antes de enviar.';
      input.focus();
      return;
    }
    input.value = '';
    enviarPregunta(val);
  });

  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true }));
    }
  });

  panel.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      cerrarPanel();
    }
  });

  fabBtn.addEventListener('click', () => {
    if (panel.classList.contains('hidden')) abrirPanel();
    else cerrarPanel();
  });

  closeBtn.addEventListener('click', cerrarPanel);

  clearBtn.addEventListener('click', () => {
    historial = [];
    guardarHistorial();
    renderHistorialCompleto();
    estado.textContent = 'Conversación borrada. PanchItA ya no recuerda lo anterior.';
    input.focus();
  });

  function ofrecerAnalisisEquipo(mhCode) {
    const clean = String(mhCode || '').trim().toUpperCase();
    if (!MH_REGEX.test(clean)) return;
    currentDetectedMh = clean;
    if (!panel.classList.contains('hidden')) return;

    const storageKey = `moncon_pancha_prompted_${clean}`;
    let alreadyShown = false;
    try { alreadyShown = sessionStorage.getItem(storageKey) === '1'; } catch (e) {}
    if (paginaTieneIaIntegrada() || dismissedPrompts.has(clean) || alreadyShown) return;

    // Mostrar una sola vez por equipo en la sesión (evita repetirse al cerrar modales)
    dismissedPrompts.add(clean);
    try { sessionStorage.setItem(storageKey, '1'); } catch (e) {}

    autoPromptText.textContent = `Veo que estás revisando ${clean}. ¿Quieres que lo analice?`;
    autoPrompt.classList.remove('hidden');
  }

  function detectarEquipoEnPagina() {
    // 1) Parámetro URL (?mh=MH2709 o ?equipo=MH2709)
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get('mh') || params.get('equipo');
      if (fromUrl && MH_REGEX.test(fromUrl.trim().toUpperCase())) {
        ofrecerAnalisisEquipo(fromUrl);
        return;
      }
    } catch (e) {}

    // 2) Selectores o inputs de equipo MH ya seleccionados en el módulo actual
    const candidates = document.querySelectorAll('select, input[type="text"], input[type="search"]');
    for (const el of candidates) {
      if (root.contains(el)) continue;
      const val = String(el.value || '').trim().toUpperCase();
      if (MH_REGEX.test(val)) {
        ofrecerAnalisisEquipo(val);
        return;
      }
    }

    // 3) Encabezados o títulos activos de vista de detalle de equipo (ej. Centro 360°, Aceite, TAG)
    const headings = document.querySelectorAll('h1, h2, h3, [data-active-mh]');
    for (const h of headings) {
      if (root.contains(h)) continue;
      const m = String(h.textContent || '').toUpperCase().match(MH_FIND_REGEX);
      if (m && m[1]) {
        ofrecerAnalisisEquipo(m[1]);
        return;
      }
    }
  }

  autoDismiss.addEventListener('click', () => {
    if (currentDetectedMh) dismissedPrompts.add(currentDetectedMh);
    autoPrompt.classList.add('hidden');
  });

  autoAccept.addEventListener('click', () => {
    abrirPanel();
    if (currentDetectedMh) {
      enviarPregunta(`Analiza el equipo ${currentDetectedMh}`, { mh: currentDetectedMh });
    }
  });

  // Escuchar cambios de equipo MH en selects/inputs de cualquier módulo
  document.addEventListener('change', (ev) => {
    const target = ev.target;
    if (!target || root.contains(target)) return;
    const match = String(target.value || '').toUpperCase().match(MH_FIND_REGEX);
    if (match && match[1]) ofrecerAnalisisEquipo(match[1]);
  }, true);

  // Evento opcional para módulos que quieran notificar explícitamente el equipo activo
  document.addEventListener('moncon-equipo-activo', (ev) => {
    const mh = ev && ev.detail && (ev.detail.equipo || ev.detail.mh);
    if (mh) ofrecerAnalisisEquipo(mh);
  });

  // Observador ligero para detectar cuando el usuario abre un equipo en pantalla
  let detectTimer = null;
  const observer = new MutationObserver(() => {
    if (detectTimer) clearTimeout(detectTimer);
    detectTimer = setTimeout(detectarEquipoEnPagina, 700);
  });
  observer.observe(document.body, { childList: true, subtree: true });

  // Revisión inicial tras cargar la vista
  setTimeout(detectarEquipoEnPagina, 1200);
}

if (typeof document !== 'undefined') {
  if (window.MonconAuth && window.MonconAuth.user) {
    mountPanchaFloatingWidget();
  } else {
    document.addEventListener('moncon-auth-ready', mountPanchaFloatingWidget, { once: true });
  }
}
