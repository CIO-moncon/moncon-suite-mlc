// Cron del Worker: recalcula kpis_portal_v1 con el token de la cuenta de servicio
// (getFirebaseServiceAccessToken, el mismo de la ronda, las alarmas y
// pancha_resumen_diario) y las funciones compartidas del portal. Antes la cron
// llamaba a una función que no existía en su ámbito y el KPI nunca se escribía.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import worker, { createPanchaWorkerHandler, ejecutarCron } from '../src/index.ts';
import { calcularKpisPortal } from '../../js/equipos-maestro.js';
import { leerFuentesCiclos, calcularFueraDeCiclo, calcularDynamox } from '../../js/kpis-compartidos-core.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AHORA = Date.parse('2026-12-27T12:00:00Z');
const DB = 'https://rtdb.test';

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' }
});
const SA = JSON.stringify({ client_email: 'cron@proyecto.iam.gserviceaccount.com', private_key: privateKey });

function datos() {
  return {
    activos_criticos: {
      MH1001: { criticidad: 'CRITICO', area: 'CHANCADO' },
      MH1002: { criticidad: 'ALERTA', area: 'CHANCADO' },
      MH1003: { area: 'MOLIENDA' },
      NO_MH: { criticidad: 'CRITICO' }
    },
    moncon_hallazgos_v4: {
      a: { equipo: 'MH1001', estado: 'ACTIVO' },
      b: { equipo: 'MH1001' },
      c: { equipo: 'MH1002', estado: 'Atendida' },
      d: { equipo: 'mh 1003', estado: 'ACTIVO' },
      e: { equipo: 'ZZ9', estado: 'ACTIVO' },
      f: { mh: 'MH1003', estado: 'Resuelta', fallaEvitada: true, horasEvitadas: 6 }
    },
    moncon_ciclos_config_v3: {
      MH1001: { ciclo: 30, area: 'CHANCADO' },
      MH1002: { ciclo: 30, area: 'CHANCADO' }
    },
    ciclos_registros_v2: {
      r1: { e: 'MH1001', fechaIso: '2026-12-20', r: 1, a: 'CHANCADO' },
      r2: { e: 'MH1002', fechaIso: '2026-09-01', r: 1, a: 'CHANCADO' }
    },
    moncon_sensores_dynamox_v1: {
      s1: { equipo: 'MH1001', id: 'DYN-1' }
    }
  };
}

function crearFetch(db, { falla = {} } = {}) {
  const llamadas = [];
  const fetchImpl = async (url, opciones = {}) => {
    const u = new URL(url);
    const metodo = opciones.method || 'GET';
    llamadas.push({ url: u, metodo, body: opciones.body });
    if (u.origin === 'https://oauth2.googleapis.com') {
      return new Response(JSON.stringify({ access_token: 'tok-cron', expires_in: 3600 }), { status: 200 });
    }
    if (u.origin !== DB) return new Response('{}', { status: 200 });
    const nodo = decodeURIComponent(u.pathname.replace(/^\/+/, '').replace(/\.json$/, ''));
    const clave = `${metodo} ${nodo}`;
    if (falla[clave]) return new Response('fallo', { status: falla[clave] });
    if (metodo === 'GET') {
      const val = nodo.split('/').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), db);
      return new Response(JSON.stringify(val === undefined ? null : val), { status: 200 });
    }
    if (metodo === 'PATCH') {
      const actual = (db[nodo] && typeof db[nodo] === 'object') ? db[nodo] : {};
      db[nodo] = { ...actual, ...JSON.parse(opciones.body) };
    }
    return new Response(opciones.body || 'null', { status: 200 });
  };
  return { fetchImpl, llamadas };
}

function envServicio(extra = {}) {
  return { FIREBASE_DB_URL: DB, FIREBASE_PROJECT_ID: 'p', FIREBASE_SERVICE_ACCOUNT_JSON: SA, DEV_MODE: 'false', ...extra };
}

async function capturarConsola(fn) {
  const logs = { log: [], warn: [], error: [] };
  const orig = { log: console.log, warn: console.warn, error: console.error };
  for (const k of Object.keys(logs)) console[k] = (...a) => logs[k].push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '));
  try { await fn(); } finally { Object.assign(console, orig); }
  return logs;
}

