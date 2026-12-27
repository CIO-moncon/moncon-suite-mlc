// Parsers de proveedor de /api/pancha/analizar: cómo se arma la petición y cómo
// se normaliza la respuesta de Groq, OpenRouter y Workers AI (gpt-oss en formato
// Responses y GLM en formato chat). Cada prueba fija una sola ruta con CASCADE_JSON
// para revisar un proveedor a la vez. Sin red ni escrituras en la base.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPanchaWorkerHandler } from '../src/index.ts';

const b64url = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
function jwt() {
  const now = Math.floor(Date.now() / 1000);
  return `${b64url({ alg: 'none' })}.${b64url({ aud: 'dashboard-vulnerabilidades-mlc', iss: 'https://securetoken.google.com/dashboard-vulnerabilidades-mlc', sub: 'u1', email: 'a@ndtcpf.cl', iat: now - 10, exp: now + 3600 })}.`;
}
const jsonRes = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

const GROQ = { id: 'g120', proveedor: 'groq', endpoint: 'https://api.groq.com/openai/v1/chat/completions', modelo: 'openai/gpt-oss-120b', soportaJsonObject: true, soportaReasoningEffort: true, soportaTools: true, prioridad: 1 };
const OPENROUTER = { id: 'or', proveedor: 'openrouter', endpoint: 'https://openrouter.ai/api/v1/chat/completions', modelo: 'google/gemma-4-31b-it:free', soportaVision: true, soportaJsonObject: false, soportaReasoningEffort: true, soportaTools: true, prioridad: 1 };
const CF_RESPONSES = { id: 'cf120', proveedor: 'workers_ai', modelo: '@cf/openai/gpt-oss-120b', soportaTools: true, formato: 'responses', prioridad: 1 };
const CF_CHAT = { id: 'cfglm', proveedor: 'workers_ai', modelo: '@cf/zai-org/glm-4.7-flash', soportaTools: true, formato: 'chat', prioridad: 1 };

const env = (rutas, extra = {}) => ({
  FIREBASE_PROJECT_ID: 'dashboard-vulnerabilidades-mlc', FIREBASE_DB_URL: 'http://127.0.0.1:9000', ALLOWED_ORIGIN: 'https://cio-moncon.github.io',
  GROQ_API_KEY: 'gsk_test', OPENROUTER_API_KEY: 'sk-or-test', RATE_LIMIT_PER_MINUTE: '50', RATE_LIMIT_PER_DAY: '500', DEV_MODE: 'true', ALLOW_EMULATOR_TOKENS: 'true',
  CASCADE_JSON: JSON.stringify(rutas), ...extra
});

/** fetch falso: auth admin, catálogos de modelos y el endpoint de chat que se pase. */
function mockFetch(onChat, { groqModelos = ['openai/gpt-oss-120b'], orModelos = ['google/gemma-4-31b-it:free'] } = {}) {
  const llamadas = [];
  const fn = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('/usuarios/') && u.includes('/activo.json')) return jsonRes(true);
    if (u.includes('/roles/') && u.includes('/rol.json')) return jsonRes('administrador');
    if (u === 'https://api.groq.com/openai/v1/models') return jsonRes({ data: groqModelos.map((id) => ({ id })) });
    if (u === 'https://openrouter.ai/api/v1/models') return jsonRes({ data: orModelos.map((id) => ({ id })) });
    if (u.includes('/chat/completions')) {
      const body = JSON.parse(opts.body || '{}');
      llamadas.push({ url: u, headers: opts.headers || {}, body });
      return onChat(body, u);
    }
    if (/\.json/.test(u) && opts.method && opts.method !== 'GET') throw new Error(`ESCRITURA_NO_PERMITIDA ${u}`);
    return jsonRes({ error: 'UNMOCKED' }, 500);
  };
  fn.llamadas = llamadas;
  return fn;
}
const pedir = (body) => new Request('https://w.dev/api/pancha/analizar', {
  method: 'POST', headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${jwt()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
});
const TOOLS = [{ type: 'function', function: { name: 'leerEquipo', description: 'Ficha', parameters: { type: 'object', properties: { mh: { type: 'string' } } } } }];
const CONVERSACION = [
  { role: 'user', content: 'Analiza el MH2709' },
  { role: 'assistant', content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'leerEquipo', arguments: '{"mh":"MH2709"}' } }] },
  { role: 'tool', tool_call_id: 'c1', content: '{"mh":"MH2709"}' }
];

// ---------------------------------------------------------------- Groq

