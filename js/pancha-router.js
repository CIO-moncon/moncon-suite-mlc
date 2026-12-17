// ============================================================================
// Pancha — Router de Diagnóstico CPF (Prioridad Gratuita + Failover Silencioso)
// 1) Prioriza rutas gratuitas sin API key (locales o públicas sin clave).
// 2) Encadena detrás N proveedores gratuitos adicionales configurables.
// 3) Failover 100% silencioso: el analista nunca ve modelos ni errores técnicos.
// 4) Si todos fallan, retorna únicamente: "Problemas con el asistente".
// ============================================================================

import { auth, db, ref, get, update } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-16g';
import {
  resolverEspecialista,
  construirPromptUsuario,
  parsearYValidarRespuesta
} from './pancha-especialistas.js?v=2026-12-14v';

const PANCHA_CFG = CONFIG_PLANTA.pancha || {};
const MENSAJE_FALLO_TOTAL = PANCHA_CFG.mensajeFalloTotal || 'Problemas con el asistente';
const PATH_PANCHA_CFG = PANCHA_CFG.rutaFirebaseConfig || 'configuracion_ia/pancha';
const PATH_GEMINI_KEY = PANCHA_CFG.rutaFirebaseGeminiKey || 'configuracion_ia/gemini_api_key';
const NODE_HALLAZGOS = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones && CONFIG_PLANTA.firebase.colecciones.hallazgos) || 'moncon_hallazgos_v4';
const SANITIZE_RE = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.saneamientoId) || /[.#$\[\]\/]/g;

const CONFIG_CACHE_TTL_MS = 60000;
const VISION_MODELS_TTL_MS = 600000;
const ROUTE_COOLDOWN_MS = 180000;
let cachedCascade = null;
let cachedAt = 0;
let cachedOpenRouterVisionModels = null;
let cachedOpenRouterVisionAt = 0;
const routeCooldownUntil = new Map();

function extractLastJsonWithKey(text, keyRegex) {
  const str = String(text || '');
  let best = '';
  for (let i = 0; i < str.length; i++) {
    if (str[i] !== '{') continue;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let j = i; j < str.length; j++) {
      const ch = str[j];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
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

async function descubrirModelosVisionOpenRouter() {
  const now = Date.now();
  if (cachedOpenRouterVisionModels && now - cachedOpenRouterVisionAt < VISION_MODELS_TTL_MS) {
    return cachedOpenRouterVisionModels;
  }
  try {
    const res = await fetchWithTimeout('https://openrouter.ai/api/v1/models', { method: 'GET' }, 5000);
    if (!res.ok) return [];
    const json = await res.json();
    const list = Array.isArray(json && json.data) ? json.data : [];
    const freeVision = list
      .filter((m) => {
        if (!m || !m.id) return false;
        const id = String(m.id);
        const isFree = id.endsWith(':free')
          || (m.pricing && String(m.pricing.prompt) === '0' && String(m.pricing.completion) === '0');
        const mods = (m.architecture && Array.isArray(m.architecture.input_modalities))
          ? m.architecture.input_modalities
          : [];
        const isExcluded = /lyric|music|song|poem|roleplay|rp|audio|tts|speech|omni/i.test(id);
        return isFree && mods.includes('image') && id !== 'openrouter/free' && !isExcluded;
      })
      .map((m) => m.id)
      // Preferir modelos instruct confiables (gemma, qwen, llama, mistral, nvidia) primero
      .sort((a, b) => {
        const score = (id) => (/gemma|qwen|llama|mistral|pixtral|nvidia/i.test(id) ? 0 : 1) + (/thinking|reasoning/i.test(id) ? 2 : 0);
        return score(a) - score(b);
      })
      .slice(0, 6);

    cachedOpenRouterVisionModels = freeVision;
    cachedOpenRouterVisionAt = now;
    return freeVision;
  } catch (e) {
    return [];
  }
}

function sanitizeId(id) {
  return String(id || '').replace(SANITIZE_RE, '-');
}

function fetchWithTimeout(url, options = {}, timeoutMs = 14000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

function leerGeminiKeyLocal() {
  try {
    return (
      localStorage.getItem('moncon_gemini_api_key') ||
      localStorage.getItem('gemini_api_key') ||
      ''
    ).trim();
  } catch (e) {
    return '';
  }
}

/**
 * Carga la cascada de rutas desde Firebase (configuracion_ia/pancha) y la fusiona
 * con CONFIG_PLANTA.pancha.cascadaPorDefecto, priorizando siempre nivel 1 (sin clave).
 */
async function obtenerCascadaRutas(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedCascade && now - cachedAt < CONFIG_CACHE_TTL_MS) {
    return cachedCascade;
  }

  const baseList = Array.isArray(PANCHA_CFG.cascadaPorDefecto)
    ? PANCHA_CFG.cascadaPorDefecto.map((r) => ({ ...r }))
    : [];

  let remoteProviders = [];
  let sharedGeminiKey = leerGeminiKeyLocal();

  try {
    const uid = (auth && auth.currentUser && auth.currentUser.uid) || '';
    const [panchaSnap, geminiSnap, userGeminiSnap] = await Promise.all([
      get(ref(db, PATH_PANCHA_CFG)).catch(() => null),
      get(ref(db, PATH_GEMINI_KEY)).catch(() => null),
      uid ? get(ref(db, `usuarios/${uid}/gemini_api_key`)).catch(() => null) : Promise.resolve(null)
    ]);

    if (geminiSnap && geminiSnap.exists() && typeof geminiSnap.val() === 'string') {
      sharedGeminiKey = geminiSnap.val().trim() || sharedGeminiKey;
    } else if (userGeminiSnap && userGeminiSnap.exists() && typeof userGeminiSnap.val() === 'string') {
      sharedGeminiKey = userGeminiSnap.val().trim() || sharedGeminiKey;
    }

    if (panchaSnap && panchaSnap.exists()) {
      const val = panchaSnap.val() || {};
      const provs = val.proveedores;
      if (Array.isArray(provs)) {
        remoteProviders = provs.filter((p) => p && typeof p === 'object');
      } else if (provs && typeof provs === 'object') {
        remoteProviders = Object.entries(provs).map(([id, cfg]) => ({
          id,
          ...(cfg && typeof cfg === 'object' ? cfg : {})
        }));
      }
    }
  } catch (e) {
    // Silencioso: si falla lectura remota, opera con la cascada por defecto + local
  }

  // Fusionar por id: lo configurado en Firebase sobrescribe o agrega N proveedores nuevos
  const byId = new Map();
  baseList.forEach((item) => {
    if (item && item.id) byId.set(item.id, { ...item });
  });
  remoteProviders.forEach((item) => {
    if (!item || !item.id) return;
    const prev = byId.get(item.id) || {};
    byId.set(item.id, { ...prev, ...item });
  });

  // Si OpenRouter respaldo o Groq visión no traen clave explícita, heredan la clave de su proveedor
  const openRouterKey = (byId.get('openrouter_llama_free') && byId.get('openrouter_llama_free').apiKey) || '';
  const groqKey = (byId.get('groq_llama70b') && byId.get('groq_llama70b').apiKey) || '';

  const merged = Array.from(byId.values())
    .filter((r) => r && r.habilitado !== false && r.endpoint)
    .map((r) => {
      const clave = String(r.apiKey || r.clave || '').trim();
      const apiKeyFinal = clave
        || (r.tipo === 'gemini' ? sharedGeminiKey : '')
        || (String(r.endpoint || '').includes('openrouter.ai') ? openRouterKey : '')
        || (String(r.endpoint || '').includes('api.groq.com') ? groqKey : '');
      const requiereClave = Boolean(r.requiereClave);
      // Rutas sin clave siempre tienen prioridad (nivel 1) sobre rutas con clave (nivel 2+)
      const nivel = Number.isFinite(Number(r.nivel))
        ? Number(r.nivel)
        : (requiereClave ? 2 : 1);
      return {
        ...r,
        apiKey: apiKeyFinal,
        requiereClave,
        nivel,
        prioridad: Number.isFinite(Number(r.prioridad)) ? Number(r.prioridad) : 100,
        timeoutMs: Number(r.timeoutMs) || (nivel === 1 && String(r.endpoint).includes('127.0.0.1')
          ? (PANCHA_CFG.timeoutLocalMs || 2500)
          : (PANCHA_CFG.timeoutPorRutaMs || 14000))
      };
    })
    .sort((a, b) => (a.nivel - b.nivel) || (a.prioridad - b.prioridad));

  cachedCascade = merged;
  cachedAt = now;
  return merged;
}

// ----------------------------------------------------------------------------
// Adaptadores de Proveedor (sin exponer detalles técnicos hacia la UI)
// ----------------------------------------------------------------------------
async function invocarRutaOpenAICompatible(ruta, especialista, userPrompt, media = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (ruta.apiKey) {
    headers.Authorization = `Bearer ${ruta.apiKey}`;
  }
  const isOpenRouter = String(ruta.endpoint || '').includes('openrouter.ai');
  if (isOpenRouter) {
    headers['HTTP-Referer'] = (typeof window !== 'undefined' && window.location && window.location.origin) || 'https://moncon-suite-mlc.web.app';
    headers['X-Title'] = 'Pancha CPF';
  }
  if (ruta.extraHeaders && typeof ruta.extraHeaders === 'object') {
    Object.assign(headers, ruta.extraHeaders);
  }

  const userContent = media && media.imageDataUrl
    ? [
        { type: 'text', text: userPrompt },
        { type: 'image_url', image_url: { url: media.imageDataUrl } }
      ]
    : userPrompt;

  const body = {
    model: ruta.modelo || 'openai',
    temperature: especialista.temperatura ?? 0.2,
    max_tokens: Math.max(media ? 3200 : 2200, especialista.maxTokens || 700),
    messages: [
      ...(especialista.systemPrompt ? [{ role: 'system', content: especialista.systemPrompt }] : []),
      { role: 'user', content: userContent }
    ]
  };
  if (isOpenRouter && ruta.sinRazonamiento) {
    body.reasoning = { effort: 'low', exclude: true };
  }

  const res = await fetchWithTimeout(ruta.endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  }, isOpenRouter ? Math.max(35000, ruta.timeoutMs) : ruta.timeoutMs);

  if (!res.ok) throw new Error(`HTTP_${res.status}`);

  const data = await res.json();
  if (data && data.error) {
    throw new Error('PROVIDER_ERROR');
  }
  const msg = data && data.choices && data.choices[0] && data.choices[0].message;
  let content = '';
  if (msg && Array.isArray(msg.content)) {
    content = msg.content.map((p) => (p && (p.text || p.content)) || '').join('\n').trim();
  } else if (msg && msg.content) {
    content = String(msg.content).trim();
  }

  // Solo rescatar reasoning si contiene explícitamente el JSON completo de diagnóstico
  if (!content && msg && (msg.reasoning || msg.reasoning_content)) {
    const rTxt = String(msg.reasoning || msg.reasoning_content);
    const rescued = extractLastJsonWithKey(rTxt, /"(?:causas_probables|causasProbables|fallaDetectada|resumenEjecutivo)"/);
    if (rescued) content = rescued;
  }

  if (!content) throw new Error('EMPTY_CONTENT');
  return content;
}

async function invocarRutaGemini(ruta, especialista, userPrompt, media = null) {
  const url = `${ruta.endpoint}?key=${encodeURIComponent(ruta.apiKey)}`;
  const promptText = especialista.systemPrompt ? `${especialista.systemPrompt}\n\n${userPrompt}` : userPrompt;
  const partsPayload = [{ text: promptText }];
  if (media && media.imageBase64) {
    partsPayload.push({
      inline_data: {
        mime_type: media.imageMimeType || 'image/png',
        data: media.imageBase64
      }
    });
  }
  const body = {
    contents: [{ parts: partsPayload }],
    generationConfig: {
      temperature: especialista.temperatura ?? 0.2,
      responseMimeType: 'application/json'
    }
  };

  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }, ruta.timeoutMs);

  if (!res.ok) throw new Error(`HTTP_${res.status}`);

  const data = await res.json();
  const parts = data &&
    data.candidates &&
    data.candidates[0] &&
    data.candidates[0].content &&
    data.candidates[0].content.parts;

  const text = Array.isArray(parts)
    ? parts.map((p) => (p && p.text) || '').join('\n').trim()
    : '';

  if (!text) throw new Error('EMPTY_CONTENT');
  return text;
}

