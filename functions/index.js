'use strict';

// ============================================================================
// MONCON Suite — Cloud Function HTTPS Callable para Diagnóstico IA (Pancha)
// ----------------------------------------------------------------------------
// - Verifica Firebase ID Token (onCall), correo @ndtcpf.cl verificado y rol
//   activo en usuarios/{uid}/activo === true + roles/{uid}/rol.
// - Obtiene las API keys exclusivamente desde Google Cloud Secret Manager
//   (nunca desde RTDB ni desde el navegador).
// - Invoca a Gemini usando la cabecera x-goog-api-key (nunca ?key= en la URL).
// - Respeta banderas habilitado: true/false en configuracion_ia/pancha/proveedores.
// ============================================================================

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getDatabase } = require('firebase-admin/database');

if (!getApps().length) {
  initializeApp();
}

const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');
const GROQ_API_KEY = defineSecret('GROQ_API_KEY');
const OPENROUTER_API_KEY = defineSecret('OPENROUTER_API_KEY');
const CEREBRAS_API_KEY = defineSecret('CEREBRAS_API_KEY');
const HUGGINGFACE_API_KEY = defineSecret('HUGGINGFACE_API_KEY');
const SAMBANOVA_API_KEY = defineSecret('SAMBANOVA_API_KEY');

const VALID_ROLES = new Set(['administrador', 'analista', 'usuario']);
const ALLOWED_DOMAIN_RE = /^[^@\s]+@ndtcpf\.cl$/i;
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_PROMPT_CHARS = 24000;
const MAX_IMAGE_BASE64_CHARS = 6000000; // ~4.5 MB máx en base64
const MENSAJE_FALLO_TOTAL = 'Problemas con el asistente';

let cachedOrVisionModels = null;
let cachedOrVisionAt = 0;
const OR_VISION_TTL_MS = 10 * 60 * 1000;
const routeCooldownUntil = new Map();
const ROUTE_COOLDOWN_MS = 120 * 1000;

function readSecretSafe(secretParam) {
  try {
    return String(secretParam.value() || '').trim();
  } catch (_err) {
    return '';
  }
}

function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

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
          if (!keyRegex || keyRegex.test(candidate)) best = candidate;
          i = j;
          break;
        }
      }
    }
  }
  return best;
}

async function discoverOpenRouterVisionModels() {
  const now = Date.now();
  if (cachedOrVisionModels && now - cachedOrVisionAt < OR_VISION_TTL_MS) {
    return cachedOrVisionModels;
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
      .map((m) => String(m.id))
      .sort((a, b) => {
        const score = (id) => (/gemma|qwen|llama|mistral|pixtral|nvidia/i.test(id) ? 0 : 1)
          + (/thinking|reasoning/i.test(id) ? 2 : 0);
        return score(a) - score(b);
      })
      .slice(0, 5);

    cachedOrVisionModels = freeVision;
    cachedOrVisionAt = now;
    return freeVision;
  } catch (_err) {
    return [];
  }
}

