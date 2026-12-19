// ============================================================================
// Dynamox — llave determinista por lectura en dynamox_lecturas_v2
// ----------------------------------------------------------------------------
// Causa raíz: la llave antigua (llaveDynamox) se armaba con dyid/serial y
// lastCollection, campos que el Excel de estado de Dynamox no trae. Todas las
// filas quedaban con la llave `_ESTADO` y se pisaban entre sí.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  construirFilasDynamoxDesdeExcel,
  construirLecturaDynamox,
  llaveLecturaDynamox,
  fechaHoraDescargaIso,
  hashCortoDeterminista,
  lecturasDynamoxDeEquipo
} from '../js/dynamox-core.js';
import { llaveDynamox, compararRegistrosIncrementales } from '../js/import-incremental-core.js';

// Mismos encabezados que el Excel de estado que exporta Dynamox (y el ejemplo del módulo)
const HEADERS = ['Asset', 'Spot', 'Serial', 'Model', 'Gateway', 'Last Sync', 'Battery (%)', 'Area'];
const MAPPING = {
  tagEquipo: 'Asset',
  puntoMedicion: 'Spot',
  idSensor: 'Serial',
  modeloSensor: 'Model',
  gatewayAsociado: 'Gateway',
  fechaUltimaDescarga: 'Last Sync',
  nivelBateria: 'Battery (%)',
  area: 'Area'
};
// "Last Sync" llega como serial de Excel (raw: true) con fracción de hora, o como texto
const FILAS = [
  ['MH2702 - Correa Transportadora 2702', 'Motor Lado Acoplo', 'DYN-50A101', 'DynaLogger TcA+', 'GW-AR50-SALA01', 46373.5, 92, 'AR50'],
  ['MH2702 - Correa Transportadora 2702', 'Reductor Eje Alta', 'DYN-50A102', 'DynaLogger HF+', 'GW-AR50-SALA01', 46373.25, 84, 'AR50'],
  ['MH-2712 Correa 2712', 'Descanso Lado Motriz', 'DYN-52B204', 'DynaLogger HF+', '', '17-12-2026 08:15', 16, 'AR52'],
  ['MH2712', 'Descanso Lado Motriz', 'DYN-52B204', 'DynaLogger HF+', '', '18-12-2026 08:15', 15, 'AR52'],
  ['MH3471 - Tambor Magnético 3471', 'Descanso Lado Motriz', 'DYN-82C309', 'DynaLogger TcA+', '', '2026-12-10', 58, 'AR82'],
  ['MH27153 - Correa 27153', 'Polea Cola', 'DYN/54E520', 'DynaLogger TcA+', '', '', 14, 'AR54'],
  ['MH27153 - Correa 27153', 'Polea Cola', 'DYN-54E520', 'DynaLogger TcA+', '', '', 14, 'AR54']
];

function importar(dataRows, ahora) {
  const { rows } = construirFilasDynamoxDesdeExcel(dataRows, HEADERS, MAPPING, { usuario: 'analista', ahora });
  return rows.map((r) => construirLecturaDynamox(r.payload)).filter((i) => i.llave);
}

/** Réplica de update() multiruta: escribe solo las rutas dadas. */
function aplicarUpdate(db, items) {
  const patch = {};
  items.forEach((i) => { patch[i.llave] = i.registro; });
  Object.assign(db, patch);
  return db;
}

test('causa raíz: con la llave antigua todas las filas del Excel caían en la misma llave _ESTADO', () => {
  const { rows } = construirFilasDynamoxDesdeExcel(FILAS, HEADERS, MAPPING);
  const llavesViejas = new Set(rows.map((r) => llaveDynamox(r.payload)));
  assert.equal(llavesViejas.size, 1);
  assert.equal([...llavesViejas][0], '_ESTADO');
});

test('cada fila del Excel real tiene su propia llave y no se pisan al importar', async () => {
  const items = importar(FILAS, 1);
  assert.equal(items.length, FILAS.length);
  assert.equal(new Set(items.map((i) => i.llave)).size, FILAS.length, 'una llave por lectura');

  const diff = await compararRegistrosIncrementales(items, {});
  assert.equal(diff.nuevas.length, FILAS.length);

  const db = aplicarUpdate({}, diff.nuevas);
  assert.equal(Object.keys(db).length, FILAS.length);
  // El mismo sensor en dos descargas distintas son dos lecturas
  const mh2712 = lecturasDynamoxDeEquipo(db, 'MH-2712');
  assert.equal(mh2712.length, 2);
  assert.deepEqual(mh2712.map((l) => l.fechaHoraDescarga).sort(), ['2026-12-17T08:15:00', '2026-12-18T08:15:00']);
});

