// CSV de tendencias exportados desde Dynamox (menú ≡ → Download data as CSV)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  leerCsvTendencia,
  tipoCsvDynamox,
  sugerirMetrica,
  pistasDelNombre,
  candidatosSensor,
  lecturasDiariasTendencia,
  fechaCsv
} from '../js/dynamox-tendencias-core.js';
import { construirLecturaDynamox, registrosVibracionDynamox } from '../js/dynamox-core.js';

const TENDENCIA = fs.readFileSync(new URL('./fixtures/dynamox-tendencia-muestra.csv', import.meta.url), 'utf8');
const ESPECTRO = fs.readFileSync(new URL('./fixtures/dynamox-espectro-muestra.csv', import.meta.url), 'utf8');
const SENSOR = { idSensor: 'DY-0001', tagEquipo: 'MH3304', puntoMedicion: '01 Soporte trasero derecho' };

test('reconoce el CSV real de tendencia y el de espectro', () => {
  const t = leerCsvTendencia(TENDENCIA);
  assert.equal(t.tipo, 'tendencia');
  assert.equal(t.filas.length, 19);
  assert.equal(t.filas[0].dia, '2025-01-01');
  assert.ok(Math.abs(t.filas[0].x - 180.515) < 0.01);
  const e = leerCsvTendencia(ESPECTRO);
  assert.equal(e.tipo, 'espectro');
  assert.equal(e.filas.length, 0);
  assert.equal(tipoCsvDynamox(['Foo', 'Bar']), null);
});

test('fechas en los formatos de Dynamox', () => {
  assert.deepEqual(fechaCsv('2025-07-17 20:00:10'), { dia: '2025-07-17', iso: '2025-07-17T20:00:10' });
  assert.equal(fechaCsv('16/09/2026 01:02').dia, '2026-09-16');
  assert.equal(fechaCsv('texto'), null);
});

test('sugiere métrica por nombre y por magnitud', () => {
  const { filas } = leerCsvTendencia(TENDENCIA);
  assert.equal(sugerirMetrica('MH3304_01_temp.csv', filas).metrica, 'temperatura');
  assert.equal(sugerirMetrica('chart.csv', filas).metrica, 'velocidad');
  assert.equal(sugerirMetrica('chart.csv', [{ x: 30, y: 32, z: 35 }]).metrica, 'temperatura');
  assert.equal(sugerirMetrica('chart.csv', [{ x: 0.4, y: 0.6, z: 1.2 }]).metrica, '');
});

test('pistas del nombre y candidatos del inventario', () => {
  assert.deepEqual(pistasDelNombre('MH3304_01_vel.csv'), { mh: 'MH3304', punto: '01' });
  assert.equal(pistasDelNombre('chart (1).csv').mh, '');
  const inv = [SENSOR, { idSensor: 'DY-0002', tagEquipo: 'MH3304', puntoMedicion: '02 Soporte trasero izquierdo' }, { idSensor: 'DY-9', tagEquipo: 'MH2702', puntoMedicion: '01' }];
  assert.equal(candidatosSensor(inv, { mh: 'MH3304', punto: '01' }).length, 1);
  assert.equal(candidatosSensor(inv, { mh: 'MH3304', punto: '' }).length, 2);
  assert.equal(candidatosSensor(inv, {}).length, 0);
});

test('un registro por día con el máximo de cada eje; llaves estables y leídas por 360°', () => {
  const filas = [
    { dia: '2026-12-01', iso: '2026-12-01T01:00:00', x: 100, y: 10, z: 90 },
    { dia: '2026-12-01', iso: '2026-12-01T13:00:00', x: 120, y: 12, z: 80 },
    { dia: '2026-12-02', iso: '2026-12-02T01:00:00', x: 110, y: 11, z: 130 }
  ];
  const lect = lecturasDiariasTendencia(filas, { sensor: SENSOR, metrica: 'velocidad' });
  assert.equal(lect.length, 2);
  assert.equal(lect[0].ejeX, 120);
  assert.equal(lect[0].rms, 120);
  assert.equal(lect[0].muestras, 2);
  assert.equal(lect[1].rms, 130);
  const a = lect.map((l) => construirLecturaDynamox(l).llave);
  const b = lecturasDiariasTendencia(filas, { sensor: SENSOR, metrica: 'velocidad' }).map((l) => construirLecturaDynamox(l).llave);
  assert.deepEqual(a, b);
  assert.equal(new Set(a).size, 2);
  const temp = lecturasDiariasTendencia(filas, { sensor: SENSOR, metrica: 'temperatura' }).map((l) => construirLecturaDynamox(l).llave);
  assert.ok(!temp.some((k) => a.includes(k)), 'velocidad y temperatura del mismo día no chocan');
  const reg = registrosVibracionDynamox(lect.map((l) => construirLecturaDynamox(l).registro), [SENSOR]);
  assert.equal(reg.length, 2);
  assert.equal(reg[1].points[0].vib, 130);
  assert.deepEqual(lecturasDiariasTendencia(filas, { sensor: SENSOR, metrica: 'nada' }), []);
});

test('nombre de archivo listo para Importar se reconoce de vuelta', async () => {
  const { nombreArchivoListo } = await import('../js/dynamox-tendencias-core.js');
  const nombre = nombreArchivoListo(SENSOR, 'velocidad');
  assert.equal(nombre, 'MH3304_01_vel.csv');
  assert.deepEqual(pistasDelNombre(nombre), { mh: 'MH3304', punto: '01' });
  assert.equal(sugerirMetrica(nombreArchivoListo(SENSOR, 'aceleracion'), []).metrica, 'aceleracion');
  assert.equal(nombreArchivoListo({ tagEquipo: 'PP7530', puntoMedicion: 'Motor' }, 'temperatura'), 'PP7530_temp.csv');
});

test('días con el equipo detenido se marcan y no entran a 360°', () => {
  const { filas } = leerCsvTendencia(TENDENCIA);
  const extra = [...filas, { dia: '2025-02-10', iso: '2025-02-10T01:00:00', x: 0.5, y: 0.6, z: 0.7 }];
  const lect = lecturasDiariasTendencia(extra, { sensor: SENSOR, metrica: 'velocidad' });
  const det = lect.filter((l) => l.equipoDetenido);
  assert.equal(det.length, 1);
  assert.equal(det[0].rms, undefined);
  const reg = registrosVibracionDynamox(lect.map((l) => construirLecturaDynamox(l).registro), [SENSOR]);
  assert.equal(reg.length, lect.length - 1);
  const temp = lecturasDiariasTendencia([{ dia: '2025-01-01', iso: '', x: 2, y: 2, z: 2 }, { dia: '2025-01-02', iso: '', x: 40, y: 40, z: 40 }, { dia: '2025-01-03', iso: '', x: 41, y: 41, z: 41 }], { sensor: SENSOR, metrica: 'temperatura' });
  assert.ok(!temp.some((l) => l.equipoDetenido), 'la temperatura no marca detenciones');
});
