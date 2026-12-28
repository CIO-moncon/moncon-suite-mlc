import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { aplicarDeltaResumen, marcaMaximaResumen, TTL_LECTURA } from '../js/rtdb-lectura-core.js';
import { aplicarVentanaRegistrosV2, VENTANA_CICLOS } from '../js/ciclos-indice.js';

test('delta de ciclos: mezcla cambios y respeta la ventana de 90 días', () => {
  const hoy = Date.UTC(2026, 11, 21);
  const iso = (d) => new Date(hoy - d * 86400000).toISOString().slice(0, 10);
  const base = { a: { fechaIso: iso(5), actualizadoEn: 100 }, b: { fechaIso: iso(10), actualizadoEn: 200 } };
  const delta = { b: { fechaIso: iso(10), actualizadoEn: 300, x: 1 }, c: { fechaIso: iso(200), actualizadoEn: 400 }, d: { fechaIso: iso(1), actualizadoEn: 500 } };
  const r = aplicarDeltaResumen(base, delta, marcaMaximaResumen(base));
  const v = aplicarVentanaRegistrosV2(r.base, hoy);
  assert.deepEqual(Object.keys(v).sort(), ['a', 'b', 'd']);
  assert.equal(v.b.x, 1);
  assert.equal(r.marca, 500);
  assert.ok(VENTANA_CICLOS.limiteRegistros === 800);
  assert.ok(TTL_LECTURA.ciclosVentanaCompleta === 6 * 60 * 60 * 1000);
});

test('ciclos y portal usan la ventana con delta y las reglas tienen el índice', () => {
  const reglas = JSON.parse(fs.readFileSync(new URL('../firebase-rules.json', import.meta.url), 'utf8')).rules;
  assert.ok(reglas.ciclos_registros_v2['.indexOn'].includes('actualizadoEn'));
  const ciclos = fs.readFileSync(new URL('../js/ciclos.js', import.meta.url), 'utf8');
  const portal = fs.readFileSync(new URL('../js/portal-controlador.js', import.meta.url), 'utf8');
  for (const src of [ciclos, portal]) {
    assert.match(src, /suscribirVentanaDelta\(\{\s*clave: 'rtdb_ciclos_ventana_v3'/);
  }
});

test('SAP: Control SAP, Ciclos, Centro y portal comparten la ventana con delta', () => {
  const reglas = JSON.parse(fs.readFileSync(new URL('../firebase-rules.json', import.meta.url), 'utf8')).rules;
  assert.ok(reglas.sap_ordenes_v2['.indexOn'].includes('actualizadoEn'));
  for (const f of ['../js/control-sap.js', '../js/ciclos.js', '../js/centro-operaciones.js', '../js/portal-controlador.js']) {
    const src = fs.readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.match(src, /clave: 'rtdb_sap_ventana_v3'/, f);
  }
});

test('Control SAP guarda ediciones en el nodo que muestra (v2) y marca actualizadoEn', () => {
  const src = fs.readFileSync(new URL('../js/control-sap.js', import.meta.url), 'utf8');
  assert.match(src, /function nodoOrdenes\(\)/);
  assert.doesNotMatch(src, /update\(ref\(db, `\$\{COLLECTION_PATH\}\/\$\{key\}`\)/);
  assert.match(src, /\[`\$\{NODE_SAP_HUELLAS_V2\}\/\$\{key\}`\]: null/);
  const om = fs.readFileSync(new URL('../js/informes-om.js', import.meta.url), 'utf8');
  assert.match(om, /orderByChild\('numeroOrden'\), equalTo\(om\)/);
});

test('primera importación SAP copia el nodo antiguo a v2 sin borrarlo', () => {
  const src = fs.readFileSync(new URL('../js/control-sap.js', import.meta.url), 'utf8');
  assert.match(src, /async function copiarLegadoAV2\(/);
  assert.match(src, /if \(ordersFuente === 'legacy' && \(res\.escritas \|\| 0\) > 0\)/);
  const cuerpo = src.slice(src.indexOf('async function copiarLegadoAV2('), src.indexOf('async function downloadSampleSapExcel'));
  assert.doesNotMatch(cuerpo, /remove\(|: null/);
});