test('Groq: pide JSON (response_format), reasoning_effort low, temperatura acotada a 0.1 y 1600 tokens', async () => {
  const f = mockFetch(() => jsonRes({ choices: [{ message: { content: '{"estado":"OK"}' } }] }));
  const res = await createPanchaWorkerHandler({ fetchImpl: f })(pedir({ prompt: 'p', systemPrompt: 'sys', temperatura: 0.9 }), env([GROQ]));
  const json = await res.json();
  assert.equal(res.status, 200);
  assert.equal(json.mode, 'json');
  assert.deepEqual(json.data, { estado: 'OK' });
  assert.equal(json.routeId, 'g120'); // admin ve la ruta
  const { body, headers } = f.llamadas[0];
  assert.equal(body.model, 'openai/gpt-oss-120b');
  assert.deepEqual(body.response_format, { type: 'json_object' });
  assert.equal(body.reasoning_effort, 'low');
  assert.equal(body.reasoning, undefined);
  assert.equal(body.temperature, 0.1);
  assert.equal(body.max_tokens, 1600);
  assert.deepEqual(body.messages, [{ role: 'system', content: 'sys' }, { role: 'user', content: 'p' }]);
  assert.equal(headers.Authorization, 'Bearer gsk_test');
  assert.equal(headers['HTTP-Referer'], undefined);
});

test('Groq: contenido en partes se une con salto de línea', async () => {
  const f = mockFetch(() => jsonRes({ choices: [{ message: { content: [{ type: 'text', text: 'Línea 1' }, null, { content: 'Línea 2' }] } }] }));
  const json = await (await createPanchaWorkerHandler({ fetchImpl: f })(pedir({ prompt: 'p', expectJson: false }), env([GROQ]))).json();
  assert.equal(json.mode, 'text');
  assert.equal(json.rawText, 'Línea 1\n\nLínea 2');
});

test('Groq: contenido vacío con JSON en reasoning se rescata', async () => {
  const f = mockFetch(() => jsonRes({ choices: [{ message: { content: '', reasoning: 'pienso... {"diagnostico":"ok","n":1} fin' } }] }));
  const json = await (await createPanchaWorkerHandler({ fetchImpl: f })(pedir({ prompt: 'p' }), env([GROQ]))).json();
  assert.equal(json.mode, 'json');
  assert.deepEqual(json.data, { diagnostico: 'ok', n: 1 });
});

test('Groq: tool_calls vuelven tal cual y sin response_format cuando hay herramientas', async () => {
  const call = { id: 'x1', type: 'function', function: { name: 'leerEquipo', arguments: '{"mh":"MH2709"}' } };
  const f = mockFetch(() => jsonRes({ choices: [{ message: { content: null, tool_calls: [call] } }] }));
  const json = await (await createPanchaWorkerHandler({ fetchImpl: f })(pedir({ prompt: 'p', messages: CONVERSACION, tools: TOOLS, tool_choice: 'auto', expectJson: false }), env([GROQ]))).json();
  assert.equal(json.mode, 'tool_calls');
  assert.deepEqual(json.toolCalls, [call]);
  assert.equal(json.content, '');
  const { body } = f.llamadas[0];
  assert.equal(body.response_format, undefined);
  assert.equal(body.tool_choice, 'auto');
  assert.deepEqual(body.messages.map((m) => m.role), ['user', 'assistant', 'tool']);
});

test('Groq: error en el cuerpo (200 con error.code 429) deja la ruta en enfriamiento', async () => {
  const f = mockFetch(() => jsonRes({ error: { code: 429, message: 'rate limit' } }));
  const handler = createPanchaWorkerHandler({ fetchImpl: f });
  const r1 = await handler(pedir({ prompt: 'p' }), env([GROQ]));
  const j1 = await r1.json();
  assert.equal(r1.status, 502);
  assert.equal(j1.errorCode, 'ALL_ROUTES_FAILED');
  assert.equal(j1.attempts[0].estado, '429');
  const j2 = await (await handler(pedir({ prompt: 'p' }), env([GROQ]))).json();
  assert.equal(j2.attempts[0].estado, '429_cooldown');
  assert.equal(f.llamadas.length, 1, 'no vuelve a llamar durante el enfriamiento');
});

test('Groq: HTTP 404 excluye la ruta hasta recargar modelos', async () => {
  const f = mockFetch(() => jsonRes({ error: 'not found' }, 404));
  const handler = createPanchaWorkerHandler({ fetchImpl: f });
  const j1 = await (await handler(pedir({ prompt: 'p' }), env([GROQ]))).json();
  assert.equal(j1.attempts[0].estado, '404');
  const j2 = await (await handler(pedir({ prompt: 'p' }), env([GROQ]))).json();
  assert.equal(j2.attempts[0].estado, '404_cached');
});

test('Groq: modelo ausente de GET /models se salta sin llamarlo', async () => {
  const f = mockFetch(() => jsonRes({ choices: [{ message: { content: '{}' } }] }), { groqModelos: ['otro/modelo'] });
  const j = await (await createPanchaWorkerHandler({ fetchImpl: f })(pedir({ prompt: 'p' }), env([GROQ]))).json();
  assert.equal(j.attempts[0].estado, 'skipped_not_in_models');
  assert.equal(f.llamadas.length, 0);
});

