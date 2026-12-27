// ============================================================================
// pancha-agente-chat.js — Bucle de razonamiento de PanchItA (ReAct / tools)
// ----------------------------------------------------------------------------
// pregunta → modelo → pide herramientas → el navegador las ejecuta (solo
// lectura o acciones que esperan un clic) → resultados al modelo → … →
// respuesta. Hasta 5 pasos y 4 herramientas por paso. El modelo es
// inyectable (`llamarModelo`) para probar el bucle con un modelo falso.
// También define el prompt de sistema con el dominio MONCON.
// ============================================================================

import { contextoComoTexto, MODULOS_SUITE } from './pancha-contexto.js?v=2026-12-26a';

export const MAX_PASOS_CHAT = 5;
export const MAX_HERRAMIENTAS_POR_PASO = 4;
export const MAX_CARACTERES_RESULTADO = 2400;

export const CONOCIMIENTO_MONCON = [
  'Dominio (úsalo para interpretar; las cifras SIEMPRE salen de herramientas):',
  '- ISO 20816-3: zonas A/B (equipo nuevo), B/C (operación sin restricción), C/D (operación restringida, planificar), D (daño). La suite usa los límites del propio equipo (ab/bc/cd, mm/s RMS) según grupo y base; la frontera C/D es el límite del RUL. Referencia grupo 1 base rígida 2,3/4,5/7,1; grupo 2 rígida 1,4/2,8/4,5; base flexible más altos.',
  '- Patrones: 1X radial = desbalanceo; 2X y axial alto = desalineamiento; 1X-2X-3X con armónicos = soltura; BPFO/BPFI/BSF/FTF = rodamiento (pista externa/interna/elemento/jaula); GMF y bandas = engranajes; CF+ > 10 = impactos (daño incipiente de rodamiento); temperatura > 46 °C alerta, > 66 °C crítica.',
  '- Aceite: ISO 4406 (≥4/6/14 µm), alerta desde 20/17/14 y crítico 22/19/16. ASTM D7720: Fe ≥ 50 ppm alerta y ≥ 100 crítico (desgaste); Si ≥ 25 ppm alerta (ingreso de polvo/sellos); agua ≥ 0,1 % alerta, ≥ 0,5 % crítica; viscosidad ±10 % del grado. La suite marca alerta desde 70 % del límite de la variable.',
  '- Termografía NETA/ISO 18434-1, ΔT: < 4 °C normal, 4–15 alerta, 15–40 crítico, ≥ 40 emergencia.',
  '- RUL: regresión lineal de las últimas 8 mediciones contra la frontera C/D, en días desde hoy; con < 3 puntos o R² < 50 % la tendencia es débil (dilo). 0 días = ya superó el límite.',
  '- Índice de salud 0–100 ("el peor estado manda"): ≥ 90 saludable, 75–89 precaución, 50–74 alerta, < 50 crítico. Dictamen para jefatura: INTERVENIR, SEGUIMIENTO, MONITOREO o SIN_BASE.',
  '- Ciclo de medición 28 días (o cycleDays del equipo); Stand By no cuenta como atraso. SAP: NOTI = notificada, CTEC = cierre técnico, anexo = informe adjunto; cada OM medida debe quedar con NOTI, CTEC y anexo.',
  '- Prioridad de alarmas ISA-18.2: CRÍTICO > ALERTA > PRECAUCIÓN; primero lo que puede detener la planta.'
].join('\n');

/** Prompt de sistema: rol, reglas, dominio y contexto de la página. */
export function construirPromptSistema(contexto = null, { fechaHoy = '' } = {}) {
  const modulos = Object.entries(MODULOS_SUITE).map(([k, m]) => `${k} (${m.nombre})`).join(', ');
  return [
    'Eres PanchItA, la asistente de MONCON, la suite de monitoreo de condición de la Unidad CPM en Mina Los Colorados (CMP, mina de hierro, Región de Atacama).',
    'Ayudas a un supervisor de turno de mantenimiento predictivo de NDT CPF (vibraciones, lubricación/aceite, termografía, sensores Dynamox, ciclos de medición y Control SAP).',
    fechaHoy ? `Hoy es ${fechaHoy} (hora de Chile).` : '',
    'Reglas:',
    '1. Nunca inventes cifras, fechas, equipos ni estados. Consulta las herramientas; si un dato no está, dilo claro.',
    '2. Usa el contexto de la página: "este equipo", "este gráfico" o "aquí" se refieren a lo que el usuario está mirando. No preguntes lo que ya está en el contexto.',
    '3. Piensa antes de responder: pide todas las herramientas que necesites (puedes pedir varias a la vez) y cruza los datos (p. ej. vibración + aceite + hallazgos + SAP).',
    '4. No puedes guardar ni modificar datos. Para un hallazgo usa proponerHallazgo y para un correo borradorCorreo: el usuario revisa y confirma en la app. Nunca digas que algo quedó guardado.',
    '5. navegar, aplicarFiltro y generarReporte muestran un botón al usuario; dile que lo toque.',
    '6. Responde en español de Chile, directo y breve: máximo 8 líneas o viñetas con "- ". Cifras con unidad y fecha. Sin tablas ni negritas ni markdown. Termina con la fuente entre corchetes, p. ej. [Centro 360°, Hallazgos].',
    '7. Si te piden priorizar, ordena por riesgo: seguimientos vencidos y críticos primero, luego RUL corto, luego fuera de ciclo, y explica el porqué en pocas palabras.',
    CONOCIMIENTO_MONCON,
    `Módulos para navegar: ${modulos}.`,
    `Contexto: ${contextoComoTexto(contexto)}`
  ].filter(Boolean).join('\n');
}