test('la cron pide el token a la cuenta de servicio y escribe kpis_portal_v1 con PATCH', async () => {
  const db = datos();
  db.kpis_portal_v1 = { fallasEvitadas: 7, horasEvitadas: 40, historial_informes: { total: 9 } };
  const { fetchImpl, llamadas } = crearFetch(db);
  const handler = createPanchaWorkerHandler({ fetchImpl, nowFn: () => AHORA });
  const logs = await capturarConsola(() => ejecutarCron(handler, { cron: '0 */2 * * *' }, envServicio()));

  const oauth = llamadas.filter((l) => l.url.origin === 'https://oauth2.googleapis.com');
  // getFirebaseServiceAccessToken (sin cambios): las lecturas en paralelo pueden pedir
  // más de un token antes de que se llene la caché; todas van a la cuenta de servicio.
  assert.ok(oauth.length >= 1, 'pide el token con la cuenta de servicio');
  for (const l of oauth) assert.match(l.body, /grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=/);
  const rtdb = llamadas.filter((l) => l.url.origin === DB);
  assert.ok(rtdb.length > 0);
  for (const l of rtdb) assert.equal(l.url.searchParams.get('access_token'), 'tok-cron', `${l.metodo} ${l.url.pathname} usa el token de servicio`);

  const escrituras = rtdb.filter((l) => l.url.pathname === '/kpis_portal_v1.json');
  assert.equal(escrituras.length, 1);
  assert.equal(escrituras[0].metodo, 'PATCH', 'PATCH: no borra los demás campos del nodo');
  const payload = JSON.parse(escrituras[0].body);
  assert.deepEqual(Object.keys(payload).sort(), ['calculadoEn', 'criticosActivos', 'dynamox', 'equiposCiclo', 'hallazgosActivos']);
  assert.equal(payload.calculadoEn, new Date(AHORA).toISOString());
  assert.equal('fallasEvitadas' in payload, false, 'fallasEvitadas la calcula el portal (calcularRoiFallasEvitadas)');
  assert.equal('horasEvitadas' in payload, false);

  // Críticos y hallazgos: mismo conteo que calcularKpisPortal (equipos-maestro.contarEquipos).
  const portal = calcularKpisPortal({ activosCriticos: datos().activos_criticos, hallazgos: datos().moncon_hallazgos_v4 });
  assert.deepEqual(payload.criticosActivos, portal.criticosActivos);
  assert.deepEqual(payload.hallazgosActivos, portal.hallazgosActivos);
  assert.equal(payload.criticosActivos.valor, 1);
  assert.equal(payload.criticosActivos.enAlerta, 1);
  assert.equal(payload.criticosActivos.universoTotal, 3);
  assert.equal(payload.hallazgosActivos.valor, 3, 'Atendida y Resuelta quedan fuera (esHallazgoAbierto)');
  assert.equal(payload.hallazgosActivos.equiposUnicos, 2);

  // Ciclos y Dynamox: kpis-compartidos-core, la regla de ciclos.html y Dynamox.
  const store = {
    read: async (n) => datos()[n] ?? null,
    queryRange: async (n) => datos()[n] ?? null
  };
  const fuentes = await leerFuentesCiclos(store, { ahoraMs: AHORA });
  const ciclo = calcularFueraDeCiclo(fuentes);
  assert.equal(payload.equiposCiclo.regla, 'ciclos-indice', 'index.html solo usa equiposCiclo con esta regla');
  assert.equal(payload.equiposCiclo.universo, 'ruta_ciclo');
  assert.equal(payload.equiposCiclo.valor, ciclo.totalUniverso);
  assert.equal(payload.equiposCiclo.dentroCiclo, ciclo.enCiclo);
  assert.equal(payload.equiposCiclo.fueraCiclo, ciclo.totalFueraDeCiclo);
  assert.equal(payload.equiposCiclo.sinMedicion, ciclo.sinMedicion);
  assert.equal(payload.equiposCiclo.fechaReferencia, ciclo.fechaReferencia);
  assert.deepEqual(payload.dynamox, JSON.parse(JSON.stringify(calcularDynamox(fuentes.dynamoxRaw, { ahora: new Date(AHORA) }))));

  // El nodo conserva lo que no escribe la cron.
  assert.equal(db.kpis_portal_v1.fallasEvitadas, 7);
  assert.equal(db.kpis_portal_v1.horasEvitadas, 40);
  assert.equal(db.kpis_portal_v1.historial_informes.total, 9);

  assert.ok(logs.log.some((l) => l.includes('[Pancha Cron] kpis_portal_v1:')));
  assert.ok(logs.log.some((l) => l.includes('[Pancha Cron] Ronda:')), 'la ronda corre después');
  assert.deepEqual(logs.error, []);
});

