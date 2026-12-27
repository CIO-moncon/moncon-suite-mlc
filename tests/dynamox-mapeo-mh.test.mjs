// ============================================================================
// Mapeo equipo MH ↔ sensor Dynamox (ETAPA ALTA #9, Centro 360°)
// ----------------------------------------------------------------------------
// Causa raíz: Centro 360° buscaba las lecturas Dynamox por el campo `equipo`,
// pero el módulo Dynamox las guarda con `tagEquipo` (y a veces como "MH-2712"
// o "2712"). Además las lecturas se mapeaban a { rms, temp }, formato que el
// gráfico 360° no lee (espera { points: [{ vib, temp }] }), así que nunca
// generaban series y el RUL quedaba en S/D.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  normalizarCodigoEquipo,
  variantesCodigoEquipo,
  tagEquipoDeRegistro,
  sensoresDynamoxDeEquipo,
  lecturasDynamoxDeEquipo,
  registrosVibracionDynamox,
  calcularKpisDynamox
} from '../js/dynamox-core.js';

test('normaliza MH2712, MH-2712, mh 2712, 2712 y variantes al código oficial', () => {
  const casos = {
    MH2712: 'MH2712',
    'MH-2712': 'MH2712',
    'mh 2712': 'MH2712',
    MH_2712: 'MH2712',
    'MH.2712': 'MH2712',
    '2712': 'MH2712',
    ' 2712 ': 'MH2712',
    'MH2712 - Correa transportadora': 'MH2712',
    MH27306: 'MH27306',
    '27306': 'MH27306',
    MH2712A: 'MH2712A',
    '5101': 'MH5101',
    'Área 52 / MH-5101': 'MH5101'
  };
  for (const [entrada, esperado] of Object.entries(casos)) {
    assert.equal(normalizarCodigoEquipo(entrada), esperado, entrada);
  }
});

test('no inventa códigos desde textos que no son MH', () => {
  for (const x of ['', null, undefined, '27', 'MH12', 'DYL4.07.E2368', 'AREA 52', '1234567', 'AMH2712']) {
    assert.equal(normalizarCodigoEquipo(x), '', String(x));
  }
});

test('variantes para consultar tagEquipo con equalTo', () => {
  assert.deepEqual(variantesCodigoEquipo('2712'), ['MH2712', 'MH-2712', 'MH 2712', 'MH_2712', '2712']);
  assert.deepEqual(variantesCodigoEquipo('xx'), []);
});

const SENSORES = {
  _gateways: { x: 1 },
  'DYL4-07-E2368': { tagEquipo: 'MH-2712', idSensor: 'DYL4.07.E2368', fechaUltimaDescarga: '2026-12-12', estadoConexion: 'EN_LINEA', puntoMedicion: 'Motor LA' },
  S2: { tagEquipo: 'MH27306', idSensor: 'DYX-27306', fechaUltimaDescarga: '2026-12-10' }
};

test('el sensor DYL4.07.E2368 queda mapeado a MH2712 por tagEquipo', () => {
  assert.equal(tagEquipoDeRegistro(SENSORES['DYL4-07-E2368']), 'MH2712');
  for (const consulta of ['MH2712', 'MH-2712', '2712']) {
    const s = sensoresDynamoxDeEquipo(SENSORES, consulta, new Date(2026, 11, 19));
    assert.equal(s.length, 1, consulta);
    assert.equal(s[0].idSensor, 'DYL4.07.E2368');
    assert.equal(s[0].tagEquipo, 'MH2712');
  }
  assert.equal(sensoresDynamoxDeEquipo(SENSORES, 'MH27306').length, 1);
});

test('las lecturas se filtran por tagEquipo normalizado o por ID de sensor', () => {
  const lecturas = {
    a: { tagEquipo: 'MH-2712', fechaIso: '2026-11-12', rms: 2.1 },
    b: { idSensor: 'DYL4.07.E2368', fechaIso: '2026-12-12', rms: '3,4', temperatura: 44 },
    c: { equipo: 'MH2712', fechaIso: '2026-12-01', velocidad: 2.8 },
    d: { tagEquipo: 'MH27306', fechaIso: '2026-12-12', rms: 9 }
  };
  const propias = lecturasDynamoxDeEquipo(lecturas, '2712', ['DYL4.07.E2368']);
  assert.deepEqual(propias.map((l) => l.key).sort(), ['a', 'b', 'c']);
});

test('solo las lecturas con valores generan registros que el gráfico 360° entiende', () => {
  const sensores = sensoresDynamoxDeEquipo(SENSORES, 'MH2712');
  const regs = registrosVibracionDynamox([
    { idSensor: 'DYL4.07.E2368', fechaIso: '2026-11-12', rms: 2.1 },
    { idSensor: 'DYL4.07.E2368', fechaIso: '12-12-26', rms: '3,4', temperatura: 44 },
    { idSensor: 'DYL4.07.E2368', fechaUltimaDescarga: '2026-12-12' } // solo estado: sin valores
  ], sensores);
  assert.equal(regs.length, 2);
  assert.deepEqual(regs[1], { fecha: '2026-12-12', origen: 'dynamox', points: [{ componente: 'DYNAMOX', punto: 'Motor LA', vib: 3.4, temp: 44 }] });
  assert.deepEqual(registrosVibracionDynamox([{ fechaUltimaDescarga: '2026-12-12' }], sensores), []);
});

test('el KPI Dynamox del portal no cambia con el mapeo nuevo', () => {
  const k = calcularKpisDynamox({ a: { tagEquipo: 'MH2712', idSensor: 'A' }, b: { tagEquipo: 'MH-2712', idSensor: 'B' } }, new Date(2026, 11, 19));
  assert.equal(k.total, 1, 'el universo del KPI sigue siendo tagEquipo con regla MH estricta');
});

test('Centro 360° consulta tagEquipo y usa el mapeo de dynamox-core', () => {
  const src = (fs.readFileSync(new URL('../js/centro-operaciones.js', import.meta.url), 'utf8') + fs.readFileSync(new URL('../js/centro-360-core.js', import.meta.url), 'utf8'));
  assert.match(src, /from '\.\/dynamox-core\.js\?v=/);
  assert.match(src, /safeQueryEq\(NODE_DYN_V2, 'tagEquipo', v\)/);
  assert.match(src, /registrosVibracionDynamox\(dynLecturas, dynSensores\)/);
  assert.doesNotMatch(src, /rms: d\.rms \?\? d\.velocidad/);
  const reglas = JSON.parse(fs.readFileSync(new URL('../firebase-rules.json', import.meta.url), 'utf8'));
  assert.ok(reglas.rules.dynamox_lecturas_v2['.indexOn'].includes('tagEquipo'));
});
