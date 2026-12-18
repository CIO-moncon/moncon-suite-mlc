import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectarFormatoTermografico,
  parseCsvTermico,
  calibrarMatrizPorMinMax,
  leerTermografiaUniversal
} from '../js/termografia-universal.js';
import { parsearTextoInformeAceite } from '../js/aceite-ocr.js';

test('FASE 8: detecta formato termográfico por contenido (Hikmicro, FLIR, Fluke, Testo, CSV)', () => {
  const flirBytes = new Uint8Array([0xff, 0xd8, 0xff, ...new TextEncoder().encode('FLIR FFF')]);
  assert.equal(detectarFormatoTermografico(flirBytes, 'foto.jpg'), 'FLIR_RJPEG');

  const hikBytes = new Uint8Array([0xff, 0xd8, 0xff, ...new TextEncoder().encode('HIKMICRO')]);
  assert.equal(detectarFormatoTermografico(hikBytes, 'hik.jpg'), 'HIKMICRO_RJPEG');

  const flukeBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);
  assert.equal(detectarFormatoTermografico(flukeBytes, 'motor.is2'), 'FLUKE_IS2');

  const csvBytes = new TextEncoder().encode('25.1;25.3;68.5\n24.9;25.0;25.2');
  assert.equal(detectarFormatoTermografico(csvBytes, 'export.csv'), 'CSV_UNIVERSAL');
});

test('FASE 8: adaptador CSV y calibración min/max cumplen error <= 0.5 °C y evalúan ΔT NETA', () => {
  const csv = '24.0;25.0;26.0\n25.0;67.5;25.5\n24.5;25.0;25.0';
  const out = leerTermografiaUniversal(csv, { tempReferencia: 25.0 });
  assert.equal(out.tMax, 67.5);
  assert.equal(out.tMin, 24.0);
  assert.equal(out.deltaT, 42.5);
  assert.equal(out.evaluacion.nivel, 'CRITICO'); // > 40 °C NETA P1
  assert.deepEqual(out.puntoCaliente, { x: 1, y: 1, tempC: 67.5 });

  // Calibración serie G por niveles de gris 0..255 contra rango 24.0..67.5 °C
  const cal = calibrarMatrizPorMinMax([[0, 128], [255, 64]], 24.0, 67.5);
  assert.ok(Math.abs(cal.tMax - 67.5) <= 0.5);
  assert.ok(Math.abs(cal.tMin - 24.0) <= 0.5);
});

test('FASE 8: extractor de informe de laboratorio de aceite lee ISO 4406 y parámetros', () => {
  const ocrText = `
    INFORME LABORATORIO TRIBOLOGIA
    Código ISO 4406: 21/18/15
    Fierro (Fe): 92,5 ppm
    Cobre (Cu): 14 ppm
    Silicio (Si): 18.2 ppm
    Agua (H2O): 320 ppm
    Viscosidad 40°C: 218.4 cSt
  `;
  const parsed = parsearTextoInformeAceite(ocrText);
  assert.equal(parsed.codigoIso4406, '21/18/15');
  assert.equal(parsed.fePpm, 92.5);
  assert.equal(parsed.cuPpm, 14);
  assert.equal(parsed.siPpm, 18.2);
  assert.equal(parsed.aguaPpm, 320);
  assert.equal(parsed.viscosidad40, 218.4);
  assert.equal(parsed.requiereConfirmacion, true);
});
