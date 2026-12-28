import test from 'node:test';
import assert from 'node:assert/strict';
import { createPanchaWorkerHandler, extractJsonCandidate } from '../src/index.ts';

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
  openRouterModels = ['google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free'],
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
    AI: { run: async (modelo) => { attempted.push(modelo); const e = new Error('timeout'); e.name = 'AbortError'; throw e; } }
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
    '@cf/openai/gpt-oss-120b',
    'openai/gpt-oss-20b',
    'qwen/qwen3.8-27b',
    '@cf/zai-org/glm-4.7-flash',
    '@cf/openai/gpt-oss-20b',
    'google/gemma-4-31b-it:free',
    'google/gemma-4-26b-a4b-it:free'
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
  assert.equal(data.rutas.length, 8);
});

test('extractJsonCandidate extrae JSON válido desde texto con razonamiento', () => {
  const out = extractJsonCandidate('Pensando... {"especialista":"vibraciones","severidad_sugerida":"NORMAL"}');
  assert.equal(JSON.parse(out).severidad_sugerida, 'NORMAL');
});

test('Autonomía solo administrador y usa serverTimestamp', async () => {
  const writes = [];
  const fetchImpl = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('/usuarios/') && u.includes('/activo.json')) return jsonRes(true, 200);
    if (u.includes('/roles/') && u.includes('/rol.json')) {
      return jsonRes(u.includes('uid_admin') ? 'administrador' : 'analista', 200);
    }
    if (u.includes('/configuracion_ia/pancha/autonomia.json')) {
      writes.push({ method: opts.method, body: JSON.parse(opts.body) });
      return jsonRes({ autonomiaActiva: false }, 200);
    }
    return jsonRes({ error: 'UNMOCKED' }, 500);
  };
  const handler = createPanchaWorkerHandler({ fetchImpl });
  const env = makeEnv({ EMULATOR_AUTH_SECRET: 'owner' });

  const denied = await handler(
    new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/autonomia', {
      method: 'POST',
      headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${makeEmulatorJwt({ sub: 'uid_analista' })}` },
      body: JSON.stringify({ autonomiaActiva: false })
    }),
    env
  );
  assert.equal(denied.status, 403);

  const ok = await handler(
    new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/autonomia', {
      method: 'POST',
      headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${makeEmulatorJwt({ sub: 'uid_admin' })}` },
      body: JSON.stringify({ autonomiaActiva: false })
    }),
    env
  );
  assert.equal(ok.status, 200);
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].body.actualizadoEn, { '.sv': 'timestamp' });
});

