// ============================================================================
// Pancha — Router de Diagnóstico CPF (Prioridad Gratuita + Failover Silencioso)
// 1) Prioriza rutas gratuitas sin API key (locales o públicas sin clave).
// 2) Encadena detrás N proveedores gratuitos adicionales configurables.
// 3) Failover 100% silencioso: el analista nunca ve modelos ni errores técnicos.
// 4) Si todos fallan, retorna únicamente: "Problemas con el asistente".
// ============================================================================

import { auth, db, ref, get, update } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-14g';
import {
  resolverEspecialista,
  construirPromptUsuario,
  parsearYValidarRespuesta
} from './pancha-especialistas.js?v=2026-12-14a';

const PANCHA_CFG = CONFIG_PLANTA.pancha || {};
const MENSAJE_FALLO_TOTAL = PANCHA_CFG.mensajeFalloTotal || 'Problemas con el asistente';
const PATH_PANCHA_CFG = PANCHA_CFG.rutaFirebaseConfig || 'configuracion_ia/pancha';
const PATH_GEMINI_KEY = PANCHA_CFG.rutaFirebaseGeminiKey || 'configuracion_ia/gemini_api_key';
const NODE_HALLAZGOS = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones && CONFIG_PLANTA.firebase.colecciones.hallazgos) || 'moncon_hallazgos_v4';
const SANITIZE_RE = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.saneamientoId) || /[.#$\[\]\/]/g;

const CONFIG_CACHE_TTL_MS = 60000;
let cachedCascade = null;
let cachedAt = 0;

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

  const merged = Array.from(byId.values())
    .filter((r) => r && r.habilitado !== false && r.endpoint)
    .map((r) => {
      const clave = String(r.apiKey || r.clave || '').trim();
      const apiKeyFinal = clave || (r.tipo === 'gemini' ? sharedGeminiKey : '');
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
async function invocarRutaOpenAICompatible(ruta, especialista, userPrompt) {
  const headers = { 'Content-Type': 'application/json' };
  if (ruta.apiKey) {
    headers.Authorization = `Bearer ${ruta.apiKey}`;
  }
  if (ruta.extraHeaders && typeof ruta.extraHeaders === 'object') {
    Object.assign(headers, ruta.extraHeaders);
  }

  const body = {
    model: ruta.modelo || 'openai',
    temperature: especialista.temperatura ?? 0.2,
    max_tokens: especialista.maxTokens || 700,
    messages: [
      { role: 'system', content: especialista.systemPrompt },
      { role: 'user', content: userPrompt }
    ]
  };

  const res = await fetchWithTimeout(ruta.endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  }, ruta.timeoutMs);

  if (!res.ok) throw new Error(`HTTP_${res.status}`);

  const data = await res.json();
  const content = data &&
    data.choices &&
    data.choices[0] &&
    data.choices[0].message &&
    data.choices[0].message.content;

  if (!content) throw new Error('EMPTY_CONTENT');
  return String(content);
}

async function invocarRutaGemini(ruta, especialista, userPrompt) {
  const url = `${ruta.endpoint}?key=${encodeURIComponent(ruta.apiKey)}`;
  const body = {
    systemInstruction: {
      parts: [{ text: especialista.systemPrompt }]
    },
    contents: [
      {
        role: 'user',
        parts: [{ text: userPrompt }]
      }
    ],
    generationConfig: {
      temperature: especialista.temperatura ?? 0.2,
      maxOutputTokens: Math.max(2048, especialista.maxTokens || 700),
      responseMimeType: 'application/json',
      thinkingConfig: { thinkingBudget: 0 }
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

async function ejecutarRuta(ruta, especialista, userPrompt) {
  if (ruta.requiereClave && !ruta.apiKey) {
    throw new Error('SKIP_NO_KEY');
  }
  if (ruta.tipo === 'gemini') {
    return invocarRutaGemini(ruta, especialista, userPrompt);
  }
  // openai_compatible y pollinations_openai comparten formato OpenAI Chat Completions
  return invocarRutaOpenAICompatible(ruta, especialista, userPrompt);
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

  for (const ruta of rutas) {
    try {
      const rawText = await ejecutarRuta(ruta, especialista, userPrompt);
      const resultado = parsearYValidarRespuesta(rawText, especialista);
      return {
        ok: true,
        especialista: especialista.id,
        data: resultado
      };
    } catch (e) {
      // Failover silencioso: pasa a la siguiente ruta sin notificar ni exponer detalles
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

export function getMensajeFalloTotal() {
  return MENSAJE_FALLO_TOTAL;
}