test('la llave usa sensor + tagEquipo normalizado + fecha y hora + tipo de dato + hash corto', () => {
  const [item] = importar([FILAS[0]], 1);
  assert.equal(item.registro.equipo, 'MH2702');
  assert.equal(item.registro.fechaHoraDescarga, '2026-12-17T12:00:00');
  assert.equal(item.registro.tipoDato, 'ESTADO_SENSOR');
  assert.match(item.llave, /^DYN-50A101_MH2702_2026-12-17T120000_ESTADO_SENSOR_[0-9a-z]{7}$/);
  assert.equal(hashCortoDeterminista('x'), hashCortoDeterminista('x'));
  // tagEquipo escrito distinto → misma llave
  assert.equal(
    llaveLecturaDynamox({ idSensor: 'DYN-1', tagEquipo: 'MH-2712', fechaHoraDescarga: '2026-12-17T08:15:00' }),
    llaveLecturaDynamox({ idSensor: 'dyn-1', tagEquipo: 'mh 2712', fechaHoraDescarga: '17/12/2026 08:15' })
  );
  // Sensores que se sanean igual (DYN/54E520 y DYN-54E520) no chocan gracias al hash
  const items = importar(FILAS.slice(5), 1);
  assert.notEqual(items[0].llave, items[1].llave);
  // Tipos de dato distintos de la misma descarga no chocan
  assert.notEqual(
    llaveLecturaDynamox({ idSensor: 'DYN-1', tagEquipo: 'MH2712', fechaHoraDescarga: '2026-12-17', tipoDato: 'velocidad' }),
    llaveLecturaDynamox({ idSensor: 'DYN-1', tagEquipo: 'MH2712', fechaHoraDescarga: '2026-12-17', tipoDato: 'temperatura' })
  );
});

test('reimportar el mismo Excel no duplica: mismas llaves y cero nuevas', async () => {
  const primera = importar(FILAS, 1000);
  const db = aplicarUpdate({}, primera);
  const huellas = Object.fromEntries((await compararRegistrosIncrementales(primera, {})).nuevas.map((n) => [n.llave, n.huella]));

  const segunda = importar(FILAS, 999999); // otro momento de importación
  assert.deepEqual(segunda.map((i) => i.llave), primera.map((i) => i.llave));
  const diff = await compararRegistrosIncrementales(segunda, huellas);
  assert.equal(diff.nuevas.length, 0);
  aplicarUpdate(db, diff.nuevas);
  assert.equal(Object.keys(db).length, FILAS.length);
});

test('fechaHoraDescargaIso conserva la hora del Excel sin convertir zona', () => {
  assert.equal(fechaHoraDescargaIso(46373.5), '2026-12-17T12:00:00');
  assert.equal(fechaHoraDescargaIso(46373), '2026-12-17');
  assert.equal(fechaHoraDescargaIso('17-12-2026 8:15'), '2026-12-17T08:15:00');
  assert.equal(fechaHoraDescargaIso('2026-12-17T14:30:05Z'), '2026-12-17T14:30:05');
  assert.equal(fechaHoraDescargaIso('12/17/2026 02:30 PM'), '2026-12-17T14:30:00');
  assert.equal(fechaHoraDescargaIso(''), '');
});

test('dynamox.js arma las lecturas con la llave nueva y escribe con update() multiruta', () => {
  const js = fs.readFileSync('js/dynamox.js', 'utf8');
  assert.match(js, /construirLecturaDynamox\(r\.payload/);
  assert.equal(/llaveDynamox\(/.test(js), false, 'no debe usar la llave antigua');
  const motor = fs.readFileSync('js/import-incremental.js', 'utf8');
  assert.match(motor, /await update\(ref\(db\), lote\)/);
  assert.equal(/\bset\(ref\(db, nodoRegistros\)/.test(motor), false);
});
