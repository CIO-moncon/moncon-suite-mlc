// ============================================================================
// Pancha — Router de Diagnóstico CPF (100 % Open Source vía Worker Proxy)
// 1) Intenta Ollama local (si está habilitado en el PC del analista).
// 2) Enruta al Cloudflare Worker (moncon-pancha-proxy) con Firebase ID Token.
// 3) Failover silencioso para analistas ("Problemas con el asistente");
//    error técnico real en consola y tabla por ruta para administradores.
// ============================================================================

import { auth, db, ref, get, update } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v1';
import {
  resolverEspecialista,
  construirPromptUsuario,
  parsearYValidarRespuesta
} from './pancha-especialistas.js?v=2026-12-30v2';

const PANCHA_CFG = CONFIG_PLANTA.pancha || {};
const MENSAJE_FALLO_TOTAL = PANCHA_CFG.mensajeFalloTotal || 'Problemas con el asistente';
const PATH_PANCHA_CFG = PANCHA_CFG.rutaFirebaseConfig || 'configuracion_ia/pancha';
const NODE_HALLAZGOS = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones && CONFIG_PLANTA.firebase.colecciones.hallazgos) || 'moncon_hallazgos_v4';
const SANITIZE_RE = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.saneamientoId) || /[.#$[\]/]/g;

const CONFIG_CACHE_TTL_MS = 60000;
const COOLDOWN_429_MS = 300000;
const COOLDOWN_LOCAL_ERR_MS = 180000;

let cachedConfig = null;
let cachedConfigAt = 0;
let ollamaCooldownUntil = 0;
let ollamaDisabled404 = false;

const LOCAL_LEGACY_KEYS = [
  'moncon_gemini_api_key',
  'gemini_api_key',
  'moncon_groq_api_key',
  'moncon_openrouter_api_key',
  'moncon_hf_api_key',
  'moncon_cerebras_api_key'
];

export function limpiarClavesIaLocales() {
  try { LOCAL_LEGACY_KEYS.forEach((k) => localStorage.removeItem(k)); } catch (_) {}
}

function sanitizeId(id) {
  return String(id || '').replace(SANITIZE_RE, '-');
}

function fetchWithTimeout(url, options = {}, timeoutMs = 22000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

function extractLastJsonWithKey(text, keyRegex) {
  const str = String(text || '');
  let best = '';
  for (let i = 0; i < str.length; i++) {
    if (str[i] !== '{') continue;
    let depth = 0, inStr = false, esc = false;
    for (let j = i; j < str.length; j++) {
      const ch = str[j];
      if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') { inStr = true; continue; }
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          const candidate = str.slice(i, j + 1);
          if (keyRegex.test(candidate)) best = candidate;
          i = j;
          break;
        }
      }
    }
  }
  return best;
}

export async function obtenerConfigPancha(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedConfig && now - cachedConfigAt < CONFIG_CACHE_TTL_MS) return cachedConfig;
  if (forceRefresh) { ollamaDisabled404 = false; ollamaCooldownUntil = 0; }

  const baseOllama = PANCHA_CFG.ollamaLocal || {};
  const cfg = {
    workerUrl: String(PANCHA_CFG.workerUrl || '').trim().replace(/\/+$/, ''),
    ollamaLocal: {
      habilitado: Boolean(baseOllama.habilitado),
      endpoint: String(baseOllama.endpoint || 'http://127.0.0.1:11434/v1/chat/completions').trim(),
      modelo: String(baseOllama.modelo || 'qwen2.5:7b-instruct').trim(),
      timeoutMs: Number(baseOllama.timeoutMs) || PANCHA_CFG.timeoutLocalMs || 2500
    }
  };

  try {
    const snap = await get(ref(db, PATH_PANCHA_CFG)).catch(() => null);
    if (snap && snap.exists()) {
      const val = snap.val() || {};
      if (typeof val.workerUrl === 'string' && val.workerUrl.trim()) cfg.workerUrl = val.workerUrl.trim().replace(/\/+$/, '');
      if (val.ollamaLocal && typeof val.ollamaLocal === 'object') {
        cfg.ollamaLocal = {
          habilitado: Boolean(val.ollamaLocal.habilitado),
          endpoint: String(val.ollamaLocal.endpoint || cfg.ollamaLocal.endpoint).trim(),
          modelo: String(val.ollamaLocal.modelo || cfg.ollamaLocal.modelo).trim(),
          timeoutMs: Number(val.ollamaLocal.timeoutMs) || cfg.ollamaLocal.timeoutMs
        };
      }
    }
  } catch (e) {
    console.warn('[Pancha] No se pudo leer configuracion_ia/pancha:', e && e.message ? e.message : e);
  }

  cachedConfig = cfg;
  cachedConfigAt = now;
  return cfg;
}

