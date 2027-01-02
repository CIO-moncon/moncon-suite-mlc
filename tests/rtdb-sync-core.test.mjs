// Copia local con sincronización incremental (ahorro de descargas RTDB): plan,
// claves nuevas por MH, marca por fecha, invalidación por usuario/versión/semana,
// sin red y sin IndexedDB. El resultado final es igual a una lectura completa.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  TTL_SYNC, VERSION_COPIA_SYNC, planSincronizacion, copiaValida, ultimaClave, marcaMaximaCampo,
  planPorEquipo, fusionarDeltaPorEquipo, fusionarDeltaPlano, copiaCompleta, ejecutarSincronizacion, enTandas
} from '../js/rtdb-sync-core.js';

const H = 3600000; const D = 24 * H; const T0 = Date.UTC(2027, 0, 1, 12);
const clon = (x) => JSON.parse(JSON.stringify(x));
const leer = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

// Base falsa con las mismas reglas de consulta que la RTDB (orderByKey/startAfter, orderByChild/startAt).
function base(datos) {
  const llamadas = [];
  return {
    datos, llamadas,
    completo: async () => { llamadas.push(['completo']); return clon(datos); },
    deltaEquipo: async (mh, desde) => {
      llamadas.push(['equipo', mh, desde]);
      const n = datos[mh]; if (!n) return null;
      const out = {}; for (const k of Object.keys(n).sort()) if (!desde || k > desde) out[k] = clon(n[k]);
      return Object.keys(out).length ? out : null;
    },
    deltaPlano: async (marca) => {
      llamadas.push(['plano', marca]);
      const out = {}; for (const [k, v] of Object.entries(datos)) if (!marca || (typeof v.fechaIso === 'string' && v.fechaIso >= marca)) out[k] = clon(v);
      return out;
    }
  };
}
function idbFalsa() { let fila = null; return { leer: async () => (fila ? clon(fila) : null), guardar: async (c) => { fila = clon(c); }, get fila() { return fila; } }; }
function deps(b, idb, t, extra = {}) {
  const recibidos = [];
  return { recibidos, d: { leerCopia: idb.leer, guardarCopia: idb.guardar, leerCompleto: b.completo, leerDeltaEquipo: b.deltaEquipo, leerDeltaPlano: b.deltaPlano, avisar: (v, i) => recibidos.push([clon(v), i]), ahora: () => t.v, ...extra } };
}

test('plan: sin copia, otro usuario, otra versión o semana vencida → completa; 6 h → incremental; vigente → ninguna', () => {
  const c = copiaCompleta({ a: 1 }, { uid: 'u1', ahora: T0 });
  assert.equal(planSincronizacion({ copia: null, uid: 'u1', ahora: T0 }), 'completa');
  assert.equal(planSincronizacion({ copia: c, uid: 'u2', ahora: T0 + H }), 'completa');
  assert.equal(planSincronizacion({ copia: { ...c, v: VERSION_COPIA_SYNC + 1 }, uid: 'u1', ahora: T0 + H }), 'completa');
  assert.equal(planSincronizacion({ copia: c, uid: 'u1', ahora: T0 + 7 * D }), 'completa');
  assert.equal(planSincronizacion({ copia: c, uid: 'u1', ahora: T0 - 10 * 60000 }), 'completa', 'copia del futuro (reloj adelantado)');
  assert.equal(planSincronizacion({ copia: c, uid: 'u1', ahora: T0 + H }), 'ninguna');
  assert.equal(planSincronizacion({ copia: c, uid: 'u1', ahora: T0 + 6 * H }), 'incremental');
  assert.equal(planSincronizacion({ copia: c, uid: 'u1', ahora: T0 + H, forzar: true }), 'incremental', '«Actualizar ahora» pide lo nuevo');
  assert.equal(copiaValida(c, 'u1'), true); assert.equal(copiaValida({ ...c, mapa: null }, 'u1'), false);
  assert.equal(TTL_SYNC.completo, 7 * D);
});

