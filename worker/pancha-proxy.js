// ============================================================================
// MONCON Suite — Cloudflare Worker Proxy para Pancha (100% Gratis, Sin Tarjeta)
// ----------------------------------------------------------------------------
// - Verifica Firebase ID Token contra Identity Toolkit REST API.
// - Exige correo terminado en @ndtcpf.cl y emailVerified === true.
// - Lee las API keys exclusivamente desde Cloudflare Secrets (`env.*`).
// - Ejecuta failover silencioso entre Groq, OpenRouter, Cerebras, HF y Gemini.
// ============================================================================

const ALLOWED_DOMAIN_RE = /^[^@\s]+@ndtcpf\.cl$/i;
const MENSAJE_FALLO_TOTAL = 'Problemas con el asistente';

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Content-Type': 'application/json; charset=utf-8'
  };
}

function jsonResponse(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders(origin)
  });
}

async function verifyFirebaseIdToken(idToken, firebaseWebApiKey) {
  if (!idToken || !firebaseWebApiKey) return null;
  const url = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebApiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken })
  });
  if (!res.ok) return null;
  const data = await res.json();
  const user = data && Array.isArray(data.users) ? data.users[0] : null;
  if (!user) return null;
  const email = String(user.email || '').trim().toLowerCase();
  if (user.emailVerified !== true || !ALLOWED_DOMAIN_RE.test(email)) return null;
  return { uid: user.localId, email };
}

async function callOpenAICompatible(route, { systemPrompt, userPrompt, temperature, maxTokens, media }) {
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${route.apiKey}`
  };
  if (route.endpoint.includes('openrouter.ai')) {
    headers['HTTP-Referer'] = 'https://moncon-suite-mlc.pages.dev';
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
  const res = await fetch(route.endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  const data = await res.json();
  const msg = data && data.choices && data.choices[0] && data.choices[0].message;
  const content = msg && msg.content ? String(msg.content).trim() : '';
  if (!content) throw new Error('EMPTY_CONTENT');
  return content;
}

async function callGemini(route, { systemPrompt, userPrompt, temperature, maxTokens, media }) {
  const promptText = systemPrompt ? `${systemPrompt}\n\n${userPrompt}` : userPrompt;
  const parts = [{ text: promptText }];
  if (media) {
    parts.push({ inline_data: { mime_type: media.mimeType, data: media.base64 } });
  }
  const res = await fetch(route.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': route.apiKey
    },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: { temperature, maxOutputTokens: maxTokens, responseMimeType: 'application/json' }
    })
  });
  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  const data = await res.json();
  const candParts = data?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(candParts) ? candParts.map((p) => p?.text || '').join('\n').trim() : '';
  if (!text) throw new Error('EMPTY_CONTENT');
  return text;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '*';
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (request.method !== 'POST') {
      return jsonResponse({ ok: false, userMessage: MENSAJE_FALLO_TOTAL }, 405, origin);
    }

    const authHeader = request.headers.get('Authorization') || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const user = await verifyFirebaseIdToken(idToken, env.FIREBASE_WEB_API_KEY);
    if (!user) {
      return jsonResponse({ ok: false, userMessage: 'Sesión no autorizada.' }, 401, origin);
    }

    let data = {};
    try {
      data = await request.json();
    } catch (_e) {
      return jsonResponse({ ok: false, userMessage: MENSAJE_FALLO_TOTAL }, 400, origin);
    }

    const mode = data.mode === 'vision' ? 'vision' : 'chat';
    const systemPrompt = String(data.systemPrompt || '').trim();
    const userPrompt = String(data.userPrompt || '').trim();
    if (!userPrompt) {
      return jsonResponse({ ok: false, userMessage: MENSAJE_FALLO_TOTAL }, 400, origin);
    }

    const media = mode === 'vision' && data.imageBase64
      ? { base64: String(data.imageBase64), mimeType: String(data.imageMimeType || 'image/jpeg') }
      : null;

    const temperature = Number.isFinite(Number(data.temperature)) ? Number(data.temperature) : 0.2;
    const maxTokens = Number.isFinite(Number(data.maxTokens)) ? Number(data.maxTokens) : (mode === 'vision' ? 3200 : 2200);

    const routes = [];
    if (mode === 'vision') {
      if (env.GEMINI_API_KEY) {
        routes.push({ type: 'gemini', apiKey: env.GEMINI_API_KEY, endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent' });
      }
      if (env.GROQ_API_KEY) {
        routes.push({ type: 'openai', apiKey: env.GROQ_API_KEY, endpoint: 'https://api.groq.com/openai/v1/chat/completions', model: 'meta-llama/llama-4-scout-17b-16e-instruct' });
      }
      if (env.OPENROUTER_API_KEY) {
        routes.push({ type: 'openai', apiKey: env.OPENROUTER_API_KEY, endpoint: 'https://openrouter.ai/api/v1/chat/completions', model: 'openrouter/free' });
      }
    } else {
      if (env.GROQ_API_KEY) {
        routes.push({ type: 'openai', apiKey: env.GROQ_API_KEY, endpoint: 'https://api.groq.com/openai/v1/chat/completions', model: 'llama-3.1-8b-instant' });
        routes.push({ type: 'openai', apiKey: env.GROQ_API_KEY, endpoint: 'https://api.groq.com/openai/v1/chat/completions', model: 'llama-3.3-70b-versatile' });
      }
      if (env.OPENROUTER_API_KEY) {
        routes.push({ type: 'openai', apiKey: env.OPENROUTER_API_KEY, endpoint: 'https://openrouter.ai/api/v1/chat/completions', model: 'openrouter/free' });
      }
      if (env.CEREBRAS_API_KEY) {
        routes.push({ type: 'openai', apiKey: env.CEREBRAS_API_KEY, endpoint: 'https://api.cerebras.ai/v1/chat/completions', model: 'llama3.1-8b' });
      }
      if (env.HUGGINGFACE_API_KEY) {
        routes.push({ type: 'openai', apiKey: env.HUGGINGFACE_API_KEY, endpoint: 'https://router.huggingface.co/v1/chat/completions', model: 'Qwen/Qwen2.5-72B-Instruct' });
      }
      if (env.GEMINI_API_KEY) {
        routes.push({ type: 'gemini', apiKey: env.GEMINI_API_KEY, endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent' });
      }
    }

    for (const route of routes) {
      try {
        const text = route.type === 'gemini'
          ? await callGemini(route, { systemPrompt, userPrompt, temperature, maxTokens, media })
          : await callOpenAICompatible(route, { systemPrompt, userPrompt, temperature, maxTokens, media });
        return jsonResponse({ ok: true, text }, 200, origin);
      } catch (err) {
        console.error('Pancha route failed:', route.endpoint, route.model || 'gemini', err && err.message ? err.message : err);
        continue;
      }
    }

    return jsonResponse({ ok: false, userMessage: MENSAJE_FALLO_TOTAL }, 200, origin);
  }
};
