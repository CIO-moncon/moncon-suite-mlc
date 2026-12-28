// ============================================================================
// moncon-pancha-proxy — Cloudflare Worker Free (0 dependencias externas)
// ----------------------------------------------------------------------------
// - Verifica Firebase ID Token (firma RS256 contra JWKS oficial de Google,
//   vencimiento y proyecto) y rol activo en roles/{uid} + usuarios/{uid}/activo.
//   No agrega exigencias nuevas al correo ni al registro.
// - Mantiene API keys de Groq y OpenRouter exclusivamente como secrets.
// - Cascada 100 % open source (pesos abiertos Apache-2.0 / MIT):
//     1) Groq openai/gpt-oss-120b  2) Workers AI @cf/openai/gpt-oss-120b
//     3) Groq openai/gpt-oss-20b   4) Groq qwen/qwen3.8-27b
//     5) Workers AI @cf/zai-org/glm-4.7-flash (MIT, tool calling multi-turno)
//     6) Workers AI @cf/openai/gpt-oss-20b
//     7) OpenRouter (:free explícitos, nunca openrouter/free):
//        google/gemma-4-31b-it:free -> google/gemma-4-26b-a4b-it:free (Apache-2.0)
// - /analizar acepta `messages` (conversación con herramientas del chat de
//   PanchItA: las herramientas corren en el navegador, aquí solo el modelo).
// - Valida modelos contra GET /models de Groq y OpenRouter con caché y salta
//   modelos ausentes/retirados automáticamente.
// - Cooldown en 429; exclusión hasta recarga en 404.
import { ACCIONES_PROHIBIDAS_AUTO, CATALOGO_HERRAMIENTAS_MCP, ejecutarHerramientaMcp } from './agentes/herramientas-mcp.ts';
import { ejecutarFlujoAgente } from './agentes/orquestador.ts';
import { validarHistorial } from './agentes/historial-chat.ts';
import { ejecutarCicloAutonomo, registrarResultadoDecision } from './agentes/autonomo.ts';
import { responderPreguntaCifraDirecta, calcularHechosNormativos, ordenarCascadaPorAciertos } from './agentes/normas-calculo.ts';
import { leerFuentesCiclos, calcularFueraDeCiclo, calcularDynamox, contarEquipos } from './agentes/kpis-compartidos.ts';
import { ejecutarRondaProgramada } from './agentes/ronda-turno.ts';
import { validarMensajesChat, aEntradaResponses, aToolsResponses } from './agentes/mensajes-chat.ts';
import type { ArgsHerramienta } from './agentes/herramientas-mcp.ts';
import type { EntradaNormas } from './agentes/normas-calculo.ts';
import type { ResultadoRonda } from './agentes/ronda-turno.ts';
import type {
  AuthInfo,
  AuthOk,
  AvisoNtfy,
  CuerpoAgente,
  CuerpoAnalizar,
  CuerpoChatCompletions,
  CuerpoFeedback,
  CuerpoStream,
  EntradaMemoria,
  Env,
  ErrorConEstado,
  HerramientaResponses,
  IntentoRuta,
  JwtHeader,
  JwtPayloadFirebase,
  LlamadaHerramienta,
  LlamadaHerramientaWorkersAI,
  MatrizRol,
  MensajeChat,
  MensajeProveedor,
  NodoAccion,
  NodoConfigAutonomia,
  NodoKpisPortal,
  NodoMatrizAutonomia,
  NodoMemoriaFeedback,
  NodoMetricaAutonomia,
  NodoPropuesta,
  NodoResumenDiario,
  ParcheAlarmaEstado,
  ParteContenido,
  PayloadRuta,
  PayloadWorkersAI,
  PayloadWorkersAIChat,
  PayloadWorkersAIResponses,
  RespuestaChatCompletions,
  RespuestaListaModelos,
  RespuestaWorkersAIObjeto,
  ResultadoAviso,
  ResultadoRateLimit,
  ResultadoRuta,
  RutaModelo,
  SalidaFlujoAgente,
  StoreLectura,
  StoreRtdb
} from './tipos.ts';

/** Manejador HTTP del Worker más la ronda programada que usa la cron. */
export interface ManejadorPancha {
  (request: Request, env?: Env, ctx?: ExecutionContext): Promise<Response>;
  rondaProgramada: (env: Env, opciones?: { ahora?: Date; forzar?: boolean }) => Promise<ResultadoRonda>;
  recalcularKpisPortal: (env: Env, opciones?: { ahora?: Date }) => Promise<NodoKpisPortal>;
}

interface EntradaRateLimit {
  minuteWindow: number;
  minuteCount: number;
  dayKey: string;
  dayCount: number;
}

type ProveedorConModelos = 'groq' | 'openrouter';
// - Rate limiting por usuario (minuto y día).
// - Preparado para tool calling (FASE 5).
// ============================================================================

const FIREBASE_JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODELS_URL = 'https://api.groq.com/openai/v1/models';
const OPENROUTER_CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';
const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models';

export const DEFAULT_CASCADE: RutaModelo[] = [
  {
    id: 'groq_gpt_oss_120b',
    proveedor: 'groq',
    endpoint: GROQ_CHAT_URL,
    modelo: 'openai/gpt-oss-120b',
    soportaVision: false,
    soportaJsonObject: true,
    soportaReasoningEffort: true,
    soportaTools: true,
    prioridad: 10
  },
  {
    id: 'cf_workers_ai_gpt_oss_120b',
    proveedor: 'workers_ai',
    modelo: '@cf/openai/gpt-oss-120b',
    soportaVision: false,
    soportaJsonObject: false,
    soportaReasoningEffort: true,
    soportaTools: true,
    formato: 'responses',
    prioridad: 12
  },
  {
    id: 'groq_gpt_oss_20b',
    proveedor: 'groq',
    endpoint: GROQ_CHAT_URL,
    modelo: 'openai/gpt-oss-20b',
    soportaVision: false,
    soportaJsonObject: true,
    soportaReasoningEffort: true,
    soportaTools: true,
    prioridad: 15
  },
  {
    id: 'groq_qwen38_27b',
    proveedor: 'groq',
    endpoint: GROQ_CHAT_URL,
    modelo: 'qwen/qwen3.8-27b',
    soportaVision: false,
    soportaJsonObject: true,
    soportaReasoningEffort: true,
    soportaTools: true,
    prioridad: 20
  },
  {
    id: 'cf_workers_ai_glm47_flash',
    proveedor: 'workers_ai',
    modelo: '@cf/zai-org/glm-4.7-flash',
    soportaVision: false,
    soportaJsonObject: false,
    soportaReasoningEffort: false,
    soportaTools: true,
    formato: 'chat',
    prioridad: 25
  },
  {
    id: 'cf_workers_ai_gpt_oss_20b',
    proveedor: 'workers_ai',
    modelo: '@cf/openai/gpt-oss-20b',
    soportaVision: false,
    soportaJsonObject: false,
    soportaReasoningEffort: true,
    soportaTools: true,
    prioridad: 30
  },
  {
    id: 'openrouter_gemma4_31b',
    proveedor: 'openrouter',
    endpoint: OPENROUTER_CHAT_URL,
    modelo: 'google/gemma-4-31b-it:free',
    soportaVision: true,
    soportaJsonObject: false,
    soportaReasoningEffort: true,
    soportaTools: true,
    prioridad: 40
  },
  {
    id: 'openrouter_gemma4_26b',
    proveedor: 'openrouter',
    endpoint: OPENROUTER_CHAT_URL,
    modelo: 'google/gemma-4-26b-a4b-it:free',
    soportaVision: true,
    soportaJsonObject: false,
    soportaReasoningEffort: true,
    soportaTools: true,
    prioridad: 50
  }
];

const VALID_ROLES = new Set(['administrador', 'analista', 'usuario']);

const TINY_TEST_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function base64UrlToUint8Array(b64url: string): Uint8Array {
  const padLen = (4 - (b64url.length % 4)) % 4;
  const base64 = (b64url + '='.repeat(padLen)).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function decodeBase64UrlJson<T = unknown>(segment: string): T {
  const bytes = base64UrlToUint8Array(segment);
  const str = new TextDecoder().decode(bytes);
  return JSON.parse(str);
}

export function extractJsonCandidate(rawText: unknown): string {
  const str = String(rawText || '').trim();
  if (!str) return '';

  const fenced = str.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const source = fenced && fenced[1] ? fenced[1].trim() : str;

  let lastValid = '';
  for (let i = 0; i < source.length; i++) {
    if (source[i] !== '{') continue;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let j = i; j < source.length; j++) {
      const ch = source[j];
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
          const candidate = source.slice(i, j + 1);
          try {
            const parsed = JSON.parse(candidate);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              lastValid = candidate;
            }
          } catch (_) {}
          i = j;
          break;
        }
      }
    }
  }
  return lastValid;
}

