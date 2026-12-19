// ============================================================================
// Regla de importación de Excel históricos (Dynamox, Ciclos, SAP, Aceite,
// Mediciones TAG, Hallazgos): solo se agregan registros que NO existen.
// Lo que ya está nunca se reemplaza ni se sobrescribe, aunque el Excel traiga
// otros valores para la misma llave, y nunca se hace set() de un nodo.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  llaveCiclos,
  llaveSap,
  llaveAceite,
  llaveMedicionTag,
  compararRegistrosIncrementales,
  descartarLlavesExistentes,
  rutasSoloNuevas,
  textoResumenImportacion,
  fusionarResumenEquipo,
  partirEnLotes
} from '../js/import-incremental-core.js';
import { construirLecturaDynamox } from '../js/dynamox-core.js';

/** Base RTDB en memoria con update() multiruta (solo escribe las rutas dadas). */
function crearDb(inicial = {}) {
  const datos = JSON.parse(JSON.stringify(inicial));
  const escrituras = [];
  return {
    datos,
    escrituras,
    existe(ruta) {
      return ruta.split('/').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), datos) !== undefined;
    },
    update(patch) {
      Object.entries(patch).forEach(([ruta, valor]) => {
        assert.ok(ruta.split('/').length >= 2, `escritura a la raíz de un nodo: ${ruta}`);
        escrituras.push(ruta);
        const partes = ruta.split('/');
        let o = datos;
        partes.slice(0, -1).forEach((k) => { o[k] = o[k] && typeof o[k] === 'object' ? o[k] : {}; o = o[k]; });
        o[partes[partes.length - 1]] = valor;
      });
    }
  };
}

/** Mismo flujo que prepararVistaPreviaIncremental + ejecutarImportacionIncremental. */
async function importar(db, nodo, nodoHuellas, items) {
  const huellas = db.datos[nodoHuellas] || {};
  let diff = await compararRegistrosIncrementales(items, huellas);
  const existentes = new Set(diff.nuevas.map((n) => n.llave).filter((k) => db.existe(`${nodo}/${k}`)));
  diff = descartarLlavesExistentes(diff, existentes);
  partirEnLotes(rutasSoloNuevas(diff, nodo, nodoHuellas), 500).forEach((lote) => db.update(lote));
  return diff;
}

const CASOS = [
  {
    modulo: 'Ciclos', nodo: 'ciclos_registros_v2', huellas: 'ciclos_huellas_v2',
    original: { e: 'MH2712', fe: '17/12/2026', om: '40001234', ac: 'Inspección Vibración', r: 1, m: '' },
    cambiado: { e: 'MH-2712', fe: '2026-12-17', om: '40001234', ac: 'Inspección  Vibración', r: 0, m: 'Detenido' },
    llave: llaveCiclos
  },
  {
    modulo: 'SAP', nodo: 'sap_ordenes_v2', huellas: 'sap_huellas_v2',
    original: { numeroOrden: '31710101', operacion: '0010', tagEquipo: 'MH2401', estadoSAP: 'LIB NOTI CTEC' },
    cambiado: { numeroOrden: '31710101', operacion: '0010', tagEquipo: 'MH2401', estadoSAP: 'LIB' },
    llave: llaveSap
  },
  {
    modulo: 'Aceite', nodo: 'aceite_muestras_v2', huellas: 'aceite_huellas_v2',
    original: { mh: 'MH2501', compId: 'REDUCTOR', idMuestra: 'LAB-99', fechaIso: '2026-12-01', muestra: { visc: 220 } },
    cambiado: { mh: 'MH2501', compId: 'REDUCTOR', idMuestra: 'LAB-99', fechaIso: '2026-12-01', muestra: { visc: 999 } },
    llave: llaveAceite
  },
  {
    modulo: 'Dynamox', nodo: 'dynamox_lecturas_v2', huellas: 'dynamox_huellas_v2',
    original: { idSensor: 'DYN-50A101', tagEquipo: 'MH2702', fechaUltimaDescarga: '2026-12-17', fechaHoraDescarga: '2026-12-17T12:00:00', nivelBateria: 92 },
    cambiado: { idSensor: 'DYN-50A101', tagEquipo: 'MH2702', fechaUltimaDescarga: '2026-12-17', fechaHoraDescarga: '2026-12-17T12:00:00', nivelBateria: 10, observaciones: 'otro valor' },
    item: (p) => construirLecturaDynamox(p)
  },
  {
    modulo: 'Mediciones TAG', nodo: 'moncon_mediciones_tag_v1', huellas: null,
    original: { equipo: 'MH2705', fecha: '2026-12-10', om: '4001', sections: [{ title: 'Pulleys', rows: [{ v: 1.2 }] }] },
    cambiado: { equipo: 'MH2705', fecha: '2026-12-10', om: '4001', sections: [{ title: 'Pulleys', rows: [{ v: 9.9 }] }] },
    llave: llaveMedicionTag
  }
];

