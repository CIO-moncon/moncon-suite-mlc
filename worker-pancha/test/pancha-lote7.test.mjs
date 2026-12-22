// ============================================================================
// worker-pancha/test/pancha-lote7.test.mjs — Lazo cerrado /api/pancha/feedback
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPanchaWorkerHandler } from '../src/index.js';

function b64url(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function makeJwt() {
  const now = Math.floor(Date.now() / 1000);
  return `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({
    aud: 'dashboard-vulnerabilidades-mlc',
    iss: 'https://securetoken.google.com/dashboard-vulnerabilidades-mlc',
    sub: 'uid_lote7',
    email: 'analista@ndtcpf.cl',
    iat: now - 30,
    exp: now + 3600
  })}.`;
}

function jsonRes(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

test('Lote 7: /api/pancha/feedback registra resultadoIntervencion y actualiza precisionTerreno y memoria', async () => {
  const db = new Map();
  let tick = Date.now();
  const fetchImpl = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('/usuarios/') && u.includes('/activo.json')) return jsonRes(true);
    if (u.includes('/roles/') && u.includes('/rol.json')) return jsonRes('analista');
    const pathMatch = u.match(/http:\/\/127\.0\.0\.1:9000\/(.+?)\.json/);
    if (pathMatch) {
      const path = pathMatch[1];
      const method = (opts.method || 'GET').toUpperCase();
      if (method === 'GET') return jsonRes(db.has(path) ? db.get(path) : null);
      if (method === 'PUT') {
        db.set(path, opts.body ? JSON.parse(opts.body) : null);
        return jsonRes(db.get(path));
      }
    }
    return jsonRes({ error: 'UNMOCKED' }, 500);
  };

  const handler = createPanchaWorkerHandler({ fetchImpl, nowFn: () => (tick += 1000) });
  const env = {
    FIREBASE_PROJECT_ID: 'dashboard-vulnerabilidades-mlc',
    FIREBASE_DB_URL: 'http://127.0.0.1:9000',
    ALLOWED_ORIGIN: 'https://cio-moncon.github.io',
    DEV_MODE: 'true',
    ALLOW_EMULATOR_TOKENS: 'true',
    EMULATOR_AUTH_SECRET: 'test-secret'
  };

  const sendFeedback = (payload) => handler(
    new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/feedback', {
      method: 'POST',
      headers: {
        Origin: 'https://cio-moncon.github.io',
        Authorization: `Bearer ${makeJwt()}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    }),
    env
  );

  const r1 = await (await sendFeedback({
    tipo: 'pedir_remedicion',
    mh: 'MH2712',
    resultadoIntervencion: 'confirmada',
    accionId: 'acc_1',
    faenaId: 'mlc'
  })).json();
  assert.equal(r1.ok, true);
  assert.equal(r1.resultadoIntervencion, 'confirmada');
  assert.equal(r1.metrica.precisionTerreno.total, 1);
  assert.equal(r1.metrica.precisionTerreno.confirmadas, 1);
  assert.equal(r1.metrica.precisionTerreno.tasaAciertoPct, 100);

  const r2 = await (await sendFeedback({
    tipo: 'pedir_remedicion',
    mh: 'MH2712',
    resultadoIntervencion: 'falsa_alarma',
    accionId: 'acc_2',
    faenaId: 'mlc'
  })).json();
  assert.equal(r2.ok, true);
  assert.equal(r2.metrica.precisionTerreno.total, 2);
  assert.equal(r2.metrica.precisionTerreno.falsasAlarmas, 1);
  assert.equal(r2.metrica.precisionTerreno.tasaAciertoPct, 50);

  const r3 = await (await sendFeedback({
    tipo: 'pedir_remedicion',
    mh: 'MH2712',
    resultadoIntervencion: 'otro_modo_falla',
    modoFallaReal: 'Desalineamiento en acople',
    correccion: 'Modo real en terreno: Desalineamiento en acople',
    accionId: 'acc_3',
    faenaId: 'faena-demo'
  })).json();
  assert.equal(r3.ok, true);
  assert.equal(r3.metrica.precisionTerreno.total, 3);
  assert.equal(r3.metrica.precisionTerreno.otroModoFalla, 1);
  assert.equal(r3.metrica.precisionTerreno.tasaAciertoPct, 33.3);

  const memKeys = [...db.keys()].filter((k) => k.startsWith('pancha_memoria/MH2712/'));
  assert.equal(memKeys.length, 3);
  const lastMem = db.get(memKeys[memKeys.length - 1]);
  assert.equal(lastMem.tipo, 'post_intervencion');
  assert.equal(lastMem.resultadoIntervencion, 'otro_modo_falla');
  assert.equal(lastMem.modoFallaReal, 'Desalineamiento en acople');
  assert.equal(lastMem.faenaId, 'faena-demo');
});
