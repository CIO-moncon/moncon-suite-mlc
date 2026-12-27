// ============================================================================
// tests/pancha-etapa-b.test.mjs — Etapa B: Ciclo /agente en el Worker
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CASCADA_AGENTE,
  MAX_PASOS_AGENTE,
  ejecutarTurnoAgente
} from '../worker-pancha/src/agente.ts';

test('Etapa B: cascada vigente (2026-12-26): gpt-oss-120b Groq -> gpt-oss-120b Workers AI -> qwen3.8-27b -> GLM-4.7-Flash, sin OpenRouter', () => {
  assert.equal(CASCADA_AGENTE.length, 4);
  assert.equal(CASCADA_AGENTE[0].modelo, 'openai/gpt-oss-120b');
  assert.equal(CASCADA_AGENTE[1].modelo, '@cf/openai/gpt-oss-120b');
  assert.equal(CASCADA_AGENTE[2].modelo, 'qwen/qwen3.8-27b');
  assert.equal(CASCADA_AGENTE[3].proveedor, 'workers_ai');
  // qwen/qwen3-32b ya no está en Groq
  assert.ok(!CASCADA_AGENTE.some((r) => r.modelo === 'qwen/qwen3-32b'));
  assert.ok(!CASCADA_AGENTE.some((r) => r.proveedor === 'openrouter'));
});

test('Etapa B: devuelve tool_call para ejecución en navegador y respeta máximo 6 pasos', async () => {
  const res = await ejecutarTurnoAgente({
    messages: [{ role: 'user', content: '¿Cuántos equipos están fuera de ciclo?' }],
    tools: [],
    paso: 1,
    llamarModelo: async () => ({
      choices: [{
        message: {
          tool_calls: [{ id: 'c1', type: 'function', function: { name: 'equiposFueraDeCiclo', arguments: '{}' } }]
        }
      }]
    })
  });
  assert.equal(res.ok, true);
  assert.equal(res.type, 'tool_call');
  assert.equal(res.calls[0].function.name, 'equiposFueraDeCiclo');

  const lim = await ejecutarTurnoAgente({
    messages: [],
    tools: [],
    paso: MAX_PASOS_AGENTE + 1,
    llamarModelo: async () => ({})
  });
  assert.equal(lim.type, 'final');
  assert.equal(lim.modelo, 'limite_pasos');
});

test('Etapa B: hace failover a la siguiente ruta tras 1 reintento fallido en gpt-oss-120b', async () => {
  const llamados = [];
  const res = await ejecutarTurnoAgente({
    messages: [{ role: 'user', content: 'Hola Pancha' }],
    tools: [],
    llamarModelo: async (ruta) => {
      llamados.push(ruta.id);
      if (ruta.id === 'groq_gpt_oss_120b') throw new Error('timeout');
      return { choices: [{ message: { content: 'Lista para ayudarte.' } }] };
    }
  });
  assert.equal(res.ok, true);
  assert.equal(res.type, 'final');
  assert.equal(res.modelo, 'cf_workers_ai_gpt_oss_120b');
  assert.deepEqual(llamados, ['groq_gpt_oss_120b', 'groq_gpt_oss_120b', 'cf_workers_ai_gpt_oss_120b']);
});