test('Groq sin GROQ_API_KEY: MISSING_SECRET', async () => {
  const f = mockFetch(() => jsonRes({}));
  const j = await (await createPanchaWorkerHandler({ fetchImpl: f })(pedir({ prompt: 'p' }), env([GROQ], { GROQ_API_KEY: '' }))).json();
  assert.equal(j.attempts[0].estado, 'MISSING_SECRET');
  assert.equal(f.llamadas.length, 0);
});

// ---------------------------------------------------------------- OpenRouter

test('OpenRouter: cabeceras HTTP-Referer y X-Title, reasoning.effort low y sin response_format', async () => {
  const f = mockFetch(() => jsonRes({ choices: [{ message: { content: 'Respuesta ```json\n{"a":1}\n```' } }] }));
  const json = await (await createPanchaWorkerHandler({ fetchImpl: f })(pedir({ prompt: 'p' }), env([OPENROUTER]))).json();
  assert.equal(json.mode, 'json');
  assert.deepEqual(json.data, { a: 1 });
  const { url, headers, body } = f.llamadas[0];
  assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(headers.Authorization, 'Bearer sk-or-test');
  assert.equal(headers['HTTP-Referer'], 'https://cio-moncon.github.io');
  assert.equal(headers['X-Title'], 'Pancha MONCON');
  assert.deepEqual(body.reasoning, { effort: 'low' });
  assert.equal(body.reasoning_effort, undefined);
  assert.equal(body.response_format, undefined);
});

