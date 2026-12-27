// @ts-check
// ============================================================================
// pancha-chat-core.js — Lógica pura del chat de PanchItA (sin Firebase ni DOM)
// ----------------------------------------------------------------------------
// - Marcado accesible del panel de chat (role="log", aria-live, etiquetas).
// - Historial de la conversación (tope de mensajes, persistencia serializable).
// - Formato de la respuesta de /api/pancha/agente y mensajes de error en es-CL.
// Lo usa js/pancha-widget.js y lo prueban tests/ (node --test y axe-core).
// ============================================================================

export const CHAT_STORAGE_KEY = 'moncon_pancha_chat_v1';
export const CHAT_MAX_MENSAJES = 40;
export const CHAT_MAX_CARACTERES = 1200;
// Memoria corta que se envía al Worker (sin RTDB): últimos turnos recortados
export const HISTORIAL_AGENTE_MAX_TURNOS = 6;
export const HISTORIAL_AGENTE_MAX_CARACTERES_TURNO = 600;
export const HISTORIAL_AGENTE_MAX_CARACTERES_TOTAL = 3000;

const MH_FIND_REGEX = /\b(MH\d{3,6}[A-Z]?)\b/i;

export const MENSAJE_BIENVENIDA = 'Hola, soy PanchItA. Reviso cualquier equipo (RUL, zona ISO, aceite, hallazgos, SAP), '
  + 'te digo qué tienes pendiente, priorizo tu ronda, te llevo a un módulo, genero los reportes y te dejo borradores '
  + 'de hallazgos o correos para que tú los confirmes. Por ejemplo: «¿Qué tengo pendiente hoy?» o «Analiza el MH2709».';

/** Primer código MH que aparezca en el texto (en mayúsculas) o ''. */
export function detectarMhEnTexto(texto) {
  const m = String(texto || '').toUpperCase().match(MH_FIND_REGEX);
  return m ? m[1] : '';
}

/** Módulo de la suite según la página actual (ej. "/ciclos.html" -> "ciclos"). */
export function moduloDesdeRuta(pathname = '') {
  const base = String(pathname || '').split('/').pop() || '';
  const mod = base.replace(/\.html?$/i, '').trim().toLowerCase();
  return mod || 'index';
}

/** Agrega un mensaje al historial y deja solo los últimos `max`. */
export function agregarMensaje(historial, mensaje, max = CHAT_MAX_MENSAJES) {
  const lista = Array.isArray(historial) ? historial.slice() : [];
  const autor = mensaje && mensaje.autor === 'usuario' ? 'usuario' : 'pancha';
  const texto = String((mensaje && mensaje.texto) || '').trim();
  if (!texto) return lista;
  lista.push({
    autor,
    texto,
    fuentes: Array.isArray(mensaje.fuentes) ? mensaje.fuentes.slice(0, 6).map(String) : [],
    error: Boolean(mensaje.error),
    ts: Number(mensaje.ts) || Date.now()
  });
  return lista.slice(-max);
}

/** Lee el historial guardado (JSON) tolerando datos corruptos. */
export function leerHistorial(raw) {
  try {
    const parsed = JSON.parse(String(raw || '[]'));
    if (!Array.isArray(parsed)) return [];
    return parsed.reduce((acc, m) => agregarMensaje(acc, m), []);
  } catch (e) {
    return [];
  }
}

/**
 * Historial corto para /api/pancha/agente: últimos 6 turnos (usuario y
 * asistente), cada uno recortado a ~600 caracteres y ~3.000 en total.
 * Omite los mensajes de error. Devuelve [{ role: 'user'|'assistant', content }].
 */