async function ejecutarRuta(ruta, especialista, userPrompt, media = null) {
  if (ruta.requiereClave && !ruta.apiKey) {
    throw new Error('SKIP_NO_KEY');
  }
  if (ruta.tipo === 'gemini') {
    return invocarRutaGemini(ruta, especialista, userPrompt, media);
  }
  // openai_compatible y pollinations_openai comparten formato OpenAI Chat Completions
  return invocarRutaOpenAICompatible(ruta, especialista, userPrompt, media);
}

// ----------------------------------------------------------------------------
// API Pública de Pancha
// ----------------------------------------------------------------------------

/**
 * Ejecuta el diagnóstico de apoyo con el especialista correspondiente.
 * Failover silencioso entre todas las rutas configuradas.
 * Si todas fallan, devuelve { ok: false, userMessage: 'Problemas con el asistente' }.
 */
export async function analizarConPancha(payload = {}, options = {}) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, userMessage: MENSAJE_FALLO_TOTAL };
  }

  const especialista = resolverEspecialista(payload, options.especialista || '');
  const userPrompt = construirPromptUsuario(especialista, payload);
  const rutas = await obtenerCascadaRutas(Boolean(options.forceRefreshConfig));

  const nowMs = Date.now();
  for (const ruta of rutas) {
    const cooldownExp = routeCooldownUntil.get(ruta.id) || 0;
    if (cooldownExp > nowMs) continue;
    try {
      const rawText = await ejecutarRuta(ruta, especialista, userPrompt);
      const resultado = parsearYValidarRespuesta(rawText, especialista);
      return {
        ok: true,
        especialista: especialista.id,
        data: resultado
      };
    } catch (e) {
      // Enfriar rutas caídas (sin servicio local, 402 o 404) para no reintentarlas en cada clic
      const msg = String((e && e.message) || '');
      const isLocal = String(ruta.endpoint || '').includes('127.0.0.1');
      if (isLocal || msg === 'HTTP_402' || msg === 'HTTP_404' || msg === 'HTTP_401') {
        routeCooldownUntil.set(ruta.id, Date.now() + ROUTE_COOLDOWN_MS);
      }
      continue;
    }
  }

  return {
    ok: false,
    especialista: especialista.id,
    userMessage: MENSAJE_FALLO_TOTAL
  };
}

