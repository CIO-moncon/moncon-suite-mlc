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
// - Se adapta al tema claro/oscuro de css/tremor.css (--mp-* / --status-*).
// - 2026-12-26: asistente con razonamiento. Bucle de herramientas
//   (pancha-agente-chat.js) con modelo abierto vía Worker; las herramientas de
//   lectura (pancha-herramientas-chat.js) corren aquí con la sesión del
//   usuario y las mismas funciones de cada módulo. Contexto de la página,
//   sugerencias por módulo, botones de acción y borradores de hallazgo o
//   correo. Un hallazgo SOLO se guarda con el clic del usuario en
//   «Confirmar» (con Deshacer). Si el Worker no responde, vuelve al
//   /agente anterior.
// ============================================================================

import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import { lectorRtdb, escritorHallazgos } from './pancha-rtdb-chat.js?v=2026-12-30v1';
import { consultarAgentePancha, obtenerConfigPancha, obtenerTokenPancha } from './pancha-router.js?v=2026-12-30v2';
import { leerContextoPagina, sugerenciasModulo } from './pancha-contexto.js?v=2026-12-26a';
import { crearAccionesPagina, crearConfirmacionUsuario, confirmarPropuesta, ejecutarAccionEnPagina } from './pancha-acciones.js?v=2026-12-26a';
import { ejecutarAgenteChat, crearLlamadorModeloWorker } from './pancha-agente-chat.js?v=2026-12-26a';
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
} from './pancha-chat-core.js?v=2026-12-27tw4';

const FAB_ID = 'panchaFloatingRoot';
const MH_REGEX = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.reglaMh && CONFIG_PLANTA.firebase.reglaMh.expresion) || /^MH\d{3,6}[A-Z]?$/;
const MH_FIND_REGEX = /\b(MH\d{3,6}[A-Z]?)\b/i;

let isBusy = false;
let currentDetectedMh = '';
let historial = [];
const dismissedPrompts = new Set();

// Avatar de PanchItA: ilustración de la hija del autor (rulos, colitas con
// coletes rojos y casco minero rosado). Imagen propia en assets/.
const PANCHA_AVATAR_URL = new URL('../assets/pancha-avatar.webp', import.meta.url).href;
const PANCHA_AVATAR_SVG = `<img src="${PANCHA_AVATAR_URL}" alt="" aria-hidden="true" width="28" height="28" class="w-7 h-7 shrink-0 rounded-full object-cover" decoding="async" />`;

const ETIQUETAS_HERRAMIENTA = {
  resumenEquipo: 'la ficha 360° del equipo',
  aceiteEquipo: 'el análisis de aceite',
  equiposFueraDeCiclo: 'Control de Ciclos',
  hallazgosAbiertos: 'los hallazgos abiertos',
  controlSap: 'Control SAP',
  dynamox: 'los sensores Dynamox',
  paradas: 'Paradas',
  confiabilidad: 'Confiabilidad',
  fichaTecnica: 'la ficha técnica',
  frecuenciasRodamiento: 'la base de rodamientos',
  buscarEquipos: 'el buscador de equipos',
  kpisPlanta: 'los KPI del portal',
  pendientesHoy: 'los pendientes del turno',
  graficosPagina: 'los gráficos de la página',
  formaOndaCargada: 'la forma de onda cargada'
};

// Herramientas que registra la página abierta (p. ej. formaOndaCargada en
// Espectros IA): solo lectura, sobre lo que el usuario cargó en esa pantalla.
export function herramientasDePagina(win = typeof window !== 'undefined' ? window : null) {
  const lista = win && Array.isArray(win.MonconPanchaHerramientasPagina) ? win.MonconPanchaHerramientasPagina : [];
  return lista.filter((c) => c && Array.isArray(c.herramientas) && Array.isArray(c.nombres) && typeof c.ejecutar === 'function');
}

let herramientasLecturaPromesa = null;
function herramientasLectura() {
  if (!herramientasLecturaPromesa) {
    herramientasLecturaPromesa = import('./pancha-herramientas-chat.js?v=2027-01-01v10').then((m) => m.crearHerramientasLectura(lectorRtdb, {
      cargarRodamientos: () => import('./biblioteca-rodamientos-datos.js?v=2026-12-20a').then((r) => r.RODAMIENTOS || [])
    })).catch((e) => { herramientasLecturaPromesa = null; throw e; });
  }
  return herramientasLecturaPromesa;
}

const llamarModeloPancha = crearLlamadorModeloWorker({
  obtenerUrl: async () => (await obtenerConfigPancha()).workerUrl,
  obtenerToken: () => obtenerTokenPancha()
});

function fechaHoyChile() {
  try {
    return new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());
  } catch (_) { return ''; }
}

