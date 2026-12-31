// ============================================================================
// pancha-fuera-de-ciclo.test.mjs — Pancha cuenta "fuera de ciclo" y sensores
// Dynamox con la MISMA regla que Control de Ciclos y el módulo Dynamox.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { ejecutarHerramientaMcp } from '../src/agentes/herramientas-mcp.ts';
import { responderPreguntaCifraDirecta } from '../src/agentes/normas-calculo.ts';
import { hoySantiagoIso } from '../src/agentes/kpis-compartidos.ts';
import { createPanchaWorkerHandler } from '../src/index.ts';
import {
  aplicarVentanaRegistrosV2,
  ultimosPorClave,
  ventanaHistorialOm,
  calcularEstadoCiclos,
  resumirKpisCiclos,
  VENTANA_CICLOS
} from '../../js/ciclos-indice.js';

// Fechas relativas a hoy (America/Santiago) para que la prueba no envejezca
function haceDias(n) {
  const [y, m, d] = hoySantiagoIso().split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - n));
  return dt.toISOString().slice(0, 10);
}

function datosEjemplo() {
  return {
    activos_criticos: {
      MH9001: { area: 'AREA 49' },
      MH9002: { area: 'AREA 49' },
      MH9003: { area: 'LINEA ELECTRICA' }, // ciclo 90 d por regla de área
      MH9006: { area: 'AREA 49' } // sin medición
    },
    ciclos_registros_v2: {
      r1: { e: 'MH9001', a: 'AREA 49', fe: haceDias(9), fp: haceDias(9), r: 1, om: 'OM1', fechaIso: haceDias(9) },
      r2: { e: 'MH9002', a: 'AREA 49', fe: haceDias(50), fp: haceDias(50), r: 1, om: 'OM2', fechaIso: haceDias(50) },
      r3: { e: 'MH9003', a: 'LINEA ELECTRICA', fe: haceDias(65), fp: haceDias(65), r: 1, om: 'OM3', fechaIso: haceDias(65) },
      r4: { e: 'MH9004', a: 'AREA 49', fe: haceDias(48), fp: haceDias(48), r: 1, om: 'OM4', fechaIso: haceDias(48) },
      r5: { e: 'MH9005', a: 'AREA 49', fe: haceDias(200), fp: haceDias(200), r: 1, om: 'OM5', fechaIso: haceDias(200) },
      r7: { e: 'MH9007', a: 'AREA 49', fe: '', fp: haceDias(11), r: 0, om: 'OM7', fechaIso: haceDias(11) }
    },
    moncon_ciclos_config_v3: {
      MH9008: { cycleDays: 28, standby: true },
      _ruf_rul: { x: 1 }
    },
    historial_informes: {
      inf1: { mh: 'MH9004', fechaInspeccion: haceDias(4), puntosTotales: 4, puntosMedidos: 4, numeroOrden: 'OM900' }
    },
    moncon_sensores_dynamox_v1: {
      _gateways: { gw: {} },
      S1: { tagEquipo: 'MH9009', idSensor: 'S1', estadoConexion: 'En línea', gatewayAsociado: 'GW', fechaUltimaDescarga: haceDias(1) },
      S2: { tagEquipo: 'MH9001', idSensor: 'S2', estadoConexion: 'Sin gateway', fechaUltimaDescarga: haceDias(79) }
    },
    // Regla 2026-12-30: solo la OM PROGRAMADA SAP en NOTI/CTEC cierra el ciclo; la
    // planilla, el Informe OM, la emergente de MH9004 y Dynamox parcial son historial.
    sap_ordenes_v2: {
      o1: { numeroOrden: '30001', tagEquipo: 'MH9001', tipoOrden: 'PMS_PROGRAMADO', estadoSAP: 'CTEC', fechaProgramada: haceDias(9) },
      o2: { numeroOrden: '30002', tagEquipo: 'MH9002', tipoOrden: 'PMS_PROGRAMADO', estadoSAP: 'NOTI', fechaProgramada: haceDias(50) },
      o3: { numeroOrden: '30003', tagEquipo: 'MH9003', tipoOrden: 'PMS_PROGRAMADO', estadoSAP: 'CTEC', fechaProgramada: haceDias(65) },
      o4: { numeroOrden: '20004', tagEquipo: 'MH9004', tipoOrden: 'EMERGENTE', estadoSAP: 'NOTI', fechaProgramada: haceDias(4) }
    }
  };
}

function storeSinConsultas(db) {
  return { async read(p) { return db[p] ?? null; }, async write() { return true; } };
}

// Cifra que muestra ciclos.html con los mismos datos (js/ciclos-indice.js)
function cifraModuloCiclos(db) {
  const est = calcularEstadoCiclos({
    activosRaw: db.activos_criticos,
    registrosRaw: Object.values(aplicarVentanaRegistrosV2(db.ciclos_registros_v2)),
    configRaw: db.moncon_ciclos_config_v3,
    historialRaw: ventanaHistorialOm(db.historial_informes),
    dynamoxRaw: db.moncon_sensores_dynamox_v1,
    sapRaw: db.sap_ordenes_v2,
    refDateStr: hoySantiagoIso()
  });
  return resumirKpisCiclos(est.list);
}

