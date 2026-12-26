import test from 'node:test';
import assert from 'node:assert/strict';
import { leerPlaca, normalizarCodigoRodamiento, frecuenciasRodamiento, sanearFicha } from '../js/fichas-equipo-core.js';
import { RODAMIENTOS } from '../js/biblioteca-rodamientos-datos.js';

test('lee una placa típica WEG', () => {
  const p = leerPlaca(`WEG  W22 Premium
MOD. W22 315S/M  FRAME 315S/M
150 kW  200 HP   1485 RPM   60 Hz
380/660 V   275/159 A
DE 6319-C3   NDE 6316-C3
N° SERIE 1029384756`);
  assert.equal(p.marca, 'WEG');
  assert.equal(p.potenciaKw, 150);
  assert.equal(p.rpm, 1485);
  assert.equal(p.frecuenciaHz, 60);
  assert.equal(p.voltaje, '380/660 V');
  assert.equal(p.corriente, '275/159 A');
  assert.equal(p.frame, '315S/M');
  assert.equal(p.serie, '1029384756');
  assert.deepEqual(p.rodamientos.map((r) => [r.punto, normalizarCodigoRodamiento(r.codigo)]), [['Motor LA', '6319'], ['Motor LOA', '6316']]);
});

test('HP sin kW se convierte', () => {
  assert.equal(leerPlaca('BALDOR 50 HP 1770 RPM').potenciaKw, 37.3);
});

test('normaliza sufijos', () => {
  assert.equal(normalizarCodigoRodamiento('6316-2Z/C3'.replace('/', '-')), '6316');
  assert.equal(normalizarCodigoRodamiento('22220 EK C3'), '22220');
  assert.equal(normalizarCodigoRodamiento('NU316 ECP'), 'NU316');
});

test('frecuencias desde la base NTN', () => {
  const f = frecuenciasRodamiento('6316-C3', 1480, RODAMIENTOS);
  assert.equal(f.encontrado, true);
  assert.equal(f.hz.f1x, 24.67);
  assert.equal(f.hz.bpfo, Math.round(3.09 * (1480 / 60) * 100) / 100);
  assert.equal(frecuenciasRodamiento('XYZ123', 1480, RODAMIENTOS).encontrado, false);
});

test('saneado deja solo campos conocidos', () => {
  const s = sanearFicha({ motor: { marca: 'WEG', rpm: '1485', hack: 'x' }, rodamientos: [{ codigo: '6316', punto: 'Motor LA' }, { codigo: '' }], otro: 1 });
  assert.deepEqual(s.motor, { marca: 'WEG', rpm: 1485 });
  assert.equal(s.rodamientos.length, 1);
  assert.equal(s.otro, undefined);
});