export function createPanchaWorkerHandler({ fetchImpl = fetch, nowFn = () => Date.now() }: { fetchImpl?: typeof fetch; nowFn?: () => number } = {}): ManejadorPancha {
  let jwksCache = { keys: new Map<string, CryptoKey>(), expiresAt: 0 };
  const modelsCache: Record<ProveedorConModelos, { ids: Set<string> | null; expiresAt: number }> = {
    groq: { ids: null, expiresAt: 0 },
    openrouter: { ids: null, expiresAt: 0 }
  };
  const cooldown429Until = new Map<string, number>();
  const disabled404Routes = new Set<string>();
  const rateLimitState = new Map<string, EntradaRateLimit>();

  function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 20000): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    return fetchImpl(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
  }

  function resolveAllowedOrigin(request: Request, env: Env): string {
    const origin = request.headers.get('Origin') || '';
    if (!origin) return '';
    const allowedList = String(env.ALLOWED_ORIGIN || 'https://cio-moncon.github.io')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (allowedList.includes(origin)) return origin;
    const devMode = String(env.DEV_MODE || 'false').toLowerCase() === 'true';
    const allowLocal = String(env.ALLOW_LOCAL_ORIGINS || 'false').toLowerCase() === 'true';
    if ((devMode || allowLocal) && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin)) {
      return origin;
    }
    return '';
  }

  function corsHeaders(origin: string): Record<string, string> {
    const h: Record<string, string> = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      Vary: 'Origin'
    };
    if (origin) {
      h['Access-Control-Allow-Origin'] = origin;
      h['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
      h['Access-Control-Allow-Headers'] = 'Authorization, Content-Type';
      h['Access-Control-Max-Age'] = '600';
    }
    return h;
  }

  function jsonResponse(body: unknown, status = 200, origin = '', extraHeaders: Record<string, string> = {}): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders(origin), ...extraHeaders }
    });
  }

  async function getFirebasePublicKeys(): Promise<Map<string, CryptoKey>> {
    const now = nowFn();
    if (jwksCache.keys.size > 0 && now < jwksCache.expiresAt) {
      return jwksCache.keys;
    }
    const res = await fetchWithTimeout(FIREBASE_JWKS_URL, { method: 'GET' }, 8000);
    if (!res.ok) throw new Error(`JWKS_HTTP_${res.status}`);
    const data = await res.json<{ keys?: Array<JsonWebKey & { kid?: string }> }>();
    const map = new Map<string, CryptoKey>();
    const list = Array.isArray(data && data.keys) ? data.keys! : [];
    for (const jwk of list) {
      if (!jwk || !jwk.kid) continue;
      const key = await crypto.subtle.importKey(
        'jwk',
        jwk,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify']
      );
      map.set(jwk.kid, key);
    }
    const cc = res.headers.get('Cache-Control') || '';
    const m = cc.match(/max-age=(\d+)/i);
    const maxAgeSec = m ? Math.min(Number(m[1]), 21600) : 3600;
    jwksCache = { keys: map, expiresAt: now + maxAgeSec * 1000 };
    return map;
  }

  async function verifyFirebaseAuth(request: Request, env: Env): Promise<AuthInfo> {
    const authHeader = request.headers.get('Authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) return { ok: false, status: 401, error: 'MISSING_TOKEN' };

    const token = match[1].trim();
    const parts = token.split('.');
    if (parts.length !== 3) return { ok: false, status: 401, error: 'MALFORMED_TOKEN' };

    let header: JwtHeader;
    let payload: JwtPayloadFirebase;
    try {
      header = decodeBase64UrlJson<JwtHeader>(parts[0]);
      payload = decodeBase64UrlJson<JwtPayloadFirebase>(parts[1]);
    } catch (_) {
      return { ok: false, status: 401, error: 'INVALID_JWT_ENCODING' };
    }

    const projectId = String(env.FIREBASE_PROJECT_ID || 'dashboard-vulnerabilidades-mlc').trim();
    const allowEmulator =
      String(env.DEV_MODE || 'false').toLowerCase() === 'true' &&
      String(env.ALLOW_EMULATOR_TOKENS || 'false').toLowerCase() === 'true';

    const nowSec = Math.floor(nowFn() / 1000);
    if (!payload.sub || typeof payload.sub !== 'string') {
      return { ok: false, status: 401, error: 'INVALID_SUB' };
    }
    if (payload.aud !== projectId) {
      return { ok: false, status: 401, error: 'INVALID_AUD' };
    }
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
      return { ok: false, status: 401, error: 'INVALID_ISS' };
    }
    if (!Number.isFinite(payload.exp) || payload.exp! <= nowSec) {
      return { ok: false, status: 401, error: 'TOKEN_EXPIRED' };
    }
    if (!Number.isFinite(payload.iat) || payload.iat! > nowSec + 300) {
      return { ok: false, status: 401, error: 'INVALID_IAT' };
    }

    if (!(allowEmulator && header.alg === 'none')) {
      if (header.alg !== 'RS256' || !header.kid) {
        return { ok: false, status: 401, error: 'UNSUPPORTED_ALG' };
      }
      try {
        const keys = await getFirebasePublicKeys();
        const cryptoKey = keys.get(header.kid);
        if (!cryptoKey) return { ok: false, status: 401, error: 'UNKNOWN_KID' };
        const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
        const signature = base64UrlToUint8Array(parts[2]);
        const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, signature, signingInput);
        if (!valid) return { ok: false, status: 401, error: 'INVALID_SIGNATURE' };
      } catch (e) {
        return { ok: false, status: 401, error: `VERIFY_FAILED:${e && (e as Error).message ? (e as Error).message : 'ERR'}` };
      }
    }

    // Verificar rol activo en roles/{uid} y usuarios/{uid}/activo
    const dbBase = String(env.FIREBASE_DB_URL || 'https://dashboard-vulnerabilidades-mlc-default-rtdb.firebaseio.com').replace(/\/+$/, '');
    const uid = encodeURIComponent(payload.sub as string);
    const qs = `auth=${encodeURIComponent(token)}`;
    try {
      const [activoRes, rolRes] = await Promise.all([
        fetchWithTimeout(`${dbBase}/usuarios/${uid}/activo.json?${qs}`, { method: 'GET' }, 6000),
        fetchWithTimeout(`${dbBase}/roles/${uid}/rol.json?${qs}`, { method: 'GET' }, 6000)
      ]);
      if (!activoRes.ok || !rolRes.ok) {
        return { ok: false, status: 403, error: 'RTDB_AUTH_CHECK_FAILED' };
      }
      const activo = await activoRes.json();
      const rol = String((await rolRes.json()) || '').toLowerCase().trim();
      if (activo !== true || !VALID_ROLES.has(rol)) {
        return { ok: false, status: 403, error: 'USER_INACTIVE_OR_NO_ROLE' };
      }
      return { ok: true, uid: payload.sub as string, email: String(payload.email || ''), role: rol };
    } catch (_) {
      return { ok: false, status: 503, error: 'RTDB_UNREACHABLE' };
    }
  }

  function checkRateLimitInMemory(uid: string, env: Env): ResultadoRateLimit {
    const perMin = Math.max(1, Number(env.RATE_LIMIT_PER_MINUTE || 12));
    const perDay = Math.max(1, Number(env.RATE_LIMIT_PER_DAY || 120));
    const now = nowFn();
    const minuteWindow = Math.floor(now / 60000);
    const dayKey = new Date(now).toISOString().slice(0, 10);

    let entry = rateLimitState.get(uid);
    if (!entry) {
      entry = { minuteWindow, minuteCount: 0, dayKey, dayCount: 0 };
      rateLimitState.set(uid, entry);
    }
    if (entry.minuteWindow !== minuteWindow) {
      entry.minuteWindow = minuteWindow;
      entry.minuteCount = 0;
    }
    if (entry.dayKey !== dayKey) {
      entry.dayKey = dayKey;
      entry.dayCount = 0;
    }

    if (entry.minuteCount >= perMin) {
      return { allowed: false, retryAfter: 60, remainingDay: Math.max(0, perDay - entry.dayCount) };
    }
    if (entry.dayCount >= perDay) {
      return { allowed: false, retryAfter: 3600, remainingDay: 0 };
    }

    entry.minuteCount += 1;
    entry.dayCount += 1;
    return { allowed: true, retryAfter: 0, remainingDay: Math.max(0, perDay - entry.dayCount) };
  }

  async function checkRateLimit(uid: string, env: Env): Promise<ResultadoRateLimit> {
    const perMin = Math.max(1, Number(env.RATE_LIMIT_PER_MINUTE || 12));
    const perDay = Math.max(1, Number(env.RATE_LIMIT_PER_DAY || 120));
    if (env.RATE_LIMITER && typeof env.RATE_LIMITER.idFromName === 'function') {
      const id = env.RATE_LIMITER.idFromName(uid);
      const stub = env.RATE_LIMITER.get(id);
      const res = await stub.fetch('https://rate-limit/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ perMin, perDay, now: nowFn() })
      });
      if (res.ok) return res.json<ResultadoRateLimit>();
    }
    return checkRateLimitInMemory(uid, env);
  }

  let serviceTokenCache = { accessToken: '', expiresAt: 0 };

  function pemToArrayBuffer(pem: unknown): ArrayBuffer {
    const b64 = String(pem || '')
      .replace(/-----BEGIN [^-]+-----/g, '')
      .replace(/-----END [^-]+-----/g, '')
      .replace(/\s+/g, '');
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer as ArrayBuffer;
  }

  function uint8ToBase64Url(bytes: Uint8Array): string {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  }

  function jsonToBase64Url(obj: unknown): string {
    return uint8ToBase64Url(new TextEncoder().encode(JSON.stringify(obj)));
  }

  async function getFirebaseServiceAccessToken(env: Env): Promise<string> {
    const nowMs = nowFn();
    if (serviceTokenCache.accessToken && nowMs < serviceTokenCache.expiresAt) {
      return serviceTokenCache.accessToken;
    }
    const raw = String(env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
    if (!raw) return '';

    const sa = JSON.parse(raw);
    const nowSec = Math.floor(nowMs / 1000);
    const header = { alg: 'RS256', typ: 'JWT' };
    const claimSet = {
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/firebase.database',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600
    };
    const signingInput = `${jsonToBase64Url(header)}.${jsonToBase64Url(claimSet)}`;
    const cryptoKey = await crypto.subtle.importKey(
      'pkcs8',
      pemToArrayBuffer(sa.private_key),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sigBuf = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', cryptoKey, new TextEncoder().encode(signingInput));
    const assertion = `${signingInput}.${uint8ToBase64Url(new Uint8Array(sigBuf))}`;

    const tokenRes = await fetchWithTimeout(
      'https://oauth2.googleapis.com/token',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${encodeURIComponent(assertion)}`
      },
      10000
    );
    if (!tokenRes.ok) {
      throw new Error(`OAUTH_HTTP_${tokenRes.status}`);
    }
    const tokenJson = await tokenRes.json<{ access_token?: string; expires_in?: number | string }>();
    const accessToken = String(tokenJson.access_token || '');
    const expiresIn = Number(tokenJson.expires_in || 3600);
    if (!accessToken) throw new Error('OAUTH_NO_ACCESS_TOKEN');
    serviceTokenCache = { accessToken, expiresAt: nowMs + Math.max(60, expiresIn - 60) * 1000 };
    return accessToken;
  }

  async function rtdbRequest(env: Env, path: string, method = 'GET', body: unknown = undefined, queryParams: Record<string, unknown> | null = null): Promise<any> {
    const dbBase = String(env.FIREBASE_DB_URL || 'https://dashboard-vulnerabilidades-mlc-default-rtdb.firebaseio.com').replace(/\/+$/, '');
    const cleanPath = String(path || '').replace(/^\/+/, '').replace(/\.json$/, '');
    const allowEmulator =
      String(env.DEV_MODE || 'false').toLowerCase() === 'true' &&
      String(env.ALLOW_EMULATOR_TOKENS || 'false').toLowerCase() === 'true';

    const serviceToken = await getFirebaseServiceAccessToken(env);
    const qs = new URLSearchParams();
    if (serviceToken) {
      qs.set('access_token', serviceToken);
    } else if (allowEmulator && env.EMULATOR_AUTH_SECRET) {
      qs.set('auth', env.EMULATOR_AUTH_SECRET);
    } else if (!allowEmulator) {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_MISSING');
    }
    if (queryParams && typeof queryParams === 'object') {
      for (const [k, v] of Object.entries(queryParams)) {
        if (v !== undefined && v !== null) qs.set(k, String(v));
      }
    }
    const url = `${dbBase}/${cleanPath}.json?${qs.toString()}`;
    const headers: Record<string, string> = {};

    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetchWithTimeout(
      url,
      {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {})
      },
      10000
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      const err: ErrorConEstado = new Error(`RTDB_HTTP_${res.status}`);
      err.httpStatus = res.status;
      err.detail = txt.slice(0, 200);
      throw err;
    }
    return res.json();
  }

  function sanitizeRtdbKey(id: unknown): string {
    return String(id || '').trim().replace(/[.#$[\]/]/g, '-');
  }

  async function enviarAvisoNtfy(env: Env, { titulo = 'MONCON Alerta', mensaje = '', prioridad = 'high', tags = 'warning' }: AvisoNtfy = {}): Promise<ResultadoAviso> {
    const topic = String(env.NTFY_TOPIC || '').trim();
    if (!topic || !mensaje) return { sent: false, reason: 'NO_TOPIC' };
    const base = String(env.NTFY_BASE_URL || 'https://ntfy.sh').replace(/\/+$/, '');
    try {
      const res = await fetchWithTimeout(`${base}/${encodeURIComponent(topic)}`, {
        method: 'POST',
        headers: {
          Title: titulo,
          Priority: prioridad,
          Tags: tags
        },
        body: mensaje
      }, 6000);
      return { sent: res.ok, status: res.status };
    } catch (err) {
      return { sent: false, reason: (err as Error).message };
    }
  }

  function getConfiguredCascade(env: Env): RutaModelo[] {
    let base: RutaModelo[] = DEFAULT_CASCADE.map((r) => ({ ...r }));
    if (env.CASCADE_JSON) {
      try {
        const parsed = JSON.parse(env.CASCADE_JSON);
        if (Array.isArray(parsed) && parsed.length) {
          base = parsed.filter((r: RutaModelo | null) => r && r.id && r.modelo && r.modelo !== 'openrouter/free');
        }
      } catch (_) {}
    }
    return base
      .filter((r) => r.habilitado !== false && r.modelo !== 'openrouter/free')
      .sort((a, b) => (a.prioridad || 100) - (b.prioridad || 100));
  }

  async function fetchProviderModels(provider: ProveedorConModelos, env: Env, forceRefresh = false): Promise<Set<string> | null> {
    const ttl = Number(env.MODELS_CACHE_TTL_MS || 900000);
    const now = nowFn();
    const cache = modelsCache[provider];
    if (!cache) return null;
    if (!forceRefresh && cache.ids && now < cache.expiresAt) {
      return cache.ids;
    }

    try {
      if (provider === 'groq') {
        if (!env.GROQ_API_KEY) return null;
        const res = await fetchWithTimeout(
          GROQ_MODELS_URL,
          { method: 'GET', headers: { Authorization: `Bearer ${env.GROQ_API_KEY}` } },
          7000
        );
        if (!res.ok) return cache.ids;
        const json = await res.json<RespuestaListaModelos>();
        const ids = new Set((Array.isArray(json && json.data) ? json.data! : []).map((m) => m && m.id).filter(Boolean) as string[]);
        cache.ids = ids;
        cache.expiresAt = now + ttl;
        return ids;
      }

      if (provider === 'openrouter') {
        const res = await fetchWithTimeout(OPENROUTER_MODELS_URL, { method: 'GET' }, 7000);
        if (!res.ok) return cache.ids;
        const json = await res.json<RespuestaListaModelos>();
        const ids = new Set((Array.isArray(json && json.data) ? json.data! : []).map((m) => m && m.id).filter(Boolean) as string[]);
        cache.ids = ids;
        cache.expiresAt = now + ttl;
        return ids;
      }
    } catch (_) {
      return cache.ids;
    }
    return null;
  }

  async function invokeOpenAICompatible(route: RutaModelo, reqPayload: PayloadRuta, env: Env): Promise<ResultadoRuta> {
    const isGroq = route.proveedor === 'groq';
    const isOpenRouter = route.proveedor === 'openrouter';
    const apiKey = isGroq ? env.GROQ_API_KEY : isOpenRouter ? env.OPENROUTER_API_KEY : '';
    if (!apiKey) {
      const err: ErrorConEstado = new Error('MISSING_SECRET');
      err.code = 'MISSING_SECRET';
      throw err;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    };
    if (isOpenRouter) {
      headers['HTTP-Referer'] = String(env.ALLOWED_ORIGIN || 'https://cio-moncon.github.io');
      headers['X-Title'] = 'Pancha MONCON';
    }

    const userContent: string | ParteContenido[] = reqPayload.imagen
      ? [
          { type: 'text', text: reqPayload.prompt },
          { type: 'image_url', image_url: { url: reqPayload.imagen } }
        ]
      : reqPayload.prompt;

    let messages: MensajeProveedor[] = [];
    if (Array.isArray(reqPayload.messages) && reqPayload.messages.length && !reqPayload.imagen) {
      // Conversación del chat con roles nativos (assistant.tool_calls / tool).
      messages = reqPayload.messages.map((m) => ({ ...m }));
      if (reqPayload.systemPrompt && messages[0].role !== 'system') messages.unshift({ role: 'system', content: reqPayload.systemPrompt });
    } else {
      if (reqPayload.systemPrompt) {
        messages.push({ role: 'system', content: reqPayload.systemPrompt });
      }
      messages.push({ role: 'user', content: userContent });
    }

    const body: CuerpoChatCompletions = {
      model: route.modelo,
      messages,
      temperature: Math.min(0.1, Math.max(0, Number(reqPayload.temperatura ?? 0.05))),
      max_tokens: reqPayload.maxTokens ?? (reqPayload.imagen ? 2400 : 1600)
    };

    const hasTools = Array.isArray(reqPayload.tools) && reqPayload.tools.length > 0 && route.soportaTools;
    if (hasTools) {
      body.tools = reqPayload.tools;
      if (reqPayload.tool_choice) body.tool_choice = reqPayload.tool_choice;
    } else if (route.soportaJsonObject && reqPayload.expectJson !== false) {
      body.response_format = { type: 'json_object' };
    }

    if (route.soportaReasoningEffort) {
      if (isGroq) body.reasoning_effort = 'low';
      else if (isOpenRouter) body.reasoning = { effort: 'low' };
    }

    const timeoutMs = Number(env.ROUTE_TIMEOUT_MS || 8000);
    const res = await fetchWithTimeout(
      route.endpoint!,
      { method: 'POST', headers, body: JSON.stringify(body) },
      timeoutMs
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const err: ErrorConEstado = new Error(`HTTP_${res.status}`);
      err.httpStatus = res.status;
      err.detail = errText.slice(0, 200);
      throw err;
    }

    const data = await res.json<RespuestaChatCompletions>();
    if (data && data.error) {
      const err: ErrorConEstado = new Error('PROVIDER_ERROR');
      err.httpStatus = Number(data.error.code) || 502;
      err.detail = String(data.error.message || '').slice(0, 200);
      throw err;
    }

    const msg = data && data.choices && data.choices[0] && data.choices[0].message;
    if (msg && Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
      return {
        mode: 'tool_calls',
        toolCalls: msg.tool_calls,
        content: typeof msg.content === 'string' ? msg.content : ''
      };
    }

    let content = '';
    if (msg && Array.isArray(msg.content)) {
      content = msg.content.map((p) => (p && (p.text || p.content)) || '').join('\n').trim();
    } else if (msg && msg.content) {
      content = String(msg.content).trim();
    }

    if (!content && msg && (msg.reasoning || msg.reasoning_content)) {
      const rescued = extractJsonCandidate(msg.reasoning || msg.reasoning_content);
      if (rescued) content = rescued;
    }

    if (!content) {
      const err: ErrorConEstado = new Error('EMPTY_CONTENT');
      err.code = 'EMPTY_CONTENT';
      throw err;
    }

    return { mode: 'text', content };
  }

  async function invokeWorkersAI(route: RutaModelo, reqPayload: PayloadRuta, env: Env): Promise<ResultadoRuta> {
    if (!env.AI || typeof env.AI.run !== 'function') {
      const err: ErrorConEstado = new Error('NO_AI_BINDING');
      err.code = 'NO_AI_BINDING';
      throw err;
    }

    const conTools = Array.isArray(reqPayload.tools) && reqPayload.tools.length > 0 && route.soportaTools;
    const conversacion: MensajeChat[] = Array.isArray(reqPayload.messages) && reqPayload.messages.length
      ? reqPayload.messages
      : [...(reqPayload.systemPrompt ? [{ role: 'system' as const, content: reqPayload.systemPrompt }] : []), { role: 'user' as const, content: reqPayload.prompt }];
    let payload: PayloadWorkersAI;
    if (route.formato === 'chat') {
      // Modelos con formato chat-completions (p. ej. GLM-4.7-Flash): messages + tools OpenAI.
      payload = { messages: conversacion, max_tokens: reqPayload.maxTokens ?? 1600, temperature: 0.2 };
      if (conTools) {
        (payload as PayloadWorkersAIChat).tools = reqPayload.tools;
        (payload as PayloadWorkersAIChat).tool_choice = reqPayload.tool_choice || 'auto';
      }
    } else {
      // gpt-oss: formato Responses (input con function_call / function_call_output).
      payload = { input: aEntradaResponses(conversacion), reasoning: { effort: 'low' } };
      if (conTools) (payload as PayloadWorkersAIResponses).tools = aToolsResponses(reqPayload.tools) as HerramientaResponses[];
    }

    const res = await env.AI.run(route.modelo, payload);

    if (res && Array.isArray((res as RespuestaWorkersAIObjeto).tool_calls) && (res as RespuestaWorkersAIObjeto).tool_calls!.length) {
      return {
        mode: 'tool_calls',
        toolCalls: (res as RespuestaWorkersAIObjeto).tool_calls!.map((c: LlamadaHerramientaWorkersAI, i: number): LlamadaHerramienta => (c.function ? c as LlamadaHerramienta : { id: c.id || `call_${i + 1}`, type: 'function', function: { name: c.name!, arguments: typeof c.arguments === 'string' ? c.arguments : JSON.stringify(c.arguments || {}) } })),
        content: typeof (res as RespuestaWorkersAIObjeto).response === 'string' ? (res as RespuestaWorkersAIObjeto).response! : ''
      };
    }

    let content = '';
    if (typeof res === 'string') {
      content = res.trim();
    } else if (res && typeof res.response === 'string') {
      content = res.response.trim();
    } else if (res && Array.isArray(res.output)) {
      const toolCalls: LlamadaHerramienta[] = [];
      const texts: string[] = [];
      for (const item of res.output) {
        if (!item) continue;
        if (item.type === 'function_call') {
          toolCalls.push({
            id: item.call_id || item.id || 'call_1',
            type: 'function',
            function: { name: item.name!, arguments: item.arguments || '{}' }
          });
        }
        if (Array.isArray(item.content)) {
          for (const part of item.content) {
            if (part && (part.text || part.output_text)) texts.push((part.text || part.output_text)!);
          }
        } else if (typeof item.text === 'string') {
          texts.push(item.text);
        }
      }
      if (toolCalls.length > 0) {
        return { mode: 'tool_calls', toolCalls, content: texts.join('\n').trim() };
      }
      content = texts.join('\n').trim() || (typeof res.output_text === 'string' ? res.output_text.trim() : '');
    } else if (res && typeof res.output_text === 'string') {
      content = res.output_text.trim();
    } else if (res && res.choices && res.choices[0] && res.choices[0].message) {
      const m = res.choices[0].message;
      if (Array.isArray(m.tool_calls) && m.tool_calls.length) {
        return { mode: 'tool_calls', toolCalls: m.tool_calls, content: typeof m.content === 'string' ? m.content : '' };
      }
      content = String(m.content || m.reasoning || '').trim();
    }

    if (!content) {
      const err: ErrorConEstado = new Error('EMPTY_CONTENT');
      err.code = 'EMPTY_CONTENT';
      throw err;
    }
    return { mode: 'text', content };
  }

  function classifyErrorStatus(err: ErrorConEstado | null | undefined): { estado: string; httpStatus: number; detalle: string } {
    if (!err) return { estado: 'error', httpStatus: 0, detalle: 'Error desconocido' };
    if (err.name === 'AbortError') return { estado: 'timeout', httpStatus: 0, detalle: 'Tiempo de espera agotado' };
    if (err.httpStatus) {
      return { estado: String(err.httpStatus), httpStatus: err.httpStatus, detalle: err.detail || err.message };
    }
    const m = String(err.message || '').match(/^HTTP_(\d{3})$/);
    if (m) return { estado: m[1], httpStatus: Number(m[1]), detalle: err.detail || err.message };
    return { estado: err.code || 'error', httpStatus: 0, detalle: String(err.message || 'error') };
  }

  async function executeRoute(route: RutaModelo, reqPayload: PayloadRuta, env: Env): Promise<ResultadoRuta> {
    if (route.proveedor === 'workers_ai') return invokeWorkersAI(route, reqPayload, env);
    return invokeOpenAICompatible(route, reqPayload, env);
  }

  async function handleAnalizar(request: Request, env: Env, authInfo: AuthOk, origin: string): Promise<Response> {
    const rl = await checkRateLimit(authInfo.uid, env);
    if (!rl.allowed) {
      return jsonResponse(
        { ok: false, errorCode: 'RATE_LIMITED' },
        429,
        origin,
        { 'Retry-After': String(rl.retryAfter), 'X-RateLimit-Remaining': String(rl.remainingDay) }
      );
    }

    let body: CuerpoAnalizar;
    try { body = await request.json<CuerpoAnalizar>(); } catch (_) {
      return jsonResponse({ ok: false, errorCode: 'INVALID_JSON_BODY' }, 400, origin);
    }

    const prompt = String((body && body.prompt) || '').trim();
    if (!prompt) return jsonResponse({ ok: false, errorCode: 'MISSING_PROMPT' }, 400, origin);
    if (prompt.length > 32000) return jsonResponse({ ok: false, errorCode: 'PROMPT_TOO_LONG' }, 400, origin);

    const systemPrompt = String(body.systemPrompt || '');
    if (systemPrompt.length > 16000) return jsonResponse({ ok: false, errorCode: 'PROMPT_TOO_LONG' }, 400, origin);

    const forceRefresh = Boolean(body.forceRefreshModels);
    if (forceRefresh) {
      disabled404Routes.clear();
      cooldown429Until.clear();
    }

    const imagen = body.imagen ? String(body.imagen).trim() : '';
    if (imagen && (imagen.length > 5_000_000 || !/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(imagen))) {
      return jsonResponse({ ok: false, errorCode: 'INVALID_IMAGE_DATA_URL' }, 400, origin);
    }
    const expectJson = body.expectJson !== false;
    const reqPayload: PayloadRuta = {
      especialista: String(body.especialista || 'vibraciones'),
      prompt,
      systemPrompt,
      imagen,
      temperatura: body.temperatura,
      maxTokens: body.maxTokens,
      tools: Array.isArray(body.tools) ? body.tools.slice(0, 40) : undefined,
      tool_choice: body.tool_choice,
      messages: imagen ? null : validarMensajesChat(body.messages),
      expectJson
    };

    const cascade = getConfiguredCascade(env).filter((r) => (imagen ? r.soportaVision === true : true));
    const [groqModels, orModels] = await Promise.all([
      fetchProviderModels('groq', env, forceRefresh),
      fetchProviderModels('openrouter', env, forceRefresh)
    ]);

    const attempts: IntentoRuta[] = [];
    const now = nowFn();
    const cooldownMs = Number(env.COOLDOWN_429_MS || 600000);

    for (const route of cascade) {
      if (disabled404Routes.has(route.id)) {
        attempts.push({ id: route.id, modelo: route.modelo, estado: '404_cached', latenciaMs: 0 });
        continue;
      }
      const cdUntil = cooldown429Until.get(route.id) || 0;
      if (cdUntil > now) {
        attempts.push({ id: route.id, modelo: route.modelo, estado: '429_cooldown', latenciaMs: 0 });
        continue;
      }
      if (route.proveedor === 'groq' && groqModels && !groqModels.has(route.modelo)) {
        attempts.push({ id: route.id, modelo: route.modelo, estado: 'skipped_not_in_models', latenciaMs: 0 });
        continue;
      }
      if (route.proveedor === 'openrouter' && orModels && !orModels.has(route.modelo)) {
        attempts.push({ id: route.id, modelo: route.modelo, estado: 'skipped_not_in_models', latenciaMs: 0 });
        continue;
      }

      const t0 = nowFn();
      try {
        const result = await executeRoute(route, reqPayload, env);
        const latenciaMs = Math.max(1, nowFn() - t0);

        if (result.mode === 'tool_calls') {
          return jsonResponse(
            { ok: true, mode: 'tool_calls', toolCalls: result.toolCalls, content: result.content, routeId: route.id, modelo: route.modelo, latenciaMs },
            200,
            origin,
            { 'X-RateLimit-Remaining': String(rl.remainingDay) }
          );
        }

        if (expectJson) {
          const jsonStr = extractJsonCandidate(result.content);
          if (!jsonStr) throw new Error('NO_VALID_JSON');
          const parsed = JSON.parse(jsonStr);
          return jsonResponse(
            {
              ok: true,
              mode: 'json',
              data: parsed,
              rawText: jsonStr,
              ...(authInfo.role === 'administrador' ? { routeId: route.id, modelo: route.modelo, latenciaMs } : {})
            },
            200,
            origin,
            { 'X-RateLimit-Remaining': String(rl.remainingDay) }
          );
        }

        return jsonResponse(
          {
            ok: true,
            mode: 'text',
            rawText: result.content,
            ...(authInfo.role === 'administrador' ? { routeId: route.id, modelo: route.modelo, latenciaMs } : {})
          },
          200,
          origin,
          { 'X-RateLimit-Remaining': String(rl.remainingDay) }
        );
      } catch (err) {
        const latenciaMs = Math.max(1, nowFn() - t0);
        const info = classifyErrorStatus(err as ErrorConEstado);
        if (info.httpStatus === 429) cooldown429Until.set(route.id, nowFn() + cooldownMs);
        else if (info.httpStatus === 404) disabled404Routes.add(route.id);
        attempts.push({ id: route.id, proveedor: route.proveedor, modelo: route.modelo, estado: info.estado, latenciaMs });
      }
    }

    return jsonResponse(
      { ok: false, errorCode: 'ALL_ROUTES_FAILED', ...(authInfo.role === 'administrador' ? { attempts } : {}) },
      502,
      origin,
      { 'X-RateLimit-Remaining': String(rl.remainingDay) }
    );
  }

  async function handleDiagnostico(request: Request, env: Env, authInfo: AuthOk, origin: string): Promise<Response> {
    if (authInfo.role !== 'administrador') {
      return jsonResponse({ ok: false, errorCode: 'ADMIN_ONLY' }, 403, origin);
    }

    let body: { includeVision?: boolean } = {};
    try { body = await request.json<{ includeVision?: boolean }>(); } catch (_) {}

    const includeVision = body.includeVision !== false;
    disabled404Routes.clear();
    const [groqModels, orModels] = await Promise.all([
      fetchProviderModels('groq', env, true),
      fetchProviderModels('openrouter', env, true)
    ]);

    const cascade = getConfiguredCascade(env);
    const results: Array<{ id: string; proveedor: string; modelo: string; soportaVision: boolean; estado: string; latenciaMs: number; detalle: string }> = [];

    for (const route of cascade) {
      if (route.proveedor === 'groq' && groqModels && !groqModels.has(route.modelo)) {
        results.push({ id: route.id, proveedor: route.proveedor, modelo: route.modelo, soportaVision: Boolean(route.soportaVision), estado: '404', latenciaMs: 0, detalle: 'Ausente en GET /models de Groq' });
        continue;
      }
      if (route.proveedor === 'openrouter' && orModels && !orModels.has(route.modelo)) {
        results.push({ id: route.id, proveedor: route.proveedor, modelo: route.modelo, soportaVision: Boolean(route.soportaVision), estado: '404', latenciaMs: 0, detalle: 'Ausente en GET /models de OpenRouter' });
        continue;
      }

      const t0 = nowFn();
      try {
        const out = await executeRoute(route, {
          especialista: 'vibraciones',
          systemPrompt: 'Responde exclusivamente con un objeto JSON válido: {"estado":"OK"}',
          prompt: route.soportaVision && includeVision ? 'Confirma lectura de imagen devolviendo {"estado":"OK"}.' : 'Responde únicamente {"estado":"OK"}.',
          imagen: route.soportaVision && includeVision ? TINY_TEST_PNG_DATA_URL : '',
          temperatura: 0,
          maxTokens: 120,
          expectJson: true
        }, env);
        const latenciaMs = Math.max(1, nowFn() - t0);
        const jsonStr = extractJsonCandidate(out.content);
        results.push({ id: route.id, proveedor: route.proveedor, modelo: route.modelo, soportaVision: Boolean(route.soportaVision), estado: jsonStr ? 'OK' : 'JSON_INVALIDO', latenciaMs, detalle: jsonStr ? 'Respuesta JSON válida' : 'Respondió sin JSON válido' });
      } catch (err) {
        const latenciaMs = Math.max(1, nowFn() - t0);
        const info = classifyErrorStatus(err as ErrorConEstado);
        results.push({ id: route.id, proveedor: route.proveedor, modelo: route.modelo, soportaVision: Boolean(route.soportaVision), estado: info.estado, latenciaMs, detalle: info.detalle });
      }
    }

    return jsonResponse({ ok: true, timestamp: nowFn(), rutas: results }, 200, origin);
  }

  function isReviewerRole(role: string): boolean {
    return role === 'administrador' || role === 'analista';
  }

  async function handleAutonomia(request: Request, env: Env, authInfo: AuthOk, origin: string): Promise<Response> {
    if (authInfo.role !== 'administrador') {
      return jsonResponse({ ok: false, errorCode: 'ADMIN_ONLY' }, 403, origin);
    }
    const body = await request.json<{ autonomiaActiva?: unknown }>().catch(() => null);
    if (!body || typeof body.autonomiaActiva !== 'boolean') {
      return jsonResponse({ ok: false, errorCode: 'INVALID_AUTONOMIA_PAYLOAD' }, 400, origin);
    }
    const payload: NodoConfigAutonomia = {
      autonomiaActiva: body.autonomiaActiva,
      actualizadoEn: { '.sv': 'timestamp' },
      actualizadoPor: authInfo.email || authInfo.uid,
      actualizadoPorUid: authInfo.uid
    };
    try {
      await rtdbRequest(env, 'configuracion_ia/pancha/autonomia', 'PATCH', payload);
      return jsonResponse({ ok: true, autonomiaActiva: body.autonomiaActiva }, 200, origin);
    } catch (err) {
      return jsonResponse({ ok: false, errorCode: (err as Error).message || 'RTDB_WRITE_FAILED' }, 502, origin);
    }
  }

  const NODOS_BLOQUEADOS_NIVEL3 = new Set([
    'usuarios',
    'roles',
    'solicitudes',
    'configuracion_ia',
    'moncon_control_sap_v1',
    'sap_ordenes_v2',
    'sap_huellas_v2',
    'moncon_alarmas_estado_v1',
    'alarmas_estado_v2',
    'moncon_auditoria_v1',
    'pancha_acciones',
    'pancha_propuestas',
    'pancha_metricas_autonomia_v1',
    'activos_criticos'
  ]);

  async function actualizarMetricaAutonomia(env: Env, tipoRaw: unknown, aprobado: boolean): Promise<void> {
    const tipo = sanitizeRtdbKey(tipoRaw || 'general');
    if (!tipo) return;
    const actual: NodoMetricaAutonomia | null = await rtdbRequest(env, `pancha_metricas_autonomia_v1/${tipo}`, 'GET').catch(() => null);
    const { metrica } = registrarResultadoDecision(actual || {}, aprobado);
    if (actual && actual.precisionTerreno) metrica.precisionTerreno = actual.precisionTerreno;
    await rtdbRequest(env, `pancha_metricas_autonomia_v1/${tipo}`, 'PUT', metrica);
  }

  async function handlePropuestaDecision(request: Request, env: Env, authInfo: AuthOk, origin: string, decision: 'APROBADA' | 'RECHAZADA'): Promise<Response> {
    if (!isReviewerRole(authInfo.role)) {
      return jsonResponse({ ok: false, errorCode: 'ROLE_FORBIDDEN' }, 403, origin);
    }
    const body = await request.json<{ id?: unknown; motivo?: unknown; horas?: unknown }>().catch(() => null);
    const id = sanitizeRtdbKey(body && body.id);
    if (!id) {
      return jsonResponse({ ok: false, errorCode: 'MISSING_PROPUESTA_ID' }, 400, origin);
    }
    try {
      const actual: NodoPropuesta | null = await rtdbRequest(env, `pancha_propuestas/${id}`, 'GET');
      if (!actual) {
        return jsonResponse({ ok: false, errorCode: 'PROPUESTA_NOT_FOUND' }, 404, origin);
      }
      if (actual.estado !== 'PENDIENTE') {
        return jsonResponse({ ok: false, errorCode: 'PROPUESTA_NOT_PENDIENTE', estadoActual: actual.estado }, 409, origin);
      }

      const actor = authInfo.email || authInfo.uid;
      if (decision === 'RECHAZADA') {
        const motivo = String((body && body.motivo) || '').trim().slice(0, 300);
        await rtdbRequest(env, `pancha_propuestas/${id}`, 'PATCH', {
          estado: 'RECHAZADA',
          rechazadoPor: actor,
          rechazadoPorUid: authInfo.uid,
          rechazadoEn: { '.sv': 'timestamp' },
          ...(motivo ? { motivoRechazo: motivo } : {})
        });
        await actualizarMetricaAutonomia(env, actual.tipo, false).catch(() => null);
        return jsonResponse({ ok: true, id, estado: 'RECHAZADA' }, 200, origin);
      }

      // Nivel 3 real: si la propuesta define nodoDestino seguro y payload `despues`, aplica el cambio atómicamente guardando `estadoAnterior`
      let rutaDestino = actual.rutaDestino || `pancha_propuestas/${id}`;
      let estadoAnterior: unknown;
      let aplicadaEnProduccion = false;

      if (actual.nodoDestino && actual.despues !== undefined) {
        if (ACCIONES_PROHIBIDAS_AUTO.has(actual.tipo)) {
          return jsonResponse({ ok: false, errorCode: 'PROPUESTA_PROHIBIDA' }, 403, origin);
        }
        const partes = String(actual.nodoDestino).replace(/^\/+/, '').split('/');
        const rootNode = sanitizeRtdbKey(partes[0]);
        if (!rootNode || NODOS_BLOQUEADOS_NIVEL3.has(rootNode)) {
          return jsonResponse({ ok: false, errorCode: 'NODO_BLOQUEADO' }, 403, origin);
        }
        const cfgAuto = await rtdbRequest(env, 'configuracion_ia/pancha/autonomia', 'GET').catch(() => null);
        if (cfgAuto && cfgAuto.autonomiaActiva === false) {
          return jsonResponse({ ok: false, errorCode: 'AUTONOMIA_PAUSADA' }, 403, origin);
        }
        const targetKey = sanitizeRtdbKey(partes[1] || actual.claveDestino || `${actual.mh || 'REG'}_${id}`);
        rutaDestino = `${rootNode}/${targetKey}`;
        estadoAnterior = await rtdbRequest(env, rutaDestino, 'GET').catch(() => null);
        await rtdbRequest(env, rutaDestino, 'PUT', actual.despues);
        aplicadaEnProduccion = true;
      }

      const accionId = sanitizeRtdbKey(`acc_${id}_${nowFn()}`);
      const accionRecord: NodoAccion = {
        id: accionId,
        propuestaId: id,
        mh: actual.mh || '',
        tipo: actual.tipo || 'propuesta',
        rutaDestino,
        ...(aplicadaEnProduccion ? { estadoAnterior: estadoAnterior ?? null, aplicadaEnProduccion: true } : {}),
        aprobadoPor: actor,
        aprobadoPorUid: authInfo.uid,
        timestamp: { '.sv': 'timestamp' },
        estado: 'APLICADA'
      };

      await rtdbRequest(env, `pancha_propuestas/${id}`, 'PATCH', {
        estado: 'APROBADA',
        aprobadoPor: actor,
        aprobadoPorUid: authInfo.uid,
        aprobadoEn: { '.sv': 'timestamp' },
        accionId
      });
      await rtdbRequest(env, `pancha_acciones/${accionId}`, 'PUT', accionRecord);
      await actualizarMetricaAutonomia(env, actual.tipo, true).catch(() => null);
      return jsonResponse({ ok: true, id, estado: 'APROBADA', accionId, rutaDestino, aplicadaEnProduccion }, 200, origin);
    } catch (err) {
      return jsonResponse({ ok: false, errorCode: (err as Error).message || 'RTDB_WRITE_FAILED' }, 502, origin);
    }
  }

  async function handleAccionDeshacer(request: Request, env: Env, authInfo: AuthOk, origin: string): Promise<Response> {
    if (!isReviewerRole(authInfo.role)) {
      return jsonResponse({ ok: false, errorCode: 'ROLE_FORBIDDEN' }, 403, origin);
    }
    const body = await request.json<{ id?: unknown; motivo?: unknown; horas?: unknown }>().catch(() => null);
    const id = sanitizeRtdbKey(body && body.id);
    if (!id) {
      return jsonResponse({ ok: false, errorCode: 'MISSING_ACCION_ID' }, 400, origin);
    }
    try {
      const accion: NodoAccion | null = await rtdbRequest(env, `pancha_acciones/${id}`, 'GET');
      if (!accion) {
        return jsonResponse({ ok: false, errorCode: 'ACCION_NOT_FOUND' }, 404, origin);
      }
      if (accion.estado !== 'APLICADA') {
        return jsonResponse({ ok: false, errorCode: 'ACCION_NOT_APLICADA', estadoActual: accion.estado }, 409, origin);
      }
      const actor = authInfo.email || authInfo.uid;
      if (accion.rutaDestino && accion.estadoAnterior !== undefined && !String(accion.rutaDestino).startsWith('pancha_propuestas/')) {
        await rtdbRequest(env, accion.rutaDestino, 'PUT', accion.estadoAnterior);
      }
      if (accion.propuestaId) {
        await rtdbRequest(env, `pancha_propuestas/${sanitizeRtdbKey(accion.propuestaId)}`, 'PATCH', {
          estado: 'DESHECHA',
          deshechoPor: actor,
          deshechoPorUid: authInfo.uid,
          deshechoEn: { '.sv': 'timestamp' }
        });
      }
      await rtdbRequest(env, `pancha_acciones/${id}`, 'PATCH', {
        estado: 'DESHECHA',
        deshechoPor: actor,
        deshechoPorUid: authInfo.uid,
        deshechoEn: { '.sv': 'timestamp' }
      });
      await actualizarMetricaAutonomia(env, accion.tipo, false).catch(() => null);
      return jsonResponse({ ok: true, id, estado: 'DESHECHA' }, 200, origin);
    } catch (err) {
      return jsonResponse({ ok: false, errorCode: (err as Error).message || 'RTDB_WRITE_FAILED' }, 502, origin);
    }
  }

  async function handleAlarmaEstado(request: Request, env: Env, authInfo: AuthOk, origin: string, action: 'SUPRIMIR' | 'RECONOCER'): Promise<Response> {
    if (!isReviewerRole(authInfo.role)) {
      return jsonResponse({ ok: false, errorCode: 'ROLE_FORBIDDEN' }, 403, origin);
    }
    const body = await request.json<{ id?: unknown; motivo?: unknown; horas?: unknown }>().catch(() => null);
    const id = sanitizeRtdbKey(body && body.id);
    if (!id) {
      return jsonResponse({ ok: false, errorCode: 'MISSING_ALARMA_ID' }, 400, origin);
    }
    const actor = authInfo.email || authInfo.uid;
    try {
      if (action === 'SUPRIMIR') {
        const motivo = String((body && body.motivo) || '').trim().slice(0, 300);
        const horas = Math.max(1, Math.min(168, Number((body && body.horas) || 24)));
        if (!motivo) {
          return jsonResponse({ ok: false, errorCode: 'MISSING_MOTIVO_SUPRESION' }, 400, origin);
        }
        const suprimidaHasta = nowFn() + horas * 3600 * 1000;
        await rtdbRequest(env, `alarmas_estado_v2/${id}`, 'PATCH', {
          estado: 'SUPRIMIDA',
          motivoSupresion: motivo,
          suprimidaHasta,
          suprimidaPor: actor,
          suprimidaPorUid: authInfo.uid,
          suprimidaEn: { '.sv': 'timestamp' }
        } satisfies ParcheAlarmaEstado);
        return jsonResponse({ ok: true, id, estado: 'SUPRIMIDA', suprimidaHasta }, 200, origin);
      }

      await rtdbRequest(env, `alarmas_estado_v2/${id}`, 'PATCH', {
        estado: 'ACTIVA_REC',
        reconocidaPor: actor,
        reconocidaPorUid: authInfo.uid,
        reconocidaEn: { '.sv': 'timestamp' }
      } satisfies ParcheAlarmaEstado);
      return jsonResponse({ ok: true, id, estado: 'ACTIVA_REC' }, 200, origin);
    } catch (err) {
      return jsonResponse({ ok: false, errorCode: (err as Error).message || 'RTDB_WRITE_FAILED' }, 502, origin);
    }
  }

  function storeServicio(env: Env): StoreRtdb {
    return {
      read: (p) => rtdbRequest(env, p, 'GET').catch(() => null),
      write: (p, val) => rtdbRequest(env, p, 'PUT', val),
      queryByChild: (p, child, value) => rtdbRequest(env, p, 'GET', undefined, {
        orderBy: JSON.stringify(child),
        equalTo: JSON.stringify(value)
      }).catch(() => null),
      queryRange: (p, { orderBy, startAt, limitToLast } = {}) => rtdbRequest(env, p, 'GET', undefined, {
        orderBy: orderBy ? JSON.stringify(orderBy) : undefined,
        startAt: startAt !== undefined ? JSON.stringify(startAt) : undefined,
        limitToLast: limitToLast !== undefined ? String(limitToLast) : undefined
      }).catch(() => null)
    };
  }

  // KPI del portal (cron): recalcula kpis_portal_v1 con las MISMAS funciones que
  // el portal y los módulos (equipos-maestro.contarEquipos y kpis-compartidos-core)
  // y lo escribe con PATCH por rtdbRequest, igual que la ronda, las alarmas y
  // pancha_resumen_diario (token de getFirebaseServiceAccessToken; sin cuenta de
  // servicio solo el emulador en DEV_MODE). Si una lectura o la escritura falla,
  // lanza: la cron lo registra y sigue con la ronda.
  // No escribe fallasEvitadas/horasEvitadas: el portal las calcula leyendo los
  // hallazgos con calcularRoiFallasEvitadas (fallasEvitadasPortal, ventana de
  // 365 días en hora local), igual que Confiabilidad, y ese valor manda sobre el
  // del nodo. Ese filtro vive en portal-moncon-pro.js (módulo del navegador con el
  // SDK de Firebase) y copiarlo aquí abriría una segunda regla; el PATCH deja
  // intacto lo que el nodo ya tenga en esos campos.
  async function recalcularKpisPortal(env: Env, { ahora = new Date(nowFn()) }: { ahora?: Date } = {}): Promise<NodoKpisPortal> {
    const leerEstricto = (p: string): Promise<any> => rtdbRequest(env, p, 'GET');
    const storeLectura: StoreLectura = {
      read: (n) => rtdbRequest(env, n, 'GET').catch(() => null),
      queryRange: (n, { orderBy, startAt, limitToLast } = {}) => rtdbRequest(env, n, 'GET', undefined, {
        orderBy: orderBy ? JSON.stringify(orderBy) : undefined,
        startAt: startAt !== undefined ? JSON.stringify(startAt) : undefined,
        limitToLast: limitToLast !== undefined ? String(limitToLast) : undefined
      }).catch(() => null)
    };
    // activos y hallazgos son obligatorios: si no se pueden leer no se escribe un 0.
    const [activosCriticos, hallazgos, fuentesCiclos] = await Promise.all([
      leerEstricto('activos_criticos'),
      leerEstricto('moncon_hallazgos_v4'),
      leerFuentesCiclos(storeLectura, { ahoraMs: ahora.getTime() })
    ]);
    const fuentes = { activosCriticos: activosCriticos || {}, hallazgos: hallazgos || {} };
    const activosInfo = contarEquipos(fuentes, { universo: 'activos_criticos' });
    const criticosInfo = contarEquipos(fuentes, { universo: 'activos_criticos', criticidad: 'CRITICO' });
    const alertaInfo = contarEquipos(fuentes, { universo: 'activos_criticos', criticidad: 'ALERTA' });
    const hallRegs = contarEquipos(fuentes, { universo: 'hallazgos_activos_registros' });
    const hallEqs = Number(hallRegs.equiposUnicos || 0);
    const ciclo = calcularFueraDeCiclo(fuentesCiclos);
    const dyn = calcularDynamox(fuentesCiclos.dynamoxRaw, { ahora });
    const payload: NodoKpisPortal = {
      calculadoEn: ahora.toISOString(),
      criticosActivos: { valor: criticosInfo.total, enAlerta: alertaInfo.total, universo: 'activos_criticos', universoTotal: activosInfo.total, etiqueta: activosInfo.textoKpi },
      hallazgosActivos: { valor: hallRegs.total, equiposUnicos: hallEqs, universo: 'hallazgos_activos_registros', etiqueta: `${hallEqs} equipos con hallazgo activo` },
      equiposCiclo: {
        valor: ciclo.totalUniverso,
        dentroCiclo: ciclo.enCiclo,
        fueraCiclo: ciclo.totalFueraDeCiclo,
        sinMedicion: ciclo.sinMedicion,
        fueraLinea: ciclo.fueraLinea,
        porcentaje: ciclo.totalUniverso ? Math.round((ciclo.enCiclo / ciclo.totalUniverso) * 100) : 0,
        universo: 'ruta_ciclo',
        regla: 'ciclos-indice',
        fechaReferencia: ciclo.fechaReferencia,
        etiqueta: `${ciclo.totalUniverso} en ruta de ciclo (universo Ciclos)`
      },
      dynamox: dyn
    };
    await rtdbRequest(env, 'kpis_portal_v1', 'PATCH', payload);
    return payload;
  }

  // Ronda programada (cron): ciclo autónomo + brief de turno + aviso + memoria.
  async function rondaProgramada(env: Env, { ahora = new Date(nowFn()), forzar = false }: { ahora?: Date; forzar?: boolean } = {}): Promise<ResultadoRonda> {
    const memorizar = async ({ especialista, resumen }: EntradaMemoria) => {
      if (!env.PANCHA_AGENT || typeof env.PANCHA_AGENT.idFromName !== 'function') return null;
      const stub = env.PANCHA_AGENT.get(env.PANCHA_AGENT.idFromName('PLANTA'));
      return stub.fetch('https://pancha-agent/memorizar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ especialista, resumen, now: nowFn() })
      });
    };
    return ejecutarRondaProgramada({
      store: storeServicio(env),
      ahora,
      forzar,
      notificar: (msg: AvisoNtfy) => enviarAvisoNtfy(env, msg),
      memorizar
    });
  }

  async function fetchHandler(request: Request, env: Env = {}): Promise<Response> {
    const url = new URL(request.url);
    const origin = resolveAllowedOrigin(request, env);

    if (request.method === 'OPTIONS') {
      if (!origin) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (request.headers.get('Origin') && !origin) {
      return jsonResponse({ ok: false, errorCode: 'CORS_FORBIDDEN' }, 403, '');
    }
    if (request.method === 'GET' && url.pathname === '/api/pancha/health') {
      return jsonResponse({ ok: true, worker: 'moncon-pancha-proxy', routesCount: getConfiguredCascade(env).length, mcpTools: CATALOGO_HERRAMIENTAS_MCP.length, timestamp: nowFn() }, 200, origin);
    }
    if (request.method === 'POST' && url.pathname === '/api/pancha/mcp') {
      const authInfo = await verifyFirebaseAuth(request, env);
      if (!authInfo.ok) return jsonResponse({ ok: false, errorCode: authInfo.error }, authInfo.status, origin);
      const body = await request.json<{ jsonrpc?: string; id?: unknown; method?: string; params?: { name?: unknown; arguments?: ArgsHerramienta } }>().catch((): { id?: unknown; method?: string; params?: { name?: unknown; arguments?: ArgsHerramienta } } => ({}));
      if (body.method === 'tools/list') {
        return jsonResponse({ jsonrpc: '2.0', id: body.id ?? 1, result: { tools: CATALOGO_HERRAMIENTAS_MCP } }, 200, origin);
      }
      if (body.method === 'tools/call') {
        const rl = await checkRateLimit(authInfo.uid, env);
        if (!rl.allowed) return jsonResponse({ ok: false, errorCode: 'RATE_LIMITED' }, 429, origin, { 'Retry-After': String(rl.retryAfter) });
        const params = body.params || {};
        const toolName = String(params.name || '').trim();
        const args = params.arguments || {};
        const store: StoreRtdb = {
          read: (p) => rtdbRequest(env, p, 'GET').catch(() => null),
          write: (p, val) => rtdbRequest(env, p, 'PUT', val),
          queryByChild: (p, child, value) => rtdbRequest(env, p, 'GET', undefined, {
            orderBy: JSON.stringify(child),
            equalTo: JSON.stringify(value)
          }).catch(() => null),
          queryRange: (p, { orderBy, startAt, limitToLast } = {}) => rtdbRequest(env, p, 'GET', undefined, {
            orderBy: orderBy ? JSON.stringify(orderBy) : undefined,
            startAt: startAt !== undefined ? JSON.stringify(startAt) : undefined,
            limitToLast: limitToLast !== undefined ? String(limitToLast) : undefined
          }).catch(() => null)
        };
        const cfgAuto: NodoConfigAutonomia | null = await store.read('configuracion_ia/pancha/autonomia');
        const cfgMatrix: NodoMatrizAutonomia | null = await store.read('configuracion_ia/pancha/autonomiaConfig');
        const autonomiaActiva = cfgAuto && typeof cfgAuto.autonomiaActiva === 'boolean' ? cfgAuto.autonomiaActiva : true;
        const roleMatrix: MatrizRol = (cfgMatrix && cfgMatrix[authInfo.role]) || {};
        const nivelMaximo = Number.isFinite(Number(roleMatrix[toolName]))
          ? Number(roleMatrix[toolName])
          : (authInfo.role === 'usuario' ? 0 : 2);
        const res = await ejecutarHerramientaMcp(toolName, args, {
          store,
          autonomiaActiva,
          nivelMaximo,
          solicitante: authInfo.email || authInfo.uid
        });
        if (!res.ok) {
          return jsonResponse({ jsonrpc: '2.0', id: body.id ?? 1, error: { code: -32001, message: res.error } }, 403, origin);
        }
        return jsonResponse({ jsonrpc: '2.0', id: body.id ?? 1, result: res }, 200, origin);
      }
      return jsonResponse({ jsonrpc: '2.0', id: body.id ?? 1, error: { code: -32601, message: 'Method not supported' } }, 400, origin);
    }
    if (request.method === 'POST' && url.pathname === '/api/pancha/agente') {
      const authInfo = await verifyFirebaseAuth(request, env);
      if (!authInfo.ok) return jsonResponse({ ok: false, errorCode: authInfo.error }, authInfo.status, origin);
      const rl = await checkRateLimit(authInfo.uid, env);
      if (!rl.allowed) return jsonResponse({ ok: false, errorCode: 'RATE_LIMITED' }, 429, origin);
      const body = await request.json<CuerpoAgente>().catch((): CuerpoAgente => ({}));
      const store: StoreRtdb = {
        read: (p) => rtdbRequest(env, p, 'GET').catch(() => null),
        write: (p, val) => rtdbRequest(env, p, 'PUT', val),
        queryByChild: (p, child, value) => rtdbRequest(env, p, 'GET', undefined, {
          orderBy: JSON.stringify(child),
          equalTo: JSON.stringify(value)
        }).catch(() => null),
        queryRange: (p, { orderBy, startAt, limitToLast } = {}) => rtdbRequest(env, p, 'GET', undefined, {
          orderBy: orderBy ? JSON.stringify(orderBy) : undefined,
          startAt: startAt !== undefined ? JSON.stringify(startAt) : undefined,
          limitToLast: limitToLast !== undefined ? String(limitToLast) : undefined
        }).catch(() => null)
      };
      const directo = await responderPreguntaCifraDirecta(body.prompt, store, ejecutarHerramientaMcp);
      if (directo) {
        return jsonResponse({ ok: true, ...directo }, 200, origin, { 'X-RateLimit-Remaining': String(rl.remainingDay) });
      }
      const [cfgAuto, cfgMatrix]: [NodoConfigAutonomia | null, NodoMatrizAutonomia | null] = await Promise.all([
        store.read('configuracion_ia/pancha/autonomia'),
        store.read('configuracion_ia/pancha/autonomiaConfig')
      ]);
      const autonomiaActiva = cfgAuto && typeof cfgAuto.autonomiaActiva === 'boolean' ? cfgAuto.autonomiaActiva : true;
      const roleMatrix = (cfgMatrix && cfgMatrix[authInfo.role]) || null;
      // `out` ya trae ok: true; la respuesta lo repite delante (mismo resultado).
      const out: Omit<SalidaFlujoAgente, 'ok'> & { ok?: true } = await ejecutarFlujoAgente({
        prompt: String(body.prompt || ''),
        modulo: String(body.modulo || ''),
        mh: String(body.mh || ''),
        semanaPms: String(body.semanaPms || ''),
        autonomiaActiva,
        nivelMaximo: authInfo.role === 'usuario' ? 0 : 2,
        autonomiaConfig: roleMatrix,
        solicitante: authInfo.email || authInfo.uid,
        historial: validarHistorial(body.historial),
        store
      });
      if (env.PANCHA_AGENT && typeof env.PANCHA_AGENT.idFromName === 'function') {
        try {
          const stub = env.PANCHA_AGENT.get(env.PANCHA_AGENT.idFromName(String(body.mh || 'PLANTA').toUpperCase()));
          await stub.fetch('https://pancha-agent/memorizar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ especialista: out.especialista, resumen: (out.observaciones || []).join(' | '), now: nowFn() })
          });
        } catch (_) {}
      }
      return jsonResponse({ ok: true, ...out }, 200, origin, { 'X-RateLimit-Remaining': String(rl.remainingDay) });
    }
    if (request.method === 'POST' && url.pathname === '/api/pancha/autonomia') {
      const authInfo = await verifyFirebaseAuth(request, env);
      if (!authInfo.ok) return jsonResponse({ ok: false, errorCode: authInfo.error }, authInfo.status, origin);
      return handleAutonomia(request, env, authInfo, origin);
    }
    if (request.method === 'POST' && url.pathname === '/api/pancha/autonomia/nivel') {
      const authInfo = await verifyFirebaseAuth(request, env);
      if (!authInfo.ok) return jsonResponse({ ok: false, errorCode: authInfo.error }, authInfo.status, origin);
      if (authInfo.role !== 'administrador') {
        return jsonResponse({ ok: false, errorCode: 'ADMIN_ONLY' }, 403, origin);
      }
      const body = await request.json<{ tipo?: unknown; nivel?: unknown }>().catch(() => null);
      const tipo = sanitizeRtdbKey(body && body.tipo);
      const nivel = Number(body && body.nivel);
      if (!tipo || ![2, 3, 4].includes(nivel)) {
        return jsonResponse({ ok: false, errorCode: 'INVALID_NIVEL_PAYLOAD' }, 400, origin);
      }
      const actual: NodoMetricaAutonomia = (await rtdbRequest(env, `pancha_metricas_autonomia_v1/${tipo}`, 'GET').catch(() => null)) || {};
      const next: NodoMetricaAutonomia = {
        ...actual,
        nivelActual: nivel,
        propuestaSubidaNivel: false,
        actualizadoPor: authInfo.email || authInfo.uid,
        actualizadoEn: { '.sv': 'timestamp' }
      };
      await rtdbRequest(env, `pancha_metricas_autonomia_v1/${tipo}`, 'PUT', next);
      return jsonResponse({ ok: true, tipo, nivelActual: nivel }, 200, origin);
    }
    if (request.method === 'POST' && url.pathname === '/api/pancha/propuestas/aprobar') {
      const authInfo = await verifyFirebaseAuth(request, env);
      if (!authInfo.ok) return jsonResponse({ ok: false, errorCode: authInfo.error }, authInfo.status, origin);
      return handlePropuestaDecision(request, env, authInfo, origin, 'APROBADA');
    }
    if (request.method === 'POST' && url.pathname === '/api/pancha/propuestas/rechazar') {
      const authInfo = await verifyFirebaseAuth(request, env);
      if (!authInfo.ok) return jsonResponse({ ok: false, errorCode: authInfo.error }, authInfo.status, origin);
      return handlePropuestaDecision(request, env, authInfo, origin, 'RECHAZADA');
    }
    if (request.method === 'POST' && url.pathname === '/api/pancha/acciones/deshacer') {
      const authInfo = await verifyFirebaseAuth(request, env);
      if (!authInfo.ok) return jsonResponse({ ok: false, errorCode: authInfo.error }, authInfo.status, origin);
      return handleAccionDeshacer(request, env, authInfo, origin);
    }
    if (request.method === 'POST' && url.pathname === '/api/pancha/alarmas/reconocer') {
      const authInfo = await verifyFirebaseAuth(request, env);
      if (!authInfo.ok) return jsonResponse({ ok: false, errorCode: authInfo.error }, authInfo.status, origin);
      return handleAlarmaEstado(request, env, authInfo, origin, 'RECONOCER');
    }
    if (request.method === 'POST' && url.pathname === '/api/pancha/alarmas/suprimir') {
      const authInfo = await verifyFirebaseAuth(request, env);
      if (!authInfo.ok) return jsonResponse({ ok: false, errorCode: authInfo.error }, authInfo.status, origin);
      return handleAlarmaEstado(request, env, authInfo, origin, 'SUPRIMIR');
    }
    if (request.method === 'POST' && url.pathname === '/api/pancha/feedback') {
      const authInfo = await verifyFirebaseAuth(request, env);
      if (!authInfo.ok) return jsonResponse({ ok: false, errorCode: authInfo.error }, authInfo.status, origin);
      if (!isReviewerRole(authInfo.role)) return jsonResponse({ ok: false, errorCode: 'ROLE_FORBIDDEN' }, 403, origin);
      const rl = await checkRateLimit(authInfo.uid, env);
      if (!rl.allowed) return jsonResponse({ ok: false, errorCode: 'RATE_LIMITED' }, 429, origin, { 'Retry-After': String(rl.retryAfter) });
      const body = await request.json<CuerpoFeedback>().catch((): CuerpoFeedback => ({}));
      const tipo = sanitizeRtdbKey(body.tipo || 'general');
      const voto = String(body.voto || '').toLowerCase(); // 'util' | 'no_util' | 'corregir'
      const mh = sanitizeRtdbKey(body.mh || '').toUpperCase();
      const correccion = String(body.correccion || '').trim().slice(0, 400);
      const resultadoRaw = String(body.resultadoIntervencion || '').trim().toLowerCase();
      const RESULTADOS_VALIDOS = new Set(['confirmada', 'falsa_alarma', 'otro_modo_falla']);
      const resultadoIntervencion = RESULTADOS_VALIDOS.has(resultadoRaw) ? resultadoRaw : '';
      const faenaId = sanitizeRtdbKey(body.faenaId || 'mlc').toLowerCase() || 'mlc';
      const accionId = sanitizeRtdbKey(body.accionId || body.propuestaId || '');
      const modoFallaReal = String(body.modoFallaReal || '').trim().slice(0, 200);

      const metricaActual: NodoMetricaAutonomia | null = await rtdbRequest(env, `pancha_metricas_autonomia_v1/${tipo}`, 'GET').catch(() => null);
      const esAcierto = resultadoIntervencion ? resultadoIntervencion === 'confirmada' : voto === 'util';
      const { metrica, evaluacion } = registrarResultadoDecision(metricaActual || {}, esAcierto);

      if (resultadoIntervencion) {
        const prevPt: Partial<NonNullable<NodoMetricaAutonomia['precisionTerreno']>> = (metricaActual && metricaActual.precisionTerreno) || {};
        const confirmadas = Number(prevPt.confirmadas || 0) + (resultadoIntervencion === 'confirmada' ? 1 : 0);
        const falsasAlarmas = Number(prevPt.falsasAlarmas || 0) + (resultadoIntervencion === 'falsa_alarma' ? 1 : 0);
        const otroModoFalla = Number(prevPt.otroModoFalla || 0) + (resultadoIntervencion === 'otro_modo_falla' ? 1 : 0);
        const total = confirmadas + falsasAlarmas + otroModoFalla;
        metrica.precisionTerreno = {
          total,
          confirmadas,
          falsasAlarmas,
          otroModoFalla,
          tasaAciertoPct: total > 0 ? Number(((confirmadas / total) * 100).toFixed(1)) : 0
        };
      } else if (metricaActual && metricaActual.precisionTerreno) {
        metrica.precisionTerreno = metricaActual.precisionTerreno;
      }

      await rtdbRequest(env, `pancha_metricas_autonomia_v1/${tipo}`, 'PUT', metrica);
      if (mh && (correccion || resultadoIntervencion)) {
        const memId = sanitizeRtdbKey(`fb_${nowFn()}`);
        await rtdbRequest(env, `pancha_memoria/${mh}/${memId}`, 'PUT', {
          tipo: resultadoIntervencion ? 'post_intervencion' as const : 'correccion' as const,
          voto: voto || (esAcierto ? 'util' : 'no_util'),
          resultadoIntervencion: resultadoIntervencion || null,
          modoFallaReal: modoFallaReal || null,
          faenaId,
          accionId: accionId || null,
          correccion,
          autor: authInfo.email || authInfo.uid,
          cuando: { '.sv': 'timestamp' }
        } satisfies NodoMemoriaFeedback);
      }
      return jsonResponse({ ok: true, metrica, evaluacion, resultadoIntervencion: resultadoIntervencion || null }, 200, origin);
    }
    if (request.method === 'POST' && url.pathname === '/api/pancha/ciclo-autonomo') {
      const authInfo = await verifyFirebaseAuth(request, env);
      if (!authInfo.ok) return jsonResponse({ ok: false, errorCode: authInfo.error }, authInfo.status, origin);
      if (!isReviewerRole(authInfo.role)) return jsonResponse({ ok: false, errorCode: 'ROLE_FORBIDDEN' }, 403, origin);
      const store: StoreRtdb = {
        read: (p) => rtdbRequest(env, p, 'GET').catch(() => null),
        write: (p, val) => rtdbRequest(env, p, 'PUT', val),
        queryByChild: (p, child, value) => rtdbRequest(env, p, 'GET', undefined, {
          orderBy: JSON.stringify(child),
          equalTo: JSON.stringify(value)
        }).catch(() => null),
        queryRange: (p, { orderBy, startAt, limitToLast } = {}) => rtdbRequest(env, p, 'GET', undefined, {
          orderBy: orderBy ? JSON.stringify(orderBy) : undefined,
          startAt: startAt !== undefined ? JSON.stringify(startAt) : undefined,
          limitToLast: limitToLast !== undefined ? String(limitToLast) : undefined
        }).catch(() => null)
      };
      // BUG conservado a propósito (migración a TS sin cambiar comportamiento):
      // en esta ruta no existen `body` ni `rl`, así que /ciclo-autonomo lanza
      // ReferenceError antes de correr el ciclo. Ningún cliente la usa; la cron
      // corre el ciclo por ejecutarRondaProgramada. Arreglarlo es decisión del dueño.
      // @ts-expect-error -- `body` no está definido en esta ruta (ver arriba)
      const directo = await responderPreguntaCifraDirecta(body.prompt, store, ejecutarHerramientaMcp);
      if (directo) {
        // @ts-expect-error -- `rl` no está definido en esta ruta (ver arriba)
        return jsonResponse({ ok: true, ...directo }, 200, origin, { 'X-RateLimit-Remaining': String(rl.remainingDay) });
      }
      const fechaHoyISO = new Date(nowFn() - 3 * 3600 * 1000).toISOString().slice(0, 10);
      const [cfgAuto, cfgMatrix, activos, predictivos, hallazgos, resumenPrevio]: [NodoConfigAutonomia | null, NodoMatrizAutonomia | null, any, any, any, Partial<NodoResumenDiario> | null] = await Promise.all([
        store.read('configuracion_ia/pancha/autonomia'),
        store.read('configuracion_ia/pancha/autonomiaConfig'),
        store.read('activos_criticos'),
        store.read('resultados_predictivos_v1'),
        store.read('moncon_hallazgos_v4'),
        store.read(`pancha_resumen_diario/${fechaHoyISO}`)
      ]);
      const autonomiaActiva = cfgAuto && typeof cfgAuto.autonomiaActiva === 'boolean' ? cfgAuto.autonomiaActiva : true;
      const autonomiaConfig = (cfgMatrix && (cfgMatrix.administrador || cfgMatrix.analista)) || null;
      const accionesHoy = Number((resumenPrevio && resumenPrevio.accionesHoy) || 0);
      const out = await ejecutarCicloAutonomo({
        autonomiaActiva,
        autonomiaConfig,
        accionesHoy,
        fechaHoyISO,
        activos: activos || {},
        predictivos: predictivos || {},
        hallazgos: hallazgos || {},
        store,
        notificarNtfy: (msg) => enviarAvisoNtfy(env, msg)
      });
      if (out.ok && out.resumen) {
        await store.write(`pancha_resumen_diario/${fechaHoyISO}`, {
          ...out.resumen,
          accionesHoy: accionesHoy + out.decisiones.length
        }).catch(() => null);
      }
      return jsonResponse(out, 200, origin);
    }
    if (request.method === 'POST' && url.pathname === '/api/pancha/ronda') {
      // Ronda de turno a pedido (para probar sin esperar la cron).
      const authInfo = await verifyFirebaseAuth(request, env);
      if (!authInfo.ok) return jsonResponse({ ok: false, errorCode: authInfo.error }, authInfo.status, origin);
      if (!isReviewerRole(authInfo.role)) return jsonResponse({ ok: false, errorCode: 'ROLE_FORBIDDEN' }, 403, origin);
      const rl = await checkRateLimit(authInfo.uid, env);
      if (!rl.allowed) return jsonResponse({ ok: false, errorCode: 'RATE_LIMITED' }, 429, origin, { 'Retry-After': String(rl.retryAfter) });
      const res = await rondaProgramada(env, { forzar: true });
      return jsonResponse(res, res.ok ? 200 : 503, origin);
    }
    if (request.method === 'POST' && url.pathname === '/api/pancha/stream') {
      const authInfo = await verifyFirebaseAuth(request, env);
      if (!authInfo.ok) return jsonResponse({ ok: false, errorCode: authInfo.error }, authInfo.status, origin);
      const rl = await checkRateLimit(authInfo.uid, env);
      if (!rl.allowed) return jsonResponse({ ok: false, errorCode: 'RATE_LIMITED' }, 429, origin);
      const body = await request.json<CuerpoStream>().catch((): CuerpoStream => ({}));
      const hechos = calcularHechosNormativos((body.mediciones || {}) as EntradaNormas);
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          const send = (ev: string, data: unknown) => controller.enqueue(encoder.encode(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`));
          send('hechos', { hechos, timestamp: nowFn() });
          try {
            const reqPayload: PayloadRuta = {
              especialista: body.especialista || 'vibraciones',
              equipo: body.equipo || '',
              prompt: body.prompt || '',
              imagen: body.imagen || '',
              mediciones: body.mediciones || {},
              hechosFijos: hechos
            };
            // BUG conservado a propósito: runCascade no existe en el Worker, así que
            // /stream siempre termina con el evento `error` (ReferenceError) después de
            // enviar `hechos`. Ningún cliente usa /stream. Arreglarlo es decisión del dueño.
            // @ts-expect-error -- runCascade no está definido (ver arriba)
            const res = await runCascade(env, reqPayload);
            send('done', { ok: true, ...res, hechos });
          } catch (err) {
            send('error', { ok: false, error: err && (err as Error).message ? (err as Error).message : 'STREAM_ERROR' });
          } finally {
            controller.close();
          }
        }
      });
      return new Response(stream, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
          ...corsHeaders(origin)
        }
      });
    }
    if (request.method === 'POST' && (url.pathname === '/api/pancha/analizar' || url.pathname === '/api/pancha/diagnostico')) {
      const authInfo = await verifyFirebaseAuth(request, env);
      if (!authInfo.ok) return jsonResponse({ ok: false, errorCode: authInfo.error }, authInfo.status, origin);
      if (url.pathname === '/api/pancha/diagnostico') return handleDiagnostico(request, env, authInfo, origin);
      return handleAnalizar(request, env, authInfo, origin);
    }

    return jsonResponse({ ok: false, errorCode: 'NOT_FOUND' }, 404, origin);
  }
  fetchHandler.rondaProgramada = rondaProgramada;
  fetchHandler.recalcularKpisPortal = recalcularKpisPortal;
  return fetchHandler;
}