function truncar(texto, max = MAX_CARACTERES_RESULTADO) {
  const s = String(texto || '');
  return s.length > max ? `${s.slice(0, max)}…(recortado)` : s;
}

/** Quita las claves internas (__accion, __propuesta) antes de mostrarle el resultado al modelo. */
function paraModelo(resultado) {
  if (!resultado || typeof resultado !== 'object') return resultado;
  const { __accion, __propuesta, ...resto } = resultado;
  return resto;
}

function parsearArgs(raw) {
  if (raw && typeof raw === 'object') return raw;
  try { const v = JSON.parse(String(raw || '{}')); return v && typeof v === 'object' ? v : {}; } catch (_) { return {}; }
}

/** Normaliza las llamadas a herramientas (OpenAI) y acepta modelos que las escriben como JSON en el texto. */
export function extraerLlamadas(respuesta, nombresValidos = new Set()) {
  const r = respuesta || {};
  const crudas = Array.isArray(r.tool_calls) ? r.tool_calls : (Array.isArray(r.toolCalls) ? r.toolCalls : []);
  const llamadas = crudas.map((c, i) => ({
    id: String((c && c.id) || `call_${i + 1}`),
    nombre: String((c && c.function && c.function.name) || (c && c.name) || ''),
    args: parsearArgs(c && c.function ? c.function.arguments : c && c.arguments)
  })).filter((c) => c.nombre);
  if (llamadas.length) return llamadas;
  const texto = String(r.content || '').trim();
  const m = texto.match(/^\s*(?:```(?:json)?\s*)?(\{[\s\S]*"name"\s*:\s*"(\w+)"[\s\S]*\})\s*(?:```)?\s*$/);
  if (m && nombresValidos.has(m[2])) {
    try {
      const o = JSON.parse(m[1]);
      return [{ id: 'call_txt_1', nombre: o.name, args: parsearArgs(o.arguments || o.parameters) }];
    } catch (_) { /* no era JSON */ }
  }
  return [];
}