test('OpenRouter: con imagen solo usa rutas con visión y manda contenido multimodal (2400 tokens)', async () => {
  const f = mockFetch(() => jsonRes({ choices: [{ message: { content: '{"ok":true}' } }] }));
  const json = await (await createPanchaWorkerHandler({ fetchImpl: f })(pedir({ prompt: 'mira', imagen: 'data:image/png;base64,AAA', messages: CONVERSACION }), env([GROQ, OPENROUTER]))).json();
  assert.equal(json.routeId, 'or');
  assert.equal(f.llamadas.length, 1, 'Groq (sin visión) no se llama');
  const { body } = f.llamadas[0];
  assert.equal(body.max_tokens, 2400);
  assert.deepEqual(body.messages.at(-1), { role: 'user', content: [{ type: 'text', text: 'mira' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AAA' } }] });
});

// ---------------------------------------------------------------- Workers AI

function ai(respuesta) {
  const llamadas = [];
  return { llamadas, run: async (modelo, payload) => { llamadas.push({ modelo, payload }); return typeof respuesta === 'function' ? respuesta(payload) : respuesta; } };
}
const sinChat = () => mockFetch(() => { throw new Error('NO_DEBE_LLAMAR_CHAT'); });

test('Workers AI (Responses): function_call en output se normaliza a tool_calls OpenAI', async () => {
  const AI = ai({ output: [
    { type: 'reasoning', content: [{ type: 'reasoning_text', text: 'pienso' }] },
    { type: 'function_call', call_id: 'fc_9', name: 'leerEquipo', arguments: '{"mh":"MH2709"}' }
  ] });
  const json = await (await createPanchaWorkerHandler({ fetchImpl: sinChat() })(pedir({ prompt: 'p', messages: CONVERSACION, tools: TOOLS, expectJson: false }), env([CF_RESPONSES], { AI }))).json();
  assert.equal(json.mode, 'tool_calls');
  assert.deepEqual(json.toolCalls, [{ id: 'fc_9', type: 'function', function: { name: 'leerEquipo', arguments: '{"mh":"MH2709"}' } }]);
  assert.equal(json.content, 'pienso');
  const { modelo, payload } = AI.llamadas[0];
  assert.equal(modelo, '@cf/openai/gpt-oss-120b');
  assert.deepEqual(payload.reasoning, { effort: 'low' });
  assert.deepEqual(payload.tools, [{ type: 'function', name: 'leerEquipo', description: 'Ficha', parameters: { type: 'object', properties: { mh: { type: 'string' } } } }]);
  assert.deepEqual(payload.input.map((i) => i.type || i.role), ['user', 'function_call', 'function_call_output']);
});

test('Workers AI (Responses): sin function_call usa el texto, o output_text si no hay partes', async () => {
  const AI1 = ai({ output: [{ type: 'message', content: [{ type: 'output_text', text: 'Hola' }, { output_text: 'mundo' }] }] });
  const j1 = await (await createPanchaWorkerHandler({ fetchImpl: sinChat() })(pedir({ prompt: 'p', expectJson: false }), env([CF_RESPONSES], { AI: AI1 }))).json();
  assert.equal(j1.rawText, 'Hola\nmundo');
  const AI2 = ai({ output: [{ type: 'reasoning' }], output_text: '  solo output_text  ' });
  const j2 = await (await createPanchaWorkerHandler({ fetchImpl: sinChat() })(pedir({ prompt: 'p', expectJson: false }), env([CF_RESPONSES], { AI: AI2 }))).json();
  assert.equal(j2.rawText, 'solo output_text');
  // Sin messages: system + user como entrada Responses
  assert.deepEqual(AI2.llamadas[0].payload.input, [{ role: 'user', content: 'p' }]);
});

test('Workers AI: tool_calls planos (name/arguments objeto, sin id) se completan', async () => {
  const AI = ai({ response: 'uso herramienta', tool_calls: [{ name: 'leerEquipo', arguments: { mh: 'MH2709' } }, { name: 'muestraAceite' }] });
  const json = await (await createPanchaWorkerHandler({ fetchImpl: sinChat() })(pedir({ prompt: 'p', tools: TOOLS, expectJson: false }), env([CF_RESPONSES], { AI }))).json();
  assert.deepEqual(json.toolCalls, [
    { id: 'call_1', type: 'function', function: { name: 'leerEquipo', arguments: '{"mh":"MH2709"}' } },
    { id: 'call_2', type: 'function', function: { name: 'muestraAceite', arguments: '{}' } }
  ]);
  assert.equal(json.content, 'uso herramienta');
});

test('Workers AI: respuesta en `response` o como texto plano', async () => {
  const j1 = await (await createPanchaWorkerHandler({ fetchImpl: sinChat() })(pedir({ prompt: 'p', expectJson: false }), env([CF_RESPONSES], { AI: ai({ response: '  texto  ' }) }))).json();
  assert.equal(j1.rawText, 'texto');
  const j2 = await (await createPanchaWorkerHandler({ fetchImpl: sinChat() })(pedir({ prompt: 'p' }), env([CF_RESPONSES], { AI: ai('{"x":2}') }))).json();
  assert.deepEqual(j2.data, { x: 2 });
});

test('Workers AI (chat, GLM): messages + tools OpenAI con tool_choice auto y temperatura 0.2', async () => {
  const call = { id: 'g1', type: 'function', function: { name: 'leerEquipo', arguments: '{}' } };
  const AI = ai({ choices: [{ message: { content: null, tool_calls: [call] } }] });
  const json = await (await createPanchaWorkerHandler({ fetchImpl: sinChat() })(pedir({ prompt: 'p', systemPrompt: 'sys', tools: TOOLS, expectJson: false }), env([CF_CHAT], { AI }))).json();
  assert.equal(json.mode, 'tool_calls');
  assert.deepEqual(json.toolCalls, [call]);
  const { payload } = AI.llamadas[0];
  assert.deepEqual(payload.messages, [{ role: 'system', content: 'sys' }, { role: 'user', content: 'p' }]);
  assert.equal(payload.tool_choice, 'auto');
  assert.equal(payload.temperature, 0.2);
  assert.equal(payload.max_tokens, 1600);
  assert.equal(payload.input, undefined);
});

test('Workers AI (chat, GLM): sin content toma reasoning', async () => {
  const AI = ai({ choices: [{ message: { content: '', reasoning: ' razonado ' } }] });
  const json = await (await createPanchaWorkerHandler({ fetchImpl: sinChat() })(pedir({ prompt: 'p', expectJson: false }), env([CF_CHAT], { AI }))).json();
  assert.equal(json.rawText, 'razonado');
});

test('Workers AI: respuesta vacía (EMPTY_CONTENT) pasa a la siguiente ruta; sin binding, NO_AI_BINDING', async () => {
  const f = mockFetch(() => jsonRes({ choices: [{ message: { content: 'de Groq' } }] }));
  const AI = ai({});
  const json = await (await createPanchaWorkerHandler({ fetchImpl: f })(pedir({ prompt: 'p', expectJson: false }), env([CF_RESPONSES, { ...GROQ, prioridad: 2 }], { AI }))).json();
  assert.equal(json.rawText, 'de Groq');
  assert.equal(json.routeId, 'g120');
  const j2 = await (await createPanchaWorkerHandler({ fetchImpl: sinChat() })(pedir({ prompt: 'p' }), env([CF_RESPONSES]))).json();
  assert.equal(j2.attempts[0].estado, 'NO_AI_BINDING');
  const j3 = await (await createPanchaWorkerHandler({ fetchImpl: sinChat() })(pedir({ prompt: 'p' }), env([CF_RESPONSES], { AI: ai({}) }))).json();
  assert.equal(j3.attempts[0].estado, 'EMPTY_CONTENT');
});