test('Aprobar, rechazar y deshacer propuestas validan rol usuario=403 y analista=200', async () => {
  const dbState = {
    'pancha_propuestas/p1': { id: 'p1', mh: 'MH2712', tipo: 'hallazgo', estado: 'PENDIENTE' },
    'pancha_propuestas/p2': { id: 'p2', mh: 'MH2713', tipo: 'hallazgo', estado: 'PENDIENTE' }
  };
  const fetchImpl = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('/usuarios/') && u.includes('/activo.json')) return jsonRes(true, 200);
    if (u.includes('/roles/') && u.includes('/rol.json')) {
      return jsonRes(u.includes('uid_readonly') ? 'usuario' : 'analista', 200);
    }
    const m = u.match(/127\.0\.0\.1:9000\/(.+?)\.json/);
    if (m) {
      const key = m[1];
      const method = opts.method || 'GET';
      if (method === 'GET') return jsonRes(dbState[key] ?? null, 200);
      const body = JSON.parse(opts.body);
      if (method === 'PUT') dbState[key] = body;
      if (method === 'PATCH') dbState[key] = { ...dbState[key], ...body };
      return jsonRes(dbState[key], 200);
    }
    return jsonRes({ error: 'UNMOCKED' }, 500);
  };
  const handler = createPanchaWorkerHandler({ fetchImpl });
  const env = makeEnv({ EMULATOR_AUTH_SECRET: 'owner' });

  const forbid = await handler(
    new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/propuestas/aprobar', {
      method: 'POST',
      headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${makeEmulatorJwt({ sub: 'uid_readonly' })}` },
      body: JSON.stringify({ id: 'p1' })
    }),
    env
  );
  assert.equal(forbid.status, 403);

  const approve = await handler(
    new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/propuestas/aprobar', {
      method: 'POST',
      headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${makeEmulatorJwt({ sub: 'uid_analista' })}` },
      body: JSON.stringify({ id: 'p1' })
    }),
    env
  );
  assert.equal(approve.status, 200);
  const approveData = await approve.json();
  assert.equal(dbState['pancha_propuestas/p1'].estado, 'APROBADA');
  assert.deepEqual(dbState['pancha_propuestas/p1'].aprobadoEn, { '.sv': 'timestamp' });

  const undo = await handler(
    new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/acciones/deshacer', {
      method: 'POST',
      headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${makeEmulatorJwt({ sub: 'uid_analista' })}` },
      body: JSON.stringify({ id: approveData.accionId })
    }),
    env
  );
  assert.equal(undo.status, 200);
  assert.equal(dbState[`pancha_acciones/${approveData.accionId}`].estado, 'DESHECHA');
  assert.equal(dbState['pancha_propuestas/p1'].estado, 'DESHECHA');
});

test('Rate limiter usa Durable Object binding cuando está presente', async () => {
  let doCalls = 0;
  const mockStub = {
    async fetch() {
      doCalls++;
      return jsonRes({ allowed: doCalls === 1, retryAfter: doCalls === 1 ? 0 : 60, remainingDay: 119 }, 200);
    }
  };
  const { fetchImpl } = createMockFetch();
  const handler = createPanchaWorkerHandler({ fetchImpl });
  const env = makeEnv({
    RATE_LIMITER: {
      idFromName: (uid) => uid,
      get: () => mockStub
    }
  });
  const req = () => new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/analizar', {
    method: 'POST',
    headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${makeEmulatorJwt()}` },
    body: JSON.stringify({ especialista: 'vibraciones', prompt: 'test' })
  });

  const r1 = await handler(req(), env);
  assert.equal(r1.status, 200);
  const r2 = await handler(req(), env);
  assert.equal(r2.status, 429);
  assert.equal(doCalls, 2);
});