test('equiposFueraDeCiclo usa la regla y el universo de Control de Ciclos', async () => {
  const db = datosEjemplo();
  const res = await ejecutarHerramientaMcp('equiposFueraDeCiclo', {}, { store: storeSinConsultas(db) });
  const modulo = cifraModuloCiclos(db);
  assert.equal(res.ok, true);
  assert.equal(res.data.regla, 'ciclos-indice');
  assert.equal(res.data.totalFueraDeCiclo, modulo.fueraDeCiclo);
  assert.equal(res.data.totalUniverso, modulo.total);
  assert.equal(res.data.sinMedicion, modulo.sinMedicion);
  assert.equal(res.data.totalFueraDeCiclo, 1);
  assert.equal(res.data.totalUniverso, 8);
  assert.deepEqual(res.data.equipos.map((e) => e.mh), ['MH9002']);
});

test('equiposFueraDeCiclo pide a RTDB la misma ventana que ciclos.html cuando el store admite consultas', async () => {
  const db = datosEjemplo();
  const pedidas = [];
  const store = {
    ...storeSinConsultas(db),
    async queryRange(node, params) {
      pedidas.push({ node, ...params });
      if (node === 'ciclos_registros_v2') return aplicarVentanaRegistrosV2(db[node]);
      if (params.orderBy === 'fechaInspeccion') return ventanaHistorialOm(db[node]);
      return ultimosPorClave(db[node], params.limitToLast);
    }
  };
  const res = await ejecutarHerramientaMcp('equiposFueraDeCiclo', { area: 'AREA 49' }, { store });
  const q = pedidas.find((p) => p.node === 'ciclos_registros_v2');
  assert.equal(q.orderBy, 'fechaIso');
  assert.equal(q.limitToLast, 800);
  assert.match(q.startAt, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(pedidas.some((p) => p.node === 'historial_informes' && p.orderBy === 'fechaInspeccion' && p.limitToLast === 400));
  assert.ok(pedidas.some((p) => p.node === 'sap_ordenes_v2' && p.limitToLast === 600));
  assert.equal(res.data.area, 'AREA 49');
  assert.equal(res.data.totalFueraDeCiclo, 1);
});

test('Pregunta "¿Cuántos equipos están fuera de ciclo?" responde la cifra de Ciclos sin LLM', async () => {
  const db = datosEjemplo();
  const r = await responderPreguntaCifraDirecta('¿Cuántos equipos están fuera de ciclo?', storeSinConsultas(db), ejecutarHerramientaMcp);
  assert.equal(r.directo, true);
  assert.match(r.respuesta, /1 de 8 equipos en ruta de ciclo/);
  assert.match(r.respuesta, /4 sin medición/);
});

test('estadoDynamox global cuenta sensores por tagEquipo como el módulo Dynamox', async () => {
  const db = datosEjemplo();
  const res = await ejecutarHerramientaMcp('estadoDynamox', {}, { store: storeSinConsultas(db) });
  assert.equal(res.data.sensores, 2);
  assert.equal(res.data.equipos, 2);
  assert.equal(res.data.sinGateway, 1);
  const r = await responderPreguntaCifraDirecta('¿Cuántos sensores Dynamox hay?', storeSinConsultas(db), ejecutarHerramientaMcp);
  assert.match(r.respuesta, /2 sensores en 2 equipos MH/);
});

test('POST /api/pancha/agente responde la pregunta de fuera de ciclo con la cifra de Ciclos', async () => {
  const db = datosEjemplo();
  const b64url = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const now = Math.floor(Date.now() / 1000);
  const jwt = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({
    aud: 'dashboard-vulnerabilidades-mlc',
    iss: 'https://securetoken.google.com/dashboard-vulnerabilidades-mlc',
    sub: 'uid_chat', email: 'analista@ndtcpf.cl', iat: now - 60, exp: now + 3600
  })}.`;
  const fetchImpl = async (url) => {
    const u = new URL(String(url));
    const json = (b) => new Response(JSON.stringify(b), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (u.pathname.includes('/usuarios/') && u.pathname.endsWith('/activo.json')) return json(true);
    if (u.pathname.includes('/roles/') && u.pathname.endsWith('/rol.json')) return json('analista');
    const node = decodeURIComponent(u.pathname.replace(/^\//, '').replace(/\.json$/, ''));
    let val = db[node] ?? null;
    if (val && u.searchParams.get('orderBy') === '"fechaIso"') val = aplicarVentanaRegistrosV2(val);
    else if (val && u.searchParams.get('orderBy') === '"fechaInspeccion"') val = ventanaHistorialOm(val);
    else if (val && u.searchParams.get('limitToLast')) val = ultimosPorClave(val, Number(u.searchParams.get('limitToLast')));
    return json(val);
  };
  const handler = createPanchaWorkerHandler({ fetchImpl });
  const env = {
    FIREBASE_PROJECT_ID: 'dashboard-vulnerabilidades-mlc',
    FIREBASE_DB_URL: 'http://127.0.0.1:9000',
    ALLOWED_ORIGIN: 'https://cio-moncon.github.io',
    RATE_LIMIT_PER_MINUTE: '50',
    RATE_LIMIT_PER_DAY: '500',
    DEV_MODE: 'true',
    ALLOW_EMULATOR_TOKENS: 'true',
    EMULATOR_AUTH_SECRET: 'emu'
  };
  const res = await handler(new Request('https://moncon-pancha-proxy.workers.dev/api/pancha/agente', {
    method: 'POST',
    headers: { Origin: 'https://cio-moncon.github.io', Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: '¿Cuántos equipos están fuera de ciclo?', modulo: 'index' })
  }), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.directo, true);
  assert.match(body.respuesta, /1 de 8 equipos/);
  assert.doesNotMatch(body.respuesta, /NORMAL/);
});
