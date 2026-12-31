// ============================================================================
// ciclos-dynamox-cobertura.test.mjs — Regla del usuario (2026-12-30): una
// lectura Dynamox NO reinicia el ciclo porque no todos los puntos están
// sensorizados. Excepción: equipo 100 % sensorizado (todos los puntos de
// vibración de activos_criticos/{MH}/componentes con sensor asignado y
// reportando dentro del ciclo). Aun así la OM programada SAP prevalece.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';

import { calcularEstadoCiclos } from '../js/ciclos-indice.js';

// Antes del cambio el módulo no existe: cada prueba falla en su aserción.
let pts = {};
try { pts = await import('../js/puntos-equipo-core.js'); } catch { pts = {}; }

const HOY = '2026-12-30';
const componentes = [
  { id: 'c1', nombre: 'Motor LA', tipo: 'vibracion' },
  { id: 'c2', nombre: 'Motor LOA', tipo: 'vibracion' },
  { id: 'c3', nombre: 'Polea motriz', tipo: 'vibracion' },
  { id: 'c4', nombre: 'Temperatura carcasa', tipo: 'termografia' } // no es punto de vibración
];
const activosRaw = { MH9201: { area: 'AREA 49', componentes } };
const sensor = (id, punto, fecha, extra = {}) => ({ idSensor: id, tagEquipo: 'MH9201', puntoMedicion: punto, estadoConexion: 'En línea', fechaUltimaDescarga: fecha, ...extra });

function estado(dynamoxRaw, extra = {}) {
  return calcularEstadoCiclos({ activosRaw, dynamoxRaw, refDateStr: HOY, ...extra }).mapByMh.MH9201;
}

test('100 % sensorizado y reportando: cuenta como medido (Cubierto por Dynamox 100 %)', () => {
  const e = estado({
    s1: sensor('S1', 'Motor LA', '2026-12-28'),
    s2: sensor('S2', 'Motor · LOA', '2026-12-26'),
    s3: sensor('S3', 'Polea motriz', '2026-12-29')
  });
  assert.equal(e.fuenteCierre, 'DYNAMOX_100');
  assert.equal(e.effectiveLastDate, '2026-12-26'); // la descarga más antigua de los 3 puntos
  assert.equal(e.status, 'ALDIA');
  assert.equal(e.etiquetaDynamox, 'Cubierto por Dynamox 100 %');
});

test('Dynamox parcial (2 de 3 puntos): historial, no reinicia el ciclo', () => {
  const e = estado({ s1: sensor('S1', 'Motor LA', '2026-12-28'), s3: sensor('S3', 'Polea motriz', '2026-12-29') });
  assert.equal(e.status, 'SIN_MEDICION');
  assert.equal(e.etiquetaDynamox, 'Dynamox parcial 2/3 puntos');
  assert.deepEqual(e.coberturaDynamox.puntosSinSensor, ['Motor LOA']);
});

test('un sensor sin reportar dentro del ciclo deja la cobertura en parcial', () => {
  const e = estado({
    s1: sensor('S1', 'Motor LA', '2026-12-28'),
    s2: sensor('S2', 'Motor LOA', '2026-11-01'),
    s3: sensor('S3', 'Polea motriz', '2026-12-29')
  });
  assert.equal(e.status, 'SIN_MEDICION');
  assert.equal(e.etiquetaDynamox, 'Dynamox parcial 2/3 puntos');
});

test('sensor FUERA_DE_SERVICIO no cubre su punto', () => {
  const e = estado({
    s1: sensor('S1', 'Motor LA', '2026-12-28'),
    s2: sensor('S2', 'Motor LOA', '2026-12-28', { estadoConexion: 'FUERA_DE_SERVICIO' }),
    s3: sensor('S3', 'Polea motriz', '2026-12-29')
  });
  assert.equal(e.coberturaDynamox.completo, false);
});

test('la OM programada SAP dentro del ciclo prevalece sobre Dynamox 100 %', () => {
  const e = estado(
    { s1: sensor('S1', 'Motor LA', '2026-12-29'), s2: sensor('S2', 'Motor LOA', '2026-12-29'), s3: sensor('S3', 'Polea motriz', '2026-12-29') },
    { sapRaw: { o1: { numeroOrden: '30001', tagEquipo: 'MH9201', tipoOrden: 'PMS_PROGRAMADO', estadoSAP: 'CTEC', fechaProgramada: '2026-12-10' } } }
  );
  assert.equal(e.fuenteCierre, 'SAP_PROGRAMADA');
  assert.equal(e.effectiveLastDate, '2026-12-10');
  assert.equal(e.etiquetaDynamox, 'Cubierto por Dynamox 100 %');
});

test('SAP vencido + Dynamox 100 % vigente: el equipo queda cubierto por Dynamox', () => {
  const e = estado(
    { s1: sensor('S1', 'Motor LA', '2026-12-27'), s2: sensor('S2', 'Motor LOA', '2026-12-27'), s3: sensor('S3', 'Polea motriz', '2026-12-27') },
    { sapRaw: { o1: { numeroOrden: '30001', tagEquipo: 'MH9201', tipoOrden: 'PMS_PROGRAMADO', estadoSAP: 'CTEC', fechaProgramada: '2026-11-01' } } }
  );
  assert.equal(e.fuenteCierre, 'DYNAMOX_100');
  assert.equal(e.status, 'ALDIA');
});

test('sin lista de puntos en activos críticos nunca hay 100 % (conservador)', () => {
  const { mapByMh } = calcularEstadoCiclos({
    activosRaw: { MH9202: { area: 'AREA 49' } },
    dynamoxRaw: { s1: { idSensor: 'S1', tagEquipo: 'MH9202', puntoMedicion: 'Motor LA', estadoConexion: 'En línea', fechaUltimaDescarga: '2026-12-29' } },
    refDateStr: HOY
  });
  assert.equal(mapByMh.MH9202.status, 'SIN_MEDICION');
  assert.equal(mapByMh.MH9202.etiquetaDynamox, 'Dynamox parcial 1/? puntos (sin lista de puntos)');
});

test('el cruce sensor↔punto es estricto: "Motor LOA" no cubre "Motor LA"', () => {
  assert.equal(typeof pts.sensorCubrePunto, 'function');
  assert.equal(pts.sensorCubrePunto({ puntoMedicion: 'Motor LOA' }, { id: 'c1', nombre: 'Motor LA' }), false);
  assert.equal(pts.sensorCubrePunto({ puntoMedicion: 'MOTOR - LA' }, { id: 'c1', nombre: 'Motor LA' }), true);
  assert.equal(pts.sensorCubrePunto({ puntoMedicion: 'X', componenteId: 'c1' }, { id: 'c1', nombre: 'Motor LA' }), true);
});