function graficosVisibles() {
  const C = typeof window !== 'undefined' && window.Chart;
  if (!C) return [];
  const lista = C.instances ? Object.values(C.instances) : [];
  return lista.filter((ch) => ch && ch.canvas && ch.canvas.offsetParent !== null);
}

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
  const sugerencias = document.getElementById('panchaSugerencias');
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
    renderSugerencias();
    input.focus();
  }

  function cerrarPanel() {
    panel.classList.add('hidden');
    fabBtn.setAttribute('aria-expanded', 'false');
    fabBtn.focus();
  }

  function boton(texto, clase = 'px-2.5 py-1 rounded-lg bg-[var(--mp-surface-2)] border border-[var(--mp-border)] text-[11px] font-semibold text-[var(--mp-text-muted)] hover:text-[var(--mp-text)]') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = clase;
    b.textContent = texto;
    return b;
  }
  const CLASE_BOTON_PRINCIPAL = 'px-2.5 py-1 rounded-lg bg-[var(--mp-accent)] text-white text-[11px] font-bold hover:opacity-90';

  function renderSugerencias(ctx) {
    if (!sugerencias) return;
    sugerencias.textContent = '';
    const c = ctx || leerContextoPagina(document, window.location, { raizExcluida: root });
    sugerenciasModulo(c.modulo, c.mh || currentDetectedMh).forEach((txt) => {
      const b = boton(txt);
      b.addEventListener('click', () => enviarPregunta(txt));
      sugerencias.appendChild(b);
    });
  }

  function tarjeta(titulo) {
    const card = document.createElement('div');
    card.className = 'max-w-[19rem] rounded-xl px-3 py-2 bg-[var(--mp-surface-2)] border border-[var(--mp-accent-border)] text-[var(--mp-text)] space-y-2';
    const h = document.createElement('p');
    h.className = 'text-xs font-bold leading-snug';
    h.textContent = titulo;
    card.appendChild(h);
    return card;
  }

  function lineaDato(card, etiqueta, valor) {
    if (!valor && valor !== 0) return;
    const p = document.createElement('p');
    p.className = 'whitespace-pre-line leading-snug';
    p.textContent = `${etiqueta}: ${valor}`;
    card.appendChild(p);
  }

  function renderAcciones(acciones = []) {
    if (!acciones.length) return;
    const fila = document.createElement('div');
    fila.className = 'flex flex-wrap gap-1.5';
    fila.setAttribute('role', 'group');
    fila.setAttribute('aria-label', 'Acciones sugeridas por PanchItA');
    acciones.slice(0, 4).forEach((acc) => {
      const b = boton(acc.etiqueta, CLASE_BOTON_PRINCIPAL);
      b.addEventListener('click', () => {
        const r = ejecutarAccionEnPagina(acc, { doc: document, loc: window.location });
        estado.textContent = r.ok ? `Listo: ${acc.etiqueta}.` : (r.error || 'No pude hacer esa acción en esta página.');
      });
      fila.appendChild(b);
    });
    log.appendChild(fila);
  }

  function renderPropuestaHallazgo(prop) {
    const h = prop.registro;
    const card = tarjeta(`Borrador: ${prop.titulo}`);
    lineaDato(card, 'Equipo', `${h.equipo}${h.area ? ` · ${h.area}` : ''}`);
    lineaDato(card, 'Técnica', h.tecnica);
    lineaDato(card, 'Componente', h.componente);
    lineaDato(card, 'Descripción', h.descripcion);
    lineaDato(card, 'Acción recomendada', h.accion);
    lineaDato(card, 'Próximo seguimiento', `${h.proximoSeg} (cada ${h.freqDias} d)`);
    const aviso = document.createElement('p');
    aviso.className = 'text-[10px] text-[var(--mp-text-muted)]';
    aviso.textContent = 'No se ha guardado nada. Revisa y toca «Confirmar y guardar» para crearlo en Hallazgos.';
    card.appendChild(aviso);
    const fila = document.createElement('div');
    fila.className = 'flex items-center justify-end gap-1.5';
    const descartar = boton('Descartar');
    const confirmar = boton('Confirmar y guardar', CLASE_BOTON_PRINCIPAL);
    fila.append(descartar, confirmar);
    card.appendChild(fila);
    descartar.addEventListener('click', () => {
      fila.textContent = '';
      aviso.textContent = 'Borrador descartado. No se guardó nada.';
    });
    confirmar.addEventListener('click', async (ev) => {
      const confirmacion = crearConfirmacionUsuario(prop, { evento: ev });
      confirmar.disabled = true;
      const res = await confirmarPropuesta(prop, confirmacion, escritorHallazgos);
      if (!res.ok) {
        confirmar.disabled = false;
        aviso.textContent = res.error === 'SIN_PERMISO'
          ? 'Tu rol no permite crear hallazgos. Pídeselo a un analista o administrador.'
          : (res.error === 'YA_GUARDADA' ? 'Este borrador ya se guardó.' : 'No pude guardar el hallazgo. Inténtalo de nuevo.');
        return;
      }
      fila.textContent = '';
      aviso.textContent = `Guardado en Hallazgos como ${res.id} (lo confirmaste tú).`;
      const deshacer = boton('Deshacer');
      deshacer.addEventListener('click', async () => {
        deshacer.disabled = true;
        const r = await res.deshacer();
        aviso.textContent = r.ok ? `Deshecho: ${res.id} se eliminó de Hallazgos.` : 'No se puede deshacer: el hallazgo ya fue modificado en el módulo.';
      });
      fila.appendChild(deshacer);
    });
    log.appendChild(card);
  }

  function renderPropuestaCorreo(prop) {
    const card = tarjeta(`Borrador de correo: ${prop.asunto}`);
    lineaDato(card, 'Para', prop.para);
    lineaDato(card, 'Cuerpo', prop.cuerpo);
    const fila = document.createElement('div');
    fila.className = 'flex items-center justify-end gap-1.5';
    const copiar = boton('Copiar');
    copiar.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(`Asunto: ${prop.asunto}\n\n${prop.cuerpo}`);
        estado.textContent = 'Correo copiado al portapapeles.';
      } catch (_) { estado.textContent = 'No pude copiar; selecciona el texto a mano.'; }
    });
    const abrir = document.createElement('a');
    abrir.className = CLASE_BOTON_PRINCIPAL;
    abrir.textContent = 'Abrir en correo';
    abrir.href = `mailto:${encodeURIComponent(prop.para || '')}?subject=${encodeURIComponent(prop.asunto)}&body=${encodeURIComponent(prop.cuerpo)}`;
    fila.append(copiar, abrir);
    card.appendChild(fila);
    log.appendChild(card);
  }

  function renderExtras(res) {
    renderAcciones(res.acciones || []);
    (res.propuestas || []).slice(0, 3).forEach((p) => {
      if (p.tipo === 'hallazgo') renderPropuestaHallazgo(p);
      else if (p.tipo === 'correo') renderPropuestaCorreo(p);
    });
    scrollAlFinal();
  }

  async function responderConAgente(texto, historialPrevio, ctx) {
    const lectura = await herramientasLectura();
    const acciones = crearAccionesPagina({
      doc: document,
      raizExcluida: root,
      graficos: graficosVisibles,
      contexto: ctx,
      autor: (window.MonconAuth && window.MonconAuth.user && window.MonconAuth.user.email) || ''
    });
    return ejecutarAgenteChat({
      pregunta: texto,
      historial: historialPrevio,
      contexto: ctx,
      conjuntos: [lectura, acciones, ...herramientasDePagina()],
      llamarModelo: llamarModeloPancha,
      fechaHoy: fechaHoyChile(),
      alProgreso: ({ herramienta }) => {
        estado.textContent = `PanchItA está revisando ${ETIQUETAS_HERRAMIENTA[herramienta] || 'los datos de la suite'}…`;
      }
    });
  }

  async function enviarPregunta(textoCrudo, { mh = '' } = {}) {
    const texto = String(textoCrudo || '').trim().slice(0, CHAT_MAX_CARACTERES);
    if (!texto || isBusy) return;
    // Turnos previos (sin la pregunta actual), solo en memoria/sessionStorage
    const historialPrevio = construirHistorialParaAgente(historial);
    const ctx = leerContextoPagina(document, window.location, { raizExcluida: root });
    if (!ctx.mh && (mh || currentDetectedMh)) ctx.mh = mh || currentDetectedMh;
    publicar({ autor: 'usuario', texto });
    setBusy(true);
    try {
      const res = await responderConAgente(texto, historialPrevio, ctx);
      publicar({ autor: 'pancha', texto: res.texto, fuentes: res.fuentes });
      renderExtras(res);
    } catch (err) {
      const code = String((err && err.message) || err || '');
      // Plan B: el /agente anterior (cifras directas), salvo que el problema sea de sesión, límite o configuración.
      if (/RATE_LIMITED|429|NO_AUTH_SESSION|WORKER_NOT_CONFIGURED|401|403/.test(code)) {
        publicar({ autor: 'pancha', texto: mensajeErrorChat(err), error: true });
      } else {
        try {
          const json = await consultarAgentePancha({
            prompt: texto,
            modulo: ctx.modulo || moduloDesdeRuta(window.location && window.location.pathname),
            mh: mh || detectarMhEnTexto(texto) || ctx.mh,
            historial: historialPrevio
          });
          publicar(formatearRespuestaAgente(json));
        } catch (err2) {
          publicar({ autor: 'pancha', texto: mensajeErrorChat(err2), error: true });
        }
      }
    } finally {
      setBusy(false);
      renderSugerencias(ctx);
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
      if (form.requestSubmit) form.requestSubmit();
      else form.dispatchEvent(new Event('submit', { cancelable: true }));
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
    renderSugerencias();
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