export function construirHistorialParaAgente(historial, {
  maxTurnos = HISTORIAL_AGENTE_MAX_TURNOS,
  maxCaracteresTurno = HISTORIAL_AGENTE_MAX_CARACTERES_TURNO,
  maxCaracteresTotal = HISTORIAL_AGENTE_MAX_CARACTERES_TOTAL
} = {}) {
  const turnos = (Array.isArray(historial) ? historial : [])
    .filter((m) => m && !m.error && typeof m.texto === 'string' && m.texto.trim())
    .map((m) => ({
      role: m.autor === 'usuario' ? 'user' : 'assistant',
      content: m.texto.trim().slice(0, maxCaracteresTurno)
    }))
    .slice(-maxTurnos);
  const salida = [];
  let total = 0;
  for (let i = turnos.length - 1; i >= 0; i -= 1) {
    if (total + turnos[i].content.length > maxCaracteresTotal) break;
    total += turnos[i].content.length;
    salida.unshift(turnos[i]);
  }
  return salida;
}

function fuentesDesdeCitas(citas) {
  const set = new Set();
  (Array.isArray(citas) ? citas : []).forEach((c) => {
    if (!c || typeof c !== 'object') return;
    const mod = String(c.modulo || c.fuente || '').trim();
    if (mod) set.add(mod);
  });
  return Array.from(set).slice(0, 6);
}

/**
 * Convierte la respuesta JSON de /api/pancha/agente en un mensaje de chat.
 * - Respuesta directa de cifras: `respuesta`.
 * - Flujo de agentes: `observaciones` (+ propuestas creadas).
 */
export function formatearRespuestaAgente(json) {
  const r = json && typeof json === 'object' ? json : {};
  const partes = [];
  if (typeof r.respuesta === 'string' && r.respuesta.trim()) {
    partes.push(r.respuesta.trim());
  } else if (Array.isArray(r.observaciones) && r.observaciones.length) {
    r.observaciones.forEach((o) => {
      const t = String(o || '').trim();
      if (t) partes.push(t);
    });
  }
  const props = Array.isArray(r.propuestasCreadas) ? r.propuestasCreadas.length : 0;
  if (props > 0) {
    partes.push(`Dejé ${props} propuesta${props === 1 ? '' : 's'} para revisión humana en Propuestas de Pancha (no se modificó producción).`);
  }
  const borradores = Array.isArray(r.borradoresSugeridos) ? r.borradoresSugeridos : [];
  if (borradores.length) {
    const b = borradores[0];
    partes.push(`Te sugiero registrar un hallazgo ${String(b.criticidad || '').toUpperCase()} en ${b.mh}. Pídeme «redacta el hallazgo» y te dejo el borrador para que tú lo confirmes (no guardé nada).`);
  }
  if (!partes.length) {
    partes.push('No encontré datos para responder eso con certeza. Puedes preguntarme por ciclos, sensores Dynamox, hallazgos, Control SAP o un equipo MH (por ejemplo, MH2709).');
  }
  return { autor: 'pancha', texto: partes.join('\n'), fuentes: fuentesDesdeCitas(r.citas) };
}

/** Mensaje de error comprensible para el usuario según el código del Worker. */
export function mensajeErrorChat(err) {
  const code = String((err && (err.message || err.code)) || err || '');
  if (/WORKER_NOT_CONFIGURED/.test(code)) return 'PanchItA no está configurada en esta suite (falta la URL del Worker). Avísale al administrador.';
  if (/NO_AUTH_SESSION|AUTH|401|403/.test(code)) return 'Tu sesión no permite consultar a PanchItA. Vuelve a iniciar sesión e inténtalo de nuevo.';
  if (/RATE_LIMITED|429/.test(code)) return 'Llegaste al límite de consultas por ahora. Espera un momento antes de preguntar de nuevo.';
  if (/abort|timeout|Timeout/i.test(code)) return 'PanchItA tardó demasiado en responder. Revisa tu conexión e inténtalo de nuevo.';
  return 'No pude obtener respuesta de PanchItA en este momento. Inténtalo de nuevo en unos minutos.';
}

/**
 * Marcado del panel de chat. El historial va en un contenedor role="log" con
 * aria-live="polite" para que el lector de pantalla anuncie cada respuesta.
 */