test('si la escritura de kpis_portal_v1 falla, se registra el error y la ronda corre igual', async () => {
  const { fetchImpl } = crearFetch(datos(), { falla: { 'PATCH kpis_portal_v1': 500 } });
  const handler = createPanchaWorkerHandler({ fetchImpl, nowFn: () => AHORA });
  const logs = await capturarConsola(() => ejecutarCron(handler, { cron: 'x' }, envServicio()));
  assert.ok(logs.error.some((l) => l.includes('Error recalculando kpis_portal_v1') && l.includes('RTDB_HTTP_500')), logs.error.join('\n'));
  assert.ok(logs.log.some((l) => l.includes('[Pancha Cron] Ronda:')));
});

test('si no se pueden leer los hallazgos no escribe un 0: registra el error y sigue con la ronda', async () => {
  const { fetchImpl, llamadas } = crearFetch(datos(), { falla: { 'GET moncon_hallazgos_v4': 503 } });
  const handler = createPanchaWorkerHandler({ fetchImpl, nowFn: () => AHORA });
  const logs = await capturarConsola(() => ejecutarCron(handler, { cron: 'x' }, envServicio()));
  assert.equal(llamadas.filter((l) => l.url.pathname === '/kpis_portal_v1.json' && l.metodo !== 'GET').length, 0);
  assert.ok(logs.error.some((l) => l.includes('RTDB_HTTP_503')), logs.error.join('\n'));
  assert.ok(logs.log.some((l) => l.includes('[Pancha Cron] Ronda:')));
});

test('si el token de servicio falla, se registra el error y la ronda se intenta igual', async () => {
  const base = crearFetch(datos());
  const fetchImpl = async (url, op) => (String(url).startsWith('https://oauth2.googleapis.com')
    ? new Response('no', { status: 401 })
    : base.fetchImpl(url, op));
  const handler = createPanchaWorkerHandler({ fetchImpl, nowFn: () => AHORA });
  const logs = await capturarConsola(() => ejecutarCron(handler, { cron: 'x' }, envServicio()));
  assert.ok(logs.error.some((l) => l.includes('Error recalculando kpis_portal_v1') && l.includes('OAUTH_HTTP_401')), logs.error.join('\n'));
  assert.ok(logs.log.some((l) => l.includes('[Pancha Cron] Ronda:')) || logs.warn.some((l) => l.includes('Error en la ronda de turno')));
});

test('sin cuenta de servicio no intenta escribir y lo deja en el log', async () => {
  const { fetchImpl, llamadas } = crearFetch(datos());
  const handler = createPanchaWorkerHandler({ fetchImpl, nowFn: () => AHORA });
  const logs = await capturarConsola(() => ejecutarCron(handler, { cron: 'x' }, { FIREBASE_DB_URL: DB, DEV_MODE: 'false' }));
  assert.equal(llamadas.filter((l) => l.metodo === 'PATCH' && l.url.pathname === '/kpis_portal_v1.json').length, 0);
  assert.ok(logs.error.some((l) => l.includes('FIREBASE_SERVICE_ACCOUNT_JSON')));
  assert.ok(logs.log.some((l) => l.includes('[Pancha Cron] Ronda:')) || logs.warn.some((l) => l.includes('Error en la ronda de turno')));
});

test('el scheduled del Worker delega en ejecutarCron, sin @ts-expect-error, cada 2 h', () => {
  assert.equal(typeof worker.scheduled, 'function');
  const src = fs.readFileSync(path.join(raiz, 'src/index.ts'), 'utf8');
  const scheduled = src.slice(src.indexOf('scheduled(event: ScheduledController'));
  assert.match(scheduled, /return ejecutarCron\(defaultHandler, event, env\)/);
  const cron = src.slice(src.indexOf('export async function ejecutarCron'), src.indexOf('const defaultHandler'));
  assert.doesNotMatch(cron, /@ts-expect-error/);
  assert.doesNotMatch(cron, /getFirebaseServiceAccessToken/, 'el token lo pide rtdbRequest dentro del handler');
  assert.match(fs.readFileSync(path.join(raiz, 'wrangler.toml'), 'utf8'), /^crons = \["0 \*\/2 \* \* \*"\]$/m);
});