test('utilidades: última clave, marca por campo, MH extra, fusión sin mutar, tandas', () => {
  assert.equal(ultimaClave({ IMP_MH1_2026_a: 1, IMP_MH1_2027_b: 1, r9: 1 }), 'r9');
  assert.equal(ultimaClave(null), '');
  assert.equal(marcaMaximaCampo({ a: { fechaIso: '2026-12-01T08' }, b: { fechaIso: '2026-12-31T08' }, c: {} }, 'fechaIso'), '2026-12-31T08');
  assert.deepEqual(planPorEquipo({ MH1: { k1: {}, k2: {} } }, ['MH1', 'MH2', '_x']), { MH1: 'k2', MH2: '' });
  const m = { MH1: { k1: { v: 1 } } }; const f = fusionarDeltaPorEquipo(m, { MH1: { k2: { v: 2 } }, MH2: { j: {} }, MH3: {} });
  assert.deepEqual(m, { MH1: { k1: { v: 1 } } }); assert.deepEqual(Object.keys(f.MH1), ['k1', 'k2']); assert.ok(f.MH2); assert.ok(!f.MH3);
  assert.deepEqual(fusionarDeltaPlano({ a: 1 }, { a: 2, b: 3 }), { a: 2, b: 3 });
  assert.deepEqual(enTandas([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});

test('por equipo: completa la 1.ª vez; a las 6 h solo claves nuevas por MH; el resultado es igual a leer todo', async () => {
  const datos = { MH1: { IMP_MH1_2026_12_01_a: { v: 1 }, IMP_MH1_2026_12_15_b: { v: 2 } }, MH2: { IMP_MH2_2026_12_02_c: { v: 3 } } };
  const b = base(datos); const idb = idbFalsa(); const t = { v: T0 };
  let { d, recibidos } = deps(b, idb, t);
  const r1 = await ejecutarSincronizacion(d, { modo: 'equipo', uid: 'u1' });
  assert.equal(r1.plan, 'completa'); assert.deepEqual(r1.mapa, datos); assert.equal(recibidos.length, 1);
  // Llegan mediciones nuevas (MH1 y un MH nuevo del catálogo).
  datos.MH1.IMP_MH1_2027_01_01_z = { v: 9 }; datos.MH3 = { IMP_MH3_2027_01_01_q: { v: 7 } };
  t.v = T0 + H; ({ d, recibidos } = deps(b, idb, t));
  const r2 = await ejecutarSincronizacion(d, { modo: 'equipo', uid: 'u1' });
  assert.equal(r2.plan, 'ninguna', 'dentro de 6 h sale de la copia'); assert.ok(!r2.mapa.MH3);
  t.v = T0 + 7 * H; b.llamadas.length = 0; ({ d, recibidos } = deps(b, idb, t, { mhsExtra: () => ['MH1', 'MH2', 'MH3'] }));
  const r3 = await ejecutarSincronizacion(d, { modo: 'equipo', uid: 'u1' });
  assert.equal(r3.plan, 'incremental'); assert.equal(r3.nuevos, 2);
  assert.deepEqual(r3.mapa, datos, 'igual a una lectura completa');
  assert.ok(!b.llamadas.some((x) => x[0] === 'completo'), 'sin lectura completa');
  assert.deepEqual(b.llamadas.find((x) => x[1] === 'MH1'), ['equipo', 'MH1', 'IMP_MH1_2026_12_15_b']);
  assert.equal(recibidos[0][1].fuente, 'cache'); assert.equal(recibidos[1][1].fuente, 'red');
  assert.equal(idb.fila.completoEn, T0, 'la pasada incremental conserva la fecha de la completa');
  // Una semana después vuelve la completa (recoge ediciones y borrados).
  delete datos.MH2; t.v = T0 + 7 * D; ({ d } = deps(b, idb, t));
  const r4 = await ejecutarSincronizacion(d, { modo: 'equipo', uid: 'u1' });
  assert.equal(r4.plan, 'completa'); assert.ok(!r4.mapa.MH2);
});

test('plano por fechaIso: pide desde la marca (el último día otra vez) y reemplaza por clave', async () => {
  const datos = { a: { fechaIso: '2026-12-30T08:00:00', x: 1 }, b: { fechaIso: '2026-12-31T08:00:00', x: 2 }, viejo: { x: 0 } };
  const b = base(datos); const idb = idbFalsa(); const t = { v: T0 };
  let { d } = deps(b, idb, t);
  await ejecutarSincronizacion(d, { modo: 'plano', campo: 'fechaIso', uid: 'u1' });
  assert.equal(idb.fila.marca, '2026-12-31T08:00:00');
  datos.b.x = 22; datos.c = { fechaIso: '2027-01-01T08:00:00', x: 3 };
  t.v = T0 + 6 * H; b.llamadas.length = 0; ({ d } = deps(b, idb, t));
  const r = await ejecutarSincronizacion(d, { modo: 'plano', campo: 'fechaIso', uid: 'u1' });
  assert.deepEqual(b.llamadas, [['plano', '2026-12-31T08:00:00']]);
  assert.deepEqual(r.mapa, datos); assert.equal(idb.fila.marca, '2027-01-01T08:00:00');
});

test('otro usuario en el mismo navegador: la copia no se usa y se reemplaza', async () => {
  const b = base({ MH1: { k: { v: 1 } } }); const idb = idbFalsa(); const t = { v: T0 };
  await ejecutarSincronizacion(deps(b, idb, t).d, { modo: 'equipo', uid: 'u1' });
  const { d, recibidos } = deps(b, idb, t);
  const r = await ejecutarSincronizacion(d, { modo: 'equipo', uid: 'u2' });
  assert.equal(r.plan, 'completa'); assert.equal(recibidos.length, 1); assert.equal(recibidos[0][1].fuente, 'red'); assert.equal(idb.fila.uid, 'u2');
});

test('sin red: incremental y completa vencida devuelven la copia; sin copia, el error sube', async () => {
  const b = base({ MH1: { k: { v: 1 } } }); const idb = idbFalsa(); const t = { v: T0 };
  await ejecutarSincronizacion(deps(b, idb, t).d, { modo: 'equipo', uid: 'u1' });
  const caida = async () => { throw new Error('offline'); };
  t.v = T0 + 7 * H;
  const r1 = await ejecutarSincronizacion({ ...deps(b, idb, t).d, leerDeltaEquipo: caida }, { modo: 'equipo', uid: 'u1' });
  assert.deepEqual(r1.mapa, { MH1: { k: { v: 1 } } }); assert.ok(r1.error);
  t.v = T0 + 8 * D;
  const r2 = await ejecutarSincronizacion({ ...deps(b, idb, t).d, leerCompleto: caida }, { modo: 'equipo', uid: 'u1' });
  assert.deepEqual(r2.mapa, { MH1: { k: { v: 1 } } });
  await assert.rejects(ejecutarSincronizacion({ ...deps(b, idbFalsa(), t).d, leerCompleto: caida }, { modo: 'equipo', uid: 'u1' }));
});

test('IndexedDB falla (modo privado): lee completo como antes y no se cae', async () => {
  const b = base({ MH1: { k: { v: 1 } } }); const t = { v: T0 };
  const rota = { leer: async () => { throw new Error('IDB'); }, guardar: () => { throw new Error('IDB'); } };
  const r = await ejecutarSincronizacion(deps(b, rota, t).d, { modo: 'equipo', uid: 'u1' });
  assert.equal(r.plan, 'completa'); assert.deepEqual(r.mapa, { MH1: { k: { v: 1 } } });
});

test('cableado: TAG, portal y Seguimientos comparten la copia incremental; el informe mensual ya no baja Dynamox completo en cada vez', () => {
  assert.match(leer('js/grupo-mediana-ui.js'), /sincronizarPorEquipo\(\{\s*clave: 'rtdb_tag_sync_v1'/);
  const portal = leer('js/portal-controlador.js');
  assert.match(portal, /sincronizarPorEquipo\(\{ clave: 'rtdb_tag_sync_v1'/);
  assert.match(portal, /sincronizarPlano\(\{ clave: 'rtdb_dynamox_lecturas_sync_v1'[^)]*campo: 'fechaIso'/);
  assert.doesNotMatch(portal, /leer\('rtdb_dynamox_lecturas_salud'/);
  assert.match(leer('js/seguimientos.js'), /sincronizarPorEquipo\(\{ clave: 'rtdb_tag_sync_v1'/);
  assert.match(leer('firebase-rules.json'), /"dynamox_lecturas_v2"[\s\S]*?"\.indexOn":\s*\[[^\]]*"fechaIso"/, 'índice fechaIso ya publicado');
});

test('pausa de escuchas con la pestaña oculta: 30 min (reabrir una escucha baja todo de nuevo)', async () => {
  const { PAUSA_OCULTA_MS } = await import('../js/rtdb-lectura-core.js');
  assert.equal(PAUSA_OCULTA_MS, 30 * 60 * 1000);
});
