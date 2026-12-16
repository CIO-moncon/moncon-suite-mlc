// ============================================================================
// Pancha — Router Seguro de Diagnóstico CPF (vía Cloud Function + Secret Manager)
// ----------------------------------------------------------------------------
// - Nunca lee, guarda ni expone API keys en el navegador ni en localStorage.
// - Invoca únicamente la Cloud Function HTTPS Callable `panchaIaProxy`, que
//   verifica el ID token de Firebase, correo @ndtcpf.cl verificado y rol activo.
// - Failover silencioso en servidor; ante fallo total retorna únicamente:
//   "Problemas con el asistente".
// ============================================================================

import { auth, db, functions, httpsCallable, ref, update } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-16d';
import {
  resolverEspecialista,
  construirPromptUsuario,
  parsearYValidarRespuesta
} from './pancha-especialistas.js?v=2026-12-16d';

const PANCHA_CFG = CONFIG_PLANTA.pancha || {};
const MENSAJE_FALLO_TOTAL = PANCHA_CFG.mensajeFalloTotal || 'Problemas con el asistente';
const NODE_HALLAZGOS = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones && CONFIG_PLANTA.firebase.colecciones.hallazgos) || 'moncon_hallazgos_v4';
const SANITIZE_RE = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.saneamientoId) || /[.#$\[\]\/]/g;

const LEGACY_LOCAL_AI_KEYS = [
  'moncon_gemini_api_key',
  'gemini_api_key',
  'moncon_pancha_keys',
  'pancha_api_key'
];

export function purgeLocalAiKeys() {
  try {
    if (typeof localStorage !== 'undefined') {
      LEGACY_LOCAL_AI_KEYS.forEach((k) => localStorage.removeItem(k));
    }
    if (typeof sessionStorage !== 'undefined') {
      LEGACY_LOCAL_AI_KEYS.forEach((k) => sessionStorage.removeItem(k));
    }
  } catch (_e) {}
}

// Limpia cualquier clave heredada en cuanto carga el módulo
purgeLocalAiKeys();

const callPanchaProxy = httpsCallable(functions, 'panchaIaProxy', { timeout: 25000 });
const RESPONSE_CACHE_TTL_MS = 120000;
const responseCache = new Map();

async function invokePanchaBackend(payload) {
  const workerUrl = String(PANCHA_CFG.workerUrl || '').trim();
  if (workerUrl) {
    const user = auth && auth.currentUser;
    const idToken = user ? await user.getIdToken() : '';
    const res = await fetch(workerUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {})
      },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(`WORKER_HTTP_${res.status}`);
    return await res.json();
  }
  const response = await callPanchaProxy(payload);
  return (response && response.data) || {};
}

function sanitizeId(id) {
  return String(id || '').replace(SANITIZE_RE, '-');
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
          if (keyRegex.test(candidate)) best = candidate;
          i = j;
          break;
        }
      }
    }
  }
  return best;
}

// ----------------------------------------------------------------------------
// API Pública de Pancha
// ----------------------------------------------------------------------------

/**
 * Ejecuta el diagnóstico de apoyo con el especialista correspondiente a través
 * de la Cloud Function `panchaIaProxy` (Secret Manager).
 * Si falla, devuelve { ok: false, userMessage: 'Problemas con el asistente' }.
 */
export async function analizarConPancha(payload = {}, options = {}) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, userMessage: MENSAJE_FALLO_TOTAL };
  }

  const especialista = resolverEspecialista(payload, options.especialista || '');
  const userPrompt = construirPromptUsuario(especialista, payload);
  const cacheKey = `${especialista.id}::${userPrompt.slice(0, 400)}`;
  const cached = responseCache.get(cacheKey);
  if (cached && (Date.now() - cached.at) < RESPONSE_CACHE_TTL_MS) {
    return { ok: true, especialista: especialista.id, data: cached.data };
  }

  try {
    const resData = await invokePanchaBackend({
      mode: 'chat',
      systemPrompt: especialista.systemPrompt || '',
      userPrompt,
      temperature: especialista.temperatura ?? 0.2,
      maxTokens: Math.max(2200, especialista.maxTokens || 700)
    });
    if (!resData.ok || !resData.text) {
      return {
        ok: false,
        especialista: especialista.id,
        userMessage: MENSAJE_FALLO_TOTAL
      };
    }

    const resultado = parsearYValidarRespuesta(resData.text, especialista);
    responseCache.set(cacheKey, { at: Date.now(), data: resultado });
    return {
      ok: true,
      especialista: especialista.id,
      data: resultado
    };
  } catch (_err) {
    return {
      ok: false,
      especialista: especialista.id,
      userMessage: MENSAJE_FALLO_TOTAL
    };
  }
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
  } catch (_e) {
    // Si el rol actual es solo lectura, no interrumpe ni expone errores técnicos
  }

  return { ...res, pancha: panchaNode };
}

/**
 * Analiza un espectro vibratorio con imagen invocando la Cloud Function `panchaIaProxy`.
 * Nunca usa claves en el navegador ni parámetros ?key= en URL.
 */
export async function analizarEspectroConPancha({ prompt, imageDataUrl, imageBase64, imageMimeType } = {}) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, userMessage: MENSAJE_FALLO_TOTAL };
  }

  let cleanBase64 = String(imageBase64 || '').trim();
  let mimeType = String(imageMimeType || '').trim();

  if (!cleanBase64 && imageDataUrl) {
    const rawUrl = String(imageDataUrl).trim();
    const commaIdx = rawUrl.indexOf(',');
    if (commaIdx !== -1) {
      cleanBase64 = rawUrl.slice(commaIdx + 1);
      const mimeMatch = rawUrl.slice(0, commaIdx).match(/^data:(image\/[a-zA-Z0-9.+-]+);base64$/i);
      if (!mimeType && mimeMatch) mimeType = mimeMatch[1].toLowerCase();
    }
  }
  if (!mimeType) mimeType = 'image/jpeg';

  if (!prompt || !cleanBase64) {
    return { ok: false, userMessage: MENSAJE_FALLO_TOTAL };
  }

  try {
    const resData = await invokePanchaBackend({
      mode: 'vision',
      systemPrompt: '',
      userPrompt: prompt,
      imageBase64: cleanBase64,
      imageMimeType: mimeType,
      temperature: 0.2,
      maxTokens: 3200
    });
    if (!resData.ok || !resData.text) {
      return { ok: false, userMessage: MENSAJE_FALLO_TOTAL };
    }

    let cleaned = String(resData.text || '').trim();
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
  } catch (_err) {
    return { ok: false, userMessage: MENSAJE_FALLO_TOTAL };
  }
}

export function getMensajeFalloTotal() {
  return MENSAJE_FALLO_TOTAL;
}