async function callOpenAICompatible(route, { systemPrompt, userPrompt, temperature, maxTokens, media }) {
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${route.apiKey}`
  };
  const isOpenRouter = route.endpoint.includes('openrouter.ai');
  if (isOpenRouter) {
    headers['HTTP-Referer'] = 'https://dashboard-vulnerabilidades-mlc.web.app';
    headers['X-Title'] = 'MONCON Pancha CPF';
  }

  const userContent = media
    ? [
        { type: 'text', text: userPrompt },
        { type: 'image_url', image_url: { url: `data:${media.mimeType};base64,${media.base64}` } }
      ]
    : userPrompt;

  const body = {
    model: route.model,
    temperature,
    max_tokens: maxTokens,
    messages: [
      ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
      { role: 'user', content: userContent }
    ]
  };
  if (isOpenRouter && route.sinRazonamiento) {
    body.reasoning = { effort: 'low', exclude: true };
  }

  const res = await fetchWithTimeout(route.endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  }, route.timeoutMs || 16000);

  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  const data = await res.json();
  if (data && data.error) throw new Error('PROVIDER_ERROR');

  const msg = data && data.choices && data.choices[0] && data.choices[0].message;
  let content = '';
  if (msg && Array.isArray(msg.content)) {
    content = msg.content.map((p) => (p && (p.text || p.content)) || '').join('\n').trim();
  } else if (msg && msg.content) {
    content = String(msg.content).trim();
  }

  if (!content && msg && (msg.reasoning || msg.reasoning_content)) {
    const rTxt = String(msg.reasoning || msg.reasoning_content);
    const rescued = extractLastJsonWithKey(
      rTxt,
      /"(?:causas_probables|causasProbables|fallaDetectada|resumenEjecutivo|interpretacionTecnica)"/
    );
    if (rescued) content = rescued;
  }

  if (!content) throw new Error('EMPTY_CONTENT');
  return content;
}

async function callGemini(route, { systemPrompt, userPrompt, temperature, maxTokens, media }) {
  const promptText = systemPrompt ? `${systemPrompt}\n\n${userPrompt}` : userPrompt;
  const parts = [{ text: promptText }];
  if (media) {
    parts.push({
      inline_data: {
        mime_type: media.mimeType,
        data: media.base64
      }
    });
  }

  const body = {
    contents: [{ parts }],
    generationConfig: {
      temperature,
      maxOutputTokens: maxTokens,
      responseMimeType: 'application/json'
    }
  };

  // La clave de Gemini se envía por cabecera x-goog-api-key, nunca en ?key= de la URL.
  const res = await fetchWithTimeout(route.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': route.apiKey
    },
    body: JSON.stringify(body)
  }, route.timeoutMs || 18000);

  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  const data = await res.json();
  const candParts = data
    && data.candidates
    && data.candidates[0]
    && data.candidates[0].content
    && data.candidates[0].content.parts;

  const text = Array.isArray(candParts)
    ? candParts.map((p) => (p && p.text) || '').join('\n').trim()
    : '';

  if (!text) throw new Error('EMPTY_CONTENT');
  return text;
}

function isProviderEnabled(remoteMap, ids) {
  if (!remoteMap || typeof remoteMap !== 'object') return true;
  for (const id of ids) {
    if (remoteMap[id] && remoteMap[id].habilitado === false) return false;
  }
  return true;
}

async function buildServerCascade(mode, remoteProvs) {
  const secrets = {
    gemini: readSecretSafe(GEMINI_API_KEY),
    groq: readSecretSafe(GROQ_API_KEY),
    openrouter: readSecretSafe(OPENROUTER_API_KEY),
    cerebras: readSecretSafe(CEREBRAS_API_KEY),
    huggingface: readSecretSafe(HUGGINGFACE_API_KEY),
    sambanova: readSecretSafe(SAMBANOVA_API_KEY)
  };

  const routes = [];

  if (mode === 'vision') {
    if (secrets.gemini && isProviderEnabled(remoteProvs, ['gemini_free'])) {
      routes.push({
        id: 'gemini_free',
        type: 'gemini',
        apiKey: secrets.gemini,
        endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
        timeoutMs: 22000
      });
    }
    if (secrets.groq && isProviderEnabled(remoteProvs, ['groq_vision', 'groq_llama70b'])) {
      routes.push({
        id: 'groq_vision',
        type: 'openai',
        apiKey: secrets.groq,
        endpoint: 'https://api.groq.com/openai/v1/chat/completions',
        model: 'meta-llama/llama-4-scout-17b-16e-instruct',
        timeoutMs: 18000
      });
    }
    if (secrets.openrouter && isProviderEnabled(remoteProvs, ['openrouter_llama_free'])) {
      const liveModels = await discoverOpenRouterVisionModels();
      liveModels.forEach((modelId, idx) => {
        routes.push({
          id: `openrouter_vl_${idx}`,
          type: 'openai',
          apiKey: secrets.openrouter,
          endpoint: 'https://openrouter.ai/api/v1/chat/completions',
          model: modelId,
          sinRazonamiento: false,
          timeoutMs: 32000
        });
      });
      routes.push({
        id: 'openrouter_free_vision',
        type: 'openai',
        apiKey: secrets.openrouter,
        endpoint: 'https://openrouter.ai/api/v1/chat/completions',
        model: 'openrouter/free',
        sinRazonamiento: true,
        timeoutMs: 32000
      });
    }
    return routes;
  }

  // Modo 'chat' (especialistas de texto)
  if (secrets.groq && isProviderEnabled(remoteProvs, ['groq_llama70b'])) {
    routes.push({
      id: 'groq_llama70b',
      type: 'openai',
      apiKey: secrets.groq,
      endpoint: 'https://api.groq.com/openai/v1/chat/completions',
      model: 'llama-3.1-8b-instant',
      timeoutMs: 14000
    });
  }
  if (secrets.groq && isProviderEnabled(remoteProvs, ['groq_qwen', 'groq_llama70b'])) {
    routes.push({
      id: 'groq_qwen',
      type: 'openai',
      apiKey: secrets.groq,
      endpoint: 'https://api.groq.com/openai/v1/chat/completions',
      model: 'llama-3.3-70b-versatile',
      timeoutMs: 14000
    });
  }
  if (secrets.openrouter && isProviderEnabled(remoteProvs, ['openrouter_llama_free'])) {
    routes.push({
      id: 'openrouter_llama_free',
      type: 'openai',
      apiKey: secrets.openrouter,
      endpoint: 'https://openrouter.ai/api/v1/chat/completions',
      model: 'openrouter/free',
      sinRazonamiento: true,
      timeoutMs: 28000
    });
  }
  if (secrets.cerebras && isProviderEnabled(remoteProvs, ['cerebras_llama70b'])) {
    routes.push({
      id: 'cerebras_llama70b',
      type: 'openai',
      apiKey: secrets.cerebras,
      endpoint: 'https://api.cerebras.ai/v1/chat/completions',
      model: 'llama3.1-8b',
      timeoutMs: 14000
    });
  }
  if (secrets.sambanova && isProviderEnabled(remoteProvs, ['sambanova_llama70b'])) {
    routes.push({
      id: 'sambanova_llama70b',
      type: 'openai',
      apiKey: secrets.sambanova,
      endpoint: 'https://api.sambanova.ai/v1/chat/completions',
      model: 'Meta-Llama-3.3-70B-Instruct',
      timeoutMs: 15000
    });
  }
  if (secrets.huggingface && isProviderEnabled(remoteProvs, ['huggingface_qwen'])) {
    routes.push({
      id: 'huggingface_qwen',
      type: 'openai',
      apiKey: secrets.huggingface,
      endpoint: 'https://router.huggingface.co/v1/chat/completions',
      model: 'Qwen/Qwen2.5-72B-Instruct',
      timeoutMs: 15000
    });
  }
  if (secrets.gemini && isProviderEnabled(remoteProvs, ['gemini_free'])) {
    routes.push({
      id: 'gemini_free',
      type: 'gemini',
      apiKey: secrets.gemini,
      endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
      timeoutMs: 16000
    });
  }

  return routes;
}

function looksLikeStructuredDiagnosis(rawText, mode) {
  const txt = String(rawText || '').trim();
  if (!txt || txt.indexOf('{') === -1 || txt.lastIndexOf('}') === -1) return false;
  if (/\[\[[A-Z0-9]+\]\]|\[:\]|\[Verse|\[Chorus/i.test(txt)) return false;
  if (mode === 'vision') {
    return /"(?:fallaDetectada|resumenEjecutivo|interpretacionTecnica|falla|diagnostico)"/.test(txt);
  }
  return true;
}

exports.panchaIaProxy = onCall(
  {
    region: 'southamerica-west1',
    cors: true,
    maxInstances: 20,
    timeoutSeconds: 60,
    memory: '256MiB',
    // Cambiar a true cuando el sitio esté registrado en Firebase App Check (ver guía Fase 1)
    enforceAppCheck: process.env.MONCON_ENFORCE_APPCHECK === 'true',
    secrets: [
      GEMINI_API_KEY,
      GROQ_API_KEY,
      OPENROUTER_API_KEY,
      CEREBRAS_API_KEY,
      HUGGINGFACE_API_KEY,
      SAMBANOVA_API_KEY
    ]
  },
  async (request) => {
    // 1. Verificar Firebase ID Token, verificación de correo y dominio corporativo
    if (!request.auth || !request.auth.uid) {
      throw new HttpsError('unauthenticated', 'Debes iniciar sesión para usar el asistente.');
    }

    const uid = request.auth.uid;
    const token = request.auth.token || {};
    const email = String(token.email || '').trim().toLowerCase();

    if (token.email_verified !== true) {
      throw new HttpsError('permission-denied', 'Tu correo corporativo debe estar verificado.');
    }
    if (!ALLOWED_DOMAIN_RE.test(email)) {
      throw new HttpsError('permission-denied', 'Solo se permiten cuentas corporativas @ndtcpf.cl.');
    }

    // 2. Verificar que el usuario esté activo y tenga un rol válido en roles/{uid}
    const db = getDatabase();
    const [activoSnap, rolSnap, provsSnap] = await Promise.all([
      db.ref(`usuarios/${uid}/activo`).get(),
      db.ref(`roles/${uid}/rol`).get(),
      db.ref('configuracion_ia/pancha/proveedores').get().catch(() => null)
    ]);

    const activo = activoSnap.exists() && activoSnap.val() === true;
    const rol = rolSnap.exists() ? String(rolSnap.val() || '').trim().toLowerCase() : '';

    if (!activo || !VALID_ROLES.has(rol)) {
      throw new HttpsError('permission-denied', 'Tu cuenta no tiene un rol activo en MONCON.');
    }

    // 3. Validar parámetros de entrada
    const data = (request.data && typeof request.data === 'object') ? request.data : {};
    const mode = data.mode === 'vision' ? 'vision' : 'chat';
    const systemPrompt = String(data.systemPrompt || '').trim();
    const userPrompt = String(data.userPrompt || '').trim();

    if (!userPrompt) {
      throw new HttpsError('invalid-argument', 'Falta el prompt de consulta.');
    }
    if (systemPrompt.length > MAX_PROMPT_CHARS || userPrompt.length > MAX_PROMPT_CHARS) {
      throw new HttpsError('invalid-argument', 'El contenido excede el tamaño máximo permitido.');
    }

    let media = null;
    if (mode === 'vision') {
      let base64 = String(data.imageBase64 || '').trim();
      const commaIdx = base64.indexOf(',');
      if (base64.startsWith('data:') && commaIdx !== -1) {
        base64 = base64.slice(commaIdx + 1);
      }
      const mimeType = String(data.imageMimeType || 'image/jpeg').trim().toLowerCase();
      if (!base64 || base64.length > MAX_IMAGE_BASE64_CHARS) {
        throw new HttpsError('invalid-argument', 'Imagen ausente o demasiado grande.');
      }
      if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
        throw new HttpsError('invalid-argument', 'Formato de imagen no soportado.');
      }
      media = { base64, mimeType };
    }

    const rawTemp = Number(data.temperature);
    const temperature = Number.isFinite(rawTemp) ? Math.min(1, Math.max(0, rawTemp)) : 0.2;
    const rawTokens = Number(data.maxTokens);
    const maxTokens = Number.isFinite(rawTokens)
      ? Math.min(4096, Math.max(128, Math.round(rawTokens)))
      : (mode === 'vision' ? 3200 : 2200);

    const remoteProvs = (provsSnap && provsSnap.exists()) ? provsSnap.val() : {};
    const routes = await buildServerCascade(mode, remoteProvs);

    if (!routes.length) {
      return { ok: false, userMessage: MENSAJE_FALLO_TOTAL };
    }

    // 4. Ejecutar cascada con failover silencioso y cooldown en servidor
    const nowMs = Date.now();
    for (const route of routes) {
      if ((routeCooldownUntil.get(route.id) || 0) > nowMs) continue;
      try {
        const text = route.type === 'gemini'
          ? await callGemini(route, { systemPrompt, userPrompt, temperature, maxTokens, media })
          : await callOpenAICompatible(route, { systemPrompt, userPrompt, temperature, maxTokens, media });

        if (!looksLikeStructuredDiagnosis(text, mode)) {
          continue;
        }
        return { ok: true, text };
      } catch (err) {
        const msg = String((err && err.message) || '');
        if (msg === 'HTTP_401' || msg === 'HTTP_402' || msg === 'HTTP_404' || msg === 'HTTP_429') {
          routeCooldownUntil.set(route.id, Date.now() + ROUTE_COOLDOWN_MS);
        }
        continue;
      }
    }

    return { ok: false, userMessage: MENSAJE_FALLO_TOTAL };
  }
);