async function getFirebaseIdToken() {
  const user = auth && auth.currentUser;
  if (!user || typeof user.getIdToken !== 'function') throw new Error('NO_AUTH_SESSION');
  return user.getIdToken();
}

/** Token de sesión para el chat de PanchItA (el Worker lo verifica; nunca hay claves de IA en el cliente). */
export function obtenerTokenPancha() {
  return getFirebaseIdToken();
}

function classifyClientFetchError(err) {
  if (!err) return { estado: 'error', detalle: 'Error desconocido' };
  if (err.name === 'AbortError') return { estado: 'timeout', detalle: 'Tiempo de espera agotado' };
  const msg = String(err.message || '');
  const httpMatch = msg.match(/^HTTP_(\d{3})$/);
  if (httpMatch) return { estado: httpMatch[1], detalle: `HTTP ${httpMatch[1]}` };
  if (err.name === 'TypeError' && /fetch|network|cors|failed/i.test(msg)) {
    return { estado: 'CORS', detalle: 'Bloqueado por CORS o servicio local inaccesible' };
  }
  return { estado: 'error', detalle: msg || 'Error de conexión' };
}

async function invocarOllamaLocal(ollamaCfg, especialista, userPrompt) {
  const body = {
    model: ollamaCfg.modelo,
    temperature: especialista.temperatura ?? 0.2,
    max_tokens: especialista.maxTokens || 1200,
    response_format: { type: 'json_object' },
    messages: [
      ...(especialista.systemPrompt ? [{ role: 'system', content: especialista.systemPrompt }] : []),
      { role: 'user', content: userPrompt }
    ]
  };
  const res = await fetchWithTimeout(ollamaCfg.endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }, ollamaCfg.timeoutMs || 2500);
  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  const data = await res.json();
  const msg = data && data.choices && data.choices[0] && data.choices[0].message;
  let content = msg && typeof msg.content === 'string' ? msg.content.trim() : '';
  if (!content && msg && (msg.reasoning || msg.reasoning_content)) {
    content = extractLastJsonWithKey(msg.reasoning || msg.reasoning_content, /"(?:causas_probables|causasProbables|fallaDetectada|resumenEjecutivo|estado)"/);
  }
  if (!content) throw new Error('EMPTY_CONTENT');
  return content;
}