test('Nivel 3 real: aprobar aplica en nodoDestino seguro, bloquea nodos protegidos y deshacer revierte', async () => {
  const dbState = {
    'pancha_propuestas/p_n3': {
      id: 'p_n3',
      mh: 'MH2712',
      tipo: 'borrador_hallazgo',
      nodoDestino: 'moncon_hallazgos_v4',
      claveDestino: 'h_n3',
      despues: { equipo: 'MH2712', estado: 'ACTIVO' },
      estado: 'PENDIENTE'
    },
    'pancha_propuestas/p_bad': {
      id: 'p_bad',
      mh: 'MH2712',
      tipo: 'proponerCambio',
      nodoDestino: 'usuarios',
      claveDestino: 'u1',
      despues: { rol: 'administrador' },
      estado: 'PENDIENTE'
    }
  };
  const fetchImpl = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('/usuarios/') && u.includes('/activo.json')) return jsonRes(true, 200);
    if (u.includes('/roles/') && u.includes('/rol.json')) {
      return jsonRes(u.includes('uid_admin') ? 'administrador' : 'analista', 200);
    }
    const m = u.match(/127\.0\.0\.1:9000\/(.+?)\.json/);
    if (m) {
      const key = m[1];
      const method = opts.method || 'GET';
      if (method === 'GET') return jsonRes(dbState[key] ?? null, 200);
      const body = JSON.parse(opts.body);
      if (method === 'PUT') dbState[key] = body;
      if (method === 'PATCH') dbState[key] = { ...dbState[key], ...body };
      return jsonRes(dbState[key], 200);
    }
    return jsonRes({ error: 'UNMOCKED' }, 500);
  };
  const handler = createPanchaWorkerHandler({ fetchImpl });
  const env = makeEnv({ EMULATOR_AUTH_SECRET: 'owner' });

  const blocked = await handler(
    new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/propuestas/aprobar', {
      method: 'POST',
      headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${makeEmulatorJwt({ sub: 'uid_analista' })}` },
      body: JSON.stringify({ id: 'p_bad' })
    }),
    env
  );
  assert.equal(blocked.status, 403);
  assert.equal(dbState['usuarios/u1'], undefined);

  const ok = await handler(
    new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/propuestas/aprobar', {
      method: 'POST',
      headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${makeEmulatorJwt({ sub: 'uid_analista' })}` },
      body: JSON.stringify({ id: 'p_n3' })
    }),
    env
  );
  assert.equal(ok.status, 200);
  const okData = await ok.json();
  assert.equal(okData.aplicadaEnProduccion, true);
  assert.deepEqual(dbState['moncon_hallazgos_v4/h_n3'], { equipo: 'MH2712', estado: 'ACTIVO' });
  assert.equal(dbState[`pancha_acciones/${okData.accionId}`].estadoAnterior, null);

  const undo = await handler(
    new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/acciones/deshacer', {
      method: 'POST',
      headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${makeEmulatorJwt({ sub: 'uid_analista' })}` },
      body: JSON.stringify({ id: okData.accionId })
    }),
    env
  );
  assert.equal(undo.status, 200);
  assert.equal(dbState['moncon_hallazgos_v4/h_n3'], null);

  const nivelForbid = await handler(
    new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/autonomia/nivel', {
      method: 'POST',
      headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${makeEmulatorJwt({ sub: 'uid_analista' })}` },
      body: JSON.stringify({ tipo: 'pedir_remedicion', nivel: 4 })
    }),
    env
  );
  assert.equal(nivelForbid.status, 403);

  const nivelOk = await handler(
    new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/autonomia/nivel', {
      method: 'POST',
      headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${makeEmulatorJwt({ sub: 'uid_admin' })}` },
      body: JSON.stringify({ tipo: 'pedir_remedicion', nivel: 4 })
    }),
    env
  );
  assert.equal(nivelOk.status, 200);
  assert.equal(dbState['pancha_metricas_autonomia_v1/pedir_remedicion'].nivelActual, 4);
});

test('Seguridad: rate limit en /api/pancha/mcp (tools/call) y /api/pancha/ronda, y validación anti-SSRF en imagen', async () => {
  const { fetchImpl } = createMockFetch();
  const handler = createPanchaWorkerHandler({ fetchImpl });
  const env = makeEnv({ RATE_LIMIT_PER_MINUTE: '1' });

  const badImg = await handler(
    new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/analizar', {
      method: 'POST',
      headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${makeEmulatorJwt({ sub: 'uid_img' })}` },
      body: JSON.stringify({ especialista: 'vibraciones', prompt: 'analiza', imagen: 'http://169.254.169.254/latest/meta-data/' })
    }),
    env
  );
  assert.equal(badImg.status, 400);
  const badImgJson = await badImg.json();
  assert.equal(badImgJson.errorCode, 'INVALID_IMAGE_DATA_URL');

  const mcpCall = () => handler(
    new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/mcp', {
      method: 'POST',
      headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${makeEmulatorJwt({ sub: 'uid_mcp' })}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'herramientaInexistente', arguments: {} } })
    }),
    env
  );
  const m1 = await mcpCall();
  assert.notEqual(m1.status, 429);
  const m2 = await mcpCall();
  assert.equal(m2.status, 429);

  const rondaCall = () => handler(
    new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/ronda', {
      method: 'POST',
      headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${makeEmulatorJwt({ sub: 'uid_ronda' })}` }
    }),
    env
  );
  const r1 = await rondaCall();
  assert.notEqual(r1.status, 429);
  const r2 = await rondaCall();
  assert.equal(r2.status, 429);
});