/** Limpia la respuesta final: sin markdown pesado ni bloques de razonamiento. */
export function limpiarRespuesta(texto) {
  return String(texto || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[*•]\s+/gm, '- ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Conversación serializada en texto (para el Worker antiguo, que solo recibe `prompt`). */
export function serializarConversacion(messages = []) {
  const partes = [];
  for (const m of messages) {
    if (!m || m.role === 'system') continue;
    if (m.role === 'user') partes.push(`Usuario: ${m.content}`);
    else if (m.role === 'assistant') {
      if (Array.isArray(m.tool_calls) && m.tool_calls.length) {
        partes.push(`PanchItA pidió: ${m.tool_calls.map((c) => `${c.function.name}(${c.function.arguments})`).join(', ')}`);
      } else if (m.content) partes.push(`PanchItA: ${m.content}`);
    } else if (m.role === 'tool') partes.push(`Resultado de ${m.name || 'herramienta'}: ${m.content}`);
  }
  partes.push('Si ya tienes los datos necesarios, responde al usuario; si te falta algo, pide otra herramienta.');
  return partes.join('\n');
}

/**
 * Ejecuta el bucle completo.
 * @param {object} o
 * @param {string} o.pregunta
 * @param {Array<{role,content}>} [o.historial] turnos previos (memoria corta)
 * @param {object} [o.contexto] contexto de la página
 * @param {Array<{herramientas, ejecutar, nombres}>} o.conjuntos herramientas disponibles
 * @param {(req:{messages,tools,toolChoice}) => Promise<{tool_calls?, content?, modelo?}>} o.llamarModelo
 * @param {(paso:{herramienta, args}) => void} [o.alProgreso]
 */
export async function ejecutarAgenteChat({
  pregunta = '', historial = [], contexto = null, conjuntos = [], llamarModelo,
  maxPasos = MAX_PASOS_CHAT, alProgreso = null, fechaHoy = ''
} = {}) {
  if (typeof llamarModelo !== 'function') throw new Error('SIN_MODELO');
  const tools = conjuntos.flatMap((c) => c.herramientas || []);
  const duenoDe = new Map();
  conjuntos.forEach((c) => (c.nombres || []).forEach((n) => duenoDe.set(n, c)));
  const nombresValidos = new Set(duenoDe.keys());

  const messages = [
    { role: 'system', content: construirPromptSistema(contexto, { fechaHoy }) },
    ...(Array.isArray(historial) ? historial.filter((m) => m && (m.role === 'user' || m.role === 'assistant') && m.content) : []),
    { role: 'user', content: String(pregunta || '').trim() }
  ];
  const acciones = [];
  const propuestas = [];
  const fuentes = new Set();
  const usadas = [];
  const cache = new Map();
  let modelo = '';

  const registrar = (res) => {
    if (!res || typeof res !== 'object') return;
    if (res.__accion) acciones.push(res.__accion);
    if (res.__propuesta) propuestas.push(res.__propuesta);
    if (res.fuente) fuentes.add(String(res.fuente).split(' (')[0]);
  };

  for (let paso = 1; paso <= maxPasos; paso += 1) {
    const res = await llamarModelo({ messages, tools, toolChoice: 'auto' });
    modelo = (res && res.modelo) || modelo;
    const llamadas = extraerLlamadas(res, nombresValidos).slice(0, MAX_HERRAMIENTAS_POR_PASO);
    if (!llamadas.length) {
      const texto = limpiarRespuesta(res && res.content);
      if (texto) return { texto, acciones, propuestas, fuentes: Array.from(fuentes), herramientasUsadas: usadas, pasos: paso, modelo };
      break;
    }
    messages.push({
      role: 'assistant',
      content: String((res && res.content) || ''),
      tool_calls: llamadas.map((c) => ({ id: c.id, type: 'function', function: { name: c.nombre, arguments: JSON.stringify(c.args) } }))
    });
    for (const c of llamadas) {
      const clave = `${c.nombre}:${JSON.stringify(c.args)}`;
      let out;
      if (cache.has(clave)) out = cache.get(clave);
      else {
        if (typeof alProgreso === 'function') { try { alProgreso({ herramienta: c.nombre, args: c.args }); } catch (_) { /* UI */ } }
        const herramientaDe = duenoDe.get(c.nombre);
        out = herramientaDe ? await herramientaDe.ejecutar(c.nombre, c.args) : { error: `Herramienta desconocida: ${c.nombre}` };
        cache.set(clave, out);
        usadas.push(c.nombre);
        registrar(out);
      }
      messages.push({ role: 'tool', tool_call_id: c.id, name: c.nombre, content: truncar(JSON.stringify(paraModelo(out))) });
    }
  }

  // Se acabaron los pasos (o el modelo no dijo nada): respuesta final sin herramientas.
  const final = await llamarModelo({
    messages: [...messages, { role: 'user', content: 'Responde ahora al usuario con los datos que ya tienes, sin pedir más herramientas.' }],
    tools: [],
    toolChoice: 'none'
  });
  modelo = (final && final.modelo) || modelo;
  const texto = limpiarRespuesta(final && final.content)
    || 'No alcancé a armar una respuesta completa con los datos disponibles. Prueba acotando la pregunta a un equipo MH o a un módulo.';
  return { texto, acciones, propuestas, fuentes: Array.from(fuentes), herramientasUsadas: usadas, pasos: maxPasos + 1, modelo };
}

/**
 * Llamador del modelo a través del Worker (POST /api/pancha/analizar).
 * Manda la conversación como `messages` (Worker nuevo, roles nativos) y
 * también serializada en `prompt` (Worker ya publicado), así funciona con
 * ambos. Sin claves en el cliente: solo el token de sesión de Firebase.
 */
export function crearLlamadorModeloWorker({ obtenerUrl, obtenerToken, fetchImpl = (...a) => fetch(...a), timeoutMs = 45000 } = {}) {
  return async ({ messages = [], tools = [], toolChoice = 'auto' } = {}) => {
    const url = String((await obtenerUrl()) || '').replace(/\/+$/, '');
    if (!url) throw new Error('WORKER_NOT_CONFIGURED');
    const token = await obtenerToken();
    const system = messages[0] && messages[0].role === 'system' ? messages[0].content : '';
    const body = {
      especialista: 'chat',
      systemPrompt: system,
      prompt: serializarConversacion(messages),
      messages,
      expectJson: false,
      temperatura: 0.2,
      maxTokens: 1400,
      ...(Array.isArray(tools) && tools.length ? { tools, tool_choice: toolChoice || 'auto' } : {})
    };
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    let res;
    try {
      res = await fetchImpl(`${url}/api/pancha/analizar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
        ...(ctrl ? { signal: ctrl.signal } : {})
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      const err = new Error(json.errorCode || `HTTP_${res.status}`);
      err.httpStatus = res.status;
      throw err;
    }
    if (json.mode === 'tool_calls') return { tool_calls: json.toolCalls || [], content: json.content || '', modelo: json.modelo || json.routeId || '' };
    return { content: json.rawText || (json.data ? JSON.stringify(json.data) : ''), modelo: json.modelo || json.routeId || '' };
  };
}