export class RateLimiterDO {
  declare ctx: DurableObjectState;
  declare env: Env;

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
    this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS rate_limits (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          minute_window INTEGER NOT NULL,
          minute_count INTEGER NOT NULL,
          day_key TEXT NOT NULL,
          day_count INTEGER NOT NULL
        )
      `);
    });
  }

  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), { status: 405 });
    }
    const { perMin = 12, perDay = 120, now = Date.now() } = await request.json<{ perMin?: number; perDay?: number; now?: number }>().catch((): { perMin?: number; perDay?: number; now?: number } => ({}));
    const minuteWindow = Math.floor(now / 60000);
    const dayKey = new Date(now).toISOString().slice(0, 10);

    const rows = this.ctx.storage.sql.exec('SELECT minute_window, minute_count, day_key, day_count FROM rate_limits WHERE id = 1').toArray();
    let curMinWin = minuteWindow;
    let curMinCount = 0;
    let curDayKey = dayKey;
    let curDayCount = 0;

    if (rows.length > 0) {
      const r = rows[0];
      curMinWin = Number(r.minute_window);
      curMinCount = Number(r.minute_count);
      curDayKey = String(r.day_key);
      curDayCount = Number(r.day_count);
      if (curMinWin !== minuteWindow) {
        curMinWin = minuteWindow;
        curMinCount = 0;
      }
      if (curDayKey !== dayKey) {
        curDayKey = dayKey;
        curDayCount = 0;
      }
    }

    if (curMinCount >= perMin) {
      return Response.json({ allowed: false, retryAfter: 60, remainingDay: Math.max(0, perDay - curDayCount) });
    }
    if (curDayCount >= perDay) {
      return Response.json({ allowed: false, retryAfter: 3600, remainingDay: 0 });
    }

    curMinCount += 1;
    curDayCount += 1;

    this.ctx.storage.sql.exec(
      `INSERT INTO rate_limits (id, minute_window, minute_count, day_key, day_count)
       VALUES (1, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         minute_window = excluded.minute_window,
         minute_count = excluded.minute_count,
         day_key = excluded.day_key,
         day_count = excluded.day_count`,
      curMinWin,
      curMinCount,
      curDayKey,
      curDayCount
    );

    return Response.json({
      allowed: true,
      retryAfter: 0,
      remainingDay: Math.max(0, perDay - curDayCount)
    });
  }
}

export class PanchaAgentDO {
  declare ctx: DurableObjectState;
  declare env: Env;

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
    this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS agent_memory (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          especialista TEXT NOT NULL,
          resumen TEXT NOT NULL,
          decision_analista TEXT DEFAULT '',
          confirmado_terreno INTEGER DEFAULT NULL,
          creado_en INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS diagnosis_cache (
          mh_enfoque TEXT PRIMARY KEY,
          payload TEXT NOT NULL,
          expires_at INTEGER NOT NULL
        );
      `);
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/cache') {
      const key = String(url.searchParams.get('key') || '');
      const now = Number(url.searchParams.get('now') || Date.now());
      const rows = [...this.ctx.storage.sql.exec('SELECT payload, expires_at FROM diagnosis_cache WHERE mh_enfoque = ?', key)];
      if (rows.length && Number(rows[0].expires_at) > now) {
        return Response.json({ hit: true, payload: JSON.parse(rows[0].payload as string) });
      }
      return Response.json({ hit: false });
    }
    if (request.method === 'POST' && url.pathname === '/cache') {
      const { key = '', payload = null, ttlMs = 600000, now = Date.now() } = await request.json<{ key?: string; payload?: unknown; ttlMs?: number; now?: number }>().catch((): { key?: string; payload?: unknown; ttlMs?: number; now?: number } => ({}));
      if (key && payload) {
        this.ctx.storage.sql.exec(
          `INSERT INTO diagnosis_cache (mh_enfoque, payload, expires_at) VALUES (?, ?, ?)
           ON CONFLICT(mh_enfoque) DO UPDATE SET payload = excluded.payload, expires_at = excluded.expires_at`,
          String(key),
          JSON.stringify(payload),
          Number(now) + Number(ttlMs)
        );
      }
      return Response.json({ ok: true });
    }
    if (request.method === 'POST' && url.pathname === '/confirmar') {
      const { id = 0, decisionAnalista = '', confirmadoTerreno = null } = await request.json<{ id?: number; decisionAnalista?: string; confirmadoTerreno?: boolean | null }>().catch((): { id?: number; decisionAnalista?: string; confirmadoTerreno?: boolean | null } => ({}));
      this.ctx.storage.sql.exec(
        'UPDATE agent_memory SET decision_analista = ?, confirmado_terreno = ? WHERE id = ?',
        String(decisionAnalista),
        confirmadoTerreno === null ? null : (confirmadoTerreno ? 1 : 0),
        Number(id)
      );
      return Response.json({ ok: true });
    }
    if (request.method === 'POST' && url.pathname === '/memorizar') {
      const { especialista = 'general', resumen = '', decisionAnalista = '', now = Date.now() } = await request.json<{ especialista?: string; resumen?: string; decisionAnalista?: string; now?: number }>().catch((): { especialista?: string; resumen?: string; decisionAnalista?: string; now?: number } => ({}));
      this.ctx.storage.sql.exec(
        'INSERT INTO agent_memory (especialista, resumen, decision_analista, creado_en) VALUES (?, ?, ?, ?)',
        String(especialista),
        String(resumen).slice(0, 1000),
        String(decisionAnalista).slice(0, 200),
        Number(now)
      );
      return Response.json({ ok: true });
    }
    if (request.method === 'GET' && url.pathname === '/memoria') {
      const rows = this.ctx.storage.sql.exec('SELECT especialista, resumen, creado_en FROM agent_memory ORDER BY id DESC LIMIT 10').toArray();
      return Response.json({ ok: true, memoria: rows });
    }
    return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
  }
}