/**
 * Enriquece un hallazgo ya existente en Firebase de forma asíncrona y NO bloqueante.
 * Escribe únicamente en moncon_hallazgos_v4/{id}/pancha, conservando intactos
 * el reporte, las fotos y los videos del técnico.
 */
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
        causasProbables: res.data.causasProbables,
        puntosVerificar: res.data.puntosVerificar,
        recomendacion: res.data.recomendacion,
        indicadoresClave: res.data.indicadoresClave || [],
        generadoEn: res.data.generadoEn
      }
    : {
        estado: 'error',
        especialista: res.especialista || 'vibraciones',
        mensaje: MENSAJE_FALLO_TOTAL,
        actualizadoEn: Date.now()
      };

  try {
    await update(ref(db, `${NODE_HALLAZGOS}/${cleanId}`), { pancha: panchaNode });
  } catch (e) {
    // Si el rol actual no puede actualizar el hallazgo, no interrumpe ni expone errores
  }

  return { ...res, pancha: panchaNode };
}

/**
 * Analiza un espectro vibratorio con imagen usando la cascada multimodal de Pancha.
 * Failover silencioso entre rutas con visión y retorno limpio ante fallo total.
 */
export async function analizarEspectroConPancha({ prompt, imageDataUrl, imageBase64, imageMimeType } = {}) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, userMessage: MENSAJE_FALLO_TOTAL };
  }
  if (!prompt || !imageDataUrl) {
    return { ok: false, userMessage: MENSAJE_FALLO_TOTAL };
  }

  const rutas = await obtenerCascadaRutas(false);
  let visionRutas = rutas.filter((r) => r.soportaVision === true || r.tipo === 'gemini' || String(r.endpoint || '').includes('openrouter.ai'));

  // Descubrir en vivo los modelos gratuitos con visión activos en OpenRouter
  const openRouterRef = visionRutas.find((r) => String(r.endpoint || '').includes('openrouter.ai') && r.apiKey);
  if (openRouterRef) {
    const liveModels = await descubrirModelosVisionOpenRouter();
    if (liveModels.length) {
      const liveRoutes = liveModels.map((modelId, idx) => ({
        ...openRouterRef,
        id: `openrouter_live_vl_${idx}`,
        modelo: modelId,
        sinRazonamiento: false,
        prioridad: 21 + idx
      }));
      // Insertar los modelos con visión en vivo justo antes de openrouter/free genérico
      const nonOr = visionRutas.filter((r) => !String(r.endpoint || '').includes('openrouter.ai'));
      const genericOr = visionRutas.filter((r) => String(r.endpoint || '').includes('openrouter.ai'));
      visionRutas = [...nonOr.filter((r) => r.tipo !== 'gemini'), ...liveRoutes, ...genericOr, ...nonOr.filter((r) => r.tipo === 'gemini')];
    }
  }

  const media = { imageDataUrl, imageBase64, imageMimeType: imageMimeType || 'image/png' };
  const espEspectral = { systemPrompt: '', temperatura: 0.2, maxTokens: 3200 };

  const nowMs = Date.now();
  for (const ruta of visionRutas) {
    const cooldownExp = routeCooldownUntil.get(ruta.id) || 0;
    if (cooldownExp > nowMs) continue;
    try {
      const rawText = await ejecutarRuta(ruta, espEspectral, prompt, media);
      let cleaned = String(rawText || '').trim();
      const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
      if (fenced && fenced[1]) cleaned = fenced[1].trim();
      const extracted = extractLastJsonWithKey(cleaned, /"(?:fallaDetectada|resumenEjecutivo|interpretacionTecnica)"/);
      const s = extracted ? 0 : cleaned.indexOf('{');
      const e = extracted ? extracted.length - 1 : cleaned.lastIndexOf('}');
      const jsonStr = extracted || (s !== -1 && e > s ? cleaned.slice(s, e + 1) : '');
      if (!jsonStr) throw new Error('NO_STRUCTURED_JSON');

      const parsed = JSON.parse(jsonStr);
      if (!parsed || typeof parsed !== 'object' || parsed.equipo_mh) {
        throw new Error('INVALID_SPECTRUM_OBJECT');
      }

      const falla = String(parsed.fallaDetectada || parsed.falla || parsed.diagnostico || '').trim();
      const resumen = String(parsed.resumenEjecutivo || parsed.resumen || '').trim();
      const interp = String(parsed.interpretacionTecnica || resumen || '').trim();
      const rec = String(parsed.recomendacionSap || '').trim();
      const combined = `${falla} ${resumen} ${interp}`;
      const parecePoemaOCancion = /\[\[[A-Z0-9]+\]\]|\[:\]|\[Verse|\[Chorus/i.test(combined);

      if ((!falla && !interp) || (!resumen && !rec) || parecePoemaOCancion) {
        throw new Error('INCOMPLETE_OR_INVALID_SPECTRUM_CONTENT');
      }

      return {
        ok: true,
        data: {
          ...parsed,
          fallaDetectada: falla || 'Análisis vibratorio completado',
          resumenEjecutivo: resumen || interp,
          interpretacionTecnica: interp || resumen
        }
      };
    } catch (e) {
      const msg = String((e && e.message) || '');
      const isLocal = String(ruta.endpoint || '').includes('127.0.0.1');
      if (isLocal || msg === 'HTTP_402' || msg === 'HTTP_404' || msg === 'HTTP_401') {
        routeCooldownUntil.set(ruta.id, Date.now() + ROUTE_COOLDOWN_MS);
      }
      continue;
    }
  }

  return { ok: false, userMessage: MENSAJE_FALLO_TOTAL };
}

export function getMensajeFalloTotal() {
  return MENSAJE_FALLO_TOTAL;
}