export function construirPanelChatHtml(avatarSvg = '') {
  return `
    <div id="panchaPanel" role="dialog" aria-modal="false" aria-labelledby="panchaChatTitle" class="hidden w-[22rem] max-w-[calc(100vw-2.5rem)] rounded-2xl bg-[var(--mp-surface)] border border-[var(--mp-accent-border)] text-[var(--mp-text)] shadow-2xl overflow-hidden">
      <div class="flex items-center justify-between gap-2 px-4 py-3 bg-[var(--mp-surface-2)] border-b border-[var(--mp-border)]">
        <div class="flex items-center gap-2 min-w-0">
          <span class="w-9 h-9 rounded-xl bg-[var(--mp-accent-bg)] border border-[var(--mp-accent-border)] flex items-center justify-center shrink-0">
            ${avatarSvg}
          </span>
          <div class="min-w-0">
            <h2 id="panchaChatTitle" class="text-sm font-bold text-[var(--mp-text)] leading-tight truncate">Panch<span class="panchita-ia">I</span>t<span class="panchita-ia">A</span></h2>
            <p class="text-[11px] text-[var(--mp-accent-text)] leading-tight truncate font-medium">Chat del asistente CPF</p>
          </div>
        </div>
        <div class="flex items-center gap-1">
          <button id="panchaClearBtn" type="button" class="w-7 h-7 rounded-lg bg-[var(--mp-surface)] hover:bg-[var(--mp-accent-bg)] border border-[var(--mp-border)] text-[var(--mp-text-muted)] flex items-center justify-center transition" title="Nueva conversación" aria-label="Nueva conversación">
            <i class="fa-solid fa-rotate-left" aria-hidden="true"></i>
          </button>
          <button id="panchaCloseBtn" type="button" class="w-7 h-7 rounded-lg bg-[var(--mp-surface)] hover:bg-[var(--mp-accent-bg)] border border-[var(--mp-border)] text-[var(--mp-text-muted)] flex items-center justify-center transition" title="Cerrar" aria-label="Cerrar PanchItA">
            <i class="fa-solid fa-xmark" aria-hidden="true"></i>
          </button>
        </div>
      </div>

      <div id="panchaChatLog" role="log" aria-live="polite" aria-relevant="additions" aria-atomic="false" aria-label="Conversación con PanchItA" tabindex="0" class="p-3.5 space-y-2.5 max-h-[55vh] overflow-y-auto text-xs"></div>

      <p id="panchaChatEstado" role="status" aria-live="polite" class="px-3.5 pb-1 text-[11px] text-[var(--mp-accent)] font-medium"></p>

      <div id="panchaSugerencias" role="group" aria-label="Sugerencias para este módulo" class="px-3 pb-2 flex flex-wrap gap-1.5"></div>

      <form id="panchaChatForm" class="p-3 pt-1 space-y-1.5 border-t border-[var(--mp-border)]" novalidate>
        <label for="panchaChatInput" class="sr-only">Escribe tu pregunta para PanchItA</label>
        <div class="flex items-end gap-2">
          <textarea id="panchaChatInput" rows="2" maxlength="${CHAT_MAX_CARACTERES}" aria-describedby="panchaChatAyuda" placeholder="Escribe tu pregunta…" class="flex-1 w-full rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] focus:border-[var(--mp-accent)] focus:outline-hidden px-3 py-2 text-xs text-[var(--mp-text)] placeholder-[var(--mp-text-muted)] resize-none"></textarea>
          <button id="panchaSendBtn" type="submit" class="py-2.5 px-3 rounded-xl bg-[var(--mp-accent)] hover:opacity-90 text-white text-xs font-bold transition flex items-center justify-center gap-2" aria-label="Enviar pregunta">
            <i class="fa-solid fa-paper-plane" aria-hidden="true"></i>
          </button>
        </div>
        <p id="panchaChatAyuda" class="text-[10px] text-[var(--mp-text-muted)]">Enter envía · Shift + Enter agrega una línea. Las cifras salen de los mismos cálculos de cada módulo.</p>
      </form>
    </div>
  `;
}
