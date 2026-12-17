import test from 'node:test';
import assert from 'node:assert/strict';
import { createPanchaWorkerHandler, extractJsonCandidate } from '../src/index.js';

function b64url(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function makeEmulatorJwt(overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'none', typ: 'JWT' };
  const payload = {
    aud: 'dashboard-vulnerabilidades-mlc',
    iss: 'https://securetoken.google.com/dashboard-vulnerabilidades-mlc',
    sub: 'uid_test_1',
    email: 'analista@ndtcpf.cl',
    iat: now - 60,
    exp: now + 3600,
    ...overrides
  };
  return `${b64url(header)}.${b64url(payload)}.`;
}

function makeEnv(overrides = {}) {
  return {
    FIREBASE_PROJECT_ID: 'dashboard-vulnerabilidades-mlc',
    FIREBASE_DB_URL: 'http://127.0.0.1:9000',
    ALLOWED_ORIGIN: 'https://cio-moncon.github.io',
    GROQ_API_KEY: 'gsk_test_secret_only',
    OPENROUTER_API_KEY: 'sk-or-test_secret_only',
    RATE_LIMIT_PER_MINUTE: '50',
    RATE_LIMIT_PER_DAY: '500',
    COOLDOWN_429_MS: '300000',
    DEV_MODE: 'true',
    ALLOW_EMULATOR_TOKENS: 'true',
    ...overrides
  };
}

function jsonRes(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function createMockFetch({
  role = 'analista',
  activo = true,
  groqModels = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'],
  openRouterModels = ['google/gemma-4-31b-it:free', 'nvidia/nemotron-3.5-super-vl:free', 'google/gemma-4-26b-a4b-it:free'],
  onChat
} = {}) {
  const fetchImpl = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('/usuarios/') && u.includes('/activo.json')) return jsonRes(activo, 200);
    if (u.includes('/roles/') && u.includes('/rol.json')) return jsonRes(role, 200);
    if (u === 'https://api.groq.com/openai/v1/models') return jsonRes({ data: groqModels.map((id) => ({ id })) }, 200);
    if (u === 'https://openrouter.ai/api/v1/models') return jsonRes({ data: openRouterModels.map((id) => ({ id })) }, 200);
    if (u.includes('/chat/completions')) {
      const body = opts.body ? JSON.parse(opts.body) : {};
      if (onChat) return onChat({ url: u, body });
      return jsonRes({ choices: [{ message: { content: '{"estado":"OK"}' } }] });
    }
    return jsonRes({ error: 'UNMOCKED' }, 500);
  };
  return { fetchImpl };
}