async function invocarWorkerPancha(workerUrl, payload, timeoutMs = 45000) {
  if (!workerUrl) throw new Error('WORKER_NOT_CONFIGURED');
  const idToken = await getFirebaseIdToken();
  const res = await fetchWithTimeout(`${workerUrl}/api/pancha/analizar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify(payload)
  }, timeoutMs);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    const err = new Error(`HTTP_${res.status}`);
    err.httpStatus = res.status;
    err.errorCode = json.errorCode || `HTTP_${res.status}`;
    err.attempts = json.attempts;
    throw err;
  }
  return json;
}

export async function analizarConPancha(payload = {}, options = {}) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, userMessage: MENSAJE_FALLO_TOTAL };
  }
  const especialista = resolverEspecialista(payload, options.especialista || '');
  const imagenRaw = String(options.imagen || payload.imagenDataUrl || '').trim();
  const imagenValida = (imagenRaw && imagenRaw.length < 4_800_000 && /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(imagenRaw))
    ? imagenRaw
    : '';
  const userPrompt = construirPromptUsuario(especialista, { ...payload, conImagen: Boolean(imagenValida) });
  const cfg = await obtenerConfigPancha(Boolean(options.forceRefreshConfig));

  if (!imagenValida && cfg.ollamaLocal.habilitado && !ollamaDisabled404 && Date.now() >= ollamaCooldownUntil) {
    try {
      const rawText = await invocarOllamaLocal(cfg.ollamaLocal, especialista, userPrompt);
      const resultado = parsearYValidarRespuesta(rawText, especialista);
      return { ok: true, especialista: especialista.id, conFoto: false, data: resultado };
    } catch (err) {
      const msg = String((err && err.message) || '');
      if (msg === 'HTTP_404') ollamaDisabled404 = true;
      else if (msg === 'HTTP_429') ollamaCooldownUntil = Date.now() + COOLDOWN_429_MS;
      else ollamaCooldownUntil = Date.now() + COOLDOWN_LOCAL_ERR_MS;
      console.warn('[Pancha] Ollama local no disponible, pasando al Worker:', msg);
    }
  }

  if (imagenValida) {
    try {
      const workerResVis = await invocarWorkerPancha(cfg.workerUrl, {
        especialista: especialista.id,
        systemPrompt: especialista.systemPrompt,
        prompt: userPrompt,
        imagen: imagenValida,
        temperatura: especialista.temperatura ?? 0.2,
        maxTokens: Math.max(1600, especialista.maxTokens || 1100),
        forceRefreshModels: Boolean(options.forceRefreshConfig)
      }, 60000);
      const rawTextVis = workerResVis.rawText || JSON.stringify(workerResVis.data || {});
      const resultadoVis = parsearYValidarRespuesta(rawTextVis, especialista);
      return { ok: true, especialista: especialista.id, conFoto: true, data: resultadoVis };
    } catch (errVis) {
      console.warn('[Pancha] Visión no disponible, respaldo solo texto:', { errorCode: errVis && errVis.errorCode, message: errVis && errVis.message });
    }
  }

  try {
    const promptTexto = imagenValida
      ? construirPromptUsuario(especialista, { ...payload, conImagen: false })
      : userPrompt;
    const workerRes = await invocarWorkerPancha(cfg.workerUrl, {
      especialista: especialista.id,
      systemPrompt: especialista.systemPrompt,
      prompt: promptTexto,
      temperatura: especialista.temperatura ?? 0.2,
      maxTokens: Math.max(1400, especialista.maxTokens || 700),
      tools: options.tools,
      tool_choice: options.tool_choice,
      forceRefreshModels: Boolean(options.forceRefreshConfig)
    });
    if (workerRes.mode === 'tool_calls') {
      return { ok: true, especialista: especialista.id, mode: 'tool_calls', toolCalls: workerRes.toolCalls, content: workerRes.content || '' };
    }
    const rawText = workerRes.rawText || JSON.stringify(workerRes.data || {});
    const resultado = parsearYValidarRespuesta(rawText, especialista);
    return { ok: true, especialista: especialista.id, conFoto: false, data: resultado };
  } catch (err) {
    console.warn('[Pancha] Error en Worker proxy:', { errorCode: err && err.errorCode, message: err && err.message, attempts: err && err.attempts });
    return { ok: false, especialista: especialista.id, userMessage: MENSAJE_FALLO_TOTAL };
  }
}

export async function enriquecerHallazgoAsync(findingId, findingPayload, options = {}) {
  const cleanId = sanitizeId(findingId || (findingPayload && findingPayload.id));
  if (!cleanId) return { ok: false, userMessage: MENSAJE_FALLO_TOTAL };
  const res = await analizarConPancha(findingPayload, options);
  const panchaNode = res.ok
    ? {
        estado: 'listo',
        especialista: res.data.especialista,
        especialistaNombre: res.data.especialistaNombre,
        severidadSugerida: res.data.severidadSugerida,
        tipoAvisoSugerido: res.data.tipoAvisoSugerido || '',
        analisisTecnico: res.data.analisisTecnico || '',
        observacionFoto: res.data.observacionFoto || '',
        conFoto: Boolean(res.conFoto),
        confianzaPct: res.data.confianzaPct ?? null,
        datosFaltantes: res.data.datosFaltantes || [],
        causasProbables: res.data.causasProbables,
        puntosVerificar: res.data.puntosVerificar,
        recomendacion: res.data.recomendacion,
        indicadoresClave: res.data.indicadoresClave || [],
        guiaAnalista: res.data.guiaAnalista || null,
        resumenMandante: res.data.resumenMandante || null,
        generadoEn: res.data.generadoEn
      }
    : { estado: 'error', especialista: res.especialista || 'vibraciones', mensaje: MENSAJE_FALLO_TOTAL, actualizadoEn: Date.now() };
  try { await update(ref(db, `${NODE_HALLAZGOS}/${cleanId}`), { pancha: panchaNode }); } catch (_) {}
  return { ...res, pancha: panchaNode };
}

export async function analizarEspectroConPancha({ prompt, imageDataUrl } = {}) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, userMessage: MENSAJE_FALLO_TOTAL };
  if (!prompt || !imageDataUrl) return { ok: false, userMessage: MENSAJE_FALLO_TOTAL };
  const cfg = await obtenerConfigPancha(false);
  try {
    const workerRes = await invocarWorkerPancha(cfg.workerUrl, {
      especialista: 'espectros',
      systemPrompt: '',
      prompt,
      imagen: imageDataUrl,
      temperatura: 0.2,
      maxTokens: 2800
    }, 60000);
    const parsed = workerRes.data && typeof workerRes.data === 'object'
      ? workerRes.data
      : JSON.parse(extractLastJsonWithKey(workerRes.rawText || '', /"(?:fallaDetectada|resumenEjecutivo|interpretacionTecnica)"/));
    if (!parsed || typeof parsed !== 'object' || parsed.equipo_mh) throw new Error('INVALID_SPECTRUM_OBJECT');
    const falla = String(parsed.fallaDetectada || parsed.falla || parsed.diagnostico || '').trim();
    const resumen = String(parsed.resumenEjecutivo || parsed.resumen || '').trim();
    const interp = String(parsed.interpretacionTecnica || resumen || '').trim();
    const rec = String(parsed.recomendacionSap || '').trim();
    if ((!falla && !interp) || (!resumen && !rec)) throw new Error('INCOMPLETE_SPECTRUM_CONTENT');
    return { ok: true, data: { ...parsed, fallaDetectada: falla || 'Análisis vibratorio completado', resumenEjecutivo: resumen || interp, interpretacionTecnica: interp || resumen } };
  } catch (err) {
    console.warn('[Pancha] Error en diagnóstico espectral:', { errorCode: err && err.errorCode, message: err && err.message, attempts: err && err.attempts });
    return { ok: false, userMessage: MENSAJE_FALLO_TOTAL };
  }
}

export async function diagnosticarPancha({ includeVision = true } = {}) {
  const cfg = await obtenerConfigPancha(true);
  const rutas = [];

  if (!cfg.ollamaLocal.habilitado) {
    rutas.push({ id: 'local_ollama', proveedor: 'ollama_local', modelo: cfg.ollamaLocal.modelo, soportaVision: false, estado: 'DESHABILITADO', latenciaMs: 0, detalle: 'Opcional (desactivado)' });
  } else {
    const t0 = performance.now();
    try {
      await invocarOllamaLocal(cfg.ollamaLocal, { systemPrompt: 'Responde solo {"estado":"OK"}', temperatura: 0, maxTokens: 60 }, 'Responde únicamente {"estado":"OK"}.');
      rutas.push({ id: 'local_ollama', proveedor: 'ollama_local', modelo: cfg.ollamaLocal.modelo, soportaVision: false, estado: 'OK', latenciaMs: Math.round(performance.now() - t0), detalle: 'Ollama local operativo' });
    } catch (err) {
      const info = classifyClientFetchError(err);
      rutas.push({ id: 'local_ollama', proveedor: 'ollama_local', modelo: cfg.ollamaLocal.modelo, soportaVision: false, estado: info.estado, latenciaMs: Math.round(performance.now() - t0), detalle: info.detalle });
    }
  }

  if (!cfg.workerUrl) {
    rutas.push({ id: 'worker_proxy', proveedor: 'cloudflare_worker', modelo: PANCHA_CFG.workerName || 'moncon-pancha-proxy', soportaVision: true, estado: 'NO_CONFIGURADO', latenciaMs: 0, detalle: 'Ingresa la URL del Worker moncon-pancha-proxy y guarda' });
  } else {
    const t0 = performance.now();
    try {
      const idToken = await getFirebaseIdToken();
      const res = await fetchWithTimeout(`${cfg.workerUrl}/api/pancha/diagnostico`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ includeVision })
      }, 60000);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        rutas.push({ id: 'worker_proxy', proveedor: 'cloudflare_worker', modelo: cfg.workerUrl, soportaVision: true, estado: String(res.status), latenciaMs: Math.round(performance.now() - t0), detalle: data.errorCode || `HTTP ${res.status}` });
      } else if (Array.isArray(data.rutas)) {
        rutas.push(...data.rutas);
      }
    } catch (err) {
      const info = classifyClientFetchError(err);
      rutas.push({ id: 'worker_proxy', proveedor: 'cloudflare_worker', modelo: cfg.workerUrl, soportaVision: true, estado: info.estado, latenciaMs: Math.round(performance.now() - t0), detalle: info.detalle });
    }
  }

  if (typeof console !== 'undefined' && typeof console.table === 'function') {
    console.table(rutas.map((r) => ({ ruta: r.id, proveedor: r.proveedor, modelo: r.modelo, estado: r.estado, ms: r.latenciaMs, detalle: r.detalle })));
  }
  const operativas = rutas.filter((r) => r.estado === 'OK').length;
  return { ok: operativas > 0, operativas, total: rutas.length, rutas };
}

export async function llamarHerramientaMcp(name, args = {}, { timeoutMs = 15000 } = {}) {
  const cfg = await obtenerConfigPancha();
  if (!cfg.workerUrl) throw new Error('WORKER_NOT_CONFIGURED');
  const idToken = await getFirebaseIdToken();
  const res = await fetchWithTimeout(`${cfg.workerUrl}/api/pancha/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: Date.now(),
      method: 'tools/call',
      params: { name, arguments: args }
    })
  }, timeoutMs);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    throw new Error((json.error && json.error.message) || `MCP_HTTP_${res.status}`);
  }
  return json.result || json;
}

export async function consultarAgentePancha({ prompt = '', modulo = '', mh = '', semanaPms = '', historial = [] } = {}, { timeoutMs = 30000 } = {}) {
  const cfg = await obtenerConfigPancha();
  if (!cfg.workerUrl) throw new Error('WORKER_NOT_CONFIGURED');
  const idToken = await getFirebaseIdToken();
  const res = await fetchWithTimeout(`${cfg.workerUrl}/api/pancha/agente`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    // `historial` (memoria corta del chat) solo se envía si trae turnos
    body: JSON.stringify(Array.isArray(historial) && historial.length
      ? { prompt, modulo, mh, semanaPms, historial }
      : { prompt, modulo, mh, semanaPms })
  }, timeoutMs);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    throw new Error(json.errorCode || `AGENTE_HTTP_${res.status}`);
  }
  return json;
}

export function getMensajeFalloTotal() {
  return MENSAJE_FALLO_TOTAL;
}
