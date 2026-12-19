// ============================================================================
// tests/cbm-kit.test.mjs — Pruebas de las 6 utilidades CBM
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calcularArmonicosRpm,
  detectarCambioRegimen,
  evaluarSupresionRecurrente,
  calcularKurtosis,
  rankingUrgenciaRul,
  normalizarMedicionCbm
} from '../js/moncon-cbm-kit.js';

test('CBM kit: calcularArmonicosRpm devuelve 1X, 2X, 3X y GMF', () => {
  const h = calcularArmonicosRpm(1800, 20);
  assert.equal(h.hz1X, 30);
  assert.equal(h.hz2X, 60);
  assert.equal(h.hz3X, 90);
  assert.equal(h.gmfHz, 600);
});

test('CBM kit: detectarCambioRegimen ubica salto de nivel base', () => {
  const r = detectarCambioRegimen([1.2, 1.3, 1.1, 1.2, 4.8, 5.0, 4.9, 5.1]);
  assert.equal(r.detectado, true);
  assert.equal(r.indice, 4);
});

test('CBM kit: evaluarSupresionRecurrente distingue pico aislado vs falla sostenida', () => {
  assert.equal(evaluarSupresionRecurrente([1, 6, 1, 6, 1], 4.5).suprimir, true);
  assert.equal(evaluarSupresionRecurrente([1, 2, 5.5, 6.2], 4.5).tipo, 'sostenida');
});

test('CBM kit: kurtosis, ranking RUL y esquema común CBM', () => {
  const k = calcularKurtosis([1, 1, 1, 1, 10]);
  assert.ok(k > 0);

  const top = rankingUrgenciaRul([
    { mh: 'MH1001', rulDias: 40 },
    { mh: 'MH2712', rulDias: 7 },
    { mh: 'MH1804', rulDias: 15 }
  ], 2);
  assert.equal(top[0].mh, 'MH2712');
  assert.equal(top.length, 2);

  const norm = normalizarMedicionCbm({ equipo: 'mh2712', punto: 'm1h', valor: '2,4', fecha: '2026-12-18T10:00:00Z' });
  assert.equal(norm.mh, 'MH2712');
  assert.equal(norm.punto, 'M1H');
  assert.equal(norm.valor, 2.4);
  assert.equal(norm.fecha, '2026-12-18');
});
