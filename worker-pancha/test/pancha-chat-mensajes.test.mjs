// /api/pancha/analizar con la conversación del chat (messages + tools):
// el Worker solo llama al modelo; las herramientas corren en el navegador.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPanchaWorkerHandler, DEFAULT_CASCADE } from '../src/index.js';
import { validarMensajesChat, aEntradaResponses, aToolsResponses } from '../src/agentes/mensajes-chat.js';

const b64url = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
function jwt() {
  const now = Math.floor(Date.now() / 1000);
  return `${b64url({ alg: 'none' })}.${b64url({ aud: 'dashboard-vulnerabilidades-mlc', iss: 'https://securetoken.google.com/dashboard-vulnerabilidades-mlc', sub: 'u1', email: 'a@ndtcpf.cl', iat: now - 10, exp: now + 3600 })}.`;
}
const jsonRes = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });
const env = (extra = {}) => ({
  FIREBASE_PROJECT_ID: 'dashboard-vulnerabilidades-mlc', FIREBASE_DB_URL: 'http://127.0.0.1:9000', ALLOWED_ORIGIN: 'https://cio-moncon.github.io',
  GROQ_API_KEY: 'gsk_test', OPENROUTER_API_KEY: 'sk-or-test', RATE_LIMIT_PER_MINUTE: '50', RATE_LIMIT_PER_DAY: '500', DEV_MODE: 'true', ALLOW_EMULATOR_TOKENS: 'true', ...extra
});
function mockFetch(onChat) {
  return async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('/usuarios/') && u.includes('/activo.json')) return jsonRes(true);
    if (u.includes('/roles/') && u.includes('/rol.json')) return jsonRes('analista');
    if (u === 'https://api.groq.com/openai/v1/models') return jsonRes({ data: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'].map((id) => ({ id })) });
    if (u === 'https://openrouter.ai/api/v1/models') return jsonRes({ data: [] });
    if (u.includes('/chat/completions')) return onChat(JSON.parse(opts.body || '{}'));
    if (/\.json/.test(u) && opts.method && opts.method !== 'GET') throw new Error(`ESCRITURA_NO_PERMITIDA ${u}`);
    return jsonRes({ error: 'UNMOCKED' }, 500);
  };
}
const TOOLS = [{ type: 'function', function: { name: 'resumenEquipo', description: 'Ficha 360°', parameters: { type: 'object', properties: { mh: { type: 'string' } } } } }];
const CONVERSACION = [
  { role: 'system', content: 'Eres PanchItA.' },
  { role: 'user', content: 'Analiza el MH2709' },
  { role: 'assistant', content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'resumenEquipo', arguments: '{"mh":"MH2709"}' } }] },
  { role: 'tool', tool_call_id: 'c1', name: 'resumenEquipo', content: '{"mh":"MH2709","indiceSalud":{"valor":62}}' }
];
const pedir = (body) => new Request('https://w.dev/api/pancha/analizar', {
  method: 'POST', headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${jwt()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
});

test('cascada: gpt-oss-120b primero (Groq y Workers AI) y GLM-4.7-Flash como respaldo; todos open-weight', () => {
  const modelos = DEFAULT_CASCADE.slice().sort((a, b) => a.prioridad - b.prioridad).map((r) => r.modelo);
  assert.deepEqual(modelos.slice(0, 2), ['openai/gpt-oss-120b', '@cf/openai/gpt-oss-120b']);
  assert.ok(modelos.includes('@cf/zai-org/glm-4.7-flash'));
  assert.ok(!modelos.some((m) => /gemini|gpt-4|gpt-5|claude|openrouter\/free/i.test(m)));
});

test('Groq recibe la conversación con roles nativos (tool) y las tools, sin response_format', async () => {
  let recibido = null;
  const handler = createPanchaWorkerHandler({ fetchImpl: mockFetch((body) => { recibido = body; return jsonRes({ choices: [{ message: { content: 'MH2709: índice 62, en SEGUIMIENTO.' } }] }); }) });
  const res = await handler(pedir({ especialista: 'chat', systemPrompt: 'Eres PanchItA.', prompt: 'Usuario: Analiza el MH2709', messages: CONVERSACION, tools: TOOLS, tool_choice: 'auto', expectJson: false }), env());
  const json = await res.json();
  assert.equal(res.status, 200);
  assert.equal(json.mode, 'text');
  assert.match(json.rawText, /índice 62/);
  assert.deepEqual(recibido.messages.map((m) => m.role), ['system', 'user', 'assistant', 'tool']);
  assert.equal(recibido.messages[3].tool_call_id, 'c1');
  assert.equal(recibido.tools[0].function.name, 'resumenEquipo');
  assert.equal(recibido.response_format, undefined);
});

test('tool_calls del modelo vuelven tal cual al navegador', async () => {
  const handler = createPanchaWorkerHandler({ fetchImpl: mockFetch(() => jsonRes({ choices: [{ message: { content: '', tool_calls: [{ id: 'x', type: 'function', function: { name: 'resumenEquipo', arguments: '{"mh":"MH2709"}' } }] } }] })) });
  const res = await handler(pedir({ especialista: 'chat', prompt: 'p', messages: CONVERSACION.slice(0, 2), tools: TOOLS, expectJson: false }), env());
  const json = await res.json();
  assert.equal(json.mode, 'tool_calls');
  assert.equal(json.toolCalls[0].function.name, 'resumenEquipo');
});

test('sin Groq: Workers AI gpt-oss-120b recibe formato Responses con function_call_output', async () => {
  const llamadas = [];
  const AI = { run: async (modelo, payload) => { llamadas.push({ modelo, payload }); return { output: [{ type: 'message', content: [{ type: 'output_text', text: 'Respuesta desde Workers AI.' }] }] }; } };
  const handler = createPanchaWorkerHandler({ fetchImpl: mockFetch(() => jsonRes({ error: 'rate' }, 429)) });
  const res = await handler(pedir({ especialista: 'chat', prompt: 'p', messages: CONVERSACION, tools: TOOLS, expectJson: false }), env({ AI }));
  const json = await res.json();
  assert.equal(res.status, 200);
  assert.equal(json.rawText, 'Respuesta desde Workers AI.');
  assert.equal(llamadas[0].modelo, '@cf/openai/gpt-oss-120b');
  const tipos = llamadas[0].payload.input.map((i) => i.type || i.role);
  assert.deepEqual(tipos, ['system', 'user', 'function_call', 'function_call_output']);
  assert.equal(llamadas[0].payload.tools[0].name, 'resumenEquipo');
});

test('GLM-4.7-Flash (formato chat) devuelve tool_calls desde Workers AI', async () => {
  const AI = { run: async (modelo, payload) => {
    if (modelo !== '@cf/zai-org/glm-4.7-flash') { const e = new Error('timeout'); e.name = 'AbortError'; throw e; }
    assert.equal(payload.messages.length, 2);
    assert.equal(payload.tools[0].function.name, 'resumenEquipo');
    return { choices: [{ message: { content: null, tool_calls: [{ id: 't1', type: 'function', function: { name: 'resumenEquipo', arguments: '{"mh":"MH2709"}' } }] } }] };
  } };
  const handler = createPanchaWorkerHandler({ fetchImpl: mockFetch(() => jsonRes({ error: 'rate' }, 429)) });
  const res = await handler(pedir({ especialista: 'chat', prompt: 'p', messages: CONVERSACION.slice(0, 2), tools: TOOLS, expectJson: false }), env({ AI }));
  const json = await res.json();
  assert.equal(json.mode, 'tool_calls');
  assert.equal(json.modelo, '@cf/zai-org/glm-4.7-flash');
});

test('validarMensajesChat sanea roles, exige una pregunta y recorta resultados grandes', () => {
  assert.equal(validarMensajesChat([{ role: 'system', content: 'x' }]), null);
  assert.equal(validarMensajesChat('hola'), null);
  const v = validarMensajesChat([{ role: 'hacker', content: 'x' }, { role: 'user', content: 'hola' }, ...Array.from({ length: 8 }, (_, i) => ({ role: 'tool', tool_call_id: `c${i}`, content: 'x'.repeat(12000) }))]);
  assert.deepEqual(v.map((m) => m.role)[0], 'user');
  assert.ok(v.reduce((s, m) => s + m.content.length, 0) <= 60000 + 8 * 20);
  assert.deepEqual(aToolsResponses(TOOLS)[0].name, 'resumenEquipo');
  assert.equal(aEntradaResponses(CONVERSACION)[3].output, CONVERSACION[3].content);
});