for (const caso of CASOS) {
  test(`${caso.modulo}: reimportar con otros valores para la misma llave no cambia el registro existente`, async () => {
    const aItem = (rec) => (caso.item ? caso.item(rec) : { llave: caso.llave(rec), registro: rec });
    const db = crearDb();

    const primera = await importar(db, caso.nodo, caso.huellas, [aItem(caso.original)]);
    assert.equal(primera.nuevas.length, 1);
    const llave = primera.nuevas[0].llave;
    assert.equal(aItem(caso.cambiado).llave, llave, 'misma llave determinista');
    const antes = JSON.stringify(db.datos[caso.nodo][llave]);

    const n = db.escrituras.length;
    const segunda = await importar(db, caso.nodo, caso.huellas, [aItem(caso.cambiado)]);
    assert.equal(segunda.nuevas.length, 0);
    assert.equal(segunda.yaExistian.length, 1);
    assert.equal(db.escrituras.length, n, 'no se escribe nada');
    assert.equal(JSON.stringify(db.datos[caso.nodo][llave]), antes, 'el registro existente queda igual');
    assert.equal(textoResumenImportacion(segunda), '0 nuevas, 1 ya existía (omitida)');
  });
}

test('una llave que existe en el nodo pero falta en el índice de huellas también se omite', async () => {
  const rec = { e: 'MH2712', fe: '2026-12-17', om: '1', ac: 'Vib', r: 1 };
  const k = llaveCiclos(rec);
  const db = crearDb({ ciclos_registros_v2: { [k]: { ...rec, r: 0, nota: 'cargado a mano' } } });
  const diff = await importar(db, 'ciclos_registros_v2', 'ciclos_huellas_v2', [{ llave: k, registro: rec }]);
  assert.equal(diff.nuevas.length, 0);
  assert.equal(db.datos.ciclos_registros_v2[k].nota, 'cargado a mano');
});

test('importación mixta: agrega solo las nuevas, con rutas por llave y nunca la raíz del nodo', async () => {
  const viejo = { numeroOrden: '1', operacion: '0010', estadoSAP: 'LIB' };
  const db = crearDb();
  await importar(db, 'sap_ordenes_v2', 'sap_huellas_v2', [{ llave: llaveSap(viejo), registro: viejo }]);
  const filas = [
    { ...viejo, estadoSAP: 'CTEC' },
    { numeroOrden: '2', operacion: '0010', estadoSAP: 'LIB' },
    { numeroOrden: '3', operacion: '0010', estadoSAP: 'LIB' }
  ].map((r) => ({ llave: llaveSap(r), registro: r }));
  const diff = await importar(db, 'sap_ordenes_v2', 'sap_huellas_v2', filas);
  assert.equal(textoResumenImportacion(diff), '2 nuevas, 1 ya existía (omitida)');
  assert.equal(db.datos.sap_ordenes_v2[llaveSap(viejo)].estadoSAP, 'LIB');
  assert.equal(Object.keys(db.datos.sap_ordenes_v2).length, 3);
  assert.ok(db.escrituras.every((r) => r.split('/').length === 2));
});

test('el resumen por equipo nunca retrocede la última medición', () => {
  const actual = { mh: 'MH2712', ultimaMedicion: '2026-12-15', ultimaOm: 'OM-NUEVA' };
  assert.deepEqual(fusionarResumenEquipo(actual, { mh: 'MH2712', ultimaMedicion: '2026-11-01', ultimaOm: 'OM-VIEJA' }), {});
  const avance = fusionarResumenEquipo(actual, { mh: 'MH2712', ultimaMedicion: '2026-12-18', ultimaOm: 'OM-X' });
  assert.equal(avance.ultimaMedicion, '2026-12-18');
  assert.equal(avance.ultimaOm, 'OM-X');
  assert.equal(avance.mh, undefined);
});

test('ningún importador de Excel sobrescribe: motor e importadores usan solo nuevas', () => {
  const motor = fs.readFileSync('js/import-incremental.js', 'utf8');
  assert.match(motor, /rutasSoloNuevas\(definitivo, nodoRegistros, nodoHuellas\)/);
  assert.match(motor, /llavesExistentesEnNodo\(nodoRegistros/);
  assert.equal(/await set\(|\bset\(ref/.test(motor), false, 'el motor no usa set()');
  assert.equal(/diff\.modificadas\b(?!\s*:)/.test(motor), false, 'el motor no escribe modificadas');

  for (const archivo of ['js/ciclos.js', 'js/control-sap.js', 'js/analisis-aceite.js', 'js/dynamox.js']) {
    const js = fs.readFileSync(archivo, 'utf8');
    assert.equal(/diff\.modificadas/.test(js), false, `${archivo} no debe grabar filas modificadas`);
    assert.match(js, /diff\.nuevas\.length === 0/, `${archivo} no graba si no hay nuevas`);
    assert.match(js, /textoResumenImportacion\(/, `${archivo} muestra "X nuevas, Y ya existían"`);
  }

  const tag = fs.readFileSync('js/mediciones-tag.js', 'utf8');
  assert.match(tag, /b\.id = llaveMedicionTag\(b\)/);
  assert.match(tag, /const nuevos = unicos\.filter\(\(_, idx\) => !existe\[idx\]\)/);

  const hall = fs.readFileSync('js/hallazgos.js', 'utf8');
  assert.match(hall, /H-XLS-\$\{item\.equipo\}-.*hashCortoDeterminista\(key\)/);
  assert.equal(/'H-XLS-' \+ Date\.now\(\)/.test(hall), false, 'ID de hallazgo importado determinista');
});