test('CORS rechaza orígenes no autorizados y acepta https://cio-moncon.github.io', async () => {
  const { fetchImpl } = createMockFetch();
  const handler = createPanchaWorkerHandler({ fetchImpl });
  const env = makeEnv({ DEV_MODE: 'false' });

  const badRes = await handler(new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/health', { headers: { Origin: 'https://externo.evil' } }), env);
  assert.equal(badRes.status, 403);

  const okRes = await handler(new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/health', { headers: { Origin: 'https://cio-moncon.github.io' } }), env);
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers.get('Access-Control-Allow-Origin'), 'https://cio-moncon.github.io');
});

test('Auth valida vencimiento, proyecto y rol activo en roles/ sin agregar exigencias extra al correo', async () => {
  const { fetchImpl } = createMockFetch({ activo: true, role: 'analista' });
  const handler = createPanchaWorkerHandler({ fetchImpl });
  const env = makeEnv();

  // Token vencido -> 401
  const expRes = await handler(
    new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/analizar', {
      method: 'POST',
      headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${makeEmulatorJwt({ exp: 1000 })}` },
      body: JSON.stringify({ especialista: 'vibraciones', prompt: 'test' })
    }),
    env
  );
  assert.equal(expRes.status, 401);

  // Usuario con rol activo en roles/ (sin exigencia extra de email_verified ni dominio) -> 200
  const okRes = await handler(
    new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/analizar', {
      method: 'POST',
      headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${makeEmulatorJwt({ email: 'cuenta.activa@ejemplo.cl' })}` },
      body: JSON.stringify({ especialista: 'vibraciones', prompt: 'test' })
    }),
    env
  );
  assert.equal(okRes.status, 200);

  // Usuario inactivo -> 403
  const { fetchImpl: inactiveFetch } = createMockFetch({ activo: false });
  const handlerInactive = createPanchaWorkerHandler({ fetchImpl: inactiveFetch });
  const inactiveRes = await handlerInactive(
    new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/analizar', {
      method: 'POST',
      headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${makeEmulatorJwt()}` },
      body: JSON.stringify({ especialista: 'vibraciones', prompt: 'test' })
    }),
    env
  );
  assert.equal(inactiveRes.status, 403);
});

test('Especialistas: vibraciones, lubricantes (JSON en reasoning) y termografia', async () => {
  const { fetchImpl } = createMockFetch({
    onChat: ({ body }) => {
      const txt = String(body.messages[body.messages.length - 1].content);
      if (txt.includes('lubricantes')) {
        return jsonRes({
          choices: [{
            message: {
              content: '',
              reasoning: 'Razonamiento... {"especialista":"lubricantes","severidad_sugerida":"ALERTA","causas_probables":["Polvo"],"puntos_verificar":["Respiradero"],"recomendacion":"Filtrar","indicadores_clave":["Si 95 ppm"]}'
            }
          }]
        });
      }
      const esp = txt.includes('termografia') ? 'termografia' : 'vibraciones';
      return jsonRes({
        choices: [{
          message: {
            content: JSON.stringify({
              especialista: esp,
              severidad_sugerida: 'ALERTA',
              causas_probables: ['Desviación detectada'],
              puntos_verificar: ['Inspección en terreno'],
              recomendacion: 'Programar verificación',
              indicadores_clave: ['Nivel elevado']
            })
          }
        }]
      });
    }
  });
  const handler = createPanchaWorkerHandler({ fetchImpl });
  const env = makeEnv();
  const token = makeEmulatorJwt();

  for (const esp of ['vibraciones', 'lubricantes', 'termografia']) {
    const res = await handler(
      new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/analizar', {
        method: 'POST',
        headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ especialista: esp, prompt: `Prueba ${esp}` })
      }),
      env
    );
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.ok, true);
    assert.equal(json.data.especialista, esp);
  }
});

test('Espectro con imagen: enruta solo a modelos OpenRouter :free con visión', async () => {
  const modelsCalled = [];
  const { fetchImpl } = createMockFetch({
    onChat: ({ body }) => {
      modelsCalled.push(body.model);
      return jsonRes({
        choices: [{
          message: {
            content: JSON.stringify({
              severidad: 'ALERTA',
              fallaDetectada: 'Desalineamiento 2X',
              resumenEjecutivo: 'Armónico 2X axial dominante',
              interpretacionTecnica: 'Verificar acople',
              recomendacionSap: 'Alinear con láser'
            })
          }
        }]
      });
    }
  });
  const handler = createPanchaWorkerHandler({ fetchImpl });
  const res = await handler(
    new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/analizar', {
      method: 'POST',
      headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${makeEmulatorJwt()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        especialista: 'espectros',
        prompt: 'Analiza espectro',
        imagen: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
      })
    }),
    makeEnv()
  );
  assert.equal(res.status, 200);
  assert.equal(modelsCalled[0], 'google/gemma-4-31b-it:free');
});

test('Failover ante 404, 429, timeout y 402 + exclusión 404 y cooldown 429', async () => {
  const attempted = [];
  const { fetchImpl } = createMockFetch({
    onChat: ({ body }) => {
      attempted.push(body.model);
      if (body.model === 'openai/gpt-oss-120b') return jsonRes({ error: 'not found' }, 404);
      if (body.model === 'openai/gpt-oss-20b') return jsonRes({ error: 'rate limit' }, 429);
      if (body.model === 'qwen/qwen3.8-27b') { const e = new Error('timeout'); e.name = 'AbortError'; throw e; }
      if (body.model === 'google/gemma-4-31b-it:free') return jsonRes({ error: 'payment' }, 402);
      return jsonRes({ choices: [{ message: { content: '{"especialista":"vibraciones","severidad_sugerida":"NORMAL","causas_probables":["OK"],"puntos_verificar":["OK"],"recomendacion":"Seguir"}' } }] });
    }
  });
  const env = makeEnv({
    AI: { run: async () => { attempted.push('@cf/openai/gpt-oss-20b'); const e = new Error('timeout'); e.name = 'AbortError'; throw e; } }
  });
  const handler = createPanchaWorkerHandler({ fetchImpl });
  const req = () => new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/analizar', {
    method: 'POST',
    headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${makeEmulatorJwt()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ especialista: 'vibraciones', prompt: 'MH2709' })
  });

  const res1 = await handler(req(), env);
  assert.equal(res1.status, 200);
  assert.deepEqual(attempted, [
    'openai/gpt-oss-120b',
    'openai/gpt-oss-20b',
    'qwen/qwen3.8-27b',
    '@cf/openai/gpt-oss-20b',
    'google/gemma-4-31b-it:free',
    'nvidia/nemotron-3.5-super-vl:free'
  ]);

  attempted.length = 0;
  const res2 = await handler(req(), env);
  assert.equal(res2.status, 200);
  assert.ok(!attempted.includes('openai/gpt-oss-120b'));
  assert.ok(!attempted.includes('openai/gpt-oss-20b'));
});

test('Diagnóstico /api/pancha/diagnostico solo admin y prueba cada ruta por separado', async () => {
  const { fetchImpl } = createMockFetch({ role: 'administrador' });
  const handler = createPanchaWorkerHandler({ fetchImpl });
  const res = await handler(
    new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/diagnostico', {
      method: 'POST',
      headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${makeEmulatorJwt()}` },
      body: JSON.stringify({ includeVision: true })
    }),
    makeEnv({ AI: { run: async () => ({ response: '{"estado":"OK"}' }) } })
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.rutas.length, 7);
});

test('extractJsonCandidate extrae JSON válido desde texto con razonamiento', () => {
  const out = extractJsonCandidate('Pensando... {"especialista":"vibraciones","severidad_sugerida":"NORMAL"}');
  assert.equal(JSON.parse(out).severidad_sugerida, 'NORMAL');
});