/**
 * Tick de la cron (wrangler.toml [triggers], cada 2 h en punto UTC):
 * 1) recalcula kpis_portal_v1 (handler.recalcularKpisPortal) y 2) corre la ronda
 * de turno. Un fallo del paso 1 se registra con console.error y no impide la ronda.
 */
export async function ejecutarCron(handler: ManejadorPancha, event: { cron?: string }, env: Env): Promise<void> {
  console.log('[Pancha Cron] Tick programado:', event && event.cron, new Date().toISOString());
  const hasAuth = Boolean(env.FIREBASE_SERVICE_ACCOUNT_JSON) || (String(env.DEV_MODE || '').toLowerCase() === 'true' && Boolean(env.EMULATOR_AUTH_SECRET));
  if (!hasAuth) {
    console.error('[Pancha Cron] Falta FIREBASE_SERVICE_ACCOUNT_JSON en el Worker: no se recalcula kpis_portal_v1.');
  } else {
    try {
      const k = await handler.recalcularKpisPortal(env);
      console.log('[Pancha Cron] kpis_portal_v1:', JSON.stringify({ calculadoEn: k.calculadoEn, criticos: k.criticosActivos.valor, hallazgos: k.hallazgosActivos.valor, ciclo: k.equiposCiclo.valor }));
    } catch (err) {
      const e = err as ErrorConEstado;
      console.error('[Pancha Cron] Error recalculando kpis_portal_v1:', (e && e.message) || err, e && e.detail ? e.detail : '');
    }
  }
  // Ronda de turno: Panchita observa, propone, deja el brief y avisa si corresponde.
  try {
    const res = await handler.rondaProgramada(env, { ahora: new Date() });
    console.log('[Pancha Cron] Ronda:', JSON.stringify({ ok: res.ok, omitida: Boolean(res.omitida), motivo: res.motivo || '', decisiones: (res.decisiones || []).length, avisado: Boolean(res.avisado) }));
  } catch (err) {
    console.warn('[Pancha Cron] Error en la ronda de turno:', err && (err as Error).message ? (err as Error).message : err);
  }
}

const defaultHandler = createPanchaWorkerHandler();

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return defaultHandler(request, env, ctx);
  },
  scheduled(event: ScheduledController, env: Env, _ctx: ExecutionContext): Promise<void> {
    return ejecutarCron(defaultHandler, event, env);
  }
};
